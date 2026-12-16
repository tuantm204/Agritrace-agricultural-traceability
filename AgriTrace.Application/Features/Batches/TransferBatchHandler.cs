using System.Text.Json;
using AgriTrace.Application.Abstractions;
using AgriTrace.Application.Common;
using AgriTrace.Application.Common.Exceptions;
using AgriTrace.Application.Contracts;
using AgriTrace.Domain.Common;
using AgriTrace.Domain.Entities;
using AgriTrace.Domain.Interfaces;
using MediatR;

namespace AgriTrace.Application.Features.Batches;

public record TransferTargetOrgDto(int OrganizationId, string Name, string Type, string? Address);
public record BatchTransferResultDto(int BatchId, string BatchCode, int FromOrganizationId, string FromOrganizationName,
    int ToOrganizationId, string ToOrganizationName, string Status = "PENDING");

public record ListTransferTargetsQuery(int BatchId) : IRequest<IReadOnlyList<TransferTargetOrgDto>>;
public record TransferBatchCommand(int BatchId, int TargetOrganizationId, string? Location, string? Note) : IRequest<BatchTransferResultDto>;
public record RejectedTransferDto(
    int EventId, int BatchId, string BatchCode, int ProductId, string? ProductName, string? ProductUnit,
    decimal Quantity, string? QualityGrade, int FromOrganizationId, string? FromOrganizationName,
    string? Reason, string? RejectedByName, DateTime RejectedAt);

public record ListIncomingTransfersQuery(int Page, int PageSize) : IRequest<PaginationResponse<BatchDto>>;
public record ListRejectedTransfersQuery(int Page, int PageSize) : IRequest<PaginationResponse<RejectedTransferDto>>;
public record AcceptTransferCommand(int BatchId, string? Location, string? Note) : IRequest<BatchTransferResultDto>;
public record RejectTransferCommand(int BatchId, string Reason) : IRequest<BatchTransferResultDto>;

public static class BatchTransferRules
{
    public static string[] AllowedTargetTypes(string? sourceOrgType) => sourceOrgType switch
    {
        OrganizationTypes.Farm => new[] { OrganizationTypes.Processor },
        OrganizationTypes.Processor => new[] { OrganizationTypes.Distributor, OrganizationTypes.Retailer },
        OrganizationTypes.Distributor => new[] { OrganizationTypes.Retailer },
        _ => Array.Empty<string>(),
    };

    public static void EnsureCanTransfer(ICurrentUser current, int? batchOrgId)
    {
        if (current.Role == Roles.Admin) return;
        if (current.Role is Roles.OrgAdmin or Roles.Operator &&
            current.OrganizationId.HasValue && current.OrganizationId == batchOrgId)
            return;
        throw AppException.Forbidden("Bạn không có quyền chuyển giao lô hàng này.");
    }

    public static void EnsureCanRespondTransfer(ICurrentUser current, int targetOrgId)
    {
        if (current.Role == Roles.Admin) return;
        if (current.Role is Roles.OrgAdmin or Roles.Operator &&
            current.OrganizationId.HasValue && current.OrganizationId == targetOrgId)
            return;
        throw AppException.Forbidden("Bạn không có quyền xác nhận hoặc hoàn trả lô hàng này.");
    }

    internal static string? TrimOptional(string? value, int maxLength, string fieldName)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        var trimmed = value.Trim();
        if (trimmed.Length > maxLength) throw new ArgumentException($"{fieldName} tối đa {maxLength} ký tự.");
        return trimmed;
    }
}

