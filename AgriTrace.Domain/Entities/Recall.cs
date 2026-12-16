using AgriTrace.Domain.Common;

namespace AgriTrace.Domain.Entities;

public sealed class Recall
{
    public int Id { get; private set; }
    public int BatchId { get; private set; }
    public string Reason { get; private set; }
    public string Severity { get; private set; }
    public int CreatedBy { get; private set; }
    public DateTime CreatedAt { get; private set; }
    public string Status { get; private set; }
    public DateTime? ResolvedAt { get; private set; }

    public Recall(int batchId, string reason, string severity, int createdBy)
    {
        if (batchId <= 0 || createdBy <= 0) throw new ArgumentException("Lô hàng và người tạo là bắt buộc.");
        BatchId = batchId;
        Reason = Guard.Text(reason, 500, "Lý do thu hồi");
        Severity = Guard.Choice(severity, new[] { "LOW", "MEDIUM", "HIGH", "CRITICAL" }, "Mức độ");
        CreatedBy = createdBy;
        CreatedAt = DateTime.UtcNow;
        Status = "OPEN";
    }

    public Recall(int id, int batchId, string? reason, string? severity, int createdBy, DateTime createdAt, string? status, DateTime? resolvedAt)
    {
        Id = id;
        BatchId = batchId;
        Reason = reason ?? "";
        Severity = severity ?? "LOW";
        CreatedBy = createdBy;
        CreatedAt = createdAt;
        Status = status ?? "OPEN";
        ResolvedAt = resolvedAt;
    }

    public void Resolve(DateTime now)
    {
        if (Status == "RESOLVED") throw new InvalidOperationException("Thu hồi đã được giải quyết.");
        Status = "RESOLVED";
        ResolvedAt = now;
    }
}
