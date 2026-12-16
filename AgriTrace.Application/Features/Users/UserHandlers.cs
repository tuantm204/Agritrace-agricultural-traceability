using AgriTrace.Application.Abstractions;
using AgriTrace.Application.Common;
using AgriTrace.Application.Common.Exceptions;
using AgriTrace.Application.Contracts;
using AgriTrace.Domain.Common;
using AgriTrace.Domain.Entities;
using AgriTrace.Domain.Interfaces;
using MediatR;

namespace AgriTrace.Application.Features.Users;

public static class UserMapper
{
    public static UserDto ToDto(User u, Organization? org, bool maskNationalId = false)
    {
        var isInspector = u.Role == Roles.Inspector;
        return new(u.Id, u.FullName, u.Email, u.Role, isInspector ? null : u.OrganizationId, isInspector ? null : org?.Name,
            u.IsActive, u.CreatedAt, u.PhoneNumber, u.Address, u.DateOfBirth,
            maskNationalId ? UserRules.MaskNationalId(u.NationalId) : u.NationalId,
            u.Gender, u.AvatarUrl);
    }

    public static async Task<UserDto> ToDtoAsync(User u, IOrganizationRepository orgs, CancellationToken ct) =>
        ToDto(u, u.OrganizationId is int id ? await orgs.GetByIdAsync(id, ct) : null);
}

internal static class UserUniqueness
{
    public static async Task EnsureAsync(IUserRepository users, User u, int? excludeId, CancellationToken ct)
    {
        if (u.PhoneNumber is not null && await users.PhoneExistsAsync(u.PhoneNumber, excludeId, ct))
            throw AppException.Conflict("DUPLICATE_PHONE", "Số điện thoại đã được sử dụng.");
        if (u.NationalId is not null && await users.NationalIdExistsAsync(u.NationalId, excludeId, ct))
            throw AppException.Conflict("DUPLICATE_NATIONAL_ID", "Số CCCD/CMND đã được sử dụng.");
    }
}

public record ListUsersQuery(int? OrganizationId, string? Role, bool? IsActive, string? Search, int Page, int PageSize)
    : IRequest<PaginationResponse<UserDto>>;

public class ListUsersHandler(IUserRepository users, IOrganizationRepository orgs, ICurrentUser current)
    : IRequestHandler<ListUsersQuery, PaginationResponse<UserDto>>
{
    public async Task<PaginationResponse<UserDto>> Handle(ListUsersQuery r, CancellationToken ct)
    {
        var orgId = r.OrganizationId;
        if (current.Role == Roles.OrgAdmin)
        {
            // ORGADMIN chỉ thấy người dùng trong tổ chức của mình.
            if (current.OrganizationId is null) throw AppException.Forbidden();
            orgId = current.OrganizationId;
        }

        var (page, size) = Paging.Normalize(r.Page, r.PageSize);
        var paged = await users.ListAsync(orgId, r.Role?.Trim().ToUpperInvariant(), r.IsActive, r.Search?.Trim(), page, size, ct);
        var names = await orgs.GetByIdsAsync(paged.Items.Where(u => u.OrganizationId.HasValue).Select(u => u.OrganizationId!.Value), ct);
        // Danh sách luôn che CCCD; xem chi tiết mới hiện đủ.
        var items = paged.Items
            .Select(u => UserMapper.ToDto(u, u.OrganizationId is int id && names.TryGetValue(id, out var o) ? o : null, maskNationalId: true))
            .ToList();
        return new PaginationResponse<UserDto>(items, paged.TotalCount, page, size);
    }
}

public record GetUserQuery(int Id) : IRequest<UserDto>;

public class GetUserHandler(IUserRepository users, IOrganizationRepository orgs, ICurrentUser current)
    : IRequestHandler<GetUserQuery, UserDto>
{
    public async Task<UserDto> Handle(GetUserQuery r, CancellationToken ct)
    {
        var user = await users.GetByIdAsync(r.Id, ct) ?? throw new NotFoundException($"Người dùng '{r.Id}' không tồn tại.");
        if (user.Id != current.UserId) current.EnsureAdminOrOrgAdminOf(user.OrganizationId);
        return await UserMapper.ToDtoAsync(user, orgs, ct);
    }
}

public record CreateUserCommand(
    int? OrganizationId, string Role, string FullName, string Email, string Password,
    string? PhoneNumber, string? Address, DateOnly? DateOfBirth, string? NationalId, string? Gender) : IRequest<UserDto>;

