using AgriTrace.Application.Abstractions;
using AgriTrace.Application.Common;
using AgriTrace.Application.Common.Exceptions;
using AgriTrace.Application.Contracts;
using AgriTrace.Domain.Entities;
using AgriTrace.Domain.Interfaces;
using MediatR;

namespace AgriTrace.Application.Features.Organizations;

public static class OrganizationMapper
{
    public static OrganizationDto ToDto(Organization o) =>
        new(o.Id, o.Name, o.Type, o.Status, o.CreatedAt, o.Address, o.ContactPhone, o.ContactEmail);
}

public record ListOrganizationsQuery(string? Type, string? Status, string? Search, int Page, int PageSize)
    : IRequest<PaginationResponse<OrganizationDto>>;

public class ListOrganizationsHandler(IOrganizationRepository orgs)
    : IRequestHandler<ListOrganizationsQuery, PaginationResponse<OrganizationDto>>
{
    public async Task<PaginationResponse<OrganizationDto>> Handle(ListOrganizationsQuery r, CancellationToken ct)
    {
        var (page, size) = Paging.Normalize(r.Page, r.PageSize);
        var paged = await orgs.ListAsync(r.Type?.Trim().ToUpperInvariant(), r.Status?.Trim().ToUpperInvariant(), r.Search?.Trim(), page, size, ct);
        return new PaginationResponse<OrganizationDto>(paged.Items.Select(OrganizationMapper.ToDto).ToList(), paged.TotalCount, page, size);
    }
}

public record GetOrganizationQuery(int Id) : IRequest<OrganizationDto>;

public class GetOrganizationHandler(IOrganizationRepository orgs, ICurrentUser current)
    : IRequestHandler<GetOrganizationQuery, OrganizationDto>
{
    public async Task<OrganizationDto> Handle(GetOrganizationQuery r, CancellationToken ct)
    {
        current.EnsureAdminOrOrgAdminOf(r.Id);
        var org = await orgs.GetByIdAsync(r.Id, ct) ?? throw new NotFoundException($"Tổ chức '{r.Id}' không tồn tại.");
        return OrganizationMapper.ToDto(org);
    }
}

public record CreateOrganizationCommand(string Name, string Type, string? Address, string? ContactPhone, string? ContactEmail)
    : IRequest<OrganizationDto>;

public class CreateOrganizationHandler(IOrganizationRepository orgs) : IRequestHandler<CreateOrganizationCommand, OrganizationDto>
{
    public async Task<OrganizationDto> Handle(CreateOrganizationCommand r, CancellationToken ct)
    {
        var entity = new Organization(r.Name, r.Type, new OrganizationContact(r.Address, r.ContactPhone, r.ContactEmail));
        if (await orgs.NameExistsAsync(entity.Name, null, ct))
            throw AppException.Conflict("DUPLICATE_NAME", "Tên tổ chức đã tồn tại.");
        return OrganizationMapper.ToDto(await orgs.AddAsync(entity, ct));
    }
}

public record UpdateOrganizationCommand(int Id, string Name, string Type, string? Address, string? ContactPhone, string? ContactEmail)
    : IRequest<OrganizationDto>;

public class UpdateOrganizationHandler(IOrganizationRepository orgs) : IRequestHandler<UpdateOrganizationCommand, OrganizationDto>
{
    public async Task<OrganizationDto> Handle(UpdateOrganizationCommand r, CancellationToken ct)
    {
        var org = await orgs.GetByIdAsync(r.Id, ct) ?? throw new NotFoundException($"Tổ chức '{r.Id}' không tồn tại.");
        org.Update(r.Name, r.Type, new OrganizationContact(r.Address, r.ContactPhone, r.ContactEmail));
        if (await orgs.NameExistsAsync(org.Name, org.Id, ct))
            throw AppException.Conflict("DUPLICATE_NAME", "Tên tổ chức đã tồn tại.");
        await orgs.UpdateAsync(org, ct);
        return OrganizationMapper.ToDto(org);
    }
}

public record ChangeOrganizationStatusCommand(int Id, string Status) : IRequest<OrganizationDto>;

public class ChangeOrganizationStatusHandler(IOrganizationRepository orgs) : IRequestHandler<ChangeOrganizationStatusCommand, OrganizationDto>
{
    public async Task<OrganizationDto> Handle(ChangeOrganizationStatusCommand r, CancellationToken ct)
    {
        var org = await orgs.GetByIdAsync(r.Id, ct) ?? throw new NotFoundException($"Tổ chức '{r.Id}' không tồn tại.");
        org.ChangeStatus(r.Status);
        await orgs.UpdateAsync(org, ct);
        return OrganizationMapper.ToDto(org);
    }
}
