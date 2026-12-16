namespace AgriTrace.Infrastructure.Sqlserver.Models;

public class OrganizationDataModel
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public string Type { get; set; } = "";
    public string Status { get; set; } = "";
    public DateTime CreatedAt { get; set; }
    public string? Address { get; set; }
    public string? ContactPhone { get; set; }
    public string? ContactEmail { get; set; }
}

public class UserDataModel
{
    public int Id { get; set; }
    public string? FullName { get; set; }
    public string Email { get; set; } = "";
    public string? PasswordHash { get; set; }
    public string Role { get; set; } = "";
    public int? OrganizationId { get; set; }
    public bool IsActive { get; set; }
    public DateTime CreatedAt { get; set; }
    public string? PhoneNumber { get; set; }
    public string? Address { get; set; }
    public DateOnly? DateOfBirth { get; set; }
    public string? NationalId { get; set; }
    public string? Gender { get; set; }
    public string? AvatarUrl { get; set; }
}

public class ProductDataModel
{
    public int Id { get; set; }
    public string? Name { get; set; }
    public string? Category { get; set; }
    public string? Unit { get; set; }
    public int OrganizationId { get; set; }
    public string? ProductCode { get; set; }
    public string? Variety { get; set; }
    public int? ShelfLifeDays { get; set; }
    public string? StorageCondition { get; set; }
    public string? Description { get; set; }
    public string? ImageUrl { get; set; }
}

public class RefreshTokenDataModel
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public string TokenHash { get; set; } = "";
    public string JwtId { get; set; } = "";
    public DateTime CreatedAt { get; set; }
    public DateTime ExpiresAt { get; set; }
    public DateTime? RevokedAt { get; set; }
}
