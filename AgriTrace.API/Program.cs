using AgriTrace.API;
using AgriTrace.Application;
using AgriTrace.Infrastructure.Sqlserver;

var builder = WebApplication.CreateBuilder(args);

// Add services to the container.
builder.Services.AddPresentation(builder.Configuration);
builder.Services.AddApplication();
builder.Services.AddInfrastructureSqlServer(builder.Configuration);

// Learn more about configuring OpenAPI at https://aka.ms/aspnet/openapi
builder.Services.AddOpenApi();
builder.Services.AddSwaggerGen();

var app = builder.Build();

// Bắt mọi exception chưa xử lý và trả về envelope ApiResponse (qua GlobalExceptionHandler).
app.UseExceptionHandler();

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.MapOpenApi();
    app.UseSwagger();
    app.UseSwaggerUI();
}

// Chỉ ở Development: thay PLACEHOLDER_HASH bằng hash thật của mật khẩu cấu hình trong Seed:DevPassword.
if (app.Environment.IsDevelopment() && app.Configuration["Seed:DevPassword"] is { Length: > 0 } devPassword)
{
    using var scope = app.Services.CreateScope();
    var db = scope.ServiceProvider.GetRequiredService<AgriTrace.Infrastructure.Sqlserver.Persistence.ApplicationDbContext>();
    var hasher = scope.ServiceProvider.GetRequiredService<AgriTrace.Application.Abstractions.IPasswordHasher>();
    var n = await AgriTrace.Infrastructure.Sqlserver.Persistence.DevDataSeeder.SeedPasswordsAsync(db, hasher.Hash, devPassword);
    if (n > 0) app.Logger.LogInformation("Seeded password for {Count} dev user(s).", n);
}

app.UseHttpsRedirection();
app.UseStaticFiles();

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

app.Run();

public partial class Program;
