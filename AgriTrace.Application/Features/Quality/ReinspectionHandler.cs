using System.Text.Json;
using AgriTrace.Application.Abstractions;
using AgriTrace.Application.Common.Exceptions;
using AgriTrace.Domain.Common;
using AgriTrace.Domain.Entities;
using AgriTrace.Domain.Interfaces;
using MediatR;

namespace AgriTrace.Application.Features.Quality;

public sealed record RequestReinspectionCommand(int BatchId, string Note) : IRequest<InspectionDto>;
public sealed record CancelBatchCommand(int BatchId, string Reason) : IRequest<BatchCancelledDto>;
public sealed record BatchCancelledDto(int BatchId, string BatchCode, decimal CancelledQuantity, string Reason);

public sealed class RequestReinspectionHandler(
    IBatchRepository batches,
    IInspectionRepository inspections,
    ISupplyChainEventRepository events,
    IUserRepository users,
    IOrganizationRepository organizations,
    INotificationRepository notifications,
    ICacheService cache,
    ICurrentUser current)
    : IRequestHandler<RequestReinspectionCommand, InspectionDto>
{
    public const int MaxFailedInspections = 3;

    public async Task<InspectionDto> Handle(RequestReinspectionCommand r, CancellationToken ct)
    {
        var note = r.Note?.Trim();
        if (string.IsNullOrWhiteSpace(note))
            throw new ArgumentException("Vui lòng nhập nội dung đã xử lý / khắc phục trước khi gửi kiểm định lại.");
        if (note.Length > 500)
            throw new ArgumentException("Ghi chú khắc phục tối đa 500 ký tự.");

        var batch = await batches.GetByIdAsync(r.BatchId, ct)
            ?? throw new NotFoundException($"Lô hàng '{r.BatchId}' không tồn tại.");

        if (current.Role != Roles.Admin)
        {
            if (current.Role is not (Roles.OrgAdmin or Roles.Farmer or Roles.Operator)
                || current.OrganizationId is null
                || current.OrganizationId != batch.CurrentOrganizationId)
                throw AppException.Forbidden("Bạn không có quyền gửi yêu cầu kiểm định lại cho lô hàng này.");
        }

        if (batch.Quantity <= 0)
            throw new ArgumentException("Lô hàng đã hết số lượng, không thể yêu cầu kiểm định lại.");

        var infoMap = await batches.GetListInfoAsync(new[] { batch.Id }, ct);
        infoMap.TryGetValue(batch.Id, out var info);
        if (info?.IsRecalled == true)
            throw new ArgumentException("Lô hàng đang bị thu hồi, không thể yêu cầu kiểm định lại.");
        if (info?.IsCancelled == true)
            throw new ArgumentException("Lô hàng đã bị hủy, không thể yêu cầu kiểm định lại.");
        if (!string.Equals(info?.LatestInspectionResult, "FAIL", StringComparison.OrdinalIgnoreCase))
            throw new ArgumentException("Chỉ gửi yêu cầu kiểm định lại cho lô hàng đang có kết quả Không đạt.");
        if ((info?.FailedInspectionCount ?? 0) >= MaxFailedInspections)
            throw new ArgumentException($"Lô hàng đã kiểm định không đạt {MaxFailedInspections}/{MaxFailedInspections} lần, không thể kiểm định lại. Vui lòng hủy lô.");

        var actor = await users.GetByIdAsync(current.UserId, ct)
            ?? throw new NotFoundException("Người dùng không tồn tại.");
        var orgId = batch.CurrentOrganizationId ?? actor.OrganizationId
            ?? throw new ArgumentException("Không xác định được tổ chức của lô hàng.");
        var org = await organizations.GetByIdAsync(orgId, ct);

        var inspection = new Inspection(batch.Id, actor.Id, "PENDING", $"[Yêu cầu kiểm định lại] {note}");
        var previousHash = await events.GetLatestHashAsync(batch.Id, ct);
        var eventData = JsonSerializer.Serialize(new
        {
            action = "REINSPECTION_REQUESTED",
            note,
            requestedBy = actor.FullName,
        });

        inspection = await inspections.AddWithEventAsync(
            inspection,
            _ => new SupplyChainEvent(batch.Id, "INSPECT", orgId, actor.Id, eventData, org?.Address, previousHash, inspection.CreatedAt),
            ct);

        var inspectors = await users.ListAsync(null, Roles.Inspector, true, null, 1, 200, ct);
        var inspectorIds = inspectors.Items.Select(u => u.Id).ToArray();
        var orgName = org?.Name ?? "Nông trại";
        await notifications.AddForUsersAsync(
            inspectorIds,
            $"Yêu cầu kiểm định lại lô {batch.BatchCode}",
            $"{orgName} đã xử lý lại lô {batch.BatchCode} và gửi yêu cầu kiểm định lại. Nội dung khắc phục: {note}",
            ct);

        await cache.RemoveAsync(new[] { CacheKeys.PublicTrace(batch.Id) }, ct);

        return new InspectionDto(inspection.Id, inspection.BatchId, inspection.InspectorId, actor.FullName,
            inspection.Result, inspection.Notes, inspection.CreatedAt, batch.BatchCode);
    }
}

