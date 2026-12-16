namespace AgriTrace.Application.Common;

// Chính sách mật khẩu dùng chung cho tạo tài khoản / đổi mật khẩu.
public static class PasswordPolicy
{
    public const int MinLength = 8;
    public const int MaxLength = 72; // giới hạn của BCrypt

    public static void Validate(string? password, string? email = null)
    {
        if (string.IsNullOrEmpty(password) || password.Length < MinLength)
            throw new ArgumentException($"Mật khẩu tối thiểu {MinLength} ký tự.");
        if (password.Length > MaxLength)
            throw new ArgumentException($"Mật khẩu tối đa {MaxLength} ký tự.");
        if (password.Any(char.IsWhiteSpace))
            throw new ArgumentException("Mật khẩu không được chứa khoảng trắng.");
        if (!password.Any(char.IsUpper) || !password.Any(char.IsLower) || !password.Any(char.IsDigit) || password.All(char.IsLetterOrDigit))
            throw new ArgumentException("Mật khẩu phải có chữ hoa, chữ thường, chữ số và ký tự đặc biệt.");

        var local = email?.Split('@')[0].Trim();
        if (local is { Length: >= 3 } && password.Contains(local, StringComparison.OrdinalIgnoreCase))
            throw new ArgumentException("Mật khẩu không được chứa tên email.");
    }
}
