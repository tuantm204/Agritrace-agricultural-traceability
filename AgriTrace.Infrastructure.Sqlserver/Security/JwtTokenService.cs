using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using AgriTrace.Application.Abstractions;
using AgriTrace.Domain.Entities;
using Microsoft.Extensions.Configuration;
using Microsoft.IdentityModel.Tokens;

namespace AgriTrace.Infrastructure.Sqlserver.Security;

public class JwtTokenService(IConfiguration config) : ITokenService
{
    private readonly string _key = config["Jwt:Key"]
        ?? throw new InvalidOperationException("Thiếu cấu hình Jwt:Key.");
    private readonly string _issuer = config["Jwt:Issuer"] ?? "AgriTrace";
    private readonly string _audience = config["Jwt:Audience"] ?? "AgriTrace";
    private readonly int _accessMinutes = int.TryParse(config["Jwt:AccessTokenMinutes"], out var m) ? m : 30;
    private readonly int _refreshDays = int.TryParse(config["Jwt:RefreshTokenDays"], out var d) ? d : 7;

    public TimeSpan RefreshTokenLifetime => TimeSpan.FromDays(_refreshDays);

    public AccessToken CreateAccessToken(User user, Organization? organization)
    {
        var jwtId = Guid.NewGuid().ToString("N");
        var expires = DateTime.UtcNow.AddMinutes(_accessMinutes);

        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
            new(JwtRegisteredClaimNames.Jti, jwtId),
            new(JwtRegisteredClaimNames.Email, user.Email),
            new("role", user.Role),
        };
        if (user.OrganizationId is int orgId) claims.Add(new Claim("org", orgId.ToString()));

        var creds = new SigningCredentials(new SymmetricSecurityKey(Encoding.UTF8.GetBytes(_key)), SecurityAlgorithms.HmacSha256);
        var token = new JwtSecurityToken(_issuer, _audience, claims, expires: expires, signingCredentials: creds);
        return new AccessToken(new JwtSecurityTokenHandler().WriteToken(token), expires, jwtId);
    }

    public string GenerateRefreshToken() => Convert.ToBase64String(RandomNumberGenerator.GetBytes(64));

    public string HashToken(string token) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(token)));
}
