using AgriTrace.Domain.Common;

namespace AgriTrace.Domain.Entities;

public record OrganizationContact(string? Address, string? ContactPhone, string? ContactEmail);

public class Organization
{
    public const int AddressMaxLength = 500;
    public const int ContactPhoneMaxLength = 15;
    public const int ContactEmailMaxLength = 200;

    public int Id { get; private set; }
    public string Name { get; private set; }
    public string Type { get; private set; }
    public string Status { get; private set; }
    public DateTime CreatedAt { get; private set; }
    public string? Address { get; private set; }
    public string? ContactPhone { get; private set; }
    public string? ContactEmail { get; private set; }

    // Tạo mới.
    // Tạo mới bắt buộc đủ địa chỉ, SĐT và email liên hệ.
    public Organization(string name, string type, OrganizationContact contact)
    {
        Name = Guard.Text(name, 200, "Tên tổ chức");
        Type = Guard.Choice(type, OrganizationTypes.All, "Loại tổ chức");
        Status = OrganizationStatuses.Active;
        CreatedAt = DateTime.UtcNow;
        SetContact(contact, required: true);
    }

    // Dựng lại từ database.
    public Organization(int id, string name, string type, string status, DateTime createdAt, OrganizationContact? contact = null)
    {
        Id = id;
        Name = name;
        Type = type;
        Status = status;
        CreatedAt = createdAt;
        Address = contact?.Address;
        ContactPhone = contact?.ContactPhone;
        ContactEmail = contact?.ContactEmail;
    }

    // Ghi đè toàn bộ thông tin liên hệ; trường rỗng = xóa.
    public void Update(string name, string type, OrganizationContact? contact)
    {
        Name = Guard.Text(name, 200, "Tên tổ chức");
        Type = Guard.Choice(type, OrganizationTypes.All, "Loại tổ chức");
        SetContact(contact);
    }

    public void ChangeStatus(string status) =>
        Status = Guard.Choice(status, OrganizationStatuses.All, "Trạng thái");

    private void SetContact(OrganizationContact? c, bool required = false)
    {
        Address = required
            ? Guard.Text(c?.Address, AddressMaxLength, "Địa chỉ")
            : Guard.Optional(c?.Address, AddressMaxLength, "Địa chỉ");
        ContactPhone = NormalizePhone(c?.ContactPhone, required);
        ContactEmail = NormalizeEmail(c?.ContactEmail, required);
    }

    private static string? NormalizePhone(string? phone, bool required)
    {
        var raw = Guard.Optional(phone, 30, "Số điện thoại liên hệ");
        if (raw is null)
            return required ? throw new ArgumentException("Số điện thoại liên hệ là bắt buộc.") : null;
        var v = new string(raw.Where(ch => ch is not (' ' or '.' or '-')).ToArray());
        var digits = v.StartsWith('+') ? v[1..] : v;
        if (digits.Length is < 9 or > 14 || !digits.All(char.IsAsciiDigit))
            throw new ArgumentException("Số điện thoại liên hệ phải gồm 9–14 chữ số.");
        return v;
    }

    private static string? NormalizeEmail(string? email, bool required)
    {
        var v = Guard.Optional(email, ContactEmailMaxLength, "Email liên hệ")?.ToLowerInvariant();
        if (v is null)
            return required ? throw new ArgumentException("Email liên hệ là bắt buộc.") : null;
        var at = v.IndexOf('@');
        if (v.Contains(' ') || at <= 0 || at == v.Length - 1)
            throw new ArgumentException("Email liên hệ không đúng định dạng.");
        return v;
    }
}
