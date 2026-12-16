USE AgriTraceabilityDB;
GO

IF OBJECT_ID('dbo.RefreshTokens', 'U') IS NULL
BEGIN
    CREATE TABLE dbo.RefreshTokens (
        Id          INT IDENTITY(1,1) PRIMARY KEY,
        UserId      INT           NOT NULL,
        TokenHash   NVARCHAR(128) NOT NULL,
        JwtId       NVARCHAR(100) NOT NULL,
        CreatedAt   DATETIME      NOT NULL DEFAULT GETUTCDATE(),
        ExpiresAt   DATETIME      NOT NULL,
        RevokedAt   DATETIME      NULL,
        CONSTRAINT FK_RefreshTokens_Users FOREIGN KEY (UserId) REFERENCES dbo.Users(Id)
    );
    CREATE UNIQUE INDEX IX_RefreshTokens_TokenHash ON dbo.RefreshTokens(TokenHash);
END
GO
