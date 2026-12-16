using System.Net;
using System.Text.Json;
using AgriTrace.Domain.Interfaces;
using AgriTrace.Infrastructure.Sqlserver.Models;
using AgriTrace.Infrastructure.Sqlserver.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using StackExchange.Redis;

namespace AgriTrace.API.IntegrationTests;

[Collection(ApiCollection.Name)]
public class SeasonTraceIntegrationTests(ApiFactory factory)
{
    private readonly HttpClient _client = factory.CreateClient();
    private IDatabase Redis => factory.Services.GetRequiredService<IConnectionMultiplexer>().GetDatabase();

    private async Task<(int SeasonId, int BatchId, int UserId)> SeedAsync()
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var tag = Guid.NewGuid().ToString("N")[..8];
        var org = new OrganizationDataModel { Name = $"HTX {tag}", Type = "FARM", Status = "ACTIVE", CreatedAt = DateTime.UtcNow };
        db.Organizations.Add(org);
        await db.SaveChangesAsync();
        var product = new ProductDataModel { Name = "Cà chua", Category = "Rau củ", Unit = "kg", OrganizationId = org.Id };
        var user = new UserDataModel { FullName = "QA", Email = $"{tag}@it.test", Role = "FARMER", OrganizationId = org.Id, IsActive = true, CreatedAt = DateTime.UtcNow };
        db.Products.Add(product);
        db.Users.Add(user);
        await db.SaveChangesAsync();
        var season = new CropSeasonDataModel
        {
            SeasonCode = $"IT-{tag}", Name = "Vụ IT", OrganizationId = org.Id, ProductId = product.Id, PlotName = "Lô IT",
            AreaHectares = 1m, StartDate = new DateTime(2026, 11, 1), ActualHarvestDate = new DateTime(2026, 12, 1),
            ActualYieldKg = 100m, Status = "HARVESTED", CreatedBy = user.Id, CreatedAt = DateTime.UtcNow,
        };
        db.CropSeasons.Add(season);
        await db.SaveChangesAsync();
        var batch = new BatchDataModel
        {
            ProductId = product.Id, BatchCode = $"IT-{tag}", Quantity = 10m, CurrentOrganizationId = org.Id,
            SeasonId = season.Id, CreatedAt = DateTime.UtcNow,
        };
        db.Batches.Add(batch);
        await db.SaveChangesAsync();
        return (season.Id, batch.Id, user.Id);
    }

    private static SeasonLogDataModel NewLog(int seasonId, int userId) => new()
    {
        SeasonId = seasonId, ActivityType = "OTHER", ActivityDate = new DateTime(2026, 12, 2), Description = "Đóng gói",
        CreatedBy = userId, CreatedAt = DateTime.UtcNow,
    };

    private async Task<JsonElement> TraceAsync(int batchId)
    {
        var r = await _client.GetAsync($"/api/public/trace/{batchId}");
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        return JsonDocument.Parse(await r.Content.ReadAsStringAsync()).RootElement.GetProperty("result").Clone();
    }

    [Fact]
    public async Task NewSeasonLog_InvalidatesTraceCacheOfSeasonBatches()
    {
        var (seasonId, batchId, userId) = await SeedAsync();
        var key = $"trace:{batchId}";
        Assert.Empty((await TraceAsync(batchId)).GetProperty("season").GetProperty("logs").EnumerateArray());
        Assert.True(await Redis.KeyExistsAsync(key));

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            db.SeasonLogs.Add(NewLog(seasonId, userId));
            await db.SaveChangesAsync();
        }

        Assert.False(await Redis.KeyExistsAsync(key));
        var log = Assert.Single((await TraceAsync(batchId)).GetProperty("season").GetProperty("logs").EnumerateArray());
        Assert.Equal("OTHER", log.GetProperty("activityType").GetString());
    }

    [Fact]
    public async Task SeasonUpdate_InvalidatesTraceCache()
    {
        var (seasonId, batchId, _) = await SeedAsync();
        var key = $"trace:{batchId}";
        await TraceAsync(batchId);
        Assert.True(await Redis.KeyExistsAsync(key));

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            var row = await db.CropSeasons.SingleAsync(s => s.Id == seasonId);
            row.Status = "CLOSED";
            await db.SaveChangesAsync();
        }

        Assert.False(await Redis.KeyExistsAsync(key));
        Assert.Equal("CLOSED", (await TraceAsync(batchId)).GetProperty("season").GetProperty("status").GetString());
    }

    [Fact]
    public async Task SeasonLogInsideTransaction_InvalidatesOnlyAfterCommit()
    {
        var (seasonId, batchId, userId) = await SeedAsync();
        var key = $"trace:{batchId}";
        await TraceAsync(batchId);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        await using var tx = await db.Database.BeginTransactionAsync();
        db.SeasonLogs.Add(NewLog(seasonId, userId));
        await db.SaveChangesAsync();
        Assert.True(await Redis.KeyExistsAsync(key));
        await tx.CommitAsync();
        Assert.False(await Redis.KeyExistsAsync(key));
    }

    [Fact]
    public async Task AllocatedQuantity_CountsOriginalHarvest_IgnoresSplitAndMergeOutputs()
    {
        var (seasonId, originId, _) = await SeedAsync();
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var origin = await db.Batches.SingleAsync(b => b.Id == originId);
        var tag = Guid.NewGuid().ToString("N")[..8];

        // Lô gốc 10 kg tách 4 kg sang lô con, rồi lô con gộp 3 kg sang lô mới; thêm một lô gốc 5 kg.
        origin.Quantity = 6m;
        var child = new BatchDataModel { ProductId = origin.ProductId, BatchCode = $"IT-C-{tag}", Quantity = 1m, CurrentOrganizationId = origin.CurrentOrganizationId, ParentBatchId = origin.Id, RootBatchId = origin.Id, SeasonId = seasonId, CreatedAt = DateTime.UtcNow };
        var merged = new BatchDataModel { ProductId = origin.ProductId, BatchCode = $"IT-M-{tag}", Quantity = 3m, CurrentOrganizationId = origin.CurrentOrganizationId, RootBatchId = origin.Id, SeasonId = seasonId, CreatedAt = DateTime.UtcNow };
        var second = new BatchDataModel { ProductId = origin.ProductId, BatchCode = $"IT-S-{tag}", Quantity = 5m, CurrentOrganizationId = origin.CurrentOrganizationId, SeasonId = seasonId, CreatedAt = DateTime.UtcNow };
        db.Batches.AddRange(child, merged, second);
        await db.SaveChangesAsync();
        db.BatchRelations.AddRange(
            new BatchRelationDataModel { SourceBatchId = origin.Id, TargetBatchId = child.Id, RelationType = "SPLIT", Quantity = 4m, CreatedAt = DateTime.UtcNow },
            new BatchRelationDataModel { SourceBatchId = child.Id, TargetBatchId = merged.Id, RelationType = "MERGE", Quantity = 3m, CreatedAt = DateTime.UtcNow });
        await db.SaveChangesAsync();

        var repo = scope.ServiceProvider.GetRequiredService<IBatchRepository>();
        Assert.Equal(15m, await repo.GetSeasonAllocatedQuantityAsync(seasonId));
    }
}
