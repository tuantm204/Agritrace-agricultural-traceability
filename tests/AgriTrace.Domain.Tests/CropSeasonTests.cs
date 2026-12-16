using AgriTrace.Domain.Common;
using AgriTrace.Domain.Entities;
using Xunit;

namespace AgriTrace.Domain.Tests;

public class CropSeasonTests
{
    private static readonly DateTime Today = DateTime.UtcNow.Date;
    private static readonly DateTime Start = Today.AddDays(-30);

    private static CropSeasonDetails Details(DateTime? start = null, DateTime? expectedHarvest = null, decimal area = 1.5m,
        decimal? expectedYield = 1000m, string name = "Vụ đông", string plot = "Lô A") =>
        new(name, plot, null, area, null, expectedYield, start ?? Start, expectedHarvest, null);

    private static CropSeason NewSeason(CropSeasonDetails? d = null) => new("SS-2026-0001", 1, 1, d ?? Details(), 1);

    private static CropSeason Existing(string status) =>
        new(10, "SS-2026-0010", 1, 1, Details(), null, null, status, 1, DateTime.UtcNow.AddDays(-30), null);

    // ---------- Tạo mới ----------

    [Fact]
    public void New_StartsPlannedAndNormalizesValues()
    {
        var s = NewSeason(new CropSeasonDetails("  Vụ đông  ", " Lô A ", "  ", 1.256m, null, 999.999m,
            Start.AddHours(15), Start.AddDays(60).AddHours(3), null));

        Assert.Equal(SeasonStatuses.Planned, s.Status);
        Assert.Equal("Vụ đông", s.Name);
        Assert.Equal("Lô A", s.PlotName);
        Assert.Null(s.PlotLocation);
        Assert.Equal(1.26m, s.AreaHectares);
        Assert.Equal(1000.00m, s.ExpectedYieldKg);
        Assert.Equal(Start, s.StartDate);
        Assert.Equal(Start.AddDays(60), s.ExpectedHarvestDate);
        Assert.True(s.IsOpen);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(-1)]
    [InlineData(100001)]
    public void New_RejectsInvalidArea(double area) =>
        Assert.Throws<ArgumentException>(() => NewSeason(Details(area: (decimal)area)));

    [Fact]
    public void New_RejectsNonPositiveExpectedYield() =>
        Assert.Throws<ArgumentException>(() => NewSeason(Details(expectedYield: 0m)));

    [Fact]
    public void New_RejectsExpectedHarvestBeforeStart() =>
        Assert.Throws<ArgumentException>(() => NewSeason(Details(expectedHarvest: Start.AddDays(-1))));

    [Fact]
    public void New_RejectsMissingStartDate() =>
        Assert.Throws<ArgumentException>(() => NewSeason(Details(start: default(DateTime))));

    [Theory]
    [InlineData("", "Lô A")]
    [InlineData("Vụ đông", "   ")]
    public void New_RejectsBlankNameOrPlot(string name, string plot) =>
        Assert.Throws<ArgumentException>(() => NewSeason(Details(name: name, plot: plot)));

    [Theory]
    [InlineData(0, 1)]
    [InlineData(1, 0)]
    public void New_RejectsMissingOrganizationOrProduct(int orgId, int productId) =>
        Assert.Throws<ArgumentException>(() => new CropSeason("SS-2026-0001", orgId, productId, Details(), 1));

    // ---------- ChangeStatus ----------

    [Theory]
    [InlineData("PLANNED", "GROWING")]
    [InlineData("PLANNED", "CANCELLED")]
    [InlineData("GROWING", "CANCELLED")]
    [InlineData("HARVESTED", "CLOSED")]
    public void ChangeStatus_AllowsValidTransitions(string from, string to)
    {
        var s = Existing(from);
        s.ChangeStatus(to, null, null, null);
        Assert.Equal(to, s.Status);
        Assert.NotNull(s.UpdatedAt);
    }

    [Theory]
    [InlineData("PLANNED", "PLANNED")]
    [InlineData("PLANNED", "HARVESTED")]
    [InlineData("PLANNED", "CLOSED")]
    [InlineData("GROWING", "PLANNED")]
    [InlineData("GROWING", "CLOSED")]
    [InlineData("HARVESTED", "GROWING")]
    [InlineData("HARVESTED", "CANCELLED")]
    [InlineData("CLOSED", "CANCELLED")]
    [InlineData("CANCELLED", "PLANNED")]
    public void ChangeStatus_RejectsInvalidTransitions(string from, string to)
    {
        var s = Existing(from);
        Assert.Throws<ArgumentException>(() => s.ChangeStatus(to, Today, null, null));
        Assert.Equal(from, s.Status);
    }

    [Fact]
    public void ChangeStatus_RejectsUnknownStatus() =>
        Assert.Throws<ArgumentException>(() => Existing(SeasonStatuses.Planned).ChangeStatus("DONE", null, null, null));

    [Fact]
    public void ChangeStatus_IsCaseInsensitive()
    {
        var s = Existing(SeasonStatuses.Planned);
        s.ChangeStatus(" growing ", null, null, null);
        Assert.Equal(SeasonStatuses.Growing, s.Status);
    }

