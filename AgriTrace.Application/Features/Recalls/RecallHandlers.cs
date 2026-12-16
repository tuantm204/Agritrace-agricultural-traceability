using AgriTrace.Domain.Common;
using AgriTrace.Domain.Entities;
using AgriTrace.Domain.Interfaces;
using AgriTrace.Application.Abstractions;
using AgriTrace.Application.Common.Exceptions;
using MediatR;

namespace AgriTrace.Application.Features.Recalls;

public sealed record RecallDto(int RecallId, int BatchId, string Reason, string Severity, int CreatedBy, string? CreatedByName,
    DateTime CreatedAt, string Status, DateTime? ResolvedAt);
public sealed record RecallListDto(IReadOnlyList<RecallDto> Items);
public sealed record NotificationDto(int NotificationId, string Title, string Message, bool IsRead, DateTime CreatedAt);
public sealed record NotificationListDto(IReadOnlyList<NotificationDto> Items, int TotalCount, int Page, int PageSize);
public sealed record UnreadCountDto(int UnreadCount);

public sealed record ListRecallsQuery : IRequest<RecallListDto>;
public sealed record GetRecallQuery(int RecallId) : IRequest<RecallDto>;
public sealed record CreateRecallCommand(int BatchId, string Reason, string Severity) : IRequest<RecallDto>;
public sealed record ResolveRecallCommand(int RecallId) : IRequest<RecallDto>;
public sealed record ListNotificationsQuery(int Page, int PageSize) : IRequest<NotificationListDto>;
public sealed record GetUnreadCountQuery : IRequest<UnreadCountDto>;
public sealed record MarkNotificationReadCommand(int NotificationId) : IRequest<bool>;
public sealed record MarkAllNotificationsReadCommand : IRequest<bool>;

