/* =====================================================================
   AgriDB.sql - AgriTraceabilityDB (SQL Server 2022)
   Dựa trên docs/Database.md và docs/Database_va_Nghiệp_vu.md
   Gồm: tạo database, 13 bảng (11 bảng nghiệp vụ + Farms/Crops khớp code BE),
   index, dữ liệu mẫu và hash chain SHA-256.
   Chạy trên SQL Server mới (database rỗng) vì dữ liệu mẫu dùng Id 1..N.
   ===================================================================== */

IF DB_ID(N'AgriTraceabilityDB') IS NULL
    CREATE DATABASE AgriTraceabilityDB;
GO

USE AgriTraceabilityDB;
GO

/* ---------------------------------------------------------------------
   1. XÓA BẢNG CŨ (theo thứ tự phụ thuộc) để chạy lại được nhiều lần
   --------------------------------------------------------------------- */
DROP TABLE IF EXISTS Crops;
DROP TABLE IF EXISTS Farms;
DROP TABLE IF EXISTS BatchRelations;
DROP TABLE IF EXISTS Notifications;
DROP TABLE IF EXISTS Recalls;
DROP TABLE IF EXISTS Certificates;
DROP TABLE IF EXISTS Inspections;
DROP TABLE IF EXISTS BatchImages;
DROP TABLE IF EXISTS SupplyChainEvents;
DROP TABLE IF EXISTS Batches;
DROP TABLE IF EXISTS Products;
DROP TABLE IF EXISTS Users;
DROP TABLE IF EXISTS Organizations;
GO

/* ---------------------------------------------------------------------
   2. TẠO BẢNG
   --------------------------------------------------------------------- */
CREATE TABLE Organizations (
    Id INT IDENTITY PRIMARY KEY,
    Name NVARCHAR(200) NOT NULL,
    Type NVARCHAR(50) NOT NULL,                     -- FARM / PROCESSOR / DISTRIBUTOR / RETAILER
    Status NVARCHAR(20) NOT NULL DEFAULT 'ACTIVE',  -- ACTIVE / INACTIVE / SUSPENDED
    CreatedAt DATETIME DEFAULT GETDATE()
);

CREATE TABLE Users (
    Id INT IDENTITY PRIMARY KEY,
    FullName NVARCHAR(200),
    Email NVARCHAR(200) UNIQUE NOT NULL,
    PasswordHash NVARCHAR(500),
    Role NVARCHAR(50) NOT NULL,                     -- ADMIN / ORGADMIN / FARMER / OPERATOR / INSPECTOR
    OrganizationId INT NULL,
    IsActive BIT DEFAULT 1,
    CreatedAt DATETIME DEFAULT GETDATE(),
    CONSTRAINT FK_Users_Organizations FOREIGN KEY (OrganizationId) REFERENCES Organizations(Id)
);

CREATE TABLE Products (
    Id INT IDENTITY PRIMARY KEY,
    Name NVARCHAR(200),
    Category NVARCHAR(100),
    Unit NVARCHAR(50),
    OrganizationId INT NOT NULL,
    CONSTRAINT FK_Products_Organizations FOREIGN KEY (OrganizationId) REFERENCES Organizations(Id)
);

CREATE TABLE Batches (
    Id INT IDENTITY PRIMARY KEY,
    ProductId INT NOT NULL,
    BatchCode NVARCHAR(100) UNIQUE NOT NULL,
    Quantity DECIMAL(18,2) NOT NULL,
    CurrentOrganizationId INT NULL,
    ParentBatchId INT NULL,
    RootBatchId INT NULL,
    QRCode NVARCHAR(500),
    CreatedAt DATETIME DEFAULT GETDATE(),
    CONSTRAINT FK_Batches_Products FOREIGN KEY (ProductId) REFERENCES Products(Id),
    CONSTRAINT FK_Batches_Organizations FOREIGN KEY (CurrentOrganizationId) REFERENCES Organizations(Id),
    CONSTRAINT FK_Batches_Parent FOREIGN KEY (ParentBatchId) REFERENCES Batches(Id)
);

