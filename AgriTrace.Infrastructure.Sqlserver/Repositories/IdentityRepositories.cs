using AgriTrace.Domain.Common;
using AgriTrace.Domain.Entities;
using AgriTrace.Domain.Interfaces;
using AgriTrace.Infrastructure.Sqlserver.Models;
using AgriTrace.Infrastructure.Sqlserver.Persistence;
using Microsoft.EntityFrameworkCore;

namespace AgriTrace.Infrastructure.Sqlserver.Repositories;

// Đọc dùng AsNoTracking; map Entity <-> DataModel thủ công (không dùng Mapster).
public class OrganizationRepository(ApplicationDbContext db) : IOrganizationRepository
{
    public async Task<Organization?> GetByIdAsync(int id, CancellationToken ct = default)
    {
        var m = await db.Organizations.AsNoTracking().FirstOrDefaultAsync(o => o.Id == id, ct);
        return m is null ? null : ToDomain(m);
    }

    public async Task<IReadOnlyDictionary<int, Organization>> GetByIdsAsync(IEnumerable<int> ids, CancellationToken ct = default)
    {
        var list = ids.Distinct().ToList();
        if (list.Count == 0) return new Dictionary<int, Organization>();
        var models = await db.Organizations.AsNoTracking().Where(o => list.Contains(o.Id)).ToListAsync(ct);
        return models.ToDictionary(m => m.Id, m => ToDomain(m));
    }

    public async Task<PagedResult<Organization>> ListAsync(string? type, string? status, string? search, int page, int pageSize, CancellationToken ct = default)
    {
        var q = db.Organizations.AsNoTracking().AsQueryable();
        if (!string.IsNullOrWhiteSpace(type)) q = q.Where(o => o.Type == type);
        if (!string.IsNullOrWhiteSpace(status)) q = q.Where(o => o.Status == status);
        if (!string.IsNullOrWhiteSpace(search))
            q = q.Where(o => o.Name.Contains(search)
                || (o.ContactEmail != null && o.ContactEmail.Contains(search))
                || (o.ContactPhone != null && o.ContactPhone.Contains(search)));

        var total = await q.CountAsync(ct);
        var items = await q.OrderByDescending(o => o.CreatedAt).ThenByDescending(o => o.Id).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return new PagedResult<Organization>(items.Select(ToDomain).ToList(), total);
    }

    public Task<bool> NameExistsAsync(string name, int? excludeId, CancellationToken ct = default) =>
        db.Organizations.AnyAsync(o => o.Name == name && (excludeId == null || o.Id != excludeId), ct);

    public async Task<Organization> AddAsync(Organization o, CancellationToken ct = default)
    {
        var m = new OrganizationDataModel
        {
            Name = o.Name, Type = o.Type, Status = o.Status, CreatedAt = o.CreatedAt,
            Address = o.Address, ContactPhone = o.ContactPhone, ContactEmail = o.ContactEmail,
        };
        db.Organizations.Add(m);
        await db.SaveChangesAsync(ct);
        return ToDomain(m);
    }

    public async Task UpdateAsync(Organization o, CancellationToken ct = default)
    {
        var m = await db.Organizations.FirstOrDefaultAsync(x => x.Id == o.Id, ct)
            ?? throw new InvalidOperationException($"Organization {o.Id} not found.");
        m.Name = o.Name;
        m.Type = o.Type;
        m.Status = o.Status;
        m.Address = o.Address;
        m.ContactPhone = o.ContactPhone;
        m.ContactEmail = o.ContactEmail;
        await db.SaveChangesAsync(ct);
    }

    private static Organization ToDomain(OrganizationDataModel m) =>
        new(m.Id, m.Name, m.Type, m.Status, m.CreatedAt, new OrganizationContact(m.Address, m.ContactPhone, m.ContactEmail));
}

