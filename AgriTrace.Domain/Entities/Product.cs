using AgriTrace.Domain.Common;

namespace AgriTrace.Domain.Entities;

public record ProductDetails(string? ProductCode, string? Variety, int? ShelfLifeDays, string? StorageCondition, string? Description);

public class Product
{
    public const int ProductCodeMaxLength = 50;
    public const int VarietyMaxLength = 100;
    public const int StorageConditionMaxLength = 500;
    public const int DescriptionMaxLength = 2000;
    public const int ImageUrlMaxLength = 500;
    public const int ShelfLifeMaxDays = 3650;

    public int Id { get; private set; }
    public string Name { get; private set; }
    public string? Category { get; private set; }
    public string? Unit { get; private set; }
    public int OrganizationId { get; private set; }
    public string? ProductCode { get; private set; }
    public string? Variety { get; private set; }
    public int? ShelfLifeDays { get; private set; }
    public string? StorageCondition { get; private set; }
    public string? Description { get; private set; }
    public string? ImageUrl { get; private set; }

    // Tạo mới: bắt buộc đủ mã, giống, hạn sử dụng, điều kiện bảo quản, mô tả.
    public Product(string name, string? category, string? unit, int organizationId, ProductDetails details)
    {
        Name = Guard.Text(name, 200, "Tên sản phẩm");
        Category = Guard.Optional(category, 100, "Loại sản phẩm");
        Unit = Guard.Optional(unit, 50, "Đơn vị");
        OrganizationId = organizationId;
        SetDetails(details, required: true);
    }

    // Dựng lại từ database.
    public Product(int id, string name, string? category, string? unit, int organizationId,
        ProductDetails? details = null, string? imageUrl = null)
    {
        Id = id;
        Name = name;
        Category = category;
        Unit = unit;
        OrganizationId = organizationId;
        ProductCode = details?.ProductCode;
        Variety = details?.Variety;
        ShelfLifeDays = details?.ShelfLifeDays;
        StorageCondition = details?.StorageCondition;
        Description = details?.Description;
        ImageUrl = imageUrl;
    }

    // Ghi đè toàn bộ thông tin chi tiết; trường rỗng = xóa.
    public void Update(string name, string? category, string? unit, ProductDetails? details)
    {
        Name = Guard.Text(name, 200, "Tên sản phẩm");
        Category = Guard.Optional(category, 100, "Loại sản phẩm");
        Unit = Guard.Optional(unit, 50, "Đơn vị");
        SetDetails(details, required: false);
    }

    public void SetImage(string? imageUrl) => ImageUrl = Guard.Optional(imageUrl, ImageUrlMaxLength, "Ảnh sản phẩm");

    private void SetDetails(ProductDetails? d, bool required)
    {
        ProductCode = NormalizeCode(d?.ProductCode, required);
        Variety = Field(d?.Variety, VarietyMaxLength, "Giống/chủng loại", required);
        StorageCondition = Field(d?.StorageCondition, StorageConditionMaxLength, "Điều kiện bảo quản", required);
        Description = Field(d?.Description, DescriptionMaxLength, "Mô tả", required);

        var days = d?.ShelfLifeDays;
        if (days is null && required) throw new ArgumentException("Hạn sử dụng (ngày) là bắt buộc.");
        if (days is < 1 or > ShelfLifeMaxDays)
            throw new ArgumentException($"Hạn sử dụng phải từ 1 đến {ShelfLifeMaxDays} ngày.");
        ShelfLifeDays = days;
    }

    private static string? Field(string? value, int max, string label, bool required) =>
        required ? Guard.Text(value, max, label) : Guard.Optional(value, max, label);

    private static string? NormalizeCode(string? code, bool required)
    {
        var v = Field(code, ProductCodeMaxLength, "Mã sản phẩm", required)?.ToUpperInvariant();
        if (v is not null && !v.All(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_'))
            throw new ArgumentException("Mã sản phẩm chỉ gồm chữ không dấu, số, '-' hoặc '_'.");
        return v;
    }
}