public class ListTransferTargetsHandler(IBatchRepository batches, IOrganizationRepository organizations, ICurrentUser current)
    : IRequestHandler<ListTransferTargetsQuery, IReadOnlyList<TransferTargetOrgDto>>
{
    public async Task<IReadOnlyList<TransferTargetOrgDto>> Handle(ListTransferTargetsQuery r, CancellationToken ct)
    {
        var batch = await batches.GetByIdAsync(r.BatchId, ct)
            ?? throw new NotFoundException($"Lô hàng '{r.BatchId}' không tồn tại.");
        BatchTransferRules.EnsureCanTransfer(current, batch.CurrentOrganizationId);
        if (batch.CurrentOrganizationId is not int currentOrgId) return Array.Empty<TransferTargetOrgDto>();

        var currentOrg = await organizations.GetByIdAsync(currentOrgId, ct)
            ?? throw new NotFoundException($"Tổ chức '{currentOrgId}' không tồn tại.");
        var allowedTypes = BatchTransferRules.AllowedTargetTypes(currentOrg.Type);
        if (allowedTypes.Length == 0) return Array.Empty<TransferTargetOrgDto>();

        var active = await organizations.ListAsync(null, OrganizationStatuses.Active, null, 1, 200, ct);
        return active.Items
            .Where(o => o.Id != currentOrgId && allowedTypes.Contains(o.Type))
            .OrderBy(o => Array.IndexOf(allowedTypes, o.Type))
            .ThenBy(o => o.Name)
            .Select(o => new TransferTargetOrgDto(o.Id, o.Name, o.Type, o.Address))
            .ToList();
    }
}

public class ListIncomingTransfersHandler(IBatchRepository batches, IProductRepository products, IOrganizationRepository orgs, ICurrentUser current)
    : IRequestHandler<ListIncomingTransfersQuery, PaginationResponse<BatchDto>>
{
    public async Task<PaginationResponse<BatchDto>> Handle(ListIncomingTransfersQuery r, CancellationToken ct)
    {
        var (page, size) = Paging.Normalize(r.Page, r.PageSize);
        if (current.OrganizationId is not int targetOrgId)
            return new PaginationResponse<BatchDto>(Array.Empty<BatchDto>(), 0, page, size);

        var paged = await batches.ListIncomingTransfersAsync(targetOrgId, page, size, ct);
        if (paged.Items.Count == 0)
            return new PaginationResponse<BatchDto>(Array.Empty<BatchDto>(), paged.TotalCount, page, size);

        var prods = await products.GetByIdsAsync(paged.Items.Select(b => b.ProductId), ct);
        var orgNames = await orgs.GetByIdsAsync(paged.Items.Where(b => b.CurrentOrganizationId.HasValue).Select(b => b.CurrentOrganizationId!.Value), ct);
        var infos = await batches.GetListInfoAsync(paged.Items.Select(b => b.Id), ct) ?? new Dictionary<int, BatchListInfo>();
        var items = paged.Items.Select(b => BatchMapper.ToDto(b,
            prods.TryGetValue(b.ProductId, out var p) ? p : null,
            b.CurrentOrganizationId.HasValue && orgNames.TryGetValue(b.CurrentOrganizationId.Value, out var o) ? o : null,
            infos.TryGetValue(b.Id, out var info) ? info : null)).ToList();
        return new PaginationResponse<BatchDto>(items, paged.TotalCount, page, size);
    }
}

public class ListRejectedTransfersHandler(IBatchRepository batches, IProductRepository products, IUserRepository users, ICurrentUser current)
    : IRequestHandler<ListRejectedTransfersQuery, PaginationResponse<RejectedTransferDto>>
{
    public async Task<PaginationResponse<RejectedTransferDto>> Handle(ListRejectedTransfersQuery r, CancellationToken ct)
    {
        var (page, size) = Paging.Normalize(r.Page, r.PageSize);
        if (current.OrganizationId is not int targetOrgId)
            return new PaginationResponse<RejectedTransferDto>(Array.Empty<RejectedTransferDto>(), 0, page, size);

        var paged = await batches.ListRejectedTransfersAsync(targetOrgId, page, size, ct);
        if (paged.Items.Count == 0)
            return new PaginationResponse<RejectedTransferDto>(Array.Empty<RejectedTransferDto>(), paged.TotalCount, page, size);

        var prods = await products.GetByIdsAsync(paged.Items.Select(x => x.ProductId), ct);
        var userIds = paged.Items.Select(x => x.RejectedByUserId).Distinct().ToList();
        var userNames = new Dictionary<int, string>();
        foreach (var uid in userIds)
        {
            var u = await users.GetByIdAsync(uid, ct);
            if (u is not null) userNames[uid] = u.FullName;
        }

        var items = paged.Items.Select(x =>
        {
            prods.TryGetValue(x.ProductId, out var p);
            userNames.TryGetValue(x.RejectedByUserId, out var uName);
            return new RejectedTransferDto(
                x.EventId, x.BatchId, x.BatchCode, x.ProductId, p?.Name, p?.Unit,
                x.Quantity, x.QualityGrade, x.FromOrganizationId, x.FromOrganizationName,
                x.Reason, uName, x.RejectedAt);
        }).ToList();

        return new PaginationResponse<RejectedTransferDto>(items, paged.TotalCount, page, size);
    }
}

