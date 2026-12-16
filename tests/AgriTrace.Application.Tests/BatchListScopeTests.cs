using AgriTrace.Application.Abstractions;
using AgriTrace.Application.Common.Exceptions;
using AgriTrace.Application.Features.Batches;
using AgriTrace.Domain.Common;
using AgriTrace.Domain.Entities;
using AgriTrace.Domain.Interfaces;
using NSubstitute;
using Xunit;

namespace AgriTrace.Application.Tests.Batches;

public class BatchListScopeTests
{
    private readonly IBatchRepository _batches = Substitute.For<IBatchRepository>();
    private readonly IProductRepository _products = Substitute.For<IProductRepository>();
    private readonly IOrganizationRepository _orgs = Substitute.For<IOrganizationRepository>();
    private readonly ICurrentUser _current = Substitute.For<ICurrentUser>();

    public BatchListScopeTests() =>
        _batches.ListAsync(default, default, default, default, default, default, default, default, default)
            .ReturnsForAnyArgs(new PagedResult<Batch>(new List<Batch>(), 0));

    private Task List(string role, int? userOrg, int? requestedOrg)
    {
        _current.Role.Returns(role);
        _current.OrganizationId.Returns(userOrg);
        return new ListBatchesHandler(_batches, _products, _orgs, _current)
            .Handle(new ListBatchesQuery(null, requestedOrg, null, null, null, 1, 20), default);
    }

    [Theory]
    [InlineData("FARMER", null)]
    [InlineData("FARMER", 2)]
    [InlineData("ORGADMIN", 2)]
    [InlineData("OPERATOR", null)]
    public async Task OrgUsers_OnlySeeBatchesHeldByOwnOrganization(string role, int? requestedOrg)
    {
        await List(role, 1, requestedOrg);
        await _batches.Received(1).ListAsync(null, 1, null, null, null, 1, 20, false, Arg.Any<CancellationToken>());
    }

    [Theory]
    [InlineData("ADMIN", null)]
    [InlineData("ADMIN", 2)]
    [InlineData("INSPECTOR", null)]
    [InlineData("INSPECTOR", 2)]
    public async Task AdminAndInspector_SeeAllOrRequestedOrganization(string role, int? requestedOrg)
    {
        await List(role, 1, requestedOrg);
        await _batches.Received(1).ListAsync(null, requestedOrg, null, null, null, 1, 20, false, Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task UserWithoutOrganization_IsForbidden()
    {
        var ex = await Assert.ThrowsAsync<AppException>(() => List("FARMER", null, null));
        Assert.Equal(403, ex.StatusCode);
    }
}
