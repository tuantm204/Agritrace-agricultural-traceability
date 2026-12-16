using AgriTrace.Domain.Entities;

namespace AgriTrace.Domain.Tests;

public class FarmAggregateTests
{
    [Theory]
    [InlineData("", "Sơn La")]
    [InlineData("Farm", " ")]
    public void Constructor_RequiresNameAndLocation(string name, string location) =>
        Assert.Throws<ArgumentException>(() => new Farm(name, location));

    [Fact]
    public void Constructor_GeneratesIdAndCreatedAt()
    {
        var farm = new Farm("Nông trại", "Sơn La");
        Assert.NotEqual(Guid.Empty, farm.Id);
        Assert.Null(farm.UpdatedAt);
        Assert.True(farm.CreatedAt <= DateTime.UtcNow);
    }

    [Fact]
    public void AddCrop_AddsChildWithFarmId_AndMarksUpdated()
    {
        var farm = new Farm("Nông trại", "Sơn La");
        var crop = farm.AddCrop("Cà chua", 2.5m);
        Assert.Single(farm.Crops);
        Assert.Equal(farm.Id, crop.FarmId);
        Assert.NotNull(farm.UpdatedAt);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    public void AddCrop_RejectsNonPositiveArea(double area)
    {
        var farm = new Farm("Nông trại", "Sơn La");
        Assert.Throws<ArgumentException>(() => farm.AddCrop("Cà chua", (decimal)area));
        Assert.Empty(farm.Crops);
    }

    [Fact]
    public void UpdateDetails_ValidatesAndMarksUpdated()
    {
        var farm = new Farm("A", "B");
        farm.UpdateDetails("C", "D");
        Assert.Equal("C", farm.Name);
        Assert.NotNull(farm.UpdatedAt);
        Assert.Throws<ArgumentException>(() => farm.UpdateDetails("", "D"));
    }
}

public class BatchTests
{
    [Theory]
    [InlineData(0, 10)]
    [InlineData(1, 0)]
    [InlineData(1, -5)]
    public void Constructor_RejectsInvalidProductOrQuantity(int productId, double qty) =>
        Assert.Throws<ArgumentException>(() => new Batch(productId, "B-1", (decimal)qty, 1));

    [Fact]
    public void Constructor_RoundsQuantity_AndTrimsCode()
    {
        var b = new Batch(1, "  B-1 ", 10.456m, 1);
        Assert.Equal(10.46m, b.Quantity);
        Assert.Equal("B-1", b.BatchCode);
    }

    [Fact]
    public void ReduceQuantity_SubtractsWithinBounds()
    {
        var b = new Batch(1, "B-1", 100m, 1);
        b.ReduceQuantity(30.5m);
        Assert.Equal(69.5m, b.Quantity);
        Assert.Throws<ArgumentException>(() => b.ReduceQuantity(0));
        Assert.Throws<ArgumentException>(() => b.ReduceQuantity(70m));
    }
}

public class InspectionAndRecallTests
{
    [Fact]
    public void Inspection_NormalizesResult()
    {
        var i = new Inspection(1, 2, " pass ", "  ");
        Assert.Equal("PASS", i.Result);
        Assert.Null(i.Notes);
    }

    [Fact]
    public void Inspection_RejectsUnknownResult() =>
        Assert.Throws<ArgumentException>(() => new Inspection(1, 2, "OK", null));

    [Fact]
    public void Recall_StartsOpen_AndResolvesOnce()
    {
        var r = new Recall(1, "Dư lượng hóa chất", "high", 1);
        Assert.Equal("OPEN", r.Status);
        Assert.Equal("HIGH", r.Severity);
        var now = DateTime.UtcNow;
        r.Resolve(now);
        Assert.Equal("RESOLVED", r.Status);
        Assert.Equal(now, r.ResolvedAt);
        Assert.Throws<InvalidOperationException>(() => r.Resolve(now));
    }

    [Fact]
    public void Recall_RejectsInvalidSeverity() =>
        Assert.Throws<ArgumentException>(() => new Recall(1, "Lý do", "URGENT", 1));
}
