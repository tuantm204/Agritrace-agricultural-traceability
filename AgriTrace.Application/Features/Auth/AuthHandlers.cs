using AgriTrace.Application.Abstractions;
using AgriTrace.Application.Common.Exceptions;
using AgriTrace.Application.Contracts;
using AgriTrace.Domain.Entities;
using AgriTrace.Domain.Interfaces;
using MediatR;

namespace AgriTrace.Application.Features.Auth;

// Dùng chung cho Login và Refresh: cấp access token + refresh token mới (lưu hash refresh token).
public class AuthSessionService(ITokenService tokens, IRefreshTokenRepository refreshTokens, IOrganizationRepository orgs)
{
    public async Task<Organization?> GetOrganizationAsync(User user, CancellationToken ct) =>
        user.Role != AgriTrace.Domain.Common.Roles.Inspector && user.OrganizationId is int id
            ? await orgs.GetByIdAsync(id, ct)
            : null;

    public async Task<TokenResultDto> IssueTokensAsync(User user, Organization? org, CancellationToken ct)
    {
        var access = tokens.CreateAccessToken(user, org);
        var refresh = tokens.GenerateRefreshToken();
        var expires = DateTime.UtcNow.Add(tokens.RefreshTokenLifetime);
        await refreshTokens.AddAsync(new RefreshToken(user.Id, tokens.HashToken(refresh), access.JwtId, expires), ct);
        return new TokenResultDto(access.Token, access.ExpiresAt, refresh, expires);
    }

    public static AuthUserDto ToDto(User u, Organization? o)
    {
        var isInspector = u.Role == AgriTrace.Domain.Common.Roles.Inspector;
        return new(u.Id, u.FullName, u.Email, u.Role, u.IsActive,
            isInspector ? null : u.OrganizationId,
            isInspector ? null : o?.Name,
            isInspector ? null : o?.Type);
    }
}

public record LoginCommand(string Email, string Password) : IRequest<LoginResultDto>;

public class LoginHandler(IUserRepository users, IPasswordHasher hasher, AuthSessionService session)
    : IRequestHandler<LoginCommand, LoginResultDto>
{
    public async Task<LoginResultDto> Handle(LoginCommand request, CancellationToken ct)
    {
        var user = await users.GetByEmailAsync(request.Email.Trim().ToLowerInvariant(), ct);
        if (user is null || !hasher.Verify(request.Password, user.PasswordHash))
            throw new AppException(401, "INVALID_CREDENTIALS", "Email hoặc mật khẩu sai.");
        if (!user.IsActive)
            throw new AppException(403, "ACCOUNT_DEACTIVATED", "Tài khoản đã bị vô hiệu hóa.");

        var org = await session.GetOrganizationAsync(user, ct);
        var t = await session.IssueTokensAsync(user, org, ct);
        return new LoginResultDto(t.AccessToken, t.AccessTokenExpiresAt, t.RefreshToken, t.RefreshTokenExpiresAt,
            AuthSessionService.ToDto(user, org));
    }
}

public record RefreshTokenCommand(string RefreshToken) : IRequest<TokenResultDto>;

public class RefreshTokenHandler(
    IRefreshTokenRepository refreshTokens, IUserRepository users, ITokenService tokens, AuthSessionService session)
    : IRequestHandler<RefreshTokenCommand, TokenResultDto>
{
    public async Task<TokenResultDto> Handle(RefreshTokenCommand request, CancellationToken ct)
    {
        var stored = await refreshTokens.GetByHashAsync(tokens.HashToken(request.RefreshToken), ct);
        if (stored is null)
            throw new AppException(401, "INVALID_REFRESH_TOKEN", "Refresh token không hợp lệ.");

        // Token đã bị revoke mà vẫn được dùng lại: nghi bị lộ, thu hồi toàn bộ phiên của user.
        if (stored.RevokedAt is not null)
        {
            await refreshTokens.RevokeAllForUserAsync(stored.UserId, ct);
            throw new AppException(401, "INVALID_REFRESH_TOKEN", "Refresh token không hợp lệ.");
        }

        if (stored.IsExpired)
            throw new AppException(401, "REFRESH_TOKEN_EXPIRED", "Refresh token đã hết hạn.");

        var user = await users.GetByIdAsync(stored.UserId, ct);
        if (user is null || !user.IsActive)
            throw new AppException(401, "INVALID_REFRESH_TOKEN", "Refresh token không hợp lệ.");

        // Token Rotation: token cũ bị revoke ngay, cấp cặp token mới.
        stored.Revoke();
        await refreshTokens.UpdateAsync(stored, ct);

        var org = await session.GetOrganizationAsync(user, ct);
        return await session.IssueTokensAsync(user, org, ct);
    }
}

public record LogoutCommand(string RefreshToken) : IRequest;

public class LogoutHandler(IRefreshTokenRepository refreshTokens, ITokenService tokens, Abstractions.ICurrentUser current)
    : IRequestHandler<LogoutCommand>
{
    public async Task Handle(LogoutCommand request, CancellationToken ct)
    {
        var stored = await refreshTokens.GetByHashAsync(tokens.HashToken(request.RefreshToken), ct);
        if (stored is null || stored.UserId != current.UserId || stored.RevokedAt is not null) return;
        stored.Revoke();
        await refreshTokens.UpdateAsync(stored, ct);
    }
}

public record GetCurrentUserQuery : IRequest<AuthUserDto>;

public class GetCurrentUserHandler(IUserRepository users, ICurrentUser current, AuthSessionService session)
    : IRequestHandler<GetCurrentUserQuery, AuthUserDto>
{
    public async Task<AuthUserDto> Handle(GetCurrentUserQuery request, CancellationToken ct)
    {
        var user = await users.GetByIdAsync(current.UserId, ct)
            ?? throw new AppException(401, "UNAUTHORIZED", "Chưa xác thực.");
        return AuthSessionService.ToDto(user, await session.GetOrganizationAsync(user, ct));
    }
}

public record ChangePasswordCommand(string CurrentPassword, string NewPassword, string ConfirmNewPassword) : IRequest;

public class ChangePasswordHandler(
    IUserRepository users, IRefreshTokenRepository refreshTokens, IPasswordHasher hasher, ICurrentUser current)
    : IRequestHandler<ChangePasswordCommand>
{
    public async Task Handle(ChangePasswordCommand request, CancellationToken ct)
    {
        var user = await users.GetByIdAsync(current.UserId, ct)
            ?? throw new AppException(401, "UNAUTHORIZED", "Chưa xác thực.");

        if (!hasher.Verify(request.CurrentPassword, user.PasswordHash))
            throw new AppException(400, "WRONG_CURRENT_PASSWORD", "Mật khẩu hiện tại sai.");
        if (request.NewPassword != request.ConfirmNewPassword)
            throw new AppException(400, "PASSWORD_MISMATCH", "Mật khẩu xác nhận không khớp.");
        AgriTrace.Application.Common.PasswordPolicy.Validate(request.NewPassword, user.Email);
        if (hasher.Verify(request.NewPassword, user.PasswordHash))
            throw new ArgumentException("Mật khẩu mới phải khác mật khẩu hiện tại.");

        user.SetPasswordHash(hasher.Hash(request.NewPassword));
        await users.UpdateAsync(user, ct);
        // Đổi mật khẩu thì mọi phiên refresh cũ mất hiệu lực.
        await refreshTokens.RevokeAllForUserAsync(user.Id, ct);
    }
}
