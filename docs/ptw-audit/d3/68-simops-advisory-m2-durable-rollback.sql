BEGIN TRANSACTION;
DROP TABLE [simops_advisory_notices];

DROP TABLE [simops_advisory_scope_state];

DELETE FROM [__EFMigrationsHistory]
WHERE [MigrationId] = N'20261201113604_AddSimopsAdvisoryNotices';

COMMIT;
GO

