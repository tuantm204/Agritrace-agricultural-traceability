using AgriTrace.Domain.Entities;

namespace AgriTrace.Domain.Tests;

public class SupplyChainEventTests
{
    private const string MergeData = "{\"sources\": [{\"batchId\": 2, \"quantity\": 80}, {\"batchId\": 3, \"quantity\": 120}]}";

    [Fact]
    public void ComputeHash_UsesUtf8_NotUtf16()
    {
        var hash = SupplyChainEvent.ComputeHash(null, MergeData, "MERGE");
        Assert.Equal("025e1a127076a91684f576d35c395f939c21fd531e8ce67148fd52c4d981b344", hash);
        Assert.NotEqual("18128695758a5f9e5e6aa7c6b1e58ba0aafe4ecf71ad5bef43589855a6983f4f", hash);
    }

    [Fact]
    public void ComputeHash_IsLowercaseHex64()
    {
        var hash = SupplyChainEvent.ComputeHash("abc", "{\"note\":\"Thu hoạch\"}", "HARVEST");
        Assert.Matches("^[0-9a-f]{64}$", hash);
    }

    [Fact]
    public void Constructor_ComputesHash_AndLinksChain()
    {
        var now = DateTime.UtcNow;
        var first = new SupplyChainEvent(1, "HARVEST", 1, 1, "{\"kg\":500}", "Sơn La", null, now);
        var second = new SupplyChainEvent(1, "PROCESS", 2, 4, "{\"t\":25}", null, first.CurrentHash, now);

        Assert.True(first.HasValidHash());
        Assert.True(second.HasValidHash());
        Assert.Equal(first.CurrentHash, second.PreviousHash);
        Assert.NotEqual(first.CurrentHash, second.CurrentHash);
    }

    [Fact]
    public void HasValidHash_False_WhenEventDataTampered()
    {
        var original = new SupplyChainEvent(1, "INSPECT", 1, 1, "{\"result\":\"PASS\"}", null, null, DateTime.UtcNow);
        var tampered = new SupplyChainEvent(10, 1, "INSPECT", 1, 1, "{\"result\":\"FAIL\"}", null, null, original.CurrentHash, original.CreatedAt);
        Assert.False(tampered.HasValidHash());
    }

    [Theory]
    [InlineData(0, 1, 1)]
    [InlineData(1, 0, 1)]
    [InlineData(1, 1, 0)]
    public void Constructor_RejectsInvalidIds(int batchId, int orgId, int userId)
    {
        Assert.Throws<ArgumentException>(() => new SupplyChainEvent(batchId, "HARVEST", orgId, userId, null, null, null, DateTime.UtcNow));
    }
}
