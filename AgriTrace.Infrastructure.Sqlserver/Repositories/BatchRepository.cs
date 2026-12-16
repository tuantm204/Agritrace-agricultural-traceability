using System.Text.Json;
using AgriTrace.Domain.Common;
using AgriTrace.Domain.Entities;
using AgriTrace.Domain.Interfaces;
using AgriTrace.Infrastructure.Sqlserver.Models;
using AgriTrace.Infrastructure.Sqlserver.Persistence;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace AgriTrace.Infrastructure.Sqlserver.Repositories;

public class BatchRepository(ApplicationDbContext db) : IBatchRepository
{
    public async Task<Batch?> GetByIdAsync(int id, CancellationToken ct = default)
    {
        var m = await db.Batches.AsNoTracking().FirstOrDefaultAsync(b => b.Id == id, ct);
        return m is null ? null : ToDomain(m);
    }

    public async Task<PagedResult<Batch>> ListAsync(int? productId, int? organizationId, string? batchCode, DateTime? fromDate, DateTime? toDate,
        int page, int pageSize, bool excludeEmpty = false, CancellationToken ct = default)
    {
        var q = db.Batches.AsNoTracking().AsQueryable();
        if (productId.HasValue) q = q.Where(b => b.ProductId == productId);
        if (organizationId.HasValue)
            q = q.Where(b => b.CurrentOrganizationId == organizationId
                || db.Products.Any(p => p.Id == b.ProductId && p.OrganizationId == organizationId)
                || db.SupplyChainEvents.Any(e => e.BatchId == b.Id
                    && e.OrganizationId == organizationId
                    && e.EventType != "INSPECT"
                    && (e.EventData == null || !e.EventData.Contains("\"TRANSFER_REJECTED\""))));
        if (!string.IsNullOrWhiteSpace(batchCode)) q = q.Where(b => b.BatchCode.Contains(batchCode));
        if (fromDate.HasValue) q = q.Where(b => b.CreatedAt >= fromDate);
        if (toDate.HasValue) q = q.Where(b => b.CreatedAt <= toDate);
        if (excludeEmpty) q = q.Where(b => b.Quantity > 0);

        var total = await q.CountAsync(ct);
        var items = await q.OrderByDescending(b => b.Id).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return new PagedResult<Batch>(items.Select(ToDomain).ToList(), total);
    }

    public Task<bool> CodeExistsAsync(string batchCode, CancellationToken ct = default) =>
        db.Batches.AnyAsync(b => b.BatchCode == batchCode, ct);

    public Task<int> CountByCodePrefixAsync(string prefix, CancellationToken ct = default) =>
        db.Batches.CountAsync(b => b.BatchCode.StartsWith(prefix), ct);

    public async Task<decimal> GetSeasonAllocatedQuantityAsync(int seasonId, CancellationToken ct = default)
    {
        var origins = db.Batches.AsNoTracking()
            .Where(b => b.SeasonId == seasonId && !db.BatchRelations.Any(r => r.TargetBatchId == b.Id));
        var remaining = await origins.SumAsync(b => (decimal?)b.Quantity, ct) ?? 0m;
        var movedOut = await db.BatchRelations.AsNoTracking()
            .Where(r => origins.Any(b => b.Id == r.SourceBatchId)).SumAsync(r => r.Quantity, ct) ?? 0m;
        return remaining + movedOut;
    }

