BEGIN TRANSACTION;
CREATE TABLE [simops_advisory_notices] (
    [id] char(36) NOT NULL,
    [organization_id] char(36) NOT NULL,
    [recipient_id] char(36) NOT NULL,
    [pair_key] nvarchar(80) NOT NULL,
    [pair_fingerprint] nvarchar(40) NOT NULL,
    [rule_version] nvarchar(40) NOT NULL,
    [permit_a_id] char(36) NOT NULL,
    [permit_b_id] char(36) NOT NULL,
    [site_id] char(36) NOT NULL,
    [overlap_start] datetime2(3) NOT NULL,
    [overlap_end] datetime2(3) NOT NULL,
    [origin] nvarchar(10) NOT NULL,
    [created_at] datetime2(3) NOT NULL,
    [read_at] datetime2(3) NULL,
    [superseded_at] datetime2(3) NULL,
    [superseded_reason] nvarchar(10) NULL,
    CONSTRAINT [PK_simops_advisory_notices] PRIMARY KEY ([id]),
    CONSTRAINT [CK_simops_advisory_notices_origin] CHECK ([origin] IN (N'NEW', N'BASELINE')),
    CONSTRAINT [CK_simops_advisory_notices_reason] CHECK ([superseded_reason] IS NULL OR [superseded_reason] IN (N'CHANGED', N'ENDED')),
    CONSTRAINT [FK_simops_advisory_notices_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]) ON DELETE NO ACTION,
    CONSTRAINT [FK_simops_advisory_notices_users_recipient_id] FOREIGN KEY ([recipient_id]) REFERENCES [users] ([id]) ON DELETE NO ACTION
);

CREATE TABLE [simops_advisory_scope_state] (
    [organization_id] char(36) NOT NULL,
    [rule_version] nvarchar(40) NOT NULL,
    [last_fingerprint] nvarchar(64) NULL,
    [recipients_digest] nvarchar(64) NULL,
    [evaluated_at] datetime2(3) NULL,
    [checked_at] datetime2(3) NULL,
    [activated_at] datetime2(3) NOT NULL,
    [lease_owner] nvarchar(64) NULL,
    [lease_until] datetime2(3) NULL,
    [version] int NOT NULL DEFAULT 0,
    [consecutive_failures] int NOT NULL DEFAULT 0,
    [last_failure_at] datetime2(3) NULL,
    [last_error] nvarchar(60) NULL,
    [limited] bit NOT NULL DEFAULT CAST(0 AS bit),
    CONSTRAINT [PK_simops_advisory_scope_state] PRIMARY KEY ([organization_id]),
    CONSTRAINT [FK_simops_advisory_scope_state_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]) ON DELETE NO ACTION
);

CREATE INDEX [IX_simops_advisory_notices_organization_id] ON [simops_advisory_notices] ([organization_id]);

CREATE INDEX [IX_simops_advisory_notices_recipient_state] ON [simops_advisory_notices] ([recipient_id], [superseded_at], [read_at]);

CREATE UNIQUE INDEX [UX_simops_advisory_notices_recipient_pair] ON [simops_advisory_notices] ([recipient_id], [pair_fingerprint]);

INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
VALUES (N'20261201113604_AddSimopsAdvisoryNotices', N'10.0.14');

COMMIT;
GO