public class CreateUserHandler(IUserRepository users, IOrganizationRepository orgs, IPasswordHasher hasher, ICurrentUser current)
    : IRequestHandler<CreateUserCommand, UserDto>
{
    public async Task<UserDto> Handle(CreateUserCommand r, CancellationToken ct)
    {
        PasswordPolicy.Validate(r.Password, r.Email);

        var role = r.Role?.Trim().ToUpperInvariant();
        var orgId = r.OrganizationId;
        if (current.Role == Roles.OrgAdmin)
        {
            // ORGADMIN chỉ tạo user trong tổ chức mình và không được tạo ADMIN hoặc INSPECTOR (độc lập).
            if (current.OrganizationId is null || (orgId.HasValue && orgId != current.OrganizationId)) throw AppException.Forbidden();
            if (role is Roles.Admin or Roles.Inspector) throw AppException.Forbidden();
            orgId = current.OrganizationId;
        }

        if (role == Roles.Inspector) orgId = null;

        if (role is not (Roles.Admin or Roles.Inspector) && orgId is null)
            throw new ArgumentException("Người dùng không phải ADMIN hoặc INSPECTOR phải thuộc một tổ chức.");

        if (orgId.HasValue)
        {
            var org = await orgs.GetByIdAsync(orgId.Value, ct) ?? throw new NotFoundException($"Tổ chức '{orgId}' không tồn tại.");
            if (org.Status != OrganizationStatuses.Active)
                throw new ArgumentException("Tổ chức không ở trạng thái hoạt động, không thể tạo tài khoản.");
        }

        var profile = new UserProfile(r.PhoneNumber, r.Address, r.DateOfBirth, r.NationalId, r.Gender);
        var user = new User(r.FullName, r.Email, hasher.Hash(r.Password), r.Role ?? "", orgId, profile);
        if (await users.EmailExistsAsync(user.Email, ct))
            throw AppException.Conflict("DUPLICATE_EMAIL", "Email đã tồn tại.");
        await UserUniqueness.EnsureAsync(users, user, null, ct);

        return await UserMapper.ToDtoAsync(await users.AddAsync(user, ct), orgs, ct);
    }
}

public record UpdateUserCommand(
    int Id, string FullName, string? Role,
    string? PhoneNumber, string? Address, DateOnly? DateOfBirth, string? NationalId, string? Gender) : IRequest<UserDto>;

public class UpdateUserHandler(IUserRepository users, IOrganizationRepository orgs, ICurrentUser current)
    : IRequestHandler<UpdateUserCommand, UserDto>
{
    public async Task<UserDto> Handle(UpdateUserCommand r, CancellationToken ct)
    {
        var user = await users.GetByIdAsync(r.Id, ct) ?? throw new NotFoundException($"Người dùng '{r.Id}' không tồn tại.");
        var isOwner = user.Id == current.UserId;
        if (!isOwner) current.EnsureAdminOrOrgAdminOf(user.OrganizationId);

        var newRole = string.IsNullOrWhiteSpace(r.Role) ? user.Role : r.Role.Trim().ToUpperInvariant();
        if (newRole != user.Role)
        {
            // Chủ tài khoản không tự đổi vai trò; ORGADMIN không cấp quyền ADMIN hoặc INSPECTOR.
            if (current.Role != Roles.Admin && (isOwner || newRole is Roles.Admin or Roles.Inspector)) throw AppException.Forbidden();
        }

        user.Update(r.FullName, newRole);
        user.UpdateProfile(new UserProfile(r.PhoneNumber, r.Address, r.DateOfBirth, r.NationalId, r.Gender));
        await UserUniqueness.EnsureAsync(users, user, user.Id, ct);

        await users.UpdateAsync(user, ct);
        return await UserMapper.ToDtoAsync(user, orgs, ct);
    }
}

public record SetUserAvatarCommand(int Id, string? AvatarUrl) : IRequest<UserDto>;

public class SetUserAvatarHandler(IUserRepository users, IOrganizationRepository orgs, ICurrentUser current)
    : IRequestHandler<SetUserAvatarCommand, UserDto>
{
    public async Task<UserDto> Handle(SetUserAvatarCommand r, CancellationToken ct)
    {
        var user = await users.GetByIdAsync(r.Id, ct) ?? throw new NotFoundException($"Người dùng '{r.Id}' không tồn tại.");
        if (user.Id != current.UserId) current.EnsureAdminOrOrgAdminOf(user.OrganizationId);

        user.SetAvatar(r.AvatarUrl);
        await users.UpdateAsync(user, ct);
        return await UserMapper.ToDtoAsync(user, orgs, ct);
    }
}

public record SetUserStatusCommand(int Id, bool IsActive) : IRequest<UserDto>;

public class SetUserStatusHandler(
    IUserRepository users, IOrganizationRepository orgs, IRefreshTokenRepository refreshTokens, ICurrentUser current)
    : IRequestHandler<SetUserStatusCommand, UserDto>
{
    public async Task<UserDto> Handle(SetUserStatusCommand r, CancellationToken ct)
    {
        var user = await users.GetByIdAsync(r.Id, ct) ?? throw new NotFoundException($"Người dùng '{r.Id}' không tồn tại.");
        current.EnsureAdminOrOrgAdminOf(user.OrganizationId);
        if (user.Id == current.UserId && !r.IsActive)
            throw new ArgumentException("Không thể tự vô hiệu hóa tài khoản của mình.");

        user.SetActive(r.IsActive);
        await users.UpdateAsync(user, ct);
        if (!r.IsActive) await refreshTokens.RevokeAllForUserAsync(user.Id, ct);
        return await UserMapper.ToDtoAsync(user, orgs, ct);
    }
}
