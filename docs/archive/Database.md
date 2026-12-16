# Database Specification — AgriTraceabilityDB

**Version:** 2.0
**Based on:** `New_DataBase.md` and `Business_Process.md`
**DBMS:** SQL Server 2022
**Script schema:** [`AgriDB.sql`](AgriDB.sql)

---

## 1. Overview

This document describes the simplified, cleaned database design for the Agricultural Supply Chain Traceability System.
The model is intentionally leaner than the previous version and follows the core business process flows:
Organizations, Users, Products, Batches, Supply Chain Events, Inspections, Certificates, Recalls, Notifications, and Batch Relations.
Since 2026-12-09 it also covers the pre-harvest stage with Crop Seasons and Season Logs (sections 3.12–3.13).

The central entity is `Batches`, which links to immutable `SupplyChainEvents` to preserve traceability and avoid state leakage into event history.

---

## 2. Design Principles

- Use a clean core event model: `SupplyChainEvents` store all history, while `Batches` store current batch metadata.
- Avoid over-engineering: keep the schema simple and aligned with real business entities.
- Support traceability for split and merge operations via explicit `BatchRelations`.
- Keep role and organization typing straightforward using string values.
- Use `INT IDENTITY` for primary keys for performance and simplicity.

---

## 3. Tables

### 3.1. `Organizations`

Stores supply chain participants such as farms, processors, distributors, and retailers.

```sql
CREATE TABLE Organizations (
    Id INT IDENTITY PRIMARY KEY,
    Name NVARCHAR(200) NOT NULL,
    Type NVARCHAR(50) NOT NULL, -- FARM / PROCESSOR / DISTRIBUTOR / RETAILER
    Status NVARCHAR(20) NOT NULL DEFAULT 'ACTIVE', -- ACTIVE / INACTIVE / SUSPENDED
    CreatedAt DATETIME DEFAULT GETDATE()
);
```

Notes:
- `Type` is a simple string classification.
- `Status` indicates whether the organization is active.

---

### 3.2. `Users`

Stores users and their role within the organization.

```sql
CREATE TABLE Users (
    Id INT IDENTITY PRIMARY KEY,
    FullName NVARCHAR(200),
    Email NVARCHAR(200) UNIQUE NOT NULL,
    PasswordHash NVARCHAR(500),
    Role NVARCHAR(50) NOT NULL, -- ADMIN / OrgAdmin/ FARMER / OPERATOR / INSPECTOR
    OrganizationId INT NULL,
    IsActive BIT DEFAULT 1,
    CreatedAt DATETIME DEFAULT GETDATE(),
    CONSTRAINT FK_Users_Organizations FOREIGN KEY (OrganizationId) REFERENCES Organizations(Id)
);
```

Notes:
- Roles are simple string values.
- A user may be linked to an organization or left null for system-level accounts.

---

### 3.3. `Products`

Stores the product catalog owned by organizations.

```sql
CREATE TABLE Products (
    Id INT IDENTITY PRIMARY KEY,
    Name NVARCHAR(200),
    Category NVARCHAR(100),
    Unit NVARCHAR(50),
    OrganizationId INT NOT NULL,
    CONSTRAINT FK_Products_Organizations FOREIGN KEY (OrganizationId) REFERENCES Organizations(Id)
);
```

Notes:
- Each product is associated with an organization.
- Category and unit are kept as simple strings.

---

### 3.4. `Batches`

Represents physical batches of product with QR code tracking.

```sql
CREATE TABLE Batches (
    Id INT IDENTITY PRIMARY KEY,
    ProductId INT NOT NULL,
    BatchCode NVARCHAR(100) UNIQUE NOT NULL,
    Quantity DECIMAL(18,2) NOT NULL,
    CurrentOrganizationId INT NULL,
    ParentBatchId INT NULL,
    RootBatchId INT NULL,
    QRCode NVARCHAR(500),
    SeasonId INT NULL,
    CreatedAt DATETIME DEFAULT GETDATE(),
    CONSTRAINT FK_Batches_Products FOREIGN KEY (ProductId) REFERENCES Products(Id),
    CONSTRAINT FK_Batches_Organizations FOREIGN KEY (CurrentOrganizationId) REFERENCES Organizations(Id),
    CONSTRAINT FK_Batches_Parent FOREIGN KEY (ParentBatchId) REFERENCES Batches(Id),
    CONSTRAINT FK_Batches_CropSeasons_SeasonId FOREIGN KEY (SeasonId) REFERENCES CropSeasons(Id) -- ON DELETE NO ACTION
);

CREATE INDEX IX_Batches_SeasonId ON Batches(SeasonId);
```

