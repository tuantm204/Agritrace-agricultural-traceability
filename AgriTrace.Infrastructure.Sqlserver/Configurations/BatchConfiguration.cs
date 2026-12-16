using AgriTrace.Infrastructure.Sqlserver.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace AgriTrace.Infrastructure.Sqlserver.Configurations;

public class BatchConfiguration : IEntityTypeConfiguration<BatchDataModel>
{
    public void Configure(EntityTypeBuilder<BatchDataModel> b)
    {
        b.ToTable("Batches");
        b.HasKey(x => x.Id);
        b.Property(x => x.Id).ValueGeneratedOnAdd();
        b.Property(x => x.BatchCode).IsRequired().HasMaxLength(100);
        b.Property(x => x.Quantity).HasColumnType("decimal(18,2)");
        b.Property(x => x.QrCode).HasColumnName("QRCode").HasMaxLength(500);
        b.Property(x => x.CreatedAt).HasColumnType("datetime");
        b.Property(x => x.IsRecalled).HasDefaultValue(false);
        b.Property(x => x.RecallStatus).HasMaxLength(20);
        b.Property(x => x.QualityGrade).HasMaxLength(20);
        b.Property(x => x.ExpiryDate).HasColumnType("date");
        b.HasIndex(x => x.BatchCode).IsUnique();
        b.HasOne<CropSeasonDataModel>().WithMany().HasForeignKey(x => x.SeasonId).OnDelete(DeleteBehavior.Restrict);
    }
}
