using AgriTrace.Application.Features.Users;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace AgriTrace.API.Controllers;

public record CreateUserRequest(
    int? OrganizationId, string Role, string FullName, string Email, string Password,
    string PhoneNumber, string? Address, DateOnly? DateOfBirth, string NationalId, string Gender);
public record UpdateUserRequest(
    string FullName, string? Role,
    string? PhoneNumber = null, string? Address = null, DateOnly? DateOfBirth = null, string? NationalId = null, string? Gender = null);
public record UserStatusRequest(bool IsActive);
public record UploadAvatarRequest(IFormFile File);

[ApiController]
[Authorize]
[Route("api/users")]
public class UsersController(ISender sender, IWebHostEnvironment environment) : ControllerBase
{
    private const string AvatarDirectory = "uploads/avatars";

    [HttpGet]
    [Authorize(Roles = "ADMIN,ORGADMIN")]
    public async Task<IActionResult> List([FromQuery] int? organizationId, [FromQuery] string? role, [FromQuery] bool? isActive,
        [FromQuery] string? search, [FromQuery] int page = 1, [FromQuery] int pageSize = 20) =>
        Ok(await sender.Send(new ListUsersQuery(organizationId, role, isActive, search, page, pageSize)));

    [HttpGet("{id:int}")]
    public async Task<IActionResult> Get(int id) => Ok(await sender.Send(new GetUserQuery(id)));

    [HttpPost]
    [Authorize(Roles = "ADMIN,ORGADMIN")]
    public async Task<IActionResult> Create([FromBody] CreateUserRequest r)
    {
        var dto = await sender.Send(new CreateUserCommand(r.OrganizationId, r.Role, r.FullName, r.Email, r.Password,
            r.PhoneNumber, r.Address, r.DateOfBirth, r.NationalId, r.Gender));
        return CreatedAtAction(nameof(Get), new { id = dto.UserId }, dto);
    }

    [HttpPut("{id:int}")]
    public async Task<IActionResult> Update(int id, [FromBody] UpdateUserRequest r) =>
        Ok(await sender.Send(new UpdateUserCommand(id, r.FullName, r.Role,
            r.PhoneNumber, r.Address, r.DateOfBirth, r.NationalId, r.Gender)));

    [HttpPatch("{id:int}/status")]
    [Authorize(Roles = "ADMIN,ORGADMIN")]
    public async Task<IActionResult> SetStatus(int id, [FromBody] UserStatusRequest r) =>
        Ok(await sender.Send(new SetUserStatusCommand(id, r.IsActive)));

    [HttpPost("{id:int}/avatar")]
    [RequestSizeLimit(2_200_000)]
    [Consumes("multipart/form-data")]
    public async Task<IActionResult> UploadAvatar(int id, [FromForm] UploadAvatarRequest request)
    {
        var file = request.File;
        if (file is null || file.Length == 0 || file.Length > 2 * 1024 * 1024) return BadRequest("Ảnh đại diện tối đa 2 MB.");
        var extension = Path.GetExtension(file.FileName).ToLowerInvariant();
        var mime = file.ContentType.ToLowerInvariant();
        if ((extension != ".jpg" && extension != ".jpeg" && extension != ".png") ||
            (mime != "image/jpeg" && mime != "image/png")) return BadRequest("Chỉ chấp nhận ảnh JPG hoặc PNG.");

        // Kiểm tra quyền trước khi ghi file.
        var existing = await sender.Send(new GetUserQuery(id));

        var directory = Path.Combine(WebRoot(), "uploads", "avatars");
        Directory.CreateDirectory(directory);
        var fileName = $"{Guid.NewGuid():N}{extension}";
        var path = Path.Combine(directory, fileName);
        try
        {
            await using (var stream = System.IO.File.Create(path)) await file.CopyToAsync(stream, HttpContext.RequestAborted);
            var dto = await sender.Send(new SetUserAvatarCommand(id, $"/{AvatarDirectory}/{fileName}"));
            DeleteAvatarFile(existing.AvatarUrl);
            return Ok(dto);
        }
        catch
        {
            if (System.IO.File.Exists(path)) System.IO.File.Delete(path);
            throw;
        }
    }

    [HttpDelete("{id:int}/avatar")]
    public async Task<IActionResult> DeleteAvatar(int id)
    {
        var existing = await sender.Send(new GetUserQuery(id));
        var dto = await sender.Send(new SetUserAvatarCommand(id, null));
        DeleteAvatarFile(existing.AvatarUrl);
        return Ok(dto);
    }

    private string WebRoot() => environment.WebRootPath ?? Path.Combine(environment.ContentRootPath, "wwwroot");

    private void DeleteAvatarFile(string? url)
    {
        if (string.IsNullOrEmpty(url) || !url.StartsWith($"/{AvatarDirectory}/")) return;
        var path = Path.Combine(WebRoot(), "uploads", "avatars", Path.GetFileName(url));
        if (System.IO.File.Exists(path)) System.IO.File.Delete(path);
    }
}
