namespace AgriTrace.Domain.Common;

public static class Roles
{
    public const string Admin = "ADMIN";
    public const string OrgAdmin = "ORGADMIN";
    public const string Farmer = "FARMER";
    public const string Operator = "OPERATOR";
    public const string Inspector = "INSPECTOR";

    public static readonly string[] All = { Admin, OrgAdmin, Farmer, Operator, Inspector };
}

public static class OrganizationTypes
{
    public const string Farm = "FARM";
    public const string Processor = "PROCESSOR";
    public const string Distributor = "DISTRIBUTOR";
    public const string Retailer = "RETAILER";

    public static readonly string[] All = { Farm, Processor, Distributor, Retailer };
}

public static class OrganizationStatuses
{
    public const string Active = "ACTIVE";
    public const string Inactive = "INACTIVE";
    public const string Suspended = "SUSPENDED";

    public static readonly string[] All = { Active, Inactive, Suspended };
}

// Kiểm tra dữ liệu đầu vào cho entity; sai thì ném ArgumentException (GlobalExceptionHandler trả 400).
internal static class Guard
{
    public static string Text(string? value, int max, string label)
    {
        var v = value?.Trim() ?? "";
        if (v.Length == 0) throw new ArgumentException($"{label} là bắt buộc.");
        if (v.Length > max) throw new ArgumentException($"{label} tối đa {max} ký tự.");
        return v;
    }

    public static string? Optional(string? value, int max, string label)
    {
        var v = value?.Trim();
        if (string.IsNullOrEmpty(v)) return null;
        if (v.Length > max) throw new ArgumentException($"{label} tối đa {max} ký tự.");
        return v;
    }

    public static string Choice(string? value, string[] allowed, string label)
    {
        var v = value?.Trim().ToUpperInvariant() ?? "";
        if (!allowed.Contains(v)) throw new ArgumentException($"{label} không hợp lệ.");
        return v;
    }
}
