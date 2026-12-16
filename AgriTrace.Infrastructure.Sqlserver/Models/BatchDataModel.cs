namespace AgriTrace.Infrastructure.Sqlserver.Models;

public class BatchDataModel
{
    public int Id { get; set; }
    public int ProductId { get; set; }
    public string BatchCode { get; set; } = "";
    public decimal Quantity { get; set; }
    public int? CurrentOrganizationId { get; set; }
    public int? ParentBatchId { get; set; }
    public int? RootBatchId { get; set; }
    public string? QrCode { get; set; }
    public DateTime CreatedAt { get; set; }
    public bool IsRecalled { get; set; }
    public string? RecallStatus { get; set; }
    public int? SeasonId { get; set; }
    public string? QualityGrade { get; set; }
    public DateTime? ExpiryDate { get; set; }
}
