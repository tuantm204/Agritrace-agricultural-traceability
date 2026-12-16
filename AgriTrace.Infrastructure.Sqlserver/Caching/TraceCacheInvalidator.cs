using System.Data.Common;
using AgriTrace.Application.Abstractions;
using AgriTrace.Infrastructure.Sqlserver.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;

namespace AgriTrace.Infrastructure.Sqlserver.Caching;

// Xoá trace:{batchId} sau khi ghi Batch/Event/Inspection/Certificate/Recall; nếu đang trong transaction thì đợi commit.
public sealed class TraceCacheInvalidator(ICacheService cache) : SaveChangesInterceptor, IDbTransactionInterceptor
{
    private readonly HashSet<int> _pending = new();
    private readonly HashSet<int> _pendingSeasons = new();

    public override InterceptionResult<int> SavingChanges(DbContextEventData eventData, InterceptionResult<int> result)
    {
        Collect(eventData.Context);
        return result;
    }

    public override ValueTask<InterceptionResult<int>> SavingChangesAsync(DbContextEventData eventData,
        InterceptionResult<int> result, CancellationToken cancellationToken = default)
    {
        Collect(eventData.Context);
        return ValueTask.FromResult(result);
    }

    public override int SavedChanges(SaveChangesCompletedEventData eventData, int result)
    {
        ResolveSeasons(eventData.Context);
        if (eventData.Context?.Database.CurrentTransaction is null) FlushAsync(default).GetAwaiter().GetResult();
        return result;
    }

    public override async ValueTask<int> SavedChangesAsync(SaveChangesCompletedEventData eventData, int result,
        CancellationToken cancellationToken = default)
    {
        await ResolveSeasonsAsync(eventData.Context, cancellationToken);
        if (eventData.Context?.Database.CurrentTransaction is null) await FlushAsync(cancellationToken);
        return result;
    }

    public void TransactionCommitted(DbTransaction transaction, TransactionEndEventData eventData) =>
        FlushAsync(default).GetAwaiter().GetResult();

    public Task TransactionCommittedAsync(DbTransaction transaction, TransactionEndEventData eventData,
        CancellationToken cancellationToken = default) => FlushAsync(cancellationToken);

    public void TransactionRolledBack(DbTransaction transaction, TransactionEndEventData eventData)
    {
        _pending.Clear();
        _pendingSeasons.Clear();
    }

    public Task TransactionRolledBackAsync(DbTransaction transaction, TransactionEndEventData eventData,
        CancellationToken cancellationToken = default)
    {
        _pending.Clear();
        _pendingSeasons.Clear();
        return Task.CompletedTask;
    }

    private void Collect(DbContext? context)
    {
        if (context is null) return;
        foreach (var entry in context.ChangeTracker.Entries())
        {
            if (entry.State is not (EntityState.Added or EntityState.Modified or EntityState.Deleted)) continue;
            int? batchId = entry.Entity switch
            {
                BatchDataModel b => b.Id,
                SupplyChainEventDataModel e => e.BatchId,
                InspectionDataModel i => i.BatchId,
                CertificateDataModel c => c.BatchId,
                RecallDataModel r => r.BatchId,
                _ => null,
            };
            if (batchId is > 0) _pending.Add(batchId.Value);
            int? seasonId = entry.Entity switch { CropSeasonDataModel s => s.Id, SeasonLogDataModel l => l.SeasonId, _ => null };
            if (seasonId is > 0) _pendingSeasons.Add(seasonId.Value);
        }
    }

    private void ResolveSeasons(DbContext? context)
    {
        if (context is null || _pendingSeasons.Count == 0) return;
        var ids = _pendingSeasons.ToArray();
        _pendingSeasons.Clear();
        foreach (var id in context.Set<BatchDataModel>().AsNoTracking()
                     .Where(b => b.SeasonId != null && ids.Contains(b.SeasonId.Value)).Select(b => b.Id).ToList())
            _pending.Add(id);
    }

    private async Task ResolveSeasonsAsync(DbContext? context, CancellationToken ct)
    {
        if (context is null || _pendingSeasons.Count == 0) return;
        var ids = _pendingSeasons.ToArray();
        _pendingSeasons.Clear();
        foreach (var id in await context.Set<BatchDataModel>().AsNoTracking()
                     .Where(b => b.SeasonId != null && ids.Contains(b.SeasonId.Value)).Select(b => b.Id).ToListAsync(ct))
            _pending.Add(id);
    }

    private async Task FlushAsync(CancellationToken ct)
    {
        if (_pending.Count == 0) return;
        var keys = _pending.Select(CacheKeys.PublicTrace).ToList();
        _pending.Clear();
        await cache.RemoveAsync(keys, ct);
    }
}
