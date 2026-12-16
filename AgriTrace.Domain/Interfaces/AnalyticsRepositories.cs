namespace AgriTrace.Domain.Interfaces;

public sealed record AnalyticsOverviewData(int TotalBatches, int RecalledBatches, int TotalOrganizations,
    int TotalInspections, int FailedInspections, int ActiveCertificates);
public sealed record BatchDistributionData(string? ProductName, string? ProductCategory, string? OrganizationName,
    int BatchCount, decimal TotalQuantity, int RecalledCount);
public sealed record ProcessingTimeData(string FromEventType, string ToEventType, int SampleCount, double AverageHours);
public sealed record TracebackBatchData(int BatchId, string BatchCode, decimal Quantity, int? ParentBatchId,
    int? RootBatchId, string? ProductName, string? OrganizationName, string? RecallStatus);
public sealed record PublicBatchData(int BatchId, string BatchCode, string? ProductName, string? ProductCategory,
    decimal Quantity, string? CurrentOrganizationName, string? QrCode, DateTime CreatedAt,
    string? QualityGrade = null, DateTime? ExpiryDate = null);
public sealed record PublicEventData(string EventType, string? OrganizationName, string? Location, DateTime? CreatedAt,
    int? EventId = null, string? EventData = null, int? SourceBatchId = null, string? SourceBatchCode = null, bool IsInherited = false);
public sealed record PublicInspectionData(string Result, DateTime? CreatedAt);
public sealed record PublicCertificateData(string CertificateType, DateTime EffectiveFrom, DateTime ExpiresAt, string Status);
public sealed record PublicRecallData(string Reason, string Severity, string Status, DateTime? CreatedAt);
public sealed record PublicSeasonLogData(string ActivityType, DateTime ActivityDate, string Description, string? MaterialName,
    decimal? MaterialQuantity, string? MaterialUnit, int? PreHarvestIntervalDays, string? ImageUrl);
public sealed record PublicSeasonData(string SeasonCode, string Name, string? FarmName, string PlotName, string? PlotLocation,
    decimal AreaHectares, string? SeedSource, DateTime StartDate, DateTime? ActualHarvestDate, string Status,
    IReadOnlyList<PublicSeasonLogData> Logs);

public interface IAnalyticsRepository
{
    Task<AnalyticsOverviewData> GetOverviewAsync(CancellationToken ct = default);
    Task<IReadOnlyList<BatchDistributionData>> GetBatchDistributionAsync(int? organizationId, CancellationToken ct = default);
    Task<IReadOnlyList<ProcessingTimeData>> GetProcessingTimeAsync(int? organizationId, CancellationToken ct = default);
    Task<IReadOnlyList<TracebackBatchData>> GetTracebackAsync(int batchId, CancellationToken ct = default);
}

public interface IPublicTraceRepository
{
    Task<PublicBatchData?> GetBatchAsync(int batchId, CancellationToken ct = default);
    Task<IReadOnlyList<PublicEventData>> GetEventsAsync(int batchId, CancellationToken ct = default);
    Task<IReadOnlyList<PublicInspectionData>> GetInspectionsAsync(int batchId, CancellationToken ct = default);
    Task<IReadOnlyList<PublicCertificateData>> GetCertificatesAsync(int batchId, DateTime now, CancellationToken ct = default);
    Task<IReadOnlyList<PublicRecallData>> GetRecallsAsync(int batchId, CancellationToken ct = default);
    // Mùa vụ của lô (lô cũ chưa gắn thì lấy theo lô gốc); null nếu không có.
    Task<PublicSeasonData?> GetSeasonAsync(int batchId, CancellationToken ct = default);
}