    public async Task<IReadOnlyDictionary<int, BatchListInfo>> GetListInfoAsync(IEnumerable<int> batchIds, CancellationToken ct = default)
    {
        var ids = batchIds.Distinct().ToArray();
        if (ids.Length == 0) return new Dictionary<int, BatchListInfo>();
        var rows = await db.Batches.AsNoTracking().Where(b => ids.Contains(b.Id))
            .Select(b => new
            {
                b.Id,
                b.RootBatchId,
                b.IsRecalled,
                b.RecallStatus,
                SeasonCode = db.CropSeasons.Where(s => s.Id == b.SeasonId).Select(s => s.SeasonCode).FirstOrDefault(),
                SeasonFarmerId = db.CropSeasons.Where(s => s.Id == b.SeasonId).Select(s => (int?)s.CreatedBy).FirstOrDefault(),
                HarvestUserId = db.SupplyChainEvents.Where(e => e.BatchId == b.Id && e.EventType == "HARVEST").OrderBy(e => e.Id).Select(e => (int?)e.UserId).FirstOrDefault(),
            })
            .ToListAsync(ct);
        var queryBatchIds = rows.Select(r => r.Id)
            .Concat(rows.Where(r => r.RootBatchId.HasValue).Select(r => r.RootBatchId!.Value))
            .Distinct()
            .ToArray();
        var inspections = await db.Inspections.AsNoTracking().Where(i => queryBatchIds.Contains(i.BatchId))
            .Select(i => new { i.Id, i.BatchId, i.Result }).ToListAsync(ct);
        var latest = inspections.GroupBy(i => i.BatchId).ToDictionary(g => g.Key, g => g.MaxBy(i => i.Id)!.Result);
        var failCounts = inspections
            .Where(i => i.Result == "FAIL")
            .GroupBy(i => i.BatchId)
            .ToDictionary(g => g.Key, g => g.Count());
        var cancelledBatchIds = (await db.SupplyChainEvents.AsNoTracking()
            .Where(e => ids.Contains(e.BatchId) && e.EventData != null && e.EventData.Contains("\"BATCH_CANCELLED\""))
            .Select(e => e.BatchId)
            .Distinct()
            .ToListAsync(ct)).ToHashSet();

        var missingIds = rows
            .Where(r => latest.GetValueOrDefault(r.Id) is null && (!r.RootBatchId.HasValue || latest.GetValueOrDefault(r.RootBatchId.Value) is null))
            .Select(r => r.Id)
            .ToArray();

        var inherited = new Dictionary<int, string?>();
        if (missingIds.Length > 0)
        {
            var ancestorsMap = await ResolveAncestorsAsync(missingIds, ct);
            var allAncestorIds = ancestorsMap.Values.SelectMany(s => s).Distinct().ToArray();
            if (allAncestorIds.Length > 0)
            {
                var ancInspections = await db.Inspections.AsNoTracking()
                    .Where(i => allAncestorIds.Contains(i.BatchId))
                    .Select(i => new { i.Id, i.BatchId, i.Result })
                    .ToListAsync(ct);
                var ancLatest = ancInspections.GroupBy(i => i.BatchId).ToDictionary(g => g.Key, g => g.MaxBy(i => i.Id)!.Result);
                foreach (var id in missingIds)
                {
                    if (!ancestorsMap.TryGetValue(id, out var ancs) || ancs.Count == 0) continue;
                    var results = ancs.Select(a => ancLatest.GetValueOrDefault(a)).Where(v => v is not null).ToList();
                    if (results.Contains("FAIL")) inherited[id] = "FAIL";
                    else if (results.Contains("PASS")) inherited[id] = "PASS";
                }
            }
        }

        var transferMap = await GetTransferStateMapAsync(ids, ct);

        var farmerIds = rows
            .Select(r => r.SeasonFarmerId ?? r.HarvestUserId)
            .Where(uid => uid.HasValue && uid.Value > 0)
            .Select(uid => uid!.Value)
            .Distinct()
            .ToArray();
        var farmers = farmerIds.Length == 0
            ? new Dictionary<int, (string? FullName, string? PhoneNumber)>()
            : await db.Users.AsNoTracking()
                .Where(u => farmerIds.Contains(u.Id))
                .Select(u => new { u.Id, u.FullName, u.PhoneNumber })
                .ToDictionaryAsync(u => u.Id, u => (u.FullName, u.PhoneNumber), ct);

        return rows.ToDictionary(r => r.Id, r =>
        {
            var result = latest.GetValueOrDefault(r.Id)
                ?? (r.RootBatchId.HasValue ? latest.GetValueOrDefault(r.RootBatchId.Value) : null)
                ?? inherited.GetValueOrDefault(r.Id);
            var farmerId = r.SeasonFarmerId ?? r.HarvestUserId;
            (string? FullName, string? PhoneNumber) fInfo = default;
            var hasFarmer = farmerId.HasValue && farmers.TryGetValue(farmerId.Value, out fInfo);
            return new BatchListInfo(
                r.SeasonCode, r.IsRecalled, result, transferMap.GetValueOrDefault(r.Id),
                hasFarmer ? fInfo.FullName : null,
                hasFarmer ? fInfo.PhoneNumber : null,
                failCounts.GetValueOrDefault(r.Id),
                cancelledBatchIds.Contains(r.Id),
                r.RecallStatus);
        });
    }

