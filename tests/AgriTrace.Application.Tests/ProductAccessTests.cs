using AgriTrace.Application.Abstractions;
using AgriTrace.Application.Common.Exceptions;
using AgriTrace.Application.Features.Products;
using AgriTrace.Domain.Common;
using AgriTrace.Domain.Entities;
using AgriTrace.Domain.Interfaces;
using NSubstitute;
using Xunit;

namespace AgriTrace.Application.Tests.Products;

public class ProductAccessTests
{
    private readonly IProductRepository _products = Substitute.For<IProductRepository>();
    private readonly IOrganizationRepository _orgs = Substitute.For<IOrganizationRepository>();
    private readonly ICurrentUser _current = Substitute.For<ICurrentUser>();

    private static readonly Product OrgOneProduct = new(1, "Cà chua", "Rau", "kg", 1);
    private static readonly Product OrgTwoProduct = new(2, "Xoài", "Quả", "kg", 2);

    public ProductAccessTests()
    {
        _current.OrganizationId.Returns(1);
        _current.Role.Returns(Roles.Farmer);
        _orgs.GetByIdsAsync(Arg.Any<IEnumerable<int>>(), Arg.Any<CancellationToken>())
            .Returns(new Dictionary<int, Organization>());
    }

    [Fact]
    public async Task List_FarmerAlwaysUsesOwnOrganization()
    {
        _products.ListAsync(1, Arg.Any<string?>(), Arg.Any<string?>(), 1, 20, Arg.Any<CancellationToken>())
            .Returns(new PagedResult<Product>(new[] { OrgOneProduct }, 1));

        var result = await new ListProductsHandler(_products, _orgs, _current)
            .Handle(new ListProductsQuery(2, " Rau ", " cà ", 1, 20), default);

        Assert.Single(result.Items);
        await _products.Received(1).ListAsync(1, "Rau", "cà", 1, 20, Arg.Any<CancellationToken>());
        await _products.DidNotReceive().ListAsync(2, Arg.Any<string?>(), Arg.Any<string?>(), Arg.Any<int>(), Arg.Any<int>(), Arg.Any<CancellationToken>());
    }

