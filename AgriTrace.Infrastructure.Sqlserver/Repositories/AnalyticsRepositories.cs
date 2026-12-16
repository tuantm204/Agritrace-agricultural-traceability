using AgriTrace.Domain.Interfaces;
using AgriTrace.Infrastructure.Sqlserver.Persistence;
using Microsoft.EntityFrameworkCore;

namespace AgriTrace.Infrastructure.Sqlserver.Repositories;

public sealed class AnalyticsRepository(ApplicationDbContext db) : IAnalyticsRepository
{
    public async Task<AnalyticsOverviewData> GetOverviewAsync(CancellationToken ct = default)
    {
        var totalBatches = await db.Batches.CountAsync(ct);
        var recalledBatches = await db.Batches.CountAsync(x => x.IsRecalled, ct);
        var organizations = await db.Organizations.CountAsync(ct);
        var inspections = await db.Inspections.CountAsync(ct);
        var failedInspections = await db.Inspections.CountAsync(x => x.Result == "FAIL", ct);
        var activeCertificates = await db.Certificates.CountAsync(x => x.Status == "ACTIVE" && x.EffectiveFrom <= DateTime.UtcNow && x.ExpiresAt >= DateTime.UtcNow, ct);
        return new(totalBatches, recalledBatches, organizations, inspections, failedInspections, activeCertificates);
    }

    public async Task<IReadOnlyList<BatchDistributionData>> GetBatchDistributionAsync(int? organizationId, CancellationToken ct = default) =>
        await (from batch in db.Batches.AsNoTracking()
               join product in db.Products.AsNoTracking() on batch.ProductId equals product.Id
               join organization in db.Organizations.AsNoTracking() on batch.CurrentOrganizationId equals organization.Id into orgs
               from organization in orgs.DefaultIfEmpty()
               where organizationId == null || batch.CurrentOrganizationId == organizationId
               group batch by new { product.Name, product.Category, OrganizationName = organization == null ? null : organization.Name } into g
               orderby g.Key.OrganizationName, g.Key.Name
               select new BatchDistributionData(g.Key.Name, g.Key.Category, g.Key.OrganizationName,
                   g.Count(), g.Sum(x => x.Quantity), g.Count(x => x.IsRecalled))).ToListAsync(ct);

    public async Task<IReadOnlyList<ProcessingTimeData>> GetProcessingTimeAsync(int? organizationId, CancellationToken ct = default)
    {
        var rows = await (from batch in db.Batches.AsNoTracking()
                          join e in db.SupplyChainEvents.AsNoTracking() on batch.Id equals e.BatchId
                          where organizationId == null || batch.CurrentOrganizationId == organizationId
                          orderby e.BatchId, e.CreatedAt, e.Id
                          select new { e.BatchId, e.EventType, e.CreatedAt }).ToListAsync(ct);
        return rows.GroupBy(x => x.BatchId).SelectMany(group =>
        {
            var events = group.Where(x => x.CreatedAt.HasValue).ToList();
            return events.Zip(events.Skip(1), (from, to) => new { from.EventType, ToType = to.EventType, Hours = (to.CreatedAt!.Value - from.CreatedAt!.Value).TotalHours });
        }).GroupBy(x => new { x.EventType, x.ToType }).Select(g => new ProcessingTimeData(g.Key.EventType, g.Key.ToType, g.Count(), g.Average(x => x.Hours)))
          .OrderBy(x => x.FromEventType).ThenBy(x => x.ToEventType).ToList();
    }

    public async Task<IReadOnlyList<TracebackBatchData>> GetTracebackAsync(int batchId, CancellationToken ct = default)
    {
        var all = await (from batch in db.Batches.AsNoTracking()
                         join product in db.Products.AsNoTracking() on batch.ProductId equals product.Id
                         join organization in db.Organizations.AsNoTracking() on batch.CurrentOrganizationId equals organization.Id into orgs
                         from organization in orgs.DefaultIfEmpty()
                         select new TracebackBatchData(batch.Id, batch.BatchCode, batch.Quantity, batch.ParentBatchId,
                             batch.RootBatchId, product.Name, organization == null ? null : organization.Name, batch.RecallStatus)).ToListAsync(ct);
        var ids = all.Select(x => x.BatchId).ToHashSet();
        if (!ids.Contains(batchId)) return Array.Empty<TracebackBatchData>();
        var relations = await db.BatchRelations.AsNoTracking().Select(x => new { x.SourceBatchId, x.TargetBatchId }).ToListAsync(ct);
        var included = new HashSet<int> { batchId };
        var queue = new Queue<int>();
        queue.Enqueue(batchId);
        while (queue.TryDequeue(out var current))
        {
            var item = all.First(x => x.BatchId == current);
            foreach (var next in relations.Where(x => x.SourceBatchId == current || x.TargetBatchId == current)
                         .Select(x => x.SourceBatchId == current ? x.TargetBatchId : x.SourceBatchId)
                         .Append(item.ParentBatchId ?? 0).Append(item.RootBatchId ?? 0))
                if (ids.Contains(next) && included.Add(next)) queue.Enqueue(next);
        }
        return all.Where(x => included.Contains(x.BatchId)).OrderBy(x => x.BatchId).ToList();
    }
}

