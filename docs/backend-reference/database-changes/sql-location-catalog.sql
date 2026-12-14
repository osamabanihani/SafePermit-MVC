BEGIN TRANSACTION;
ALTER TABLE [work_areas] ADD [row_version] rowversion NOT NULL;

ALTER TABLE [sites] ADD [description] nvarchar(500) NULL;

ALTER TABLE [sites] ADD [row_version] rowversion NOT NULL;

INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
VALUES (N'20261102094813_SqlLocationCatalog', N'10.0.14');

COMMIT;
GO
