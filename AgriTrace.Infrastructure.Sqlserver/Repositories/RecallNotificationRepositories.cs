using AgriTrace.Domain.Entities;
using AgriTrace.Domain.Interfaces;
using AgriTrace.Infrastructure.Sqlserver.Models;
using AgriTrace.Infrastructure.Sqlserver.Persistence;
using Microsoft.EntityFrameworkCore;

namespace AgriTrace.Infrastructure.Sqlserver.Repositories;

public sealed class RecallRepository(ApplicationDbContext db) : IRecallRepository
{
    public async Task<IReadOnlyList<Recall>> ListAsync(CancellationToken ct = default)
    {
        var rows = await db.Recalls.AsNoTracking().OrderByDescending(x => x.CreatedAt).ToListAsync(ct);
        return rows.Select(ToDomain).ToList();
    }

    public async Task<Recall?> GetByIdAsync(int id, CancellationToken ct = default)
    {
        var row = await db.Recalls.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id, ct);
        return row is null ? null : ToDomain(row);
    }

    // Lan truyền xuôi theo phả hệ: chính lô bị thu hồi + mọi lô tách (SPLIT) và gộp (MERGE) từ lô đó (đệ quy).
    public async Task<IReadOnlyList<int>> GetRelatedBatchIdsAsync(int batchId, CancellationToken ct = default)
    {
        var affected = new HashSet<int> { batchId };
        var queue = new Queue<int>();
        queue.Enqueue(batchId);
        while (queue.TryDequeue(out var current))
        {
            var targets = await db.BatchRelations.AsNoTracking()
                .Where(x => x.SourceBatchId == current)
                .Select(x => x.TargetBatchId)
                .ToListAsync(ct);
            foreach (var targetId in targets)
            {
                if (affected.Add(targetId)) queue.Enqueue(targetId);
            }
            var children = await db.Batches.AsNoTracking()
                .Where(x => x.ParentBatchId == current)
                .Select(x => x.Id)
                .ToListAsync(ct);
            foreach (var childId in children)
            {
                if (affected.Add(childId)) queue.Enqueue(childId);
            }
        }
        return affected.ToArray();
    }

    private async Task<HashSet<int>> GetAncestorIdsIncludingSelfAsync(int batchId, CancellationToken ct)
    {
        var ancestors = new HashSet<int> { batchId };
        var queue = new Queue<int>();
        queue.Enqueue(batchId);
        while (queue.TryDequeue(out var current))
        {
            var sources = await db.BatchRelations.AsNoTracking()
                .Where(x => x.TargetBatchId == current)
                .Select(x => x.SourceBatchId)
                .ToListAsync(ct);
            foreach (var sourceId in sources)
            {
                if (ancestors.Add(sourceId)) queue.Enqueue(sourceId);
            }
            var parentId = await db.Batches.AsNoTracking()
                .Where(x => x.Id == current && x.ParentBatchId != null)
                .Select(x => x.ParentBatchId!.Value)
                .FirstOrDefaultAsync(ct);
            if (parentId > 0 && ancestors.Add(parentId)) queue.Enqueue(parentId);
        }
        return ancestors;
    }

    public async Task<Recall?> GetOpenByBatchAsync(int batchId, CancellationToken ct = default)
    {
        var row = await db.Recalls.AsNoTracking().FirstOrDefaultAsync(x => x.BatchId == batchId && x.Status == "OPEN", ct);
        return row is null ? null : ToDomain(row);
    }

    public async Task<Recall> AddWithNotificationsAsync(Recall recall, IReadOnlyCollection<int> batchIds,
        IReadOnlyCollection<int> recipientIds, string batchCode, CancellationToken ct = default)
    {
        await using var tx = await db.Database.BeginTransactionAsync(System.Data.IsolationLevel.Serializable, ct);
        if (await db.Recalls.AnyAsync(x => x.BatchId == recall.BatchId && x.Status == "OPEN", ct))
            throw new InvalidOperationException("Batch already has an open recall.");
        var row = new RecallDataModel { BatchId = recall.BatchId, Reason = recall.Reason, Severity = recall.Severity,
            CreatedBy = recall.CreatedBy, CreatedAt = recall.CreatedAt, Status = recall.Status, ResolvedAt = recall.ResolvedAt };
        db.Recalls.Add(row);
        var targetBatches = await db.Batches.Where(x => batchIds.Contains(x.Id)).ToListAsync(ct);
        foreach (var batch in targetBatches)
        {
            batch.IsRecalled = true;
            batch.RecallStatus = "RECALLED";
        }
        db.Notifications.AddRange(recipientIds.Distinct().Select(userId => new NotificationDataModel
        {
            UserId = userId, Title = "Thu hồi sản phẩm", Message = $"Lô hàng {batchCode} đã bị thu hồi ({recall.Severity}).",
            IsRead = false, CreatedAt = recall.CreatedAt,
        }));
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return ToDomain(row);
    }

    public async Task UpdateAsync(Recall recall, IReadOnlyCollection<int> batchIds, CancellationToken ct = default)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var row = await db.Recalls.FirstOrDefaultAsync(x => x.Id == recall.Id, ct) ?? throw new InvalidOperationException("Recall missing.");
        if (row.Status != "OPEN") throw new InvalidOperationException("Recall is no longer open.");
        row.Status = recall.Status;
        row.ResolvedAt = recall.ResolvedAt;
        if (recall.Status == "RESOLVED")
        {
            var batches = await db.Batches.Where(x => batchIds.Contains(x.Id)).ToListAsync(ct);
            foreach (var batch in batches)
            {
                var ancestorIds = await GetAncestorIdsIncludingSelfAsync(batch.Id, ct);
                var hasOtherOpenRecall = await db.Recalls.AnyAsync(
                    x => ancestorIds.Contains(x.BatchId) && x.Id != recall.Id && x.Status == "OPEN", ct);
                if (!hasOtherOpenRecall)
                {
                    batch.IsRecalled = false;
                    batch.RecallStatus = "RESOLVED";
                }
            }
        }
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    private static Recall ToDomain(RecallDataModel x) => new(x.Id, x.BatchId, x.Reason, x.Severity, x.CreatedBy,
        x.CreatedAt ?? DateTime.UtcNow, x.Status, x.ResolvedAt);
}

