# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

AgriTrace is the backend for an agricultural supply-chain traceability system (ASP.NET Core Web API, .NET 10, SQL Server). The codebase follows Clean Architecture + CQRS (MediatR), uses Mapster for mapping, and EF Core for data access.

The code currently implements only a **Farm → Crop (1-N)** sample slice (see `docs/Example_Farm_Crop_1N.md`). The full target domain lives in `docs/`: Organizations, Users, Products, Batches, Supply Chain Events (hash chain), Batch Split/Merge, Inspections, Certificates, Recalls, Notifications and Public Trace. See `docs/API_Specification.md`, `docs/Database.md` / `docs/Database_va_Nghiep_vu.md` and `docs/Business_Process.md`. Most docs and code comments are written in Vietnamese.

## Commands

The solution file uses the new `.slnx` format, so it needs .NET 10 SDK.

```bash
dotnet restore AgriTrace.slnx
dotnet build AgriTrace.slnx
dotnet run --project AgriTrace.API                 # http://localhost:5113, Swagger at /swagger (Development)
dotnet run --project AgriTrace.API --launch-profile https   # https://localhost:7191
dotnet test AgriTrace.slnx                         # CI runs this; no test projects exist yet
dotnet test AgriTrace.slnx --filter "FullyQualifiedName~SomeTestName"   # single test, once tests exist
```

EF Core migrations (requires the `dotnet-ef` tool). The DbContext lives in Infrastructure; the startup project is API:

```bash
dotnet ef migrations add <Name> --project AgriTrace.Infrastructure.Sqlserver --startup-project AgriTrace.API
dotnet ef database update --project AgriTrace.Infrastructure.Sqlserver --startup-project AgriTrace.API
```

No migrations have been created yet. The connection string `ConnectionStrings:DefaultConnection` is **not** in `appsettings*.json`. Supply it locally, for example with the `ConnectionStrings__DefaultConnection` env var or by adding it to `appsettings.Development.json`.

`AgriTrace.API/AgriTrace.API.http` has sample requests.

CI (`.github/workflows/backend-ci-cd.yml`) runs restore, Release build and test on push/PR to `main`.

## Architecture

Project references (dependencies point inward):

```
API ──► Application ──► Domain ◄── Infrastructure.Sqlserver
 └──────────────────────────────────────► (API references Infrastructure only for DI wiring)
```

- **Domain** has no NuGet packages. Keep it that way.
- `Program.cs` only calls `AddPresentation()`, `AddApplication()` and `AddInfrastructureSqlServer(config)`. Each layer registers its own services in its own `DependencyInjection.cs`. When you add a repository, register it in Infrastructure's DI. When you add a domain service, register it in **Application's** DI.

### Request flow (one vertical slice)

1. **Controller** (`API/Controllers`) takes an API `Request` model and maps it with Mapster (`IMapper`) to a Command/Query. It then sends that through MediatR `ISender`.
2. **Handler** (`Application/Features/<Aggregate>/{Commands,Queries}`): a `record` Command/Query and its `IRequestHandler` share one file. Handlers are thin. They call a **Domain service** (e.g. `IFarmService`), not the repository directly, and map the Entity to a DTO (`Application/Contracts`).
3. **Domain service** (`Domain/Services`, interface in `Domain/Interfaces`) runs the business operation on the aggregate and calls the repository interface.
4. **Repository** (`Infrastructure.Sqlserver/Repositories`) works on EF **Data Models** (`Infrastructure.Sqlserver/Models`). These are separate from Domain Entities.
5. Back in the controller, the DTO is mapped to an API `Response` model and returned.

So there are distinct types at each boundary: Request → Command/Query → Entity ↔ DataModel → DTO → Response.

### Key conventions

- **Entities** (`Domain/Entities`) inherit from `BaseEntity`, which sets `Id = Guid.NewGuid()` and `CreatedAt` (UTC) in its constructor. Entity properties use `private set`. Validation lives in the constructors and methods, which throw `ArgumentException`. State-changing methods call `MarkUpdated()`. Every entity has two constructors: one creates a new instance, and the other (taking `id, createdAt, updatedAt`) rebuilds it from the database.
- **Aggregates**: `Farm` is the aggregate root. Child collections are private lists exposed as `IReadOnlyCollection`, and children are added only through root methods (`farm.AddCrop(...)`). To persist a child, load the root, mutate it, then call `repository.UpdateAsync(root)`. The repository diffs child Ids to insert new children.
- **Repository mapping is manual** (`MapToDomain` / `MapToDataModel` in each repository). Do **not** use Mapster between Entities and DataModels. That would break the entity's encapsulation. Reads use `AsNoTracking()` plus `Include()` for children.
- **Mapster** is used only for API↔Application and Entity→DTO. `IRegister` classes are auto-discovered by assembly scan (`API/Mappings/ApiMappingRegister.cs`, `Application/Mappings/ApplicationMappingRegister.cs`), and both scan into `TypeAdapterConfig.GlobalSettings`. Add new mapping pairs there.
- **EF configuration** uses Fluent API classes in `Infrastructure.Sqlserver/Configurations` (`IEntityTypeConfiguration<TDataModel>`), picked up by `ApplyConfigurationsFromAssembly`. Add a `DbSet` to `ApplicationDbContext` for each new Data Model.
- **Pagination**: the API `PaginationRequest` maps to a Query (`PageNumber`, `PageSize`). The repository returns `Domain/Common/PagedResult<T>` (items + totalCount), and the handler wraps it in `Application/Contracts/PaginationResponse<T>`.

### Response envelope and errors

- Controllers return **raw data** (`Ok(x)`, `CreatedAtAction(...)`, `NoContent()`). `ApiResponseWrapperFilter`, a global result filter, wraps every result in `API/Models/ApiResponse` with the shape `{ statusCode, isSuccess, errorMessages, result }`. Don't build `ApiResponse` by hand in actions.
- Errors come from exceptions. `GlobalExceptionHandler` (wired with `app.UseExceptionHandler()`) maps them as follows:
  - `NotFoundException` (`Application/Common/Exceptions`) → 404
  - `ArgumentException` (domain validation) → 400
  - anything else → 500, with a generic message
- For a missing resource, handlers return `null` and the controller throws `NotFoundException`.
- Note: `docs/API_Specification.md` describes a different envelope (`success/data/message/errors/timestamp`), plus a `/api/v1` base path and JWT auth. The code currently uses `api/[controller]` with no auth. Check with the user before changing the envelope or routes to match the spec.
