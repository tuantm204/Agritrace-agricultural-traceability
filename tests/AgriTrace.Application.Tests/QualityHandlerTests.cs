using System.Text.Json;
using AgriTrace.Application.Abstractions;
using AgriTrace.Application.Common.Exceptions;
using AgriTrace.Application.Features.Quality;
using AgriTrace.Domain.Common;
using AgriTrace.Domain.Entities;
using AgriTrace.Domain.Interfaces;
using NSubstitute;

namespace AgriTrace.Application.Tests.Quality;

public class QualityHandlersTests
{
    private const int BatchId = 4;
    private const int CertId = 9;
    private const int InspId = 5;

    private readonly IInspectionRepository _inspections = Substitute.For<IInspectionRepository>();
    private readonly ICertificateRepository _certificates = Substitute.For<ICertificateRepository>();
    private readonly IBatchRepository _batches = Substitute.For<IBatchRepository>();
    private readonly IUserRepository _users = Substitute.For<IUserRepository>();
    private readonly ISupplyChainEventRepository _events = Substitute.For<ISupplyChainEventRepository>();
    private readonly ICurrentUser _current = Substitute.For<ICurrentUser>();
    private readonly QualityHandlers _sut;

    public QualityHandlersTests()
    {
        _sut = new QualityHandlers(_inspections, _certificates, _batches, _users, _events, _current);
        _inspections.GetByBatchAsync(Arg.Any<int>(), Arg.Any<CancellationToken>()).Returns(new List<Inspection>());
        _certificates.GetByBatchAsync(Arg.Any<int>(), Arg.Any<CancellationToken>()).Returns(new List<Certificate>());
        _users.GetByIdsAsync(Arg.Any<IEnumerable<int>>(), Arg.Any<CancellationToken>()).Returns(new Dictionary<int, User>());
        _inspections.GetByIdAsync(InspId, Arg.Any<CancellationToken>()).Returns(new Inspection(InspId, BatchId, 7, "PASS", null, DateTime.UtcNow));
        _certificates.GetByIdAsync(CertId, Arg.Any<CancellationToken>()).Returns(_ => NewCertificate());
    }

    private static Batch NewBatch(int? orgId) =>
        new(BatchId, 1, "B-4", 100m, orgId, null, null, null, DateTime.UtcNow);

    private static Certificate NewCertificate() =>
        new(CertId, BatchId, null, "VIETGAP", "https://f/x.pdf", "C-9", DateTime.UtcNow,
            DateTime.UtcNow.AddDays(-1), DateTime.UtcNow.AddYears(1), "ACTIVE", null);

    private void Arrange(string role, int? userOrg, int? batchOrg)
    {
        _current.Role.Returns(role);
        _current.OrganizationId.Returns(userOrg);
        _current.UserId.Returns(7);
        _batches.GetByIdAsync(BatchId, Arg.Any<CancellationToken>()).Returns(NewBatch(batchOrg));
    }

    public static TheoryData<string, int?, int?, bool> Scopes => new()
    {
        { Roles.OrgAdmin, 1, 1, true },
        { Roles.OrgAdmin, 1, 2, false },
        { Roles.Admin, null, 2, true },
        { Roles.Inspector, 3, 2, true },
    };

    private async Task AssertScope(Func<Task> act, bool allowed)
    {
        if (allowed) { await act(); return; }
        var ex = await Assert.ThrowsAsync<AppException>(act);
        Assert.Equal(403, ex.StatusCode);
    }

    [Theory, MemberData(nameof(Scopes))]
    public Task ListInspections_RespectsOrgScope(string role, int? userOrg, int? batchOrg, bool allowed)
    {
        Arrange(role, userOrg, batchOrg);
        return AssertScope(() => _sut.Handle(new ListInspectionsQuery(BatchId), default), allowed);
    }

    [Theory, MemberData(nameof(Scopes))]
    public Task GetInspection_RespectsOrgScope(string role, int? userOrg, int? batchOrg, bool allowed)
    {
        Arrange(role, userOrg, batchOrg);
        return AssertScope(() => _sut.Handle(new GetInspectionQuery(InspId), default), allowed);
    }

    [Theory, MemberData(nameof(Scopes))]
    public Task ListCertificates_RespectsOrgScope(string role, int? userOrg, int? batchOrg, bool allowed)
    {
        Arrange(role, userOrg, batchOrg);
        return AssertScope(() => _sut.Handle(new ListCertificatesQuery(BatchId), default), allowed);
    }

    [Theory, MemberData(nameof(Scopes))]
    public async Task RevokeCertificate_RespectsOrgScope(string role, int? userOrg, int? batchOrg, bool allowed)
    {
        Arrange(role, userOrg, batchOrg);
        await AssertScope(() => _sut.Handle(new RevokeCertificateCommand(CertId), default), allowed);
        await _certificates.Received(allowed ? 1 : 0).UpdateAsync(Arg.Any<Certificate>(), Arg.Any<CancellationToken>());
    }

