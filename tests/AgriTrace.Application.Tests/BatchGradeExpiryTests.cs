using AgriTrace.Application.Abstractions;
using AgriTrace.Application.Features.Batches;
using AgriTrace.Domain.Common;
using AgriTrace.Domain.Entities;
using AgriTrace.Domain.Interfaces;
using NSubstitute;
using Xunit;

namespace AgriTrace.Application.Tests.Batches;

public class BatchGradeExpiryTests
{
    private readonly IBatchRepository _batches = Substitute.For<IBatchRepository>();
    private readonly IProductRepository _products = Substitute.For<IProductRepository>();
    private readonly ICropSeasonRepository _seasons = Substitute.For<ICropSeasonRepository>();
    private readonly ICurrentUser _current = Substitute.For<ICurrentUser>();

    public BatchGradeExpiryTests()
    {
        _current.Role.Returns(Roles.Farmer);
        _current.OrganizationId.Returns(1);
        _current.UserId.Returns(1);
        _batches.AddAsync(Arg.Any<Batch>(), Arg.Any<CancellationToken>()).Returns(ci => ci.Arg<Batch>());
        _products.GetByIdAsync(1, Arg.Any<CancellationToken>()).Returns(new Product(1, "Cà chua", "Rau củ", "thùng", 1));
        _seasons.GetByIdAsync(3, Arg.Any<CancellationToken>()).Returns(new CropSeason(3, "SS-2026-0003", 1, 1,
            new CropSeasonDetails("Vụ cà chua", "Lô A", null, 1m, null, null, new DateTime(2026, 11, 1), null, null),
            new DateTime(2026, 12, 9), 1000m, SeasonStatuses.Harvested, 1, DateTime.UtcNow, null));
    }

    private Task Create(string? grade, DateTime? expiry) =>
        new CreateBatchHandler(_batches, _products, _current, _seasons).Handle(new CreateBatchCommand(1, 10m, 3, grade, expiry), default);

    [Fact]
    public async Task SavesNormalizedGradeAndExpiryDate()
    {
        await Create(" export ", new DateTime(2027, 1, 15, 10, 30, 0));
        await _batches.Received(1).AddAsync(Arg.Is<Batch>(b => b.QualityGrade == QualityGrades.Export && b.ExpiryDate == new DateTime(2027, 1, 15)), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task AllowsMissingGradeAndExpiry()
    {
        await Create(null, null);
        await _batches.Received(1).AddAsync(Arg.Is<Batch>(b => b.QualityGrade == null && b.ExpiryDate == null), Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task RejectsUnknownGrade()
    {
        var ex = await Assert.ThrowsAsync<ArgumentException>(() => Create("GRADE_9", null));
        Assert.Contains("Hạng chất lượng", ex.Message);
        await _batches.DidNotReceiveWithAnyArgs().AddAsync(default!, default);
    }

    [Fact]
    public async Task RejectsExpiryBeforeHarvestDate()
    {
        var ex = await Assert.ThrowsAsync<ArgumentException>(() => Create(QualityGrades.Grade1, new DateTime(2026, 12, 8)));
        Assert.Contains("Hạn sử dụng", ex.Message);
        await _batches.DidNotReceiveWithAnyArgs().AddAsync(default!, default);
    }

    [Fact]
    public async Task AllowsExpiryOnHarvestDate()
    {
        await Create(QualityGrades.Grade2, new DateTime(2026, 12, 9));
        await _batches.ReceivedWithAnyArgs(1).AddAsync(default!, default);
    }
}