Notes:
- `CurrentOrganizationId` tracks the current holder of the batch.
- `ParentBatchId` and `RootBatchId` support split lineage.
- `QRCode` stores the batch QR code or trace URL.
- `SeasonId` (added by migration `AddBatchSeasonId`) links a batch to the crop season it was harvested from. It is optional; a season must be `HARVESTED`, belong to the same organization and product. Split children inherit it; a merged batch keeps it only when all sources share the same season.

---

### 3.5. `BatchImages`

Stores images attached to batches for visual traceability.

```sql
CREATE TABLE BatchImages (
    Id INT IDENTITY PRIMARY KEY,
    BatchId INT NOT NULL,
    ImageUrl NVARCHAR(500) NOT NULL,
    Caption NVARCHAR(200),
    DisplayOrder INT DEFAULT 0,
    EventId INT NULL,
    CreatedAt DATETIME DEFAULT GETDATE(),
    CONSTRAINT FK_BatchImages_Batches FOREIGN KEY (BatchId) REFERENCES Batches(Id),
    CONSTRAINT FK_BatchImages_Events FOREIGN KEY (EventId) REFERENCES SupplyChainEvents(Id)
);
```

Notes:
- Each batch can have multiple images.
- `EventId` optionally links an image to a specific supply chain event.
- `DisplayOrder` controls the order of image display in the UI.

---

### 3.6. `SupplyChainEvents`

Stores immutable event history for batches.

```sql
CREATE TABLE SupplyChainEvents (
    Id INT IDENTITY PRIMARY KEY,
    BatchId INT NOT NULL,
    EventType NVARCHAR(50) NOT NULL, -- HARVEST / PROCESS / PACKAGE / TRANSPORT / INSPECT / RECEIVE / SPLIT / MERGE
    OrganizationId INT NOT NULL,
    UserId INT NOT NULL,
    EventData NVARCHAR(MAX),
    Location NVARCHAR(200),
    PreviousHash NVARCHAR(500),
    CurrentHash NVARCHAR(500),
    CreatedAt DATETIME DEFAULT GETDATE(),
    CONSTRAINT FK_Events_Batches FOREIGN KEY (BatchId) REFERENCES Batches(Id),
    CONSTRAINT FK_Events_Organizations FOREIGN KEY (OrganizationId) REFERENCES Organizations(Id),
    CONSTRAINT FK_Events_Users FOREIGN KEY (UserId) REFERENCES Users(Id)
);
```

Notes:
- Events are append-only.
- `PreviousHash` / `CurrentHash` support tamper detection.
- `EventData` may hold event-specific details in JSON or plain text.

---

### 3.7. `Inspections`

Stores quality inspection records.

```sql
CREATE TABLE Inspections (
    Id INT IDENTITY PRIMARY KEY,
    BatchId INT NOT NULL,
    InspectorId INT NOT NULL,
    Result NVARCHAR(100),
    Notes NVARCHAR(MAX),
    CreatedAt DATETIME DEFAULT GETDATE(),
    CONSTRAINT FK_Inspections_Batches FOREIGN KEY (BatchId) REFERENCES Batches(Id),
    CONSTRAINT FK_Inspections_Users FOREIGN KEY (InspectorId) REFERENCES Users(Id)
);
```

Notes:
- Inspections are linked to batches and inspector users.

---

### 3.8. `Certificates`

Stores certification documents attached to batches.

```sql
CREATE TABLE Certificates (
    Id INT IDENTITY PRIMARY KEY,
    BatchId INT NOT NULL,
    InspectionId INT NULL,
    CertificateType NVARCHAR(100),
    FileUrl NVARCHAR(500),
    IssuedAt DATETIME DEFAULT GETDATE(),
    CONSTRAINT FK_Certificates_Batches FOREIGN KEY (BatchId) REFERENCES Batches(Id),
    CONSTRAINT FK_Certificates_Inspections FOREIGN KEY (InspectionId) REFERENCES Inspections(Id)
);
```

