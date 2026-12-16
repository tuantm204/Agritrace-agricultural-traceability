using AgriTrace.Infrastructure.Sqlserver.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace AgriTrace.Infrastructure.Sqlserver.Configurations;

public sealed class InspectionConfiguration : IEntityTypeConfiguration<InspectionDataModel>
{
    public void Configure(EntityTypeBuilder<InspectionDataModel> b)
    {
        b.ToTable("Inspections");
        b.HasKey(x => x.Id);
        b.Property(x => x.Id).ValueGeneratedOnAdd();
        b.Property(x => x.Result).HasMaxLength(100);
        b.Property(x => x.Notes).HasColumnType("nvarchar(max)");
        b.Property(x => x.CreatedAt).HasColumnType("datetime").HasDefaultValueSql("GETDATE()");
        b.HasIndex(x => x.BatchId);
    }
}

public sealed class CertificateConfiguration : IEntityTypeConfiguration<CertificateDataModel>
{
    public void Configure(EntityTypeBuilder<CertificateDataModel> b)
    {
        b.ToTable("Certificates");
        b.HasKey(x => x.Id);
        b.Property(x => x.Id).ValueGeneratedOnAdd();
        b.Property(x => x.CertificateType).HasMaxLength(100);
        b.Property(x => x.FileUrl).HasMaxLength(500);
        b.Property(x => x.CertificateNumber).IsRequired().HasMaxLength(100);
        b.Property(x => x.Status).IsRequired().HasMaxLength(20);
        b.Property(x => x.IssuedAt).HasColumnType("datetime");
        b.Property(x => x.EffectiveFrom).HasColumnType("datetime");
        b.Property(x => x.ExpiresAt).HasColumnType("datetime");
        b.Property(x => x.RevokedAt).HasColumnType("datetime");
        b.HasIndex(x => x.BatchId);
        b.HasIndex(x => x.CertificateNumber).IsUnique();
    }
}
