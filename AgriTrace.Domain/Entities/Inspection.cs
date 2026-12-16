using AgriTrace.Domain.Common;

namespace AgriTrace.Domain.Entities;

public sealed class Inspection
{
    public int Id { get; private set; }
    public int BatchId { get; private set; }
    public int InspectorId { get; private set; }
    public string Result { get; private set; }
    public string? Notes { get; private set; }
    public DateTime CreatedAt { get; private set; }

    public Inspection(int batchId, int inspectorId, string result, string? notes)
    {
        if (batchId <= 0 || inspectorId <= 0) throw new ArgumentException("Lô hàng và kiểm định viên là bắt buộc.");
        BatchId = batchId;
        InspectorId = inspectorId;
        Result = Guard.Choice(result, new[] { "PASS", "FAIL", "PENDING" }, "Kết quả");
        Notes = Guard.Optional(notes, int.MaxValue, "Ghi chú");
        CreatedAt = DateTime.UtcNow;
    }

    public Inspection(int id, int batchId, int inspectorId, string? result, string? notes, DateTime createdAt)
    {
        Id = id;
        BatchId = batchId;
        InspectorId = inspectorId;
        Result = result ?? "PENDING";
        Notes = notes;
        CreatedAt = createdAt;
    }
}
