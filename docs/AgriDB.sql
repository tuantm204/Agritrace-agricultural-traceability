/* =====================================================================
   AgriDB.sql - AgriTraceabilityDB (Microsoft SQL Server 2022)
   Script tổng hợp 100% khớp với EF Core ApplicationDbContext hiện hành:
     - 14 bảng nghiệp vụ chính:
         Organizations, Users, RefreshTokens, Notifications,
         Products, CropSeasons, SeasonLogs,
         Batches, BatchRelations, BatchImages, SupplyChainEvents,
         Inspections, Certificates, Recalls
     - 2 bảng tương thích EF Core DbContext: Farms, Crops
     - Đầy đủ Primary Key, Foreign Key, Filtered Unique Index & Index
     - Dữ liệu mẫu sạch (DevDataSeeder sẽ tự động băm PLACEHOLDER_HASH)
   ===================================================================== */

IF DB_ID(N'AgriTraceabilityDB') IS NULL
    CREATE DATABASE AgriTraceabilityDB;
GO

USE AgriTraceabilityDB;
GO

/* ---------------------------------------------------------------------
   1. XÓA BẢNG CŨ (theo thứ tự phụ thuộc) để có thể chạy lại nhiều lần
   --------------------------------------------------------------------- */
DROP TABLE IF EXISTS Crops;
DROP TABLE IF EXISTS Farms;
DROP TABLE IF EXISTS BatchImages;
DROP TABLE IF EXISTS BatchRelations;
DROP TABLE IF EXISTS SupplyChainEvents;
DROP TABLE IF EXISTS Certificates;
DROP TABLE IF EXISTS Inspections;
DROP TABLE IF EXISTS Recalls;
DROP TABLE IF EXISTS Batches;
DROP TABLE IF EXISTS SeasonLogs;
DROP TABLE IF EXISTS CropSeasons;
DROP TABLE IF EXISTS Products;
DROP TABLE IF EXISTS Notifications;
DROP TABLE IF EXISTS RefreshTokens;
DROP TABLE IF EXISTS Users;
DROP TABLE IF EXISTS Organizations;
GO

/* ---------------------------------------------------------------------
   2. TẠO BẢNG (16 bảng — khớp 100% ApplicationDbContextModelSnapshot)
   --------------------------------------------------------------------- */

-- 2.1. Organizations (Tổ chức: FARM / PROCESSOR / DISTRIBUTOR / RETAILER)
CREATE TABLE Organizations (
    Id              INT IDENTITY(1,1)   NOT NULL,
    Name            NVARCHAR(200)       NOT NULL,
    Type            NVARCHAR(50)        NOT NULL,       -- FARM | PROCESSOR | DISTRIBUTOR | RETAILER
    Status          NVARCHAR(20)        NOT NULL CONSTRAINT DF_Organizations_Status DEFAULT (N'ACTIVE'),
    Address         NVARCHAR(500)       NULL,
    ContactPhone    NVARCHAR(15)        NULL,
    ContactEmail    NVARCHAR(200)       NULL,
    CreatedAt       DATETIME            NOT NULL CONSTRAINT DF_Organizations_CreatedAt DEFAULT (GETDATE()),
    CONSTRAINT PK_Organizations PRIMARY KEY (Id)
);

-- 2.2. Users (Tài khoản: ADMIN / ORGADMIN / FARMER / OPERATOR / INSPECTOR)
-- Lưu ý: ADMIN và INSPECTOR luôn có OrganizationId = NULL
CREATE TABLE Users (
    Id              INT IDENTITY(1,1)   NOT NULL,
    FullName        NVARCHAR(200)       NULL,
    Email           NVARCHAR(200)       NOT NULL,
    PasswordHash    NVARCHAR(500)       NULL,
    Role            NVARCHAR(50)        NOT NULL,       -- ADMIN | ORGADMIN | FARMER | OPERATOR | INSPECTOR
    OrganizationId  INT                 NULL,
    IsActive        BIT                 NOT NULL CONSTRAINT DF_Users_IsActive DEFAULT (1),
    PhoneNumber     NVARCHAR(15)        NULL,
    Address         NVARCHAR(500)       NULL,
    DateOfBirth     DATE                NULL,
    NationalId      NVARCHAR(12)        NULL,
    Gender          NVARCHAR(10)        NULL,
    AvatarUrl       NVARCHAR(500)       NULL,
    CreatedAt       DATETIME            NOT NULL CONSTRAINT DF_Users_CreatedAt DEFAULT (GETDATE()),
    CONSTRAINT PK_Users PRIMARY KEY (Id),
    CONSTRAINT FK_Users_Organizations FOREIGN KEY (OrganizationId) REFERENCES Organizations(Id)
);

