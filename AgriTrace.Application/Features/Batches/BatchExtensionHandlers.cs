using AgriTrace.Application.Abstractions;
using AgriTrace.Application.Common.Exceptions;
using AgriTrace.Application.Contracts;
using AgriTrace.Domain.Common;
using AgriTrace.Domain.Entities;
using AgriTrace.Domain.Interfaces;
using MediatR;

namespace AgriTrace.Application.Features.Batches;

public record SplitChildInput(decimal Quantity);
public record SplitBatchCommand(int BatchId, IReadOnlyList<SplitChildInput>? ChildBatches) : IRequest<BatchSplitResultDto>;

public class SplitBatchHandler(IBatchRepository batches, ICurrentUser current, ISupplyChainEventRepository events, IOrganizationRepository organizations)
    : IRequestHandler<SplitBatchCommand, BatchSplitResultDto>
{
    public async Task<BatchSplitResultDto> Handle(SplitBatchCommand r, CancellationToken ct)
    {
        if (r.ChildBatches is null || r.ChildBatches.Count == 0) throw new ArgumentException("Cần ít nhất một lô con.");
        var parent = await batches.GetByIdAsync(r.BatchId, ct) ?? throw new NotFoundException($"Lô hàng '{r.BatchId}' không tồn tại.");
        EnsureCanOperate(current, parent.CurrentOrganizationId);
        var total = r.ChildBatches.Sum(c => c.Quantity);
        if (r.ChildBatches.Any(c => c.Quantity <= 0) || total > parent.Quantity)
            throw new ArgumentException("Số lượng lô con phải lớn hơn 0 và tổng không được vượt số lượng lô cha.");

        parent.ReduceQuantity(total);
        var prefix = $"BTH-{DateTime.UtcNow:yyyyMMdd}-";
        var seq = await batches.CountByCodePrefixAsync(prefix, ct) + 1;
        var children = new List<Batch>();
        foreach (var child in r.ChildBatches)
        {
            var code = $"{prefix}{seq:000}";
            while (await batches.CodeExistsAsync(code, ct)) code = $"{prefix}{++seq:000}";
            seq++;
            children.Add(new Batch(parent.ProductId, code, child.Quantity, parent.CurrentOrganizationId,
                parent.Id, parent.RootBatchId ?? parent.Id, parent.SeasonId, parent.QualityGrade, parent.ExpiryDate));
        }

        var organization = await organizations.GetByIdAsync(parent.CurrentOrganizationId!.Value, ct)
            ?? throw new NotFoundException($"Tổ chức '{parent.CurrentOrganizationId}' không tồn tại.");
        if (organization.Type is not (OrganizationTypes.Processor or OrganizationTypes.Distributor))
            throw new ArgumentException("Chỉ PROCESSOR hoặc DISTRIBUTOR được tách lô.");
        var previousHash = await events.GetLatestHashAsync(parent.Id, ct);
        var splitEvent = new SupplyChainEvent(parent.Id, "SPLIT", organization.Id, current.UserId,
            System.Text.Json.JsonSerializer.Serialize(new { childBatchCount = children.Count, quantity = total }), null, previousHash, DateTime.UtcNow);
        var savedChildren = await batches.SplitAsync(parent, children, splitEvent, ct);
        return new BatchSplitResultDto(parent.Id, null, savedChildren.Select(c =>
            new BatchSplitChildDto(c.Id, c.BatchCode, c.Quantity, c.QrCode)).ToList());
    }

    internal static void EnsureCanOperate(ICurrentUser current, int? organizationId)
    {
        if (current.Role == Roles.Admin) return;
        if (current.Role is Roles.OrgAdmin or Roles.Operator && current.OrganizationId == organizationId) return;
        throw AppException.Forbidden();
    }
}

public record MergeSourceInput(int BatchId, decimal Quantity);
public record MergeBatchCommand(IReadOnlyList<MergeSourceInput>? Sources) : IRequest<BatchMergeResultDto>;

