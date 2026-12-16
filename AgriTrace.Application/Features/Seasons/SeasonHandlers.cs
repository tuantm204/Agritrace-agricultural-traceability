using AgriTrace.Application.Abstractions;
using AgriTrace.Application.Common;
using AgriTrace.Application.Common.Exceptions;
using AgriTrace.Application.Contracts;
using AgriTrace.Domain.Common;
using AgriTrace.Domain.Entities;
using AgriTrace.Domain.Interfaces;
using MediatR;

namespace AgriTrace.Application.Features.Seasons;

public static class SeasonMapper
{
    public static CropSeasonDto ToDto(CropSeason s, Product? p, Organization? o, DateTime? safeHarvestDate, User? creator = null) =>
        new(s.Id, s.SeasonCode, s.Name, s.OrganizationId, o?.Name, s.ProductId, p?.Name, s.PlotName, s.PlotLocation,
            s.AreaHectares, s.SeedSource, s.ExpectedYieldKg, s.StartDate, s.ExpectedHarvestDate, s.ActualHarvestDate, s.ActualYieldKg,
            s.Status, s.Notes, safeHarvestDate, s.CreatedBy, s.CreatedAt, s.UpdatedAt, creator?.FullName, creator?.PhoneNumber);

    public static SeasonLogDto ToDto(SeasonLog l) =>
        new(l.Id, l.SeasonId, l.ActivityType, l.ActivityDate, l.Description, l.MaterialName, l.MaterialQuantity, l.MaterialUnit,
            l.PreHarvestIntervalDays, l.SafeHarvestDate, l.ImageUrl, l.CreatedBy, l.CreatedAt);
}

internal static class SeasonAccess
{
    public static bool CanViewAll(ICurrentUser u) => u.Role is Roles.Admin or Roles.Inspector;

    public static void EnsureCanView(ICurrentUser u, CropSeason s)
    {
        if (!CanViewAll(u) && u.OrganizationId != s.OrganizationId) throw AppException.Forbidden("Mùa vụ không thuộc tổ chức của bạn.");
    }

    public static void EnsureCanManage(ICurrentUser u, int organizationId)
    {
        if (u.Role == Roles.Admin) return;
        if (u.Role is Roles.OrgAdmin or Roles.Farmer && u.OrganizationId == organizationId) return;
        throw AppException.Forbidden("Mùa vụ không thuộc tổ chức của bạn.");
    }
}

internal static class SeasonLoader
{
    public static async Task<CropSeason> LoadAsync(ICropSeasonRepository seasons, int id, CancellationToken ct) =>
        await seasons.GetByIdAsync(id, ct) ?? throw new NotFoundException($"Mùa vụ '{id}' không tồn tại.");

    public static async Task<CropSeasonDto> ToDtoAsync(CropSeason s, ICropSeasonRepository seasons, IProductRepository products,
        IOrganizationRepository orgs, CancellationToken ct, IUserRepository? users = null)
    {
        var product = await products.GetByIdAsync(s.ProductId, ct);
        var org = await orgs.GetByIdAsync(s.OrganizationId, ct);
        var safe = await seasons.GetSafeHarvestDatesAsync(new[] { s.Id }, ct);
        var creator = users is not null && s.CreatedBy > 0 ? await users.GetByIdAsync(s.CreatedBy, ct) : null;
        return SeasonMapper.ToDto(s, product, org, safe.TryGetValue(s.Id, out var d) ? d : null, creator);
    }
}

public record ListSeasonsQuery(int? OrganizationId, int? ProductId, string? Status, string? Search, int Page, int PageSize)
    : IRequest<PaginationResponse<CropSeasonDto>>;

public class ListSeasonsHandler(ICropSeasonRepository seasons, IProductRepository products, IOrganizationRepository orgs, ICurrentUser current,
    IUserRepository? users = null)
    : IRequestHandler<ListSeasonsQuery, PaginationResponse<CropSeasonDto>>
{
    public async Task<PaginationResponse<CropSeasonDto>> Handle(ListSeasonsQuery r, CancellationToken ct)
    {
        var orgId = r.OrganizationId;
        if (!SeasonAccess.CanViewAll(current))
            orgId = current.OrganizationId ?? throw AppException.Forbidden("Tài khoản chưa thuộc tổ chức nào.");

        var (page, size) = Paging.Normalize(r.Page, r.PageSize);
        var paged = await seasons.ListAsync(orgId, r.ProductId, r.Status?.Trim().ToUpperInvariant(), r.Search?.Trim(), page, size, ct);
        var ids = paged.Items.Select(s => s.Id).ToList();
        var prods = await products.GetByIdsAsync(paged.Items.Select(s => s.ProductId), ct);
        var orgNames = await orgs.GetByIdsAsync(paged.Items.Select(s => s.OrganizationId), ct);
        var creators = users is null
            ? new Dictionary<int, User>()
            : await users.GetByIdsAsync(paged.Items.Where(s => s.CreatedBy > 0).Select(s => s.CreatedBy).Distinct(), ct);
        var safe = await seasons.GetSafeHarvestDatesAsync(ids, ct);
        var items = paged.Items.Select(s => SeasonMapper.ToDto(s,
            prods.TryGetValue(s.ProductId, out var p) ? p : null,
            orgNames.TryGetValue(s.OrganizationId, out var o) ? o : null,
            safe.TryGetValue(s.Id, out var d) ? d : null,
            creators.TryGetValue(s.CreatedBy, out var u) ? u : null)).ToList();
        return new PaginationResponse<CropSeasonDto>(items, paged.TotalCount, page, size);
    }
}

