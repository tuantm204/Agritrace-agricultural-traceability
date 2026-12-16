using AgriTrace.Domain.Common;

namespace AgriTrace.Domain.Entities;

public record SeasonLogMaterial(string? Name, decimal? Quantity, string? Unit);

// Nhật ký canh tác: ghi một lần, không sửa/xóa để bảo toàn truy xuất.
public class SeasonLog
{
    public const int DescriptionMaxLength = 2000;
    public const int MaterialNameMaxLength = 200;
    public const int MaterialUnitMaxLength = 50;
    public const int ImageUrlMaxLength = 500;
    public const int MaxPreHarvestIntervalDays = 365;

    public int Id { get; private set; }
    public int SeasonId { get; private set; }
    public string ActivityType { get; private set; }
    public DateTime ActivityDate { get; private set; }
    public string Description { get; private set; }
    public string? MaterialName { get; private set; }
    public decimal? MaterialQuantity { get; private set; }
    public string? MaterialUnit { get; private set; }
    public int? PreHarvestIntervalDays { get; private set; }
    public string? ImageUrl { get; private set; }
    public int CreatedBy { get; private set; }
    public DateTime CreatedAt { get; private set; }

    public DateTime? SafeHarvestDate => PreHarvestIntervalDays.HasValue ? ActivityDate.Date.AddDays(PreHarvestIntervalDays.Value) : null;

    // Tạo mới: chỉ qua CropSeason.AddLog.
    internal SeasonLog(int seasonId, string activityType, DateTime activityDate, string description, SeasonLogMaterial? material,
        int? preHarvestIntervalDays, string? imageUrl, int createdBy)
    {
        if (seasonId <= 0) throw new ArgumentException("Mùa vụ là bắt buộc.");
        SeasonId = seasonId;
        ActivityType = Guard.Choice(activityType, SeasonActivityTypes.All, "Loại hoạt động");
        ActivityDate = activityDate.Date;
        Description = Guard.Text(description, DescriptionMaxLength, "Mô tả hoạt động");

        MaterialName = Guard.Optional(material?.Name, MaterialNameMaxLength, "Tên vật tư");
        MaterialUnit = Guard.Optional(material?.Unit, MaterialUnitMaxLength, "Đơn vị vật tư");
        if (material?.Quantity is <= 0) throw new ArgumentException("Lượng vật tư phải lớn hơn 0.");
        MaterialQuantity = material?.Quantity is decimal q ? Math.Round(q, 3) : null;
        if (MaterialQuantity.HasValue && MaterialUnit is null) throw new ArgumentException("Phải nhập đơn vị khi có lượng vật tư.");
        if (ActivityType is SeasonActivityTypes.Fertilizing or SeasonActivityTypes.PestControl && MaterialName is null)
            throw new ArgumentException("Bón phân / phun thuốc phải ghi tên vật tư sử dụng.");

        if (ActivityType == SeasonActivityTypes.PestControl)
        {
            if (preHarvestIntervalDays is null or < 0 or > MaxPreHarvestIntervalDays)
                throw new ArgumentException($"Phun thuốc BVTV phải ghi thời gian cách ly (0–{MaxPreHarvestIntervalDays} ngày).");
        }
        else if (preHarvestIntervalDays.HasValue)
            throw new ArgumentException("Thời gian cách ly chỉ áp dụng cho hoạt động phun thuốc BVTV.");
        PreHarvestIntervalDays = preHarvestIntervalDays;

        ImageUrl = Guard.Optional(imageUrl, ImageUrlMaxLength, "Ảnh");
        CreatedBy = createdBy;
        CreatedAt = DateTime.UtcNow;
    }

    // Dựng lại từ database.
    public SeasonLog(int id, int seasonId, string activityType, DateTime activityDate, string description, string? materialName,
        decimal? materialQuantity, string? materialUnit, int? preHarvestIntervalDays, string? imageUrl, int createdBy, DateTime createdAt)
    {
        Id = id;
        SeasonId = seasonId;
        ActivityType = activityType;
        ActivityDate = activityDate;
        Description = description;
        MaterialName = materialName;
        MaterialQuantity = materialQuantity;
        MaterialUnit = materialUnit;
        PreHarvestIntervalDays = preHarvestIntervalDays;
        ImageUrl = imageUrl;
        CreatedBy = createdBy;
        CreatedAt = createdAt;
    }
}
