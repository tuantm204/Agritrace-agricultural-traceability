using AgriTrace.Domain.Entities;

namespace AgriTrace.Domain.Tests;

public class CertificateTests
{
    private static readonly DateTime From = new(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);
    private static readonly DateTime To = new(2027, 1, 1, 0, 0, 0, DateTimeKind.Utc);

    private static Certificate NewCert() => new(1, null, " VIETGAP ", "https://x.test/c.pdf", "C-1", From, To);

    [Fact]
    public void Constructor_TrimsText_AndStartsActive()
    {
        var c = NewCert();
        Assert.Equal("VIETGAP", c.CertificateType);
        Assert.Equal("ACTIVE", c.Status);
        Assert.Null(c.RevokedAt);
    }

    [Fact]
    public void Constructor_RejectsEffectiveFromAfterExpiry() =>
        Assert.Throws<ArgumentException>(() => new Certificate(1, null, "VIETGAP", "u", "C-1", To, From));

    [Theory]
    [InlineData(0, null)]
    [InlineData(1, 0)]
    public void Constructor_RejectsInvalidIds(int batchId, int? inspectionId) =>
        Assert.Throws<ArgumentException>(() => new Certificate(batchId, inspectionId, "VIETGAP", "u", "C-1", From, To));

    [Theory]
    [InlineData("")]
    [InlineData("   ")]
    public void Constructor_RequiresCertificateNumber(string number) =>
        Assert.Throws<ArgumentException>(() => new Certificate(1, null, "VIETGAP", "u", number, From, To));

    [Fact]
    public void GetEffectiveStatus_DependsOnTime()
    {
        var c = NewCert();
        Assert.Equal("PENDING", c.GetEffectiveStatus(From.AddDays(-1)));
        Assert.Equal("ACTIVE", c.GetEffectiveStatus(From.AddDays(10)));
        Assert.Equal("EXPIRED", c.GetEffectiveStatus(To.AddSeconds(1)));
    }

    [Fact]
    public void Revoke_SetsStatus_AndCannotRepeat()
    {
        var c = NewCert();
        var now = From.AddDays(5);
        c.Revoke(now);
        Assert.Equal("REVOKED", c.GetEffectiveStatus(now));
        Assert.Equal(now, c.RevokedAt);
        Assert.Throws<InvalidOperationException>(() => c.Revoke(now));
    }

    [Fact]
    public void UpdateValidity_ChangesDates_ButNotWhenRevoked()
    {
        var c = NewCert();
        c.UpdateValidity(From, To.AddYears(1));
        Assert.Equal(To.AddYears(1), c.ExpiresAt);
        Assert.Throws<ArgumentException>(() => c.UpdateValidity(To, From));
        c.Revoke(From);
        Assert.Throws<InvalidOperationException>(() => c.UpdateValidity(From, To));
    }
}