public record GetSeasonQuery(int Id) : IRequest<CropSeasonDto>;

public class GetSeasonHandler(ICropSeasonRepository seasons, IProductRepository products, IOrganizationRepository orgs, ICurrentUser current,
    IUserRepository? users = null)
    : IRequestHandler<GetSeasonQuery, CropSeasonDto>
{
    public async Task<CropSeasonDto> Handle(GetSeasonQuery r, CancellationToken ct)
    {
        var season = await SeasonLoader.LoadAsync(seasons, r.Id, ct);
        SeasonAccess.EnsureCanView(current, season);
        return await SeasonLoader.ToDtoAsync(season, seasons, products, orgs, ct, users);
    }
}

public record CreateSeasonCommand(string? SeasonCode, int ProductId, CropSeasonDetails Details) : IRequest<CropSeasonDto>;

public class CreateSeasonHandler(ICropSeasonRepository seasons, IProductRepository products, IOrganizationRepository orgs, ICurrentUser current)
    : IRequestHandler<CreateSeasonCommand, CropSeasonDto>
{
    public async Task<CropSeasonDto> Handle(CreateSeasonCommand r, CancellationToken ct)
    {
        var product = await products.GetByIdAsync(r.ProductId, ct) ?? throw new NotFoundException($"Sản phẩm '{r.ProductId}' không tồn tại.");
        SeasonAccess.EnsureCanManage(current, product.OrganizationId);

        var org = await orgs.GetByIdAsync(product.OrganizationId, ct) ?? throw new NotFoundException("Tổ chức của sản phẩm không tồn tại.");
        if (org.Type != OrganizationTypes.Farm) throw new ArgumentException("Chỉ tổ chức loại FARM mới tạo được mùa vụ.");
        if (org.Status != OrganizationStatuses.Active) throw new ArgumentException("Tổ chức đang ngừng hoạt động.");

        var manual = !string.IsNullOrWhiteSpace(r.SeasonCode);
        for (var attempt = 1; ; attempt++)
        {
            var code = manual ? r.SeasonCode!.Trim().ToUpperInvariant() : await NextCodeAsync(ct);
            if (manual && await seasons.CodeExistsAsync(code, ct))
                throw AppException.Conflict("SEASON_CODE_EXISTS", $"Mã mùa vụ '{code}' đã tồn tại.");
            try
            {
                var saved = await seasons.AddAsync(new CropSeason(code, org.Id, product.Id, r.Details, current.UserId), ct);
                return SeasonMapper.ToDto(saved, product, org, null);
            }
            catch (DuplicateCodeException) when (!manual && attempt < MaxCodeAttempts) { }
            catch (DuplicateCodeException)
            {
                throw AppException.Conflict("SEASON_CODE_EXISTS", manual
                    ? $"Mã mùa vụ '{code}' đã tồn tại."
                    : "Không sinh được mã mùa vụ do có nhiều yêu cầu đồng thời, vui lòng thử lại.");
            }
        }
    }

    private const int MaxCodeAttempts = 5;

    private async Task<string> NextCodeAsync(CancellationToken ct)
    {
        var prefix = $"SS-{DateTime.UtcNow:yyyy}-";
        var seq = await seasons.CountByCodePrefixAsync(prefix, ct) + 1;
        string code;
        do { code = $"{prefix}{seq:0000}"; seq++; }
        while (await seasons.CodeExistsAsync(code, ct));
        return code;
    }
}

public record UpdateSeasonCommand(int Id, CropSeasonDetails Details) : IRequest<CropSeasonDto>;

public class UpdateSeasonHandler(ICropSeasonRepository seasons, IProductRepository products, IOrganizationRepository orgs, ICurrentUser current)
    : IRequestHandler<UpdateSeasonCommand, CropSeasonDto>
{
    public async Task<CropSeasonDto> Handle(UpdateSeasonCommand r, CancellationToken ct)
    {
        var season = await SeasonLoader.LoadAsync(seasons, r.Id, ct);
        SeasonAccess.EnsureCanManage(current, season.OrganizationId);
        season.UpdateDetails(r.Details);
        await seasons.UpdateAsync(season, ct);
        return await SeasonLoader.ToDtoAsync(season, seasons, products, orgs, ct);
    }
}