public sealed class CancelBatchHandler(
    IBatchRepository batches,
    ISupplyChainEventRepository events,
    IUserRepository users,
    IOrganizationRepository organizations,
    ICacheService cache,
    ICurrentUser current)
    : IRequestHandler<CancelBatchCommand, BatchCancelledDto>
{
    public async Task<BatchCancelledDto> Handle(CancelBatchCommand r, CancellationToken ct)
    {
        var reason = r.Reason?.Trim();
        if (string.IsNullOrWhiteSpace(reason))
            throw new ArgumentException("Vui lòng nhập lý do hủy lô hàng.");
        if (reason.Length > 500)
            throw new ArgumentException("Lý do hủy tối đa 500 ký tự.");

        var batch = await batches.GetByIdAsync(r.BatchId, ct)
            ?? throw new NotFoundException($"Lô hàng '{r.BatchId}' không tồn tại.");

        if (current.Role != Roles.Admin)
        {
            if (current.Role is not (Roles.OrgAdmin or Roles.Farmer or Roles.Operator)
                || current.OrganizationId is null
                || current.OrganizationId != batch.CurrentOrganizationId)
                throw AppException.Forbidden("Bạn không có quyền hủy lô hàng này.");
        }

        if (batch.Quantity <= 0)
            throw new ArgumentException("Lô hàng đã hết tồn kho hoặc đã bị hủy.");

        var infoMap = await batches.GetListInfoAsync(new[] { batch.Id }, ct);
        infoMap.TryGetValue(batch.Id, out var info);
        if (info?.IsRecalled == true)
            throw new ArgumentException("Lô hàng đang có lệnh thu hồi, không thể hủy thủ công.");
        if (info?.IsCancelled == true)
            throw new ArgumentException("Lô hàng này đã được hủy trước đó.");
        if (!string.Equals(info?.LatestInspectionResult, "FAIL", StringComparison.OrdinalIgnoreCase))
            throw new ArgumentException("Chỉ được hủy lô hàng đang có kết quả kiểm định Không đạt.");

        var actor = await users.GetByIdAsync(current.UserId, ct)
            ?? throw new NotFoundException("Người dùng không tồn tại.");
        var orgId = batch.CurrentOrganizationId ?? actor.OrganizationId
            ?? throw new ArgumentException("Không xác định được tổ chức của lô hàng.");
        var org = await organizations.GetByIdAsync(orgId, ct);

        var cancelledQty = batch.Quantity;
        var previousHash = await events.GetLatestHashAsync(batch.Id, ct);
        var eventData = JsonSerializer.Serialize(new
        {
            action = "BATCH_CANCELLED",
            reason,
            cancelledQuantity = cancelledQty,
            cancelledBy = actor.FullName,
        });
        var cancelEvent = new SupplyChainEvent(
            batch.Id, "INSPECT", orgId, actor.Id, eventData, org?.Address, previousHash, DateTime.UtcNow);

        var orgUsers = await users.ListAsync(orgId, null, true, null, 1, 200, ct);
        var recipientIds = orgUsers.Items
            .Where(u => u.Role == Roles.OrgAdmin && u.Id != actor.Id)
            .Select(u => u.Id)
            .ToArray();

        await batches.CancelAsync(
            batch.Id,
            cancelEvent,
            recipientIds,
            $"Lô hàng {batch.BatchCode} đã bị hủy",
            $"{actor.FullName} đã hủy lô {batch.BatchCode} ({cancelledQty:0.##}) do kiểm định không đạt. Lý do: {reason}",
            ct);

        await cache.RemoveAsync(new[] { CacheKeys.PublicTrace(batch.Id) }, ct);

        return new BatchCancelledDto(batch.Id, batch.BatchCode, cancelledQty, reason);
    }
}
