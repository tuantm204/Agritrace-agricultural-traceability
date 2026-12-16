using AgriTrace.Domain.Common;

namespace AgriTrace.Domain.Entities;

public static class QualityGrades
{
    public const string Grade1 = "GRADE_1";
    public const string Grade2 = "GRADE_2";
    public const string Export = "EXPORT";
    public static readonly IReadOnlySet<string> All = new HashSet<string> { Grade1, Grade2, Export };

    public static string? Normalize(string? grade)
    {
        if (string.IsNullOrWhiteSpace(grade)) return null;
        var g = grade.Trim().ToUpperInvariant();
        return All.Contains(g) ? g : throw new ArgumentException("Hạng chất lượng không hợp lệ (GRADE_1, GRADE_2, EXPORT).");
    }

    public static int Rank(string? grade) => grade switch
    {
        Export => 3,
        Grade1 => 2,
        Grade2 => 1,
        _ => 0,
    };

    // Gộp nhiều lô khác hạng: hạ về hạng thấp nhất (EXPORT > GRADE_1 > GRADE_2); nếu có lô chưa phân hạng -> null.
    public static string? ResolveMerged(IEnumerable<string?> grades)
    {
        var list = grades.ToList();
        if (list.Count == 0 || list.Any(g => Rank(g) == 0)) return null;
        return list.MinBy(Rank);
    }
}

public class Batch
{
    public int Id { get; private set; }
    public int ProductId { get; private set; }
    public string BatchCode { get; private set; }
    public decimal Quantity { get; private set; }
    public int? CurrentOrganizationId { get; private set; }
    public int? ParentBatchId { get; private set; }
    public int? RootBatchId { get; private set; }
    public string? QrCode { get; private set; }
    public DateTime CreatedAt { get; private set; }
    public int? SeasonId { get; private set; }
    public string? QualityGrade { get; private set; }
    public DateTime? ExpiryDate { get; private set; }

    // Tạo mới.
    public Batch(int productId, string batchCode, decimal quantity, int? currentOrganizationId, int? parentBatchId = null, int? rootBatchId = null, int? seasonId = null,
        string? qualityGrade = null, DateTime? expiryDate = null)
    {
        QualityGrade = QualityGrades.Normalize(qualityGrade);
        ExpiryDate = expiryDate?.Date;
        if (productId <= 0) throw new ArgumentException("Sản phẩm là bắt buộc.");
        if (quantity <= 0) throw new ArgumentException("Số lượng phải lớn hơn 0.");
        ProductId = productId;
        BatchCode = Guard.Text(batchCode, 100, "Mã lô");
        Quantity = Math.Round(quantity, 2);
        CurrentOrganizationId = currentOrganizationId;
        ParentBatchId = parentBatchId;
        RootBatchId = rootBatchId;
        if (seasonId is <= 0) throw new ArgumentException("Mùa vụ không hợp lệ.");
        SeasonId = seasonId;
        CreatedAt = DateTime.UtcNow;
    }

    // Dựng lại từ database.
    public Batch(int id, int productId, string batchCode, decimal quantity, int? currentOrganizationId,
        int? parentBatchId, int? rootBatchId, string? qrCode, DateTime createdAt, int? seasonId = null,
        string? qualityGrade = null, DateTime? expiryDate = null)
    {
        QualityGrade = qualityGrade;
        ExpiryDate = expiryDate;
        Id = id;
        ProductId = productId;
        BatchCode = batchCode;
        Quantity = quantity;
        CurrentOrganizationId = currentOrganizationId;
        ParentBatchId = parentBatchId;
        RootBatchId = rootBatchId;
        QrCode = qrCode;
        CreatedAt = createdAt;
        SeasonId = seasonId;
    }

    public void AssignQrCode(string qrCode) => QrCode = Guard.Text(qrCode, 500, "Mã QR");

    public void ReduceQuantity(decimal quantity)
    {
        if (quantity <= 0 || quantity > Quantity) throw new ArgumentException("Số lượng xuất phải lớn hơn 0 và không vượt số lượng lô.");
        Quantity = Math.Round(Quantity - quantity, 2);
    }

    public void TransferTo(int targetOrganizationId)
    {
        if (targetOrganizationId <= 0) throw new ArgumentException("Tổ chức nhận là bắt buộc.");
        if (CurrentOrganizationId == targetOrganizationId) throw new ArgumentException("Lô hàng đã thuộc tổ chức này.");
        CurrentOrganizationId = targetOrganizationId;
    }
}