-- 2.3. RefreshTokens (Quản lý phiên & Refresh Token Rotation)
CREATE TABLE RefreshTokens (
    Id              INT IDENTITY(1,1)   NOT NULL,
    UserId          INT                 NOT NULL,
    TokenHash       NVARCHAR(128)       NOT NULL,
    JwtId           NVARCHAR(100)       NOT NULL,
    CreatedAt       DATETIME2           NOT NULL CONSTRAINT DF_RefreshTokens_CreatedAt DEFAULT (SYSUTCDATETIME()),
    ExpiresAt       DATETIME2           NOT NULL,
    RevokedAt       DATETIME2           NULL,
    CONSTRAINT PK_RefreshTokens PRIMARY KEY (Id),
    CONSTRAINT FK_RefreshTokens_Users FOREIGN KEY (UserId) REFERENCES Users(Id)
);

-- 2.4. Notifications (Thông báo thời gian thực)
CREATE TABLE Notifications (
    Id              INT IDENTITY(1,1)   NOT NULL,
    UserId          INT                 NOT NULL,
    Title           NVARCHAR(200)       NOT NULL,
    Message         NVARCHAR(MAX)       NOT NULL,
    IsRead          BIT                 NOT NULL CONSTRAINT DF_Notifications_IsRead DEFAULT (0),
    CreatedAt       DATETIME            NULL     CONSTRAINT DF_Notifications_CreatedAt DEFAULT (GETDATE()),
    CONSTRAINT PK_Notifications PRIMARY KEY (Id),
    CONSTRAINT FK_Notifications_Users FOREIGN KEY (UserId) REFERENCES Users(Id)
);

-- 2.5. Products (Danh mục sản phẩm nông sản)
CREATE TABLE Products (
    Id                  INT IDENTITY(1,1)   NOT NULL,
    OrganizationId      INT                 NOT NULL,
    ProductCode         NVARCHAR(50)        NULL,
    Name                NVARCHAR(200)       NULL,
    Category            NVARCHAR(100)       NULL,
    Variety             NVARCHAR(100)       NULL,
    Unit                NVARCHAR(50)        NULL,
    ShelfLifeDays       INT                 NULL,
    StorageCondition    NVARCHAR(500)       NULL,
    Description         NVARCHAR(2000)      NULL,
    ImageUrl            NVARCHAR(500)       NULL,
    CONSTRAINT PK_Products PRIMARY KEY (Id),
    CONSTRAINT FK_Products_Organizations FOREIGN KEY (OrganizationId) REFERENCES Organizations(Id)
);

-- 2.6. CropSeasons (Mùa vụ canh tác)
CREATE TABLE CropSeasons (
    Id                  INT IDENTITY(1,1)   NOT NULL,
    OrganizationId      INT                 NOT NULL,
    ProductId           INT                 NOT NULL,
    CreatedBy           INT                 NOT NULL,
    SeasonCode          NVARCHAR(50)        NOT NULL,
    Name                NVARCHAR(200)       NOT NULL,
    PlotName            NVARCHAR(200)       NOT NULL,
    PlotLocation        NVARCHAR(500)       NULL,
    AreaHectares        DECIMAL(12,2)       NOT NULL,
    SeedSource          NVARCHAR(300)       NULL,
    ExpectedYieldKg     DECIMAL(18,2)       NULL,
    ActualYieldKg       DECIMAL(18,2)       NULL,
    StartDate           DATE                NOT NULL,
    ExpectedHarvestDate DATE                NULL,
    ActualHarvestDate   DATE                NULL,
    Status              NVARCHAR(20)        NOT NULL,   -- PLANNED | GROWING | HARVESTED | CLOSED | CANCELLED
    Notes               NVARCHAR(2000)      NULL,
    CreatedAt           DATETIME            NOT NULL CONSTRAINT DF_CropSeasons_CreatedAt DEFAULT (GETDATE()),
    UpdatedAt           DATETIME            NULL,
    CONSTRAINT PK_CropSeasons PRIMARY KEY (Id),
    CONSTRAINT FK_CropSeasons_Organizations FOREIGN KEY (OrganizationId) REFERENCES Organizations(Id),
    CONSTRAINT FK_CropSeasons_Products      FOREIGN KEY (ProductId)      REFERENCES Products(Id),
    CONSTRAINT FK_CropSeasons_Users         FOREIGN KEY (CreatedBy)      REFERENCES Users(Id)
);

