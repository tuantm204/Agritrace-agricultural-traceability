namespace AgriTrace.Application.Contracts;

public record BatchTransferStateDto(
    string Status,
    int FromOrganizationId,
    string? FromOrganizationName,
    int ToOrganizationId,
    string? ToOrganizationName,
    string? Note,
    string? Location,
    DateTime EventTime);

public record BatchDto(
    int BatchId, string BatchCode, int ProductId, string? ProductName, string? ProductCategory, decimal Quantity,
    int? CurrentOrganizationId, string? CurrentOrganizationName, int? ParentBatchId, int? RootBatchId,
    string? QrCode, DateTime CreatedAt, int? SeasonId = null, string? ProductUnit = null, string? SeasonCode = null,
    bool IsRecalled = false, string? LatestInspectionResult = null, string? QualityGrade = null, DateTime? ExpiryDate = null,
    BatchTransferStateDto? PendingTransfer = null, string? FarmerName = null, string? FarmerPhone = null,
    int FailedInspectionCount = 0, bool IsCancelled = false);

public record SeasonAllocationDto(int SeasonId, decimal? ActualYieldKg, decimal AllocatedKg, decimal? RemainingKg, bool YieldLimited);

public record BatchImageDto(int BatchImageId, string ImageUrl, string? Caption, int DisplayOrder, int? EventId);

public record BatchDetailDto(
    int BatchId, string BatchCode, int ProductId, string? ProductName, string? ProductCategory, decimal Quantity,
    int? CurrentOrganizationId, string? CurrentOrganizationName, int? ParentBatchId, int? RootBatchId,
    string? QrCode, DateTime CreatedAt, IReadOnlyList<BatchImageDto> Images, int? SeasonId = null,
    string? QualityGrade = null, DateTime? ExpiryDate = null, bool IsRecalled = false,
    string? LatestInspectionResult = null, string? ProductUnit = null, string? SeasonCode = null,
    string? CurrentOrganizationType = null, string? CurrentOrganizationAddress = null,
    int? OriginOrganizationId = null, string? OriginOrganizationName = null, string? OriginOrganizationAddress = null,
    string? FarmerName = null, string? FarmerPhone = null,
    string? SeasonName = null, string? PlotName = null, string? PlotLocation = null,
    string? CurrentLocation = null,
    BatchTransferStateDto? PendingTransfer = null,
    int FailedInspectionCount = 0,
    bool IsCancelled = false);

public record BatchCreatedDto(int BatchId, string BatchCode, string? QrCode);
