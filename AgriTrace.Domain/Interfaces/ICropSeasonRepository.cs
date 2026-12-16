using AgriTrace.Domain.Common;
using AgriTrace.Domain.Entities;

namespace AgriTrace.Domain.Interfaces;

public interface ICropSeasonRepository
{
    Task<CropSeason?> GetByIdAsync(int id, CancellationToken ct = default);
    Task<PagedResult<CropSeason>> ListAsync(int? organizationId, int? productId, string? status, string? search,
        int page, int pageSize, CancellationToken ct = default);
    Task<bool> CodeExistsAsync(string seasonCode, CancellationToken ct = default);
    Task<int> CountByCodePrefixAsync(string prefix, CancellationToken ct = default);
    Task<CropSeason> AddAsync(CropSeason season, CancellationToken ct = default);
    Task UpdateAsync(CropSeason season, CancellationToken ct = default);
    Task<IReadOnlyList<SeasonLog>> GetLogsAsync(int seasonId, string? activityType, CancellationToken ct = default);
    Task<SeasonLog> AddLogAsync(SeasonLog log, CancellationToken ct = default);
    Task<IReadOnlyDictionary<int, DateTime>> GetSafeHarvestDatesAsync(IEnumerable<int> seasonIds, CancellationToken ct = default);
}
