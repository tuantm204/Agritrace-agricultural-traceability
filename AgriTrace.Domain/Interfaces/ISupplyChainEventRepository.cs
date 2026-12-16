using AgriTrace.Domain.Entities;

namespace AgriTrace.Domain.Interfaces;

public interface ISupplyChainEventRepository
{
    Task<IReadOnlyList<SupplyChainEvent>> GetByBatchAsync(int batchId, int skip, int take, CancellationToken ct = default);
    Task<IReadOnlyList<SupplyChainEvent>> GetByBatchIdsAsync(IEnumerable<int> batchIds, CancellationToken ct = default);
    Task<int> CountByBatchAsync(int batchId, CancellationToken ct = default);
    Task<string?> GetLatestHashAsync(int batchId, CancellationToken ct = default);
    Task<SupplyChainEvent> AddAsync(SupplyChainEvent supplyChainEvent, CancellationToken ct = default);
    Task<SupplyChainEvent> AddForBatchOperationAsync(SupplyChainEvent supplyChainEvent, CancellationToken ct = default);
}
