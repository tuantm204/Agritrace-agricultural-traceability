using AgriTrace.Application.Abstractions;
using AgriTrace.Application.Common.Exceptions;
using AgriTrace.Domain.Common;
using AgriTrace.Domain.Entities;
using AgriTrace.Domain.Interfaces;
using MediatR;

namespace AgriTrace.Application.Features.Quality;

public sealed record InspectionDto(int InspectionId, int BatchId, int InspectorId, string? InspectorName,
    string Result, string? Notes, DateTime CreatedAt, string? BatchCode = null, string? ProductName = null, string? OrganizationName = null);
public sealed record CertificateDto(int CertificateId, int BatchId, int? InspectionId, string CertificateType,
    string FileUrl, string CertificateNumber, DateTime IssuedAt, DateTime EffectiveFrom, DateTime ExpiresAt, string Status, DateTime? RevokedAt,
    string? BatchCode = null, string? ProductName = null, string? OrganizationName = null);
public sealed record InspectionListDto(IReadOnlyList<InspectionDto> Items);
public sealed record CertificateListDto(IReadOnlyList<CertificateDto> Items);

public sealed record ListInspectionsQuery(int BatchId) : IRequest<InspectionListDto>;
public sealed record GetInspectionQuery(int InspectionId) : IRequest<InspectionDto>;
public sealed record CreateInspectionCommand(int BatchId, string Result, string? Notes) : IRequest<InspectionDto>;
public sealed record ListCertificatesQuery(int BatchId) : IRequest<CertificateListDto>;
public sealed record CreateCertificateCommand(int BatchId, int? InspectionId, string CertificateType, string FileUrl,
    string CertificateNumber, DateTime EffectiveFrom, DateTime ExpiresAt) : IRequest<CertificateDto>;
public sealed record RevokeCertificateCommand(int CertificateId) : IRequest<CertificateDto>;
public sealed record UpdateCertificateCommand(int CertificateId, DateTime EffectiveFrom, DateTime ExpiresAt) : IRequest<CertificateDto>;
public sealed record InspectionPageDto(IReadOnlyList<InspectionDto> Items, int TotalCount, int Page, int PageSize);
public sealed record CertificatePageDto(IReadOnlyList<CertificateDto> Items, int TotalCount, int Page, int PageSize);
public sealed record SearchInspectionsQuery(int? BatchId, string? Result, DateTime? From, DateTime? To, int Page = 1, int PageSize = 20)
    : IRequest<InspectionPageDto>;
public sealed record SearchCertificatesQuery(int? BatchId, string? Status, int Page = 1, int PageSize = 20) : IRequest<CertificatePageDto>;