    private async Task<Dictionary<int, PendingTransferInfo?>> GetTransferStateMapAsync(int[] batchIds, CancellationToken ct)
    {
        var result = new Dictionary<int, PendingTransferInfo?>();
        if (batchIds.Length == 0) return result;
        var events = await db.SupplyChainEvents.AsNoTracking()
            .Where(e => batchIds.Contains(e.BatchId) && e.EventData != null && (
                e.EventData.Contains("\"TRANSFER_REQUEST\"")
                || e.EventData.Contains("\"TRANSFER_ACCEPTED\"")
                || e.EventData.Contains("\"TRANSFER_REJECTED\"")))
            .Select(e => new { e.Id, e.BatchId, e.EventData, e.Location, e.CreatedAt })
            .ToListAsync(ct);

        foreach (var group in events.GroupBy(e => e.BatchId))
        {
            var latestEvt = group.MaxBy(e => e.Id)!;
            var parsed = ParseTransferEvent(latestEvt.EventData, latestEvt.Location, latestEvt.CreatedAt);
            if (parsed is not null) result[group.Key] = parsed;
        }
        return result;
    }

    private static PendingTransferInfo? ParseTransferEvent(string? eventData, string? location, DateTime? createdAt)
    {
        if (string.IsNullOrWhiteSpace(eventData)) return null;
        try
        {
            using var doc = JsonDocument.Parse(eventData);
            var root = doc.RootElement;
            if (!root.TryGetProperty("action", out var actEl)) return null;
            var action = actEl.GetString();
            if (action is not ("TRANSFER_REQUEST" or "TRANSFER_REJECTED")) return null;

            var fromOrgId = root.TryGetProperty("fromOrganizationId", out var fId) && fId.TryGetInt32(out var fv) ? fv : 0;
            var toOrgId = root.TryGetProperty("toOrganizationId", out var tId) && tId.TryGetInt32(out var tv) ? tv : 0;
            var fromName = root.TryGetProperty("fromOrganizationName", out var fn) ? fn.GetString() : null;
            var toName = root.TryGetProperty("toOrganizationName", out var tn) ? tn.GetString() : null;
            var note = root.TryGetProperty("reason", out var rs) && rs.ValueKind == JsonValueKind.String
                ? rs.GetString()
                : (root.TryGetProperty("note", out var nt) && nt.ValueKind == JsonValueKind.String ? nt.GetString() : null);

            return new PendingTransferInfo(
                action == "TRANSFER_REQUEST" ? "PENDING" : "REJECTED",
                fromOrgId, fromName, toOrgId, toName, note, location, createdAt ?? DateTime.UtcNow);
        }
        catch
        {
            return null;
        }
    }

    public async Task<PagedResult<Batch>> ListIncomingTransfersAsync(int targetOrganizationId, int page, int pageSize, CancellationToken ct = default)
    {
        var events = await db.SupplyChainEvents.AsNoTracking()
            .Where(e => e.EventData != null && (
                e.EventData.Contains("\"TRANSFER_REQUEST\"")
                || e.EventData.Contains("\"TRANSFER_ACCEPTED\"")
                || e.EventData.Contains("\"TRANSFER_REJECTED\"")))
            .Select(e => new { e.Id, e.BatchId, e.EventData, e.Location, e.CreatedAt })
            .ToListAsync(ct);

        var pendingBatchIds = new List<int>();
        foreach (var group in events.GroupBy(e => e.BatchId))
        {
            var latestEvt = group.MaxBy(e => e.Id)!;
            var parsed = ParseTransferEvent(latestEvt.EventData, latestEvt.Location, latestEvt.CreatedAt);
            if (parsed is { Status: "PENDING" } && parsed.ToOrganizationId == targetOrganizationId)
                pendingBatchIds.Add(group.Key);
        }

        if (pendingBatchIds.Count == 0)
            return new PagedResult<Batch>(Array.Empty<Batch>(), 0);

        var q = db.Batches.AsNoTracking()
            .Where(b => pendingBatchIds.Contains(b.Id) && !b.IsRecalled && b.Quantity > 0);
        var total = await q.CountAsync(ct);
        var items = await q.OrderByDescending(b => b.Id).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return new PagedResult<Batch>(items.Select(ToDomain).ToList(), total);
    }

