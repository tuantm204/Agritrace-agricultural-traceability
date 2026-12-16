using AgriTrace.Domain.Common;
using AgriTrace.Domain.Entities;
using AgriTrace.Domain.Interfaces;
using AgriTrace.Infrastructure.Sqlserver.Models;
using AgriTrace.Infrastructure.Sqlserver.Persistence;
using Microsoft.EntityFrameworkCore;

namespace AgriTrace.Infrastructure.Sqlserver.Repositories;

public sealed class InspectionRepository(ApplicationDbContext db) : IInspectionRepository
{
    public async Task<IReadOnlyList<Inspection>> GetByBatchAsync(int batchId, CancellationToken ct = default)
    {
        var rows = await db.Inspections.AsNoTracking().Where(x => x.BatchId == batchId).OrderByDescending(x => x.CreatedAt).ToListAsync(ct);
        return rows.Select(ToDomain).ToList();
    }

    public async Task<Inspection?> GetByIdAsync(int id, CancellationToken ct = default)
    {
        var row = await db.Inspections.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id, ct);
        return row is null ? null : ToDomain(row);
    }

    public async Task<Inspection> AddWithEventAsync(Inspection inspection, Func<int, SupplyChainEvent> buildEvent, CancellationToken ct = default)
    {
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        var row = new InspectionDataModel { BatchId = inspection.BatchId, InspectorId = inspection.InspectorId,
            Result = inspection.Result, Notes = inspection.Notes, CreatedAt = inspection.CreatedAt };
        db.Inspections.Add(row);
        await db.SaveChangesAsync(ct);
        var inspectionEvent = buildEvent(row.Id);
        var latestHash = await db.SupplyChainEvents.Where(e => e.BatchId == inspection.BatchId).OrderByDescending(e => e.Id)
            .Select(e => e.CurrentHash).FirstOrDefaultAsync(ct);
        if (latestHash != inspectionEvent.PreviousHash) throw new InvalidOperationException("Hash chain changed while recording the inspection.");
        var eventRow = new SupplyChainEventDataModel { BatchId = inspectionEvent.BatchId, EventType = inspectionEvent.EventType,
            OrganizationId = inspectionEvent.OrganizationId, UserId = inspectionEvent.UserId, EventData = inspectionEvent.EventData,
            Location = inspectionEvent.Location, PreviousHash = inspectionEvent.PreviousHash, CurrentHash = inspectionEvent.CurrentHash,
            CreatedAt = inspectionEvent.CreatedAt };
        db.SupplyChainEvents.Add(eventRow);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return ToDomain(row);
    }

    public async Task<Inspection> AddAsync(Inspection inspection, CancellationToken ct = default)
    {
        var row = new InspectionDataModel { BatchId = inspection.BatchId, InspectorId = inspection.InspectorId,
            Result = inspection.Result, Notes = inspection.Notes, CreatedAt = inspection.CreatedAt };
        db.Inspections.Add(row);
        await db.SaveChangesAsync(ct);
        return ToDomain(row);
    }

    public async Task<PagedResult<Inspection>> ListAsync(int? organizationId, int? batchId, string? result,
        DateTime? from, DateTime? to, int page, int pageSize, CancellationToken ct = default)
    {
        var q = db.Inspections.AsNoTracking().AsQueryable();
        if (organizationId is int orgId)
            q = q.Where(x => db.Batches.Any(b => b.Id == x.BatchId && b.CurrentOrganizationId == orgId));
        if (batchId is int bId) q = q.Where(x => x.BatchId == bId);
        if (!string.IsNullOrEmpty(result))
            q = result == "PENDING" ? q.Where(x => x.Result == null || x.Result == "PENDING") : q.Where(x => x.Result == result);
        if (from is DateTime f) q = q.Where(x => x.CreatedAt >= f);
        if (to is DateTime t) q = q.Where(x => x.CreatedAt <= t);
        var total = await q.CountAsync(ct);
        var rows = await q.OrderByDescending(x => x.CreatedAt).ThenByDescending(x => x.Id)
            .Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return new PagedResult<Inspection>(rows.Select(ToDomain).ToList(), total);
    }

    private static Inspection ToDomain(InspectionDataModel x) =>
        new(x.Id, x.BatchId, x.InspectorId, x.Result, x.Notes, x.CreatedAt ?? DateTime.UtcNow);
}