-- 2.7. SeasonLogs (Nhật ký canh tác & cách ly PHI)
CREATE TABLE SeasonLogs (
    Id                      INT IDENTITY(1,1)   NOT NULL,
    SeasonId                INT                 NOT NULL,
    CreatedBy               INT                 NOT NULL,
    ActivityType            NVARCHAR(30)        NOT NULL,   -- LAND_PREP | PLANTING | FERTILIZING | SPRAYING | WATERING | WEEDING | HARVESTING | OTHER
    ActivityDate            DATE                NOT NULL,
    Description             NVARCHAR(2000)      NOT NULL,
    MaterialName            NVARCHAR(200)       NULL,
    MaterialQuantity        DECIMAL(18,3)       NULL,
    MaterialUnit            NVARCHAR(50)        NULL,
    PreHarvestIntervalDays  INT                 NULL,
    ImageUrl                NVARCHAR(500)       NULL,
    CreatedAt               DATETIME            NOT NULL CONSTRAINT DF_SeasonLogs_CreatedAt DEFAULT (GETDATE()),
    CONSTRAINT PK_SeasonLogs PRIMARY KEY (Id),
    CONSTRAINT FK_SeasonLogs_CropSeasons FOREIGN KEY (SeasonId)  REFERENCES CropSeasons(Id),
    CONSTRAINT FK_SeasonLogs_Users       FOREIGN KEY (CreatedBy) REFERENCES Users(Id)
);

-- 2.8. Batches (Lô hàng nông sản)
CREATE TABLE Batches (
    Id                      INT IDENTITY(1,1)   NOT NULL,
    ProductId               INT                 NOT NULL,
    SeasonId                INT                 NULL,
    CurrentOrganizationId   INT                 NULL,
    ParentBatchId           INT                 NULL,
    RootBatchId             INT                 NULL,
    BatchCode               NVARCHAR(100)       NOT NULL,
    Quantity                DECIMAL(18,2)       NOT NULL,
    QRCode                  NVARCHAR(500)       NULL,
    QualityGrade            NVARCHAR(20)        NULL,       -- GRADE_1 | GRADE_2 | EXPORT
    ExpiryDate              DATE                NULL,
    IsRecalled              BIT                 NOT NULL CONSTRAINT DF_Batches_IsRecalled DEFAULT (0),
    RecallStatus            NVARCHAR(20)        NULL,       -- OPEN | RESOLVED
    CreatedAt               DATETIME            NOT NULL CONSTRAINT DF_Batches_CreatedAt DEFAULT (GETDATE()),
    CONSTRAINT PK_Batches PRIMARY KEY (Id),
    CONSTRAINT FK_Batches_Products      FOREIGN KEY (ProductId)             REFERENCES Products(Id),
    CONSTRAINT FK_Batches_CropSeasons   FOREIGN KEY (SeasonId)              REFERENCES CropSeasons(Id),
    CONSTRAINT FK_Batches_Organizations FOREIGN KEY (CurrentOrganizationId) REFERENCES Organizations(Id),
    CONSTRAINT FK_Batches_Parent        FOREIGN KEY (ParentBatchId)         REFERENCES Batches(Id),
    CONSTRAINT FK_Batches_Root          FOREIGN KEY (RootBatchId)           REFERENCES Batches(Id)
);

-- 2.9. BatchRelations (Phả hệ tách lô SPLIT & gộp lô MERGE)
CREATE TABLE BatchRelations (
    Id              INT IDENTITY(1,1)   NOT NULL,
    SourceBatchId   INT                 NOT NULL,
    TargetBatchId   INT                 NOT NULL,
    RelationType    NVARCHAR(50)        NULL,       -- SPLIT | MERGE
    Quantity        DECIMAL(18,2)       NULL,
    CreatedAt       DATETIME            NULL     CONSTRAINT DF_BatchRelations_CreatedAt DEFAULT (GETDATE()),
    CONSTRAINT PK_BatchRelations PRIMARY KEY (Id),
    CONSTRAINT FK_BatchRelations_Source FOREIGN KEY (SourceBatchId) REFERENCES Batches(Id),
    CONSTRAINT FK_BatchRelations_Target FOREIGN KEY (TargetBatchId) REFERENCES Batches(Id)
);

