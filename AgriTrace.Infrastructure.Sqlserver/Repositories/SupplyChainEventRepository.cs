using AgriTrace.Domain.Entities;
using AgriTrace.Domain.Interfaces;
using AgriTrace.Infrastructure.Sqlserver.Models;
using AgriTrace.Infrastructure.Sqlserver.Persistence;
using Microsoft.EntityFrameworkCore;

namespace AgriTrace.Infrastructure.Sqlserver.Repositories;

public sealed class SupplyChainEventRepository(ApplicationDbContext db) : ISupplyChainEventRepository
{
    public async Task<IReadOnlyList<SupplyChainEvent>> GetByBatchAsync(int batchId, int skip, int take, CancellationToken ct = default)
    {
        var rows = await db.SupplyChainEvents.AsNoTracking().Where(e => e.BatchId == batchId)
            .OrderBy(e => e.Id).Skip(skip).Take(take).ToListAsync(ct);
        return rows.Select(ToDomain).ToList();
    }

    public async Task<IReadOnlyList<SupplyChainEvent>> GetByBatchIdsAsync(IEnumerable<int> batchIds, CancellationToken ct = default)
    {
        var ids = batchIds.Distinct().ToArray();
        if (ids.Length == 0) return Array.Empty<SupplyChainEvent>();
        var rows = await db.SupplyChainEvents.AsNoTracking()
            .Where(e => ids.Contains(e.BatchId))
            .OrderBy(e => e.CreatedAt).ThenBy(e => e.Id)
            .ToListAsync(ct);
        return rows.Select(ToDomain).ToList();
    }

    public Task<int> CountByBatchAsync(int batchId, CancellationToken ct = default) =>
        db.SupplyChainEvents.CountAsync(e => e.BatchId == batchId, ct);

    public Task<string?> GetLatestHashAsync(int batchId, CancellationToken ct = default) =>
        db.SupplyChainEvents.Where(e => e.BatchId == batchId).OrderByDescending(e => e.Id)
            .Select(e => e.CurrentHash).FirstOrDefaultAsync(ct);

    public async Task<SupplyChainEvent> AddForBatchOperationAsync(SupplyChainEvent supplyChainEvent, CancellationToken ct = default)
    {
        var latestHash = await db.SupplyChainEvents.Where(e => e.BatchId == supplyChainEvent.BatchId)
            .OrderByDescending(e => e.Id).Select(e => e.CurrentHash).FirstOrDefaultAsync(ct);
        if (latestHash != supplyChainEvent.PreviousHash) throw new InvalidOperationException("Hash chain changed while recording the event.");
        var row = ToDataModel(supplyChainEvent);
        db.SupplyChainEvents.Add(row);
        await db.SaveChangesAsync(ct);
        return ToDomain(row);
    }

    public async Task<SupplyChainEvent> AddAsync(SupplyChainEvent e, CancellationToken ct = default)
    {
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        var latestHash = await db.SupplyChainEvents.Where(x => x.BatchId == e.BatchId).OrderByDescending(x => x.Id)
            .Select(x => x.CurrentHash).FirstOrDefaultAsync(ct);
        if (latestHash != e.PreviousHash) throw new InvalidOperationException("Hash chain changed while recording the event.");
        var row = ToDataModel(e);
        db.SupplyChainEvents.Add(row);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return ToDomain(row);
    }

    private static SupplyChainEventDataModel ToDataModel(SupplyChainEvent e) => new()
    {
        BatchId = e.BatchId, EventType = e.EventType, OrganizationId = e.OrganizationId, UserId = e.UserId,
        EventData = e.EventData, Location = e.Location, PreviousHash = e.PreviousHash, CurrentHash = e.CurrentHash, CreatedAt = e.CreatedAt,
    };

    private static SupplyChainEvent ToDomain(SupplyChainEventDataModel e) =>
        new(e.Id, e.BatchId, e.EventType, e.OrganizationId, e.UserId, e.EventData, e.Location,
            e.PreviousHash, e.CurrentHash, e.CreatedAt ?? DateTime.UtcNow);
}
