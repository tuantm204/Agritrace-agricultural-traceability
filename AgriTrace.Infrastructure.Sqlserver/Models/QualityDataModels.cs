namespace AgriTrace.Infrastructure.Sqlserver.Models;

public sealed class InspectionDataModel
{
    public int Id { get; set; }
    public int BatchId { get; set; }
    public int InspectorId { get; set; }
    public string? Result { get; set; }
    public string? Notes { get; set; }
    public DateTime? CreatedAt { get; set; }
}

public sealed class CertificateDataModel
{
    public int Id { get; set; }
    public int BatchId { get; set; }
    public int? InspectionId { get; set; }
    public string? CertificateType { get; set; }
    public string? FileUrl { get; set; }
    public string CertificateNumber { get; set; } = "";
    public DateTime IssuedAt { get; set; }
    public DateTime EffectiveFrom { get; set; }
    public DateTime ExpiresAt { get; set; }
    public string Status { get; set; } = "ACTIVE";
    public DateTime? RevokedAt { get; set; }
}