-- 2.10. SupplyChainEvents (Chuỗi sự kiện bất biến với Hash Chain SHA-256)
CREATE TABLE SupplyChainEvents (
    Id              INT IDENTITY(1,1)   NOT NULL,
    BatchId         INT                 NOT NULL,
    OrganizationId  INT                 NOT NULL,
    UserId          INT                 NOT NULL,
    EventType       NVARCHAR(50)        NOT NULL,   -- HARVEST | PROCESS | PACKAGE | TRANSPORT | INSPECT | RECEIVE | SPLIT | MERGE | RECALL
    EventData       NVARCHAR(MAX)       NULL,
    Location        NVARCHAR(200)       NULL,
    PreviousHash    NVARCHAR(500)       NULL,
    CurrentHash     NVARCHAR(500)       NULL,
    CreatedAt       DATETIME            NULL     CONSTRAINT DF_SupplyChainEvents_CreatedAt DEFAULT (GETDATE()),
    CONSTRAINT PK_SupplyChainEvents PRIMARY KEY (Id),
    CONSTRAINT FK_SupplyChainEvents_Batches       FOREIGN KEY (BatchId)        REFERENCES Batches(Id),
    CONSTRAINT FK_SupplyChainEvents_Organizations FOREIGN KEY (OrganizationId) REFERENCES Organizations(Id),
    CONSTRAINT FK_SupplyChainEvents_Users         FOREIGN KEY (UserId)         REFERENCES Users(Id)
);

-- 2.11. BatchImages (Ảnh minh chứng lô hàng / sự kiện)
CREATE TABLE BatchImages (
    Id              INT IDENTITY(1,1)   NOT NULL,
    BatchId         INT                 NOT NULL,
    EventId         INT                 NULL,
    ImageUrl        NVARCHAR(500)       NOT NULL,
    Caption         NVARCHAR(200)       NULL,
    DisplayOrder    INT                 NULL     CONSTRAINT DF_BatchImages_DisplayOrder DEFAULT (0),
    CreatedAt       DATETIME            NULL     CONSTRAINT DF_BatchImages_CreatedAt DEFAULT (GETDATE()),
    CONSTRAINT PK_BatchImages PRIMARY KEY (Id),
    CONSTRAINT FK_BatchImages_Batches FOREIGN KEY (BatchId) REFERENCES Batches(Id),
    CONSTRAINT FK_BatchImages_Events  FOREIGN KEY (EventId) REFERENCES SupplyChainEvents(Id)
);

-- 2.12. Inspections (Phiếu kiểm định chất lượng)
CREATE TABLE Inspections (
    Id              INT IDENTITY(1,1)   NOT NULL,
    BatchId         INT                 NOT NULL,
    InspectorId     INT                 NOT NULL,
    Result          NVARCHAR(100)       NULL,       -- PASS | FAIL | PENDING
    Notes           NVARCHAR(MAX)       NULL,
    CreatedAt       DATETIME            NULL     CONSTRAINT DF_Inspections_CreatedAt DEFAULT (GETDATE()),
    CONSTRAINT PK_Inspections PRIMARY KEY (Id),
    CONSTRAINT FK_Inspections_Batches FOREIGN KEY (BatchId)     REFERENCES Batches(Id),
    CONSTRAINT FK_Inspections_Users   FOREIGN KEY (InspectorId) REFERENCES Users(Id)
);

-- 2.13. Certificates (Chứng nhận chất lượng VietGAP / GlobalGAP / Hữu cơ...)
CREATE TABLE Certificates (
    Id                  INT IDENTITY(1,1)   NOT NULL,
    BatchId             INT                 NOT NULL,
    InspectionId        INT                 NULL,
    CertificateType     NVARCHAR(100)       NULL,
    CertificateNumber   NVARCHAR(100)       NOT NULL,
    FileUrl             NVARCHAR(500)       NULL,
    IssuedAt            DATETIME            NOT NULL,
    EffectiveFrom       DATETIME            NOT NULL,
    ExpiresAt           DATETIME            NOT NULL,
    Status              NVARCHAR(20)        NOT NULL,   -- ACTIVE | REVOKED | EXPIRED
    RevokedAt           DATETIME            NULL,
    CONSTRAINT PK_Certificates PRIMARY KEY (Id),
    CONSTRAINT FK_Certificates_Batches     FOREIGN KEY (BatchId)      REFERENCES Batches(Id),
    CONSTRAINT FK_Certificates_Inspections FOREIGN KEY (InspectionId) REFERENCES Inspections(Id)
);

