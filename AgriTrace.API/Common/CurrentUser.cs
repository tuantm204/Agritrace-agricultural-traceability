using AgriTrace.Application.Abstractions;
using Microsoft.AspNetCore.Http;

namespace AgriTrace.API.Common;

public class CurrentUser(IHttpContextAccessor accessor) : ICurrentUser
{
    private System.Security.Claims.ClaimsPrincipal? Principal => accessor.HttpContext?.User;

    public bool IsAuthenticated => Principal?.Identity?.IsAuthenticated == true;

    public int UserId => int.TryParse(Principal?.FindFirst("sub")?.Value, out var id) ? id : 0;

    public string? Role => Principal?.FindFirst("role")?.Value;

    public int? OrganizationId => int.TryParse(Principal?.FindFirst("org")?.Value, out var id) ? id : null;
}
