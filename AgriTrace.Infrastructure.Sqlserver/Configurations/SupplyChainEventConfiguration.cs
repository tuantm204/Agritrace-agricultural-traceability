using AgriTrace.Infrastructure.Sqlserver.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace AgriTrace.Infrastructure.Sqlserver.Configurations;

public sealed class SupplyChainEventConfiguration : IEntityTypeConfiguration<SupplyChainEventDataModel>
{
    public void Configure(EntityTypeBuilder<SupplyChainEventDataModel> b)
    {
        b.ToTable("SupplyChainEvents");
        b.HasKey(x => x.Id);
        b.Property(x => x.Id).ValueGeneratedOnAdd();
        b.Property(x => x.EventType).IsRequired().HasMaxLength(50);
        b.Property(x => x.EventData).HasColumnType("nvarchar(max)");
        b.Property(x => x.Location).HasMaxLength(200);
        b.Property(x => x.PreviousHash).HasMaxLength(500);
        b.Property(x => x.CurrentHash).HasMaxLength(500);
        b.Property(x => x.CreatedAt).HasColumnType("datetime");
        b.HasIndex(x => new { x.BatchId, x.Id });
    }
}