-- 2.14. Recalls (Lệnh thu hồi & lan truyền phả hệ)
CREATE TABLE Recalls (
    Id              INT IDENTITY(1,1)   NOT NULL,
    BatchId         INT                 NOT NULL,
    CreatedBy       INT                 NOT NULL,
    Reason          NVARCHAR(500)       NOT NULL,
    Severity        NVARCHAR(50)        NOT NULL,   -- LOW | MEDIUM | HIGH | CRITICAL
    Status          NVARCHAR(20)        NOT NULL CONSTRAINT DF_Recalls_Status DEFAULT (N'OPEN'), -- OPEN | RESOLVED
    CreatedAt       DATETIME            NULL     CONSTRAINT DF_Recalls_CreatedAt DEFAULT (GETDATE()),
    ResolvedAt      DATETIME            NULL,
    CONSTRAINT PK_Recalls PRIMARY KEY (Id),
    CONSTRAINT FK_Recalls_Batches FOREIGN KEY (BatchId)   REFERENCES Batches(Id),
    CONSTRAINT FK_Recalls_Users   FOREIGN KEY (CreatedBy) REFERENCES Users(Id)
);

-- 2.15 & 2.16. Farms & Crops (Tương thích DbSet trong ApplicationDbContext)
CREATE TABLE Farms (
    Id              UNIQUEIDENTIFIER    NOT NULL,
    Name            NVARCHAR(150)       NOT NULL,
    Location        NVARCHAR(250)       NOT NULL,
    CreatedAt       DATETIME2           NOT NULL CONSTRAINT DF_Farms_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt       DATETIME2           NULL,
    CONSTRAINT PK_Farms PRIMARY KEY (Id)
);

CREATE TABLE Crops (
    Id              UNIQUEIDENTIFIER    NOT NULL,
    FarmId          UNIQUEIDENTIFIER    NOT NULL,
    Name            NVARCHAR(150)       NOT NULL,
    AreaHectares    DECIMAL(10,2)       NOT NULL,
    CreatedAt       DATETIME2           NOT NULL CONSTRAINT DF_Crops_CreatedAt DEFAULT (SYSUTCDATETIME()),
    UpdatedAt       DATETIME2           NULL,
    CONSTRAINT PK_Crops PRIMARY KEY (Id),
    CONSTRAINT FK_Crops_Farms FOREIGN KEY (FarmId) REFERENCES Farms(Id) ON DELETE CASCADE
);
GO

/* ---------------------------------------------------------------------
   3. UNIQUE INDEX & NON-CLUSTERED INDEX (khớp 100% EF Core Migrations)
   --------------------------------------------------------------------- */
CREATE UNIQUE INDEX IX_Users_Email       ON Users(Email);
CREATE UNIQUE INDEX IX_Users_NationalId  ON Users(NationalId)  WHERE NationalId  IS NOT NULL;
CREATE UNIQUE INDEX IX_Users_PhoneNumber ON Users(PhoneNumber) WHERE PhoneNumber IS NOT NULL;

CREATE UNIQUE INDEX IX_RefreshTokens_TokenHash ON RefreshTokens(TokenHash);
CREATE        INDEX IX_Notifications_UserId_IsRead ON Notifications(UserId, IsRead);

CREATE UNIQUE INDEX IX_Products_ProductCode ON Products(ProductCode) WHERE ProductCode IS NOT NULL;

CREATE UNIQUE INDEX IX_CropSeasons_SeasonCode              ON CropSeasons(SeasonCode);
CREATE        INDEX IX_CropSeasons_OrganizationId_Status   ON CropSeasons(OrganizationId, Status);
CREATE        INDEX IX_CropSeasons_ProductId               ON CropSeasons(ProductId);
CREATE        INDEX IX_CropSeasons_CreatedBy               ON CropSeasons(CreatedBy);

CREATE        INDEX IX_SeasonLogs_SeasonId_ActivityDate    ON SeasonLogs(SeasonId, ActivityDate);
CREATE        INDEX IX_SeasonLogs_CreatedBy                ON SeasonLogs(CreatedBy);

CREATE UNIQUE INDEX IX_Batches_BatchCode ON Batches(BatchCode);
CREATE        INDEX IX_Batches_SeasonId  ON Batches(SeasonId);

CREATE UNIQUE INDEX IX_BatchRelations_Source_Target_Type
    ON BatchRelations(SourceBatchId, TargetBatchId, RelationType)
    WHERE RelationType IS NOT NULL;

CREATE        INDEX IX_SupplyChainEvents_BatchId_Id ON SupplyChainEvents(BatchId, Id);

