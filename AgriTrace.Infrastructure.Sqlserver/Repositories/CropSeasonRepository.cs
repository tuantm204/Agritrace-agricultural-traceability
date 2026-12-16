using AgriTrace.Domain.Common;
using AgriTrace.Domain.Entities;
using AgriTrace.Domain.Interfaces;
using AgriTrace.Infrastructure.Sqlserver.Models;
using AgriTrace.Infrastructure.Sqlserver.Persistence;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace AgriTrace.Infrastructure.Sqlserver.Repositories;

public class CropSeasonRepository(ApplicationDbContext db) : ICropSeasonRepository
{
    public async Task<CropSeason?> GetByIdAsync(int id, CancellationToken ct = default)
    {
        var m = await db.CropSeasons.AsNoTracking().FirstOrDefaultAsync(s => s.Id == id, ct);
        return m is null ? null : ToDomain(m);
    }

    public async Task<PagedResult<CropSeason>> ListAsync(int? organizationId, int? productId, string? status, string? search,
        int page, int pageSize, CancellationToken ct = default)
    {
        var q = db.CropSeasons.AsNoTracking().AsQueryable();
        if (organizationId.HasValue) q = q.Where(s => s.OrganizationId == organizationId);
        if (productId.HasValue) q = q.Where(s => s.ProductId == productId);
        if (!string.IsNullOrWhiteSpace(status)) q = q.Where(s => s.Status == status);
        if (!string.IsNullOrWhiteSpace(search))
            q = q.Where(s => s.SeasonCode.Contains(search) || s.Name.Contains(search) || s.PlotName.Contains(search));

        var total = await q.CountAsync(ct);
        var items = await q.OrderByDescending(s => s.StartDate).ThenByDescending(s => s.Id)
            .Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return new PagedResult<CropSeason>(items.Select(ToDomain).ToList(), total);
    }

    public Task<bool> CodeExistsAsync(string seasonCode, CancellationToken ct = default) =>
        db.CropSeasons.AnyAsync(s => s.SeasonCode == seasonCode, ct);

    public Task<int> CountByCodePrefixAsync(string prefix, CancellationToken ct = default) =>
        db.CropSeasons.CountAsync(s => s.SeasonCode.StartsWith(prefix), ct);

    public async Task<CropSeason> AddAsync(CropSeason s, CancellationToken ct = default)
    {
        var m = new CropSeasonDataModel { SeasonCode = s.SeasonCode, OrganizationId = s.OrganizationId, ProductId = s.ProductId, CreatedBy = s.CreatedBy, CreatedAt = s.CreatedAt };
        Copy(s, m);
        db.CropSeasons.Add(m);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (ex.InnerException is SqlException { Number: 2601 or 2627 })
        {
            db.Entry(m).State = EntityState.Detached;
            throw new DuplicateCodeException(s.SeasonCode);
        }
        return ToDomain(m);
    }

    public async Task UpdateAsync(CropSeason s, CancellationToken ct = default)
    {
        var m = await db.CropSeasons.FirstOrDefaultAsync(x => x.Id == s.Id, ct)
            ?? throw new InvalidOperationException($"CropSeason {s.Id} not found.");
        Copy(s, m);
        await db.SaveChangesAsync(ct);
    }

    public async Task<IReadOnlyList<SeasonLog>> GetLogsAsync(int seasonId, string? activityType, CancellationToken ct = default)
    {
        var q = db.SeasonLogs.AsNoTracking().Where(l => l.SeasonId == seasonId);
        if (!string.IsNullOrWhiteSpace(activityType)) q = q.Where(l => l.ActivityType == activityType);
        var rows = await q.OrderByDescending(l => l.ActivityDate).ThenByDescending(l => l.Id).ToListAsync(ct);
        return rows.Select(ToDomain).ToList();
    }

    public async Task<SeasonLog> AddLogAsync(SeasonLog l, CancellationToken ct = default)
    {
        var row = new SeasonLogDataModel
        {
            SeasonId = l.SeasonId, ActivityType = l.ActivityType, ActivityDate = l.ActivityDate, Description = l.Description,
            MaterialName = l.MaterialName, MaterialQuantity = l.MaterialQuantity, MaterialUnit = l.MaterialUnit,
            PreHarvestIntervalDays = l.PreHarvestIntervalDays, ImageUrl = l.ImageUrl, CreatedBy = l.CreatedBy, CreatedAt = l.CreatedAt,
        };
        db.SeasonLogs.Add(row);
        await db.SaveChangesAsync(ct);
        return ToDomain(row);
    }

    public async Task<IReadOnlyDictionary<int, DateTime>> GetSafeHarvestDatesAsync(IEnumerable<int> seasonIds, CancellationToken ct = default)
    {
        var ids = seasonIds.Distinct().ToArray();
        if (ids.Length == 0) return new Dictionary<int, DateTime>();
        var rows = await db.SeasonLogs.AsNoTracking()
            .Where(l => ids.Contains(l.SeasonId) && l.PreHarvestIntervalDays != null)
            .Select(l => new { l.SeasonId, l.ActivityDate, Days = l.PreHarvestIntervalDays!.Value })
            .ToListAsync(ct);
        return rows.GroupBy(r => r.SeasonId)
            .ToDictionary(g => g.Key, g => g.Max(r => r.ActivityDate.Date.AddDays(r.Days)));
    }

    private static void Copy(CropSeason s, CropSeasonDataModel m)
    {
        m.Name = s.Name;
        m.PlotName = s.PlotName;
        m.PlotLocation = s.PlotLocation;
        m.AreaHectares = s.AreaHectares;
        m.SeedSource = s.SeedSource;
        m.ExpectedYieldKg = s.ExpectedYieldKg;
        m.StartDate = s.StartDate;
        m.ExpectedHarvestDate = s.ExpectedHarvestDate;
        m.ActualHarvestDate = s.ActualHarvestDate;
        m.ActualYieldKg = s.ActualYieldKg;
        m.Status = s.Status;
        m.Notes = s.Notes;
        m.UpdatedAt = s.UpdatedAt;
    }

    private static CropSeason ToDomain(CropSeasonDataModel m) =>
        new(m.Id, m.SeasonCode, m.OrganizationId, m.ProductId,
            new CropSeasonDetails(m.Name, m.PlotName, m.PlotLocation, m.AreaHectares, m.SeedSource, m.ExpectedYieldKg,
                m.StartDate, m.ExpectedHarvestDate, m.Notes),
            m.ActualHarvestDate, m.ActualYieldKg, m.Status, m.CreatedBy, m.CreatedAt, m.UpdatedAt);

    private static SeasonLog ToDomain(SeasonLogDataModel r) =>
        new(r.Id, r.SeasonId, r.ActivityType, r.ActivityDate, r.Description, r.MaterialName, r.MaterialQuantity,
            r.MaterialUnit, r.PreHarvestIntervalDays, r.ImageUrl, r.CreatedBy, r.CreatedAt);
}
