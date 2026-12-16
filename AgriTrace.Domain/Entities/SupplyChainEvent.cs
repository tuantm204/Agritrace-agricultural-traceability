using System.Security.Cryptography;
using System.Text;

namespace AgriTrace.Domain.Entities;

public sealed class SupplyChainEvent
{
    public int Id { get; private set; }
    public int BatchId { get; private set; }
    public string EventType { get; private set; }
    public int OrganizationId { get; private set; }
    public int UserId { get; private set; }
    public string? EventData { get; private set; }
    public string? Location { get; private set; }
    public string? PreviousHash { get; private set; }
    public string CurrentHash { get; private set; }
    public DateTime CreatedAt { get; private set; }

    public SupplyChainEvent(int batchId, string eventType, int organizationId, int userId, string? eventData,
        string? location, string? previousHash, DateTime createdAt)
    {
        if (batchId <= 0 || organizationId <= 0 || userId <= 0) throw new ArgumentException("Thông tin batch, tổ chức và người ghi không hợp lệ.");
        BatchId = batchId;
        EventType = eventType;
        OrganizationId = organizationId;
        UserId = userId;
        EventData = eventData;
        Location = location;
        PreviousHash = previousHash;
        CreatedAt = createdAt;
        CurrentHash = ComputeHash(previousHash, eventData, eventType);
    }

    public SupplyChainEvent(int id, int batchId, string eventType, int organizationId, int userId, string? eventData,
        string? location, string? previousHash, string? currentHash, DateTime createdAt)
    {
        Id = id;
        BatchId = batchId;
        EventType = eventType;
        OrganizationId = organizationId;
        UserId = userId;
        EventData = eventData;
        Location = location;
        PreviousHash = previousHash;
        CurrentHash = currentHash ?? "";
        CreatedAt = createdAt;
    }

    public bool HasValidHash() => CurrentHash == ComputeHash(PreviousHash, EventData, EventType);

    public static string ComputeHash(string? previousHash, string? eventData, string eventType)
    {
        var payload = $"{previousHash ?? ""}{eventData ?? ""}{eventType}";
        return Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(payload))).ToLowerInvariant();
    }
}