CREATE        INDEX IX_Inspections_BatchId ON Inspections(BatchId);

CREATE UNIQUE INDEX IX_Certificates_CertificateNumber ON Certificates(CertificateNumber);
CREATE        INDEX IX_Certificates_BatchId           ON Certificates(BatchId);

CREATE        INDEX IX_Recalls_BatchId ON Recalls(BatchId);

CREATE        INDEX IX_Crops_FarmId ON Crops(FarmId);
GO

/* ---------------------------------------------------------------------
   4. DỮ LIỆU MẪU KHỞI TẠO (Tổ chức & Tài khoản chuẩn cho 5 vai trò)
   Lưu ý: PasswordHash = 'PLACEHOLDER_HASH' sẽ được DevDataSeeder tự động
   băm thành mật khẩu thật khi khởi chạy AgriTrace.API (cấu hình Seed:DevPassword).
   --------------------------------------------------------------------- */
INSERT INTO Organizations (Name, Type, Status, Address, ContactPhone, ContactEmail) VALUES
(N'Hợp tác xã Hà Đông',         N'FARM',        N'ACTIVE', N'Quận Hà Đông, TP. Hà Nội',         N'02438251001', N'htx.hadong@agritrace.vn'),
(N'Nhà máy Sơ chế Hà Đông',     N'PROCESSOR',   N'ACTIVE', N'KCN Biên Giang, Hà Đông, Hà Nội',  N'02438251002', N'soche.hadong@agritrace.vn'),
(N'Công ty Phân phối Miền Bắc', N'DISTRIBUTOR', N'ACTIVE', N'Quận Long Biên, TP. Hà Nội',       N'02438251003', N'phanphoi.mb@agritrace.vn'),
(N'Siêu thị Nông sản Sạch',     N'RETAILER',    N'ACTIVE', N'Quận Cầu Giấy, TP. Hà Nội',        N'02438251004', N'sieuthi.sach@agritrace.vn');

-- ADMIN (OrganizationId = NULL) và INSPECTOR (độc lập, OrganizationId = NULL)
INSERT INTO Users (FullName, Email, PasswordHash, Role, OrganizationId, IsActive, PhoneNumber) VALUES
(N'Quản trị Hệ thống',       N'admin@agritrace.vn',       N'PLACEHOLDER_HASH', N'ADMIN',     NULL, 1, N'0900000001'),
(N'Kiểm định viên Độc lập',  N'inspector@agritrace.vn',   N'PLACEHOLDER_HASH', N'INSPECTOR', NULL, 1, N'0900000002'),
(N'Quản lý HTX Hà Đông',     N'org.farm@agritrace.vn',    N'PLACEHOLDER_HASH', N'ORGADMIN',  1,    1, N'0900000003'),
(N'Nông dân HTX Hà Đông',    N'farmer@agritrace.vn',      N'PLACEHOLDER_HASH', N'FARMER',    1,    1, N'0900000004'),
(N'Quản lý Nhà máy Sơ chế',  N'org.proc@agritrace.vn',    N'PLACEHOLDER_HASH', N'ORGADMIN',  2,    1, N'0900000005'),
(N'Vận hành Nhà máy Sơ chế', N'op.proc@agritrace.vn',     N'PLACEHOLDER_HASH', N'OPERATOR',  2,    1, N'0900000006'),
(N'Vận hành Phân phối',      N'op.dist@agritrace.vn',     N'PLACEHOLDER_HASH', N'OPERATOR',  3,    1, N'0900000007'),
(N'Quản lý Siêu thị',        N'op.retail@agritrace.vn',   N'PLACEHOLDER_HASH', N'OPERATOR',  4,    1, N'0900000008');

-- Sản phẩm mẫu của Nông trại (OrganizationId = 1)
INSERT INTO Products (OrganizationId, ProductCode, Name, Category, Variety, Unit, ShelfLifeDays, StorageCondition, Description) VALUES
(1, N'SP-TOM-001', N'Cà chua hữu cơ', N'Rau củ quả', N'Cà chua Beef',  N'Kg', 14, N'Bảo quản mát 8–12°C, tránh ánh nắng trực tiếp', N'Cà chua trồng theo tiêu chuẩn VietGAP tại HTX Hà Đông.'),
(1, N'SP-APP-001', N'Táo sạch',       N'Trái cây',   N'Táo Gala',      N'Kg', 21, N'Bảo quản lạnh 2–6°C, độ ẩm 85–90%',              N'Táo tuyển chọn đạt tiêu chuẩn an toàn thực phẩm.');
GO
