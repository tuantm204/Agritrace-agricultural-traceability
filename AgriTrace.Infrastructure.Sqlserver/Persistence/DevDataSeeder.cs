using Microsoft.EntityFrameworkCore;

namespace AgriTrace.Infrastructure.Sqlserver.Persistence;

// Chỉ dùng khi phát triển: AgriDB.sql tạo user với PasswordHash = 'PLACEHOLDER_HASH'.
// Thay bằng hash thật của mật khẩu lấy từ cấu hình Seed:DevPassword (không hard-code trong mã nguồn).
public static class DevDataSeeder
{
    public const string PlaceholderHash = "PLACEHOLDER_HASH";

    public static async Task<int> SeedPasswordsAsync(ApplicationDbContext db, Func<string, string> hash, string password, CancellationToken ct = default)
    {
        var users = await db.Users.Where(u => u.PasswordHash == PlaceholderHash).ToListAsync(ct);
        foreach (var u in users) u.PasswordHash = hash(password);
        if (users.Count > 0) await db.SaveChangesAsync(ct);
        return users.Count;
    }
}
