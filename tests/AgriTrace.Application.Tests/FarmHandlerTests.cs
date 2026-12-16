using AgriTrace.Application.Features.Farms.Commands;
using AgriTrace.Application.Features.Farms.Queries;
using AgriTrace.Application.Mappings;
using AgriTrace.Domain.Entities;
using AgriTrace.Domain.Interfaces;
using Mapster;
using NSubstitute;

namespace AgriTrace.Application.Tests.Farms;

public class FarmHandlerTests
{
    private static readonly object MapsterInit = InitMapster();
    private readonly IFarmService _service = Substitute.For<IFarmService>();

    private static object InitMapster()
    {
        TypeAdapterConfig.GlobalSettings.Scan(typeof(ApplicationMappingRegister).Assembly);
        return new();
    }

    public FarmHandlerTests() => _ = MapsterInit;

    [Fact]
    public async Task CreateFarm_CallsServiceAndMapsDto()
    {
        var farm = new Farm("Nông trại A", "Sơn La");
        _service.CreateFarmAsync("Nông trại A", "Sơn La").Returns(farm);

        var dto = await new CreateFarmCommandHandler(_service).Handle(new CreateFarmCommand("Nông trại A", "Sơn La"), default);

        Assert.Equal(farm.Id, dto.Id);
        Assert.Equal("Nông trại A", dto.Name);
        Assert.Equal("Sơn La", dto.Location);
        await _service.Received(1).CreateFarmAsync("Nông trại A", "Sơn La");
    }

    [Fact]
    public async Task GetFarmById_MapsCrops()
    {
        var farmId = Guid.NewGuid();
        var crop = new Crop(Guid.NewGuid(), farmId, "Cà chua", 2.5m, DateTime.UtcNow, null);
        var farm = new Farm(farmId, "Nông trại A", "Sơn La", DateTime.UtcNow, null, new[] { crop });
        _service.GetFarmByIdAsync(farmId).Returns(farm);

        var dto = await new GetFarmByIdQueryHandler(_service).Handle(new GetFarmByIdQuery(farmId), default);

        Assert.NotNull(dto);
        var c = Assert.Single(dto!.Crops);
        Assert.Equal("Cà chua", c.Name);
        Assert.Equal(2.5m, c.AreaHectares);
        Assert.Equal(farmId, c.FarmId);
    }

    [Fact]
    public async Task GetFarmById_ReturnsNull_WhenMissing()
    {
        _service.GetFarmByIdAsync(Arg.Any<Guid>()).Returns((Farm?)null);
        var dto = await new GetFarmByIdQueryHandler(_service).Handle(new GetFarmByIdQuery(Guid.NewGuid()), default);
        Assert.Null(dto);
    }
}
