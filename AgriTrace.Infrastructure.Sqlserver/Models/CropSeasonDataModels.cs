namespace AgriTrace.Infrastructure.Sqlserver.Models;

public class CropSeasonDataModel
{
    public int Id { get; set; }
    public string SeasonCode { get; set; } = "";
    public string Name { get; set; } = "";
    public int OrganizationId { get; set; }
    public int ProductId { get; set; }
    public string PlotName { get; set; } = "";
    public string? PlotLocation { get; set; }
    public decimal AreaHectares { get; set; }
    public string? SeedSource { get; set; }
    public decimal? ExpectedYieldKg { get; set; }
    public DateTime StartDate { get; set; }
    public DateTime? ExpectedHarvestDate { get; set; }
    public DateTime? ActualHarvestDate { get; set; }
    public decimal? ActualYieldKg { get; set; }
    public string Status { get; set; } = "";
    public string? Notes { get; set; }
    public int CreatedBy { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? UpdatedAt { get; set; }
}

public class SeasonLogDataModel
{
    public int Id { get; set; }
    public int SeasonId { get; set; }
    public string ActivityType { get; set; } = "";
    public DateTime ActivityDate { get; set; }
    public string Description { get; set; } = "";
    public string? MaterialName { get; set; }
    public decimal? MaterialQuantity { get; set; }
    public string? MaterialUnit { get; set; }
    public int? PreHarvestIntervalDays { get; set; }
    public string? ImageUrl { get; set; }
    public int CreatedBy { get; set; }
    public DateTime CreatedAt { get; set; }
}
