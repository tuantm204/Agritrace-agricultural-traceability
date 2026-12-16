using AgriTrace.Application.Abstractions;
using AgriTrace.Application.Common.Exceptions;
using AgriTrace.Application.Features.Quality;
using AgriTrace.Domain.Common;
using AgriTrace.Domain.Entities;
using AgriTrace.Domain.Interfaces;
using NSubstitute;

namespace AgriTrace.Application.Tests.Quality;

public class PendingInspectionTests
{
    private readonly IBatchRepository _batches = Substitute.For<IBatchRepository>();
    private readonly ICurrentUser _current = Substitute.For<ICurrentUser>();
    private readonly PendingInspectionHandler _sut;
    private readonly Batch _fresh = new(10, "B-1", 5m, 5);

    public PendingInspectionTests()
    {
        _sut = new PendingInspectionHandler(_batches, _current);
        _batches.ListPendingInspectionAsync(default, default, default, default, default)
            .ReturnsForAnyArgs(new PagedResult<Batch>(new List<Batch> { _fresh }, 1));
        _batches.GetSummariesAsync(default!, default).ReturnsForAnyArgs(
            new Dictionary<int, BatchSummary> { [_fresh.Id] = new BatchSummary("B-1", "Rice", "Org A") });
        _batches.GetListInfoAsync(default!, default).ReturnsForAnyArgs(
            new Dictionary<int, BatchListInfo> { [_fresh.Id] = new BatchListInfo("S-1", false, null) });
    }

    private void As(string role, int? org)
    {
        _current.Role.Returns(role);
        _current.OrganizationId.Returns(org);
    }

    [Theory]
    [InlineData(Roles.Admin)]
    [InlineData(Roles.Inspector)]
    public async Task SystemRoles_SeeAllOrganizations(string role)
    {
        As(role, 3);
        var page = await _sut.Handle(new ListPendingInspectionBatchesQuery("  B-1 "), default);

        await _batches.Received(1).ListPendingInspectionAsync(null, "B-1", 1, 20, Arg.Any<CancellationToken>());
        var item = Assert.Single(page.Items);
        Assert.Equal(("Rice", "Org A", "S-1", PendingInspectionHandler.NotInspected),
            (item.ProductName, item.OrganizationName, item.SeasonCode, item.Status));
    }

    [Fact]
    public async Task OrgAdmin_IsScopedToOwnOrganization()
    {
        As(Roles.OrgAdmin, 5);
        await _sut.Handle(new ListPendingInspectionBatchesQuery(null, 0, 1000), default);
        await _batches.Received(1).ListPendingInspectionAsync(5, null, 1, 100, Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task PendingInspection_IsReportedAsAwaitingResult()
    {
        As(Roles.Inspector, null);
        _batches.GetListInfoAsync(default!, default).ReturnsForAnyArgs(
            new Dictionary<int, BatchListInfo> { [_fresh.Id] = new BatchListInfo(null, false, "PENDING") });
        var page = await _sut.Handle(new ListPendingInspectionBatchesQuery(null), default);
        Assert.Equal(PendingInspectionHandler.AwaitingResult, Assert.Single(page.Items).Status);
    }

    [Theory]
    [InlineData("ORGADMIN", null)]
    [InlineData("FARMER", 5)]
    [InlineData("OPERATOR", 5)]
    public async Task OtherRoles_AreForbidden(string role, int? org)
    {
        As(role, org);
        var ex = await Assert.ThrowsAsync<AppException>(() => _sut.Handle(new ListPendingInspectionBatchesQuery(null), default));
        Assert.Equal(403, ex.StatusCode);
        await _batches.DidNotReceiveWithAnyArgs().ListPendingInspectionAsync(default, default, default, default, default);
    }
}

public class CertificateRevokedConflictTests
{
    private readonly ICertificateRepository _certificates = Substitute.For<ICertificateRepository>();
    private readonly IBatchRepository _batches = Substitute.For<IBatchRepository>();
    private readonly ICurrentUser _current = Substitute.For<ICurrentUser>();
    private readonly QualityHandlers _sut;

    public CertificateRevokedConflictTests()
    {
        _sut = new QualityHandlers(Substitute.For<IInspectionRepository>(), _certificates, _batches,
            Substitute.For<IUserRepository>(), Substitute.For<ISupplyChainEventRepository>(), _current);
        _current.Role.Returns(Roles.Admin);
        _certificates.GetByIdAsync(9, Arg.Any<CancellationToken>()).Returns(new Certificate(9, 4, null, "VIETGAP", "/uploads/certificates/x.pdf",
            "C-9", DateTime.UtcNow.AddDays(-10), DateTime.UtcNow.AddDays(-10), DateTime.UtcNow.AddYears(1), "REVOKED", DateTime.UtcNow.AddDays(-1)));
        _batches.GetByIdAsync(4, Arg.Any<CancellationToken>()).Returns(new Batch(10, "B-4", 5m, 5));
    }

    [Fact]
    public async Task Revoke_AlreadyRevoked_ReturnsConflict()
    {
        var ex = await Assert.ThrowsAsync<AppException>(() => _sut.Handle(new RevokeCertificateCommand(9), default));
        Assert.Equal(409, ex.StatusCode);
        await _certificates.DidNotReceiveWithAnyArgs().UpdateAsync(default!, default);
    }

    [Fact]
    public async Task UpdateValidity_OnRevoked_ReturnsConflict()
    {
        var ex = await Assert.ThrowsAsync<AppException>(() =>
            _sut.Handle(new UpdateCertificateCommand(9, DateTime.UtcNow, DateTime.UtcNow.AddYears(2)), default));
        Assert.Equal(409, ex.StatusCode);
        await _certificates.DidNotReceiveWithAnyArgs().UpdateAsync(default!, default);
    }
}