    public async Task<PagedResult<RejectedTransferRecord>> ListRejectedTransfersAsync(int targetOrganizationId, int page, int pageSize, CancellationToken ct = default)
    {
        var events = await db.SupplyChainEvents.AsNoTracking()
            .Where(e => e.EventData != null && e.EventData.Contains("\"TRANSFER_REJECTED\""))
            .OrderByDescending(e => e.Id)
            .Select(e => new { e.Id, e.BatchId, e.EventData, e.UserId, e.CreatedAt })
            .ToListAsync(ct);

        var matched = new List<(int EventId, int BatchId, int FromOrgId, string? FromOrgName, string? Reason, int UserId, DateTime CreatedAt)>();
        foreach (var e in events)
        {
            if (string.IsNullOrWhiteSpace(e.EventData)) continue;
            try
            {
                using var doc = System.Text.Json.JsonDocument.Parse(e.EventData);
                var root = doc.RootElement;
                var action = root.TryGetProperty("action", out var actEl) ? actEl.GetString() : null;
                if (!string.Equals(action, "TRANSFER_REJECTED", StringComparison.OrdinalIgnoreCase)) continue;
                var toOrgId = root.TryGetProperty("toOrganizationId", out var toEl) && toEl.TryGetInt32(out var tid) ? tid : 0;
                if (toOrgId != targetOrganizationId) continue;
                var fromOrgId = root.TryGetProperty("fromOrganizationId", out var frEl) && frEl.TryGetInt32(out var fid) ? fid : 0;
                var fromOrgName = root.TryGetProperty("fromOrganizationName", out var frNameEl) ? frNameEl.GetString() : null;
                var reason = root.TryGetProperty("reason", out var rsEl) ? rsEl.GetString() : null;
                matched.Add((e.Id, e.BatchId, fromOrgId, fromOrgName, reason, e.UserId, e.CreatedAt ?? DateTime.UtcNow));
            }
            catch { }
        }

        var total = matched.Count;
        if (total == 0)
            return new PagedResult<RejectedTransferRecord>(Array.Empty<RejectedTransferRecord>(), 0);

        var pageSlice = matched.Skip((page - 1) * pageSize).Take(pageSize).ToList();
        var batchIds = pageSlice.Select(x => x.BatchId).Distinct().ToList();
        var batchMap = await db.Batches.AsNoTracking()
            .Where(b => batchIds.Contains(b.Id))
            .ToDictionaryAsync(b => b.Id, ct);

        var records = pageSlice
            .Where(x => batchMap.ContainsKey(x.BatchId))
            .Select(x =>
            {
                var b = batchMap[x.BatchId];
                return new RejectedTransferRecord(
                    x.EventId, x.BatchId, b.BatchCode, b.ProductId, b.Quantity, b.QualityGrade,
                    x.FromOrgId, x.FromOrgName, x.Reason, x.UserId, x.CreatedAt);
            })
            .ToList();

        return new PagedResult<RejectedTransferRecord>(records, total);
    }

    private async Task<Dictionary<int, HashSet<int>>> ResolveAncestorsAsync(IEnumerable<int> seedIds, CancellationToken ct)
    {
        var seeds = seedIds.Distinct().ToArray();
        var map = seeds.ToDictionary(id => id, _ => new HashSet<int>());
        var frontier = new HashSet<int>(seeds);
        var edgeParents = new Dictionary<int, List<int>>();
        var explored = new HashSet<int>();

        for (var depth = 0; depth < 10 && frontier.Count > 0; depth++)
        {
            var batch = frontier.Where(id => explored.Add(id)).ToArray();
            if (batch.Length == 0) break;
            var rels = await db.BatchRelations.AsNoTracking()
                .Where(r => batch.Contains(r.TargetBatchId))
                .Select(r => new { r.TargetBatchId, r.SourceBatchId })
                .ToListAsync(ct);
            frontier.Clear();
            foreach (var rel in rels)
            {
                if (!edgeParents.TryGetValue(rel.TargetBatchId, out var list))
                    edgeParents[rel.TargetBatchId] = list = new List<int>();
                list.Add(rel.SourceBatchId);
                if (!explored.Contains(rel.SourceBatchId)) frontier.Add(rel.SourceBatchId);
            }
        }

        foreach (var seed in seeds)
        {
            var stack = new Stack<int>();
            stack.Push(seed);
            var visited = new HashSet<int> { seed };
            while (stack.Count > 0)
            {
                var cur = stack.Pop();
                if (!edgeParents.TryGetValue(cur, out var parents)) continue;
                foreach (var p in parents)
                {
                    if (!visited.Add(p)) continue;
                    map[seed].Add(p);
                    stack.Push(p);
                }
            }
        }

        return map;
    }

