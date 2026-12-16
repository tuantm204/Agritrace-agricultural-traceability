using AgriTrace.Application.Abstractions;
using AgriTrace.Application.Features.Batches;
using AgriTrace.Domain.Common;
using AgriTrace.Domain.Entities;
using AgriTrace.Domain.Interfaces;
using NSubstitute;
using Xunit;

namespace AgriTrace.Application.Tests.Batches;

public class BatchYieldLimitTests
{
    private readonly IBatchRepository _batches = Substitute.For<IBatchRepository>();
    private readonly IProductRepository _products = Substitute.For<IProductRepository>();
    private readonly ICropSeasonRepository _seasons = Substitute.For<ICropSeasonRepository>();
    private readonly ICurrentUser _current = Substitute.For<ICurrentUser>();

    public BatchYieldLimitTests()
    {
        _current.Role.Returns(Roles.Farmer);
        _current.OrganizationId.Returns(1);
        _current.UserId.Returns(1);
        _batches.AddAsync(Arg.Any<Batch>(), Arg.Any<CancellationToken>()).Returns(ci => ci.Arg<Batch>());
        _batches.AddWithinSeasonYieldAsync(Arg.Any<Batch>(), Arg.Any<decimal>(), Arg.Any<CancellationToken>()).Returns(ci => ci.Arg<Batch>());
    }

    private void Arrange(string? unit, decimal? yieldKg, decimal allocated)
    {
        _products.GetByIdAsync(1, Arg.Any<CancellationToken>()).Returns(new Product(1, "Cà chua", "Rau củ", unit, 1));
        _seasons.GetByIdAsync(3, Arg.Any<CancellationToken>()).Returns(new CropSeason(3, "SS-2026-0003", 1, 1,
            new CropSeasonDetails("Vụ cà chua", "Lô A", null, 1m, null, null, new DateTime(2026, 11, 1), null, null),
            new DateTime(2026, 12, 9), yieldKg, SeasonStatuses.Harvested, 1, DateTime.UtcNow, null));
        _batches.GetSeasonAllocatedQuantityAsync(3, Arg.Any<CancellationToken>()).Returns(allocated);
    }

    private Task Create(decimal quantity) =>
        new CreateBatchHandler(_batches, _products, _current, _seasons).Handle(new CreateBatchCommand(1, quantity, 3), default);

    [Fact]
    public async Task AllowsUpToRemainingYield()
    {
        Arrange("kg", 1000m, 600m);
        await Create(400m);
        await _batches.Received(1).AddWithinSeasonYieldAsync(Arg.Is<Batch>(b => b.SeasonId == 3 && b.Quantity == 400m), 1000m, Arg.Any<CancellationToken>());
        await _batches.DidNotReceiveWithAnyArgs().AddAsync(default!, default);
    }

    [Fact]
    public async Task RejectsOverRemainingYield_WithRemainingInMessage()
    {
        Arrange("kg", 1000m, 600m);
        var ex = await Assert.ThrowsAsync<SeasonYieldExceededException>(() => Create(400.01m));
        Assert.Contains("Còn lại 400 kg", ex.Message);
        await _batches.DidNotReceiveWithAnyArgs().AddAsync(default!, default);
        await _batches.DidNotReceiveWithAnyArgs().AddWithinSeasonYieldAsync(default!, default, default);
    }

    [Fact]
    public async Task Rejects_WhenActualYieldMissing()
    {
        Arrange("kg", null, 0m);
        var ex = await Assert.ThrowsAsync<ArgumentException>(() => Create(10m));
        Assert.Contains("sản lượng thực tế", ex.Message);
        await _batches.DidNotReceiveWithAnyArgs().AddAsync(default!, default);
        await _batches.DidNotReceiveWithAnyArgs().AddWithinSeasonYieldAsync(default!, default, default);
    }

    [Fact]
    public async Task Rejects_WhenSeasonNotProvided()
    {
        Arrange("kg", 1000m, 0m);
        var ex = await Assert.ThrowsAsync<ArgumentException>(() =>
            new CreateBatchHandler(_batches, _products, _current, _seasons).Handle(new CreateBatchCommand(1, 10m), default));
        Assert.Contains("mùa vụ", ex.Message);
        await _batches.DidNotReceiveWithAnyArgs().AddAsync(default!, default);
    }

    [Fact]
    public async Task NoLimit_WhenProductUnitIsNotKg()
    {
        Arrange("thùng", 10m, 5m);
        await Create(100m);
        await _batches.ReceivedWithAnyArgs(1).AddAsync(default!, default);
        await _batches.DidNotReceiveWithAnyArgs().AddWithinSeasonYieldAsync(default!, default, default);
    }

    [Fact]
    public async Task KgUnit_IsCaseAndSpaceInsensitive()
    {
        Arrange(" KG ", 10m, 5m);
        await Assert.ThrowsAsync<SeasonYieldExceededException>(() => Create(6m));
    }

    [Fact]
    public async Task RetriesWithNewCode_WhenBatchCodeTakenConcurrently()
    {
        Arrange("thùng", 10m, 0m);
        _batches.AddAsync(Arg.Any<Batch>(), Arg.Any<CancellationToken>())
            .Returns(_ => throw new DuplicateCodeException("BTH"), ci => ci.Arg<Batch>());
        await Create(10m);
        await _batches.ReceivedWithAnyArgs(2).AddAsync(default!, default);
    }

    [Fact]
    public async Task ReturnsConflict_WhenBatchCodeRetriesExhausted()
    {
        Arrange("thùng", 10m, 0m);
        _batches.AddAsync(Arg.Any<Batch>(), Arg.Any<CancellationToken>()).Returns<Batch>(_ => throw new DuplicateCodeException("BTH"));
        var ex = await Assert.ThrowsAsync<AgriTrace.Application.Common.Exceptions.AppException>(() => Create(10m));
        Assert.Equal(409, ex.StatusCode);
        Assert.Equal("BATCH_CODE_EXISTS", ex.Code);
        await _batches.ReceivedWithAnyArgs(5).AddAsync(default!, default);
    }
}
