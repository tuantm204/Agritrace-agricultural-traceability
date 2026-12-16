using AgriTrace.Infrastructure.Sqlserver.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace AgriTrace.Infrastructure.Sqlserver.Configurations;

public sealed class RecallConfiguration : IEntityTypeConfiguration<RecallDataModel>
{
    public void Configure(EntityTypeBuilder<RecallDataModel> b)
    {
        b.ToTable("Recalls");
        b.HasKey(x => x.Id);
        b.Property(x => x.Id).ValueGeneratedOnAdd();
        b.Property(x => x.Reason).IsRequired().HasMaxLength(500);
        b.Property(x => x.Severity).IsRequired().HasMaxLength(50);
        b.Property(x => x.CreatedAt).HasColumnType("datetime").HasDefaultValueSql("GETDATE()");
        b.Property(x => x.Status).IsRequired().HasMaxLength(20).HasDefaultValue("OPEN");
        b.Property(x => x.ResolvedAt).HasColumnType("datetime");
        b.HasIndex(x => x.BatchId);
    }
}

public sealed class NotificationConfiguration : IEntityTypeConfiguration<NotificationDataModel>
{
    public void Configure(EntityTypeBuilder<NotificationDataModel> b)
    {
        b.ToTable("Notifications");
        b.HasKey(x => x.Id);
        b.Property(x => x.Id).ValueGeneratedOnAdd();
        b.Property(x => x.Title).IsRequired().HasMaxLength(200);
        b.Property(x => x.Message).IsRequired().HasColumnType("nvarchar(max)");
        b.Property(x => x.IsRead).HasDefaultValue(false);
        b.Property(x => x.CreatedAt).HasColumnType("datetime").HasDefaultValueSql("GETDATE()");
        b.HasIndex(x => new { x.UserId, x.IsRead });
    }
}
