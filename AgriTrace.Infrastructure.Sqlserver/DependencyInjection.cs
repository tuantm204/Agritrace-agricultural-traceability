using AgriTrace.Application.Abstractions;
using AgriTrace.Domain.Interfaces;
using AgriTrace.Infrastructure.Sqlserver.Caching;
using StackExchange.Redis;
using AgriTrace.Infrastructure.Sqlserver.Security;
using AgriTrace.Infrastructure.Sqlserver.Persistence;
using AgriTrace.Infrastructure.Sqlserver.Repositories;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace AgriTrace.Infrastructure.Sqlserver
{
    public static class DependencyInjection
    {
        public static IServiceCollection AddInfrastructureSqlServer(this IServiceCollection services, IConfiguration configuration)
        {
            var connectionString = configuration.GetConnectionString("DefaultConnection");

            var redisConnection = configuration["Redis:ConnectionString"];
            if (string.IsNullOrWhiteSpace(redisConnection))
            {
                services.AddSingleton<ICacheService, NullCacheService>();
            }
            else
            {
                var redisOptions = ConfigurationOptions.Parse(redisConnection);
                redisOptions.AbortOnConnectFail = false;
                redisOptions.ConnectTimeout = 2000;
                redisOptions.AsyncTimeout = 1000;
                redisOptions.SyncTimeout = 1000;
                services.AddSingleton<IConnectionMultiplexer>(_ => ConnectionMultiplexer.Connect(redisOptions));
                services.AddSingleton<ICacheService, RedisCacheService>();
            }
            services.AddScoped<TraceCacheInvalidator>();

            services.AddDbContext<ApplicationDbContext>((sp, options) =>
                options.UseSqlServer(connectionString).AddInterceptors(sp.GetRequiredService<TraceCacheInvalidator>()));

            services.AddScoped<IFarmRepository, FarmRepository>();
            services.AddScoped<IOrganizationRepository, OrganizationRepository>();
            services.AddScoped<IUserRepository, UserRepository>();
            services.AddScoped<IProductRepository, ProductRepository>();
            services.AddScoped<IBatchRepository, BatchRepository>();
            services.AddScoped<ISupplyChainEventRepository, SupplyChainEventRepository>();
            services.AddScoped<IInspectionRepository, InspectionRepository>();
            services.AddScoped<ICertificateRepository, CertificateRepository>();
            services.AddScoped<IRecallRepository, RecallRepository>();
            services.AddScoped<INotificationRepository, NotificationRepository>();
            services.AddScoped<IAnalyticsRepository, AnalyticsRepository>();
            services.AddScoped<IPublicTraceRepository, PublicTraceRepository>();
            services.AddScoped<IRefreshTokenRepository, RefreshTokenRepository>();
            services.AddScoped<ICropSeasonRepository, CropSeasonRepository>();

            services.AddSingleton<IPasswordHasher, BcryptPasswordHasher>();
            services.AddSingleton<ITokenService, JwtTokenService>();

            return services;
        }
    }
}
