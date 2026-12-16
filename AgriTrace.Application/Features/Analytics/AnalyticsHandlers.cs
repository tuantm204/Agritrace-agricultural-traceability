using AgriTrace.Application.Abstractions;
using AgriTrace.Application.Common.Exceptions;
using AgriTrace.Domain.Common;
using AgriTrace.Domain.Interfaces;
using MediatR;

namespace AgriTrace.Application.Features.Analytics;

public sealed record AnalyticsOverviewDto(int TotalBatches, int RecalledBatches, int TotalOrganizations,
    int TotalInspections, int FailedInspections, int ActiveCertificates);
public sealed record BatchDistributionItemDto(string? ProductName, string? ProductCategory, string? OrganizationName,
    int BatchCount, decimal TotalQuantity, int RecalledCount);
public sealed record BatchDistributionDto(IReadOnlyList<BatchDistributionItemDto> Items);
public sealed record ProcessingTimeItemDto(string FromEventType, string ToEventType, int SampleCount, double AverageHours);
public sealed record ProcessingTimeDto(IReadOnlyList<ProcessingTimeItemDto> Items);
public sealed record TracebackBatchDto(int BatchId, string BatchCode, decimal Quantity, int? ParentBatchId,
    int? RootBatchId, string? ProductName, string? OrganizationName, string? RecallStatus);
public sealed record TracebackDto(int BatchId, IReadOnlyList<TracebackBatchDto> Batches);

public sealed record GetAnalyticsOverviewQuery : IRequest<AnalyticsOverviewDto>;
public sealed record GetBatchDistributionQuery : IRequest<BatchDistributionDto>;
public sealed record GetProcessingTimeQuery : IRequest<ProcessingTimeDto>;
public sealed record GetTracebackQuery(int BatchId) : IRequest<TracebackDto>;

public sealed class AnalyticsHandlers(IAnalyticsRepository repository, ICurrentUser current) :
    IRequestHandler<GetAnalyticsOverviewQuery, AnalyticsOverviewDto>,
    IRequestHandler<GetBatchDistributionQuery, BatchDistributionDto>,
    IRequestHandler<GetProcessingTimeQuery, ProcessingTimeDto>,
    IRequestHandler<GetTracebackQuery, TracebackDto>
{
    public async Task<AnalyticsOverviewDto> Handle(GetAnalyticsOverviewQuery query, CancellationToken ct)
    {
        if (current.Role != Roles.Admin) throw AppException.Forbidden();
        var data = await repository.GetOverviewAsync(ct);
        return new(data.TotalBatches, data.RecalledBatches, data.TotalOrganizations, data.TotalInspections, data.FailedInspections, data.ActiveCertificates);
    }

    public async Task<BatchDistributionDto> Handle(GetBatchDistributionQuery query, CancellationToken ct)
    {
        EnsureAdminOrOrgAdmin();
        var data = await repository.GetBatchDistributionAsync(ScopedOrganizationId(), ct);
        return new(data.Select(x => new BatchDistributionItemDto(x.ProductName, x.ProductCategory, x.OrganizationName, x.BatchCount, x.TotalQuantity, x.RecalledCount)).ToList());
    }

    public async Task<ProcessingTimeDto> Handle(GetProcessingTimeQuery query, CancellationToken ct)
    {
        EnsureAdminOrOrgAdmin();
        var data = await repository.GetProcessingTimeAsync(ScopedOrganizationId(), ct);
        return new(data.Select(x => new ProcessingTimeItemDto(x.FromEventType, x.ToEventType, x.SampleCount, x.AverageHours)).ToList());
    }

    public async Task<TracebackDto> Handle(GetTracebackQuery query, CancellationToken ct)
    {
        if (current.Role is not (Roles.Admin or Roles.Inspector)) throw AppException.Forbidden();
        var data = await repository.GetTracebackAsync(query.BatchId, ct);
        if (data.Count == 0) throw new NotFoundException($"Lô hàng '{query.BatchId}' không tồn tại.");
        return new(query.BatchId, data.Select(x => new TracebackBatchDto(x.BatchId, x.BatchCode, x.Quantity, x.ParentBatchId,
            x.RootBatchId, x.ProductName, x.OrganizationName, x.RecallStatus)).ToList());
    }

    private void EnsureAdminOrOrgAdmin()
    {
        if (current.Role is not (Roles.Admin or Roles.OrgAdmin)) throw AppException.Forbidden();
        if (current.Role == Roles.OrgAdmin && current.OrganizationId is null) throw AppException.Forbidden();
    }

    private int? ScopedOrganizationId() => current.Role == Roles.Admin ? null : current.OrganizationId;
}
