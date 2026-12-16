using AgriTrace.Application.Abstractions;
using AgriTrace.Domain.Common;
using AgriTrace.Domain.Entities;
using AgriTrace.Domain.Interfaces;
using MediatR;

namespace AgriTrace.Application.Features.Events;

public sealed record BatchEventItemDto(int EventId, int BatchId, string EventType, int OrganizationId, string? OrganizationName,
    int UserId, string? UserName, string? Location, string? EventData, string? PreviousHash, string? CurrentHash, DateTime CreatedAt,
    string? SourceBatchCode = null, bool IsInherited = false);
public sealed record BatchEventsPageDto(IReadOnlyList<BatchEventItemDto> Items, int TotalCount, bool HashChainValid,
    IReadOnlyList<BatchEventItemDto>? InheritedItems = null);
public sealed record BatchEventCreatedDto(int EventId, int BatchId, string EventType, string? PreviousHash, string? CurrentHash, DateTime CreatedAt);
public sealed record BatchEventIntegrityDto(bool IsValid, int TotalEvents);

public sealed record ListBatchEventsQuery(int BatchId, int Page, int PageSize) : IRequest<BatchEventsPageDto>;
public sealed record CreateBatchEventCommand(int BatchId, string EventType, int? OrganizationId, string? Location, string? EventData, DateTime? EventTime) : IRequest<BatchEventCreatedDto>;
public sealed record VerifyBatchEventIntegrityQuery(int BatchId) : IRequest<BatchEventIntegrityDto>;

