namespace AgriTrace.Application.Abstractions;

// Implementations must never throw: on failure, Get returns null and Set/Remove are no-ops.
public interface ICacheService
{
    Task<T?> GetAsync<T>(string key, CancellationToken ct = default) where T : class;
    Task SetAsync<T>(string key, T value, TimeSpan ttl, CancellationToken ct = default) where T : class;
    Task RemoveAsync(IReadOnlyCollection<string> keys, CancellationToken ct = default);
}

public static class CacheKeys
{
    public static string PublicTrace(int batchId) => $"trace:{batchId}";
}
