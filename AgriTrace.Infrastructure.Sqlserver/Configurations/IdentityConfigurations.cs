using AgriTrace.Infrastructure.Sqlserver.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace AgriTrace.Infrastructure.Sqlserver.Configurations;

public class OrganizationConfiguration : IEntityTypeConfiguration<OrganizationDataModel>
{
    public void Configure(EntityTypeBuilder<OrganizationDataModel> b)
    {
        b.ToTable("Organizations");
        b.HasKey(x => x.Id);
        b.Property(x => x.Id).ValueGeneratedOnAdd();
        b.Property(x => x.Name).IsRequired().HasMaxLength(200);
        b.Property(x => x.Type).IsRequired().HasMaxLength(50);
        b.Property(x => x.Status).IsRequired().HasMaxLength(20);
        b.Property(x => x.Address).HasMaxLength(500);
        b.Property(x => x.ContactPhone).HasMaxLength(15);
        b.Property(x => x.ContactEmail).HasMaxLength(200);
        b.Property(x => x.CreatedAt).HasColumnType("datetime");
    }
}

public class UserConfiguration : IEntityTypeConfiguration<UserDataModel>
{
    public void Configure(EntityTypeBuilder<UserDataModel> b)
    {
        b.ToTable("Users");
        b.HasKey(x => x.Id);
        b.Property(x => x.Id).ValueGeneratedOnAdd();
        b.Property(x => x.FullName).HasMaxLength(200);
        b.Property(x => x.Email).IsRequired().HasMaxLength(200);
        b.Property(x => x.PasswordHash).HasMaxLength(500);
        b.Property(x => x.Role).IsRequired().HasMaxLength(50);
        b.Property(x => x.CreatedAt).HasColumnType("datetime");
        b.Property(x => x.PhoneNumber).HasMaxLength(15);
        b.Property(x => x.Address).HasMaxLength(500);
        b.Property(x => x.DateOfBirth).HasColumnType("date");
        b.Property(x => x.NationalId).HasMaxLength(12);
        b.Property(x => x.Gender).HasMaxLength(10);
        b.Property(x => x.AvatarUrl).HasMaxLength(500);
        b.HasIndex(x => x.Email).IsUnique();
        b.HasIndex(x => x.PhoneNumber).IsUnique().HasFilter("[PhoneNumber] IS NOT NULL");
        b.HasIndex(x => x.NationalId).IsUnique().HasFilter("[NationalId] IS NOT NULL");
    }
}

public class ProductConfiguration : IEntityTypeConfiguration<ProductDataModel>
{
    public void Configure(EntityTypeBuilder<ProductDataModel> b)
    {
        b.ToTable("Products");
        b.HasKey(x => x.Id);
        b.Property(x => x.Id).ValueGeneratedOnAdd();
        b.Property(x => x.Name).HasMaxLength(200);
        b.Property(x => x.Category).HasMaxLength(100);
        b.Property(x => x.Unit).HasMaxLength(50);
        b.Property(x => x.ProductCode).HasMaxLength(50);
        b.Property(x => x.Variety).HasMaxLength(100);
        b.Property(x => x.StorageCondition).HasMaxLength(500);
        b.Property(x => x.Description).HasMaxLength(2000);
        b.Property(x => x.ImageUrl).HasMaxLength(500);
        b.HasIndex(x => x.ProductCode).IsUnique().HasFilter("[ProductCode] IS NOT NULL");
    }
}

public class RefreshTokenConfiguration : IEntityTypeConfiguration<RefreshTokenDataModel>
{
    public void Configure(EntityTypeBuilder<RefreshTokenDataModel> b)
    {
        b.ToTable("RefreshTokens");
        b.HasKey(x => x.Id);
        b.Property(x => x.Id).ValueGeneratedOnAdd();
        b.Property(x => x.TokenHash).IsRequired().HasMaxLength(128);
        b.Property(x => x.JwtId).IsRequired().HasMaxLength(100);
        b.HasIndex(x => x.TokenHash).IsUnique();
    }
}
