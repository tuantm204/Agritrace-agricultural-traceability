using AgriTrace.Application.Abstractions;
using AgriTrace.Application.Common.Exceptions;
using AgriTrace.Domain.Common;

namespace AgriTrace.Application.Common;

public static class Paging
{
    public static (int Page, int PageSize) Normalize(int page, int pageSize) =>
        (Math.Max(1, page), Math.Clamp(pageSize, 1, 100));
}

public static class AccessGuard
{
    // ADMIN luôn được; ORGADMIN chỉ được trong tổ chức của mình.
    public static void EnsureAdminOrOrgAdminOf(this ICurrentUser user, int? organizationId)
    {
        if (user.Role == Roles.Admin) return;
        if (user.Role == Roles.OrgAdmin && user.OrganizationId.HasValue && user.OrganizationId == organizationId) return;
        throw AppException.Forbidden();
    }
}
