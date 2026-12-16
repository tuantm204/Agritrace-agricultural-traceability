using AgriTrace.Application.Features.Recalls;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace AgriTrace.API.Controllers;

public sealed record CreateRecallRequest(int BatchId, string Reason, string Severity);

[ApiController]
[Authorize]
[Route("api/recalls")]
public sealed class RecallsController(ISender sender) : ControllerBase
{
    [HttpGet]
    [Authorize(Roles = "ADMIN,INSPECTOR")]
    public async Task<IActionResult> List() => Ok(await sender.Send(new ListRecallsQuery()));

    [HttpGet("{id:int}")]
    [Authorize(Roles = "ADMIN,INSPECTOR")]
    public async Task<IActionResult> Get(int id) => Ok(await sender.Send(new GetRecallQuery(id)));

    [HttpPost]
    [Authorize(Roles = "ADMIN,INSPECTOR")]
    public async Task<IActionResult> Create([FromBody] CreateRecallRequest request)
    {
        var recall = await sender.Send(new CreateRecallCommand(request.BatchId, request.Reason, request.Severity));
        return CreatedAtAction(nameof(Get), new { id = recall.RecallId }, recall);
    }

    [HttpPatch("{id:int}/resolve")]
    [Authorize(Roles = "ADMIN,INSPECTOR")]
    public async Task<IActionResult> Resolve(int id) => Ok(await sender.Send(new ResolveRecallCommand(id)));
}

[ApiController]
[Authorize]
[Route("api/notifications")]
public sealed class NotificationsController(ISender sender) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> List([FromQuery] int page = 1, [FromQuery] int pageSize = 20) =>
        Ok(await sender.Send(new ListNotificationsQuery(page, pageSize)));

    [HttpGet("unread-count")]
    public async Task<IActionResult> UnreadCount() => Ok(await sender.Send(new GetUnreadCountQuery()));

    [HttpPatch("{id:int}/read")]
    public async Task<IActionResult> MarkRead(int id) => Ok(await sender.Send(new MarkNotificationReadCommand(id)));

    [HttpPatch("read-all")]
    public async Task<IActionResult> MarkAllRead() => Ok(await sender.Send(new MarkAllNotificationsReadCommand()));
}
