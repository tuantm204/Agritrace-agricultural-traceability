using AgriTrace.Application.Abstractions;
using AgriTrace.Application.Common.Exceptions;
using AgriTrace.Application.Features.Seasons;
using AgriTrace.Domain.Common;
using AgriTrace.Domain.Entities;
using AgriTrace.Domain.Interfaces;
using NSubstitute;
using Xunit;

namespace AgriTrace.Application.Tests.Seasons;

public class SeasonCodeConcurrencyTests
{
    private readonly ICropSeasonRepository _seasons = Substitute.For<ICropSeasonRepository>();
    private readonly IProductRepository _products = Substitute.For<IProductRepository>();
    private readonly IOrganizationRepository _orgs = Substitute.For<IOrganizationRepository>();
    private readonly ICurrentUser _current = Substitute.For<ICurrentUser>();

    private static readonly CropSeasonDetails Details =
        new("Vụ cà chua", "Lô A", null, 1m, null, null, new DateTime(2026, 11, 1), null, null);

    public SeasonCodeConcurrencyTests()
    {
        _current.Role.Returns(Roles.Farmer);
        _current.OrganizationId.Returns(1);
        _current.UserId.Returns(1);
        _products.GetByIdAsync(1, Arg.Any<CancellationToken>()).Returns(new Product(1, "Cà chua", "Rau củ", "kg", 1));
        _orgs.GetByIdAsync(1, Arg.Any<CancellationToken>()).Returns(new Organization(1, "Nông trại A", OrganizationTypes.Farm,
            OrganizationStatuses.Active, DateTime.UtcNow));
    }

    private Task<Contracts.CropSeasonDto> Create(string? code) =>
        new CreateSeasonHandler(_seasons, _products, _orgs, _current).Handle(new CreateSeasonCommand(code, 1, Details), default);

    [Fact]
    public async Task AutoCode_RetriesAfterDuplicateOnInsert()
    {
        _seasons.AddAsync(Arg.Any<CropSeason>(), Arg.Any<CancellationToken>())
            .Returns(_ => throw new DuplicateCodeException("SS"), ci => ci.Arg<CropSeason>());
        var dto = await Create(null);
        Assert.StartsWith($"SS-{DateTime.UtcNow:yyyy}-", dto.SeasonCode);
        await _seasons.ReceivedWithAnyArgs(2).AddAsync(default!, default);
    }

    [Fact]
    public async Task AutoCode_ReturnsConflict_WhenRetriesExhausted()
    {
        _seasons.AddAsync(Arg.Any<CropSeason>(), Arg.Any<CancellationToken>()).Returns<CropSeason>(_ => throw new DuplicateCodeException("SS"));
        var ex = await Assert.ThrowsAsync<AppException>(() => Create(null));
        Assert.Equal(409, ex.StatusCode);
        Assert.Equal("SEASON_CODE_EXISTS", ex.Code);
        await _seasons.ReceivedWithAnyArgs(5).AddAsync(default!, default);
    }

    [Fact]
    public async Task ManualCode_DuplicateOnInsert_ReturnsConflictWithoutRetry()
    {
        _seasons.AddAsync(Arg.Any<CropSeason>(), Arg.Any<CancellationToken>()).Returns<CropSeason>(_ => throw new DuplicateCodeException("VU-01"));
        var ex = await Assert.ThrowsAsync<AppException>(() => Create(" vu-01 "));
        Assert.Equal(409, ex.StatusCode);
        Assert.Contains("VU-01", ex.Message);
        await _seasons.ReceivedWithAnyArgs(1).AddAsync(default!, default);
    }
}