public sealed class NotificationRepository(ApplicationDbContext db) : INotificationRepository
{
    public async Task<(IReadOnlyList<Notification> Items, int TotalCount)> ListAsync(int userId, int page, int pageSize, CancellationToken ct = default)
    {
        var q = db.Notifications.AsNoTracking().Where(x => x.UserId == userId);
        var total = await q.CountAsync(ct);
        var rows = await q.OrderByDescending(x => x.CreatedAt).ThenByDescending(x => x.Id)
            .Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return (rows.Select(ToDomain).ToList(), total);
    }

    public Task<int> CountUnreadAsync(int userId, CancellationToken ct = default) =>
        db.Notifications.CountAsync(x => x.UserId == userId && !x.IsRead, ct);

    public async Task<bool> MarkReadAsync(int id, int userId, CancellationToken ct = default)
    {
        var row = await db.Notifications.FirstOrDefaultAsync(x => x.Id == id && x.UserId == userId, ct);
        if (row is null) return false;
        row.IsRead = true;
        await db.SaveChangesAsync(ct);
        return true;
    }

    public async Task MarkAllReadAsync(int userId, CancellationToken ct = default)
    {
        await db.Notifications.Where(x => x.UserId == userId && !x.IsRead).ExecuteUpdateAsync(s => s.SetProperty(x => x.IsRead, true), ct);
    }

    public async Task AddForUsersAsync(IEnumerable<int> userIds, string title, string message, CancellationToken ct = default)
    {
        var ids = userIds.Distinct().ToArray();
        if (ids.Length == 0) return;
        var now = DateTime.UtcNow;
        foreach (var uid in ids)
        {
            db.Notifications.Add(new NotificationDataModel
            {
                UserId = uid,
                Title = title,
                Message = message,
                IsRead = false,
                CreatedAt = now,
            });
        }
        await db.SaveChangesAsync(ct);
    }

    private static Notification ToDomain(NotificationDataModel x) => new(x.Id, x.UserId, x.Title, x.Message, x.IsRead, x.CreatedAt ?? DateTime.UtcNow);
}
