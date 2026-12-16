using AgriTrace.Application.Abstractions;
using AgriTrace.Application.Features.Batches;
using AgriTrace.Domain.Common;
using AgriTrace.Domain.Entities;
using AgriTrace.Domain.Interfaces;
using NSubstitute;
using Xunit;

namespace AgriTrace.Application.Tests.Batches;

public class BatchSeasonHandlerTests
{
    private readonly IBatchRepository _batches = Substitute.For<IBatchRepository>();
    private readonly ICurrentUser _current = Substitute.For<ICurrentUser>();
    private readonly ISupplyChainEventRepository _events = Substitute.For<ISupplyChainEventRepository>();
    private readonly IOrganizationRepository _orgs = Substitute.For<IOrganizationRepository>();

    public BatchSeasonHandlerTests()
    {
        _current.Role.Returns(Roles.Admin);
        _current.UserId.Returns(1);
        _orgs.GetByIdAsync(2, Arg.Any<CancellationToken>()).Returns(new Organization(2, "Nhà máy sơ chế", OrganizationTypes.Processor,
            OrganizationStatuses.Active, DateTime.UtcNow));
    }

    private static Batch Existing(int id, int? seasonId) =>
        new(id, 1, $"B-{id}", 100m, 2, null, null, null, DateTime.UtcNow, seasonId);

    [Fact]
    public async Task Split_ChildrenInheritParentSeason()
    {
        _batches.GetByIdAsync(1, Arg.Any<CancellationToken>()).Returns(Existing(1, 5));
        IReadOnlyList<Batch>? children = null;
        _batches.SplitAsync(Arg.Any<Batch>(), Arg.Do<IReadOnlyList<Batch>>(c => children = c), Arg.Any<SupplyChainEvent?>(), Arg.Any<CancellationToken>())
            .Returns(ci => ci.ArgAt<IReadOnlyList<Batch>>(1));

        await new SplitBatchHandler(_batches, _current, _events, _orgs)
            .Handle(new SplitBatchCommand(1, new[] { new SplitChildInput(30m), new SplitChildInput(20m) }), default);

        Assert.NotNull(children);
        Assert.Equal(2, children!.Count);
        Assert.All(children, c => Assert.Equal(5, c.SeasonId));
    }

    [Theory]
    [InlineData(5, 5, 5)]
    [InlineData(5, 6, null)]
    [InlineData(5, null, null)]
    [InlineData(null, null, null)]
    public async Task Merge_KeepsSeasonOnlyWhenAllSourcesShareIt(int? s1, int? s2, int? expected)
    {
        _batches.GetByIdAsync(1, Arg.Any<CancellationToken>()).Returns(Existing(1, s1));
        _batches.GetByIdAsync(2, Arg.Any<CancellationToken>()).Returns(Existing(2, s2));
        Batch? result = null;
        _batches.MergeAsync(Arg.Any<IReadOnlyList<(Batch Batch, decimal Quantity)>>(), Arg.Do<Batch>(b => result = b),
                Arg.Any<SupplyChainEvent?>(), Arg.Any<CancellationToken>())
            .Returns(ci => ci.ArgAt<Batch>(1));

        await new MergeBatchHandler(_batches, _current, _events, _orgs)
            .Handle(new MergeBatchCommand(new[] { new MergeSourceInput(1, 10m), new MergeSourceInput(2, 10m) }), default);

        Assert.NotNull(result);
        Assert.Equal(expected, result!.SeasonId);
    }
}