    private async Task<(InspectionDataModel? Passed, bool AnyFailed)> FindInheritedPassInspectionAsync(IEnumerable<int> batchIds, CancellationToken ct)
    {
        var seeds = batchIds.Distinct().ToArray();
        var ancestors = await ResolveAncestorsAsync(seeds, ct);
        var allIds = seeds.Concat(ancestors.Values.SelectMany(s => s)).Distinct().ToArray();
        var inspections = await db.Inspections.AsNoTracking()
            .Where(i => allIds.Contains(i.BatchId))
            .ToListAsync(ct);
        var latestPerBatch = inspections.GroupBy(i => i.BatchId).ToDictionary(g => g.Key, g => g.MaxBy(x => x.Id)!);
        var anyFailed = latestPerBatch.Values.Any(i => i.Result == "FAIL");
        var passed = latestPerBatch.Values.Where(i => i.Result == "PASS").OrderByDescending(i => i.Id).FirstOrDefault();
        return (passed, anyFailed);
    }

    public async Task<IReadOnlyDictionary<int, BatchSummary>> GetSummariesAsync(IEnumerable<int> batchIds, CancellationToken ct = default)
    {
        var ids = batchIds.Distinct().ToArray();
        if (ids.Length == 0) return new Dictionary<int, BatchSummary>();
        var rows = await db.Batches.AsNoTracking().Where(b => ids.Contains(b.Id))
            .Select(b => new
            {
                b.Id,
                b.BatchCode,
                ProductName = db.Products.Where(p => p.Id == b.ProductId).Select(p => p.Name).FirstOrDefault(),
                OrganizationName = db.Organizations.Where(o => o.Id == b.CurrentOrganizationId).Select(o => o.Name).FirstOrDefault(),
            })
            .ToListAsync(ct);
        return rows.ToDictionary(r => r.Id, r => new BatchSummary(r.BatchCode, r.ProductName, r.OrganizationName));
    }

    public async Task<PagedResult<Batch>> ListPendingInspectionAsync(int? organizationId, string? batchCode, int page, int pageSize, CancellationToken ct = default)
    {
        var q = db.Batches.AsNoTracking().Where(b => !b.IsRecalled && b.Quantity > 0
            && !db.BatchRelations.Any(r => r.TargetBatchId == b.Id)
            && !db.Inspections.Where(i => i.BatchId == b.Id)
                .OrderByDescending(i => i.Id)
                .Select(i => i.Result)
                .Take(1)
                .Any(res => res == "PASS" || res == "FAIL"));
        if (organizationId.HasValue) q = q.Where(b => b.CurrentOrganizationId == organizationId);
        if (!string.IsNullOrWhiteSpace(batchCode)) q = q.Where(b => b.BatchCode.Contains(batchCode));
        var total = await q.CountAsync(ct);
        var items = await q.OrderByDescending(b => b.CreatedAt).ThenByDescending(b => b.Id).Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return new PagedResult<Batch>(items.Select(ToDomain).ToList(), total);
    }

    public async Task<Batch> AddAsync(Batch b, CancellationToken ct = default)
    {
        var m = ToNewDataModel(b);
        await SaveNewAsync(m, ct);
        return ToDomain(m);
    }

