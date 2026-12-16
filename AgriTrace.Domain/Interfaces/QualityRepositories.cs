using AgriTrace.Domain.Entities;

namespace AgriTrace.Domain.Interfaces;

public interface IInspectionRepository
{
    Task<IReadOnlyList<Inspection>> GetByBatchAsync(int batchId, CancellationToken ct = default);
    Task<Inspection?> GetByIdAsync(int id, CancellationToken ct = default);
    Task<Inspection> AddAsync(Inspection inspection, CancellationToken ct = default);
    Task<Inspection> AddWithEventAsync(Inspection inspection, Func<int, SupplyChainEvent> buildEvent, CancellationToken ct = default);
    Task<AgriTrace.Domain.Common.PagedResult<Inspection>> ListAsync(int? organizationId, int? batchId, string? result,
        DateTime? from, DateTime? to, int page, int pageSize, CancellationToken ct = default);
}

public interface ICertificateRepository
{
    Task<IReadOnlyList<Certificate>> GetByBatchAsync(int batchId, CancellationToken ct = default);
    Task<Certificate?> GetByIdAsync(int id, CancellationToken ct = default);
    Task<bool> CertificateNumberExistsAsync(string number, CancellationToken ct = default);
    Task<Certificate> AddAsync(Certificate certificate, CancellationToken ct = default);
    Task UpdateAsync(Certificate certificate, CancellationToken ct = default);
    Task<AgriTrace.Domain.Common.PagedResult<Certificate>> ListAsync(int? organizationId, int? batchId, string? status,
        DateTime now, int page, int pageSize, CancellationToken ct = default);
}
