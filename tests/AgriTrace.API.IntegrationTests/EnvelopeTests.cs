using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;

namespace AgriTrace.API.IntegrationTests;

[Collection(ApiCollection.Name)]
public class EnvelopeTests(ApiFactory factory)
{
    private readonly HttpClient _client = factory.CreateClient();

    private static async Task<JsonElement> Body(HttpResponseMessage r) =>
        JsonDocument.Parse(await r.Content.ReadAsStringAsync()).RootElement.Clone();

    private static int Code(JsonElement e)
    {
        var p = e.GetProperty("statusCode");
        return p.ValueKind == JsonValueKind.Number ? p.GetInt32() : (int)Enum.Parse<HttpStatusCode>(p.GetString()!);
    }

    private static void AssertFail(JsonElement e, HttpStatusCode code)
    {
        Assert.Equal((int)code, Code(e));
        Assert.False(e.GetProperty("isSuccess").GetBoolean());
        Assert.NotEmpty(e.GetProperty("errorMessages").EnumerateArray());
        Assert.Equal(JsonValueKind.Null, e.GetProperty("result").ValueKind);
    }

    [Fact]
    public async Task CreateThenGetFarm_ReturnsWrappedSuccess()
    {
        var create = await _client.PostAsJsonAsync("/api/farms", new { name = "Nông trại IT", location = "Sơn La" });
        Assert.Equal(HttpStatusCode.Created, create.StatusCode);
        var created = await Body(create);
        Assert.Equal(201, Code(created));
        Assert.True(created.GetProperty("isSuccess").GetBoolean());
        Assert.Empty(created.GetProperty("errorMessages").EnumerateArray());
        var id = created.GetProperty("result").GetProperty("id").GetGuid();

        var get = await _client.GetAsync($"/api/farms/{id}");
        Assert.Equal(HttpStatusCode.OK, get.StatusCode);
        var body = await Body(get);
        Assert.Equal(200, Code(body));
        Assert.Equal("Nông trại IT", body.GetProperty("result").GetProperty("name").GetString());
    }

    [Fact]
    public async Task GetMissingFarm_Returns404Envelope()
    {
        var r = await _client.GetAsync($"/api/farms/{Guid.NewGuid()}");
        Assert.Equal(HttpStatusCode.NotFound, r.StatusCode);
        AssertFail(await Body(r), HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task PublicTrace_MissingBatch_Returns404Envelope_Anonymously()
    {
        var r = await _client.GetAsync("/api/public/trace/999999");
        Assert.Equal(HttpStatusCode.NotFound, r.StatusCode);
        AssertFail(await Body(r), HttpStatusCode.NotFound);
    }

    [Fact]
    public async Task CreateFarm_DomainValidationError_Returns400Envelope()
    {
        var r = await _client.PostAsJsonAsync("/api/farms", new { name = "   ", location = "Sơn La" });
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
        AssertFail(await Body(r), HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task CreateFarm_MalformedJson_Returns400()
    {
        var r = await _client.PostAsync("/api/farms", new StringContent("{bad", Encoding.UTF8, "application/json"));
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
    }

    [Fact]
    public async Task ProtectedRoute_WithoutToken_Returns401()
    {
        var r = await _client.GetAsync("/api/auth/me");
        Assert.Equal(HttpStatusCode.Unauthorized, r.StatusCode);
    }
}
