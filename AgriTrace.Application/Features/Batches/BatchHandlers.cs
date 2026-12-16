using AgriTrace.Application.Abstractions;
using AgriTrace.Application.Common;
using AgriTrace.Application.Common.Exceptions;
using AgriTrace.Application.Contracts;
using AgriTrace.Application.Features.Seasons;
using AgriTrace.Domain.Common;
using AgriTrace.Domain.Entities;
using AgriTrace.Domain.Interfaces;
using MediatR;

namespace AgriTrace.Application.Features.Batches;

public static class BatchMapper
{
    public static BatchTransferStateDto? ToTransferDto(PendingTransferInfo? t) =>
        t is null ? null : new(t.Status, t.FromOrganizationId, t.FromOrganizationName, t.ToOrganizationId, t.ToOrganizationName, t.Note, t.Location, t.EventTime);

    public static BatchDto ToDto(Batch b, Product? p, Organization? o, BatchListInfo? info = null) =>
        new(b.Id, b.BatchCode, b.ProductId, p?.Name, p?.Category, b.Quantity, b.CurrentOrganizationId, o?.Name,
            b.ParentBatchId, b.RootBatchId, b.QrCode, b.CreatedAt, b.SeasonId, p?.Unit, info?.SeasonCode,
            info?.IsRecalled ?? false, info?.LatestInspectionResult, b.QualityGrade, b.ExpiryDate, ToTransferDto(info?.Transfer),
            info?.FarmerName, info?.FarmerPhone, info?.FailedInspectionCount ?? 0, info?.IsCancelled ?? false);

    public static BatchDetailDto ToDetailDto(Batch b, Product? p, Organization? o) =>
        new(b.Id, b.BatchCode, b.ProductId, p?.Name, p?.Category, b.Quantity, b.CurrentOrganizationId, o?.Name,
            b.ParentBatchId, b.RootBatchId, b.QrCode, b.CreatedAt, Array.Empty<BatchImageDto>(), b.SeasonId,
            b.QualityGrade, b.ExpiryDate);
}

public record ListBatchesQuery(int? ProductId, int? OrganizationId, string? BatchCode, DateTime? FromDate, DateTime? ToDate, int Page, int PageSize, bool ExcludeEmpty = false)
    : IRequest<PaginationResponse<BatchDto>>;