    [Fact]
    public void Harvest_StoresDateOnlyAndRoundedYield()
    {
        var s = Existing(SeasonStatuses.Growing);
        s.ChangeStatus(SeasonStatuses.Harvested, Today.AddDays(-1).AddHours(10), 1234.567m, null);

        Assert.Equal(SeasonStatuses.Harvested, s.Status);
        Assert.Equal(Today.AddDays(-1), s.ActualHarvestDate);
        Assert.Equal(1234.57m, s.ActualYieldKg);
        Assert.True(s.IsOpen);
    }

    [Fact]
    public void Harvest_DefaultsDateToToday()
    {
        var s = Existing(SeasonStatuses.Growing);
        s.ChangeStatus(SeasonStatuses.Harvested, null, 500m, null);
        Assert.Equal(Today, s.ActualHarvestDate);
        Assert.Equal(500m, s.ActualYieldKg);
    }

    [Fact]
    public void Harvest_RequiresActualYield()
    {
        var s = Existing(SeasonStatuses.Growing);
        var ex = Assert.Throws<ArgumentException>(() => s.ChangeStatus(SeasonStatuses.Harvested, Today, null, null));
        Assert.Contains("bắt buộc", ex.Message);
        Assert.Equal(SeasonStatuses.Growing, s.Status);
        Assert.Null(s.ActualHarvestDate);
    }

    [Fact]
    public void Harvest_RejectsDateBeforeStart() =>
        Assert.Throws<ArgumentException>(() =>
            Existing(SeasonStatuses.Growing).ChangeStatus(SeasonStatuses.Harvested, Start.AddDays(-1), null, null));

    [Fact]
    public void Harvest_AllowsDateAfterToday()
    {
        var s = Existing(SeasonStatuses.Growing);
        s.ChangeStatus(SeasonStatuses.Harvested, Today.AddDays(1), 500m, null);
        Assert.Equal(SeasonStatuses.Harvested, s.Status);
    }

    [Fact]
    public void Harvest_RejectsDateBeforeSafeHarvestDate()
    {
        var s = Existing(SeasonStatuses.Growing);
        var ex = Assert.Throws<ArgumentException>(() =>
            s.ChangeStatus(SeasonStatuses.Harvested, Today.AddDays(-2), null, Today.AddDays(-1)));
        Assert.Contains("cách ly", ex.Message);
        Assert.Equal(SeasonStatuses.Growing, s.Status);
    }

    [Fact]
    public void Harvest_AllowsDateOnSafeHarvestDate()
    {
        var s = Existing(SeasonStatuses.Growing);
        s.ChangeStatus(SeasonStatuses.Harvested, Today.AddDays(-1), 500m, Today.AddDays(-1).AddHours(12));
        Assert.Equal(SeasonStatuses.Harvested, s.Status);
    }

    [Theory]
    [InlineData(-1)]
    [InlineData(0)]
    [InlineData(0.001)]
    [InlineData(1000000001)]
    public void Harvest_RejectsInvalidYield(double yield) =>
        Assert.Throws<ArgumentException>(() =>
            Existing(SeasonStatuses.Growing).ChangeStatus(SeasonStatuses.Harvested, Today, (decimal)yield, null));

    [Fact]
    public void ClosedAndCancelled_AreNotOpen()
    {
        Assert.False(Existing(SeasonStatuses.Closed).IsOpen);
        Assert.False(Existing(SeasonStatuses.Cancelled).IsOpen);
    }

    // ---------- UpdateDetails ----------

    [Fact]
    public void UpdateDetails_WhenPlanned_UpdatesFieldsIncludingStartDate()
    {
        var s = Existing(SeasonStatuses.Planned);
        s.UpdateDetails(Details(start: Start.AddDays(2), name: "Vụ xuân", area: 3m));

        Assert.Equal("Vụ xuân", s.Name);
        Assert.Equal(3m, s.AreaHectares);
        Assert.Equal(Start.AddDays(2), s.StartDate);
        Assert.NotNull(s.UpdatedAt);
    }

    [Fact]
    public void UpdateDetails_WhenGrowing_AllowsSameStartDate()
    {
        var s = Existing(SeasonStatuses.Growing);
        s.UpdateDetails(Details(start: Start.AddHours(8), plot: "Lô B"));
        Assert.Equal("Lô B", s.PlotName);
    }

    [Fact]
    public void UpdateDetails_WhenGrowing_RejectsStartDateChange() =>
        Assert.Throws<ArgumentException>(() => Existing(SeasonStatuses.Growing).UpdateDetails(Details(start: Start.AddDays(1))));

    [Theory]
    [InlineData("HARVESTED")]
    [InlineData("CLOSED")]
    [InlineData("CANCELLED")]
    public void UpdateDetails_RejectsWhenNotEditable(string status) =>
        Assert.Throws<ArgumentException>(() => Existing(status).UpdateDetails(Details()));

    [Fact]
    public void UpdateDetails_ValidatesDetails()
    {
        var s = Existing(SeasonStatuses.Planned);
        Assert.Throws<ArgumentException>(() => s.UpdateDetails(Details(area: 0m)));
        Assert.Equal(1.5m, s.AreaHectares);
    }

