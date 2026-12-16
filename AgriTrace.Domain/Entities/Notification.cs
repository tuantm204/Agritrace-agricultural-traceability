namespace AgriTrace.Domain.Entities;

public sealed class Notification
{
    public int Id { get; private set; }
    public int UserId { get; private set; }
    public string Title { get; private set; }
    public string Message { get; private set; }
    public bool IsRead { get; private set; }
    public DateTime CreatedAt { get; private set; }

    public Notification(int userId, string title, string message)
    {
        UserId = userId;
        Title = title;
        Message = message;
        CreatedAt = DateTime.UtcNow;
    }

    public Notification(int id, int userId, string? title, string? message, bool isRead, DateTime createdAt)
    {
        Id = id;
        UserId = userId;
        Title = title ?? "";
        Message = message ?? "";
        IsRead = isRead;
        CreatedAt = createdAt;
    }

    public void MarkRead() => IsRead = true;
}
