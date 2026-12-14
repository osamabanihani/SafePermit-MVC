BEGIN TRANSACTION;
CREATE TABLE [ptw_policy_documents] (
    [Id] char(36) NOT NULL,
    [OrganizationId] char(36) NOT NULL,
    [SiteId] char(36) NULL,
    [Code] nvarchar(60) NOT NULL,
    [Kind] nvarchar(30) NOT NULL,
    [CreatedById] char(36) NOT NULL,
    [CreatedAt] datetime2(3) NOT NULL,
    [Revision] int NOT NULL,
    [NextVersion] int NOT NULL,
    CONSTRAINT [PK_ptw_policy_documents] PRIMARY KEY ([Id]),
    CONSTRAINT [CK_ptw_policy_counter] CHECK ([Revision] > 0 AND [NextVersion] > 1),
    CONSTRAINT [CK_ptw_policy_kind] CHECK ([Kind] IN ('REGULATORY_PROFILE','INDUSTRY_PACK','PROCEDURE_SETTINGS')),
    CONSTRAINT [FK_ptw_policy_documents_organizations_OrganizationId] FOREIGN KEY ([OrganizationId]) REFERENCES [organizations] ([id]) ON DELETE NO ACTION,
    CONSTRAINT [FK_ptw_policy_documents_sites_SiteId] FOREIGN KEY ([SiteId]) REFERENCES [sites] ([id]) ON DELETE NO ACTION,
    CONSTRAINT [FK_ptw_policy_documents_users_CreatedById] FOREIGN KEY ([CreatedById]) REFERENCES [users] ([id]) ON DELETE NO ACTION
);

CREATE TABLE [ptw_policy_versions] (
    [Id] char(36) NOT NULL,
    [DocumentId] char(36) NOT NULL,
    [Number] int NOT NULL,
    [Title] nvarchar(160) NOT NULL,
    [ContentJson] nvarchar(max) NOT NULL,
    [ContentHash] char(64) NOT NULL,
    [CreatedById] char(36) NOT NULL,
    [CreatedAt] datetime2(3) NOT NULL,
    [SupersedesVersionId] char(36) NULL,
    [Status] nvarchar(20) NOT NULL,
    [Revision] int NOT NULL,
    CONSTRAINT [PK_ptw_policy_versions] PRIMARY KEY ([Id]),
    CONSTRAINT [AK_ptw_policy_versions_DocumentId_Id] UNIQUE ([DocumentId], [Id]),
    CONSTRAINT [CK_ptw_policy_status] CHECK ([Status] IN ('DRAFT','IN_REVIEW','REVIEWED','APPROVED','REVOKED','SUPERSEDED')),
    CONSTRAINT [CK_ptw_policy_version] CHECK ([Number] > 0 AND [Revision] > 0 AND ISJSON([ContentJson])=1),
    CONSTRAINT [FK_ptw_policy_versions_ptw_policy_documents_DocumentId] FOREIGN KEY ([DocumentId]) REFERENCES [ptw_policy_documents] ([Id]) ON DELETE NO ACTION,
    CONSTRAINT [FK_ptw_policy_versions_ptw_policy_versions_DocumentId_SupersedesVersionId] FOREIGN KEY ([DocumentId], [SupersedesVersionId]) REFERENCES [ptw_policy_versions] ([DocumentId], [Id]) ON DELETE NO ACTION,
    CONSTRAINT [FK_ptw_policy_versions_users_CreatedById] FOREIGN KEY ([CreatedById]) REFERENCES [users] ([id]) ON DELETE NO ACTION
);

CREATE TABLE [ptw_policy_attestations] (
    [Id] char(36) NOT NULL,
    [VersionId] char(36) NOT NULL,
    [Action] nvarchar(12) NOT NULL,
    [ExpectedRevision] int NOT NULL,
    [ActorUserId] char(36) NOT NULL,
    [KeyId] nvarchar(80) NOT NULL,
    [Signature] nvarchar(200) NOT NULL,
    [PublicKey] nvarchar(500) NOT NULL,
    [AuthorizationReference] nvarchar(200) NOT NULL,
    [CompetenceReference] nvarchar(200) NOT NULL,
    [EvidenceSha256] char(64) NOT NULL,
    [TrustValidUntil] datetimeoffset NOT NULL,
    [SignedAt] datetimeoffset NOT NULL,
    [RecordedAt] datetime2(3) NOT NULL,
    [Reason] nvarchar(1000) NOT NULL,
    CONSTRAINT [PK_ptw_policy_attestations] PRIMARY KEY ([Id]),
    CONSTRAINT [CK_ptw_policy_action] CHECK ([Action] IN ('REVIEW','APPROVE','REVOKE')),
    CONSTRAINT [FK_ptw_policy_attestations_ptw_policy_versions_VersionId] FOREIGN KEY ([VersionId]) REFERENCES [ptw_policy_versions] ([Id]) ON DELETE NO ACTION,
    CONSTRAINT [FK_ptw_policy_attestations_users_ActorUserId] FOREIGN KEY ([ActorUserId]) REFERENCES [users] ([id]) ON DELETE NO ACTION
);

