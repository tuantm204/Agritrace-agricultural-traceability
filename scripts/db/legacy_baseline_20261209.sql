-- Dua DB legacy (tao bang script) ve trang thai tuong duong sau 4 migration EF va ghi __EFMigrationsHistory.
-- Idempotent. Chay: sqlcmd -b -d <DB> -i legacy_baseline_20261209.sql
SET NOCOUNT ON;
SET XACT_ABORT ON;
GO
BEGIN TRANSACTION;
GO

-- ===== 20261209112302_InitialCreate: Farms/Crops da ton tai, khop schema -> chi baseline.

-- ===== 20261209143136_AddInspectionsAndCertificates
IF COL_LENGTH(N'dbo.Certificates', N'EffectiveFrom') IS NULL
  ALTER TABLE dbo.Certificates ADD EffectiveFrom datetime NOT NULL CONSTRAINT DF_Certificates_EffectiveFrom DEFAULT '2026-12-09T00:00:00.000';
IF COL_LENGTH(N'dbo.Certificates', N'ExpiresAt') IS NULL
  ALTER TABLE dbo.Certificates ADD ExpiresAt datetime NOT NULL CONSTRAINT DF_Certificates_ExpiresAt DEFAULT '2027-12-09T00:00:00.000';
IF COL_LENGTH(N'dbo.Certificates', N'CertificateNumber') IS NULL
  ALTER TABLE dbo.Certificates ADD CertificateNumber nvarchar(100) NOT NULL CONSTRAINT DF_Certificates_CertificateNumber DEFAULT N'LEGACY';
IF COL_LENGTH(N'dbo.Certificates', N'Status') IS NULL
  ALTER TABLE dbo.Certificates ADD Status nvarchar(20) NOT NULL CONSTRAINT DF_Certificates_Status DEFAULT N'ACTIVE';
IF COL_LENGTH(N'dbo.Certificates', N'RevokedAt') IS NULL
  ALTER TABLE dbo.Certificates ADD RevokedAt datetime NULL;
GO
-- Du lieu legacy: hieu luc tu IssuedAt, het han sau 1 nam (gia dinh).
UPDATE dbo.Certificates
  SET EffectiveFrom = IssuedAt, ExpiresAt = DATEADD(YEAR, 1, IssuedAt)
  WHERE CertificateNumber = N'LEGACY' AND IssuedAt IS NOT NULL;
UPDATE dbo.Certificates SET CertificateNumber = CONCAT(N'LEGACY-', Id) WHERE CertificateNumber = N'LEGACY';
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.Certificates') AND name = N'IX_Certificates_CertificateNumber')
  CREATE UNIQUE INDEX IX_Certificates_CertificateNumber ON dbo.Certificates (CertificateNumber);
-- IX_Certificates_BatchId, IX_Inspections_BatchId: da co san.
GO

-- ===== 20261209144652_AddRecallsAndNotifications (bang Recalls/Notifications da co san)
IF COL_LENGTH(N'dbo.Batches', N'IsRecalled') IS NULL
  ALTER TABLE dbo.Batches ADD IsRecalled bit NOT NULL CONSTRAINT DF_Batches_IsRecalled DEFAULT CAST(0 AS bit);
IF COL_LENGTH(N'dbo.Batches', N'RecallStatus') IS NULL
  ALTER TABLE dbo.Batches ADD RecallStatus nvarchar(20) NULL;
IF COL_LENGTH(N'dbo.Recalls', N'Status') IS NULL
  ALTER TABLE dbo.Recalls ADD Status nvarchar(20) NOT NULL CONSTRAINT DF_Recalls_Status DEFAULT N'OPEN';
IF COL_LENGTH(N'dbo.Recalls', N'ResolvedAt') IS NULL
  ALTER TABLE dbo.Recalls ADD ResolvedAt datetime NULL;
GO
UPDATE b SET IsRecalled = 1, RecallStatus = N'RECALLED'
FROM dbo.Batches b
WHERE b.IsRecalled = 0 AND EXISTS (SELECT 1 FROM dbo.Recalls r WHERE r.BatchId = b.Id AND r.Status = N'OPEN');
GO
IF COLUMNPROPERTY(OBJECT_ID(N'dbo.Notifications'), N'IsRead', 'AllowsNull') = 1
BEGIN
  IF EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.Notifications') AND name = N'IX_Notifications_User_IsRead')
    DROP INDEX IX_Notifications_User_IsRead ON dbo.Notifications;
  IF EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.Notifications') AND name = N'IX_Notifications_UserId_IsRead')
    DROP INDEX IX_Notifications_UserId_IsRead ON dbo.Notifications;
  UPDATE dbo.Notifications SET IsRead = 0 WHERE IsRead IS NULL;
  ALTER TABLE dbo.Notifications ALTER COLUMN IsRead bit NOT NULL;
END
IF EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.Notifications') AND name = N'IX_Notifications_User_IsRead')
  DROP INDEX IX_Notifications_User_IsRead ON dbo.Notifications;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'dbo.Notifications') AND name = N'IX_Notifications_UserId_IsRead')
  CREATE INDEX IX_Notifications_UserId_IsRead ON dbo.Notifications (UserId, IsRead);
-- IX_Recalls_BatchId: da co san.
GO