public sealed class QualityHandlers(IInspectionRepository inspections, ICertificateRepository certificates,
    IBatchRepository batches, IUserRepository users, ISupplyChainEventRepository events, ICurrentUser current,
    INotificationRepository? notifications = null)
    : IRequestHandler<ListInspectionsQuery, InspectionListDto>, IRequestHandler<GetInspectionQuery, InspectionDto>,
      IRequestHandler<CreateInspectionCommand, InspectionDto>, IRequestHandler<ListCertificatesQuery, CertificateListDto>,
      IRequestHandler<CreateCertificateCommand, CertificateDto>, IRequestHandler<RevokeCertificateCommand, CertificateDto>,
      IRequestHandler<UpdateCertificateCommand, CertificateDto>, IRequestHandler<SearchInspectionsQuery, InspectionPageDto>,
      IRequestHandler<SearchCertificatesQuery, CertificatePageDto>
{
    private static readonly string[] InspectionResults = ["PASS", "FAIL", "PENDING"];
    private static readonly string[] CertificateStatuses = ["ACTIVE", "PENDING", "EXPIRED", "REVOKED"];
    private const int MaxPageSize = 100;

    public async Task<InspectionPageDto> Handle(SearchInspectionsQuery r, CancellationToken ct)
    {
        var orgId = ResolveScope();
        var result = Normalize(r.Result);
        if (result is not null && !InspectionResults.Contains(result)) throw new ArgumentException("Kết quả kiểm định không hợp lệ.");
        if (r.From is DateTime from && r.To is DateTime to && from > to) throw new ArgumentException("Ngày bắt đầu không được sau ngày kết thúc.");
        var (page, size) = Paging(r.Page, r.PageSize);
        var paged = await inspections.ListAsync(orgId, r.BatchId, result, r.From, r.To, page, size, ct);
        var names = await users.GetByIdsAsync(paged.Items.Select(x => x.InspectorId).Distinct(), ct);
        var info = await batches.GetSummariesAsync(paged.Items.Select(x => x.BatchId), ct);
        var items = paged.Items.Select(x =>
        {
            var s = info.GetValueOrDefault(x.BatchId);
            return ToDto(x, names.TryGetValue(x.InspectorId, out var u) ? u.FullName : null)
                with { BatchCode = s?.BatchCode, ProductName = s?.ProductName, OrganizationName = s?.OrganizationName };
        }).ToList();
        return new InspectionPageDto(items, paged.TotalCount, page, size);
    }

    public async Task<CertificatePageDto> Handle(SearchCertificatesQuery r, CancellationToken ct)
    {
        var orgId = ResolveScope();
        var status = Normalize(r.Status);
        if (status is not null && !CertificateStatuses.Contains(status)) throw new ArgumentException("Trạng thái chứng nhận không hợp lệ.");
        var (page, size) = Paging(r.Page, r.PageSize);
        var paged = await certificates.ListAsync(orgId, r.BatchId, status, DateTime.UtcNow, page, size, ct);
        var info = await batches.GetSummariesAsync(paged.Items.Select(x => x.BatchId), ct);
        var items = paged.Items.Select(x =>
        {
            var s = info.GetValueOrDefault(x.BatchId);
            return ToDto(x) with { BatchCode = s?.BatchCode, ProductName = s?.ProductName, OrganizationName = s?.OrganizationName };
        }).ToList();
        return new CertificatePageDto(items, paged.TotalCount, page, size);
    }

    private int? ResolveScope() => current.Role switch
    {
        Roles.Admin or Roles.Inspector => null,
        Roles.OrgAdmin => current.OrganizationId ?? throw AppException.Forbidden(),
        _ => throw AppException.Forbidden(),
    };

    private static string? Normalize(string? v) => string.IsNullOrWhiteSpace(v) ? null : v.Trim().ToUpperInvariant();

    private static (int Page, int Size) Paging(int page, int size) => (Math.Max(page, 1), Math.Clamp(size, 1, MaxPageSize));

    public async Task<InspectionListDto> Handle(ListInspectionsQuery r, CancellationToken ct)
    {
        var batch = await batches.GetByIdAsync(r.BatchId, ct) ?? throw new NotFoundException($"Lô hàng '{r.BatchId}' không tồn tại.");
        if (current.Role == Roles.OrgAdmin && batch.CurrentOrganizationId != current.OrganizationId) throw AppException.Forbidden();
        var rows = await inspections.GetByBatchAsync(r.BatchId, ct);
        var names = await users.GetByIdsAsync(rows.Select(x => x.InspectorId), ct);
        return new InspectionListDto(rows.Select(x => ToDto(x, names.TryGetValue(x.InspectorId, out var u) ? u.FullName : null)).ToList());
    }

    public async Task<InspectionDto> Handle(GetInspectionQuery r, CancellationToken ct)
    {
        var inspection = await inspections.GetByIdAsync(r.InspectionId, ct) ?? throw new NotFoundException($"Kiểm định '{r.InspectionId}' không tồn tại.");
        var batch = await batches.GetByIdAsync(inspection.BatchId, ct) ?? throw new NotFoundException($"Lô hàng '{inspection.BatchId}' không tồn tại.");
        if (current.Role == Roles.OrgAdmin && batch.CurrentOrganizationId != current.OrganizationId) throw AppException.Forbidden();
        var user = await users.GetByIdAsync(inspection.InspectorId, ct);
        return ToDto(inspection, user?.FullName);
    }

    public async Task<InspectionDto> Handle(CreateInspectionCommand r, CancellationToken ct)
    {
        if (current.Role != Roles.Inspector) throw AppException.Forbidden();
        var batch = await batches.GetByIdAsync(r.BatchId, ct) ?? throw new NotFoundException($"Lô hàng '{r.BatchId}' không tồn tại.");
        var user = await users.GetByIdAsync(current.UserId, ct) ?? throw new NotFoundException("Người kiểm định không tồn tại.");
        var inspection = new Inspection(batch.Id, user.Id, r.Result, r.Notes);
        var orgId = user.OrganizationId ?? batch.CurrentOrganizationId
            ?? throw new ArgumentException("Không xác định được tổ chức ghi sự kiện kiểm định.");
        var previousHash = await events.GetLatestHashAsync(batch.Id, ct);
        var result = inspection.Result;
        var createdAt = inspection.CreatedAt;
        var notes = inspection.Notes;
        inspection = await inspections.AddWithEventAsync(inspection, id => new SupplyChainEvent(batch.Id, "INSPECT", orgId, user.Id,
            System.Text.Json.JsonSerializer.Serialize(new { inspectionId = id, result, notes }), null, previousHash, createdAt), ct);

        if (notifications is not null && result == "FAIL" && batch.CurrentOrganizationId is int batchOrgId)
        {
            var orgUsers = await users.ListAsync(batchOrgId, null, true, null, 1, 200, ct);
            var recipientIds = orgUsers.Items
                .Where(u => u.Role is Roles.OrgAdmin or Roles.Farmer or Roles.Operator)
                .Select(u => u.Id)
                .ToArray();
            var reasonText = string.IsNullOrWhiteSpace(notes) ? "" : $" Lý do: {notes}.";
            await notifications.AddForUsersAsync(
                recipientIds,
                $"Lô hàng {batch.BatchCode} kiểm định không đạt",
                $"Kiểm định viên {user.FullName} đánh giá lô {batch.BatchCode} không đạt.{reasonText} Vui lòng xử lý lại và gửi yêu cầu kiểm định lại.",
                ct);
        }

        return ToDto(inspection, user.FullName);
    }

    public async Task<CertificateListDto> Handle(ListCertificatesQuery r, CancellationToken ct)
    {
        var batch = await batches.GetByIdAsync(r.BatchId, ct) ?? throw new NotFoundException($"Lô hàng '{r.BatchId}' không tồn tại.");
        if (current.Role == Roles.OrgAdmin && batch.CurrentOrganizationId != current.OrganizationId) throw AppException.Forbidden();
        var rows = await certificates.GetByBatchAsync(r.BatchId, ct);
        return new CertificateListDto(rows.Select(ToDto).ToList());
    }

    public async Task<CertificateDto> Handle(CreateCertificateCommand r, CancellationToken ct)
    {
        if (current.Role != Roles.Inspector) throw AppException.Forbidden();
        if (await batches.GetByIdAsync(r.BatchId, ct) is null) throw new NotFoundException($"Lô hàng '{r.BatchId}' không tồn tại.");
        if (r.InspectionId is int inspectionId)
        {
            var inspection = await inspections.GetByIdAsync(inspectionId, ct) ?? throw new NotFoundException($"Kiểm định '{inspectionId}' không tồn tại.");
            if (inspection.BatchId != r.BatchId) throw new ArgumentException("Kiểm định không thuộc lô hàng đã chọn.");
        }
        if (await certificates.CertificateNumberExistsAsync(r.CertificateNumber.Trim(), ct))
            throw AppException.Conflict("CERTIFICATE_NUMBER_EXISTS", "Số chứng nhận đã tồn tại.");
        var certificate = new Certificate(r.BatchId, r.InspectionId, r.CertificateType, r.FileUrl, r.CertificateNumber,
            r.EffectiveFrom, r.ExpiresAt);
        return ToDto(await certificates.AddAsync(certificate, ct));
    }

    public async Task<CertificateDto> Handle(RevokeCertificateCommand r, CancellationToken ct)
    {
        if (current.Role is not (Roles.Inspector or Roles.OrgAdmin or Roles.Admin)) throw AppException.Forbidden();
        var certificate = await certificates.GetByIdAsync(r.CertificateId, ct) ?? throw new NotFoundException($"Chứng nhận '{r.CertificateId}' không tồn tại.");
        var batch = await batches.GetByIdAsync(certificate.BatchId, ct) ?? throw new NotFoundException($"Lô hàng '{certificate.BatchId}' không tồn tại.");
        if (current.Role == Roles.OrgAdmin && batch.CurrentOrganizationId != current.OrganizationId) throw AppException.Forbidden();
        EnsureNotRevoked(certificate);
        certificate.Revoke(DateTime.UtcNow);
        await certificates.UpdateAsync(certificate, ct);
        return ToDto(certificate);
    }

    public async Task<CertificateDto> Handle(UpdateCertificateCommand r, CancellationToken ct)
    {
        if (current.Role is not (Roles.Inspector or Roles.OrgAdmin or Roles.Admin)) throw AppException.Forbidden();
        var certificate = await certificates.GetByIdAsync(r.CertificateId, ct) ?? throw new NotFoundException($"Chứng nhận '{r.CertificateId}' không tồn tại.");
        var batch = await batches.GetByIdAsync(certificate.BatchId, ct) ?? throw new NotFoundException($"Lô hàng '{certificate.BatchId}' không tồn tại.");
        if (current.Role == Roles.OrgAdmin && batch.CurrentOrganizationId != current.OrganizationId) throw AppException.Forbidden();
        EnsureNotRevoked(certificate);
        certificate.UpdateValidity(r.EffectiveFrom, r.ExpiresAt);
        await certificates.UpdateAsync(certificate, ct);
        return ToDto(certificate);
    }

    private static void EnsureNotRevoked(Certificate c)
    {
        if (c.Status == "REVOKED") throw AppException.Conflict("CERTIFICATE_REVOKED", "Chứng nhận đã bị thu hồi.");
    }

    private static InspectionDto ToDto(Inspection x, string? name) =>
        new(x.Id, x.BatchId, x.InspectorId, name, x.Result, x.Notes, x.CreatedAt);

    private static CertificateDto ToDto(Certificate x) =>
        new(x.Id, x.BatchId, x.InspectionId, x.CertificateType, x.FileUrl, x.CertificateNumber, x.IssuedAt,
            x.EffectiveFrom, x.ExpiresAt, x.GetEffectiveStatus(DateTime.UtcNow), x.RevokedAt);
}
