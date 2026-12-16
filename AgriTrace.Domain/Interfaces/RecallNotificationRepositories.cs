using AgriTrace.Domain.Entities;

namespace AgriTrace.Domain.Interfaces;

public interface IRecallRepository
{
    Task<IReadOnlyList<Recall>> ListAsync(CancellationToken ct = default);
    Task<Recall?> GetByIdAsync(int id, CancellationToken ct = default);
    Task<IReadOnlyList<int>> GetRelatedBatchIdsAsync(int batchId, CancellationToken ct = default);
    Task<Recall?> GetOpenByBatchAsync(int batchId, CancellationToken ct = default);
    Task<Recall> AddWithNotificationsAsync(Recall recall, IReadOnlyCollection<int> batchIds, IReadOnlyCollection<int> recipientIds, string batchCode, CancellationToken ct = default);
    Task UpdateAsync(Recall recall, IReadOnlyCollection<int> batchIds, CancellationToken ct = default);
}

public interface INotificationRepository
{
    Task<(IReadOnlyList<Notification> Items, int TotalCount)> ListAsync(int userId, int page, int pageSize, CancellationToken ct = default);
    Task<int> CountUnreadAsync(int userId, CancellationToken ct = default);
    Task<bool> MarkReadAsync(int id, int userId, CancellationToken ct = default);
    Task MarkAllReadAsync(int userId, CancellationToken ct = default);
    Task AddForUsersAsync(IEnumerable<int> userIds, string title, string message, CancellationToken ct = default);
}
