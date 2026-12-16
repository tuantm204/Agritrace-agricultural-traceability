namespace AgriTrace.Domain.Entities;

public class BatchImage
{
    public int Id { get; private set; }
    public int BatchId { get; private set; }
    public string ImageUrl { get; private set; }
    public string? Caption { get; private set; }
    public int DisplayOrder { get; private set; }
    public int? EventId { get; private set; }
    public DateTime CreatedAt { get; private set; }

    public BatchImage(int id, int batchId, string imageUrl, string? caption, int displayOrder, int? eventId, DateTime createdAt)
    {
        Id = id;
        BatchId = batchId;
        ImageUrl = imageUrl;
        Caption = caption;
        DisplayOrder = displayOrder;
        EventId = eventId;
        CreatedAt = createdAt;
    }
}