    public async Task<Batch> AddWithinSeasonYieldAsync(Batch b, decimal yieldLimitKg, CancellationToken ct = default)
    {
        var seasonId = b.SeasonId ?? throw new ArgumentException("Lô hàng chưa gắn mùa vụ.");
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await db.Database.ExecuteSqlInterpolatedAsync($"SELECT Id FROM CropSeasons WITH (UPDLOCK, HOLDLOCK) WHERE Id = {seasonId}", ct);
        var allocated = await GetSeasonAllocatedQuantityAsync(seasonId, ct);
        var requested = Math.Round(b.Quantity, 2);
        if (allocated + requested > yieldLimitKg) throw new SeasonYieldExceededException(allocated, requested, yieldLimitKg);
        var m = ToNewDataModel(b);
        await SaveNewAsync(m, ct);
        await tx.CommitAsync(ct);
        return ToDomain(m);
    }

    private async Task SaveNewAsync(BatchDataModel m, CancellationToken ct)
    {
        db.Batches.Add(m);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException ex) when (ex.InnerException is SqlException { Number: 2601 or 2627 })
        {
            db.Entry(m).State = EntityState.Detached;
            throw new DuplicateCodeException(m.BatchCode);
        }
    }

    private static BatchDataModel ToNewDataModel(Batch b) => new()
    {
        ProductId = b.ProductId, BatchCode = b.BatchCode, Quantity = b.Quantity,
        CurrentOrganizationId = b.CurrentOrganizationId, ParentBatchId = b.ParentBatchId,
        RootBatchId = b.RootBatchId, QrCode = b.QrCode, CreatedAt = b.CreatedAt, SeasonId = b.SeasonId, QualityGrade = b.QualityGrade, ExpiryDate = b.ExpiryDate,
    };

    public async Task UpdateAsync(Batch b, CancellationToken ct = default)
    {
        var m = await db.Batches.FirstOrDefaultAsync(x => x.Id == b.Id, ct)
            ?? throw new InvalidOperationException($"Batch {b.Id} not found.");
        m.Quantity = b.Quantity;
        m.QrCode = b.QrCode;
        m.CurrentOrganizationId = b.CurrentOrganizationId;
        await db.SaveChangesAsync(ct);
    }

    public async Task<IReadOnlyList<BatchImage>> GetImagesAsync(int batchId, CancellationToken ct = default)
    {
        var rows = await db.BatchImages.AsNoTracking().Where(i => i.BatchId == batchId)
            .OrderBy(i => i.DisplayOrder).ThenBy(i => i.Id).ToListAsync(ct);
        return rows.Select(i => new BatchImage(i.Id, i.BatchId, i.ImageUrl, i.Caption, i.DisplayOrder ?? 0, i.EventId, i.CreatedAt ?? DateTime.UtcNow)).ToList();
    }

    public async Task<BatchImage> AddImageAsync(int batchId, string imageUrl, string? caption, int displayOrder, int? eventId, CancellationToken ct = default)
    {
        var row = new BatchImageDataModel
        {
            BatchId = batchId, ImageUrl = imageUrl, Caption = caption, DisplayOrder = displayOrder, EventId = eventId,
        };
        db.BatchImages.Add(row);
        await db.SaveChangesAsync(ct);
        return new BatchImage(row.Id, row.BatchId, row.ImageUrl, row.Caption, row.DisplayOrder ?? 0, row.EventId, row.CreatedAt ?? DateTime.UtcNow);
    }

    public async Task<IReadOnlyList<Batch>> GetAllAsync(CancellationToken ct = default)
    {
        var rows = await db.Batches.AsNoTracking().ToListAsync(ct);
        return rows.Select(ToDomain).ToList();
    }

    public async Task<IReadOnlyList<BatchRelation>> GetRelationsAsync(IEnumerable<int> batchIds, CancellationToken ct = default)
    {
        var ids = batchIds.Distinct().ToArray();
        if (ids.Length == 0) return Array.Empty<BatchRelation>();
        var rows = await db.BatchRelations.AsNoTracking()
            .Where(r => ids.Contains(r.SourceBatchId) || ids.Contains(r.TargetBatchId)).ToListAsync(ct);
        return rows.Select(r => new BatchRelation(r.Id, r.SourceBatchId, r.TargetBatchId, r.RelationType ?? "", r.Quantity ?? 0, r.CreatedAt ?? DateTime.UtcNow)).ToList();
    }

    public async Task<IReadOnlyList<Batch>> SplitAsync(Batch parent, IReadOnlyList<Batch> children, SupplyChainEvent? supplyChainEvent = null, CancellationToken ct = default)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var parentRow = await db.Batches.FirstAsync(b => b.Id == parent.Id, ct);
        parentRow.Quantity = parent.Quantity;

        var childRows = children.Select(c => new BatchDataModel
        {
            ProductId = c.ProductId, BatchCode = c.BatchCode, Quantity = c.Quantity,
            CurrentOrganizationId = c.CurrentOrganizationId, ParentBatchId = c.ParentBatchId,
            RootBatchId = c.RootBatchId, QrCode = c.QrCode, CreatedAt = c.CreatedAt, SeasonId = c.SeasonId, QualityGrade = c.QualityGrade, ExpiryDate = c.ExpiryDate,
            IsRecalled = false, RecallStatus = null,
        }).ToList();
        db.Batches.AddRange(childRows);
        await db.SaveChangesAsync(ct);
        foreach (var child in childRows) child.QrCode = $"https://agritrace.vn/trace/{child.Id}";
        await db.SaveChangesAsync(ct);

        var relations = childRows.Select(c => new BatchRelationDataModel
        {
            SourceBatchId = parent.Id, TargetBatchId = c.Id, RelationType = "SPLIT", Quantity = c.Quantity, CreatedAt = DateTime.UtcNow,
        });
        db.BatchRelations.AddRange(relations);
        var (parentPassed, parentFailed) = await FindInheritedPassInspectionAsync(new[] { parent.Id }, ct);
        if (parentPassed is not null && !parentFailed)
        {
            db.Inspections.AddRange(childRows.Select(c => new InspectionDataModel
            {
                BatchId = c.Id,
                InspectorId = parentPassed.InspectorId,
                Result = "PASS",
                Notes = $"Kế thừa kết quả kiểm định từ lô cha {parent.BatchCode} khi tách lô.",
                CreatedAt = parentPassed.CreatedAt ?? DateTime.UtcNow,
            }));
        }
        if (supplyChainEvent is not null) db.SupplyChainEvents.Add(ToEventDataModel(supplyChainEvent));
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return childRows.Select(ToDomain).ToList();
    }

    public async Task<Batch> MergeAsync(IReadOnlyList<(Batch Batch, decimal Quantity)> sources, Batch result, SupplyChainEvent? supplyChainEvent = null, CancellationToken ct = default)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var sourceIds = sources.Select(x => x.Batch.Id).ToArray();
        var rows = await db.Batches.Where(b => sourceIds.Contains(b.Id)).ToListAsync(ct);
        if (rows.Count != sourceIds.Length) throw new InvalidOperationException("Batch source changed before merge.");

        foreach (var (source, quantity) in sources)
        {
            var row = rows.Single(b => b.Id == source.Id);
            row.Quantity -= quantity;
        }

        var resultRow = new BatchDataModel
        {
            ProductId = result.ProductId, BatchCode = result.BatchCode, Quantity = result.Quantity,
            CurrentOrganizationId = result.CurrentOrganizationId, RootBatchId = result.RootBatchId,
            QrCode = result.QrCode, CreatedAt = result.CreatedAt, SeasonId = result.SeasonId, QualityGrade = result.QualityGrade, ExpiryDate = result.ExpiryDate,
        };
        db.Batches.Add(resultRow);
        await db.SaveChangesAsync(ct);
        resultRow.QrCode = $"https://agritrace.vn/trace/{resultRow.Id}";
        await db.SaveChangesAsync(ct);

        db.BatchRelations.AddRange(sources.Select(x => new BatchRelationDataModel
        {
            SourceBatchId = x.Batch.Id, TargetBatchId = resultRow.Id, RelationType = "MERGE", Quantity = x.Quantity, CreatedAt = DateTime.UtcNow,
        }));
        var (passedSource, anyFailed) = await FindInheritedPassInspectionAsync(sourceIds, ct);
        if (passedSource is not null && !anyFailed)
        {
            var sourceCodes = string.Join(", ", sources.Select(s => s.Batch.BatchCode));
            db.Inspections.Add(new InspectionDataModel
            {
                BatchId = resultRow.Id,
                InspectorId = passedSource.InspectorId,
                Result = "PASS",
                Notes = $"Kế thừa kết quả kiểm định khi gộp từ các lô: {sourceCodes}.",
                CreatedAt = passedSource.CreatedAt ?? DateTime.UtcNow,
            });
        }
        if (supplyChainEvent is not null) db.SupplyChainEvents.Add(ToEventDataModel(supplyChainEvent));
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return ToDomain(resultRow);
    }

    public async Task TransferAsync(Batch batch, SupplyChainEvent transferEvent, IReadOnlyList<int> recipientUserIds,
        string notificationTitle, string notificationMessage, CancellationToken ct = default)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var row = await db.Batches.FirstOrDefaultAsync(b => b.Id == batch.Id, ct)
            ?? throw new InvalidOperationException($"Batch {batch.Id} not found.");
        row.CurrentOrganizationId = batch.CurrentOrganizationId;
        db.SupplyChainEvents.Add(ToEventDataModel(transferEvent));
        var now = DateTime.UtcNow;
        foreach (var userId in recipientUserIds.Distinct())
        {
            db.Notifications.Add(new NotificationDataModel
            {
                UserId = userId,
                Title = notificationTitle,
                Message = notificationMessage,
                IsRead = false,
                CreatedAt = now,
            });
        }
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    public async Task RequestTransferAsync(SupplyChainEvent transferEvent, IReadOnlyList<int> recipientUserIds,
        string notificationTitle, string notificationMessage, CancellationToken ct = default)
    {
        await AddEventWithNotificationsAsync(transferEvent, recipientUserIds, notificationTitle, notificationMessage, ct);
    }

    public async Task RejectTransferAsync(SupplyChainEvent rejectEvent, IReadOnlyList<int> recipientUserIds,
        string notificationTitle, string notificationMessage, CancellationToken ct = default)
    {
        await AddEventWithNotificationsAsync(rejectEvent, recipientUserIds, notificationTitle, notificationMessage, ct);
    }

    public async Task CancelAsync(int batchId, SupplyChainEvent cancelEvent, IReadOnlyList<int> recipientUserIds,
        string notificationTitle, string notificationMessage, CancellationToken ct = default)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var row = await db.Batches.FirstOrDefaultAsync(b => b.Id == batchId, ct)
            ?? throw new InvalidOperationException($"Batch {batchId} not found.");
        row.Quantity = 0;
        db.SupplyChainEvents.Add(ToEventDataModel(cancelEvent));
        var now = DateTime.UtcNow;
        foreach (var userId in recipientUserIds.Distinct())
        {
            db.Notifications.Add(new NotificationDataModel
            {
                UserId = userId,
                Title = notificationTitle,
                Message = notificationMessage,
                IsRead = false,
                CreatedAt = now,
            });
        }
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    private async Task AddEventWithNotificationsAsync(SupplyChainEvent evt, IReadOnlyList<int> recipientUserIds,
        string notificationTitle, string notificationMessage, CancellationToken ct)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        db.SupplyChainEvents.Add(ToEventDataModel(evt));
        var now = DateTime.UtcNow;
        foreach (var userId in recipientUserIds.Distinct())
        {
            db.Notifications.Add(new NotificationDataModel
            {
                UserId = userId,
                Title = notificationTitle,
                Message = notificationMessage,
                IsRead = false,
                CreatedAt = now,
            });
        }
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    private static SupplyChainEventDataModel ToEventDataModel(SupplyChainEvent e) => new()
    {
        BatchId = e.BatchId, EventType = e.EventType, OrganizationId = e.OrganizationId, UserId = e.UserId,
        EventData = e.EventData, Location = e.Location, PreviousHash = e.PreviousHash, CurrentHash = e.CurrentHash, CreatedAt = e.CreatedAt,
    };

    private static Batch ToDomain(BatchDataModel m) =>
        new(m.Id, m.ProductId, m.BatchCode, m.Quantity, m.CurrentOrganizationId, m.ParentBatchId, m.RootBatchId, m.QrCode, m.CreatedAt, m.SeasonId, m.QualityGrade, m.ExpiryDate);
}