public record ChangeSeasonStatusCommand(int Id, string Status, DateTime? ActualHarvestDate, decimal? ActualYieldKg) : IRequest<CropSeasonDto>;

public class ChangeSeasonStatusHandler(ICropSeasonRepository seasons, IProductRepository products, IOrganizationRepository orgs, ICurrentUser current)
    : IRequestHandler<ChangeSeasonStatusCommand, CropSeasonDto>
{
    public async Task<CropSeasonDto> Handle(ChangeSeasonStatusCommand r, CancellationToken ct)
    {
        var season = await SeasonLoader.LoadAsync(seasons, r.Id, ct);
        SeasonAccess.EnsureCanManage(current, season.OrganizationId);
        if (string.Equals(r.Status?.Trim(), SeasonStatuses.Harvested, StringComparison.OrdinalIgnoreCase))
        {
            var logs = (await seasons.GetLogsAsync(season.Id, SeasonActivityTypes.Harvesting, ct)) ?? [];
            var harvestLogDate = logs.Select(l => (DateTime?)l.ActivityDate.Date).Max();
            var actualDate = (r.ActualHarvestDate ?? DateTime.UtcNow).Date;
            if (harvestLogDate.HasValue && actualDate < harvestLogDate.Value)
                throw new ArgumentException($"Ngày thu hoạch thực tế ({actualDate:dd/MM/yyyy}) phải từ ngày sự kiện Thu hoạch ({harvestLogDate.Value:dd/MM/yyyy}) trở đi.");
        }
        var safe = await seasons.GetSafeHarvestDatesAsync(new[] { season.Id }, ct);
        season.ChangeStatus(r.Status, r.ActualHarvestDate, r.ActualYieldKg, safe.TryGetValue(season.Id, out var d) ? d : null);
        await seasons.UpdateAsync(season, ct);
        return await SeasonLoader.ToDtoAsync(season, seasons, products, orgs, ct);
    }
}

public record ListSeasonLogsQuery(int SeasonId, string? ActivityType) : IRequest<IReadOnlyList<SeasonLogDto>>;

public class ListSeasonLogsHandler(ICropSeasonRepository seasons, ICurrentUser current)
    : IRequestHandler<ListSeasonLogsQuery, IReadOnlyList<SeasonLogDto>>
{
    public async Task<IReadOnlyList<SeasonLogDto>> Handle(ListSeasonLogsQuery r, CancellationToken ct)
    {
        var season = await SeasonLoader.LoadAsync(seasons, r.SeasonId, ct);
        SeasonAccess.EnsureCanView(current, season);
        var logs = await seasons.GetLogsAsync(season.Id, r.ActivityType?.Trim().ToUpperInvariant(), ct);
        return logs.Select(SeasonMapper.ToDto).ToList();
    }
}

public record CreateSeasonLogCommand(int SeasonId, string ActivityType, DateTime ActivityDate, string Description,
    string? MaterialName, decimal? MaterialQuantity, string? MaterialUnit, int? PreHarvestIntervalDays, string? ImageUrl)
    : IRequest<SeasonLogDto>;

public class CreateSeasonLogHandler(ICropSeasonRepository seasons, ICurrentUser current)
    : IRequestHandler<CreateSeasonLogCommand, SeasonLogDto>
{
    public async Task<SeasonLogDto> Handle(CreateSeasonLogCommand r, CancellationToken ct)
    {
        var season = await SeasonLoader.LoadAsync(seasons, r.SeasonId, ct);
        SeasonAccess.EnsureCanManage(current, season.OrganizationId);

        var normalizedType = r.ActivityType?.Trim().ToUpperInvariant() ?? "";
        var existingLogs = (await seasons.GetLogsAsync(season.Id, null, ct)) ?? [];
        if (existingLogs.Any(l => l.ActivityType == SeasonActivityTypes.Harvesting))
            throw new ArgumentException("Mùa vụ đã ghi nhận sự kiện Thu hoạch, không thể ghi thêm nhật ký canh tác nào khác.");

        if (normalizedType == SeasonActivityTypes.Harvesting)
        {
            var latestOther = existingLogs
                .Select(l => (DateTime?)l.ActivityDate.Date)
                .Max();
            if (latestOther.HasValue && r.ActivityDate.Date < latestOther.Value)
                throw new ArgumentException($"Ngày thu hoạch ({r.ActivityDate:dd/MM/yyyy}) phải từ ngày {latestOther.Value:dd/MM/yyyy} trở đi (sau tất cả các hoạt động canh tác khác).");
        }

        var log = season.AddLog(normalizedType, r.ActivityDate, r.Description,
            new SeasonLogMaterial(r.MaterialName, r.MaterialQuantity, r.MaterialUnit), r.PreHarvestIntervalDays, r.ImageUrl, current.UserId);
        var saved = await seasons.AddLogAsync(log, ct);
        return SeasonMapper.ToDto(saved);
    }
}
