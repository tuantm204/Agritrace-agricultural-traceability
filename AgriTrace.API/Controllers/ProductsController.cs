using AgriTrace.Application.Features.Products;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace AgriTrace.API.Controllers;

public record CreateProductRequest(int OrganizationId, string Name, string? Category, string? Unit,
    string? ProductCode = null, string? Variety = null, int? ShelfLifeDays = null, string? StorageCondition = null, string? Description = null);
public record UpdateProductRequest(string Name, string? Category, string? Unit,
    string? ProductCode = null, string? Variety = null, int? ShelfLifeDays = null, string? StorageCondition = null, string? Description = null);
public record UploadProductImageRequest(IFormFile File);

[ApiController]
[Authorize]
[Route("api/products")]
public class ProductsController(ISender sender, IWebHostEnvironment environment) : ControllerBase
{
    private const string ImageDirectory = "uploads/products";
    private const long ImageMaxBytes = 5 * 1024 * 1024;

    [HttpGet]
    public async Task<IActionResult> List([FromQuery] int? organizationId, [FromQuery] string? category, [FromQuery] string? search,
        [FromQuery] int page = 1, [FromQuery] int pageSize = 20) =>
        Ok(await sender.Send(new ListProductsQuery(organizationId, category, search, page, pageSize)));

    [HttpGet("{id:int}")]
    public async Task<IActionResult> Get(int id) => Ok(await sender.Send(new GetProductQuery(id)));

    [HttpPost]
    [Authorize(Roles = "ADMIN,ORGADMIN")]
    public async Task<IActionResult> Create([FromBody] CreateProductRequest r)
    {
        var dto = await sender.Send(new CreateProductCommand(r.OrganizationId, r.Name, r.Category, r.Unit,
            r.ProductCode, r.Variety, r.ShelfLifeDays, r.StorageCondition, r.Description));
        return CreatedAtAction(nameof(Get), new { id = dto.ProductId }, dto);
    }

    [HttpPut("{id:int}")]
    [Authorize(Roles = "ADMIN,ORGADMIN")]
    public async Task<IActionResult> Update(int id, [FromBody] UpdateProductRequest r) =>
        Ok(await sender.Send(new UpdateProductCommand(id, r.Name, r.Category, r.Unit,
            r.ProductCode, r.Variety, r.ShelfLifeDays, r.StorageCondition, r.Description)));

    [HttpPost("{id:int}/image")]
    [Authorize(Roles = "ADMIN,ORGADMIN")]
    [RequestSizeLimit(5_300_000)]
    [Consumes("multipart/form-data")]
    public async Task<IActionResult> UploadImage(int id, [FromForm] UploadProductImageRequest request)
    {
        var file = request.File;
        if (file is null || file.Length == 0 || file.Length > ImageMaxBytes) return BadRequest("Ảnh sản phẩm tối đa 5 MB.");
        var extension = Path.GetExtension(file.FileName).ToLowerInvariant();
        var mime = file.ContentType.ToLowerInvariant();
        if ((extension != ".jpg" && extension != ".jpeg" && extension != ".png" && extension != ".webp") ||
            (mime != "image/jpeg" && mime != "image/png" && mime != "image/webp"))
            return BadRequest("Chỉ chấp nhận ảnh JPG, PNG hoặc WEBP.");

        var existing = await sender.Send(new GetProductQuery(id));

        var directory = Path.Combine(WebRoot(), "uploads", "products");
        Directory.CreateDirectory(directory);
        var fileName = $"{Guid.NewGuid():N}{extension}";
        var path = Path.Combine(directory, fileName);
        try
        {
            await using (var stream = System.IO.File.Create(path)) await file.CopyToAsync(stream, HttpContext.RequestAborted);
            var dto = await sender.Send(new SetProductImageCommand(id, $"/{ImageDirectory}/{fileName}"));
            DeleteImageFile(existing.ImageUrl);
            return Ok(dto);
        }
        catch
        {
            if (System.IO.File.Exists(path)) System.IO.File.Delete(path);
            throw;
        }
    }

    [HttpDelete("{id:int}/image")]
    [Authorize(Roles = "ADMIN,ORGADMIN")]
    public async Task<IActionResult> DeleteImage(int id)
    {
        var existing = await sender.Send(new GetProductQuery(id));
        var dto = await sender.Send(new SetProductImageCommand(id, null));
        DeleteImageFile(existing.ImageUrl);
        return Ok(dto);
    }

    private string WebRoot() => environment.WebRootPath ?? Path.Combine(environment.ContentRootPath, "wwwroot");

    private void DeleteImageFile(string? url)
    {
        if (string.IsNullOrEmpty(url) || !url.StartsWith($"/{ImageDirectory}/")) return;
        var path = Path.Combine(WebRoot(), "uploads", "products", Path.GetFileName(url));
        if (System.IO.File.Exists(path)) System.IO.File.Delete(path);
    }
}