Notes:
- `InspectionId` is optional for externally issued certificates.

---

### 3.9. `Recalls`

Stores product recall events.

```sql
CREATE TABLE Recalls (
    Id INT IDENTITY PRIMARY KEY,
    BatchId INT NOT NULL,
    Reason NVARCHAR(500),
    Severity NVARCHAR(50),
    CreatedBy INT NOT NULL,
    CreatedAt DATETIME DEFAULT GETDATE(),
    CONSTRAINT FK_Recalls_Batches FOREIGN KEY (BatchId) REFERENCES Batches(Id),
    CONSTRAINT FK_Recalls_Users FOREIGN KEY (CreatedBy) REFERENCES Users(Id)
);
```

Notes:
- Recalls are attached to batches for downstream visibility.

---

### 3.10. `Notifications`

Stores user notifications.

```sql
CREATE TABLE Notifications (
    Id INT IDENTITY PRIMARY KEY,
    UserId INT NOT NULL,
    Title NVARCHAR(200),
    Message NVARCHAR(MAX),
    IsRead BIT DEFAULT 0,
    CreatedAt DATETIME DEFAULT GETDATE(),
    CONSTRAINT FK_Notifications_Users FOREIGN KEY (UserId) REFERENCES Users(Id)
);
```

---

### 3.11. `BatchRelations`

Models split and merge relationships between batches.

```sql
CREATE TABLE BatchRelations (
    Id INT IDENTITY PRIMARY KEY,
    SourceBatchId INT NOT NULL,
    TargetBatchId INT NOT NULL,
    RelationType NVARCHAR(50), -- SPLIT / MERGE
    Quantity DECIMAL(18,2),
    CreatedAt DATETIME DEFAULT GETDATE(),
    CONSTRAINT FK_Rel_Source FOREIGN KEY (SourceBatchId) REFERENCES Batches(Id),
    CONSTRAINT FK_Rel_Target FOREIGN KEY (TargetBatchId) REFERENCES Batches(Id)
);
```

Notes:
- `RelationType` indicates whether the relation is a `SPLIT` or `MERGE`.
- This table preserves lineage without putting complex state into `Batches`.

---

### 3.12. `CropSeasons`

A crop season: one cultivation cycle of a product on a plot owned by a `FARM` organization. Created by migration `AddCropSeasons`.

```sql
CREATE TABLE CropSeasons (
    Id INT IDENTITY PRIMARY KEY,
    SeasonCode NVARCHAR(50) NOT NULL,          -- auto-generated SS-yyyy-NNNN or user-provided (uppercased)
    Name NVARCHAR(200) NOT NULL,
    OrganizationId INT NOT NULL,               -- FARM organization owning the product
    ProductId INT NOT NULL,
    PlotName NVARCHAR(200) NOT NULL,
    PlotLocation NVARCHAR(500) NULL,
    AreaHectares DECIMAL(12,2) NOT NULL,       -- > 0 and <= 100000
    SeedSource NVARCHAR(300) NULL,
    ExpectedYieldKg DECIMAL(18,2) NULL,
    StartDate DATE NOT NULL,
    ExpectedHarvestDate DATE NULL,
    ActualHarvestDate DATE NULL,
    ActualYieldKg DECIMAL(18,2) NULL,          -- caps total quantity of batches created from the season
    Status NVARCHAR(20) NOT NULL,              -- PLANNED / GROWING / HARVESTED / CLOSED / CANCELLED
    Notes NVARCHAR(2000) NULL,
    CreatedBy INT NOT NULL,
    CreatedAt DATETIME NOT NULL,
    UpdatedAt DATETIME NULL,
    CONSTRAINT FK_CropSeasons_Organizations_OrganizationId FOREIGN KEY (OrganizationId) REFERENCES Organizations(Id),
    CONSTRAINT FK_CropSeasons_Products_ProductId FOREIGN KEY (ProductId) REFERENCES Products(Id),
    CONSTRAINT FK_CropSeasons_Users_CreatedBy FOREIGN KEY (CreatedBy) REFERENCES Users(Id)
);

CREATE UNIQUE INDEX IX_CropSeasons_SeasonCode ON CropSeasons(SeasonCode);
CREATE INDEX IX_CropSeasons_OrganizationId_Status ON CropSeasons(OrganizationId, Status);
CREATE INDEX IX_CropSeasons_ProductId ON CropSeasons(ProductId);
CREATE INDEX IX_CropSeasons_CreatedBy ON CropSeasons(CreatedBy);
```

