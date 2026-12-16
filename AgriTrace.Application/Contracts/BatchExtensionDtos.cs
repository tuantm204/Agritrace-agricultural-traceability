namespace AgriTrace.Application.Contracts;

public record BatchSplitChildDto(int BatchId, string BatchCode, decimal Quantity, string? QrCode);
public record BatchSplitResultDto(int ParentBatchId, int? SplitEventId, IReadOnlyList<BatchSplitChildDto> ChildBatches);
public record BatchMergeResultItemDto(int BatchId, string BatchCode, decimal TotalQuantity, string? QrCode);
public record BatchMergeResultDto(BatchMergeResultItemDto ResultBatch, int? MergeEventId, IReadOnlyList<int> SourceBatches);
public record BatchImageUploadedDto(int BatchImageId, int BatchId, string ImageUrl, string? Caption, int DisplayOrder, int? EventId, DateTime CreatedAt);
