namespace AgriTrace.Application.Contracts;

public record AuthUserDto(
    int UserId, string FullName, string Email, string Role, bool IsActive,
    int? OrganizationId, string? OrganizationName, string? OrganizationType);

public record TokenResultDto(
    string AccessToken, DateTime AccessTokenExpiresAt, string RefreshToken, DateTime RefreshTokenExpiresAt);

public record LoginResultDto(
    string AccessToken, DateTime AccessTokenExpiresAt, string RefreshToken, DateTime RefreshTokenExpiresAt,
    AuthUserDto User);

public record OrganizationDto(int OrganizationId, string Name, string Type, string Status, DateTime CreatedAt,
    string? Address, string? ContactPhone, string? ContactEmail);

public record UserDto(
    int UserId, string FullName, string Email, string Role,
    int? OrganizationId, string? OrganizationName, bool IsActive, DateTime CreatedAt,
    string? PhoneNumber, string? Address, DateOnly? DateOfBirth, string? NationalId, string? Gender, string? AvatarUrl);

public record ProductDto(
    int ProductId, int OrganizationId, string? OrganizationName, string Name, string? Category, string? Unit,
    string? ProductCode, string? Variety, int? ShelfLifeDays, string? StorageCondition, string? Description, string? ImageUrl);