public sealed class PublicTraceRepository(ApplicationDbContext db) : IPublicTraceRepository
{
    public Task<PublicBatchData?> GetBatchAsync(int batchId, CancellationToken ct = default) =>
        (from batch in db.Batches.AsNoTracking()
         join product in db.Products.AsNoTracking() on batch.ProductId equals product.Id
         join organization in db.Organizations.AsNoTracking() on batch.CurrentOrganizationId equals organization.Id into orgs
         from organization in orgs.DefaultIfEmpty()
         where batch.Id == batchId
         select new PublicBatchData(batch.Id, batch.BatchCode, product.Name, product.Category, batch.Quantity,
             organization == null ? null : organization.Name, batch.QrCode, batch.CreatedAt,
             batch.QualityGrade, batch.ExpiryDate)).FirstOrDefaultAsync(ct);

    public async Task<IReadOnlyList<PublicEventData>> GetEventsAsync(int batchId, CancellationToken ct = default)
    {
        // Truy ngược các lô nguồn (lô mẹ khi tách / các lô nguồn khi gộp) kèm mốc thời điểm tách/gộp.
        var ancestorCutoffs = new Dictionary<int, DateTime>();
        var visited = new HashSet<int> { batchId };
        var frontier = new List<int> { batchId };
        while (frontier.Count > 0)
        {
            var rels = await db.BatchRelations.AsNoTracking()
                .Where(x => frontier.Contains(x.TargetBatchId))
                .Select(x => new { x.SourceBatchId, x.TargetBatchId, x.CreatedAt })
                .ToListAsync(ct);
            var batchInfos = await db.Batches.AsNoTracking()
                .Where(b => frontier.Contains(b.Id))
                .Select(b => new { b.Id, b.ParentBatchId, b.CreatedAt })
                .ToDictionaryAsync(b => b.Id, ct);

            var nextFrontier = new List<int>();
            foreach (var curId in frontier)
            {
                var incoming = rels.Where(r => r.TargetBatchId == curId).ToList();
                if (incoming.Count > 0)
                {
                    foreach (var rel in incoming)
                    {
                        var cutoff = (rel.CreatedAt ?? DateTime.UtcNow).AddSeconds(5);
                        if (ancestorCutoffs.TryGetValue(curId, out var curCutoff) && curCutoff < cutoff)
                            cutoff = curCutoff;
                        if (!ancestorCutoffs.TryGetValue(rel.SourceBatchId, out var existing) || cutoff > existing)
                            ancestorCutoffs[rel.SourceBatchId] = cutoff;
                        if (visited.Add(rel.SourceBatchId))
                            nextFrontier.Add(rel.SourceBatchId);
                    }
                }
                else if (batchInfos.TryGetValue(curId, out var info) && info.ParentBatchId is int pid && pid > 0)
                {
                    var cutoff = info.CreatedAt.AddSeconds(5);
                    if (ancestorCutoffs.TryGetValue(curId, out var curCutoff) && curCutoff < cutoff)
                        cutoff = curCutoff;
                    if (!ancestorCutoffs.TryGetValue(pid, out var existing) || cutoff > existing)
                        ancestorCutoffs[pid] = cutoff;
                    if (visited.Add(pid))
                        nextFrontier.Add(pid);
                }
            }
            frontier = nextFrontier;
        }

        var allBatchIds = visited.ToArray();
        var rawEvents = await (from e in db.SupplyChainEvents.AsNoTracking()
                               join organization in db.Organizations.AsNoTracking() on e.OrganizationId equals organization.Id into orgs
                               from organization in orgs.DefaultIfEmpty()
                               join batch in db.Batches.AsNoTracking() on e.BatchId equals batch.Id into batches
                               from batch in batches.DefaultIfEmpty()
                               where allBatchIds.Contains(e.BatchId)
                               orderby e.CreatedAt, e.Id
                               select new
                               {
                                   e.Id,
                                   e.BatchId,
                                   BatchCode = batch == null ? null : batch.BatchCode,
                                   e.EventType,
                                   OrganizationName = organization == null ? null : organization.Name,
                                   e.Location,
                                   e.EventData,
                                   e.CreatedAt,
                               }).ToListAsync(ct);

        var result = new List<PublicEventData>(rawEvents.Count);
        foreach (var e in rawEvents)
        {
            var isInherited = e.BatchId != batchId;
            if (isInherited && ancestorCutoffs.TryGetValue(e.BatchId, out var cutoff))
            {
                if (e.CreatedAt.HasValue && e.CreatedAt.Value > cutoff) continue;
            }
            result.Add(new PublicEventData(
                e.EventType,
                e.OrganizationName,
                e.Location,
                e.CreatedAt,
                e.Id,
                e.EventData,
                isInherited ? e.BatchId : null,
                isInherited ? e.BatchCode : null,
                isInherited));
        }
        return result;
    }