    [Theory]
    [InlineData(Roles.Admin)]
    [InlineData(Roles.Inspector)]
    public async Task List_AdminAndInspectorMayUseRequestedOrganization(string role)
    {
        _current.Role.Returns(role);
        _products.ListAsync(2, Arg.Any<string?>(), Arg.Any<string?>(), 1, 20, Arg.Any<CancellationToken>())
            .Returns(new PagedResult<Product>(new[] { OrgTwoProduct }, 1));

        var result = await new ListProductsHandler(_products, _orgs, _current)
            .Handle(new ListProductsQuery(2, null, null, 1, 20), default);

        Assert.Single(result.Items);
        await _products.Received(1).ListAsync(2, null, null, 1, 20, Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task List_ScopedUserWithoutOrganizationIsForbidden()
    {
        _current.OrganizationId.Returns((int?)null);

        var ex = await Assert.ThrowsAsync<AppException>(() => new ListProductsHandler(_products, _orgs, _current)
            .Handle(new ListProductsQuery(null, null, null, 1, 20), default));

        Assert.Equal(403, ex.StatusCode);
        await _products.DidNotReceiveWithAnyArgs().ListAsync(default, default, default, default, default, default);
    }

    [Fact]
    public async Task Get_FarmerCanViewProductFromOwnOrganization()
    {
        _products.GetByIdAsync(1, Arg.Any<CancellationToken>()).Returns(OrgOneProduct);

        var result = await new GetProductHandler(_products, _orgs, _current)
            .Handle(new GetProductQuery(1), default);

        Assert.Equal(1, result.ProductId);
    }

    [Fact]
    public async Task Get_FarmerCannotViewProductFromAnotherOrganization()
    {
        _products.GetByIdAsync(2, Arg.Any<CancellationToken>()).Returns(OrgTwoProduct);

        var ex = await Assert.ThrowsAsync<AppException>(() => new GetProductHandler(_products, _orgs, _current)
            .Handle(new GetProductQuery(2), default));

        Assert.Equal(403, ex.StatusCode);
        await _orgs.DidNotReceiveWithAnyArgs().GetByIdAsync(default, default);
    }

    [Fact]
    public async Task Get_AdminCanViewProductFromAnotherOrganization()
    {
        _current.Role.Returns(Roles.Admin);
        _products.GetByIdAsync(2, Arg.Any<CancellationToken>()).Returns(OrgTwoProduct);

        var result = await new GetProductHandler(_products, _orgs, _current)
            .Handle(new GetProductQuery(2), default);

        Assert.Equal(2, result.ProductId);
    }

    [Fact]
    public async Task Get_MissingProductRemainsNotFound()
    {
        _products.GetByIdAsync(99, Arg.Any<CancellationToken>()).Returns((Product?)null);

        await Assert.ThrowsAsync<NotFoundException>(() => new GetProductHandler(_products, _orgs, _current)
            .Handle(new GetProductQuery(99), default));
    }

    [Theory]
    [InlineData(Roles.OrgAdmin)]
    [InlineData(Roles.Operator)]
    public async Task List_OrgScopedRolesIgnoreRequestedOrganization(string role)
    {
        _current.Role.Returns(role);
        _products.ListAsync(1, Arg.Any<string?>(), Arg.Any<string?>(), 3, 10, Arg.Any<CancellationToken>())
            .Returns(new PagedResult<Product>(new[] { OrgOneProduct }, 1));

        var result = await new ListProductsHandler(_products, _orgs, _current)
            .Handle(new ListProductsQuery(2, null, null, 3, 10), default);

        Assert.Single(result.Items);
        await _products.Received(1).ListAsync(1, null, null, 3, 10, Arg.Any<CancellationToken>());
        await _products.DidNotReceive().ListAsync(2, Arg.Any<string?>(), Arg.Any<string?>(), Arg.Any<int>(), Arg.Any<int>(), Arg.Any<CancellationToken>());
    }

    [Theory]
    [InlineData(Roles.Admin)]
    [InlineData(Roles.Inspector)]
    public async Task List_AdminAndInspectorWithoutFilterSeeAllOrganizations(string role)
    {
        _current.Role.Returns(role);
        _products.ListAsync(null, Arg.Any<string?>(), Arg.Any<string?>(), 1, 20, Arg.Any<CancellationToken>())
            .Returns(new PagedResult<Product>(new[] { OrgOneProduct, OrgTwoProduct }, 2));

        var result = await new ListProductsHandler(_products, _orgs, _current)
            .Handle(new ListProductsQuery(null, null, null, 1, 20), default);

        Assert.Equal(2, result.Items.Count);
        await _products.Received(1).ListAsync(null, null, null, 1, 20, Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task List_NormalizesPagingForScopedUser()
    {
        _products.ListAsync(1, Arg.Any<string?>(), Arg.Any<string?>(), 1, 100, Arg.Any<CancellationToken>())
            .Returns(new PagedResult<Product>(Array.Empty<Product>(), 0));

        await new ListProductsHandler(_products, _orgs, _current)
            .Handle(new ListProductsQuery(null, null, null, 0, 500), default);

        await _products.Received(1).ListAsync(1, null, null, 1, 100, Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Get_InspectorCanViewProductFromAnotherOrganization()
    {
        _current.Role.Returns(Roles.Inspector);
        _products.GetByIdAsync(2, Arg.Any<CancellationToken>()).Returns(OrgTwoProduct);

        var result = await new GetProductHandler(_products, _orgs, _current)
            .Handle(new GetProductQuery(2), default);

        Assert.Equal(2, result.ProductId);
    }
}
