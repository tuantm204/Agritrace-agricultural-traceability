namespace AgriTrace.Application.Contracts;

public record CropSeasonDto(int SeasonId, string SeasonCode, string Name, int OrganizationId, string? OrganizationName,
    int ProductId, string? ProductName, string PlotName, string? PlotLocation, decimal AreaHectares, string? SeedSource,
    decimal? ExpectedYieldKg, DateTime StartDate, DateTime? ExpectedHarvestDate, DateTime? ActualHarvestDate, decimal? ActualYieldKg,
    string Status, string? Notes, DateTime? SafeHarvestDate, int CreatedBy, DateTime CreatedAt, DateTime? UpdatedAt,
    string? CreatedByName = null, string? CreatedByPhone = null);

public record SeasonLogDto(int LogId, int SeasonId, string ActivityType, DateTime ActivityDate, string Description,
    string? MaterialName, decimal? MaterialQuantity, string? MaterialUnit, int? PreHarvestIntervalDays, DateTime? SafeHarvestDate,
    string? ImageUrl, int CreatedBy, DateTime CreatedAt);
