using AgriTrace.Application.Abstractions;
using AgriTrace.Application.Common;
using AgriTrace.Application.Common.Exceptions;
using AgriTrace.Application.Contracts;
using AgriTrace.Domain.Common;
using AgriTrace.Domain.Entities;
using AgriTrace.Domain.Interfaces;
using MediatR;

namespace AgriTrace.Application.Features.Products;

public static class ProductMapper
{
    public static ProductDto ToDto(Product p, Organization? org) =>
        new(p.Id, p.OrganizationId, org?.Name, p.Name, p.Category, p.Unit,
            p.ProductCode, p.Variety, p.ShelfLifeDays, p.StorageCondition, p.Description, p.ImageUrl);

    public static async Task<ProductDto> ToDtoAsync(Product p, IOrganizationRepository orgs, CancellationToken ct) =>
        ToDto(p, await orgs.GetByIdAsync(p.OrganizationId, ct));
}

internal static class ProductAccess
{
    public static bool CanViewAll(ICurrentUser u) => u.Role is Roles.Admin or Roles.Inspector;

    public static int? ResolveOrganizationId(ICurrentUser u, int? requestedOrganizationId) =>
        CanViewAll(u)
            ? requestedOrganizationId
            : u.OrganizationId ?? throw AppException.Forbidden("Tài khoản chưa thuộc tổ chức nào.");

    public static void EnsureCanView(ICurrentUser u, Product product)
    {
        if (!CanViewAll(u) && u.OrganizationId != product.OrganizationId)
            throw AppException.Forbidden("Sản phẩm không thuộc tổ chức của bạn.");
    }
}

public record ListProductsQuery(int? OrganizationId, string? Category, string? Search, int Page, int PageSize)
    : IRequest<PaginationResponse<ProductDto>>;

public class ListProductsHandler(IProductRepository products, IOrganizationRepository orgs, ICurrentUser current)
    : IRequestHandler<ListProductsQuery, PaginationResponse<ProductDto>>
{
    public async Task<PaginationResponse<ProductDto>> Handle(ListProductsQuery r, CancellationToken ct)
    {
        var (page, size) = Paging.Normalize(r.Page, r.PageSize);
        var organizationId = ProductAccess.ResolveOrganizationId(current, r.OrganizationId);
        var paged = await products.ListAsync(organizationId, r.Category?.Trim(), r.Search?.Trim(), page, size, ct);
        var names = await orgs.GetByIdsAsync(paged.Items.Select(p => p.OrganizationId), ct);
        var items = paged.Items.Select(p => ProductMapper.ToDto(p, names.TryGetValue(p.OrganizationId, out var o) ? o : null)).ToList();
        return new PaginationResponse<ProductDto>(items, paged.TotalCount, page, size);
    }
}

public record GetProductQuery(int Id) : IRequest<ProductDto>;

public class GetProductHandler(IProductRepository products, IOrganizationRepository orgs, ICurrentUser current) : IRequestHandler<GetProductQuery, ProductDto>
{
    public async Task<ProductDto> Handle(GetProductQuery r, CancellationToken ct)
    {
        var product = await products.GetByIdAsync(r.Id, ct) ?? throw new NotFoundException($"Sản phẩm '{r.Id}' không tồn tại.");
        ProductAccess.EnsureCanView(current, product);
        return await ProductMapper.ToDtoAsync(product, orgs, ct);
    }
}

public record CreateProductCommand(int OrganizationId, string Name, string? Category, string? Unit,
    string? ProductCode, string? Variety, int? ShelfLifeDays, string? StorageCondition, string? Description) : IRequest<ProductDto>;

public class CreateProductHandler(IProductRepository products, IOrganizationRepository orgs, ICurrentUser current)
    : IRequestHandler<CreateProductCommand, ProductDto>
{
    public async Task<ProductDto> Handle(CreateProductCommand r, CancellationToken ct)
    {
        current.EnsureAdminOrOrgAdminOf(r.OrganizationId);
        if (await orgs.GetByIdAsync(r.OrganizationId, ct) is null)
            throw new NotFoundException($"Tổ chức '{r.OrganizationId}' không tồn tại.");

        var product = new Product(r.Name, r.Category, r.Unit, r.OrganizationId,
            new ProductDetails(r.ProductCode, r.Variety, r.ShelfLifeDays, r.StorageCondition, r.Description));
        if (await products.NameExistsInOrganizationAsync(r.OrganizationId, product.Name, null, ct))
            throw AppException.Conflict("DUPLICATE_NAME", "Tên sản phẩm đã tồn tại trong tổ chức.");
        if (await products.CodeExistsAsync(product.ProductCode!, null, ct))
            throw AppException.Conflict("DUPLICATE_CODE", "Mã sản phẩm đã tồn tại.");

        return await ProductMapper.ToDtoAsync(await products.AddAsync(product, ct), orgs, ct);
    }
}

public record UpdateProductCommand(int Id, string Name, string? Category, string? Unit,
    string? ProductCode, string? Variety, int? ShelfLifeDays, string? StorageCondition, string? Description) : IRequest<ProductDto>;

public class UpdateProductHandler(IProductRepository products, IOrganizationRepository orgs, ICurrentUser current)
    : IRequestHandler<UpdateProductCommand, ProductDto>
{
    public async Task<ProductDto> Handle(UpdateProductCommand r, CancellationToken ct)
    {
        var product = await products.GetByIdAsync(r.Id, ct) ?? throw new NotFoundException($"Sản phẩm '{r.Id}' không tồn tại.");
        current.EnsureAdminOrOrgAdminOf(product.OrganizationId);

        product.Update(r.Name, r.Category, r.Unit,
            new ProductDetails(r.ProductCode, r.Variety, r.ShelfLifeDays, r.StorageCondition, r.Description));
        if (await products.NameExistsInOrganizationAsync(product.OrganizationId, product.Name, product.Id, ct))
            throw AppException.Conflict("DUPLICATE_NAME", "Tên sản phẩm đã tồn tại trong tổ chức.");
        if (product.ProductCode is not null && await products.CodeExistsAsync(product.ProductCode, product.Id, ct))
            throw AppException.Conflict("DUPLICATE_CODE", "Mã sản phẩm đã tồn tại.");

        await products.UpdateAsync(product, ct);
        return await ProductMapper.ToDtoAsync(product, orgs, ct);
    }
}

public record SetProductImageCommand(int Id, string? ImageUrl) : IRequest<ProductDto>;

public class SetProductImageHandler(IProductRepository products, IOrganizationRepository orgs, ICurrentUser current)
    : IRequestHandler<SetProductImageCommand, ProductDto>
{
    public async Task<ProductDto> Handle(SetProductImageCommand r, CancellationToken ct)
    {
        var product = await products.GetByIdAsync(r.Id, ct) ?? throw new NotFoundException($"Sản phẩm '{r.Id}' không tồn tại.");
        current.EnsureAdminOrOrgAdminOf(product.OrganizationId);
        product.SetImage(r.ImageUrl);
        await products.UpdateAsync(product, ct);
        return await ProductMapper.ToDtoAsync(product, orgs, ct);
    }
}