public sealed class RecallHandlers(IRecallRepository recalls, INotificationRepository notifications, IBatchRepository batches,
    IUserRepository users, ICurrentUser current, ICacheService? cache = null, ISupplyChainEventRepository? events = null) : IRequestHandler<ListRecallsQuery, RecallListDto>,
    IRequestHandler<GetRecallQuery, RecallDto>, IRequestHandler<CreateRecallCommand, RecallDto>, IRequestHandler<ResolveRecallCommand, RecallDto>,
    IRequestHandler<ListNotificationsQuery, NotificationListDto>, IRequestHandler<GetUnreadCountQuery, UnreadCountDto>,
    IRequestHandler<MarkNotificationReadCommand, bool>, IRequestHandler<MarkAllNotificationsReadCommand, bool>
{
    public async Task<RecallListDto> Handle(ListRecallsQuery r, CancellationToken ct)
    {
        if (current.Role is not (Roles.Admin or Roles.Inspector)) throw AppException.Forbidden();
        var rows = await recalls.ListAsync(ct);
        var userIds = rows.Select(x => x.CreatedBy).Distinct();
        var nameMap = await users.GetByIdsAsync(userIds, ct);
        return new RecallListDto(rows.Select(x => ToDto(x, nameMap.TryGetValue(x.CreatedBy, out var u) ? u.FullName : null)).ToList());
    }

    public async Task<RecallDto> Handle(GetRecallQuery r, CancellationToken ct)
    {
        if (current.Role is not (Roles.Admin or Roles.Inspector)) throw AppException.Forbidden();
        var recall = await recalls.GetByIdAsync(r.RecallId, ct)
            ?? throw new NotFoundException($"Yêu cầu thu hồi '{r.RecallId}' không tồn tại.");
        var nameMap = await users.GetByIdsAsync(new[] { recall.CreatedBy }, ct);
        return ToDto(recall, nameMap.TryGetValue(recall.CreatedBy, out var user) ? user.FullName : null);
    }

    public async Task<RecallDto> Handle(CreateRecallCommand r, CancellationToken ct)
    {
        if (current.Role is not (Roles.Admin or Roles.Inspector)) throw AppException.Forbidden();
        var batch = await batches.GetByIdAsync(r.BatchId, ct) ?? throw new NotFoundException($"Lô hàng '{r.BatchId}' không tồn tại.");
        if (await recalls.GetOpenByBatchAsync(batch.Id, ct) is not null)
            throw AppException.Conflict("RECALL_ALREADY_OPEN", "Lô hàng đã có yêu cầu thu hồi đang xử lý.");

        var relatedIds = await recalls.GetRelatedBatchIdsAsync(batch.Id, ct);
        var batchById = (await batches.GetAllAsync(ct)).Where(x => relatedIds.Contains(x.Id)).ToDictionary(x => x.Id);
        var orgIds = batchById.Values.Where(x => x.CurrentOrganizationId.HasValue)
            .Select(x => x.CurrentOrganizationId!.Value).Distinct().ToHashSet();
        var recipients = await users.ListAsync(null, null, null, null, 1, int.MaxValue, ct);
        var recipientIds = recipients.Items.Where(u => u.Role == Roles.Admin ||
            (u.Role == Roles.OrgAdmin && u.OrganizationId.HasValue && orgIds.Contains(u.OrganizationId.Value)))
            .Select(u => u.Id).Append(current.UserId).Distinct().ToArray();
        var recall = new Recall(batch.Id, r.Reason, r.Severity, current.UserId);
        var saved = await recalls.AddWithNotificationsAsync(recall, relatedIds, recipientIds, batch.BatchCode, ct);

        if (events is not null && current.UserId > 0)
        {
            foreach (var targetBatchId in relatedIds)
            {
                if (!batchById.TryGetValue(targetBatchId, out var targetBatch)) continue;
                var eventOrgId = targetBatch.CurrentOrganizationId ?? current.OrganizationId;
                if (eventOrgId is not int orgId || orgId <= 0) continue;
                var prevHash = await events.GetLatestHashAsync(targetBatchId, ct);
                var eventData = System.Text.Json.JsonSerializer.Serialize(new
                {
                    action = "RECALL_CREATED",
                    sourceBatchCode = targetBatchId == batch.Id ? null : batch.BatchCode,
                    severity = saved.Severity,
                    reason = saved.Reason,
                });
                await events.AddAsync(new SupplyChainEvent(
                    targetBatchId, "RECALL", orgId, current.UserId, eventData, null, prevHash, saved.CreatedAt), ct);
            }
        }

        if (cache is not null)
            await cache.RemoveAsync(relatedIds.Select(CacheKeys.PublicTrace).ToArray(), ct);
        return ToDto(saved, null);
    }

    public async Task<RecallDto> Handle(ResolveRecallCommand r, CancellationToken ct)
    {
        if (current.Role is not (Roles.Admin or Roles.Inspector)) throw AppException.Forbidden();
        var recall = await recalls.GetByIdAsync(r.RecallId, ct) ?? throw new NotFoundException($"Yêu cầu thu hồi '{r.RecallId}' không tồn tại.");
        var resolvedAt = DateTime.UtcNow;
        recall.Resolve(resolvedAt);
        var relatedIds = await recalls.GetRelatedBatchIdsAsync(recall.BatchId, ct);
        await recalls.UpdateAsync(recall, relatedIds, ct);

        if (events is not null && current.UserId > 0)
        {
            var batchById = (await batches.GetAllAsync(ct)).Where(x => relatedIds.Contains(x.Id)).ToDictionary(x => x.Id);
            batchById.TryGetValue(recall.BatchId, out var sourceBatch);
            foreach (var targetBatchId in relatedIds)
            {
                if (!batchById.TryGetValue(targetBatchId, out var targetBatch)) continue;
                var eventOrgId = targetBatch.CurrentOrganizationId ?? current.OrganizationId;
                if (eventOrgId is not int orgId || orgId <= 0) continue;
                var prevHash = await events.GetLatestHashAsync(targetBatchId, ct);
                var eventData = System.Text.Json.JsonSerializer.Serialize(new
                {
                    action = "RECALL_RESOLVED",
                    sourceBatchCode = targetBatchId == recall.BatchId ? null : sourceBatch?.BatchCode,
                    reason = recall.Reason,
                });
                await events.AddAsync(new SupplyChainEvent(
                    targetBatchId, "RECALL", orgId, current.UserId, eventData, null, prevHash, resolvedAt), ct);
            }
        }

        if (cache is not null)
            await cache.RemoveAsync(relatedIds.Select(CacheKeys.PublicTrace).ToArray(), ct);
        return ToDto(recall, null);
    }

    public async Task<NotificationListDto> Handle(ListNotificationsQuery r, CancellationToken ct)
    {
        var page = Math.Max(1, r.Page);
        var size = Math.Clamp(r.PageSize, 1, 100);
        var result = await notifications.ListAsync(current.UserId, page, size, ct);
        return new NotificationListDto(result.Items.Select(ToDto).ToList(), result.TotalCount, page, size);
    }

    public async Task<UnreadCountDto> Handle(GetUnreadCountQuery r, CancellationToken ct) =>
        new(await notifications.CountUnreadAsync(current.UserId, ct));

    public async Task<bool> Handle(MarkNotificationReadCommand r, CancellationToken ct)
    {
        if (!await notifications.MarkReadAsync(r.NotificationId, current.UserId, ct))
            throw new NotFoundException($"Thông báo '{r.NotificationId}' không tồn tại.");
        return true;
    }

    public async Task<bool> Handle(MarkAllNotificationsReadCommand r, CancellationToken ct)
    {
        await notifications.MarkAllReadAsync(current.UserId, ct);
        return true;
    }

    private static RecallDto ToDto(Recall r, string? name) =>
        new(r.Id, r.BatchId, r.Reason, r.Severity, r.CreatedBy, name, r.CreatedAt, r.Status, r.ResolvedAt);

    private static NotificationDto ToDto(Notification n) =>
        new(n.Id, n.Title, n.Message, n.IsRead, n.CreatedAt);
}