public class MergeBatchHandler(IBatchRepository batches, ICurrentUser current, ISupplyChainEventRepository events, IOrganizationRepository organizations)
    : IRequestHandler<MergeBatchCommand, BatchMergeResultDto>
{
    public async Task<BatchMergeResultDto> Handle(MergeBatchCommand r, CancellationToken ct)
    {
        if (r.Sources is null || r.Sources.Count < 2) throw new ArgumentException("Cần ít nhất 2 lô nguồn.");
        if (r.Sources.Select(s => s.BatchId).Distinct().Count() != r.Sources.Count) throw new ArgumentException("Không được chọn trùng lô nguồn.");
        if (r.Sources.Any(s => s.Quantity <= 0)) throw new ArgumentException("Số lượng lấy từ mỗi lô phải lớn hơn 0.");
        var sources = new List<(Batch Batch, decimal Quantity)>();
        foreach (var source in r.Sources)
        {
            var batch = await batches.GetByIdAsync(source.BatchId, ct) ?? throw new NotFoundException($"Lô hàng '{source.BatchId}' không tồn tại.");
            SplitBatchHandler.EnsureCanOperate(current, batch.CurrentOrganizationId);
            if (source.Quantity > batch.Quantity) throw new ArgumentException($"Số lượng lấy vượt số lượng lô '{batch.BatchCode}'.");
            sources.Add((batch, source.Quantity));
        }
        if (sources.Select(s => s.Batch.ProductId).Distinct().Count() != 1) throw new ArgumentException("Các lô nguồn phải cùng sản phẩm.");
        if (sources.Select(s => s.Batch.CurrentOrganizationId).Distinct().Count() != 1) throw new ArgumentException("Các lô nguồn phải cùng tổ chức đang giữ.");

        var total = sources.Sum(s => s.Quantity);
        var prefix = $"BTH-{DateTime.UtcNow:yyyyMMdd}-";
        var seq = await batches.CountByCodePrefixAsync(prefix, ct) + 1;
        var code = $"{prefix}{seq:000}";
        while (await batches.CodeExistsAsync(code, ct)) code = $"{prefix}{++seq:000}";
        foreach (var source in sources) source.Batch.ReduceQuantity(source.Quantity);
        var rootIds = sources.Select(s => s.Batch.RootBatchId ?? s.Batch.Id).Distinct().ToArray();
        var seasonIds = sources.Select(s => s.Batch.SeasonId).Distinct().ToArray();
        var mergedGrade = QualityGrades.ResolveMerged(sources.Select(s => s.Batch.QualityGrade));
        var expiry = sources.Select(s => s.Batch.ExpiryDate).Where(d => d.HasValue).Min();
        var result = new Batch(sources[0].Batch.ProductId, code, total, sources[0].Batch.CurrentOrganizationId,
            null, rootIds.Length == 1 ? rootIds[0] : null, seasonIds.Length == 1 ? seasonIds[0] : null,
            mergedGrade, expiry);
        var organization = await organizations.GetByIdAsync(sources[0].Batch.CurrentOrganizationId!.Value, ct)
            ?? throw new NotFoundException($"Tổ chức '{sources[0].Batch.CurrentOrganizationId}' không tồn tại.");
        if (organization.Type is not (OrganizationTypes.Processor or OrganizationTypes.Distributor))
            throw new ArgumentException("Chỉ PROCESSOR hoặc DISTRIBUTOR được gộp lô.");
        var previousHash = await events.GetLatestHashAsync(sources[0].Batch.Id, ct);
        var mergeEvent = new SupplyChainEvent(sources[0].Batch.Id, "MERGE", organization.Id, current.UserId,
            System.Text.Json.JsonSerializer.Serialize(new { sourceBatchIds = sources.Select(s => s.Batch.Id).ToArray(), quantity = total }), null, previousHash, DateTime.UtcNow);
        var saved = await batches.MergeAsync(sources, result, mergeEvent, ct);
        return new BatchMergeResultDto(new BatchMergeResultItemDto(saved.Id, saved.BatchCode, saved.Quantity, saved.QrCode), null,
            sources.Select(s => s.Batch.Id).ToList());
    }
}