public class TransferBatchHandler(IBatchRepository batches, IOrganizationRepository organizations, ISupplyChainEventRepository events,
    IUserRepository users, ICacheService cache, ICurrentUser current)
    : IRequestHandler<TransferBatchCommand, BatchTransferResultDto>
{
    public async Task<BatchTransferResultDto> Handle(TransferBatchCommand r, CancellationToken ct)
    {
        var batch = await batches.GetByIdAsync(r.BatchId, ct)
            ?? throw new NotFoundException($"Lô hàng '{r.BatchId}' không tồn tại.");
        BatchTransferRules.EnsureCanTransfer(current, batch.CurrentOrganizationId);

        if (batch.Quantity <= 0)
            throw new ArgumentException("Lô hàng đã hết số lượng, không thể chuyển giao.");
        if (batch.CurrentOrganizationId is not int fromOrgId)
            throw new ArgumentException("Lô hàng chưa thuộc tổ chức nào.");

        var infoMap = await batches.GetListInfoAsync(new[] { batch.Id }, ct);
        infoMap.TryGetValue(batch.Id, out var info);
        if (info is not null)
        {
            if (info.IsRecalled)
                throw new ArgumentException("Lô hàng đang bị thu hồi, không được phép chuyển giao.");
            if (string.Equals(info.LatestInspectionResult, "FAIL", StringComparison.OrdinalIgnoreCase))
                throw new ArgumentException("Lô hàng kiểm định không đạt, không được phép chuyển giao.");
            if (string.Equals(info.Transfer?.Status, "PENDING", StringComparison.OrdinalIgnoreCase))
                throw new ArgumentException($"Lô hàng đang chờ {info.Transfer?.ToOrganizationName ?? "bên nhận"} xác nhận nhận hàng.");
        }

        var fromOrg = await organizations.GetByIdAsync(fromOrgId, ct)
            ?? throw new NotFoundException($"Tổ chức '{fromOrgId}' không tồn tại.");
        if (fromOrg.Type == OrganizationTypes.Farm &&
            !string.Equals(info?.LatestInspectionResult, "PASS", StringComparison.OrdinalIgnoreCase))
            throw new ArgumentException("Lô hàng phải được kiểm định Đạt trước khi chuyển giao sang cơ sở chế biến.");
        var targetOrg = await organizations.GetByIdAsync(r.TargetOrganizationId, ct)
            ?? throw new NotFoundException($"Tổ chức nhận '{r.TargetOrganizationId}' không tồn tại.");
        if (targetOrg.Status != OrganizationStatuses.Active)
            throw new ArgumentException("Tổ chức nhận đang ngừng hoạt động.");

        var allowedTypes = BatchTransferRules.AllowedTargetTypes(fromOrg.Type);
        if (!allowedTypes.Contains(targetOrg.Type))
            throw new ArgumentException($"Không thể chuyển giao lô từ {fromOrg.Type} sang {targetOrg.Type}.");

        var note = BatchTransferRules.TrimOptional(r.Note, 500, "Ghi chú");
        var location = BatchTransferRules.TrimOptional(r.Location, 200, "Địa điểm");
        var eventData = JsonSerializer.Serialize(new
        {
            action = "TRANSFER_REQUEST",
            fromOrganizationId = fromOrg.Id,
            fromOrganizationName = fromOrg.Name,
            toOrganizationId = targetOrg.Id,
            toOrganizationName = targetOrg.Name,
            note,
        });
        var previousHash = await events.GetLatestHashAsync(batch.Id, ct);
        var transferEvent = new SupplyChainEvent(batch.Id, "TRANSPORT", fromOrg.Id, current.UserId,
            eventData, location, previousHash, DateTime.UtcNow);

        var targetUsers = await users.ListAsync(targetOrg.Id, null, true, null, 1, 200, ct);
        var recipientIds = targetUsers.Items
            .Where(u => u.Role is Roles.OrgAdmin or Roles.Operator)
            .Select(u => u.Id)
            .Distinct()
            .ToArray();

        var notifTitle = $"Yêu cầu nhận lô hàng {batch.BatchCode}";
        var notifMessage = $"{fromOrg.Name} đã gửi lô {batch.BatchCode} ({batch.Quantity:0.##}) tới {targetOrg.Name}. Vui lòng xem trước và xác nhận nhận hàng hoặc hoàn trả."
            + (string.IsNullOrWhiteSpace(note) ? "" : $" Ghi chú: {note}");

        await batches.RequestTransferAsync(transferEvent, recipientIds, notifTitle, notifMessage, ct);
        await cache.RemoveAsync(new[] { CacheKeys.PublicTrace(batch.Id) }, ct);

        return new BatchTransferResultDto(batch.Id, batch.BatchCode, fromOrg.Id, fromOrg.Name, targetOrg.Id, targetOrg.Name, "PENDING");
    }
}