-- SupplyChainEvents phải tạo trước BatchImages vì BatchImages tham chiếu tới nó.
CREATE TABLE SupplyChainEvents (
    Id INT IDENTITY PRIMARY KEY,
    BatchId INT NOT NULL,
    EventType NVARCHAR(50) NOT NULL,                -- HARVEST / PROCESS / PACKAGE / TRANSPORT / INSPECT / RECEIVE / SPLIT / MERGE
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

CREATE TABLE Inspections (
    Id INT IDENTITY PRIMARY KEY,
    BatchId INT NOT NULL,
    InspectorId INT NOT NULL,
    Result NVARCHAR(100),                           -- PASS / FAIL / PENDING
    Notes NVARCHAR(MAX),
    CreatedAt DATETIME DEFAULT GETDATE(),
    CONSTRAINT FK_Inspections_Batches FOREIGN KEY (BatchId) REFERENCES Batches(Id),
    CONSTRAINT FK_Inspections_Users FOREIGN KEY (InspectorId) REFERENCES Users(Id)
);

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

CREATE TABLE Recalls (
    Id INT IDENTITY PRIMARY KEY,
    BatchId INT NOT NULL,
    Reason NVARCHAR(500),
    Severity NVARCHAR(50),                          -- LOW / MEDIUM / HIGH / CRITICAL
    CreatedBy INT NOT NULL,
    CreatedAt DATETIME DEFAULT GETDATE(),
    CONSTRAINT FK_Recalls_Batches FOREIGN KEY (BatchId) REFERENCES Batches(Id),
    CONSTRAINT FK_Recalls_Users FOREIGN KEY (CreatedBy) REFERENCES Users(Id)
);

CREATE TABLE Notifications (
    Id INT IDENTITY PRIMARY KEY,
    UserId INT NOT NULL,
    Title NVARCHAR(200),
    Message NVARCHAR(MAX),
    IsRead BIT DEFAULT 0,
    CreatedAt DATETIME DEFAULT GETDATE(),
    CONSTRAINT FK_Notifications_Users FOREIGN KEY (UserId) REFERENCES Users(Id)
);

CREATE TABLE BatchRelations (
    Id INT IDENTITY PRIMARY KEY,
    SourceBatchId INT NOT NULL,
    TargetBatchId INT NOT NULL,
    RelationType NVARCHAR(50),                      -- SPLIT / MERGE
    Quantity DECIMAL(18,2),
    CreatedAt DATETIME DEFAULT GETDATE(),
    CONSTRAINT FK_Rel_Source FOREIGN KEY (SourceBatchId) REFERENCES Batches(Id),
    CONSTRAINT FK_Rel_Target FOREIGN KEY (TargetBatchId) REFERENCES Batches(Id)
);

-- Farms / Crops: khớp FarmConfiguration, CropConfiguration của BE (khóa chính GUID).
CREATE TABLE Farms (
    Id UNIQUEIDENTIFIER NOT NULL,
    Name NVARCHAR(150) NOT NULL,
    Location NVARCHAR(250) NOT NULL,
    CreatedAt DATETIME2 NOT NULL,
    UpdatedAt DATETIME2 NULL,
    CONSTRAINT PK_Farms PRIMARY KEY (Id)
);

CREATE TABLE Crops (
    Id UNIQUEIDENTIFIER NOT NULL,
    FarmId UNIQUEIDENTIFIER NOT NULL,
    Name NVARCHAR(150) NOT NULL,
    AreaHectares DECIMAL(10,2) NOT NULL,
    CreatedAt DATETIME2 NOT NULL,
    UpdatedAt DATETIME2 NULL,
    CONSTRAINT PK_Crops PRIMARY KEY (Id),
    CONSTRAINT FK_Crops_Farms_FarmId FOREIGN KEY (FarmId) REFERENCES Farms(Id) ON DELETE CASCADE
);
GO

/* ---------------------------------------------------------------------
   3. INDEX phục vụ truy vấn thường dùng
   --------------------------------------------------------------------- */
CREATE INDEX IX_Users_OrganizationId        ON Users(OrganizationId);
CREATE INDEX IX_Products_OrganizationId     ON Products(OrganizationId);
CREATE INDEX IX_Batches_ProductId           ON Batches(ProductId);
CREATE INDEX IX_Batches_CurrentOrgId        ON Batches(CurrentOrganizationId);
CREATE INDEX IX_Events_BatchId_Id           ON SupplyChainEvents(BatchId, Id);
CREATE INDEX IX_BatchImages_BatchId         ON BatchImages(BatchId);
CREATE INDEX IX_Inspections_BatchId         ON Inspections(BatchId);
CREATE INDEX IX_Certificates_BatchId        ON Certificates(BatchId);
CREATE INDEX IX_Recalls_BatchId             ON Recalls(BatchId);
CREATE INDEX IX_Notifications_User_IsRead   ON Notifications(UserId, IsRead);
CREATE INDEX IX_BatchRelations_Source       ON BatchRelations(SourceBatchId);
CREATE INDEX IX_BatchRelations_Target       ON BatchRelations(TargetBatchId);
CREATE INDEX IX_Crops_FarmId                ON Crops(FarmId);
GO

/* ---------------------------------------------------------------------
   4. DỮ LIỆU MẪU
   --------------------------------------------------------------------- */

-- 4.1 Organizations (Id 1..4)
INSERT INTO Organizations (Name, Type, Status, CreatedAt) VALUES
(N'Nông trại Sơn La',              'FARM',        'ACTIVE', '2026-01-01T08:00:00'),
(N'Nhà máy sơ chế Hòa Bình',       'PROCESSOR',   'ACTIVE', '2026-01-02T08:00:00'),
(N'Công ty phân phối Hà Nội',      'DISTRIBUTOR', 'ACTIVE', '2026-01-03T08:00:00'),
(N'Siêu thị Fresh Mart',           'RETAILER',    'ACTIVE', '2026-01-04T08:00:00');

-- 4.2 Users (Id 1..7)
-- LƯU Ý: PasswordHash chỉ là chuỗi giả để test. Khi BE có Auth, hãy thay bằng hash thật
-- (BCrypt/PBKDF2 do BE sinh) hoặc tạo lại user qua API.
INSERT INTO Users (FullName, Email, PasswordHash, Role, OrganizationId, IsActive, CreatedAt) VALUES
(N'Quản trị hệ thống',   'admin@agritrace.vn',        'PLACEHOLDER_HASH', 'ADMIN',     NULL, 1, '2026-01-01T08:30:00'),
(N'Lê Văn Quản',         'orgadmin.farm@agritrace.vn','PLACEHOLDER_HASH', 'ORGADMIN',  1,    1, '2026-01-01T09:00:00'),
(N'Nguyễn Văn An',       'farmer.an@agritrace.vn',    'PLACEHOLDER_HASH', 'FARMER',    1,    1, '2026-01-01T09:10:00'),
(N'Phạm Thị Bình',       'operator.proc@agritrace.vn','PLACEHOLDER_HASH', 'OPERATOR',  2,    1, '2026-01-02T09:00:00'),
(N'Trần Văn Cường',      'operator.dist@agritrace.vn','PLACEHOLDER_HASH', 'OPERATOR',  3,    1, '2026-01-03T09:00:00'),
(N'Hoàng Thị Dung',      'operator.retail@agritrace.vn','PLACEHOLDER_HASH','OPERATOR', 4,    1, '2026-01-04T09:00:00'),
(N'Đỗ Minh Kiểm',        'inspector@agritrace.vn',    'PLACEHOLDER_HASH', 'INSPECTOR', NULL, 1, '2026-01-05T09:00:00');

-- 4.3 Products (Id 1..3)
INSERT INTO Products (Name, Category, Unit, OrganizationId) VALUES
(N'Cà chua bi',  N'Rau củ', 'kg', 1),
(N'Xà lách',     N'Rau củ', 'kg', 1),
(N'Xoài cát',    N'Trái cây','kg', 1);

-- 4.4 Batches (Id 1..5)
-- Lô 1: 500kg ban đầu, tách ra lô 2 (100) và lô 3 (150) -> còn 250.
-- Lô 2, 3: sau khi gộp vào lô 4 (80 + 120) còn lại 20 và 30.
-- Lô 5: xà lách bị thu hồi.
INSERT INTO Batches (ProductId, BatchCode, Quantity, CurrentOrganizationId, ParentBatchId, RootBatchId, QRCode, CreatedAt) VALUES
(1, 'BTH-20260701-001', 250.00, 2, NULL, NULL, 'https://agritrace.vn/trace/1', '2026-07-01T06:00:00'),
(1, 'BTH-20260703-002',  20.00, 4, 1,    1,    'https://agritrace.vn/trace/2', '2026-07-03T07:00:00'),
(1, 'BTH-20260703-003',  30.00, 3, 1,    1,    'https://agritrace.vn/trace/3', '2026-07-03T07:00:00'),
(1, 'BTH-20260704-004', 200.00, 3, NULL, NULL, 'https://agritrace.vn/trace/4', '2026-07-04T07:00:00'),
(2, 'BTH-20260705-005', 300.00, 1, NULL, NULL, 'https://agritrace.vn/trace/5', '2026-07-05T06:00:00');

-- 4.5 SupplyChainEvents (PreviousHash/CurrentHash được tính ở bước 4.10)
INSERT INTO SupplyChainEvents (BatchId, EventType, OrganizationId, UserId, EventData, Location, CreatedAt) VALUES
-- Lô 1 (Id 1..5)
(1, 'HARVEST',   1, 3, N'{"quantityKg": 500, "method": "Thu hoạch thủ công"}',            N'Xã Mường Bon, Sơn La',        '2026-07-01T06:05:00'),
(1, 'INSPECT',   2, 7, N'{"result": "PASS", "standard": "VietGAP"}',                      N'Khu kiểm định Hòa Bình',      '2026-07-02T10:00:00'),
(1, 'PROCESS',   2, 4, N'{"temperature": 25, "humidity": 70}',                             N'Khu chế biến A - Hòa Bình',   '2026-07-02T14:00:00'),
(1, 'PACKAGE',   2, 4, N'{"packaging": "Hộp 1kg", "units": 500}',                         N'Khu đóng gói - Hòa Bình',     '2026-07-02T16:00:00'),
(1, 'SPLIT',     2, 4, N'{"children": [2, 3], "quantities": [100, 150]}',                  N'Kho Hòa Bình',                '2026-07-03T07:00:00'),
-- Lô 2 (Id 6..7)
(2, 'TRANSPORT', 3, 5, N'{"vehicle": "29C-123.45", "temperature": 8}',                   N'Hòa Bình - Hà Nội',           '2026-07-03T12:00:00'),
(2, 'RECEIVE',   4, 6, N'{"shelf": "A3"}',                                                 N'Fresh Mart - Cầu Giấy',       '2026-07-04T08:00:00'),
-- Lô 3 (Id 8..9)
(3, 'TRANSPORT', 3, 5, N'{"vehicle": "29C-678.90", "temperature": 8}',                   N'Hòa Bình - Hà Nội',           '2026-07-03T12:30:00'),
(3, 'RECEIVE',   3, 5, N'{"warehouse": "Kho trung tâm"}',                                  N'Kho phân phối Hà Nội',        '2026-07-04T06:00:00'),
-- Lô 4 (Id 10)
(4, 'MERGE',     3, 5, N'{"sources": [{"batchId": 2, "quantity": 80}, {"batchId": 3, "quantity": 120}]}', N'Kho phân phối Hà Nội', '2026-07-04T07:00:00'),
-- Lô 5 (Id 11..12)
(5, 'HARVEST',   1, 3, N'{"quantityKg": 300}',                                              N'Xã Mường Bon, Sơn La',        '2026-07-05T06:05:00'),
(5, 'INSPECT',   1, 7, N'{"result": "FAIL", "reason": "Dư lượng hóa chất vượt ngưỡng"}', N'Nông trại Sơn La',           '2026-07-05T09:00:00');

-- 4.6 BatchImages
INSERT INTO BatchImages (BatchId, ImageUrl, Caption, DisplayOrder, EventId, CreatedAt) VALUES
(1, 'https://cdn.agritrace.vn/batches/1/img001.jpg', N'Ảnh thu hoạch',      1, 1,    '2026-07-01T07:00:00'),
(1, 'https://cdn.agritrace.vn/batches/1/img002.jpg', N'Ảnh đóng gói',      2, 4,    '2026-07-02T16:30:00'),
(5, 'https://cdn.agritrace.vn/batches/5/img001.jpg', N'Xà lách tại ruộng', 1, 11,   '2026-07-05T07:00:00');

-- 4.7 Inspections
INSERT INTO Inspections (BatchId, InspectorId, Result, Notes, CreatedAt) VALUES
(1, 7, 'PASS', N'Mẫu đạt tiêu chuẩn VietGAP, độ ẩm 12.5%',             '2026-07-02T10:00:00'),
(5, 7, 'FAIL', N'Phát hiện dư lượng hóa chất vượt ngưỡng cho phép',    '2026-07-05T09:00:00');

-- 4.8 Certificates (1 gắn kiểm định, 1 chứng nhận ngoài không có InspectionId)
INSERT INTO Certificates (BatchId, InspectionId, CertificateType, FileUrl, IssuedAt) VALUES
(1, 1,    'VietGAP', 'https://cdn.agritrace.vn/certs/vietgap001.pdf', '2026-07-02T11:00:00'),
(1, NULL, 'Organic', 'https://cdn.agritrace.vn/certs/organic001.pdf', '2026-06-01T00:00:00');

-- 4.9 Recalls, Notifications, BatchRelations
INSERT INTO Recalls (BatchId, Reason, Severity, CreatedBy, CreatedAt) VALUES
(5, N'Phát hiện dư lượng hóa chất vượt ngưỡng', 'HIGH', 7, '2026-07-05T10:00:00');

INSERT INTO Notifications (UserId, Title, Message, IsRead, CreatedAt) VALUES
(3, N'Thu hồi sản phẩm',        N'Lô hàng BTH-20260705-005 đã bị thu hồi (mức HIGH)',      0, '2026-07-05T10:01:00'),
(2, N'Thu hồi sản phẩm',        N'Lô hàng BTH-20260705-005 đã bị thu hồi (mức HIGH)',      0, '2026-07-05T10:01:00'),
(3, N'Kiểm định hoàn tất',      N'Lô hàng BTH-20260701-001 đạt kiểm định VietGAP',         1, '2026-07-02T10:05:00'),
(4, N'Đã nhận lô hàng',         N'Bạn đã tiếp nhận lô BTH-20260701-001',                   1, '2026-07-02T09:00:00'),
(6, N'Lô hàng mới về cửa hàng', N'Lô BTH-20260703-002 đã được tiếp nhận tại Fresh Mart', 0, '2026-07-04T08:05:00');

INSERT INTO BatchRelations (SourceBatchId, TargetBatchId, RelationType, Quantity, CreatedAt) VALUES
(1, 2, 'SPLIT', 100.00, '2026-07-03T07:00:00'),
(1, 3, 'SPLIT', 150.00, '2026-07-03T07:00:00'),
(2, 4, 'MERGE',  80.00, '2026-07-04T07:00:00'),
(3, 4, 'MERGE', 120.00, '2026-07-04T07:00:00');
GO

/* ---------------------------------------------------------------------
   4.10 TÍNH HASH CHAIN (SHA-256) cho từng lô, theo thứ tự sự kiện
        CurrentHash = SHA256(PreviousHash + EventData + EventType)
        Sự kiện đầu tiên của lô có PreviousHash = NULL.
   --------------------------------------------------------------------- */
DECLARE @Id INT, @BatchId INT, @Type NVARCHAR(50), @Data NVARCHAR(MAX);
DECLARE @Prev NVARCHAR(500) = NULL, @Cur NVARCHAR(500), @LastBatch INT = NULL;

DECLARE ev CURSOR LOCAL FAST_FORWARD FOR
    SELECT Id, BatchId, EventType, EventData
    FROM SupplyChainEvents
    ORDER BY BatchId, Id;

OPEN ev;
FETCH NEXT FROM ev INTO @Id, @BatchId, @Type, @Data;
WHILE @@FETCH_STATUS = 0
BEGIN
    IF @LastBatch IS NULL OR @LastBatch <> @BatchId SET @Prev = NULL;

    -- Bam byte UTF-8 de khop SupplyChainEvent.ComputeHash (NVARCHAR mac dinh la UTF-16LE).
    SET @Cur = LOWER(CONVERT(NVARCHAR(64),
               HASHBYTES('SHA2_256', CAST(CONCAT(ISNULL(@Prev, N''), ISNULL(@Data, N''), @Type)
                   COLLATE Latin1_General_100_CI_AS_SC_UTF8 AS VARCHAR(MAX))), 2));

    UPDATE SupplyChainEvents SET PreviousHash = @Prev, CurrentHash = @Cur WHERE Id = @Id;

    SET @Prev = @Cur;
    SET @LastBatch = @BatchId;
    FETCH NEXT FROM ev INTO @Id, @BatchId, @Type, @Data;
END
CLOSE ev;
DEALLOCATE ev;
GO

/* ---------------------------------------------------------------------
   4.11 DỮ LIỆU MẪU FARMS / CROPS (khớp code BE, khóa GUID)
   --------------------------------------------------------------------- */
DECLARE @Farm1 UNIQUEIDENTIFIER = '11111111-1111-1111-1111-111111111111';
DECLARE @Farm2 UNIQUEIDENTIFIER = '22222222-2222-2222-2222-222222222222';
DECLARE @Farm3 UNIQUEIDENTIFIER = '33333333-3333-3333-3333-333333333333';

INSERT INTO Farms (Id, Name, Location, CreatedAt, UpdatedAt) VALUES
(@Farm1, N'Nông trại Sơn La',     N'Xã Mường Bon, Mai Sơn, Sơn La',          '2026-01-01T08:00:00', NULL),
(@Farm2, N'Nông trại Đà Lạt',     N'Phường 8, Đà Lạt, Lâm Đồng',             '2026-01-05T08:00:00', '2026-03-01T09:00:00'),
(@Farm3, N'Nông trại Tiền Giang', N'Xã Long Hưng, Châu Thành, Tiền Giang',   '2026-01-10T08:00:00', NULL);

INSERT INTO Crops (Id, FarmId, Name, AreaHectares, CreatedAt, UpdatedAt) VALUES
(NEWID(), @Farm1, N'Cà chua bi', 2.50, '2026-01-02T08:00:00', NULL),
(NEWID(), @Farm1, N'Xoài cát',   5.00, '2026-01-02T08:30:00', NULL),
(NEWID(), @Farm1, N'Xà lách',    1.20, '2026-01-03T08:00:00', '2026-02-01T10:00:00'),
(NEWID(), @Farm2, N'Dâu tây',    3.00, '2026-01-06T08:00:00', NULL),
(NEWID(), @Farm2, N'Xà lách',    1.80, '2026-01-06T08:30:00', NULL),
(NEWID(), @Farm3, N'Sầu riêng',  8.50, '2026-01-11T08:00:00', NULL),
(NEWID(), @Farm3, N'Thanh long', 4.25, '2026-01-11T08:30:00', NULL);
GO

/* ---------------------------------------------------------------------
   5. KIỂM TRA NHANH
   --------------------------------------------------------------------- */
SELECT 'Organizations' AS TableName, COUNT(*) AS Total FROM Organizations UNION ALL
SELECT 'Users', COUNT(*) FROM Users UNION ALL
SELECT 'Products', COUNT(*) FROM Products UNION ALL
SELECT 'Batches', COUNT(*) FROM Batches UNION ALL
SELECT 'SupplyChainEvents', COUNT(*) FROM SupplyChainEvents UNION ALL
SELECT 'BatchImages', COUNT(*) FROM BatchImages UNION ALL
SELECT 'Inspections', COUNT(*) FROM Inspections UNION ALL
SELECT 'Certificates', COUNT(*) FROM Certificates UNION ALL
SELECT 'Recalls', COUNT(*) FROM Recalls UNION ALL
SELECT 'Notifications', COUNT(*) FROM Notifications UNION ALL
SELECT 'BatchRelations', COUNT(*) FROM BatchRelations;

-- Timeline lô 1 kèm hash chain
SELECT Id, EventType, Location, LEFT(PreviousHash, 8) AS Prev8, LEFT(CurrentHash, 8) AS Cur8, CreatedAt
FROM SupplyChainEvents WHERE BatchId = 1 ORDER BY Id;
GO
