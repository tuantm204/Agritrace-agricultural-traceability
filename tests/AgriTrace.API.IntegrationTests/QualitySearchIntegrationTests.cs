using System.Net;
using System.Net.Http.Headers;
using System.Text.Json;
using AgriTrace.Application.Abstractions;
using AgriTrace.Domain.Interfaces;
using AgriTrace.Infrastructure.Sqlserver.Models;
using AgriTrace.Infrastructure.Sqlserver.Persistence;
using Microsoft.Extensions.DependencyInjection;

namespace AgriTrace.API.IntegrationTests;

[Collection(ApiCollection.Name)]
public class QualitySearchIntegrationTests(ApiFactory factory)
{
    private readonly HttpClient _client = factory.CreateClient();

    private sealed record Org(int OrgId, int BatchId, string BatchCode, int InspectorId, int OrgAdminId, int FarmerId);

    private async Task<Org> SeedOrgAsync()
    {
        using var scope = factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        var tag = Guid.NewGuid().ToString("N")[..8];
        var org = new OrganizationDataModel { Name = $"HTX {tag}", Type = "FARM", Status = "ACTIVE", CreatedAt = DateTime.UtcNow };
        db.Organizations.Add(org);
        await db.SaveChangesAsync();
        UserDataModel NewUser(string role) => new()
        {
            FullName = $"{role} {tag}", Email = $"{role.ToLowerInvariant()}-{tag}@it.test", Role = role,
            OrganizationId = org.Id, IsActive = true, CreatedAt = DateTime.UtcNow,
        };
        var inspector = NewUser("INSPECTOR");
        var orgAdmin = NewUser("ORGADMIN");
        var farmer = NewUser("FARMER");
        var product = new ProductDataModel { Name = "Cà chua", Category = "Rau củ", Unit = "kg", OrganizationId = org.Id };
        db.Users.AddRange(inspector, orgAdmin, farmer);
        db.Products.Add(product);
        await db.SaveChangesAsync();
        var batch = new BatchDataModel { ProductId = product.Id, BatchCode = $"QS-{tag}", Quantity = 10m, CurrentOrganizationId = org.Id, CreatedAt = DateTime.UtcNow };
        db.Batches.Add(batch);
        await db.SaveChangesAsync();

        var now = DateTime.UtcNow;
        var inspection = new InspectionDataModel { BatchId = batch.Id, InspectorId = inspector.Id, Result = "PASS", CreatedAt = now };
        db.Inspections.Add(inspection);
        await db.SaveChangesAsync();
        CertificateDataModel NewCert(string suffix, DateTime from, DateTime to, string status = "ACTIVE") => new()
        {
            BatchId = batch.Id, InspectionId = inspection.Id, CertificateType = "VietGAP", FileUrl = "https://files.test/c.pdf",
            CertificateNumber = $"QS-{tag}-{suffix}", IssuedAt = now, EffectiveFrom = from, ExpiresAt = to, Status = status,
            RevokedAt = status == "REVOKED" ? now : null,
        };
        db.Certificates.AddRange(
            NewCert("A", now.AddDays(-1), now.AddYears(1)),
            NewCert("E", now.AddYears(-2), now.AddDays(-1)),
            NewCert("P", now.AddDays(5), now.AddYears(1)),
            NewCert("R", now.AddDays(-1), now.AddYears(1), "REVOKED"));
        await db.SaveChangesAsync();
        return new Org(org.Id, batch.Id, batch.BatchCode, inspector.Id, orgAdmin.Id, farmer.Id);
    }

    private async Task<string> TokenFor(int userId)
    {
        using var scope = factory.Services.CreateScope();
        var user = await scope.ServiceProvider.GetRequiredService<IUserRepository>().GetByIdAsync(userId)
            ?? throw new InvalidOperationException($"Seeded user {userId} not found.");
        return scope.ServiceProvider.GetRequiredService<ITokenService>().CreateAccessToken(user, null).Token;
    }

    private async Task<(HttpStatusCode Status, JsonElement Body)> GetAsync(string url, int? userId)
    {
        using var req = new HttpRequestMessage(HttpMethod.Get, url);
        if (userId is int id) req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", await TokenFor(id));
        var res = await _client.SendAsync(req);
        var text = await res.Content.ReadAsStringAsync();
        return (res.StatusCode, string.IsNullOrEmpty(text) ? default : JsonDocument.Parse(text).RootElement.Clone());
    }

