using AgriTrace.Infrastructure.Sqlserver.Models;
using Microsoft.EntityFrameworkCore;

namespace AgriTrace.Infrastructure.Sqlserver.Persistence
{
    public class ApplicationDbContext : DbContext
    {
        public ApplicationDbContext(DbContextOptions<ApplicationDbContext> options)
            : base(options)
        {
        }

        public DbSet<FarmDataModel> Farms => Set<FarmDataModel>();
        public DbSet<CropDataModel> Crops => Set<CropDataModel>();
        public DbSet<OrganizationDataModel> Organizations => Set<OrganizationDataModel>();
        public DbSet<UserDataModel> Users => Set<UserDataModel>();
        public DbSet<ProductDataModel> Products => Set<ProductDataModel>();
        public DbSet<RefreshTokenDataModel> RefreshTokens => Set<RefreshTokenDataModel>();
        public DbSet<BatchDataModel> Batches => Set<BatchDataModel>();
        public DbSet<BatchRelationDataModel> BatchRelations => Set<BatchRelationDataModel>();
        public DbSet<BatchImageDataModel> BatchImages => Set<BatchImageDataModel>();
        public DbSet<SupplyChainEventDataModel> SupplyChainEvents => Set<SupplyChainEventDataModel>();
        public DbSet<InspectionDataModel> Inspections => Set<InspectionDataModel>();
        public DbSet<CertificateDataModel> Certificates => Set<CertificateDataModel>();
        public DbSet<RecallDataModel> Recalls => Set<RecallDataModel>();
        public DbSet<NotificationDataModel> Notifications => Set<NotificationDataModel>();
        public DbSet<CropSeasonDataModel> CropSeasons => Set<CropSeasonDataModel>();
        public DbSet<SeasonLogDataModel> SeasonLogs => Set<SeasonLogDataModel>();

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);
            modelBuilder.ApplyConfigurationsFromAssembly(typeof(ApplicationDbContext).Assembly);
        }
    }
}