public class AcceptTransferHandler(IBatchRepository batches, IOrganizationRepository organizations, ISupplyChainEventRepository events,
    IUserRepository users, ICacheService cache, ICurrentUser current)
    : IRequestHandler<AcceptTransferCommand, BatchTransferResultDto>
{
    public async Task<BatchTransferResultDto> Handle(AcceptTransferCommand r, CancellationToken ct)
    {
        var batch = await batches.GetByIdAsync(r.BatchId, ct)
            ?? throw new NotFoundException($"Lô hàng '{r.BatchId}' không tồn tại.");
        var infoMap = await batches.GetListInfoAsync(new[] { batch.Id }, ct);
        infoMap.TryGetValue(batch.Id, out var info);
        var pending = info?.Transfer;
        if (pending is null || !string.Equals(pending.Status, "PENDING", StringComparison.OrdinalIgnoreCase))
            throw new ArgumentException("Lô hàng này không có yêu cầu chuyển giao nào đang chờ nhận.");
        if (info?.IsRecalled == true)
            throw new ArgumentException("Lô hàng đang bị thu hồi, không thể nhận hàng.");

        BatchTransferRules.EnsureCanRespondTransfer(current, pending.ToOrganizationId);

        var fromOrg = await organizations.GetByIdAsync(pending.FromOrganizationId, ct)
            ?? throw new NotFoundException($"Tổ chức gửi '{pending.FromOrganizationId}' không tồn tại.");
        var targetOrg = await organizations.GetByIdAsync(pending.ToOrganizationId, ct)
            ?? throw new NotFoundException($"Tổ chức nhận '{pending.ToOrganizationId}' không tồn tại.");

        batch.TransferTo(targetOrg.Id);

        var note = BatchTransferRules.TrimOptional(r.Note, 500, "Ghi chú");
        var location = BatchTransferRules.TrimOptional(r.Location, 200, "Địa điểm") ?? targetOrg.Address;
        var eventData = JsonSerializer.Serialize(new
        {
            action = "TRANSFER_ACCEPTED",
            fromOrganizationId = fromOrg.Id,
            fromOrganizationName = fromOrg.Name,
            toOrganizationId = targetOrg.Id,
            toOrganizationName = targetOrg.Name,
            note,
        });
        var previousHash = await events.GetLatestHashAsync(batch.Id, ct);
        var receiveEvent = new SupplyChainEvent(batch.Id, "RECEIVE", targetOrg.Id, current.UserId,
            eventData, location, previousHash, DateTime.UtcNow);

        var senderUsers = await users.ListAsync(fromOrg.Id, null, true, null, 1, 200, ct);
        var recipientIds = senderUsers.Items
            .Where(u => u.Role is Roles.OrgAdmin or Roles.Operator)
            .Select(u => u.Id)
            .Distinct()
            .ToArray();

        var notifTitle = $"Đã xác nhận nhận lô {batch.BatchCode}";
        var notifMessage = $"{targetOrg.Name} đã xác nhận nhận lô {batch.BatchCode} ({batch.Quantity:0.##}) từ {fromOrg.Name}."
            + (string.IsNullOrWhiteSpace(note) ? "" : $" Ghi chú: {note}");

        await batches.TransferAsync(batch, receiveEvent, recipientIds, notifTitle, notifMessage, ct);
        await cache.RemoveAsync(new[] { CacheKeys.PublicTrace(batch.Id) }, ct);

        return new BatchTransferResultDto(batch.Id, batch.BatchCode, fromOrg.Id, fromOrg.Name, targetOrg.Id, targetOrg.Name, "ACCEPTED");
    }
}

