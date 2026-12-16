using AgriTrace.Application.Abstractions;
using AgriTrace.Application.Common.Exceptions;
using AgriTrace.Application.Features.Quality;
using AgriTrace.Domain.Common;
using AgriTrace.Domain.Entities;
using AgriTrace.Domain.Interfaces;
using NSubstitute;

namespace AgriTrace.Application.Tests.Quality;

public class QualitySearchTests
{
    private readonly IInspectionRepository _inspections = Substitute.For<IInspectionRepository>();
    private readonly ICertificateRepository _certificates = Substitute.For<ICertificateRepository>();
    private readonly IUserRepository _users = Substitute.For<IUserRepository>();
    private readonly IBatchRepository _batches = Substitute.For<IBatchRepository>();
    private readonly ICurrentUser _current = Substitute.For<ICurrentUser>();
    private readonly QualityHandlers _sut;

    public QualitySearchTests()
    {
        _batches.GetSummariesAsync(default!, default).ReturnsForAnyArgs(new Dictionary<int, BatchSummary> { [4] = new BatchSummary("B-4", "Rice", "Org A") });
        _sut = new QualityHandlers(_inspections, _certificates, _batches, _users,
            Substitute.For<ISupplyChainEventRepository>(), _current);
        _inspections.ListAsync(default, default, default, default, default, default, default, default)
            .ReturnsForAnyArgs(new PagedResult<Inspection>(new List<Inspection> { new(1, 4, 7, "PASS", null, DateTime.UtcNow) }, 1));
        _certificates.ListAsync(default, default, default, default, default, default, default)
            .ReturnsForAnyArgs(new PagedResult<Certificate>(new List<Certificate>
            {
                new(9, 4, null, "VIETGAP", "https://f/x.pdf", "C-9", DateTime.UtcNow, DateTime.UtcNow.AddDays(-1),
                    DateTime.UtcNow.AddYears(1), "ACTIVE", null),
            }, 1));
        _users.GetByIdsAsync(default!, default).ReturnsForAnyArgs(new Dictionary<int, User>());
    }

    private void As(string role, int? org)
    {
        _current.Role.Returns(role);
        _current.OrganizationId.Returns(org);
        _current.UserId.Returns(7);
    }

    [Theory]
    [InlineData(Roles.Admin)]
    [InlineData(Roles.Inspector)]
    public async Task SystemRoles_SearchWithoutOrgFilter(string role)
    {
        As(role, 3);
        var page = await _sut.Handle(new SearchInspectionsQuery(null, null, null, null), default);
        var certs = await _sut.Handle(new SearchCertificatesQuery(null, null), default);

        Assert.Equal(1, page.TotalCount);
        Assert.Equal("B-4", page.Items[0].BatchCode);
        Assert.Equal("B-4", certs.Items[0].BatchCode);
        await _inspections.Received(1).ListAsync(null, null, null, null, null, 1, 20, Arg.Any<CancellationToken>());
        await _certificates.Received(1).ListAsync(null, null, null, Arg.Any<DateTime>(), 1, 20, Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task OrgAdmin_IsScopedToOwnOrganization()
    {
        As(Roles.OrgAdmin, 5);
        await _sut.Handle(new SearchInspectionsQuery(4, " pass ", null, null), default);
        await _sut.Handle(new SearchCertificatesQuery(4, "expired"), default);

        await _inspections.Received(1).ListAsync(5, 4, "PASS", null, null, 1, 20, Arg.Any<CancellationToken>());
        await _certificates.Received(1).ListAsync(5, 4, "EXPIRED", Arg.Any<DateTime>(), 1, 20, Arg.Any<CancellationToken>());
    }

    [Theory]
    [InlineData("ORGADMIN", null)]
    [InlineData("FARMER", 5)]
    public async Task UnscopedOrUnauthorizedRoles_AreForbidden(string role, int? org)
    {
        As(role, org);
        var ex = await Assert.ThrowsAsync<AppException>(() => _sut.Handle(new SearchInspectionsQuery(null, null, null, null), default));
        Assert.Equal(403, ex.StatusCode);
        await Assert.ThrowsAsync<AppException>(() => _sut.Handle(new SearchCertificatesQuery(null, null), default));
        await _inspections.DidNotReceiveWithAnyArgs().ListAsync(default, default, default, default, default, default, default, default);
        await _certificates.DidNotReceiveWithAnyArgs().ListAsync(default, default, default, default, default, default, default);
    }

    [Fact]
    public async Task InvalidFilters_AreRejected()
    {
        As(Roles.Admin, null);
        await Assert.ThrowsAnyAsync<ArgumentException>(() => _sut.Handle(new SearchInspectionsQuery(null, "OK", null, null), default));
        await Assert.ThrowsAnyAsync<ArgumentException>(() =>
            _sut.Handle(new SearchInspectionsQuery(null, null, DateTime.UtcNow, DateTime.UtcNow.AddDays(-1)), default));
        await Assert.ThrowsAnyAsync<ArgumentException>(() => _sut.Handle(new SearchCertificatesQuery(null, "DRAFT"), default));
    }

    [Fact]
    public async Task Paging_IsClamped()
    {
        As(Roles.Admin, null);
        var page = await _sut.Handle(new SearchInspectionsQuery(null, null, null, null, 0, 1000), default);
        await _sut.Handle(new SearchCertificatesQuery(null, null, -2, 0), default);

        Assert.Equal((1, 100), (page.Page, page.PageSize));
        await _inspections.Received(1).ListAsync(null, null, null, null, null, 1, 100, Arg.Any<CancellationToken>());
        await _certificates.Received(1).ListAsync(null, null, null, Arg.Any<DateTime>(), 1, 1, Arg.Any<CancellationToken>());
    }
}