public class UserRepository(ApplicationDbContext db) : IUserRepository
{
    public async Task<User?> GetByIdAsync(int id, CancellationToken ct = default)
    {
        var m = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == id, ct);
        return m is null ? null : ToDomain(m);
    }

    public async Task<IReadOnlyDictionary<int, User>> GetByIdsAsync(IEnumerable<int> ids, CancellationToken ct = default)
    {
        var list = ids.Distinct().ToArray();
        if (list.Length == 0) return new Dictionary<int, User>();
        var rows = await db.Users.AsNoTracking().Where(u => list.Contains(u.Id)).ToListAsync(ct);
        return rows.ToDictionary(u => u.Id, ToDomain);
    }

    public async Task<User?> GetByEmailAsync(string email, CancellationToken ct = default)
    {
        var m = await db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Email == email, ct);
        return m is null ? null : ToDomain(m);
    }

    public async Task<PagedResult<User>> ListAsync(int? organizationId, string? role, bool? isActive, string? search, int page, int pageSize, CancellationToken ct = default)
    {
        var q = db.Users.AsNoTracking().AsQueryable();
        if (organizationId.HasValue) q = q.Where(u => u.OrganizationId == organizationId);
        if (!string.IsNullOrWhiteSpace(role)) q = q.Where(u => u.Role == role);
        if (isActive.HasValue) q = q.Where(u => u.IsActive == isActive);
        if (!string.IsNullOrWhiteSpace(search))
            q = q.Where(u => (u.FullName != null && u.FullName.Contains(search)) || u.Email.Contains(search)
                || (u.PhoneNumber != null && u.PhoneNumber.Contains(search)));

        var total = await q.CountAsync(ct);
        var items = await q.OrderBy(u => u.Id).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return new PagedResult<User>(items.Select(ToDomain).ToList(), total);
    }

    public Task<bool> EmailExistsAsync(string email, CancellationToken ct = default) =>
        db.Users.AnyAsync(u => u.Email == email, ct);

    public Task<bool> PhoneExistsAsync(string phoneNumber, int? excludeId, CancellationToken ct = default) =>
        db.Users.AnyAsync(u => u.PhoneNumber == phoneNumber && (excludeId == null || u.Id != excludeId), ct);

    public Task<bool> NationalIdExistsAsync(string nationalId, int? excludeId, CancellationToken ct = default) =>
        db.Users.AnyAsync(u => u.NationalId == nationalId && (excludeId == null || u.Id != excludeId), ct);

    public async Task<User> AddAsync(User u, CancellationToken ct = default)
    {
        var m = new UserDataModel
        {
            FullName = u.FullName, Email = u.Email, PasswordHash = u.PasswordHash, Role = u.Role,
            OrganizationId = u.OrganizationId, IsActive = u.IsActive, CreatedAt = u.CreatedAt,
            PhoneNumber = u.PhoneNumber, Address = u.Address, DateOfBirth = u.DateOfBirth,
            NationalId = u.NationalId, Gender = u.Gender, AvatarUrl = u.AvatarUrl,
        };
        db.Users.Add(m);
        await db.SaveChangesAsync(ct);
        return ToDomain(m);
    }

    public async Task UpdateAsync(User u, CancellationToken ct = default)
    {
        var m = await db.Users.FirstOrDefaultAsync(x => x.Id == u.Id, ct)
            ?? throw new InvalidOperationException($"User {u.Id} not found.");
        m.FullName = u.FullName;
        m.PasswordHash = u.PasswordHash;
        m.Role = u.Role;
        m.OrganizationId = u.OrganizationId;
        m.IsActive = u.IsActive;
        m.PhoneNumber = u.PhoneNumber;
        m.Address = u.Address;
        m.DateOfBirth = u.DateOfBirth;
        m.NationalId = u.NationalId;
        m.Gender = u.Gender;
        m.AvatarUrl = u.AvatarUrl;
        await db.SaveChangesAsync(ct);
    }

    private static User ToDomain(UserDataModel m) =>
        new(m.Id, m.FullName ?? "", m.Email, m.PasswordHash ?? "", m.Role, m.OrganizationId, m.IsActive, m.CreatedAt,
            new UserProfile(m.PhoneNumber, m.Address, m.DateOfBirth, m.NationalId, m.Gender), m.AvatarUrl);
}

public class ProductRepository(ApplicationDbContext db) : IProductRepository
{
    public async Task<Product?> GetByIdAsync(int id, CancellationToken ct = default)
    {
        var m = await db.Products.AsNoTracking().FirstOrDefaultAsync(p => p.Id == id, ct);
        return m is null ? null : ToDomain(m);
    }

    public async Task<IReadOnlyDictionary<int, Product>> GetByIdsAsync(IEnumerable<int> ids, CancellationToken ct = default)
    {
        var list = ids.Distinct().ToList();
        if (list.Count == 0) return new Dictionary<int, Product>();
        var models = await db.Products.AsNoTracking().Where(p => list.Contains(p.Id)).ToListAsync(ct);
        return models.ToDictionary(m => m.Id, m => ToDomain(m));
    }