    // ---------- AddLog / SeasonLog ----------

    private static readonly DateTime LogDate = Today.AddDays(-5);

    private static SeasonLog AddLog(CropSeason s, string type, SeasonLogMaterial? material = null, int? phi = null,
        DateTime? date = null, string description = "Ghi chép") =>
        s.AddLog(type, date ?? LogDate, description, material, phi, null, 1);

    [Fact]
    public void AddLog_CreatesLogForSeason()
    {
        var log = AddLog(Existing(SeasonStatuses.Growing), " watering ", date: LogDate.AddHours(9));

        Assert.Equal(10, log.SeasonId);
        Assert.Equal(SeasonActivityTypes.Watering, log.ActivityType);
        Assert.Equal(LogDate, log.ActivityDate);
        Assert.Null(log.SafeHarvestDate);
    }

    [Theory]
    [InlineData("GROWING")]
    [InlineData("HARVESTED")]
    public void AddLog_AllowedWhileGrowingOrHarvested(string status) =>
        Assert.NotNull(AddLog(Existing(status), SeasonActivityTypes.Other));

    [Theory]
    [InlineData("PLANNED")]
    [InlineData("CLOSED")]
    [InlineData("CANCELLED")]
    public void AddLog_RejectedWhenPlannedClosedOrCancelled(string status) =>
        Assert.Throws<ArgumentException>(() => AddLog(Existing(status), SeasonActivityTypes.Other));

    [Fact]
    public void AddLog_AllowsFlexibleActivityDate() =>
        Assert.NotNull(AddLog(Existing(SeasonStatuses.Growing), SeasonActivityTypes.Other, date: Start.AddDays(-1)));

    [Fact]
    public void AddLog_RequiresSavedSeason() =>
        Assert.Throws<ArgumentException>(() => AddLog(NewSeason(), SeasonActivityTypes.Other));

    [Theory]
    [InlineData("UNKNOWN", "Ghi chép")]
    [InlineData("OTHER", "   ")]
    public void SeasonLog_RejectsInvalidTypeOrBlankDescription(string type, string description) =>
        Assert.Throws<ArgumentException>(() => AddLog(Existing(SeasonStatuses.Growing), type, description: description));

    [Theory]
    [InlineData("FERTILIZING")]
    [InlineData("PEST_CONTROL")]
    public void SeasonLog_RequiresMaterialNameForFertilizingAndPestControl(string type) =>
        Assert.Throws<ArgumentException>(() => AddLog(Existing(SeasonStatuses.Growing), type, new SeasonLogMaterial(" ", null, null), phi: 7));

    [Theory]
    [InlineData(null)]
    [InlineData(-1)]
    [InlineData(366)]
    public void SeasonLog_PestControlRequiresValidPreHarvestInterval(int? phi) =>
        Assert.Throws<ArgumentException>(() =>
            AddLog(Existing(SeasonStatuses.Growing), SeasonActivityTypes.PestControl, new SeasonLogMaterial("Thuốc X", null, null), phi));

    [Fact]
    public void SeasonLog_RejectsPreHarvestIntervalForOtherActivities() =>
        Assert.Throws<ArgumentException>(() =>
            AddLog(Existing(SeasonStatuses.Growing), SeasonActivityTypes.Fertilizing, new SeasonLogMaterial("NPK", null, null), phi: 3));

    [Theory]
    [InlineData(0)]
    [InlineData(-2)]
    public void SeasonLog_RejectsNonPositiveMaterialQuantity(double qty) =>
        Assert.Throws<ArgumentException>(() =>
            AddLog(Existing(SeasonStatuses.Growing), SeasonActivityTypes.Fertilizing, new SeasonLogMaterial("NPK", (decimal)qty, "kg")));

    [Fact]
    public void SeasonLog_RequiresUnitWhenQuantityGiven() =>
        Assert.Throws<ArgumentException>(() =>
            AddLog(Existing(SeasonStatuses.Growing), SeasonActivityTypes.Fertilizing, new SeasonLogMaterial("NPK", 5m, " ")));

    [Fact]
    public void SeasonLog_PestControl_ComputesSafeHarvestDateAndRoundsQuantity()
    {
        var log = AddLog(Existing(SeasonStatuses.Growing), SeasonActivityTypes.PestControl,
            new SeasonLogMaterial(" Thuốc X ", 1.23456m, " lít "), phi: 0);

        Assert.Equal("Thuốc X", log.MaterialName);
        Assert.Equal(1.235m, log.MaterialQuantity);
        Assert.Equal("lít", log.MaterialUnit);
        Assert.Equal(LogDate, log.SafeHarvestDate);
    }

    [Fact]
    public void SeasonLog_Rehydrated_ComputesSafeHarvestDate()
    {
        var log = new SeasonLog(1, 10, SeasonActivityTypes.PestControl, new DateTime(2026, 12, 9), "Phun", "Thuốc X", null, null,
            7, null, 1, DateTime.UtcNow);
        Assert.Equal(new DateTime(2026, 12, 16), log.SafeHarvestDate);
    }
}
