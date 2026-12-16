using AgriTrace.Application.Common.Exceptions;
using AgriTrace.Domain.Interfaces;
using MediatR;

namespace AgriTrace.Application.Features.Batches;

public record BatchLineageNode(int BatchId, string BatchCode, decimal Quantity, bool IsRecalled = false, string? RecallStatus = null);
public record BatchLineageEdge(int SourceBatchId, int TargetBatchId, string RelationType);
public record BatchLineageDto(IReadOnlyList<BatchLineageNode> Nodes, IReadOnlyList<BatchLineageEdge> Edges);
public record GetBatchLineageQuery(int BatchId) : IRequest<BatchLineageDto>;

public class GetBatchLineageHandler(IBatchRepository batches) : IRequestHandler<GetBatchLineageQuery, BatchLineageDto>
{
    public async Task<BatchLineageDto> Handle(GetBatchLineageQuery r, CancellationToken ct)
    {
        var requested = await batches.GetByIdAsync(r.BatchId, ct)
            ?? throw new NotFoundException($"Lô hàng '{r.BatchId}' không tồn tại.");
        var page = await batches.ListAsync(null, null, null, null, null, 1, int.MaxValue, false, ct);
        var all = page.Items.ToDictionary(b => b.Id);
        var relations = await batches.GetRelationsAsync(all.Keys, ct);
        var included = new HashSet<int> { requested.Id };
        var queue = new Queue<int>();
        queue.Enqueue(requested.Id);

        while (queue.TryDequeue(out var id))
        {
            var batch = all[id];
            var related = relations.Where(x => x.SourceBatchId == id || x.TargetBatchId == id);
            foreach (var relation in related)
            {
                var adjacentId = relation.SourceBatchId == id ? relation.TargetBatchId : relation.SourceBatchId;
                if (all.ContainsKey(adjacentId) && included.Add(adjacentId)) queue.Enqueue(adjacentId);
            }
            if (batch.ParentBatchId is int parentId && all.ContainsKey(parentId) && included.Add(parentId)) queue.Enqueue(parentId);
        }

        var infoMap = await batches.GetListInfoAsync(included, ct);
        var nodes = all.Values.Where(b => included.Contains(b.Id))
            .Select(b =>
            {
                infoMap.TryGetValue(b.Id, out var info);
                return new BatchLineageNode(b.Id, b.BatchCode, b.Quantity, info?.IsRecalled == true, info?.RecallStatus);
            }).ToList();
        var edges = relations.Where(r => included.Contains(r.SourceBatchId) && included.Contains(r.TargetBatchId))
            .Select(r => new BatchLineageEdge(r.SourceBatchId, r.TargetBatchId, r.RelationType)).ToList();
        return new BatchLineageDto(nodes, edges);
    }
}
