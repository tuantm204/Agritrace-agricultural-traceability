using System.Net;
using System.Text.Json;
using AgriTrace.Infrastructure.Sqlserver.Models;
using AgriTrace.Infrastructure.Sqlserver.Persistence;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using StackExchange.Redis;

namespace AgriTrace.API.IntegrationTests;

[Collection(ApiCollection.Name)]
public class PublicTraceCacheTests(ApiFactory factory)
{
    private readonly HttpClient _client = factory.CreateClient();
    private IDatabase Redis => factory.Services.GetRequiredService<IConnectionMultiplexer>().GetDatabase();

    private async Task<(int BatchId, int UserId, string Code)> SeedBatchAsync()
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var tag = Guid.NewGuid().ToString("N")[..8];
        var org = new OrganizationDataModel { Name = $"HTX {tag}", Type = "FARM", Status = "ACTIVE", CreatedAt = DateTime.UtcNow };
        db.Organizations.Add(org);
        await db.SaveChangesAsync();
        var product = new ProductDataModel { Name = "Cà chua", Category = "Rau củ", Unit = "kg", OrganizationId = org.Id };
        var user = new UserDataModel { FullName = "QA", Email = $"{tag}@it.test", Role = "ORGADMIN", OrganizationId = org.Id, IsActive = true, CreatedAt = DateTime.UtcNow };
        db.Products.Add(product);
        db.Users.Add(user);
        await db.SaveChangesAsync();
        var batch = new BatchDataModel { ProductId = product.Id, BatchCode = $"IT-{tag}", Quantity = 10m, CurrentOrganizationId = org.Id, CreatedAt = DateTime.UtcNow };
        db.Batches.Add(batch);
        await db.SaveChangesAsync();
        return (batch.Id, user.Id, batch.BatchCode);
    }

    private static RecallDataModel NewRecall(int batchId, int userId) =>
        new() { BatchId = batchId, Reason = "Nhiễm khuẩn", Severity = "HIGH", CreatedBy = userId, Status = "OPEN" };

    private static async Task<JsonElement> TraceAsync(HttpClient client, int batchId)
    {
        var r = await client.GetAsync($"/api/public/trace/{batchId}");
        Assert.Equal(HttpStatusCode.OK, r.StatusCode);
        return JsonDocument.Parse(await r.Content.ReadAsStringAsync()).RootElement.GetProperty("result").Clone();
    }

    [Fact]
    public async Task NewRecall_IsVisibleImmediately_NotServedFromStaleCache()
    {
        var (batchId, userId, _) = await SeedBatchAsync();
        var key = $"trace:{batchId}";

        Assert.Empty((await TraceAsync(_client, batchId)).GetProperty("recalls").EnumerateArray());
        Assert.True(await Redis.KeyExistsAsync(key));
        Assert.True((await Redis.KeyTimeToLiveAsync(key))!.Value <= TimeSpan.FromMinutes(15));

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            db.Recalls.Add(NewRecall(batchId, userId));
            await db.SaveChangesAsync();
        }

        Assert.False(await Redis.KeyExistsAsync(key));
        var recall = Assert.Single((await TraceAsync(_client, batchId)).GetProperty("recalls").EnumerateArray());
        Assert.Equal("OPEN", recall.GetProperty("status").GetString());

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            var row = await db.Recalls.SingleAsync(x => x.BatchId == batchId);
            row.Status = "RESOLVED";
            row.ResolvedAt = DateTime.UtcNow;
            await db.SaveChangesAsync();
        }

        recall = Assert.Single((await TraceAsync(_client, batchId)).GetProperty("recalls").EnumerateArray());
        Assert.Equal("RESOLVED", recall.GetProperty("status").GetString());
    }

    [Fact]
    public async Task InvalidationInsideTransaction_WaitsForCommit()
    {
        var (batchId, userId, _) = await SeedBatchAsync();
        var key = $"trace:{batchId}";
        await TraceAsync(_client, batchId);

        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        await using var tx = await db.Database.BeginTransactionAsync();
        db.Recalls.Add(NewRecall(batchId, userId));
        await db.SaveChangesAsync();
        Assert.True(await Redis.KeyExistsAsync(key));
        await tx.CommitAsync();
        Assert.False(await Redis.KeyExistsAsync(key));
    }

    [Fact]
    public async Task RolledBackWrite_KeepsCacheAndData()
    {
        var (batchId, userId, _) = await SeedBatchAsync();
        var key = $"trace:{batchId}";
        await TraceAsync(_client, batchId);

        using (var scope = factory.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
            await using var tx = await db.Database.BeginTransactionAsync();
            db.Recalls.Add(NewRecall(batchId, userId));
            await db.SaveChangesAsync();
            await tx.RollbackAsync();
        }

        Assert.True(await Redis.KeyExistsAsync(key));
        Assert.Empty((await TraceAsync(_client, batchId)).GetProperty("recalls").EnumerateArray());
    }

    [Fact]
    public async Task RedisDown_FallsBackToDatabase()
    {
        var (batchId, _, code) = await SeedBatchAsync();
        await using var broken = factory.WithWebHostBuilder(b => b.UseSetting("Redis:ConnectionString", "127.0.0.1:1"));
        var client = broken.CreateClient();

        var first = await TraceAsync(client, batchId);
        var second = await TraceAsync(client, batchId);

        Assert.Equal(code, first.GetProperty("batch").GetProperty("batchCode").GetString());
        Assert.Equal(code, second.GetProperty("batch").GetProperty("batchCode").GetString());
    }
}
