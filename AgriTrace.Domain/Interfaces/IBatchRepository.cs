using AgriTrace.Domain.Common;
using AgriTrace.Domain.Entities;

namespace AgriTrace.Domain.Interfaces;

public record RejectedTransferRecord(
    int EventId, int BatchId, string BatchCode, int ProductId, decimal Quantity, string? QualityGrade,
    int FromOrganizationId, string? FromOrganizationName, string? Reason, int RejectedByUserId, DateTime RejectedAt);

public interface IBatchRepository
{
    Task<Batch?> GetByIdAsync(int id, CancellationToken ct = default);
    Task<PagedResult<Batch>> ListAsync(int? productId, int? organizationId, string? batchCode, DateTime? fromDate, DateTime? toDate,
        int page, int pageSize, bool excludeEmpty = false, CancellationToken ct = default);
    Task<bool> CodeExistsAsync(string batchCode, CancellationToken ct = default);
    Task<int> CountByCodePrefixAsync(string prefix, CancellationToken ct = default);
    // Tổng số lượng ban đầu của các lô tạo trực tiếp từ mùa vụ (không tính lô sinh ra do tách/gộp).
    Task<decimal> GetSeasonAllocatedQuantityAsync(int seasonId, CancellationToken ct = default);
    Task<Batch> AddAsync(Batch batch, CancellationToken ct = default);
    // Khóa dòng mùa vụ, kiểm tra lại sản lượng còn lại rồi mới thêm lô (chống tạo đồng thời).
    Task<Batch> AddWithinSeasonYieldAsync(Batch batch, decimal yieldLimitKg, CancellationToken ct = default);
    Task UpdateAsync(Batch batch, CancellationToken ct = default);
    Task<IReadOnlyList<BatchImage>> GetImagesAsync(int batchId, CancellationToken ct = default);
    Task<BatchImage> AddImageAsync(int batchId, string imageUrl, string? caption, int displayOrder, int? eventId, CancellationToken ct = default);
    Task<IReadOnlyList<BatchRelation>> GetRelationsAsync(IEnumerable<int> batchIds, CancellationToken ct = default);
    Task<IReadOnlyList<Batch>> GetAllAsync(CancellationToken ct = default);
    // Thông tin phụ cho danh sách lô: mã mùa vụ, cờ thu hồi, kết quả kiểm định gần nhất.
    Task<IReadOnlyDictionary<int, BatchListInfo>> GetListInfoAsync(IEnumerable<int> batchIds, CancellationToken ct = default);
    // Mã lô, tên sản phẩm, tên tổ chức hiện tại theo id lô.
    Task<IReadOnlyDictionary<int, BatchSummary>> GetSummariesAsync(IEnumerable<int> batchIds, CancellationToken ct = default);
    // Lô chưa có kết quả kiểm định cuối cùng (PASS/FAIL), chưa thu hồi, còn số lượng.
    Task<PagedResult<Batch>> ListPendingInspectionAsync(int? organizationId, string? batchCode, int page, int pageSize, CancellationToken ct = default);
    // Danh sách lô đang chờ tổ chức targetOrganizationId xác nhận nhận hàng.
    Task<PagedResult<Batch>> ListIncomingTransfersAsync(int targetOrganizationId, int page, int pageSize, CancellationToken ct = default);
    // Danh sách lô mà tổ chức targetOrganizationId đã từ chối nhận hàng.
    Task<PagedResult<RejectedTransferRecord>> ListRejectedTransfersAsync(int targetOrganizationId, int page, int pageSize, CancellationToken ct = default);
    Task<IReadOnlyList<Batch>> SplitAsync(Batch parent, IReadOnlyList<Batch> children, SupplyChainEvent? supplyChainEvent = null, CancellationToken ct = default);
    Task<Batch> MergeAsync(IReadOnlyList<(Batch Batch, decimal Quantity)> sources, Batch result, SupplyChainEvent? supplyChainEvent = null, CancellationToken ct = default);
    Task TransferAsync(Batch batch, SupplyChainEvent transferEvent, IReadOnlyList<int> recipientUserIds, string notificationTitle, string notificationMessage, CancellationToken ct = default);
    Task RequestTransferAsync(SupplyChainEvent transferEvent, IReadOnlyList<int> recipientUserIds, string notificationTitle, string notificationMessage, CancellationToken ct = default);
    Task RejectTransferAsync(SupplyChainEvent rejectEvent, IReadOnlyList<int> recipientUserIds, string notificationTitle, string notificationMessage, CancellationToken ct = default);
    Task CancelAsync(int batchId, SupplyChainEvent cancelEvent, IReadOnlyList<int> recipientUserIds, string notificationTitle, string notificationMessage, CancellationToken ct = default);
}

public record PendingTransferInfo(
    string Status,
    int FromOrganizationId,
    string? FromOrganizationName,
    int ToOrganizationId,
    string? ToOrganizationName,
    string? Note,
    string? Location,
    DateTime EventTime);

public record BatchListInfo(
    string? SeasonCode,
    bool IsRecalled,
    string? LatestInspectionResult,
    PendingTransferInfo? Transfer = null,
    string? FarmerName = null,
    string? FarmerPhone = null,
    int FailedInspectionCount = 0,
    bool IsCancelled = false,
    string? RecallStatus = null);

public record BatchSummary(string BatchCode, string? ProductName, string? OrganizationName);
