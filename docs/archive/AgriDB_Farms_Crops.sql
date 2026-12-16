/* =====================================================================
   AgriDB_Farms_Crops.sql - Bảng Farms và Crops khớp với code BE hiện tại
   Nguồn: FarmConfiguration.cs, CropConfiguration.cs, FarmDataModel.cs, CropDataModel.cs
   Khóa chính là GUID (UNIQUEIDENTIFIER), quan hệ 1-N, xóa Farm thì xóa Crop (CASCADE).
   Chạy sau AgriDB.sql (hoặc độc lập) trên database AgriTraceabilityDB.
   ===================================================================== */

IF DB_ID(N'AgriTraceabilityDB') IS NULL
    CREATE DATABASE AgriTraceabilityDB;
GO

USE AgriTraceabilityDB;
GO

/* 1. Xóa bảng cũ (con trước, cha sau) để chạy lại được nhiều lần */
DROP TABLE IF EXISTS Crops;
DROP TABLE IF EXISTS Farms;
GO

/* 2. Tạo bảng */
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

CREATE INDEX IX_Crops_FarmId ON Crops(FarmId);
GO

/* 3. Dữ liệu mẫu: 3 nông trại, 7 mùa vụ */
DECLARE @Farm1 UNIQUEIDENTIFIER = '11111111-1111-1111-1111-111111111111';
DECLARE @Farm2 UNIQUEIDENTIFIER = '22222222-2222-2222-2222-222222222222';
DECLARE @Farm3 UNIQUEIDENTIFIER = '33333333-3333-3333-3333-333333333333';

INSERT INTO Farms (Id, Name, Location, CreatedAt, UpdatedAt) VALUES
(@Farm1, N'Nông trại Sơn La',  N'Xã Mường Bon, Mai Sơn, Sơn La',     '2026-01-01T08:00:00', NULL),
(@Farm2, N'Nông trại Đà Lạt',  N'Phường 8, Đà Lạt, Lâm Đồng',        '2026-01-05T08:00:00', '2026-03-01T09:00:00'),
(@Farm3, N'Nông trại Tiền Giang', N'Xã Long Hưng, Châu Thành, Tiền Giang', '2026-01-10T08:00:00', NULL);

INSERT INTO Crops (Id, FarmId, Name, AreaHectares, CreatedAt, UpdatedAt) VALUES
(NEWID(), @Farm1, N'Cà chua bi', 2.50, '2026-01-02T08:00:00', NULL),
(NEWID(), @Farm1, N'Xoài cát',   5.00, '2026-01-02T08:30:00', NULL),
(NEWID(), @Farm1, N'Xà lách',    1.20, '2026-01-03T08:00:00', '2026-02-01T10:00:00'),
(NEWID(), @Farm2, N'Dâu tây',    3.00, '2026-01-06T08:00:00', NULL),
(NEWID(), @Farm2, N'Xà lách',    1.80, '2026-01-06T08:30:00', NULL),
(NEWID(), @Farm3, N'Sầu riêng',  8.50, '2026-01-11T08:00:00', NULL),
(NEWID(), @Farm3, N'Thanh long', 4.25, '2026-01-11T08:30:00', NULL);
GO

/* 4. Kiểm tra nhanh */
SELECT f.Name AS Farm, COUNT(c.Id) AS TotalCrops, SUM(c.AreaHectares) AS TotalHectares
FROM Farms f LEFT JOIN Crops c ON c.FarmId = f.Id
GROUP BY f.Name;
GO
