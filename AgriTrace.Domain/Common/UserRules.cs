using System.Text.RegularExpressions;

namespace AgriTrace.Domain.Common;

public static class Genders
{
    public const string Male = "MALE";
    public const string Female = "FEMALE";
    public const string Other = "OTHER";

    public static readonly string[] All = { Male, Female, Other };
}

// Chuẩn hóa và kiểm tra thông tin cá nhân của người dùng; sai thì ném ArgumentException.
public static class UserRules
{
    public const int MinAge = 18;
    public const int MaxAge = 100;
    public const int AddressMaxLength = 500;
    public const int AvatarUrlMaxLength = 500;

    private static readonly Regex VnMobile = new("^0[35789][0-9]{8}$", RegexOptions.Compiled);

    public static string NormalizePhone(string? value)
    {
        var v = new string((value ?? "").Where(c => !char.IsWhiteSpace(c) && c != '.' && c != '-').ToArray());
        if (v.Length == 0) throw new ArgumentException("Số điện thoại là bắt buộc.");
        if (v.StartsWith("+84")) v = "0" + v[3..];
        else if (v.StartsWith("84") && v.Length == 11) v = "0" + v[2..];
        if (!VnMobile.IsMatch(v))
            throw new ArgumentException("Số điện thoại không hợp lệ (10 chữ số, bắt đầu bằng 03/05/07/08/09).");
        return v;
    }

    public static string NormalizeNationalId(string? value)
    {
        var v = (value ?? "").Replace(" ", "").Trim();
        if (v.Length == 0) throw new ArgumentException("Số CCCD/CMND là bắt buộc.");
        if ((v.Length != 12 && v.Length != 9) || !v.All(char.IsAsciiDigit))
            throw new ArgumentException("CCCD phải gồm 12 chữ số (hoặc CMND cũ 9 chữ số).");
        return v;
    }

    public static DateOnly ValidateDateOfBirth(DateOnly? value)
    {
        if (value is not DateOnly dob) throw new ArgumentException("Ngày sinh là bắt buộc.");
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        if (dob > today) throw new ArgumentException("Ngày sinh không được ở tương lai.");
        var age = today.Year - dob.Year;
        if (dob > today.AddYears(-age)) age--;
        if (age < MinAge) throw new ArgumentException($"Người dùng phải đủ {MinAge} tuổi.");
        if (age > MaxAge) throw new ArgumentException("Ngày sinh không hợp lệ.");
        return dob;
    }

    public static string NormalizeGender(string? value) => Guard.Choice(value, Genders.All, "Giới tính");

    public static string? MaskNationalId(string? value) =>
        value is null || value.Length <= 4 ? value : new string('*', value.Length - 4) + value[^4..];
}
