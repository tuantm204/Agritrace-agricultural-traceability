using AgriTrace.Application.Features.Organizations;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace AgriTrace.API.Controllers;

public record OrganizationRequest(string Name, string Type, string? Address = null, string? ContactPhone = null, string? ContactEmail = null);
public record OrganizationStatusRequest(string Status);

[ApiController]
[Authorize]
[Route("api/organizations")]
public class OrganizationsController(ISender sender) : ControllerBase
{
    [HttpGet]
    [Authorize(Roles = "ADMIN")]
    public async Task<IActionResult> List([FromQuery] string? type, [FromQuery] string? status, [FromQuery] string? search,
        [FromQuery] int page = 1, [FromQuery] int pageSize = 20) =>
        Ok(await sender.Send(new ListOrganizationsQuery(type, status, search, page, pageSize)));

    [HttpGet("{id:int}")]
    public async Task<IActionResult> Get(int id) => Ok(await sender.Send(new GetOrganizationQuery(id)));

    [HttpPost]
    [Authorize(Roles = "ADMIN")]
    public async Task<IActionResult> Create([FromBody] OrganizationRequest r)
    {
        var dto = await sender.Send(new CreateOrganizationCommand(r.Name, r.Type, r.Address, r.ContactPhone, r.ContactEmail));
        return CreatedAtAction(nameof(Get), new { id = dto.OrganizationId }, dto);
    }

    [HttpPut("{id:int}")]
    [Authorize(Roles = "ADMIN")]
    public async Task<IActionResult> Update(int id, [FromBody] OrganizationRequest r) =>
        Ok(await sender.Send(new UpdateOrganizationCommand(id, r.Name, r.Type, r.Address, r.ContactPhone, r.ContactEmail)));

    [HttpPatch("{id:int}/status")]
    [Authorize(Roles = "ADMIN")]
    public async Task<IActionResult> ChangeStatus(int id, [FromBody] OrganizationStatusRequest r) =>
        Ok(await sender.Send(new ChangeOrganizationStatusCommand(id, r.Status)));
}