    private static JsonElement Result(JsonElement body) => body.GetProperty("result");
    private static int Total(JsonElement body) => Result(body).GetProperty("totalCount").GetInt32();
    private static IEnumerable<JsonElement> Items(JsonElement body) => Result(body).GetProperty("items").EnumerateArray();

    [Fact]
    public async Task OrgAdmin_SeesOnlyOwnOrganization()
    {
        var mine = await SeedOrgAsync();
        var other = await SeedOrgAsync();

        var (ownStatus, own) = await GetAsync($"/api/inspections?batchId={mine.BatchId}", mine.OrgAdminId);
        Assert.Equal(HttpStatusCode.OK, ownStatus);
        Assert.Equal(1, Total(own));

        var (_, foreign) = await GetAsync($"/api/inspections?batchId={other.BatchId}", mine.OrgAdminId);
        Assert.Equal(0, Total(foreign));

        var (_, all) = await GetAsync("/api/inspections?pageSize=100", mine.OrgAdminId);
        Assert.DoesNotContain(Items(all), i => i.GetProperty("batchId").GetInt32() == other.BatchId);

        var (_, certs) = await GetAsync($"/api/certificates?batchId={other.BatchId}", mine.OrgAdminId);
        Assert.Equal(0, Total(certs));
    }

    [Fact]
    public async Task Inspector_SeesOtherOrganizations_WithBatchCode()
    {
        var target = await SeedOrgAsync();
        var viewer = await SeedOrgAsync();

        var (status, body) = await GetAsync($"/api/inspections?batchId={target.BatchId}&result=pass", viewer.InspectorId);
        Assert.Equal(HttpStatusCode.OK, status);
        var item = Assert.Single(Items(body));
        Assert.Equal(target.BatchCode, item.GetProperty("batchCode").GetString());
        Assert.Equal("PASS", item.GetProperty("result").GetString());

        var (_, certs) = await GetAsync($"/api/certificates?batchId={target.BatchId}", viewer.InspectorId);
        Assert.Equal(4, Total(certs));
        Assert.All(Items(certs), c => Assert.Equal(target.BatchCode, c.GetProperty("batchCode").GetString()));
    }

    [Theory]
    [InlineData("ACTIVE")]
    [InlineData("EXPIRED")]
    [InlineData("PENDING")]
    [InlineData("REVOKED")]
    public async Task CertificateStatusFilter_MatchesEffectiveStatus(string status)
    {
        var org = await SeedOrgAsync();
        var (code, body) = await GetAsync($"/api/certificates?batchId={org.BatchId}&status={status.ToLowerInvariant()}", org.InspectorId);
        Assert.Equal(HttpStatusCode.OK, code);
        var cert = Assert.Single(Items(body));
        Assert.Equal(status, cert.GetProperty("status").GetString());
    }

    [Fact]
    public async Task Paging_ReturnsRequestedSliceAndTotal()
    {
        var org = await SeedOrgAsync();
        var (_, body) = await GetAsync($"/api/certificates?batchId={org.BatchId}&page=2&pageSize=3", org.InspectorId);
        Assert.Equal(4, Total(body));
        Assert.Single(Items(body));
        Assert.Equal(2, Result(body).GetProperty("page").GetInt32());
    }

    [Fact]
    public async Task Errors_AreMappedToStatusCodes()
    {
        var org = await SeedOrgAsync();
        Assert.Equal(HttpStatusCode.Unauthorized, (await GetAsync("/api/inspections", null)).Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await GetAsync("/api/inspections", org.FarmerId)).Status);
        Assert.Equal(HttpStatusCode.Forbidden, (await GetAsync("/api/certificates", org.FarmerId)).Status);
        Assert.Equal(HttpStatusCode.BadRequest, (await GetAsync("/api/inspections?result=OK", org.InspectorId)).Status);
        Assert.Equal(HttpStatusCode.BadRequest, (await GetAsync("/api/certificates?status=DRAFT", org.InspectorId)).Status);
        Assert.Equal(HttpStatusCode.BadRequest,
            (await GetAsync("/api/inspections?fromDate=2026-12-10&toDate=2026-12-01", org.InspectorId)).Status);
    }
}