public sealed class CertificateRepository(ApplicationDbContext db) : ICertificateRepository
{
    public async Task<IReadOnlyList<Certificate>> GetByBatchAsync(int batchId, CancellationToken ct = default)
    {
        var rows = await db.Certificates.AsNoTracking().Where(x => x.BatchId == batchId).OrderByDescending(x => x.IssuedAt).ToListAsync(ct);
        return rows.Select(ToDomain).ToList();
    }

    public async Task<Certificate?> GetByIdAsync(int id, CancellationToken ct = default)
    {
        var row = await db.Certificates.AsNoTracking().FirstOrDefaultAsync(x => x.Id == id, ct);
        return row is null ? null : ToDomain(row);
    }

    public Task<bool> CertificateNumberExistsAsync(string number, CancellationToken ct = default) =>
        db.Certificates.AnyAsync(x => x.CertificateNumber == number, ct);

    public async Task<Certificate> AddAsync(Certificate certificate, CancellationToken ct = default)
    {
        var row = ToModel(certificate);
        db.Certificates.Add(row);
        await db.SaveChangesAsync(ct);
        return ToDomain(row);
    }

    public async Task UpdateAsync(Certificate certificate, CancellationToken ct = default)
    {
        var row = await db.Certificates.FirstOrDefaultAsync(x => x.Id == certificate.Id, ct)
            ?? throw new InvalidOperationException($"Certificate {certificate.Id} not found.");
        row.Status = certificate.Status;
        row.RevokedAt = certificate.RevokedAt;
        row.EffectiveFrom = certificate.EffectiveFrom;
        row.ExpiresAt = certificate.ExpiresAt;
        await db.SaveChangesAsync(ct);
    }

    public async Task<PagedResult<Certificate>> ListAsync(int? organizationId, int? batchId, string? status,
        DateTime now, int page, int pageSize, CancellationToken ct = default)
    {
        var q = db.Certificates.AsNoTracking().AsQueryable();
        if (organizationId is int orgId)
            q = q.Where(x => db.Batches.Any(b => b.Id == x.BatchId && b.CurrentOrganizationId == orgId));
        if (batchId is int bId) q = q.Where(x => x.BatchId == bId);
        q = status switch
        {
            "REVOKED" => q.Where(x => x.Status == "REVOKED"),
            "EXPIRED" => q.Where(x => x.Status != "REVOKED" && x.ExpiresAt < now),
            "PENDING" => q.Where(x => x.Status != "REVOKED" && x.ExpiresAt >= now && x.EffectiveFrom > now),
            "ACTIVE" => q.Where(x => x.Status != "REVOKED" && x.EffectiveFrom <= now && x.ExpiresAt >= now),
            _ => q,
        };
        var total = await q.CountAsync(ct);
        var rows = await q.OrderByDescending(x => x.IssuedAt).ThenByDescending(x => x.Id)
            .Skip((page - 1) * pageSize).Take(pageSize).ToListAsync(ct);
        return new PagedResult<Certificate>(rows.Select(ToDomain).ToList(), total);
    }

    private static CertificateDataModel ToModel(Certificate x) => new()
    {
        BatchId = x.BatchId, InspectionId = x.InspectionId, CertificateType = x.CertificateType, FileUrl = x.FileUrl,
        CertificateNumber = x.CertificateNumber, IssuedAt = x.IssuedAt, EffectiveFrom = x.EffectiveFrom,
        ExpiresAt = x.ExpiresAt, Status = x.Status, RevokedAt = x.RevokedAt,
    };

    private static Certificate ToDomain(CertificateDataModel x) => new(x.Id, x.BatchId, x.InspectionId,
        x.CertificateType, x.FileUrl, x.CertificateNumber, x.IssuedAt, x.EffectiveFrom, x.ExpiresAt, x.Status, x.RevokedAt);
}
