namespace AgriTrace.Infrastructure.Sqlserver.Models;

public sealed class SupplyChainEventDataModel
{
    public int Id { get; set; }
    public int BatchId { get; set; }
    public string EventType { get; set; } = "";
    public int OrganizationId { get; set; }
    public int UserId { get; set; }
    public string? EventData { get; set; }
    public string? Location { get; set; }
    public string? PreviousHash { get; set; }
    public string? CurrentHash { get; set; }
    public DateTime? CreatedAt { get; set; }
}
