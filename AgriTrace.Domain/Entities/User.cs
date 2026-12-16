using AgriTrace.Domain.Common;

namespace AgriTrace.Domain.Entities;

public record UserProfile(string? PhoneNumber, string? Address, DateOnly? DateOfBirth, string? NationalId, string? Gender);

public class User
{
    public int Id { get; private set; }
    public string FullName { get; private set; }
    public string Email { get; private set; }
    public string PasswordHash { get; private set; }
    public string Role { get; private set; }
    public int? OrganizationId { get; private set; }
    public bool IsActive { get; private set; }
    public DateTime CreatedAt { get; private set; }
    public string? PhoneNumber { get; private set; }
    public string? Address { get; private set; }
    public DateOnly? DateOfBirth { get; private set; }
    public string? NationalId { get; private set; }
    public string? Gender { get; private set; }
    public string? AvatarUrl { get; private set; }

    // Tạo mới (passwordHash đã được băm ở tầng trên).
    public User(string fullName, string email, string passwordHash, string role, int? organizationId)
    {
        FullName = Guard.Text(fullName, 200, "Họ tên");
        Email = NormalizeEmail(email);
        PasswordHash = string.IsNullOrEmpty(passwordHash) ? throw new ArgumentException("Mật khẩu là bắt buộc.") : passwordHash;
        Role = Guard.Choice(role, Roles.All, "Vai trò");
        OrganizationId = Role == Roles.Inspector ? null : organizationId;
        IsActive = true;
        CreatedAt = DateTime.UtcNow;
    }

    // Tạo mới kèm thông tin cá nhân bắt buộc (SĐT, ngày sinh, CCCD, giới tính).
    public User(string fullName, string email, string passwordHash, string role, int? organizationId, UserProfile profile)
        : this(fullName, email, passwordHash, role, organizationId)
    {
        if (profile is null) throw new ArgumentException("Thông tin cá nhân là bắt buộc.");
        PhoneNumber = UserRules.NormalizePhone(profile.PhoneNumber);
        Address = Guard.Text(profile.Address, UserRules.AddressMaxLength, "Địa chỉ");
        DateOfBirth = UserRules.ValidateDateOfBirth(profile.DateOfBirth);
        NationalId = UserRules.NormalizeNationalId(profile.NationalId);
        Gender = UserRules.NormalizeGender(profile.Gender);
    }

    // Dựng lại từ database.
    public User(int id, string fullName, string email, string passwordHash, string role, int? organizationId, bool isActive, DateTime createdAt)
    {
        Id = id;
        FullName = fullName;
        Email = email;
        PasswordHash = passwordHash;
        Role = role;
        OrganizationId = organizationId;
        IsActive = isActive;
        CreatedAt = createdAt;
    }

    public User(int id, string fullName, string email, string passwordHash, string role, int? organizationId, bool isActive,
        DateTime createdAt, UserProfile? profile, string? avatarUrl)
        : this(id, fullName, email, passwordHash, role, organizationId, isActive, createdAt)
    {
        PhoneNumber = profile?.PhoneNumber;
        Address = profile?.Address;
        DateOfBirth = profile?.DateOfBirth;
        NationalId = profile?.NationalId;
        Gender = profile?.Gender;
        AvatarUrl = avatarUrl;
    }

    public void Update(string fullName, string role)
    {
        FullName = Guard.Text(fullName, 200, "Họ tên");
        Role = Guard.Choice(role, Roles.All, "Vai trò");
        if (Role == Roles.Inspector) OrganizationId = null;
    }

    // Trường null = giữ nguyên; Address truyền chuỗi rỗng để xóa.
    public void UpdateProfile(UserProfile p)
    {
        if (p.PhoneNumber is not null) PhoneNumber = UserRules.NormalizePhone(p.PhoneNumber);
        if (p.Address is not null) Address = Guard.Optional(p.Address, UserRules.AddressMaxLength, "Địa chỉ");
        if (p.DateOfBirth is not null) DateOfBirth = UserRules.ValidateDateOfBirth(p.DateOfBirth);
        if (p.NationalId is not null) NationalId = UserRules.NormalizeNationalId(p.NationalId);
        if (p.Gender is not null) Gender = UserRules.NormalizeGender(p.Gender);
    }

    public void SetAvatar(string? avatarUrl) => AvatarUrl = Guard.Optional(avatarUrl, UserRules.AvatarUrlMaxLength, "Ảnh đại diện");

    public void SetActive(bool isActive) => IsActive = isActive;

    public void SetPasswordHash(string passwordHash) =>
        PasswordHash = string.IsNullOrEmpty(passwordHash) ? throw new ArgumentException("Mật khẩu là bắt buộc.") : passwordHash;

    private static string NormalizeEmail(string? email)
    {
        var v = Guard.Text(email, 200, "Email").ToLowerInvariant();
        if (!v.Contains('@')) throw new ArgumentException("Email không đúng định dạng.");
        return v;
    }
}