public class RejectTransferHandler(IBatchRepository batches, IOrganizationRepository organizations, ISupplyChainEventRepository events,
    IUserRepository users, ICacheService cache, ICurrentUser current)
    : IRequestHandler<RejectTransferCommand, BatchTransferResultDto>
{
    public async Task<BatchTransferResultDto> Handle(RejectTransferCommand r, CancellationToken ct)
    {
        var reason = BatchTransferRules.TrimOptional(r.Reason, 500, "Lý do hoàn trả");
        if (string.IsNullOrWhiteSpace(reason))
            throw new ArgumentException("Vui lòng nhập lý do hoàn trả lô hàng.");

        var batch = await batches.GetByIdAsync(r.BatchId, ct)
            ?? throw new NotFoundException($"Lô hàng '{r.BatchId}' không tồn tại.");
        var infoMap = await batches.GetListInfoAsync(new[] { batch.Id }, ct);
        infoMap.TryGetValue(batch.Id, out var info);
        var pending = info?.Transfer;
        if (pending is null || !string.Equals(pending.Status, "PENDING", StringComparison.OrdinalIgnoreCase))
            throw new ArgumentException("Lô hàng này không có yêu cầu chuyển giao nào đang chờ nhận.");

        BatchTransferRules.EnsureCanRespondTransfer(current, pending.ToOrganizationId);

        var fromOrg = await organizations.GetByIdAsync(pending.FromOrganizationId, ct)
            ?? throw new NotFoundException($"Tổ chức gửi '{pending.FromOrganizationId}' không tồn tại.");
        var targetOrg = await organizations.GetByIdAsync(pending.ToOrganizationId, ct)
            ?? throw new NotFoundException($"Tổ chức nhận '{pending.ToOrganizationId}' không tồn tại.");

        var eventData = JsonSerializer.Serialize(new
        {
            action = "TRANSFER_REJECTED",
            fromOrganizationId = fromOrg.Id,
            fromOrganizationName = fromOrg.Name,
            toOrganizationId = targetOrg.Id,
            toOrganizationName = targetOrg.Name,
            reason,
        });
        var previousHash = await events.GetLatestHashAsync(batch.Id, ct);
        var rejectEvent = new SupplyChainEvent(batch.Id, "TRANSPORT", targetOrg.Id, current.UserId,
            eventData, targetOrg.Address, previousHash, DateTime.UtcNow);

        var senderUsers = await users.ListAsync(fromOrg.Id, null, true, null, 1, 200, ct);
        var recipientIds = senderUsers.Items
            .Where(u => u.Role is Roles.OrgAdmin or Roles.Operator)
            .Select(u => u.Id)
            .Distinct()
            .ToArray();

        var notifTitle = $"Lô {batch.BatchCode} bị hoàn trả";
        var notifMessage = $"{targetOrg.Name} đã hoàn trả lô {batch.BatchCode} về {fromOrg.Name}. Lý do: {reason}";

        await batches.RejectTransferAsync(rejectEvent, recipientIds, notifTitle, notifMessage, ct);
        await cache.RemoveAsync(new[] { CacheKeys.PublicTrace(batch.Id) }, ct);

        return new BatchTransferResultDto(batch.Id, batch.BatchCode, fromOrg.Id, fromOrg.Name, targetOrg.Id, targetOrg.Name, "REJECTED");
    }
}
