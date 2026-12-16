using AgriTrace.Infrastructure.Sqlserver.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace AgriTrace.Infrastructure.Sqlserver.Configurations;

public class BatchRelationConfiguration : IEntityTypeConfiguration<BatchRelationDataModel>
{
    public void Configure(EntityTypeBuilder<BatchRelationDataModel> b)
    {
        b.ToTable("BatchRelations");
        b.HasKey(x => x.Id);
        b.Property(x => x.Id).ValueGeneratedOnAdd();
        b.Property(x => x.RelationType).HasMaxLength(50);
        b.Property(x => x.Quantity).HasColumnType("decimal(18,2)");
        b.Property(x => x.CreatedAt).HasColumnType("datetime");
        b.HasIndex(x => new { x.SourceBatchId, x.TargetBatchId, x.RelationType }).IsUnique();
    }
}

public class BatchImageConfiguration : IEntityTypeConfiguration<BatchImageDataModel>
{
    public void Configure(EntityTypeBuilder<BatchImageDataModel> b)
    {
        b.ToTable("BatchImages");
        b.HasKey(x => x.Id);
        b.Property(x => x.Id).ValueGeneratedOnAdd();
        b.Property(x => x.ImageUrl).IsRequired().HasMaxLength(500);
        b.Property(x => x.Caption).HasMaxLength(200);
        b.Property(x => x.DisplayOrder).HasDefaultValue(0);
        b.Property(x => x.CreatedAt).HasColumnType("datetime").HasDefaultValueSql("GETDATE()");
    }
}
