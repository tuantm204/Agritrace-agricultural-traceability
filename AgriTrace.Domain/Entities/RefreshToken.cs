namespace AgriTrace.Domain.Entities;

// Chỉ lưu hash của refresh token, không lưu token gốc.
public class RefreshToken
{
    public int Id { get; private set; }
    public int UserId { get; private set; }
    public string TokenHash { get; private set; }
    public string JwtId { get; private set; }
    public DateTime CreatedAt { get; private set; }
    public DateTime ExpiresAt { get; private set; }
    public DateTime? RevokedAt { get; private set; }

    public RefreshToken(int userId, string tokenHash, string jwtId, DateTime expiresAt)
    {
        UserId = userId;
        TokenHash = tokenHash;
        JwtId = jwtId;
        CreatedAt = DateTime.UtcNow;
        ExpiresAt = expiresAt;
    }

    public RefreshToken(int id, int userId, string tokenHash, string jwtId, DateTime createdAt, DateTime expiresAt, DateTime? revokedAt)
    {
        Id = id;
        UserId = userId;
        TokenHash = tokenHash;
        JwtId = jwtId;
        CreatedAt = createdAt;
        ExpiresAt = expiresAt;
        RevokedAt = revokedAt;
    }

    public bool IsExpired => ExpiresAt <= DateTime.UtcNow;

    public void Revoke() => RevokedAt ??= DateTime.UtcNow;
}
