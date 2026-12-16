using AgriTrace.Domain.Entities;
using Xunit;

namespace AgriTrace.Domain.Tests;

public class BatchSeasonTests
{
    [Fact]
    public void Constructor_KeepsSeasonId()
    {
        var b = new Batch(1, "B-1", 10m, 1, seasonId: 5);
        Assert.Equal(5, b.SeasonId);
    }

    [Fact]
    public void Constructor_DefaultsSeasonIdToNull()
    {
        Assert.Null(new Batch(1, "B-1", 10m, 1).SeasonId);
        Assert.Null(new Batch(7, 1, "B-1", 10m, 1, null, null, null, DateTime.UtcNow).SeasonId);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-3)]
    public void Constructor_RejectsNonPositiveSeasonId(int seasonId) =>
        Assert.Throws<ArgumentException>(() => new Batch(1, "B-1", 10m, 1, seasonId: seasonId));

    [Fact]
    public void Rehydrate_KeepsSeasonId()
    {
        var b = new Batch(7, 1, "B-1", 10m, 1, null, null, null, DateTime.UtcNow, 9);
        Assert.Equal(9, b.SeasonId);
    }
}
