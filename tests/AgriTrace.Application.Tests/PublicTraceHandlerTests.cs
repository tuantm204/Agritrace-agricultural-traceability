using AgriTrace.Application.Abstractions;
using AgriTrace.Application.Common.Exceptions;
using AgriTrace.Application.Features.PublicTrace;
using AgriTrace.Domain.Interfaces;
using NSubstitute;

namespace AgriTrace.Application.Tests.PublicTrace;

public class GetPublicTraceHandlerTests
{
    private readonly IPublicTraceRepository _repo = Substitute.For<IPublicTraceRepository>();
    private readonly ICacheService _cache = Substitute.For<ICacheService>();
    private readonly GetPublicTraceHandler _sut;

    public GetPublicTraceHandlerTests()
    {
        _sut = new GetPublicTraceHandler(_repo, _cache);
        _cache.GetAsync<PublicTraceDto>(Arg.Any<string>(), Arg.Any<CancellationToken>()).Returns((PublicTraceDto?)null);
    }

    private void ArrangeBatch(params PublicCertificateData[] certs)
    {
        var now = DateTime.UtcNow;
        _repo.GetBatchAsync(1, Arg.Any<CancellationToken>())
            .Returns(new PublicBatchData(1, "B-1", "Cà chua", "Rau củ", 100m, "HTX A", "QR-1", now));
        _repo.GetEventsAsync(1, Arg.Any<CancellationToken>())
            .Returns(new List<PublicEventData> { new("HARVEST", "HTX A", "Sơn La", now), new("TRANSFER", "Kho B", null, now) });
        _repo.GetInspectionsAsync(1, Arg.Any<CancellationToken>()).Returns(new List<PublicInspectionData> { new("PASS", now) });
        _repo.GetCertificatesAsync(1, Arg.Any<DateTime>(), Arg.Any<CancellationToken>()).Returns(certs.ToList());
        _repo.GetRecallsAsync(1, Arg.Any<CancellationToken>()).Returns(new List<PublicRecallData> { new("Nhiễm khuẩn", "HIGH", "OPEN", now) });
    }

    [Fact]
    public async Task Handle_ThrowsNotFound_ForMissingBatch()
    {
        _repo.GetBatchAsync(1, Arg.Any<CancellationToken>()).Returns((PublicBatchData?)null);
        await Assert.ThrowsAsync<NotFoundException>(() => _sut.Handle(new GetPublicTraceQuery(1), default));
        await _repo.DidNotReceiveWithAnyArgs().GetEventsAsync(default, default);
        await _cache.DidNotReceiveWithAnyArgs().SetAsync<PublicTraceDto>(default!, default!, default, default);
    }

    [Fact]
    public async Task Handle_MapsAllSections()
    {
        var now = DateTime.UtcNow;
        ArrangeBatch(new PublicCertificateData("VIETGAP", now, now.AddYears(1), "ACTIVE"));

        var dto = await _sut.Handle(new GetPublicTraceQuery(1), default);

        Assert.Equal("B-1", dto.Batch.BatchCode);
        Assert.Equal("HTX A", dto.Batch.CurrentOrganizationName);
        Assert.Equal(new[] { "HARVEST", "TRANSFER" }, dto.Events.Select(e => e.EventType));
        Assert.Equal("PASS", Assert.Single(dto.Inspections).Result);
        Assert.Equal("ACTIVE", Assert.Single(dto.Certificates).Status);
        Assert.Equal("OPEN", Assert.Single(dto.Recalls).Status);
    }

    [Fact]
    public async Task Handle_ReturnsCached_WithoutHittingRepository()
    {
        var cached = new PublicTraceDto(new PublicTraceBatchDto(1, "B-1", null, null, 1m, null, null, DateTime.UtcNow),
            [], [], [], []);
        _cache.GetAsync<PublicTraceDto>("trace:1", Arg.Any<CancellationToken>()).Returns(cached);

        var dto = await _sut.Handle(new GetPublicTraceQuery(1), default);

        Assert.Same(cached, dto);
        await _repo.DidNotReceiveWithAnyArgs().GetBatchAsync(default, default);
    }

    [Fact]
    public async Task Handle_OnMiss_StoresWithDefaultTtl()
    {
        var now = DateTime.UtcNow;
        ArrangeBatch(new PublicCertificateData("VIETGAP", now, now.AddYears(1), "ACTIVE"));

        var dto = await _sut.Handle(new GetPublicTraceQuery(1), default);

        await _cache.Received(1).SetAsync("trace:1", dto, GetPublicTraceHandler.CacheTtl, Arg.Any<CancellationToken>());
    }

    [Fact]
    public async Task Handle_CapsTtl_AtNearestCertificateExpiry()
    {
        var now = DateTime.UtcNow;
        ArrangeBatch(new PublicCertificateData("VIETGAP", now.AddDays(-1), now.AddMinutes(3), "ACTIVE"));

        await _sut.Handle(new GetPublicTraceQuery(1), default);

        await _cache.Received(1).SetAsync("trace:1", Arg.Any<PublicTraceDto>(),
            Arg.Is<TimeSpan>(t => t > TimeSpan.Zero && t <= TimeSpan.FromMinutes(3)), Arg.Any<CancellationToken>());
    }
}
