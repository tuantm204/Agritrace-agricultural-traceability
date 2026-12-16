using AgriTrace.Domain.Common;

namespace AgriTrace.Domain.Entities;

public sealed class Certificate
{
    public int Id { get; private set; }
    public int BatchId { get; private set; }
    public int? InspectionId { get; private set; }
    public string CertificateType { get; private set; }
    public string FileUrl { get; private set; }
    public string CertificateNumber { get; private set; }
    public DateTime IssuedAt { get; private set; }
    public DateTime EffectiveFrom { get; private set; }
    public DateTime ExpiresAt { get; private set; }
    public string Status { get; private set; }
    public DateTime? RevokedAt { get; private set; }

    public Certificate(int batchId, int? inspectionId, string certificateType, string fileUrl, string certificateNumber,
        DateTime effectiveFrom, DateTime expiresAt)
    {
        if (batchId <= 0 || inspectionId is <= 0) throw new ArgumentException("Thông tin batch hoặc inspection không hợp lệ.");
        if (effectiveFrom > expiresAt) throw new ArgumentException("Ngày hiệu lực không được sau ngày hết hạn.");
        BatchId = batchId;
        InspectionId = inspectionId;
        CertificateType = Guard.Text(certificateType, 100, "Loại chứng nhận");
        FileUrl = Guard.Text(fileUrl, 500, "URL chứng nhận");
        CertificateNumber = Guard.Text(certificateNumber, 100, "Số chứng nhận");
        EffectiveFrom = effectiveFrom;
        ExpiresAt = expiresAt;
        IssuedAt = DateTime.UtcNow;
        Status = "ACTIVE";
    }

    public Certificate(int id, int batchId, int? inspectionId, string? certificateType, string? fileUrl,
        string? certificateNumber, DateTime issuedAt, DateTime effectiveFrom, DateTime expiresAt,
        string? status, DateTime? revokedAt)
    {
        Id = id;
        BatchId = batchId;
        InspectionId = inspectionId;
        CertificateType = certificateType ?? "";
        FileUrl = fileUrl ?? "";
        CertificateNumber = certificateNumber ?? "";
        IssuedAt = issuedAt;
        EffectiveFrom = effectiveFrom;
        ExpiresAt = expiresAt;
        Status = status ?? "ACTIVE";
        RevokedAt = revokedAt;
    }

    public string GetEffectiveStatus(DateTime now)
    {
        if (Status == "REVOKED") return Status;
        if (now > ExpiresAt) return "EXPIRED";
        if (now < EffectiveFrom) return "PENDING";
        return "ACTIVE";
    }

    public void Revoke(DateTime now)
    {
        if (Status == "REVOKED") throw new InvalidOperationException("Chứng nhận đã bị thu hồi.");
        Status = "REVOKED";
        RevokedAt = now;
    }

    public void UpdateValidity(DateTime effectiveFrom, DateTime expiresAt)
    {
        if (effectiveFrom > expiresAt) throw new ArgumentException("Ngày hiệu lực không được sau ngày hết hạn.");
        if (Status == "REVOKED") throw new InvalidOperationException("Không thể cập nhật chứng nhận đã thu hồi.");
        EffectiveFrom = effectiveFrom;
        ExpiresAt = expiresAt;
    }
}
