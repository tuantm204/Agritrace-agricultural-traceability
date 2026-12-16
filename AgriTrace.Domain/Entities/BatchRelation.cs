namespace AgriTrace.Domain.Entities;

public class BatchRelation
{
    public int Id { get; private set; }
    public int SourceBatchId { get; private set; }
    public int TargetBatchId { get; private set; }
    public string RelationType { get; private set; }
    public decimal Quantity { get; private set; }
    public DateTime CreatedAt { get; private set; }

    public BatchRelation(int id, int sourceBatchId, int targetBatchId, string relationType, decimal quantity, DateTime createdAt)
    {
        Id = id;
        SourceBatchId = sourceBatchId;
        TargetBatchId = targetBatchId;
        RelationType = relationType;
        Quantity = quantity;
        CreatedAt = createdAt;
    }
}
