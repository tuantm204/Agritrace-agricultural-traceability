# Stage 1: Restore & Publish (.NET 10 SDK)
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src

# Copy project files first for Docker layer caching
COPY AgriTrace.Domain/AgriTrace.Domain.csproj AgriTrace.Domain/
COPY AgriTrace.Application/AgriTrace.Application.csproj AgriTrace.Application/
COPY AgriTrace.Infrastructure.Sqlserver/AgriTrace.Infrastructure.Sqlserver.csproj AgriTrace.Infrastructure.Sqlserver/
COPY AgriTrace.API/AgriTrace.API.csproj AgriTrace.API/

RUN dotnet restore AgriTrace.API/AgriTrace.API.csproj

# Copy source code and publish
COPY AgriTrace.Domain/ AgriTrace.Domain/
COPY AgriTrace.Application/ AgriTrace.Application/
COPY AgriTrace.Infrastructure.Sqlserver/ AgriTrace.Infrastructure.Sqlserver/
COPY AgriTrace.API/ AgriTrace.API/

RUN dotnet publish AgriTrace.API/AgriTrace.API.csproj -c Release -o /app/publish /p:UseAppHost=false

# Stage 2: Runtime (.NET 10 ASP.NET Runtime)
FROM mcr.microsoft.com/dotnet/aspnet:10.0 AS runtime
WORKDIR /app

COPY --from=build /app/publish ./
RUN mkdir -p /app/wwwroot/uploads

ENV ASPNETCORE_HTTP_PORTS=8080
EXPOSE 8080

ENTRYPOINT ["dotnet", "AgriTrace.API.dll"]