Notes:
- All foreign keys use `ON DELETE NO ACTION` (EF `Restrict`).
- Status flow: `PLANNED → GROWING → HARVESTED → CLOSED`, with `PLANNED/GROWING → CANCELLED`. Enforced in the domain entity, not by a CHECK constraint.
- Details are editable only while `PLANNED` or `GROWING`; `StartDate` is frozen once `GROWING`.
- The unique index on `SeasonCode` is the final guard against duplicate codes under concurrent creation; the application retries auto-generated codes and returns `409 SEASON_CODE_EXISTS`.
- `SafeHarvestDate` is **not stored**; it is computed from `SeasonLogs` (see below).

---

### 3.13. `SeasonLogs`

Append-only farming diary for a crop season (no update or delete, to preserve traceability). Created by migration `AddCropSeasons`.

```sql
CREATE TABLE SeasonLogs (
    Id INT IDENTITY PRIMARY KEY,
    SeasonId INT NOT NULL,
    ActivityType NVARCHAR(30) NOT NULL,        -- LAND_PREP / SOWING / WATERING / FERTILIZING / PEST_CONTROL / WEEDING / HARVESTING / OTHER
    ActivityDate DATE NOT NULL,
    Description NVARCHAR(2000) NOT NULL,
    MaterialName NVARCHAR(200) NULL,           -- required for FERTILIZING / PEST_CONTROL
    MaterialQuantity DECIMAL(18,3) NULL,
    MaterialUnit NVARCHAR(50) NULL,            -- required when MaterialQuantity is set
    PreHarvestIntervalDays INT NULL,           -- required (0–365) for PEST_CONTROL only
    ImageUrl NVARCHAR(500) NULL,               -- /uploads/seasons/{guid}.jpg|png
    CreatedBy INT NOT NULL,
    CreatedAt DATETIME NOT NULL,
    CONSTRAINT FK_SeasonLogs_CropSeasons_SeasonId FOREIGN KEY (SeasonId) REFERENCES CropSeasons(Id),
    CONSTRAINT FK_SeasonLogs_Users_CreatedBy FOREIGN KEY (CreatedBy) REFERENCES Users(Id)
);

CREATE INDEX IX_SeasonLogs_SeasonId_ActivityDate ON SeasonLogs(SeasonId, ActivityDate);
CREATE INDEX IX_SeasonLogs_CreatedBy ON SeasonLogs(CreatedBy);
```

Notes:
- Logs can be added while the season is `PLANNED`, `GROWING` or `HARVESTED`; `ActivityDate` must be between the season `StartDate` and today.
- Safe harvest date of a log = `ActivityDate + PreHarvestIntervalDays`; the season's safe harvest date is the maximum over its `PEST_CONTROL` logs. Harvesting before it is rejected.
- Image files live on disk under `wwwroot/uploads/seasons`; only the relative URL is stored.

---

## 4. Summary of changes from previous design

- Simplified primary keys to `INT IDENTITY`.
- Kept roles and organization types as string values instead of multiple lookup tables.
- Separated immutable event history from batch metadata.
- Added explicit batch relation table for split/merge.
- Removed extra lookup tables and overly normalized constructs.
- (2026-12-09) Added `CropSeasons` and append-only `SeasonLogs` for the pre-harvest stage, plus nullable `Batches.SeasonId`.

---

## 5. Recommended usage

- Use `Organizations.Type` to control business process behavior.
- Use `Users.Role` to manage permissions and UI behavior.
- Record every batch lifecycle action in `SupplyChainEvents`.
- Use `BatchRelations` for split/merge lineage, while keeping `Batches` as the current batch entity.
- Record farming activities in `SeasonLogs` and link harvested batches to their season via `Batches.SeasonId`, so Public Trace can show the full farm-to-shelf history.
