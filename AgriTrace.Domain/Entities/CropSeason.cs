using AgriTrace.Domain.Common;

namespace AgriTrace.Domain.Entities;

public record CropSeasonDetails(string Name, string PlotName, string? PlotLocation, decimal AreaHectares, string? SeedSource,
    decimal? ExpectedYieldKg, DateTime StartDate, DateTime? ExpectedHarvestDate, string? Notes);

// Mùa vụ: một đợt canh tác một sản phẩm trên một lô đất của tổ chức FARM.
public class CropSeason
{
    public const int SeasonCodeMaxLength = 50;
    public const int NameMaxLength = 200;
    public const int PlotNameMaxLength = 200;
    public const int PlotLocationMaxLength = 500;
    public const int SeedSourceMaxLength = 300;
    public const int NotesMaxLength = 2000;
    public const decimal MaxAreaHectares = 100000m;
    public const decimal MaxYieldKg = 1000000000m;

    public int Id { get; private set; }
    public string SeasonCode { get; private set; }
    public string Name { get; private set; } = "";
    public int OrganizationId { get; private set; }
    public int ProductId { get; private set; }
    public string PlotName { get; private set; } = "";
    public string? PlotLocation { get; private set; }
    public decimal AreaHectares { get; private set; }
    public string? SeedSource { get; private set; }
    public decimal? ExpectedYieldKg { get; private set; }
    public DateTime StartDate { get; private set; }
    public DateTime? ExpectedHarvestDate { get; private set; }
    public DateTime? ActualHarvestDate { get; private set; }
    public decimal? ActualYieldKg { get; private set; }
    public string Status { get; private set; }
    public string? Notes { get; private set; }
    public int CreatedBy { get; private set; }
    public DateTime CreatedAt { get; private set; }
    public DateTime? UpdatedAt { get; private set; }

    // Tạo mới.
    public CropSeason(string seasonCode, int organizationId, int productId, CropSeasonDetails details, int createdBy)
    {
        if (organizationId <= 0) throw new ArgumentException("Tổ chức là bắt buộc.");
        if (productId <= 0) throw new ArgumentException("Sản phẩm là bắt buộc.");
        SeasonCode = Guard.Text(seasonCode, SeasonCodeMaxLength, "Mã mùa vụ");
        OrganizationId = organizationId;
        ProductId = productId;
        CreatedBy = createdBy;
        Status = SeasonStatuses.Planned;
        CreatedAt = DateTime.UtcNow;
        ApplyDetails(details);
    }

    // Dựng lại từ database.
    public CropSeason(int id, string seasonCode, int organizationId, int productId, CropSeasonDetails details,
        DateTime? actualHarvestDate, decimal? actualYieldKg, string status, int createdBy, DateTime createdAt, DateTime? updatedAt)
    {
        Id = id;
        SeasonCode = seasonCode;
        OrganizationId = organizationId;
        ProductId = productId;
        Name = details.Name;
        PlotName = details.PlotName;
        PlotLocation = details.PlotLocation;
        AreaHectares = details.AreaHectares;
        SeedSource = details.SeedSource;
        ExpectedYieldKg = details.ExpectedYieldKg;
        StartDate = details.StartDate;
        ExpectedHarvestDate = details.ExpectedHarvestDate;
        Notes = details.Notes;
        ActualHarvestDate = actualHarvestDate;
        ActualYieldKg = actualYieldKg;
        Status = status;
        CreatedBy = createdBy;
        CreatedAt = createdAt;
        UpdatedAt = updatedAt;
    }

    public bool IsOpen => Status is SeasonStatuses.Planned or SeasonStatuses.Growing or SeasonStatuses.Harvested;

    public void UpdateDetails(CropSeasonDetails details)
    {
        if (Status is not (SeasonStatuses.Planned or SeasonStatuses.Growing))
            throw new ArgumentException("Chỉ sửa được mùa vụ đang lên kế hoạch hoặc đang canh tác.");
        if (Status == SeasonStatuses.Growing && details.StartDate.Date != StartDate.Date)
            throw new ArgumentException("Không thể đổi ngày bắt đầu khi mùa vụ đã vào canh tác.");
        ApplyDetails(details);
        UpdatedAt = DateTime.UtcNow;
    }

