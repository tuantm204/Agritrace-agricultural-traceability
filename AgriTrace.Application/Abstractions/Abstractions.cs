using AgriTrace.Domain.Entities;

namespace AgriTrace.Application.Abstractions;

public record AccessToken(string Token, DateTime ExpiresAt, string JwtId);

public interface IPasswordHasher
{
    string Hash(string password);
    bool Verify(string password, string hash);
}

public interface ITokenService
{
    TimeSpan RefreshTokenLifetime { get; }
    AccessToken CreateAccessToken(User user, Organization? organization);
    string GenerateRefreshToken();
    string HashToken(string token);
}

// Người dùng đang gọi API (lấy từ claims của JWT).
public interface ICurrentUser
{
    bool IsAuthenticated { get; }
    int UserId { get; }
    string? Role { get; }
    int? OrganizationId { get; }
}