-- ===== 20261209145601_RequireRecallNotificationContent
IF COLUMNPROPERTY(OBJECT_ID(N'dbo.Recalls'), N'Reason', 'AllowsNull') = 1
BEGIN
  UPDATE dbo.Recalls SET Reason = N'' WHERE Reason IS NULL;
  ALTER TABLE dbo.Recalls ALTER COLUMN Reason nvarchar(500) NOT NULL;
END
IF COLUMNPROPERTY(OBJECT_ID(N'dbo.Recalls'), N'Severity', 'AllowsNull') = 1
BEGIN
  UPDATE dbo.Recalls SET Severity = N'LOW' WHERE Severity IS NULL;
  ALTER TABLE dbo.Recalls ALTER COLUMN Severity nvarchar(50) NOT NULL;
END
IF COLUMNPROPERTY(OBJECT_ID(N'dbo.Notifications'), N'Title', 'AllowsNull') = 1
BEGIN
  UPDATE dbo.Notifications SET Title = N'' WHERE Title IS NULL;
  ALTER TABLE dbo.Notifications ALTER COLUMN Title nvarchar(200) NOT NULL;
END
IF COLUMNPROPERTY(OBJECT_ID(N'dbo.Notifications'), N'Message', 'AllowsNull') = 1
BEGIN
  UPDATE dbo.Notifications SET Message = N'' WHERE Message IS NULL;
  ALTER TABLE dbo.Notifications ALTER COLUMN Message nvarchar(max) NOT NULL;
END
GO
IF NOT EXISTS (SELECT 1 FROM sys.default_constraints WHERE parent_object_id = OBJECT_ID(N'dbo.Recalls') AND parent_column_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.Recalls'), N'Reason', 'ColumnId'))
  ALTER TABLE dbo.Recalls ADD CONSTRAINT DF_Recalls_Reason DEFAULT N'' FOR Reason;
IF NOT EXISTS (SELECT 1 FROM sys.default_constraints WHERE parent_object_id = OBJECT_ID(N'dbo.Recalls') AND parent_column_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.Recalls'), N'Severity', 'ColumnId'))
  ALTER TABLE dbo.Recalls ADD CONSTRAINT DF_Recalls_Severity DEFAULT N'' FOR Severity;
IF NOT EXISTS (SELECT 1 FROM sys.default_constraints WHERE parent_object_id = OBJECT_ID(N'dbo.Notifications') AND parent_column_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.Notifications'), N'Title', 'ColumnId'))
  ALTER TABLE dbo.Notifications ADD CONSTRAINT DF_Notifications_Title DEFAULT N'' FOR Title;
IF NOT EXISTS (SELECT 1 FROM sys.default_constraints WHERE parent_object_id = OBJECT_ID(N'dbo.Notifications') AND parent_column_id = COLUMNPROPERTY(OBJECT_ID(N'dbo.Notifications'), N'Message', 'ColumnId'))
  ALTER TABLE dbo.Notifications ADD CONSTRAINT DF_Notifications_Message DEFAULT N'' FOR Message;
GO

-- ===== Khop model EF: cac cot model la NOT NULL (da kiem tra 0 dong NULL ngay 2026-12-09)
IF COLUMNPROPERTY(OBJECT_ID(N'dbo.Batches'), N'CreatedAt', 'AllowsNull') = 1
  ALTER TABLE dbo.Batches ALTER COLUMN CreatedAt datetime NOT NULL;
IF COLUMNPROPERTY(OBJECT_ID(N'dbo.Organizations'), N'CreatedAt', 'AllowsNull') = 1
  ALTER TABLE dbo.Organizations ALTER COLUMN CreatedAt datetime NOT NULL;
IF COLUMNPROPERTY(OBJECT_ID(N'dbo.Users'), N'CreatedAt', 'AllowsNull') = 1
  ALTER TABLE dbo.Users ALTER COLUMN CreatedAt datetime NOT NULL;
IF COLUMNPROPERTY(OBJECT_ID(N'dbo.Users'), N'IsActive', 'AllowsNull') = 1
  ALTER TABLE dbo.Users ALTER COLUMN IsActive bit NOT NULL;
IF COLUMNPROPERTY(OBJECT_ID(N'dbo.Certificates'), N'IssuedAt', 'AllowsNull') = 1
  ALTER TABLE dbo.Certificates ALTER COLUMN IssuedAt datetime NOT NULL;
GO

-- ===== Baseline lich su migration
IF OBJECT_ID(N'dbo.__EFMigrationsHistory') IS NULL
  CREATE TABLE dbo.__EFMigrationsHistory (MigrationId nvarchar(150) NOT NULL CONSTRAINT PK___EFMigrationsHistory PRIMARY KEY, ProductVersion nvarchar(32) NOT NULL);
GO
INSERT INTO dbo.__EFMigrationsHistory (MigrationId, ProductVersion)
SELECT v.MigrationId, N'10.0.9'
FROM (VALUES (N'20261209112302_InitialCreate'), (N'20261209143136_AddInspectionsAndCertificates'),
             (N'20261209144652_AddRecallsAndNotifications'), (N'20261209145601_RequireRecallNotificationContent')) v(MigrationId)
WHERE NOT EXISTS (SELECT 1 FROM dbo.__EFMigrationsHistory h WHERE h.MigrationId = v.MigrationId);
GO
COMMIT TRANSACTION;
GO
SELECT MigrationId, ProductVersion FROM dbo.__EFMigrationsHistory ORDER BY MigrationId;
GO