CREATE TABLE [ptw_policy_events] (
    [Id] char(36) NOT NULL,
    [VersionId] char(36) NOT NULL,
    [Sequence] int NOT NULL,
    [Action] nvarchar(40) NOT NULL,
    [ActorUserId] char(36) NOT NULL,
    [At] datetime2(3) NOT NULL,
    [ContentHash] char(64) NOT NULL,
    CONSTRAINT [PK_ptw_policy_events] PRIMARY KEY ([Id]),
    CONSTRAINT [FK_ptw_policy_events_ptw_policy_versions_VersionId] FOREIGN KEY ([VersionId]) REFERENCES [ptw_policy_versions] ([Id]) ON DELETE NO ACTION,
    CONSTRAINT [FK_ptw_policy_events_users_ActorUserId] FOREIGN KEY ([ActorUserId]) REFERENCES [users] ([id]) ON DELETE NO ACTION
);

CREATE INDEX [IX_ptw_policy_attestations_ActorUserId] ON [ptw_policy_attestations] ([ActorUserId]);

CREATE UNIQUE INDEX [IX_ptw_policy_attestations_VersionId_Action] ON [ptw_policy_attestations] ([VersionId], [Action]);

CREATE INDEX [IX_ptw_policy_documents_CreatedById] ON [ptw_policy_documents] ([CreatedById]);

CREATE UNIQUE INDEX [IX_ptw_policy_documents_OrganizationId_Code] ON [ptw_policy_documents] ([OrganizationId], [Code]);

CREATE INDEX [IX_ptw_policy_documents_SiteId] ON [ptw_policy_documents] ([SiteId]);

CREATE INDEX [IX_ptw_policy_events_ActorUserId] ON [ptw_policy_events] ([ActorUserId]);

CREATE UNIQUE INDEX [IX_ptw_policy_events_VersionId_Sequence] ON [ptw_policy_events] ([VersionId], [Sequence]);

CREATE INDEX [IX_ptw_policy_versions_CreatedById] ON [ptw_policy_versions] ([CreatedById]);

CREATE UNIQUE INDEX [IX_ptw_policy_versions_DocumentId_Number] ON [ptw_policy_versions] ([DocumentId], [Number]);

CREATE INDEX [IX_ptw_policy_versions_DocumentId_SupersedesVersionId] ON [ptw_policy_versions] ([DocumentId], [SupersedesVersionId]);

EXEC(N'CREATE TRIGGER TR_ptw_policy_attestations_append_only ON ptw_policy_attestations AFTER UPDATE, DELETE AS
BEGIN
 SET NOCOUNT ON;
 IF EXISTS(SELECT 1 FROM deleted) THROW 51010, ''Policy history is append-only.'', 1;
END');

EXEC(N'CREATE TRIGGER TR_ptw_policy_events_append_only ON ptw_policy_events AFTER UPDATE, DELETE AS
BEGIN
 SET NOCOUNT ON;
 IF EXISTS(SELECT 1 FROM deleted) THROW 51010, ''Policy history is append-only.'', 1;
END');

EXEC(N'CREATE TRIGGER TR_ptw_policy_versions_immutable ON ptw_policy_versions AFTER UPDATE, DELETE AS
BEGIN
 SET NOCOUNT ON;
 IF EXISTS(SELECT Id,DocumentId,Number,CONVERT(varbinary(max),Title) AS Title,CONVERT(varbinary(max),ContentJson) AS ContentJson,ContentHash,CreatedById,CreatedAt,SupersedesVersionId FROM deleted
 EXCEPT SELECT Id,DocumentId,Number,CONVERT(varbinary(max),Title),CONVERT(varbinary(max),ContentJson),ContentHash,CreatedById,CreatedAt,SupersedesVersionId FROM inserted)
 THROW 51011, ''Policy version content and provenance are immutable. Create another version.'', 1;
END');

EXEC(N'CREATE TRIGGER TR_ptw_policy_documents_scope ON ptw_policy_documents AFTER INSERT, UPDATE, DELETE AS
BEGIN
 SET NOCOUNT ON;
 IF EXISTS(SELECT Id,OrganizationId,SiteId,Code,Kind,CreatedById,CreatedAt FROM deleted EXCEPT SELECT Id,OrganizationId,SiteId,Code,Kind,CreatedById,CreatedAt FROM inserted)
 THROW 51012, ''Policy identity and company scope are immutable.'', 1;
 IF EXISTS(SELECT 1 FROM inserted i JOIN sites s ON i.SiteId=s.id WHERE s.organization_id<>i.OrganizationId)
 THROW 51013, ''Policy site belongs to another company.'', 1;
END');

INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
VALUES (N'20261108181636_AddInertPtwPolicies', N'10.0.14');

COMMIT;
GO