    public async Task<PublicSeasonData?> GetSeasonAsync(int batchId, CancellationToken ct = default)
    {
        var link = await db.Batches.AsNoTracking().Where(b => b.Id == batchId)
            .Select(b => new { b.SeasonId, b.RootBatchId }).FirstOrDefaultAsync(ct);
        if (link is null) return null;
        var seasonId = link.SeasonId;
        if (seasonId is null && link.RootBatchId is int rootId)
            seasonId = await db.Batches.AsNoTracking().Where(b => b.Id == rootId).Select(b => b.SeasonId).FirstOrDefaultAsync(ct);
        if (seasonId is null) return null;

        var row = await (from s in db.CropSeasons.AsNoTracking()
                         join o in db.Organizations.AsNoTracking() on s.OrganizationId equals o.Id into orgs
                         from o in orgs.DefaultIfEmpty()
                         where s.Id == seasonId
                         select new { Season = s, FarmName = o == null ? null : o.Name }).FirstOrDefaultAsync(ct);
        if (row is null) return null;

        var logs = await db.SeasonLogs.AsNoTracking().Where(l => l.SeasonId == seasonId)
            .OrderBy(l => l.ActivityDate).ThenBy(l => l.Id)
            .Select(l => new PublicSeasonLogData(l.ActivityType, l.ActivityDate, l.Description, l.MaterialName,
                l.MaterialQuantity, l.MaterialUnit, l.PreHarvestIntervalDays, l.ImageUrl)).ToListAsync(ct);
        var s0 = row.Season;
        return new PublicSeasonData(s0.SeasonCode, s0.Name, row.FarmName, s0.PlotName, s0.PlotLocation, s0.AreaHectares,
            s0.SeedSource, s0.StartDate, s0.ActualHarvestDate, s0.Status, logs);
    }

    public async Task<IReadOnlyList<PublicInspectionData>> GetInspectionsAsync(int batchId, CancellationToken ct = default) =>
        await db.Inspections.AsNoTracking().Where(x => x.BatchId == batchId).OrderBy(x => x.CreatedAt)
            .Select(x => new PublicInspectionData(x.Result ?? "PENDING", x.CreatedAt)).ToListAsync(ct);

    public async Task<IReadOnlyList<PublicCertificateData>> GetCertificatesAsync(int batchId, DateTime now, CancellationToken ct = default) =>
        await db.Certificates.AsNoTracking().Where(x => x.BatchId == batchId && x.Status != "REVOKED" && x.EffectiveFrom <= now && x.ExpiresAt >= now)
            .OrderBy(x => x.ExpiresAt).Select(x => new PublicCertificateData(x.CertificateType ?? "", x.EffectiveFrom, x.ExpiresAt, "ACTIVE")).ToListAsync(ct);

    public async Task<IReadOnlyList<PublicRecallData>> GetRecallsAsync(int batchId, CancellationToken ct = default)
    {
        // Kế thừa lệnh thu hồi từ chính lô này và mọi lô nguồn (cha) đã tách/gộp tạo ra nó.
        var ancestorIds = new HashSet<int> { batchId };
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
                if (ancestorIds.Add(sourceId)) queue.Enqueue(sourceId);
            }
            var parentId = await db.Batches.AsNoTracking()
                .Where(x => x.Id == current && x.ParentBatchId != null)
                .Select(x => x.ParentBatchId!.Value)
                .FirstOrDefaultAsync(ct);
            if (parentId > 0 && ancestorIds.Add(parentId)) queue.Enqueue(parentId);
        }

        return await db.Recalls.AsNoTracking()
            .Where(x => ancestorIds.Contains(x.BatchId))
            .OrderByDescending(x => x.CreatedAt)
            .Select(x => new PublicRecallData(x.Reason, x.Severity, x.Status, x.CreatedAt))
            .ToListAsync(ct);
    }
}
