BEGIN TRANSACTION;
CREATE TABLE [organization_lifecycle_settings] (
    [organization_id] char(36) NOT NULL,
    [lifecycle_model] nvarchar(20) NOT NULL DEFAULT N'LEGACY',
    [created_at] datetime2(3) NOT NULL,
    CONSTRAINT [PK_organization_lifecycle_settings] PRIMARY KEY ([organization_id]),
    CONSTRAINT [CK_organization_lifecycle_legacy] CHECK ([lifecycle_model] = N'LEGACY' COLLATE Latin1_General_100_BIN2 AND DATALENGTH([lifecycle_model]) = 12),
    CONSTRAINT [FK_organization_lifecycle_settings_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]) ON DELETE NO ACTION
);

INSERT INTO permissions (id, [key], description, created_at)
SELECT CONVERT(char(36),NEWID()), source.[key], N'Reserved D3 reference only; no operational grant', SYSUTCDATETIME()
FROM (VALUES (N'permit.issue'),(N'permit.authorize.start'),(N'prestart.verify'),(N'issuer.appoint')) source([key])
WHERE NOT EXISTS(SELECT 1 FROM permissions existing WHERE existing.[key]=source.[key]);
INSERT INTO organization_lifecycle_settings (organization_id, lifecycle_model, created_at)
SELECT id, N'LEGACY', SYSUTCDATETIME() FROM organizations;

INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
VALUES (N'20261108192251_AddPtwReadinessFoundation', N'10.0.14');

COMMIT;
GO
