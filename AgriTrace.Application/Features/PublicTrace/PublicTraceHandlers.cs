using AgriTrace.Application.Abstractions;
using AgriTrace.Application.Common.Exceptions;
using AgriTrace.Domain.Interfaces;
using MediatR;

namespace AgriTrace.Application.Features.PublicTrace;

public sealed record PublicTraceBatchDto(int BatchId, string BatchCode, string? ProductName, string? ProductCategory,
    decimal Quantity, string? CurrentOrganizationName, string? QrCode, DateTime CreatedAt,
    string? QualityGrade = null, DateTime? ExpiryDate = null);
public sealed record PublicTraceEventDto(string EventType, string? OrganizationName, string? Location, DateTime? CreatedAt,
    int? EventId = null, string? EventData = null, int? SourceBatchId = null, string? SourceBatchCode = null, bool IsInherited = false);
public sealed record PublicTraceInspectionDto(string Result, DateTime? CreatedAt);
public sealed record PublicTraceCertificateDto(string CertificateType, DateTime EffectiveFrom, DateTime ExpiresAt, string Status);
public sealed record PublicTraceRecallDto(string Reason, string Severity, string Status, DateTime? CreatedAt);
public sealed record PublicTraceSeasonLogDto(string ActivityType, DateTime ActivityDate, string Description, string? MaterialName,
    decimal? MaterialQuantity, string? MaterialUnit, int? PreHarvestIntervalDays, string? ImageUrl);
public sealed record PublicTraceSeasonDto(string SeasonCode, string Name, string? FarmName, string PlotName, string? PlotLocation,
    decimal AreaHectares, string? SeedSource, DateTime StartDate, DateTime? ActualHarvestDate, string Status,
    IReadOnlyList<PublicTraceSeasonLogDto> Logs);
public sealed record PublicTraceDto(PublicTraceBatchDto Batch, IReadOnlyList<PublicTraceEventDto> Events,
    IReadOnlyList<PublicTraceInspectionDto> Inspections, IReadOnlyList<PublicTraceCertificateDto> Certificates,
    IReadOnlyList<PublicTraceRecallDto> Recalls, PublicTraceSeasonDto? Season = null);
public sealed record GetPublicTraceQuery(int BatchId) : IRequest<PublicTraceDto>;

public sealed class GetPublicTraceHandler(IPublicTraceRepository repository, ICacheService cache) : IRequestHandler<GetPublicTraceQuery, PublicTraceDto>
{
    public static readonly TimeSpan CacheTtl = TimeSpan.FromMinutes(10);

    public async Task<PublicTraceDto> Handle(GetPublicTraceQuery query, CancellationToken ct)
    {
        var key = CacheKeys.PublicTrace(query.BatchId);
        if (await cache.GetAsync<PublicTraceDto>(key, ct) is { } cached) return cached;

        var now = DateTime.UtcNow;
        var dto = await LoadAsync(query.BatchId, now, ct);
        var ttl = CacheTtl;
        foreach (var c in dto.Certificates)
            if (c.ExpiresAt - now < ttl) ttl = c.ExpiresAt - now;
        if (ttl > TimeSpan.Zero) await cache.SetAsync(key, dto, ttl, ct);
        return dto;
    }

    private async Task<PublicTraceDto> LoadAsync(int batchId, DateTime now, CancellationToken ct)
    {
        var batch = await repository.GetBatchAsync(batchId, ct)
            ?? throw new NotFoundException($"Lô hàng '{batchId}' không tồn tại.");
        var events = await repository.GetEventsAsync(batchId, ct);
        var inspections = await repository.GetInspectionsAsync(batchId, ct);
        var certificates = await repository.GetCertificatesAsync(batchId, now, ct);
        var recalls = await repository.GetRecallsAsync(batchId, ct);
        var season = await repository.GetSeasonAsync(batchId, ct);
        return new(
            new(batch.BatchId, batch.BatchCode, batch.ProductName, batch.ProductCategory, batch.Quantity,
                batch.CurrentOrganizationName, batch.QrCode, batch.CreatedAt, batch.QualityGrade, batch.ExpiryDate),
            events.Select(x => new PublicTraceEventDto(x.EventType, x.OrganizationName, x.Location, x.CreatedAt,
                x.EventId, x.EventData, x.SourceBatchId, x.SourceBatchCode, x.IsInherited)).ToList(),
            inspections.Select(x => new PublicTraceInspectionDto(x.Result, x.CreatedAt)).ToList(),
            certificates.Select(x => new PublicTraceCertificateDto(x.CertificateType, x.EffectiveFrom, x.ExpiresAt, x.Status)).ToList(),
            recalls.Select(x => new PublicTraceRecallDto(x.Reason, x.Severity, x.Status, x.CreatedAt)).ToList(),
            season is null ? null : new PublicTraceSeasonDto(season.SeasonCode, season.Name, season.FarmName, season.PlotName,
                season.PlotLocation, season.AreaHectares, season.SeedSource, season.StartDate, season.ActualHarvestDate, season.Status,
                season.Logs.Select(l => new PublicTraceSeasonLogDto(l.ActivityType, l.ActivityDate, l.Description, l.MaterialName,
                    l.MaterialQuantity, l.MaterialUnit, l.PreHarvestIntervalDays, l.ImageUrl)).ToList()));
    }
}
