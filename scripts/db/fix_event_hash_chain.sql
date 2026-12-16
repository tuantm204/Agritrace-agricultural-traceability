/* Tinh lai hash chain cho toan bo SupplyChainEvents theo UTF-8 (khop SupplyChainEvent.ComputeHash).
   Chay: sqlcmd ... -d AgriTraceabilityDB -v Mode=dryrun|apply -i fix_event_hash_chain.sql
   Mode=dryrun: in ket qua roi ROLLBACK. Mode=apply: COMMIT. Can SQL Server 2019+ (collation UTF8). */
SET NOCOUNT ON;
SET XACT_ABORT ON;
BEGIN TRAN;

DECLARE @Id INT, @BatchId INT, @Type NVARCHAR(50), @Data NVARCHAR(MAX);
DECLARE @Prev NVARCHAR(500) = NULL, @Cur NVARCHAR(500), @LastBatch INT = NULL;

DECLARE ev CURSOR LOCAL STATIC FOR
    SELECT Id, BatchId, EventType, EventData FROM SupplyChainEvents WITH (UPDLOCK, HOLDLOCK) ORDER BY BatchId, Id;

OPEN ev;
FETCH NEXT FROM ev INTO @Id, @BatchId, @Type, @Data;
WHILE @@FETCH_STATUS = 0
BEGIN
    IF @LastBatch IS NULL OR @LastBatch <> @BatchId SET @Prev = NULL;
    SET @Cur = LOWER(CONVERT(NVARCHAR(64), HASHBYTES('SHA2_256',
        CAST(CONCAT(ISNULL(@Prev, N''), ISNULL(@Data, N''), @Type) COLLATE Latin1_General_100_CI_AS_SC_UTF8 AS VARCHAR(MAX))), 2));
    UPDATE SupplyChainEvents SET PreviousHash = @Prev, CurrentHash = @Cur WHERE Id = @Id;
    SET @Prev = @Cur;
    SET @LastBatch = @BatchId;
    FETCH NEXT FROM ev INTO @Id, @BatchId, @Type, @Data;
END
CLOSE ev;
DEALLOCATE ev;

SELECT Id, BatchId, ISNULL(PreviousHash, ''), CurrentHash FROM SupplyChainEvents ORDER BY BatchId, Id;

IF '$(Mode)' = 'apply' COMMIT; ELSE ROLLBACK;
PRINT CONCAT('Mode=', '$(Mode)', ', trancount=', @@TRANCOUNT);