public class ListBatchesHandler(IBatchRepository batches, IProductRepository products, IOrganizationRepository orgs, ICurrentUser current)
    : IRequestHandler<ListBatchesQuery, PaginationResponse<BatchDto>>
{
    public async Task<PaginationResponse<BatchDto>> Handle(ListBatchesQuery r, CancellationToken ct)
    {
        var orgId = r.OrganizationId;
        if (current.Role is not (Roles.Admin or Roles.Inspector))
            orgId = current.OrganizationId ?? throw AppException.Forbidden("Tài khoản chưa thuộc tổ chức nào.");

        var (page, size) = Paging.Normalize(r.Page, r.PageSize);
        var paged = await batches.ListAsync(r.ProductId, orgId, r.BatchCode?.Trim(), r.FromDate, r.ToDate, page, size, r.ExcludeEmpty, ct);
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

public record GetSeasonAllocationQuery(int SeasonId) : IRequest<SeasonAllocationDto>;

public class GetSeasonAllocationHandler(IBatchRepository batches, ICropSeasonRepository seasons, IProductRepository products, ICurrentUser current)
    : IRequestHandler<GetSeasonAllocationQuery, SeasonAllocationDto>
{
    public async Task<SeasonAllocationDto> Handle(GetSeasonAllocationQuery r, CancellationToken ct)
    {
        var season = await SeasonLoader.LoadAsync(seasons, r.SeasonId, ct);
        SeasonAccess.EnsureCanView(current, season);
        var product = await products.GetByIdAsync(season.ProductId, ct);
        var limited = string.Equals(product?.Unit?.Trim(), "kg", StringComparison.OrdinalIgnoreCase);
        var allocated = await batches.GetSeasonAllocatedQuantityAsync(season.Id, ct);
        decimal? remaining = limited && season.ActualYieldKg is decimal yieldKg ? Math.Max(0m, yieldKg - allocated) : null;
        return new SeasonAllocationDto(season.Id, season.ActualYieldKg, allocated, remaining, limited);
    }
}

public record GetBatchQuery(int Id) : IRequest<BatchDetailDto>;

public class GetBatchHandler(
    IBatchRepository batches,
    IProductRepository products,
    IOrganizationRepository orgs,
    ICropSeasonRepository seasons,
    IUserRepository users,
    ISupplyChainEventRepository events)
    : IRequestHandler<GetBatchQuery, BatchDetailDto>
{
    public async Task<BatchDetailDto> Handle(GetBatchQuery r, CancellationToken ct)
    {
        var batch = await batches.GetByIdAsync(r.Id, ct) ?? throw new NotFoundException($"Lô hàng '{r.Id}' không tồn tại.");
        var product = await products.GetByIdAsync(batch.ProductId, ct);
        var currentOrg = batch.CurrentOrganizationId.HasValue ? await orgs.GetByIdAsync(batch.CurrentOrganizationId.Value, ct) : null;
        var images = await batches.GetImagesAsync(batch.Id, ct);
        var infoMap = await batches.GetListInfoAsync(new[] { batch.Id }, ct);
        infoMap.TryGetValue(batch.Id, out var info);

        var seasonId = batch.SeasonId;
        if (seasonId is null && batch.RootBatchId is int rootId && rootId != batch.Id)
        {
            var rootBatch = await batches.GetByIdAsync(rootId, ct);
            seasonId = rootBatch?.SeasonId;
        }
        var season = seasonId.HasValue ? await seasons.GetByIdAsync(seasonId.Value, ct) : null;

        var originOrgId = season?.OrganizationId ?? product?.OrganizationId;
        Organization? originOrg = null;
        if (originOrgId.HasValue)
        {
            originOrg = originOrgId == currentOrg?.Id
                ? currentOrg
                : await orgs.GetByIdAsync(originOrgId.Value, ct);
        }

        var batchEvents = await events.GetByBatchAsync(batch.Id, 0, 200, ct);
        var latestLocation = batchEvents
            .Where(e => !string.IsNullOrWhiteSpace(e.Location))
            .Select(e => e.Location!.Trim())
            .LastOrDefault();

        User? farmer = null;
        if (season is not null && season.CreatedBy > 0)
        {
            farmer = await users.GetByIdAsync(season.CreatedBy, ct);
        }
        else
        {
            var harvestUserId = batchEvents.FirstOrDefault(e => e.EventType == "HARVEST")?.UserId;
            if (harvestUserId is null && batch.RootBatchId is int rootBatchId && rootBatchId != batch.Id)
            {
                var rootEvents = await events.GetByBatchAsync(rootBatchId, 0, 50, ct);
                harvestUserId = rootEvents.FirstOrDefault(e => e.EventType == "HARVEST")?.UserId;
            }
            if (harvestUserId is int uid && uid > 0)
                farmer = await users.GetByIdAsync(uid, ct);
        }

        return new BatchDetailDto(
            batch.Id, batch.BatchCode, batch.ProductId, product?.Name, product?.Category, batch.Quantity,
            batch.CurrentOrganizationId, currentOrg?.Name, batch.ParentBatchId, batch.RootBatchId, batch.QrCode, batch.CreatedAt,
            images.Select(i => new BatchImageDto(i.Id, i.ImageUrl, i.Caption, i.DisplayOrder, i.EventId)).ToList(),
            batch.SeasonId, batch.QualityGrade, batch.ExpiryDate, info?.IsRecalled ?? false, info?.LatestInspectionResult,
            product?.Unit, season?.SeasonCode ?? info?.SeasonCode,
            currentOrg?.Type, currentOrg?.Address,
            originOrg?.Id, originOrg?.Name, originOrg?.Address,
            farmer?.FullName, farmer?.PhoneNumber,
            season?.Name, season?.PlotName, season?.PlotLocation,
            latestLocation ?? currentOrg?.Address,
            BatchMapper.ToTransferDto(info?.Transfer),
            info?.FailedInspectionCount ?? 0,
            info?.IsCancelled ?? false);
    }
}

public record CreateBatchCommand(int ProductId, decimal Quantity, int? SeasonId = null, string? QualityGrade = null, DateTime? ExpiryDate = null)
    : IRequest<BatchCreatedDto>;

public class CreateBatchHandler(IBatchRepository batches, IProductRepository products, ICurrentUser current, ICropSeasonRepository seasons,
    ISupplyChainEventRepository? events = null, IUserRepository? users = null, IOrganizationRepository? organizations = null,
    INotificationRepository? notifications = null)
    : IRequestHandler<CreateBatchCommand, BatchCreatedDto>
{
    public async Task<BatchCreatedDto> Handle(CreateBatchCommand r, CancellationToken ct)
    {
        var product = await products.GetByIdAsync(r.ProductId, ct) ?? throw new NotFoundException($"Sản phẩm '{r.ProductId}' không tồn tại.");

        int orgId;
        if (current.Role == Roles.Admin)
            orgId = product.OrganizationId;
        else if (current.OrganizationId is int own && own == product.OrganizationId)
            orgId = own;
        else
            throw AppException.Forbidden("Sản phẩm không thuộc tổ chức của bạn.");

        if (r.SeasonId is not int seasonId) throw new ArgumentException("Phải chọn mùa vụ đã thu hoạch để tạo lô hàng.");
        var season = await seasons.GetByIdAsync(seasonId, ct) ?? throw new NotFoundException($"Mùa vụ '{seasonId}' không tồn tại.");
        if (season.OrganizationId != orgId) throw new ArgumentException("Mùa vụ không thuộc tổ chức tạo lô hàng.");
        if (season.ProductId != product.Id) throw new ArgumentException("Mùa vụ không trồng sản phẩm của lô hàng.");
        if (season.Status != SeasonStatuses.Harvested) throw new ArgumentException("Chỉ tạo lô hàng từ mùa vụ đã thu hoạch (HARVESTED).");
        if (season.ActualYieldKg is not decimal yieldKg)
            throw new ArgumentException("Mùa vụ chưa ghi sản lượng thực tế, không thể tạo lô hàng.");
        var grade = QualityGrades.Normalize(r.QualityGrade);
        if (r.ExpiryDate is DateTime expiry && season.ActualHarvestDate is DateTime harvested && expiry.Date < harvested.Date)
            throw new ArgumentException("Hạn sử dụng không được trước ngày thu hoạch.");

        decimal? yieldLimit = null;
        if (string.Equals(product.Unit?.Trim(), "kg", StringComparison.OrdinalIgnoreCase))
        {
            var allocated = await batches.GetSeasonAllocatedQuantityAsync(season.Id, ct);
            var requested = Math.Round(r.Quantity, 2);
            if (allocated + requested > yieldKg) throw new SeasonYieldExceededException(allocated, requested, yieldKg);
            yieldLimit = yieldKg;
        }

        Batch saved;
        for (var attempt = 1; ; attempt++)
        {
            var batch = new Batch(product.Id, await NextCodeAsync(ct), r.Quantity, orgId, seasonId: r.SeasonId,
                qualityGrade: grade, expiryDate: r.ExpiryDate);
            try
            {
                saved = yieldLimit is decimal limit
                    ? await batches.AddWithinSeasonYieldAsync(batch, limit, ct)
                    : await batches.AddAsync(batch, ct);
                break;
            }
            catch (DuplicateCodeException) when (attempt < MaxCodeAttempts) { }
            catch (DuplicateCodeException)
            {
                throw AppException.Conflict("BATCH_CODE_EXISTS", "Không sinh được mã lô hàng do có nhiều yêu cầu đồng thời, vui lòng thử lại.");
            }
        }

        saved.AssignQrCode($"https://agritrace.vn/trace/{saved.Id}");
        await batches.UpdateAsync(saved, ct);

        if (events is not null && current.UserId > 0)
        {
            var eventData = System.Text.Json.JsonSerializer.Serialize(new
            {
                seasonCode = season.SeasonCode,
                seasonName = season.Name,
                plotName = season.PlotName,
                quantity = saved.Quantity,
                unit = product.Unit,
                qualityGrade = saved.QualityGrade,
            });
            var location = !string.IsNullOrWhiteSpace(season.PlotLocation) ? season.PlotLocation : season.PlotName;
            var harvestEvent = new SupplyChainEvent(
                saved.Id, "HARVEST", orgId, current.UserId, eventData, location, null, DateTime.UtcNow);
            await events.AddAsync(harvestEvent, ct);
        }

        if (notifications is not null && users is not null)
        {
            var inspectors = await users.ListAsync(null, Roles.Inspector, true, null, 1, 200, ct);
            var inspectorIds = inspectors.Items.Select(u => u.Id).ToArray();
            if (inspectorIds.Length > 0)
            {
                var org = organizations is not null ? await organizations.GetByIdAsync(orgId, ct) : null;
                var orgName = org?.Name ?? "Nông trại";
                var unit = string.IsNullOrWhiteSpace(product.Unit) ? "kg" : product.Unit;
                await notifications.AddForUsersAsync(
                    inspectorIds,
                    $"Lô hàng mới {saved.BatchCode} chờ kiểm định",
                    $"{orgName} vừa tạo lô {saved.BatchCode} ({product.Name} — {saved.Quantity:0.##} {unit}) từ mùa vụ {season.SeasonCode}. Vui lòng kiểm tra và tiến hành kiểm định.",
                    ct);
            }
        }

        return new BatchCreatedDto(saved.Id, saved.BatchCode, saved.QrCode);
    }

    private const int MaxCodeAttempts = 5;

    private async Task<string> NextCodeAsync(CancellationToken ct)
    {
        var prefix = $"BTH-{DateTime.UtcNow:yyyyMMdd}-";
        var seq = await batches.CountByCodePrefixAsync(prefix, ct) + 1;
        string code;
        do { code = $"{prefix}{seq:000}"; seq++; }
        while (await batches.CodeExistsAsync(code, ct));
        return code;
    }
}
