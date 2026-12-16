namespace AgriTrace.Infrastructure.Sqlserver.Models;

public class BatchRelationDataModel
{
    public int Id { get; set; }
    public int SourceBatchId { get; set; }
    public int TargetBatchId { get; set; }
    public string? RelationType { get; set; }
    public decimal? Quantity { get; set; }
    public DateTime? CreatedAt { get; set; }
}

public class BatchImageDataModel
{
    public int Id { get; set; }
    public int BatchId { get; set; }
    public string ImageUrl { get; set; } = "";
    public string? Caption { get; set; }
    public int? DisplayOrder { get; set; }
    public int? EventId { get; set; }
    public DateTime? CreatedAt { get; set; }
}
