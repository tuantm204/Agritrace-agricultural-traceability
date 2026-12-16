using System.Reflection;
using AgriTrace.API.Common;
using Mapster;
using Microsoft.Extensions.DependencyInjection;

namespace AgriTrace.API
{
    public static class DependencyInjection
    {
        public static IServiceCollection AddPresentation(this IServiceCollection services, Microsoft.Extensions.Configuration.IConfiguration configuration)
        {
            // Register API controllers + tự động bọc mọi kết quả vào ApiResponse.
            services.AddControllers(options =>
            {
                options.Filters.Add<ApiResponseWrapperFilter>();
            }).AddJsonOptions(o => o.JsonSerializerOptions.Converters.Add(new UtcDateTimeConverter()));

            // Chuyển mọi exception chưa xử lý thành envelope ApiResponse.
            services.AddExceptionHandler<GlobalExceptionHandler>();
            services.AddProblemDetails();

            // Người dùng hiện tại + xác thực JWT.
            services.AddHttpContextAccessor();
            services.AddScoped<AgriTrace.Application.Abstractions.ICurrentUser, CurrentUser>();

            // Client gọi AI Service (AgriTrace.AI — FastAPI, mặc định http://localhost:8000).
            var aiBaseUrl = configuration["AiService:BaseUrl"] ?? "http://localhost:8000";
            services.AddHttpClient("AiService", client =>
            {
                client.BaseAddress = new Uri(aiBaseUrl.TrimEnd('/') + "/");
                client.Timeout = TimeSpan.FromSeconds(90);
            });

            var jwtKey = configuration["Jwt:Key"]
                ?? throw new InvalidOperationException("Thiếu cấu hình Jwt:Key.");
            services.AddAuthentication(Microsoft.AspNetCore.Authentication.JwtBearer.JwtBearerDefaults.AuthenticationScheme)
                .AddJwtBearer(o =>
                {
                    o.MapInboundClaims = false;
                    o.TokenValidationParameters = new Microsoft.IdentityModel.Tokens.TokenValidationParameters
                    {
                        ValidateIssuer = true,
                        ValidIssuer = configuration["Jwt:Issuer"] ?? "AgriTrace",
                        ValidateAudience = true,
                        ValidAudience = configuration["Jwt:Audience"] ?? "AgriTrace",
                        ValidateLifetime = true,
                        ClockSkew = TimeSpan.FromSeconds(30),
                        ValidateIssuerSigningKey = true,
                        IssuerSigningKey = new Microsoft.IdentityModel.Tokens.SymmetricSecurityKey(System.Text.Encoding.UTF8.GetBytes(jwtKey)),
                        RoleClaimType = "role",
                        NameClaimType = "sub"
                    };
                });
            services.AddAuthorization();

            // Set up Mapster configurations for API
            var config = TypeAdapterConfig.GlobalSettings;
            config.Scan(Assembly.GetExecutingAssembly());

            return services;
        }
    }
}
