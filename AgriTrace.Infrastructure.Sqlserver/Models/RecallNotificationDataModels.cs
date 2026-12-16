namespace AgriTrace.Infrastructure.Sqlserver.Models;

public sealed class RecallDataModel
{
    public int Id { get; set; }
    public int BatchId { get; set; }
    public string Reason { get; set; } = "";
    public string Severity { get; set; } = "";
    public int CreatedBy { get; set; }
    public DateTime? CreatedAt { get; set; }
    public string Status { get; set; } = "OPEN";
    public DateTime? ResolvedAt { get; set; }
}

public sealed class NotificationDataModel
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public string Title { get; set; } = "";
    public string Message { get; set; } = "";
    public bool IsRead { get; set; }
    public DateTime? CreatedAt { get; set; }
}
