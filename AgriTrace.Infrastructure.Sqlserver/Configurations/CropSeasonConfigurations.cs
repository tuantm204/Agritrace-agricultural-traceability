using AgriTrace.Infrastructure.Sqlserver.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace AgriTrace.Infrastructure.Sqlserver.Configurations;

public class CropSeasonConfiguration : IEntityTypeConfiguration<CropSeasonDataModel>
{
    public void Configure(EntityTypeBuilder<CropSeasonDataModel> b)
    {
        b.ToTable("CropSeasons");
        b.HasKey(x => x.Id);
        b.Property(x => x.Id).ValueGeneratedOnAdd();
        b.Property(x => x.SeasonCode).IsRequired().HasMaxLength(50);
        b.Property(x => x.Name).IsRequired().HasMaxLength(200);
        b.Property(x => x.PlotName).IsRequired().HasMaxLength(200);
        b.Property(x => x.PlotLocation).HasMaxLength(500);
        b.Property(x => x.AreaHectares).HasColumnType("decimal(12,2)");
        b.Property(x => x.SeedSource).HasMaxLength(300);
        b.Property(x => x.ExpectedYieldKg).HasColumnType("decimal(18,2)");
        b.Property(x => x.ActualYieldKg).HasColumnType("decimal(18,2)");
        b.Property(x => x.StartDate).HasColumnType("date");
        b.Property(x => x.ExpectedHarvestDate).HasColumnType("date");
        b.Property(x => x.ActualHarvestDate).HasColumnType("date");
        b.Property(x => x.Status).IsRequired().HasMaxLength(20);
        b.Property(x => x.Notes).HasMaxLength(2000);
        b.Property(x => x.CreatedAt).HasColumnType("datetime");
        b.Property(x => x.UpdatedAt).HasColumnType("datetime");
        b.HasIndex(x => x.SeasonCode).IsUnique();
        b.HasIndex(x => new { x.OrganizationId, x.Status });
        b.HasOne<OrganizationDataModel>().WithMany().HasForeignKey(x => x.OrganizationId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<ProductDataModel>().WithMany().HasForeignKey(x => x.ProductId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<UserDataModel>().WithMany().HasForeignKey(x => x.CreatedBy).OnDelete(DeleteBehavior.Restrict);
    }
}

public class SeasonLogConfiguration : IEntityTypeConfiguration<SeasonLogDataModel>
{
    public void Configure(EntityTypeBuilder<SeasonLogDataModel> b)
    {
        b.ToTable("SeasonLogs");
        b.HasKey(x => x.Id);
        b.Property(x => x.Id).ValueGeneratedOnAdd();
        b.Property(x => x.ActivityType).IsRequired().HasMaxLength(30);
        b.Property(x => x.ActivityDate).HasColumnType("date");
        b.Property(x => x.Description).IsRequired().HasMaxLength(2000);
        b.Property(x => x.MaterialName).HasMaxLength(200);
        b.Property(x => x.MaterialQuantity).HasColumnType("decimal(18,3)");
        b.Property(x => x.MaterialUnit).HasMaxLength(50);
        b.Property(x => x.ImageUrl).HasMaxLength(500);
        b.Property(x => x.CreatedAt).HasColumnType("datetime");
        b.HasIndex(x => new { x.SeasonId, x.ActivityDate });
        b.HasOne<CropSeasonDataModel>().WithMany().HasForeignKey(x => x.SeasonId).OnDelete(DeleteBehavior.Restrict);
        b.HasOne<UserDataModel>().WithMany().HasForeignKey(x => x.CreatedBy).OnDelete(DeleteBehavior.Restrict);
    }
}
