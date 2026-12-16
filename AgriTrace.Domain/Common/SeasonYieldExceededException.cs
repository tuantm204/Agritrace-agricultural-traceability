namespace AgriTrace.Domain.Common;

public sealed class SeasonYieldExceededException(decimal allocated, decimal requested, decimal yieldKg)
    : ArgumentException($"Tổng số lượng lô ({allocated + requested:0.##} kg) vượt sản lượng thực tế của mùa vụ ({yieldKg:0.##} kg). Còn lại {Math.Max(0, yieldKg - allocated):0.##} kg.")
{
    public decimal Allocated { get; } = allocated;
    public decimal Requested { get; } = requested;
    public decimal YieldKg { get; } = yieldKg;
}