    [Theory, MemberData(nameof(Scopes))]
    public async Task UpdateCertificate_RespectsOrgScope(string role, int? userOrg, int? batchOrg, bool allowed)
    {
        Arrange(role, userOrg, batchOrg);
        var cmd = new UpdateCertificateCommand(CertId, DateTime.UtcNow, DateTime.UtcNow.AddYears(2));
        await AssertScope(() => _sut.Handle(cmd, default), allowed);
        await _certificates.Received(allowed ? 1 : 0).UpdateAsync(Arg.Any<Certificate>(), Arg.Any<CancellationToken>());
    }

    [Theory]
    [InlineData(Roles.Farmer)]
    [InlineData(Roles.Operator)]
    public async Task RevokeCertificate_ForbidsOtherRoles(string role)
    {
        Arrange(role, 1, 1);
        var ex = await Assert.ThrowsAsync<AppException>(() => _sut.Handle(new RevokeCertificateCommand(CertId), default));
        Assert.Equal(403, ex.StatusCode);
    }

    [Theory]
    [InlineData(Roles.Admin)]
    [InlineData(Roles.OrgAdmin)]
    [InlineData(Roles.Farmer)]
    public async Task CreateInspectionAndCertificate_RequireInspector(string role)
    {
        Arrange(role, 1, 1);
        await Assert.ThrowsAsync<AppException>(() => _sut.Handle(new CreateInspectionCommand(BatchId, "PASS", null), default));
        var cert = new CreateCertificateCommand(BatchId, null, "VIETGAP", "u", "C-1", DateTime.UtcNow, DateTime.UtcNow.AddYears(1));
        await Assert.ThrowsAsync<AppException>(() => _sut.Handle(cert, default));
        await _inspections.DidNotReceiveWithAnyArgs().AddWithEventAsync(default!, default!, default);
        await _certificates.DidNotReceiveWithAnyArgs().AddAsync(default!, default);
    }

    [Fact]
    public async Task CreateInspection_WritesRealInspectionIdIntoEvent()
    {
        Arrange(Roles.Inspector, 3, 1);
        _users.GetByIdAsync(7, Arg.Any<CancellationToken>())
            .Returns(new User(7, "Insp", "i@test", "h", Roles.Inspector, 3, true, DateTime.UtcNow));
        _events.GetLatestHashAsync(BatchId, Arg.Any<CancellationToken>()).Returns("prev-hash");
        SupplyChainEvent? built = null;
        _inspections.AddWithEventAsync(Arg.Any<Inspection>(), Arg.Any<Func<int, SupplyChainEvent>>(), Arg.Any<CancellationToken>())
            .Returns(ci =>
            {
                built = ci.Arg<Func<int, SupplyChainEvent>>()(42);
                var i = ci.Arg<Inspection>();
                return new Inspection(42, i.BatchId, i.InspectorId, i.Result, i.Notes, i.CreatedAt);
            });

        var dto = await _sut.Handle(new CreateInspectionCommand(BatchId, "pass", "ok"), default);

        Assert.Equal(42, dto.InspectionId);
        Assert.NotNull(built);
        Assert.Equal("INSPECT", built!.EventType);
        Assert.Equal("prev-hash", built.PreviousHash);
        using var doc = JsonDocument.Parse(built.EventData!);
        Assert.Equal(42, doc.RootElement.GetProperty("inspectionId").GetInt32());
        Assert.Equal(dto.Result, doc.RootElement.GetProperty("result").GetString());
    }

    [Fact]
    public async Task CreateInspection_ThrowsNotFound_ForMissingBatch()
    {
        Arrange(Roles.Inspector, 3, 1);
        _batches.GetByIdAsync(BatchId, Arg.Any<CancellationToken>()).Returns((Batch?)null);
        await Assert.ThrowsAsync<NotFoundException>(() => _sut.Handle(new CreateInspectionCommand(BatchId, "PASS", null), default));
    }

    [Fact]
    public async Task CreateCertificate_ThrowsConflict_WhenNumberExists()
    {
        Arrange(Roles.Inspector, 3, 1);
        _certificates.CertificateNumberExistsAsync("C-1", Arg.Any<CancellationToken>()).Returns(true);
        var cmd = new CreateCertificateCommand(BatchId, null, "VIETGAP", "u", " C-1 ", DateTime.UtcNow, DateTime.UtcNow.AddYears(1));
        var ex = await Assert.ThrowsAsync<AppException>(() => _sut.Handle(cmd, default));
        Assert.Equal(409, ex.StatusCode);
    }

    [Fact]
    public async Task CreateCertificate_Rejects_InspectionFromOtherBatch()
    {
        Arrange(Roles.Inspector, 3, 1);
        _inspections.GetByIdAsync(99, Arg.Any<CancellationToken>()).Returns(new Inspection(99, BatchId + 1, 7, "PASS", null, DateTime.UtcNow));
        var cmd = new CreateCertificateCommand(BatchId, 99, "VIETGAP", "u", "C-2", DateTime.UtcNow, DateTime.UtcNow.AddYears(1));
        await Assert.ThrowsAsync<ArgumentException>(() => _sut.Handle(cmd, default));
    }
}