    // safeHarvestDate: ngày sớm nhất được thu hoạch sau thời gian cách ly thuốc BVTV.
    public void ChangeStatus(string status, DateTime? actualHarvestDate, decimal? actualYieldKg, DateTime? safeHarvestDate)
    {
        var next = Guard.Choice(status, SeasonStatuses.All, "Trạng thái mùa vụ");
        var allowed = Status switch
        {
            SeasonStatuses.Planned => new[] { SeasonStatuses.Growing, SeasonStatuses.Cancelled },
            SeasonStatuses.Growing => new[] { SeasonStatuses.Harvested, SeasonStatuses.Cancelled },
            SeasonStatuses.Harvested => new[] { SeasonStatuses.Closed },
            _ => Array.Empty<string>(),
        };
        if (!allowed.Contains(next)) throw new ArgumentException($"Không thể chuyển mùa vụ từ {Status} sang {next}.");

        if (next == SeasonStatuses.Harvested)
        {
            var date = (actualHarvestDate ?? DateTime.UtcNow).Date;
            if (date < StartDate.Date) throw new ArgumentException("Ngày thu hoạch không được trước ngày bắt đầu mùa vụ.");
            if (safeHarvestDate.HasValue && date < safeHarvestDate.Value.Date)
                throw new ArgumentException($"Chưa hết thời gian cách ly thuốc BVTV: chỉ được thu hoạch từ ngày {safeHarvestDate.Value:dd/MM/yyyy}.");
            if (actualYieldKg is null) throw new ArgumentException("Sản lượng thực tế là bắt buộc khi hoàn thành thu hoạch.");
            var yieldKg = Math.Round(actualYieldKg.Value, 2);
            if (yieldKg <= 0 || yieldKg > MaxYieldKg)
                throw new ArgumentException($"Sản lượng thực tế phải lớn hơn 0 và không vượt {MaxYieldKg} kg.");
            ActualHarvestDate = date;
            ActualYieldKg = yieldKg;
        }

        Status = next;
        UpdatedAt = DateTime.UtcNow;
    }

    public SeasonLog AddLog(string activityType, DateTime activityDate, string description, SeasonLogMaterial? material,
        int? preHarvestIntervalDays, string? imageUrl, int createdBy)
    {
        if (Status == SeasonStatuses.Planned)
            throw new ArgumentException("Mùa vụ đang ở trạng thái Lên kế hoạch, hãy chuyển sang Đang canh tác trước khi ghi nhật ký.");
        if (!IsOpen)
            throw new ArgumentException("Mùa vụ đã đóng hoặc đã hủy, không thể ghi nhật ký.");
        return new SeasonLog(Id, activityType, activityDate, description, material, preHarvestIntervalDays, imageUrl, createdBy);
    }

    private void ApplyDetails(CropSeasonDetails d)
    {
        if (d is null) throw new ArgumentException("Thông tin mùa vụ là bắt buộc.");
        if (d.AreaHectares <= 0 || d.AreaHectares > MaxAreaHectares)
            throw new ArgumentException($"Diện tích phải lớn hơn 0 và không vượt {MaxAreaHectares} ha.");
        if (d.ExpectedYieldKg is <= 0 or > MaxYieldKg) throw new ArgumentException("Sản lượng dự kiến không hợp lệ.");
        if (d.StartDate == default) throw new ArgumentException("Ngày bắt đầu là bắt buộc.");
        if (d.ExpectedHarvestDate.HasValue && d.ExpectedHarvestDate.Value.Date < d.StartDate.Date)
            throw new ArgumentException("Ngày thu hoạch dự kiến không được trước ngày bắt đầu.");

        Name = Guard.Text(d.Name, NameMaxLength, "Tên mùa vụ");
        PlotName = Guard.Text(d.PlotName, PlotNameMaxLength, "Tên lô đất");
        PlotLocation = Guard.Optional(d.PlotLocation, PlotLocationMaxLength, "Vị trí lô đất");
        SeedSource = Guard.Optional(d.SeedSource, SeedSourceMaxLength, "Nguồn giống");
        Notes = Guard.Optional(d.Notes, NotesMaxLength, "Ghi chú");
        AreaHectares = Math.Round(d.AreaHectares, 2);
        ExpectedYieldKg = d.ExpectedYieldKg.HasValue ? Math.Round(d.ExpectedYieldKg.Value, 2) : null;
        StartDate = d.StartDate.Date;
        ExpectedHarvestDate = d.ExpectedHarvestDate?.Date;
    }
}
