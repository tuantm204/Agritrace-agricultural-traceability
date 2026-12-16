using AgriTrace.Domain.Common;
using AgriTrace.Domain.Entities;

namespace AgriTrace.Domain.Interfaces;

public interface IOrganizationRepository
{
    Task<Organization?> GetByIdAsync(int id, CancellationToken ct = default);
    Task<IReadOnlyDictionary<int, Organization>> GetByIdsAsync(IEnumerable<int> ids, CancellationToken ct = default);
    Task<PagedResult<Organization>> ListAsync(string? type, string? status, string? search, int page, int pageSize, CancellationToken ct = default);
    Task<bool> NameExistsAsync(string name, int? excludeId, CancellationToken ct = default);
    Task<Organization> AddAsync(Organization organization, CancellationToken ct = default);
    Task UpdateAsync(Organization organization, CancellationToken ct = default);
}

public interface IUserRepository
{
    Task<User?> GetByIdAsync(int id, CancellationToken ct = default);
    Task<IReadOnlyDictionary<int, User>> GetByIdsAsync(IEnumerable<int> ids, CancellationToken ct = default);
    Task<User?> GetByEmailAsync(string email, CancellationToken ct = default);
    Task<PagedResult<User>> ListAsync(int? organizationId, string? role, bool? isActive, string? search, int page, int pageSize, CancellationToken ct = default);
    Task<bool> EmailExistsAsync(string email, CancellationToken ct = default);
    Task<bool> PhoneExistsAsync(string phoneNumber, int? excludeId, CancellationToken ct = default);
    Task<bool> NationalIdExistsAsync(string nationalId, int? excludeId, CancellationToken ct = default);
    Task<User> AddAsync(User user, CancellationToken ct = default);
    Task UpdateAsync(User user, CancellationToken ct = default);
}

public interface IProductRepository
{
    Task<Product?> GetByIdAsync(int id, CancellationToken ct = default);
    Task<IReadOnlyDictionary<int, Product>> GetByIdsAsync(IEnumerable<int> ids, CancellationToken ct = default);
    Task<PagedResult<Product>> ListAsync(int? organizationId, string? category, string? search, int page, int pageSize, CancellationToken ct = default);
    Task<bool> NameExistsInOrganizationAsync(int organizationId, string name, int? excludeId, CancellationToken ct = default);
    Task<bool> CodeExistsAsync(string productCode, int? excludeId, CancellationToken ct = default);
    Task<Product> AddAsync(Product product, CancellationToken ct = default);
    Task UpdateAsync(Product product, CancellationToken ct = default);
}

public interface IRefreshTokenRepository
{
    Task AddAsync(RefreshToken token, CancellationToken ct = default);
    Task<RefreshToken?> GetByHashAsync(string tokenHash, CancellationToken ct = default);
    Task UpdateAsync(RefreshToken token, CancellationToken ct = default);
    Task RevokeAllForUserAsync(int userId, CancellationToken ct = default);
}
