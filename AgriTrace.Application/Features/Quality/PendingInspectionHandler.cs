using AgriTrace.Application.Abstractions;
using AgriTrace.Application.Common.Exceptions;
using AgriTrace.Domain.Common;
using AgriTrace.Domain.Interfaces;
using MediatR;

namespace AgriTrace.Application.Features.Quality;

public sealed record PendingInspectionBatchDto(int BatchId, string BatchCode, int ProductId, string? ProductName,
    int? OrganizationId, string? OrganizationName, decimal Quantity, int? SeasonId, string? SeasonCode, DateTime CreatedAt, string Status);
public sealed record PendingInspectionPageDto(IReadOnlyList<PendingInspectionBatchDto> Items, int TotalCount, int Page, int PageSize);
public sealed record ListPendingInspectionBatchesQuery(string? BatchCode, int Page = 1, int PageSize = 20) : IRequest<PendingInspectionPageDto>;

public sealed class PendingInspectionHandler(IBatchRepository batches, ICurrentUser current)
    : IRequestHandler<ListPendingInspectionBatchesQuery, PendingInspectionPageDto>
{
    public const string NotInspected = "NOT_INSPECTED";
    public const string AwaitingResult = "AWAITING_RESULT";

    public async Task<PendingInspectionPageDto> Handle(ListPendingInspectionBatchesQuery r, CancellationToken ct)
    {
        int? orgId = current.Role switch
        {
            Roles.Admin or Roles.Inspector => null,
            Roles.OrgAdmin => current.OrganizationId ?? throw AppException.Forbidden(),
            _ => throw AppException.Forbidden(),
        };
        var page = Math.Max(1, r.Page);
        var size = Math.Clamp(r.PageSize, 1, 100);
        var code = string.IsNullOrWhiteSpace(r.BatchCode) ? null : r.BatchCode.Trim();
        var paged = await batches.ListPendingInspectionAsync(orgId, code, page, size, ct);
        var ids = paged.Items.Select(b => b.Id).ToList();
        var summaries = await batches.GetSummariesAsync(ids, ct);
        var info = await batches.GetListInfoAsync(ids, ct);
        var items = paged.Items.Select(b =>
        {
            var s = summaries.GetValueOrDefault(b.Id);
            var i = info.GetValueOrDefault(b.Id);
            return new PendingInspectionBatchDto(b.Id, b.BatchCode, b.ProductId, s?.ProductName, b.CurrentOrganizationId,
                s?.OrganizationName, b.Quantity, b.SeasonId, i?.SeasonCode, b.CreatedAt,
                i?.LatestInspectionResult is null ? NotInspected : AwaitingResult);
        }).ToList();
        return new PendingInspectionPageDto(items, paged.TotalCount, page, size);
    }
}