    public async Task<PagedResult<Product>> ListAsync(int? organizationId, string? category, string? search, int page, int pageSize, CancellationToken ct = default)
    {
        var q = db.Products.AsNoTracking().AsQueryable();
        if (organizationId.HasValue)
        {
            var orgType = await db.Organizations.AsNoTracking()
                .Where(o => o.Id == organizationId.Value)
                .Select(o => o.Type)
                .FirstOrDefaultAsync(ct);

            if (orgType is not null && orgType != OrganizationTypes.Farm)
            {
                q = q.Where(p => db.Batches.Any(b => b.ProductId == p.Id && (
                    b.CurrentOrganizationId == organizationId.Value
                    || db.SupplyChainEvents.Any(e => e.BatchId == b.Id && e.OrganizationId == organizationId.Value && e.EventType != "INSPECT"))));
            }
            else
            {
                q = q.Where(p => p.OrganizationId == organizationId);
            }
        }
        if (!string.IsNullOrWhiteSpace(category)) q = q.Where(p => p.Category == category);
        if (!string.IsNullOrWhiteSpace(search))
            q = q.Where(p => (p.Name != null && p.Name.Contains(search)) || (p.ProductCode != null && p.ProductCode.Contains(search)));

        var total = await q.CountAsync(ct);
        var items = await q.OrderBy(p => p.Id).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return new PagedResult<Product>(items.Select(ToDomain).ToList(), total);
    }

    public Task<bool> NameExistsInOrganizationAsync(int organizationId, string name, int? excludeId, CancellationToken ct = default) =>
        db.Products.AnyAsync(p => p.OrganizationId == organizationId && p.Name == name && (excludeId == null || p.Id != excludeId), ct);

    public async Task<Product> AddAsync(Product p, CancellationToken ct = default)
    {
        var m = new ProductDataModel
        {
            Name = p.Name, Category = p.Category, Unit = p.Unit, OrganizationId = p.OrganizationId,
            ProductCode = p.ProductCode, Variety = p.Variety, ShelfLifeDays = p.ShelfLifeDays,
            StorageCondition = p.StorageCondition, Description = p.Description, ImageUrl = p.ImageUrl,
        };
        db.Products.Add(m);
        await db.SaveChangesAsync(ct);
        return ToDomain(m);
    }

    public async Task UpdateAsync(Product p, CancellationToken ct = default)
    {
        var m = await db.Products.FirstOrDefaultAsync(x => x.Id == p.Id, ct)
            ?? throw new InvalidOperationException($"Product {p.Id} not found.");
        m.Name = p.Name;
        m.Category = p.Category;
        m.Unit = p.Unit;
        m.ProductCode = p.ProductCode;
        m.Variety = p.Variety;
        m.ShelfLifeDays = p.ShelfLifeDays;
        m.StorageCondition = p.StorageCondition;
        m.Description = p.Description;
        m.ImageUrl = p.ImageUrl;
        await db.SaveChangesAsync(ct);
    }

    public Task<bool> CodeExistsAsync(string productCode, int? excludeId, CancellationToken ct = default) =>
        db.Products.AnyAsync(p => p.ProductCode == productCode && (excludeId == null || p.Id != excludeId), ct);

    private static Product ToDomain(ProductDataModel m) =>
        new(m.Id, m.Name ?? "", m.Category, m.Unit, m.OrganizationId,
            new ProductDetails(m.ProductCode, m.Variety, m.ShelfLifeDays, m.StorageCondition, m.Description), m.ImageUrl);
}

public class RefreshTokenRepository(ApplicationDbContext db) : IRefreshTokenRepository
{
    public async Task AddAsync(RefreshToken t, CancellationToken ct = default)
    {
        db.RefreshTokens.Add(new RefreshTokenDataModel
        {
            UserId = t.UserId, TokenHash = t.TokenHash, JwtId = t.JwtId, CreatedAt = t.CreatedAt, ExpiresAt = t.ExpiresAt,
        });
        await db.SaveChangesAsync(ct);
    }

    public async Task<RefreshToken?> GetByHashAsync(string tokenHash, CancellationToken ct = default)
    {
        var m = await db.RefreshTokens.AsNoTracking().FirstOrDefaultAsync(t => t.TokenHash == tokenHash, ct);
        return m is null ? null : new RefreshToken(m.Id, m.UserId, m.TokenHash, m.JwtId, m.CreatedAt, m.ExpiresAt, m.RevokedAt);
    }

    public async Task UpdateAsync(RefreshToken t, CancellationToken ct = default)
    {
        var m = await db.RefreshTokens.FirstOrDefaultAsync(x => x.Id == t.Id, ct)
            ?? throw new InvalidOperationException($"RefreshToken {t.Id} not found.");
        m.RevokedAt = t.RevokedAt;
        await db.SaveChangesAsync(ct);
    }

    public Task RevokeAllForUserAsync(int userId, CancellationToken ct = default) =>
        db.RefreshTokens.Where(t => t.UserId == userId && t.RevokedAt == null)
            .ExecuteUpdateAsync(s => s.SetProperty(t => t.RevokedAt, DateTime.UtcNow), ct);
}
