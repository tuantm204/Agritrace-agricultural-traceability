using AgriTrace.Application.Features.Analytics;
using MediatR;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace AgriTrace.API.Controllers;

[ApiController]
[Authorize]
[Route("api/analytics")]
public sealed class AnalyticsController(ISender sender) : ControllerBase
{
    [HttpGet("overview")]
    [Authorize(Roles = "ADMIN")]
    public async Task<IActionResult> Overview() => Ok(await sender.Send(new GetAnalyticsOverviewQuery()));

    [HttpGet("batch-distribution")]
    [Authorize(Roles = "ADMIN,ORGADMIN")]
    public async Task<IActionResult> BatchDistribution() => Ok(await sender.Send(new GetBatchDistributionQuery()));

    [HttpGet("processing-time")]
    [Authorize(Roles = "ADMIN,ORGADMIN")]
    public async Task<IActionResult> ProcessingTime() => Ok(await sender.Send(new GetProcessingTimeQuery()));

    [HttpGet("traceback/{batchId:int}")]
    [Authorize(Roles = "ADMIN,INSPECTOR")]
    public async Task<IActionResult> Traceback(int batchId) => Ok(await sender.Send(new GetTracebackQuery(batchId)));
}