public sealed class BatchEventHandlers(IBatchRepository batches, ISupplyChainEventRepository events,
    IOrganizationRepository organizations, IUserRepository users, ICurrentUser current)
    : IRequestHandler<ListBatchEventsQuery, BatchEventsPageDto>,
      IRequestHandler<CreateBatchEventCommand, BatchEventCreatedDto>,
      IRequestHandler<VerifyBatchEventIntegrityQuery, BatchEventIntegrityDto>
{
    public async Task<BatchEventsPageDto> Handle(ListBatchEventsQuery r, CancellationToken ct)
    {
        var currentBatch = await batches.GetByIdAsync(r.BatchId, ct)
            ?? throw new Application.Common.Exceptions.NotFoundException($"Lô hàng '{r.BatchId}' không tồn tại.");
        var page = Math.Max(1, r.Page);
        var size = Math.Clamp(r.PageSize, 1, 100);
        var rows = await events.GetByBatchAsync(r.BatchId, (page - 1) * size, size, ct);
        var total = await events.CountByBatchAsync(r.BatchId, ct);

        // Truy ngược các lô nguồn (lô mẹ khi tách / các lô nguồn khi gộp) kèm mốc thời điểm tách/gộp.
        var ancestorCutoffs = new Dictionary<int, DateTime>();
        var visited = new HashSet<int> { r.BatchId };
        var frontier = new List<int> { r.BatchId };
        while (frontier.Count > 0)
        {
            var rels = await batches.GetRelationsAsync(frontier, ct);
            var nextFrontier = new List<int>();
            foreach (var curId in frontier)
            {
                var incoming = rels.Where(x => x.TargetBatchId == curId).ToList();
                if (incoming.Count > 0)
                {
                    foreach (var rel in incoming)
                    {
                        var cutoff = rel.CreatedAt.AddSeconds(5);
                        if (ancestorCutoffs.TryGetValue(curId, out var curCutoff) && curCutoff < cutoff)
                            cutoff = curCutoff;
                        if (!ancestorCutoffs.TryGetValue(rel.SourceBatchId, out var existing) || cutoff > existing)
                            ancestorCutoffs[rel.SourceBatchId] = cutoff;
                        if (visited.Add(rel.SourceBatchId))
                            nextFrontier.Add(rel.SourceBatchId);
                    }
                }
                else
                {
                    var b = curId == currentBatch.Id ? currentBatch : await batches.GetByIdAsync(curId, ct);
                    if (b?.ParentBatchId is int pid && pid > 0)
                    {
                        var cutoff = b.CreatedAt.AddSeconds(5);
                        if (ancestorCutoffs.TryGetValue(curId, out var curCutoff) && curCutoff < cutoff)
                            cutoff = curCutoff;
                        if (!ancestorCutoffs.TryGetValue(pid, out var existing) || cutoff > existing)
                            ancestorCutoffs[pid] = cutoff;
                        if (visited.Add(pid))
                            nextFrontier.Add(pid);
                    }
                }
            }
            frontier = nextFrontier;
        }

        IReadOnlyList<SupplyChainEvent> inheritedRows = Array.Empty<SupplyChainEvent>();
        IReadOnlyDictionary<int, BatchSummary> ancestorSummaries = new Dictionary<int, BatchSummary>();
        if (ancestorCutoffs.Count > 0)
        {
            var rawInherited = await events.GetByBatchIdsAsync(ancestorCutoffs.Keys, ct);
            inheritedRows = rawInherited
                .Where(e => !ancestorCutoffs.TryGetValue(e.BatchId, out var cutoff) || e.CreatedAt <= cutoff)
                .ToList();
            if (inheritedRows.Count > 0)
                ancestorSummaries = await batches.GetSummariesAsync(inheritedRows.Select(e => e.BatchId), ct);
        }

        var allOrgIds = rows.Select(e => e.OrganizationId).Concat(inheritedRows.Select(e => e.OrganizationId)).Distinct();
        var allUserIds = rows.Select(e => e.UserId).Concat(inheritedRows.Select(e => e.UserId)).Distinct();
        var orgs = await organizations.GetByIdsAsync(allOrgIds, ct);
        var usersById = await users.GetByIdsAsync(allUserIds, ct);
        var valid = await IsChainValid(r.BatchId, ct);

        var ownDtos = rows.Select(e => new BatchEventItemDto(e.Id, e.BatchId, e.EventType, e.OrganizationId,
            orgs.TryGetValue(e.OrganizationId, out var o) ? o.Name : null, e.UserId,
            usersById.TryGetValue(e.UserId, out var u) ? u.FullName : null, e.Location, e.EventData, e.PreviousHash, e.CurrentHash, e.CreatedAt)).ToList();
        var inheritedDtos = inheritedRows.Select(e => new BatchEventItemDto(e.Id, e.BatchId, e.EventType, e.OrganizationId,
            orgs.TryGetValue(e.OrganizationId, out var o) ? o.Name : null, e.UserId,
            usersById.TryGetValue(e.UserId, out var u) ? u.FullName : null, e.Location, e.EventData, e.PreviousHash, e.CurrentHash, e.CreatedAt,
            ancestorSummaries.TryGetValue(e.BatchId, out var s) ? s.BatchCode : $"#{e.BatchId}", true)).ToList();

        return new BatchEventsPageDto(ownDtos, total, valid, inheritedDtos);
    }

    public async Task<BatchEventCreatedDto> Handle(CreateBatchEventCommand r, CancellationToken ct)
    {
        var batch = await batches.GetByIdAsync(r.BatchId, ct) ?? throw new Application.Common.Exceptions.NotFoundException($"Lô hàng '{r.BatchId}' không tồn tại.");
        var type = r.EventType.Trim().ToUpperInvariant();
        var allowedTypes = new[] { "HARVEST", "PROCESS", "PACKAGE", "TRANSPORT", "RECEIVE", "INSPECT", "SPLIT", "MERGE" };
        if (!allowedTypes.Contains(type)) throw new ArgumentException("Loại sự kiện không hợp lệ.");
        if (current.UserId <= 0) throw Application.Common.Exceptions.AppException.Forbidden();
        if (type != "INSPECT" && batch.CurrentOrganizationId != (r.OrganizationId ?? current.OrganizationId))
            throw Application.Common.Exceptions.AppException.Forbidden();
        if (string.IsNullOrWhiteSpace(r.EventData) == false && !IsJson(r.EventData)) throw new ArgumentException("EventData phải là JSON hợp lệ.");
        if (type == "INSPECT")
        {
            if (current.Role != Roles.Inspector) throw Application.Common.Exceptions.AppException.Forbidden();
        }
        else
        {
            var orgId = r.OrganizationId ?? current.OrganizationId;
            if (current.Role == Roles.Admin)
            {
                if (orgId is null) throw new ArgumentException("OrganizationId là bắt buộc.");
            }
            else if (current.Role is not (Roles.OrgAdmin or Roles.Farmer or Roles.Operator) ||
                     orgId is null || orgId != current.OrganizationId ||
                     (batch.CurrentOrganizationId.HasValue && orgId != batch.CurrentOrganizationId))
                throw Application.Common.Exceptions.AppException.Forbidden();
            var organization = await organizations.GetByIdAsync(orgId.Value, ct)
                ?? throw new Application.Common.Exceptions.NotFoundException($"Tổ chức '{orgId}' không tồn tại.");
            var expectedOrgType = type switch
            {
                "HARVEST" => new[] { OrganizationTypes.Farm },
                "PROCESS" or "PACKAGE" => new[] { OrganizationTypes.Processor },
                "TRANSPORT" => new[] { OrganizationTypes.Processor, OrganizationTypes.Distributor },
                "RECEIVE" => new[] { OrganizationTypes.Processor, OrganizationTypes.Distributor, OrganizationTypes.Retailer },
                "SPLIT" or "MERGE" => new[] { OrganizationTypes.Processor, OrganizationTypes.Distributor },
                _ => Array.Empty<string>()
            };
            if (!expectedOrgType.Contains(organization.Type)) throw new ArgumentException("Loại tổ chức không được phép ghi sự kiện này.");
            var latestHash = await events.GetLatestHashAsync(r.BatchId, ct);
            var created = new SupplyChainEvent(r.BatchId, type, orgId.Value, current.UserId, r.EventData, r.Location,
                latestHash, r.EventTime?.ToUniversalTime() ?? DateTime.UtcNow);
            var saved = await events.AddAsync(created, ct);
            return new BatchEventCreatedDto(saved.Id, saved.BatchId, saved.EventType, saved.PreviousHash, saved.CurrentHash, saved.CreatedAt);
        }

        var inspectorOrgId = r.OrganizationId ?? current.OrganizationId;
        if (inspectorOrgId is null) throw new ArgumentException("OrganizationId là bắt buộc.");
        var inspectorOrg = await organizations.GetByIdAsync(inspectorOrgId.Value, ct)
            ?? throw new Application.Common.Exceptions.NotFoundException($"Tổ chức '{inspectorOrgId}' không tồn tại.");
        var previous = await events.GetLatestHashAsync(r.BatchId, ct);
        var inspectEvent = new SupplyChainEvent(r.BatchId, type, inspectorOrg.Id, current.UserId, r.EventData, r.Location,
            previous, r.EventTime?.ToUniversalTime() ?? DateTime.UtcNow);
        var result = await events.AddAsync(inspectEvent, ct);
        return new BatchEventCreatedDto(result.Id, result.BatchId, result.EventType, result.PreviousHash, result.CurrentHash, result.CreatedAt);
    }

    public async Task<BatchEventIntegrityDto> Handle(VerifyBatchEventIntegrityQuery r, CancellationToken ct)
    {
        if (await batches.GetByIdAsync(r.BatchId, ct) is null) throw new Application.Common.Exceptions.NotFoundException($"Lô hàng '{r.BatchId}' không tồn tại.");
        var count = await events.CountByBatchAsync(r.BatchId, ct);
        return new BatchEventIntegrityDto(await IsChainValid(r.BatchId, ct), count);
    }

    private async Task<bool> IsChainValid(int batchId, CancellationToken ct)
    {
        string? previous = null;
        const int pageSize = 500;
        for (var skip = 0; ; skip += pageSize)
        {
            var page = await events.GetByBatchAsync(batchId, skip, pageSize, ct);
            foreach (var e in page)
            {
                if (e.PreviousHash != previous || !e.HasValidHash()) return false;
                previous = e.CurrentHash;
            }
            if (page.Count < pageSize) return true;
        }
    }

    private static bool IsJson(string json)
    {
        try { System.Text.Json.JsonDocument.Parse(json).Dispose(); return true; }
        catch (System.Text.Json.JsonException) { return false; }
    }
}
