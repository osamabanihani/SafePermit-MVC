IF OBJECT_ID(N'[__EFMigrationsHistory]') IS NULL
BEGIN
    CREATE TABLE [__EFMigrationsHistory] (
        [MigrationId] nvarchar(150) NOT NULL,
        [ProductVersion] nvarchar(32) NOT NULL,
        CONSTRAINT [PK___EFMigrationsHistory] PRIMARY KEY ([MigrationId])
    );
END;
GO

BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [organizations] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [legal_name] nvarchar(200) NOT NULL,
        [display_name] nvarchar(120) NOT NULL,
        [slug] nvarchar(60) NOT NULL,
        [industry] nvarchar(120) NULL,
        [email] nvarchar(254) NULL,
        [phone] nvarchar(40) NULL,
        [address_line1] nvarchar(200) NULL,
        [address_line2] nvarchar(200) NULL,
        [city] nvarchar(120) NULL,
        [region] nvarchar(120) NULL,
        [postal_code] nvarchar(20) NULL,
        [country_code] nchar(2) NULL,
        [logo_url] nvarchar(500) NULL,
        [timezone] nvarchar(64) NOT NULL DEFAULT N'UTC',
        [status] nvarchar(30) NOT NULL DEFAULT N'ACTIVE',
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT [PK_organizations] PRIMARY KEY ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [permissions] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [key] nvarchar(80) NOT NULL,
        [description] nvarchar(300) NOT NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT [PK_permissions] PRIMARY KEY ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [permit_status_transitions] (
        [from_status] nvarchar(30) NOT NULL,
        [to_status] nvarchar(30) NOT NULL,
        CONSTRAINT [PK_permit_status_transitions] PRIMARY KEY ([from_status], [to_status])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [roles] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [key] nvarchar(60) NOT NULL,
        [name] nvarchar(120) NOT NULL,
        [description] nvarchar(500) NULL,
        [scope] nvarchar(30) NOT NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT [PK_roles] PRIMARY KEY ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [users] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [full_name] nvarchar(160) NOT NULL,
        [phone] nvarchar(40) NULL,
        [job_title] nvarchar(120) NULL,
        [profile_image_url] nvarchar(500) NULL,
        [must_change_password] bit NOT NULL DEFAULT CAST(1 AS bit),
        [status] nvarchar(30) NOT NULL DEFAULT N'INVITED',
        [failed_login_count] int NOT NULL DEFAULT 0,
        [locked_until] datetime2(3) NULL,
        [last_login_at] datetime2(3) NULL,
        [password_changed_at] datetime2(3) NULL,
        [deleted_at] datetime2(3) NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [email_verified_at] datetime2(3) NULL,
        [user_name] nvarchar(256) NULL,
        [normalized_user_name] nvarchar(256) NULL,
        [email] nvarchar(254) NOT NULL,
        [normalized_email] nvarchar(256) NULL,
        [EmailConfirmed] bit NOT NULL,
        [password_hash] nvarchar(255) NULL,
        [SecurityStamp] nvarchar(max) NULL,
        [ConcurrencyStamp] nvarchar(max) NULL,
        [PhoneNumber] nvarchar(max) NULL,
        [PhoneNumberConfirmed] bit NOT NULL,
        [TwoFactorEnabled] bit NOT NULL,
        [LockoutEnd] datetimeoffset NULL,
        [LockoutEnabled] bit NOT NULL,
        [AccessFailedCount] int NOT NULL,
        CONSTRAINT [PK_users] PRIMARY KEY ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [hazard_categories] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [organization_id] char(36) NOT NULL,
        [code] nvarchar(40) NOT NULL,
        [name] nvarchar(120) NOT NULL,
        [description] nvarchar(500) NULL,
        [is_active] bit NOT NULL DEFAULT CAST(1 AS bit),
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT [PK_hazard_categories] PRIMARY KEY ([id]),
        CONSTRAINT [AK_hazard_categories_id_organization_id] UNIQUE ([id], [organization_id]),
        CONSTRAINT [FK_hazard_categories_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [permit_number_sequences] (
        [organization_id] char(36) NOT NULL,
        [prefix] nvarchar(10) NOT NULL DEFAULT N'PTW',
        [next_value] int NOT NULL DEFAULT 1201,
        CONSTRAINT [PK_permit_number_sequences] PRIMARY KEY ([organization_id]),
        CONSTRAINT [FK_permit_number_sequences_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [risk_matrices] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [organization_id] char(36) NOT NULL,
        [name] nvarchar(120) NOT NULL,
        [likelihood_levels] int NOT NULL DEFAULT 5,
        [severity_levels] int NOT NULL DEFAULT 5,
        [max_acceptable_residual] int NOT NULL DEFAULT 9,
        [is_default] bit NOT NULL DEFAULT CAST(0 AS bit),
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [version] int NOT NULL DEFAULT 1,
        CONSTRAINT [PK_risk_matrices] PRIMARY KEY ([id]),
        CONSTRAINT [AK_risk_matrices_id_organization_id] UNIQUE ([id], [organization_id]),
        CONSTRAINT [FK_risk_matrices_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [sites] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [organization_id] char(36) NOT NULL,
        [code] nvarchar(30) NOT NULL,
        [name] nvarchar(160) NOT NULL,
        [address] nvarchar(300) NULL,
        [latitude] decimal(9,6) NULL,
        [longitude] decimal(9,6) NULL,
        [status] nvarchar(30) NOT NULL DEFAULT N'ACTIVE',
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [timezone] nvarchar(64) NULL,
        CONSTRAINT [PK_sites] PRIMARY KEY ([id]),
        CONSTRAINT [AK_sites_id_organization_id] UNIQUE ([id], [organization_id]),
        CONSTRAINT [FK_sites_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [role_permissions] (
        [role_id] char(36) NOT NULL,
        [permission_id] char(36) NOT NULL,
        CONSTRAINT [PK_role_permissions] PRIMARY KEY ([role_id], [permission_id]),
        CONSTRAINT [FK_role_permissions_permissions_permission_id] FOREIGN KEY ([permission_id]) REFERENCES [permissions] ([id]),
        CONSTRAINT [FK_role_permissions_roles_role_id] FOREIGN KEY ([role_id]) REFERENCES [roles] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [AspNetUserClaims] (
        [Id] int NOT NULL IDENTITY,
        [UserId] char(36) NOT NULL,
        [ClaimType] nvarchar(max) NULL,
        [ClaimValue] nvarchar(max) NULL,
        CONSTRAINT [PK_AspNetUserClaims] PRIMARY KEY ([Id]),
        CONSTRAINT [FK_AspNetUserClaims_users_UserId] FOREIGN KEY ([UserId]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [AspNetUserLogins] (
        [LoginProvider] nvarchar(450) NOT NULL,
        [ProviderKey] nvarchar(450) NOT NULL,
        [ProviderDisplayName] nvarchar(max) NULL,
        [UserId] char(36) NOT NULL,
        CONSTRAINT [PK_AspNetUserLogins] PRIMARY KEY ([LoginProvider], [ProviderKey]),
        CONSTRAINT [FK_AspNetUserLogins_users_UserId] FOREIGN KEY ([UserId]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [AspNetUserTokens] (
        [UserId] char(36) NOT NULL,
        [LoginProvider] nvarchar(450) NOT NULL,
        [Name] nvarchar(450) NOT NULL,
        [Value] nvarchar(max) NULL,
        CONSTRAINT [PK_AspNetUserTokens] PRIMARY KEY ([UserId], [LoginProvider], [Name]),
        CONSTRAINT [FK_AspNetUserTokens_users_UserId] FOREIGN KEY ([UserId]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [audit_logs] (
        [id] bigint NOT NULL IDENTITY,
        [organization_id] char(36) NULL,
        [actor_user_id] char(36) NULL,
        [action] nvarchar(80) NOT NULL,
        [entity_type] nvarchar(60) NOT NULL,
        [entity_id] nvarchar(64) NOT NULL,
        [previous_values] nvarchar(max) NULL,
        [new_values] nvarchar(max) NULL,
        [ip_address] nvarchar(64) NULL,
        [user_agent] nvarchar(500) NULL,
        [request_id] nvarchar(64) NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT [PK_audit_logs] PRIMARY KEY ([id]),
        CONSTRAINT [FK_audit_logs_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
        CONSTRAINT [FK_audit_logs_users_actor_user_id] FOREIGN KEY ([actor_user_id]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [contact_messages] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [version] int NOT NULL DEFAULT 1,
        [organization_id] char(36) NULL,
        [submitted_by_id] char(36) NULL,
        [name] nvarchar(80) NOT NULL,
        [email] nvarchar(100) NOT NULL,
        [topic] nvarchar(40) NOT NULL,
        [message] nvarchar(800) NOT NULL,
        [read_at] datetime2(3) NULL,
        [read_by_id] char(36) NULL,
        CONSTRAINT [PK_contact_messages] PRIMARY KEY ([id]),
        CONSTRAINT [FK_contact_messages_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
        CONSTRAINT [FK_contact_messages_users_read_by_id] FOREIGN KEY ([read_by_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_contact_messages_users_submitted_by_id] FOREIGN KEY ([submitted_by_id]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [contractors] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [organization_id] char(36) NOT NULL,
        [company_name] nvarchar(200) NOT NULL,
        [registration_number] nvarchar(80) NOT NULL,
        [contact_name] nvarchar(160) NOT NULL,
        [email] nvarchar(254) NOT NULL,
        [phone] nvarchar(40) NULL,
        [insurance_provider] nvarchar(160) NULL,
        [insurance_policy_number] nvarchar(80) NULL,
        [insurance_coverage_amount] decimal(14,2) NULL,
        [insurance_expires_at] date NULL,
        [certification_status] nvarchar(30) NOT NULL DEFAULT N'NOT_PROVIDED',
        [certification_expires_at] date NULL,
        [approval_status] nvarchar(30) NOT NULL DEFAULT N'PENDING',
        [approved_by_id] char(36) NULL,
        [approved_at] datetime2(3) NULL,
        [approval_expires_at] date NULL,
        [deleted_at] datetime2(3) NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT [PK_contractors] PRIMARY KEY ([id]),
        CONSTRAINT [AK_contractors_id_organization_id] UNIQUE ([id], [organization_id]),
        CONSTRAINT [FK_contractors_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
        CONSTRAINT [FK_contractors_users_approved_by_id] FOREIGN KEY ([approved_by_id]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [email_change_requests] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [user_id] char(36) NOT NULL,
        [current_email] nvarchar(254) NOT NULL,
        [new_email] nvarchar(254) NOT NULL,
        [status] nvarchar(30) NOT NULL DEFAULT N'PENDING',
        [expires_at] datetime2(3) NOT NULL,
        [completed_at] datetime2(3) NULL,
        [cancelled_at] datetime2(3) NULL,
        CONSTRAINT [PK_email_change_requests] PRIMARY KEY ([id]),
        CONSTRAINT [FK_email_change_requests_users_user_id] FOREIGN KEY ([user_id]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [sessions] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [user_id] char(36) NOT NULL,
        [token_hash] nchar(64) NOT NULL,
        [expires_at] datetime2(3) NOT NULL,
        [revoked_at] datetime2(3) NULL,
        [ip_address] nvarchar(64) NULL,
        [user_agent] nvarchar(500) NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT [PK_sessions] PRIMARY KEY ([id]),
        CONSTRAINT [FK_sessions_users_user_id] FOREIGN KEY ([user_id]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [user_roles] (
        [user_id] char(36) NOT NULL,
        [role_id] char(36) NOT NULL,
        [granted_by_id] char(36) NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT [PK_user_roles] PRIMARY KEY ([user_id], [role_id]),
        CONSTRAINT [FK_user_roles_roles_role_id] FOREIGN KEY ([role_id]) REFERENCES [roles] ([id]),
        CONSTRAINT [FK_user_roles_users_granted_by_id] FOREIGN KEY ([granted_by_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_user_roles_users_user_id] FOREIGN KEY ([user_id]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [hazards] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [organization_id] char(36) NOT NULL,
        [category_id] char(36) NOT NULL,
        [name] nvarchar(160) NOT NULL,
        [description] nvarchar(1000) NULL,
        [typical_controls] nvarchar(2000) NULL,
        [is_active] bit NOT NULL DEFAULT CAST(1 AS bit),
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT [PK_hazards] PRIMARY KEY ([id]),
        CONSTRAINT [AK_hazards_id_organization_id] UNIQUE ([id], [organization_id]),
        CONSTRAINT [FK_hazards_hazard_categories_category_id_organization_id] FOREIGN KEY ([category_id], [organization_id]) REFERENCES [hazard_categories] ([id], [organization_id]),
        CONSTRAINT [FK_hazards_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [permit_types] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [organization_id] char(36) NOT NULL,
        [code] nvarchar(40) NOT NULL,
        [name] nvarchar(120) NOT NULL,
        [description] nvarchar(1000) NULL,
        [color_hex] nchar(7) NULL,
        [requires_isolation] bit NOT NULL DEFAULT CAST(0 AS bit),
        [requires_gas_test] bit NOT NULL DEFAULT CAST(0 AS bit),
        [default_validity_hours] int NOT NULL DEFAULT 8,
        [max_validity_hours] int NOT NULL DEFAULT 12,
        [risk_matrix_id] char(36) NULL,
        [is_active] bit NOT NULL DEFAULT CAST(1 AS bit),
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT [PK_permit_types] PRIMARY KEY ([id]),
        CONSTRAINT [AK_permit_types_id_organization_id] UNIQUE ([id], [organization_id]),
        CONSTRAINT [FK_permit_types_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
        CONSTRAINT [FK_permit_types_risk_matrices_risk_matrix_id_organization_id] FOREIGN KEY ([risk_matrix_id], [organization_id]) REFERENCES [risk_matrices] ([id], [organization_id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [risk_matrix_bands] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [matrix_id] char(36) NOT NULL,
        [level] nvarchar(30) NOT NULL,
        [min_score] int NOT NULL,
        [max_score] int NOT NULL,
        CONSTRAINT [PK_risk_matrix_bands] PRIMARY KEY ([id]),
        CONSTRAINT [FK_risk_matrix_bands_risk_matrices_matrix_id] FOREIGN KEY ([matrix_id]) REFERENCES [risk_matrices] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [risk_indicators] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [organization_id] char(36) NOT NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [version] int NOT NULL DEFAULT 1,
        [site_id] char(36) NOT NULL,
        [title] nvarchar(160) NOT NULL,
        [location_reference] nvarchar(300) NULL,
        [analyst_id] char(36) NOT NULL,
        [interpretation] nvarchar(max) NOT NULL,
        [status] nvarchar(30) NOT NULL DEFAULT N'OPEN',
        CONSTRAINT [PK_risk_indicators] PRIMARY KEY ([id]),
        CONSTRAINT [FK_risk_indicators_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
        CONSTRAINT [FK_risk_indicators_sites_site_id_organization_id] FOREIGN KEY ([site_id], [organization_id]) REFERENCES [sites] ([id], [organization_id]),
        CONSTRAINT [FK_risk_indicators_users_analyst_id] FOREIGN KEY ([analyst_id]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [safety_passports] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [organization_id] char(36) NOT NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [version] int NOT NULL DEFAULT 1,
        [subject_user_id] char(36) NOT NULL,
        [site_id] char(36) NOT NULL,
        [title] nvarchar(160) NOT NULL,
        [employee_identifier] nvarchar(60) NULL,
        [valid_until] date NOT NULL,
        [training_evidence] nvarchar(max) NOT NULL,
        [status] nvarchar(30) NOT NULL DEFAULT N'PENDING',
        [verified_by_id] char(36) NULL,
        [verified_at] datetime2(3) NULL,
        CONSTRAINT [PK_safety_passports] PRIMARY KEY ([id]),
        CONSTRAINT [AK_safety_passports_id_organization_id] UNIQUE ([id], [organization_id]),
        CONSTRAINT [AK_safety_passports_id_site_id_organization_id] UNIQUE ([id], [site_id], [organization_id]),
        CONSTRAINT [FK_safety_passports_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
        CONSTRAINT [FK_safety_passports_sites_site_id_organization_id] FOREIGN KEY ([site_id], [organization_id]) REFERENCES [sites] ([id], [organization_id]),
        CONSTRAINT [FK_safety_passports_users_subject_user_id] FOREIGN KEY ([subject_user_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_safety_passports_users_verified_by_id] FOREIGN KEY ([verified_by_id]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [zones] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [organization_id] char(36) NOT NULL,
        [site_id] char(36) NOT NULL,
        [code] nvarchar(30) NOT NULL,
        [name] nvarchar(160) NOT NULL,
        [description] nvarchar(500) NULL,
        [status] nvarchar(30) NOT NULL DEFAULT N'ACTIVE',
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT [PK_zones] PRIMARY KEY ([id]),
        CONSTRAINT [AK_zones_id_site_id] UNIQUE ([id], [site_id]),
        CONSTRAINT [FK_zones_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
        CONSTRAINT [FK_zones_sites_site_id_organization_id] FOREIGN KEY ([site_id], [organization_id]) REFERENCES [sites] ([id], [organization_id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [organization_memberships] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [organization_id] char(36) NOT NULL,
        [user_id] char(36) NOT NULL,
        [contractor_id] char(36) NULL,
        [employee_number] nvarchar(60) NULL,
        [status] nvarchar(30) NOT NULL DEFAULT N'ACTIVE',
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT [PK_organization_memberships] PRIMARY KEY ([id]),
        CONSTRAINT [FK_organization_memberships_contractors_contractor_id_organization_id] FOREIGN KEY ([contractor_id], [organization_id]) REFERENCES [contractors] ([id], [organization_id]),
        CONSTRAINT [FK_organization_memberships_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
        CONSTRAINT [FK_organization_memberships_users_user_id] FOREIGN KEY ([user_id]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [email_change_verifications] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [request_id] char(36) NOT NULL,
        [address_role] nvarchar(20) NOT NULL,
        [token_hash] nchar(64) NOT NULL,
        [issued_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [consumed_at] datetime2(3) NULL,
        CONSTRAINT [PK_email_change_verifications] PRIMARY KEY ([id]),
        CONSTRAINT [FK_email_change_verifications_email_change_requests_request_id] FOREIGN KEY ([request_id]) REFERENCES [email_change_requests] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [idempotency_requests] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [actor_user_id] char(36) NOT NULL,
        [operation] nvarchar(80) NOT NULL,
        [request_key] nvarchar(128) NOT NULL,
        [payload_hmac] nchar(64) NOT NULL,
        [hmac_key_id] nvarchar(80) NOT NULL,
        [email_change_request_id] char(36) NULL,
        [state] nvarchar(20) NOT NULL DEFAULT N'PENDING',
        [response_status] int NULL,
        [response_body] nvarchar(max) NULL,
        [expires_at] datetime2(3) NOT NULL,
        CONSTRAINT [PK_idempotency_requests] PRIMARY KEY ([id]),
        CONSTRAINT [FK_idempotency_requests_email_change_requests_email_change_request_id] FOREIGN KEY ([email_change_request_id]) REFERENCES [email_change_requests] ([id]),
        CONSTRAINT [FK_idempotency_requests_users_actor_user_id] FOREIGN KEY ([actor_user_id]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [checklist_templates] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [organization_id] char(36) NOT NULL,
        [permit_type_id] char(36) NOT NULL,
        [name] nvarchar(160) NOT NULL,
        [version] int NOT NULL DEFAULT 1,
        [is_active] bit NOT NULL DEFAULT CAST(1 AS bit),
        [published_at] datetime2(3) NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT [PK_checklist_templates] PRIMARY KEY ([id]),
        CONSTRAINT [AK_checklist_templates_id_permit_type_id] UNIQUE ([id], [permit_type_id]),
        CONSTRAINT [FK_checklist_templates_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
        CONSTRAINT [FK_checklist_templates_permit_types_permit_type_id_organization_id] FOREIGN KEY ([permit_type_id], [organization_id]) REFERENCES [permit_types] ([id], [organization_id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [permit_type_approval_steps] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [permit_type_id] char(36) NOT NULL,
        [step_order] int NOT NULL,
        [name] nvarchar(120) NOT NULL,
        [required_role_id] char(36) NOT NULL,
        [is_active] bit NOT NULL DEFAULT CAST(1 AS bit),
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT [PK_permit_type_approval_steps] PRIMARY KEY ([id]),
        CONSTRAINT [FK_permit_type_approval_steps_permit_types_permit_type_id] FOREIGN KEY ([permit_type_id]) REFERENCES [permit_types] ([id]),
        CONSTRAINT [FK_permit_type_approval_steps_roles_required_role_id] FOREIGN KEY ([required_role_id]) REFERENCES [roles] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [work_areas] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [organization_id] char(36) NOT NULL,
        [site_id] char(36) NOT NULL,
        [zone_id] char(36) NULL,
        [code] nvarchar(30) NOT NULL,
        [name] nvarchar(160) NOT NULL,
        [description] nvarchar(500) NULL,
        [status] nvarchar(30) NOT NULL DEFAULT N'ACTIVE',
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT [PK_work_areas] PRIMARY KEY ([id]),
        CONSTRAINT [AK_work_areas_id_site_id] UNIQUE ([id], [site_id]),
        CONSTRAINT [FK_work_areas_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
        CONSTRAINT [FK_work_areas_sites_site_id_organization_id] FOREIGN KEY ([site_id], [organization_id]) REFERENCES [sites] ([id], [organization_id]),
        CONSTRAINT [FK_work_areas_zones_zone_id_site_id] FOREIGN KEY ([zone_id], [site_id]) REFERENCES [zones] ([id], [site_id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [zone_risk_observations] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [organization_id] char(36) NOT NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [version] int NOT NULL DEFAULT 1,
        [site_id] char(36) NOT NULL,
        [zone_id] char(36) NULL,
        [title] nvarchar(160) NOT NULL,
        [location_reference] nvarchar(300) NULL,
        [likelihood] int NOT NULL,
        [severity] int NOT NULL,
        [controls] nvarchar(max) NULL,
        [status] nvarchar(30) NOT NULL DEFAULT N'OPEN',
        [recorded_by_id] char(36) NOT NULL,
        CONSTRAINT [PK_zone_risk_observations] PRIMARY KEY ([id]),
        CONSTRAINT [FK_zone_risk_observations_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
        CONSTRAINT [FK_zone_risk_observations_sites_site_id_organization_id] FOREIGN KEY ([site_id], [organization_id]) REFERENCES [sites] ([id], [organization_id]),
        CONSTRAINT [FK_zone_risk_observations_users_recorded_by_id] FOREIGN KEY ([recorded_by_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_zone_risk_observations_zones_zone_id_site_id] FOREIGN KEY ([zone_id], [site_id]) REFERENCES [zones] ([id], [site_id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [membership_roles] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [membership_id] char(36) NOT NULL,
        [role_id] char(36) NOT NULL,
        [site_id] char(36) NULL,
        [granted_by_id] char(36) NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT [PK_membership_roles] PRIMARY KEY ([id]),
        CONSTRAINT [FK_membership_roles_organization_memberships_membership_id] FOREIGN KEY ([membership_id]) REFERENCES [organization_memberships] ([id]),
        CONSTRAINT [FK_membership_roles_roles_role_id] FOREIGN KEY ([role_id]) REFERENCES [roles] ([id]),
        CONSTRAINT [FK_membership_roles_sites_site_id] FOREIGN KEY ([site_id]) REFERENCES [sites] ([id]),
        CONSTRAINT [FK_membership_roles_users_granted_by_id] FOREIGN KEY ([granted_by_id]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [email_change_deliveries] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [verification_id] char(36) NOT NULL,
        [recipient_email] nvarchar(254) NOT NULL,
        [encrypted_payload] varbinary(max) NOT NULL,
        [encryption_key_id] nvarchar(200) NOT NULL,
        [status] nvarchar(20) NOT NULL DEFAULT N'PENDING',
        [attempt_count] int NOT NULL DEFAULT 0,
        [next_attempt_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [lease_until] datetime2(3) NULL,
        [provider_message_id] nvarchar(200) NULL,
        [last_error_code] nvarchar(80) NULL,
        [sent_at] datetime2(3) NULL,
        CONSTRAINT [PK_email_change_deliveries] PRIMARY KEY ([id]),
        CONSTRAINT [FK_email_change_deliveries_email_change_verifications_verification_id] FOREIGN KEY ([verification_id]) REFERENCES [email_change_verifications] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [checklist_template_items] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [template_id] char(36) NOT NULL,
        [sort_order] int NOT NULL,
        [code] nvarchar(40) NOT NULL,
        [prompt] nvarchar(300) NOT NULL,
        [guidance] nvarchar(1000) NULL,
        [response_type] nvarchar(30) NOT NULL,
        [is_required] bit NOT NULL DEFAULT CAST(1 AS bit),
        [allow_not_applicable] bit NOT NULL DEFAULT CAST(0 AS bit),
        [requires_evidence] bit NOT NULL DEFAULT CAST(0 AS bit),
        [numeric_min] decimal(12,3) NULL,
        [numeric_max] decimal(12,3) NULL,
        [unit] nvarchar(20) NULL,
        CONSTRAINT [PK_checklist_template_items] PRIMARY KEY ([id]),
        CONSTRAINT [FK_checklist_template_items_checklist_templates_template_id] FOREIGN KEY ([template_id]) REFERENCES [checklist_templates] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [permits] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [organization_id] char(36) NOT NULL,
        [permit_number] nvarchar(30) NOT NULL,
        [site_id] char(36) NOT NULL,
        [work_area_id] char(36) NOT NULL,
        [permit_type_id] char(36) NOT NULL,
        [checklist_template_id] char(36) NULL,
        [title] nvarchar(160) NOT NULL,
        [description] nvarchar(max) NOT NULL,
        [requested_by_id] char(36) NOT NULL,
        [contractor_id] char(36) NULL,
        [supervisor_id] char(36) NULL,
        [planned_worker_count] int NOT NULL,
        [planned_start_at] datetime2(3) NOT NULL,
        [planned_end_at] datetime2(3) NOT NULL,
        [actual_start_at] datetime2(3) NULL,
        [actual_end_at] datetime2(3) NULL,
        [status] nvarchar(30) NOT NULL DEFAULT N'DRAFT',
        [priority] nvarchar(30) NOT NULL DEFAULT N'NORMAL',
        [is_emergency] bit NOT NULL DEFAULT CAST(0 AS bit),
        [required_ppe] nvarchar(max) NOT NULL,
        [tools_and_equipment] nvarchar(max) NULL,
        [work_conditions] nvarchar(max) NULL,
        [isolation_requirements] nvarchar(max) NULL,
        [emergency_instructions] nvarchar(max) NULL,
        [review_cycle] int NOT NULL DEFAULT 0,
        [revision_number] int NOT NULL DEFAULT 0,
        [version] int NOT NULL DEFAULT 1,
        [submitted_at] datetime2(3) NULL,
        [approved_at] datetime2(3) NULL,
        [issued_at] datetime2(3) NULL,
        [issued_by_id] char(36) NULL,
        [closed_at] datetime2(3) NULL,
        [closed_by_id] char(36) NULL,
        [closure_notes] nvarchar(max) NULL,
        [cancellation_reason] nvarchar(max) NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [timezone] nvarchar(64) NULL,
        [requires_isolation] bit NULL,
        [requires_gas_test] bit NULL,
        [requires_competency_check] bit NULL,
        CONSTRAINT [PK_permits] PRIMARY KEY ([id]),
        CONSTRAINT [AK_permits_id_organization_id] UNIQUE ([id], [organization_id]),
        CONSTRAINT [AK_permits_id_site_id_organization_id] UNIQUE ([id], [site_id], [organization_id]),
        CONSTRAINT [FK_permits_checklist_templates_checklist_template_id_permit_type_id] FOREIGN KEY ([checklist_template_id], [permit_type_id]) REFERENCES [checklist_templates] ([id], [permit_type_id]),
        CONSTRAINT [FK_permits_contractors_contractor_id_organization_id] FOREIGN KEY ([contractor_id], [organization_id]) REFERENCES [contractors] ([id], [organization_id]),
        CONSTRAINT [FK_permits_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
        CONSTRAINT [FK_permits_permit_types_permit_type_id_organization_id] FOREIGN KEY ([permit_type_id], [organization_id]) REFERENCES [permit_types] ([id], [organization_id]),
        CONSTRAINT [FK_permits_sites_site_id_organization_id] FOREIGN KEY ([site_id], [organization_id]) REFERENCES [sites] ([id], [organization_id]),
        CONSTRAINT [FK_permits_users_closed_by_id] FOREIGN KEY ([closed_by_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_permits_users_issued_by_id] FOREIGN KEY ([issued_by_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_permits_users_requested_by_id] FOREIGN KEY ([requested_by_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_permits_users_supervisor_id] FOREIGN KEY ([supervisor_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_permits_work_areas_work_area_id_site_id] FOREIGN KEY ([work_area_id], [site_id]) REFERENCES [work_areas] ([id], [site_id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [incidents] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [organization_id] char(36) NOT NULL,
        [site_id] char(36) NOT NULL,
        [work_area_id] char(36) NULL,
        [permit_id] char(36) NULL,
        [incident_type] nvarchar(30) NOT NULL,
        [title] nvarchar(160) NOT NULL,
        [description] nvarchar(max) NOT NULL,
        [location_detail] nvarchar(300) NULL,
        [occurred_at] datetime2(3) NOT NULL,
        [reported_by_id] char(36) NOT NULL,
        [severity] nvarchar(30) NOT NULL,
        [immediate_action] nvarchar(max) NULL,
        [investigation_status] nvarchar(30) NOT NULL DEFAULT N'NOT_STARTED',
        [investigation_lead_id] char(36) NULL,
        [root_cause] nvarchar(max) NULL,
        [closed_at] datetime2(3) NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [closed_by_id] char(36) NULL,
        [closure_evidence] nvarchar(max) NULL,
        CONSTRAINT [PK_incidents] PRIMARY KEY ([id]),
        CONSTRAINT [AK_incidents_id_organization_id] UNIQUE ([id], [organization_id]),
        CONSTRAINT [FK_incidents_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
        CONSTRAINT [FK_incidents_permits_permit_id_site_id_organization_id] FOREIGN KEY ([permit_id], [site_id], [organization_id]) REFERENCES [permits] ([id], [site_id], [organization_id]),
        CONSTRAINT [FK_incidents_sites_site_id_organization_id] FOREIGN KEY ([site_id], [organization_id]) REFERENCES [sites] ([id], [organization_id]),
        CONSTRAINT [FK_incidents_users_closed_by_id] FOREIGN KEY ([closed_by_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_incidents_users_investigation_lead_id] FOREIGN KEY ([investigation_lead_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_incidents_users_reported_by_id] FOREIGN KEY ([reported_by_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_incidents_work_areas_work_area_id_site_id] FOREIGN KEY ([work_area_id], [site_id]) REFERENCES [work_areas] ([id], [site_id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [inspections] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [organization_id] char(36) NOT NULL,
        [site_id] char(36) NOT NULL,
        [work_area_id] char(36) NULL,
        [permit_id] char(36) NULL,
        [inspection_type] nvarchar(30) NOT NULL,
        [inspector_id] char(36) NOT NULL,
        [scheduled_for] datetime2(3) NULL,
        [inspected_at] datetime2(3) NULL,
        [summary] nvarchar(max) NULL,
        [status] nvarchar(30) NOT NULL DEFAULT N'SCHEDULED',
        [completed_at] datetime2(3) NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT [PK_inspections] PRIMARY KEY ([id]),
        CONSTRAINT [AK_inspections_id_organization_id] UNIQUE ([id], [organization_id]),
        CONSTRAINT [FK_inspections_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
        CONSTRAINT [FK_inspections_permits_permit_id_site_id_organization_id] FOREIGN KEY ([permit_id], [site_id], [organization_id]) REFERENCES [permits] ([id], [site_id], [organization_id]),
        CONSTRAINT [FK_inspections_sites_site_id_organization_id] FOREIGN KEY ([site_id], [organization_id]) REFERENCES [sites] ([id], [organization_id]),
        CONSTRAINT [FK_inspections_users_inspector_id] FOREIGN KEY ([inspector_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_inspections_work_areas_work_area_id_site_id] FOREIGN KEY ([work_area_id], [site_id]) REFERENCES [work_areas] ([id], [site_id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [permit_checklist_responses] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [permit_id] char(36) NOT NULL,
        [template_item_id] char(36) NOT NULL,
        [yes_no_na] nvarchar(30) NULL,
        [text_value] nvarchar(2000) NULL,
        [numeric_value] decimal(12,3) NULL,
        [notes] nvarchar(2000) NULL,
        [completed_by_id] char(36) NULL,
        [completed_at] datetime2(3) NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT [PK_permit_checklist_responses] PRIMARY KEY ([id]),
        CONSTRAINT [FK_permit_checklist_responses_checklist_template_items_template_item_id] FOREIGN KEY ([template_item_id]) REFERENCES [checklist_template_items] ([id]),
        CONSTRAINT [FK_permit_checklist_responses_permits_permit_id] FOREIGN KEY ([permit_id]) REFERENCES [permits] ([id]),
        CONSTRAINT [FK_permit_checklist_responses_users_completed_by_id] FOREIGN KEY ([completed_by_id]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [permit_extensions] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [permit_id] char(36) NOT NULL,
        [previous_end_at] datetime2(3) NOT NULL,
        [requested_end_at] datetime2(3) NOT NULL,
        [reason] nvarchar(1000) NOT NULL,
        [status] nvarchar(30) NOT NULL DEFAULT N'PENDING',
        [requested_by_id] char(36) NOT NULL,
        [decided_by_id] char(36) NULL,
        [decided_at] datetime2(3) NULL,
        [decision_comment] nvarchar(1000) NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT [PK_permit_extensions] PRIMARY KEY ([id]),
        CONSTRAINT [FK_permit_extensions_permits_permit_id] FOREIGN KEY ([permit_id]) REFERENCES [permits] ([id]),
        CONSTRAINT [FK_permit_extensions_users_decided_by_id] FOREIGN KEY ([decided_by_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_permit_extensions_users_requested_by_id] FOREIGN KEY ([requested_by_id]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [permit_isolations] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [organization_id] char(36) NOT NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [version] int NOT NULL DEFAULT 1,
        [permit_id] char(36) NOT NULL,
        [title] nvarchar(160) NOT NULL,
        [location_reference] nvarchar(300) NULL,
        [verifier_id] char(36) NULL,
        [energy_and_control_details] nvarchar(max) NOT NULL,
        [status] nvarchar(30) NOT NULL DEFAULT N'PENDING',
        [verification_evidence] nvarchar(max) NULL,
        [verified_by_id] char(36) NULL,
        [verified_at] datetime2(3) NULL,
        CONSTRAINT [PK_permit_isolations] PRIMARY KEY ([id]),
        CONSTRAINT [AK_permit_isolations_id_organization_id] UNIQUE ([id], [organization_id]),
        CONSTRAINT [FK_permit_isolations_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
        CONSTRAINT [FK_permit_isolations_permits_permit_id_organization_id] FOREIGN KEY ([permit_id], [organization_id]) REFERENCES [permits] ([id], [organization_id]),
        CONSTRAINT [FK_permit_isolations_users_verified_by_id] FOREIGN KEY ([verified_by_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_permit_isolations_users_verifier_id] FOREIGN KEY ([verifier_id]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [permit_passports] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [organization_id] char(36) NOT NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [permit_id] char(36) NOT NULL,
        [passport_id] char(36) NOT NULL,
        [site_id] char(36) NOT NULL,
        [linked_by_id] char(36) NOT NULL,
        CONSTRAINT [PK_permit_passports] PRIMARY KEY ([id]),
        CONSTRAINT [FK_permit_passports_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
        CONSTRAINT [FK_permit_passports_permits_permit_id_site_id_organization_id] FOREIGN KEY ([permit_id], [site_id], [organization_id]) REFERENCES [permits] ([id], [site_id], [organization_id]),
        CONSTRAINT [FK_permit_passports_safety_passports_passport_id_site_id_organization_id] FOREIGN KEY ([passport_id], [site_id], [organization_id]) REFERENCES [safety_passports] ([id], [site_id], [organization_id]),
        CONSTRAINT [FK_permit_passports_sites_site_id_organization_id] FOREIGN KEY ([site_id], [organization_id]) REFERENCES [sites] ([id], [organization_id]),
        CONSTRAINT [FK_permit_passports_users_linked_by_id] FOREIGN KEY ([linked_by_id]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [permit_review_cycles] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [organization_id] char(36) NOT NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [permit_id] char(36) NOT NULL,
        [cycle_number] int NOT NULL,
        [reason] nvarchar(30) NOT NULL,
        [started_by_id] char(36) NOT NULL,
        [started_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [closed_at] datetime2(3) NULL,
        [permit_version] int NOT NULL,
        [configuration_snapshot] nvarchar(max) NOT NULL,
        [submission_snapshot] nvarchar(max) NOT NULL,
        CONSTRAINT [PK_permit_review_cycles] PRIMARY KEY ([id]),
        CONSTRAINT [AK_permit_review_cycles_id_permit_id_cycle_number] UNIQUE ([id], [permit_id], [cycle_number]),
        CONSTRAINT [AK_permit_review_cycles_permit_id_cycle_number] UNIQUE ([permit_id], [cycle_number]),
        CONSTRAINT [FK_permit_review_cycles_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
        CONSTRAINT [FK_permit_review_cycles_permits_permit_id_organization_id] FOREIGN KEY ([permit_id], [organization_id]) REFERENCES [permits] ([id], [organization_id]),
        CONSTRAINT [FK_permit_review_cycles_users_started_by_id] FOREIGN KEY ([started_by_id]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [permit_revisions] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [permit_id] char(36) NOT NULL,
        [revision_number] int NOT NULL,
        [reason] nvarchar(1000) NOT NULL,
        [changes] nvarchar(max) NOT NULL,
        [changed_by_id] char(36) NOT NULL,
        [approved_by_id] char(36) NULL,
        [approved_at] datetime2(3) NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT [PK_permit_revisions] PRIMARY KEY ([id]),
        CONSTRAINT [FK_permit_revisions_permits_permit_id] FOREIGN KEY ([permit_id]) REFERENCES [permits] ([id]),
        CONSTRAINT [FK_permit_revisions_users_approved_by_id] FOREIGN KEY ([approved_by_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_permit_revisions_users_changed_by_id] FOREIGN KEY ([changed_by_id]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [permit_safety_gates] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [organization_id] char(36) NOT NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [version] int NOT NULL DEFAULT 1,
        [permit_id] char(36) NOT NULL,
        [title] nvarchar(160) NOT NULL,
        [reviewer_id] char(36) NULL,
        [required_evidence] nvarchar(max) NOT NULL,
        [status] nvarchar(30) NOT NULL DEFAULT N'PENDING',
        [verification_evidence] nvarchar(max) NULL,
        [verified_by_id] char(36) NULL,
        [verified_at] datetime2(3) NULL,
        CONSTRAINT [PK_permit_safety_gates] PRIMARY KEY ([id]),
        CONSTRAINT [AK_permit_safety_gates_id_organization_id] UNIQUE ([id], [organization_id]),
        CONSTRAINT [FK_permit_safety_gates_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
        CONSTRAINT [FK_permit_safety_gates_permits_permit_id_organization_id] FOREIGN KEY ([permit_id], [organization_id]) REFERENCES [permits] ([id], [organization_id]),
        CONSTRAINT [FK_permit_safety_gates_users_reviewer_id] FOREIGN KEY ([reviewer_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_permit_safety_gates_users_verified_by_id] FOREIGN KEY ([verified_by_id]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [permit_suspensions] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [permit_id] char(36) NOT NULL,
        [previous_status] nvarchar(30) NOT NULL,
        [reason] nvarchar(1000) NOT NULL,
        [suspended_by_id] char(36) NOT NULL,
        [suspended_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [resume_reason] nvarchar(1000) NULL,
        [resume_requested_by_id] char(36) NULL,
        [resumed_by_id] char(36) NULL,
        [resumed_at] datetime2(3) NULL,
        CONSTRAINT [PK_permit_suspensions] PRIMARY KEY ([id]),
        CONSTRAINT [AK_permit_suspensions_id_permit_id] UNIQUE ([id], [permit_id]),
        CONSTRAINT [FK_permit_suspensions_permits_permit_id] FOREIGN KEY ([permit_id]) REFERENCES [permits] ([id]),
        CONSTRAINT [FK_permit_suspensions_users_resume_requested_by_id] FOREIGN KEY ([resume_requested_by_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_permit_suspensions_users_resumed_by_id] FOREIGN KEY ([resumed_by_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_permit_suspensions_users_suspended_by_id] FOREIGN KEY ([suspended_by_id]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [risk_assessments] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [permit_id] char(36) NOT NULL,
        [organization_id] char(36) NOT NULL,
        [hazard_id] char(36) NULL,
        [risk_matrix_id] char(36) NOT NULL,
        [hazard_description] nvarchar(500) NOT NULL,
        [cause] nvarchar(1000) NULL,
        [consequence] nvarchar(1000) NULL,
        [likelihood] int NOT NULL,
        [severity] int NOT NULL,
        [risk_score] int NOT NULL,
        [risk_level] nvarchar(30) NOT NULL,
        [control_measures] nvarchar(max) NOT NULL,
        [residual_likelihood] int NOT NULL,
        [residual_severity] int NOT NULL,
        [residual_risk_score] int NOT NULL,
        [residual_risk_level] nvarchar(30) NOT NULL,
        [responsible_person_id] char(36) NULL,
        [review_status] nvarchar(30) NOT NULL DEFAULT N'PENDING',
        [reviewed_by_id] char(36) NULL,
        [reviewed_at] datetime2(3) NULL,
        [created_by_id] char(36) NOT NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT [PK_risk_assessments] PRIMARY KEY ([id]),
        CONSTRAINT [AK_risk_assessments_id_organization_id] UNIQUE ([id], [organization_id]),
        CONSTRAINT [FK_risk_assessments_hazards_hazard_id_organization_id] FOREIGN KEY ([hazard_id], [organization_id]) REFERENCES [hazards] ([id], [organization_id]),
        CONSTRAINT [FK_risk_assessments_permits_permit_id_organization_id] FOREIGN KEY ([permit_id], [organization_id]) REFERENCES [permits] ([id], [organization_id]),
        CONSTRAINT [FK_risk_assessments_risk_matrices_risk_matrix_id_organization_id] FOREIGN KEY ([risk_matrix_id], [organization_id]) REFERENCES [risk_matrices] ([id], [organization_id]),
        CONSTRAINT [FK_risk_assessments_users_created_by_id] FOREIGN KEY ([created_by_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_risk_assessments_users_responsible_person_id] FOREIGN KEY ([responsible_person_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_risk_assessments_users_reviewed_by_id] FOREIGN KEY ([reviewed_by_id]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [risk_register_entries] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [organization_id] char(36) NOT NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [version] int NOT NULL DEFAULT 1,
        [site_id] char(36) NOT NULL,
        [work_area_id] char(36) NULL,
        [permit_id] char(36) NULL,
        [title] nvarchar(160) NOT NULL,
        [owner_user_id] char(36) NOT NULL,
        [risk_matrix_id] char(36) NOT NULL,
        [likelihood] int NOT NULL,
        [severity] int NOT NULL,
        [residual_likelihood] int NOT NULL,
        [controls] nvarchar(max) NOT NULL,
        [status] nvarchar(30) NOT NULL DEFAULT N'OPEN',
        CONSTRAINT [PK_risk_register_entries] PRIMARY KEY ([id]),
        CONSTRAINT [FK_risk_register_entries_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
        CONSTRAINT [FK_risk_register_entries_permits_permit_id_site_id_organization_id] FOREIGN KEY ([permit_id], [site_id], [organization_id]) REFERENCES [permits] ([id], [site_id], [organization_id]),
        CONSTRAINT [FK_risk_register_entries_risk_matrices_risk_matrix_id_organization_id] FOREIGN KEY ([risk_matrix_id], [organization_id]) REFERENCES [risk_matrices] ([id], [organization_id]),
        CONSTRAINT [FK_risk_register_entries_sites_site_id_organization_id] FOREIGN KEY ([site_id], [organization_id]) REFERENCES [sites] ([id], [organization_id]),
        CONSTRAINT [FK_risk_register_entries_users_owner_user_id] FOREIGN KEY ([owner_user_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_risk_register_entries_work_areas_work_area_id_site_id] FOREIGN KEY ([work_area_id], [site_id]) REFERENCES [work_areas] ([id], [site_id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [simops_conflicts] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [organization_id] char(36) NOT NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [version] int NOT NULL DEFAULT 1,
        [permit_a_id] char(36) NOT NULL,
        [permit_b_id] char(36) NOT NULL,
        [site_id] char(36) NOT NULL,
        [work_area_id] char(36) NULL,
        [title] nvarchar(160) NOT NULL,
        [location_reference] nvarchar(300) NULL,
        [detection_basis] nvarchar(40) NOT NULL,
        [status] nvarchar(30) NOT NULL DEFAULT N'OPEN',
        [resolution_evidence] nvarchar(max) NULL,
        [reviewed_by_id] char(36) NULL,
        [reviewed_at] datetime2(3) NULL,
        [reported_by_id] char(36) NULL,
        CONSTRAINT [PK_simops_conflicts] PRIMARY KEY ([id]),
        CONSTRAINT [FK_simops_conflicts_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
        CONSTRAINT [FK_simops_conflicts_permits_permit_a_id_site_id_organization_id] FOREIGN KEY ([permit_a_id], [site_id], [organization_id]) REFERENCES [permits] ([id], [site_id], [organization_id]),
        CONSTRAINT [FK_simops_conflicts_permits_permit_b_id_site_id_organization_id] FOREIGN KEY ([permit_b_id], [site_id], [organization_id]) REFERENCES [permits] ([id], [site_id], [organization_id]),
        CONSTRAINT [FK_simops_conflicts_sites_site_id_organization_id] FOREIGN KEY ([site_id], [organization_id]) REFERENCES [sites] ([id], [organization_id]),
        CONSTRAINT [FK_simops_conflicts_users_reported_by_id] FOREIGN KEY ([reported_by_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_simops_conflicts_users_reviewed_by_id] FOREIGN KEY ([reviewed_by_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_simops_conflicts_work_areas_work_area_id_site_id] FOREIGN KEY ([work_area_id], [site_id]) REFERENCES [work_areas] ([id], [site_id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [inspection_findings] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [inspection_id] char(36) NOT NULL,
        [description] nvarchar(max) NOT NULL,
        [severity] nvarchar(30) NOT NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT [PK_inspection_findings] PRIMARY KEY ([id]),
        CONSTRAINT [FK_inspection_findings_inspections_inspection_id] FOREIGN KEY ([inspection_id]) REFERENCES [inspections] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [permit_approvals] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [permit_id] char(36) NOT NULL,
        [review_cycle] int NOT NULL,
        [step_order] int NOT NULL,
        [step_name] nvarchar(120) NOT NULL,
        [required_role_id] char(36) NOT NULL,
        [assigned_reviewer_id] char(36) NULL,
        [decision] nvarchar(30) NOT NULL DEFAULT N'PENDING',
        [comments] nvarchar(max) NULL,
        [rejection_reason] nvarchar(max) NULL,
        [decided_by_id] char(36) NULL,
        [decided_at] datetime2(3) NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [review_cycle_record_id] char(36) NULL,
        [reviewed_permit_version] int NULL,
        CONSTRAINT [PK_permit_approvals] PRIMARY KEY ([id]),
        CONSTRAINT [FK_permit_approvals_permit_review_cycles_review_cycle_record_id_permit_id_review_cycle] FOREIGN KEY ([review_cycle_record_id], [permit_id], [review_cycle]) REFERENCES [permit_review_cycles] ([id], [permit_id], [cycle_number]),
        CONSTRAINT [FK_permit_approvals_permits_permit_id] FOREIGN KEY ([permit_id]) REFERENCES [permits] ([id]),
        CONSTRAINT [FK_permit_approvals_roles_required_role_id] FOREIGN KEY ([required_role_id]) REFERENCES [roles] ([id]),
        CONSTRAINT [FK_permit_approvals_users_assigned_reviewer_id] FOREIGN KEY ([assigned_reviewer_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_permit_approvals_users_decided_by_id] FOREIGN KEY ([decided_by_id]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [permit_workers] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [permit_id] char(36) NOT NULL,
        [worker_id] char(36) NOT NULL,
        [assigned_role] nvarchar(30) NOT NULL DEFAULT N'WORKER',
        [briefing_acknowledged] bit NOT NULL DEFAULT CAST(0 AS bit),
        [briefing_acknowledged_at] datetime2(3) NULL,
        [attendance_status] nvarchar(30) NOT NULL DEFAULT N'EXPECTED',
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [briefing_review_cycle] int NULL,
        CONSTRAINT [PK_permit_workers] PRIMARY KEY ([id]),
        CONSTRAINT [FK_permit_workers_permit_review_cycles_permit_id_briefing_review_cycle] FOREIGN KEY ([permit_id], [briefing_review_cycle]) REFERENCES [permit_review_cycles] ([permit_id], [cycle_number]),
        CONSTRAINT [FK_permit_workers_permits_permit_id] FOREIGN KEY ([permit_id]) REFERENCES [permits] ([id]),
        CONSTRAINT [FK_permit_workers_users_worker_id] FOREIGN KEY ([worker_id]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [permit_resume_requests] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [organization_id] char(36) NOT NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [version] int NOT NULL DEFAULT 1,
        [permit_id] char(36) NOT NULL,
        [suspension_id] char(36) NOT NULL,
        [reason] nvarchar(1000) NOT NULL,
        [requested_by_id] char(36) NOT NULL,
        [requested_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [status] nvarchar(30) NOT NULL DEFAULT N'PENDING',
        [decided_by_id] char(36) NULL,
        [decided_at] datetime2(3) NULL,
        [decision_evidence] nvarchar(max) NULL,
        [reviewed_permit_version] int NULL,
        CONSTRAINT [PK_permit_resume_requests] PRIMARY KEY ([id]),
        CONSTRAINT [AK_permit_resume_requests_id_organization_id] UNIQUE ([id], [organization_id]),
        CONSTRAINT [FK_permit_resume_requests_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
        CONSTRAINT [FK_permit_resume_requests_permit_suspensions_suspension_id_permit_id] FOREIGN KEY ([suspension_id], [permit_id]) REFERENCES [permit_suspensions] ([id], [permit_id]),
        CONSTRAINT [FK_permit_resume_requests_permits_permit_id_organization_id] FOREIGN KEY ([permit_id], [organization_id]) REFERENCES [permits] ([id], [organization_id]),
        CONSTRAINT [FK_permit_resume_requests_users_decided_by_id] FOREIGN KEY ([decided_by_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_permit_resume_requests_users_requested_by_id] FOREIGN KEY ([requested_by_id]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [stop_work_cases] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [organization_id] char(36) NOT NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [version] int NOT NULL DEFAULT 1,
        [permit_id] char(36) NOT NULL,
        [suspension_id] char(36) NULL,
        [title] nvarchar(160) NOT NULL,
        [location_reference] nvarchar(300) NULL,
        [reported_by_id] char(36) NOT NULL,
        [reviewer_id] char(36) NULL,
        [unsafe_condition] nvarchar(max) NOT NULL,
        [resumption_conditions] nvarchar(max) NULL,
        [status] nvarchar(30) NOT NULL DEFAULT N'OPEN',
        [closure_evidence] nvarchar(max) NULL,
        [closed_by_id] char(36) NULL,
        [closed_at] datetime2(3) NULL,
        CONSTRAINT [PK_stop_work_cases] PRIMARY KEY ([id]),
        CONSTRAINT [AK_stop_work_cases_id_organization_id] UNIQUE ([id], [organization_id]),
        CONSTRAINT [FK_stop_work_cases_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
        CONSTRAINT [FK_stop_work_cases_permit_suspensions_suspension_id_permit_id] FOREIGN KEY ([suspension_id], [permit_id]) REFERENCES [permit_suspensions] ([id], [permit_id]),
        CONSTRAINT [FK_stop_work_cases_permits_permit_id_organization_id] FOREIGN KEY ([permit_id], [organization_id]) REFERENCES [permits] ([id], [organization_id]),
        CONSTRAINT [FK_stop_work_cases_users_closed_by_id] FOREIGN KEY ([closed_by_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_stop_work_cases_users_reported_by_id] FOREIGN KEY ([reported_by_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_stop_work_cases_users_reviewer_id] FOREIGN KEY ([reviewer_id]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [corrective_actions] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [organization_id] char(36) NOT NULL,
        [inspection_finding_id] char(36) NULL,
        [incident_id] char(36) NULL,
        [description] nvarchar(max) NOT NULL,
        [severity] nvarchar(30) NOT NULL,
        [responsible_person_id] char(36) NOT NULL,
        [due_date] date NOT NULL,
        [status] nvarchar(30) NOT NULL DEFAULT N'OPEN',
        [completed_at] datetime2(3) NULL,
        [completed_by_id] char(36) NULL,
        [completion_notes] nvarchar(max) NULL,
        [due_reminder_sent_at] datetime2(3) NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [source_type] nvarchar(30) NULL,
        [title] nvarchar(160) NULL,
        [site_id] char(36) NULL,
        [standard_reference] nvarchar(300) NULL,
        [mandatory] bit NOT NULL DEFAULT CAST(1 AS bit),
        [verification_cycle] int NOT NULL DEFAULT 1,
        [version] int NOT NULL DEFAULT 1,
        CONSTRAINT [PK_corrective_actions] PRIMARY KEY ([id]),
        CONSTRAINT [AK_corrective_actions_id_organization_id] UNIQUE ([id], [organization_id]),
        CONSTRAINT [FK_corrective_actions_incidents_incident_id_organization_id] FOREIGN KEY ([incident_id], [organization_id]) REFERENCES [incidents] ([id], [organization_id]),
        CONSTRAINT [FK_corrective_actions_inspection_findings_inspection_finding_id] FOREIGN KEY ([inspection_finding_id]) REFERENCES [inspection_findings] ([id]),
        CONSTRAINT [FK_corrective_actions_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
        CONSTRAINT [FK_corrective_actions_sites_site_id_organization_id] FOREIGN KEY ([site_id], [organization_id]) REFERENCES [sites] ([id], [organization_id]),
        CONSTRAINT [FK_corrective_actions_users_completed_by_id] FOREIGN KEY ([completed_by_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_corrective_actions_users_responsible_person_id] FOREIGN KEY ([responsible_person_id]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [corrective_action_verifications] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [organization_id] char(36) NOT NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [corrective_action_id] char(36) NOT NULL,
        [verification_cycle] int NOT NULL,
        [reviewed_action_version] int NOT NULL,
        [decision] nvarchar(30) NOT NULL,
        [reviewer_id] char(36) NOT NULL,
        [evidence] nvarchar(max) NOT NULL,
        [decided_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT [PK_corrective_action_verifications] PRIMARY KEY ([id]),
        CONSTRAINT [AK_corrective_action_verifications_id_organization_id] UNIQUE ([id], [organization_id]),
        CONSTRAINT [FK_corrective_action_verifications_corrective_actions_corrective_action_id_organization_id] FOREIGN KEY ([corrective_action_id], [organization_id]) REFERENCES [corrective_actions] ([id], [organization_id]),
        CONSTRAINT [FK_corrective_action_verifications_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
        CONSTRAINT [FK_corrective_action_verifications_users_reviewer_id] FOREIGN KEY ([reviewer_id]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [notifications] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [organization_id] char(36) NOT NULL,
        [recipient_id] char(36) NOT NULL,
        [type] nvarchar(30) NOT NULL,
        [title] nvarchar(160) NOT NULL,
        [message] nvarchar(1000) NOT NULL,
        [permit_id] char(36) NULL,
        [incident_id] char(36) NULL,
        [corrective_action_id] char(36) NULL,
        [read_at] datetime2(3) NULL,
        [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        CONSTRAINT [PK_notifications] PRIMARY KEY ([id]),
        CONSTRAINT [FK_notifications_corrective_actions_corrective_action_id_organization_id] FOREIGN KEY ([corrective_action_id], [organization_id]) REFERENCES [corrective_actions] ([id], [organization_id]),
        CONSTRAINT [FK_notifications_incidents_incident_id_organization_id] FOREIGN KEY ([incident_id], [organization_id]) REFERENCES [incidents] ([id], [organization_id]),
        CONSTRAINT [FK_notifications_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
        CONSTRAINT [FK_notifications_permits_permit_id_organization_id] FOREIGN KEY ([permit_id], [organization_id]) REFERENCES [permits] ([id], [organization_id]),
        CONSTRAINT [FK_notifications_users_recipient_id] FOREIGN KEY ([recipient_id]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE TABLE [attachments] (
        [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
        [organization_id] char(36) NOT NULL,
        [user_id] char(36) NULL,
        [permit_id] char(36) NULL,
        [risk_assessment_id] char(36) NULL,
        [checklist_response_id] char(36) NULL,
        [inspection_id] char(36) NULL,
        [incident_id] char(36) NULL,
        [corrective_action_id] char(36) NULL,
        [contractor_id] char(36) NULL,
        [document_type] nvarchar(30) NOT NULL,
        [original_filename] nvarchar(255) NOT NULL,
        [storage_key] nvarchar(500) NOT NULL,
        [mime_type] nvarchar(100) NOT NULL,
        [file_size_bytes] bigint NOT NULL,
        [sha256] nchar(64) NOT NULL,
        [uploaded_by_id] char(36) NOT NULL,
        [uploaded_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
        [deleted_at] datetime2(3) NULL,
        [upload_state] nvarchar(30) NOT NULL DEFAULT N'AVAILABLE',
        [safety_passport_id] char(36) NULL,
        [safety_gate_id] char(36) NULL,
        [isolation_id] char(36) NULL,
        [stop_work_case_id] char(36) NULL,
        [resume_request_id] char(36) NULL,
        [action_verification_id] char(36) NULL,
        CONSTRAINT [PK_attachments] PRIMARY KEY ([id]),
        CONSTRAINT [FK_attachments_contractors_contractor_id_organization_id] FOREIGN KEY ([contractor_id], [organization_id]) REFERENCES [contractors] ([id], [organization_id]),
        CONSTRAINT [FK_attachments_corrective_action_verifications_action_verification_id_organization_id] FOREIGN KEY ([action_verification_id], [organization_id]) REFERENCES [corrective_action_verifications] ([id], [organization_id]),
        CONSTRAINT [FK_attachments_corrective_actions_corrective_action_id_organization_id] FOREIGN KEY ([corrective_action_id], [organization_id]) REFERENCES [corrective_actions] ([id], [organization_id]),
        CONSTRAINT [FK_attachments_incidents_incident_id_organization_id] FOREIGN KEY ([incident_id], [organization_id]) REFERENCES [incidents] ([id], [organization_id]),
        CONSTRAINT [FK_attachments_inspections_inspection_id_organization_id] FOREIGN KEY ([inspection_id], [organization_id]) REFERENCES [inspections] ([id], [organization_id]),
        CONSTRAINT [FK_attachments_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
        CONSTRAINT [FK_attachments_permit_checklist_responses_checklist_response_id] FOREIGN KEY ([checklist_response_id]) REFERENCES [permit_checklist_responses] ([id]),
        CONSTRAINT [FK_attachments_permit_isolations_isolation_id_organization_id] FOREIGN KEY ([isolation_id], [organization_id]) REFERENCES [permit_isolations] ([id], [organization_id]),
        CONSTRAINT [FK_attachments_permit_resume_requests_resume_request_id_organization_id] FOREIGN KEY ([resume_request_id], [organization_id]) REFERENCES [permit_resume_requests] ([id], [organization_id]),
        CONSTRAINT [FK_attachments_permit_safety_gates_safety_gate_id_organization_id] FOREIGN KEY ([safety_gate_id], [organization_id]) REFERENCES [permit_safety_gates] ([id], [organization_id]),
        CONSTRAINT [FK_attachments_permits_permit_id_organization_id] FOREIGN KEY ([permit_id], [organization_id]) REFERENCES [permits] ([id], [organization_id]),
        CONSTRAINT [FK_attachments_risk_assessments_risk_assessment_id_organization_id] FOREIGN KEY ([risk_assessment_id], [organization_id]) REFERENCES [risk_assessments] ([id], [organization_id]),
        CONSTRAINT [FK_attachments_safety_passports_safety_passport_id_organization_id] FOREIGN KEY ([safety_passport_id], [organization_id]) REFERENCES [safety_passports] ([id], [organization_id]),
        CONSTRAINT [FK_attachments_stop_work_cases_stop_work_case_id_organization_id] FOREIGN KEY ([stop_work_case_id], [organization_id]) REFERENCES [stop_work_cases] ([id], [organization_id]),
        CONSTRAINT [FK_attachments_users_uploaded_by_id] FOREIGN KEY ([uploaded_by_id]) REFERENCES [users] ([id]),
        CONSTRAINT [FK_attachments_users_user_id] FOREIGN KEY ([user_id]) REFERENCES [users] ([id])
    );
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_AspNetUserClaims_UserId] ON [AspNetUserClaims] ([UserId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_AspNetUserLogins_UserId] ON [AspNetUserLogins] ([UserId]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_attachments_action_verification_id_organization_id] ON [attachments] ([action_verification_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_attachments_checklist_response_id] ON [attachments] ([checklist_response_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_attachments_contractor_id] ON [attachments] ([contractor_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_attachments_contractor_id_organization_id] ON [attachments] ([contractor_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_attachments_corrective_action_id] ON [attachments] ([corrective_action_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_attachments_corrective_action_id_organization_id] ON [attachments] ([corrective_action_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_attachments_incident_id] ON [attachments] ([incident_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_attachments_incident_id_organization_id] ON [attachments] ([incident_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_attachments_inspection_id] ON [attachments] ([inspection_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_attachments_inspection_id_organization_id] ON [attachments] ([inspection_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_attachments_isolation_id_organization_id] ON [attachments] ([isolation_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_attachments_organization_id] ON [attachments] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_attachments_organization_id_uploaded_at] ON [attachments] ([organization_id], [uploaded_at]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_attachments_permit_id] ON [attachments] ([permit_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_attachments_permit_id_organization_id] ON [attachments] ([permit_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_attachments_resume_request_id_organization_id] ON [attachments] ([resume_request_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_attachments_risk_assessment_id] ON [attachments] ([risk_assessment_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_attachments_risk_assessment_id_organization_id] ON [attachments] ([risk_assessment_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_attachments_safety_gate_id_organization_id] ON [attachments] ([safety_gate_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_attachments_safety_passport_id_organization_id] ON [attachments] ([safety_passport_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_attachments_stop_work_case_id_organization_id] ON [attachments] ([stop_work_case_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_attachments_storage_key] ON [attachments] ([storage_key]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_attachments_uploaded_by_id] ON [attachments] ([uploaded_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_attachments_user_id] ON [attachments] ([user_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_audit_logs_action_created_at] ON [audit_logs] ([action], [created_at]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_audit_logs_actor_user_id] ON [audit_logs] ([actor_user_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_audit_logs_actor_user_id_created_at] ON [audit_logs] ([actor_user_id], [created_at]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_audit_logs_entity_type_entity_id_created_at] ON [audit_logs] ([entity_type], [entity_id], [created_at]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_audit_logs_organization_id] ON [audit_logs] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_audit_logs_organization_id_created_at] ON [audit_logs] ([organization_id], [created_at]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_checklist_template_items_template_id] ON [checklist_template_items] ([template_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_checklist_template_items_template_id_code] ON [checklist_template_items] ([template_id], [code]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_checklist_template_items_template_id_sort_order] ON [checklist_template_items] ([template_id], [sort_order]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_checklist_templates_id_organization_id] ON [checklist_templates] ([id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_checklist_templates_organization_id] ON [checklist_templates] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_checklist_templates_organization_id_permit_type_id_is_active] ON [checklist_templates] ([organization_id], [permit_type_id], [is_active]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_checklist_templates_permit_type_id_organization_id] ON [checklist_templates] ([permit_type_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_checklist_templates_permit_type_id_version] ON [checklist_templates] ([permit_type_id], [version]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_contact_messages_created_at] ON [contact_messages] ([created_at]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_contact_messages_organization_id] ON [contact_messages] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_contact_messages_organization_id_read_at_created_at] ON [contact_messages] ([organization_id], [read_at], [created_at]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_contact_messages_read_by_id] ON [contact_messages] ([read_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_contact_messages_submitted_by_id] ON [contact_messages] ([submitted_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_contractors_approved_by_id] ON [contractors] ([approved_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_contractors_organization_id] ON [contractors] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_contractors_organization_id_approval_status] ON [contractors] ([organization_id], [approval_status]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_contractors_organization_id_insurance_expires_at] ON [contractors] ([organization_id], [insurance_expires_at]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_contractors_organization_id_registration_number] ON [contractors] ([organization_id], [registration_number]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_corrective_action_verifications_corrective_action_id_organization_id] ON [corrective_action_verifications] ([corrective_action_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_corrective_action_verifications_corrective_action_id_verification_cycle] ON [corrective_action_verifications] ([corrective_action_id], [verification_cycle]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_corrective_action_verifications_organization_id] ON [corrective_action_verifications] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_corrective_action_verifications_reviewer_id] ON [corrective_action_verifications] ([reviewer_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_corrective_action_verifications_reviewer_id_decided_at] ON [corrective_action_verifications] ([reviewer_id], [decided_at]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_corrective_actions_completed_by_id] ON [corrective_actions] ([completed_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_corrective_actions_incident_id] ON [corrective_actions] ([incident_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_corrective_actions_incident_id_organization_id] ON [corrective_actions] ([incident_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_corrective_actions_inspection_finding_id] ON [corrective_actions] ([inspection_finding_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_corrective_actions_organization_id] ON [corrective_actions] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_corrective_actions_organization_id_site_id_status_due_date] ON [corrective_actions] ([organization_id], [site_id], [status], [due_date]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_corrective_actions_organization_id_status_due_date] ON [corrective_actions] ([organization_id], [status], [due_date]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_corrective_actions_responsible_person_id] ON [corrective_actions] ([responsible_person_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_corrective_actions_responsible_person_id_status] ON [corrective_actions] ([responsible_person_id], [status]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_corrective_actions_site_id_organization_id] ON [corrective_actions] ([site_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_email_change_deliveries_status_next_attempt_at_lease_until] ON [email_change_deliveries] ([status], [next_attempt_at], [lease_until]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_email_change_deliveries_verification_id] ON [email_change_deliveries] ([verification_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_email_change_requests_status_expires_at] ON [email_change_requests] ([status], [expires_at]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_email_change_requests_user_id] ON [email_change_requests] ([user_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_email_change_requests_user_id_status_created_at] ON [email_change_requests] ([user_id], [status], [created_at]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_email_change_verifications_request_id] ON [email_change_verifications] ([request_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_email_change_verifications_request_id_address_role] ON [email_change_verifications] ([request_id], [address_role]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_email_change_verifications_token_hash] ON [email_change_verifications] ([token_hash]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_hazard_categories_organization_id] ON [hazard_categories] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_hazard_categories_organization_id_code] ON [hazard_categories] ([organization_id], [code]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_hazards_category_id] ON [hazards] ([category_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_hazards_category_id_organization_id] ON [hazards] ([category_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_hazards_organization_id] ON [hazards] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_hazards_organization_id_name] ON [hazards] ([organization_id], [name]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_idempotency_requests_actor_user_id] ON [idempotency_requests] ([actor_user_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_idempotency_requests_actor_user_id_operation_request_key] ON [idempotency_requests] ([actor_user_id], [operation], [request_key]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_idempotency_requests_email_change_request_id] ON [idempotency_requests] ([email_change_request_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_idempotency_requests_expires_at] ON [idempotency_requests] ([expires_at]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_incidents_closed_by_id] ON [incidents] ([closed_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_incidents_investigation_lead_id] ON [incidents] ([investigation_lead_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_incidents_organization_id] ON [incidents] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_incidents_organization_id_incident_type_severity] ON [incidents] ([organization_id], [incident_type], [severity]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_incidents_organization_id_investigation_status] ON [incidents] ([organization_id], [investigation_status]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_incidents_organization_id_occurred_at] ON [incidents] ([organization_id], [occurred_at]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_incidents_permit_id] ON [incidents] ([permit_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_incidents_permit_id_site_id_organization_id] ON [incidents] ([permit_id], [site_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_incidents_reported_by_id] ON [incidents] ([reported_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_incidents_site_id_organization_id] ON [incidents] ([site_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_incidents_work_area_id_site_id] ON [incidents] ([work_area_id], [site_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_inspection_findings_inspection_id] ON [inspection_findings] ([inspection_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_inspections_inspector_id] ON [inspections] ([inspector_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_inspections_organization_id] ON [inspections] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_inspections_organization_id_site_id_inspected_at] ON [inspections] ([organization_id], [site_id], [inspected_at]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_inspections_organization_id_status] ON [inspections] ([organization_id], [status]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_inspections_permit_id] ON [inspections] ([permit_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_inspections_permit_id_site_id_organization_id] ON [inspections] ([permit_id], [site_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_inspections_site_id_organization_id] ON [inspections] ([site_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_inspections_work_area_id_site_id] ON [inspections] ([work_area_id], [site_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_membership_roles_granted_by_id] ON [membership_roles] ([granted_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_membership_roles_membership_id] ON [membership_roles] ([membership_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    EXEC(N'CREATE UNIQUE INDEX [IX_membership_roles_membership_id_role_id_site_id] ON [membership_roles] ([membership_id], [role_id], [site_id]) WHERE [site_id] IS NOT NULL');
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_membership_roles_role_id] ON [membership_roles] ([role_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_membership_roles_site_id] ON [membership_roles] ([site_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_notifications_corrective_action_id_organization_id] ON [notifications] ([corrective_action_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_notifications_incident_id_organization_id] ON [notifications] ([incident_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_notifications_organization_id] ON [notifications] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_notifications_organization_id_created_at] ON [notifications] ([organization_id], [created_at]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_notifications_permit_id_organization_id] ON [notifications] ([permit_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_notifications_recipient_id] ON [notifications] ([recipient_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_notifications_recipient_id_read_at_created_at] ON [notifications] ([recipient_id], [read_at], [created_at] DESC);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_organization_memberships_contractor_id] ON [organization_memberships] ([contractor_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_organization_memberships_contractor_id_organization_id] ON [organization_memberships] ([contractor_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_organization_memberships_organization_id] ON [organization_memberships] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_organization_memberships_organization_id_employee_number] ON [organization_memberships] ([organization_id], [employee_number]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_organization_memberships_organization_id_user_id] ON [organization_memberships] ([organization_id], [user_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_organization_memberships_user_id] ON [organization_memberships] ([user_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_organizations_slug] ON [organizations] ([slug]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_organizations_status] ON [organizations] ([status]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_permissions_key] ON [permissions] ([key]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_approvals_assigned_reviewer_id] ON [permit_approvals] ([assigned_reviewer_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_approvals_assigned_reviewer_id_decision] ON [permit_approvals] ([assigned_reviewer_id], [decision]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_approvals_decided_by_id] ON [permit_approvals] ([decided_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_approvals_decision_required_role_id] ON [permit_approvals] ([decision], [required_role_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_approvals_permit_id] ON [permit_approvals] ([permit_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_permit_approvals_permit_id_review_cycle_step_order] ON [permit_approvals] ([permit_id], [review_cycle], [step_order]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_approvals_required_role_id] ON [permit_approvals] ([required_role_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    EXEC(N'CREATE UNIQUE INDEX [IX_permit_approvals_review_cycle_record_id_decided_by_id] ON [permit_approvals] ([review_cycle_record_id], [decided_by_id]) WHERE [review_cycle_record_id] IS NOT NULL AND [decided_by_id] IS NOT NULL');
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_approvals_review_cycle_record_id_permit_id_review_cycle] ON [permit_approvals] ([review_cycle_record_id], [permit_id], [review_cycle]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_checklist_responses_completed_by_id] ON [permit_checklist_responses] ([completed_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_checklist_responses_permit_id] ON [permit_checklist_responses] ([permit_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_permit_checklist_responses_permit_id_template_item_id] ON [permit_checklist_responses] ([permit_id], [template_item_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_checklist_responses_template_item_id] ON [permit_checklist_responses] ([template_item_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_extensions_decided_by_id] ON [permit_extensions] ([decided_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_extensions_permit_id] ON [permit_extensions] ([permit_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_extensions_permit_id_status] ON [permit_extensions] ([permit_id], [status]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_extensions_requested_by_id] ON [permit_extensions] ([requested_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_isolations_organization_id] ON [permit_isolations] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_isolations_organization_id_permit_id_status] ON [permit_isolations] ([organization_id], [permit_id], [status]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_isolations_permit_id_organization_id] ON [permit_isolations] ([permit_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_isolations_verified_by_id] ON [permit_isolations] ([verified_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_isolations_verifier_id] ON [permit_isolations] ([verifier_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_number_sequences_organization_id] ON [permit_number_sequences] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_permit_passports_id_organization_id] ON [permit_passports] ([id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_passports_linked_by_id] ON [permit_passports] ([linked_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_passports_organization_id] ON [permit_passports] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_passports_passport_id_site_id_organization_id] ON [permit_passports] ([passport_id], [site_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_permit_passports_permit_id_passport_id] ON [permit_passports] ([permit_id], [passport_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_passports_permit_id_site_id_organization_id] ON [permit_passports] ([permit_id], [site_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_passports_site_id_organization_id] ON [permit_passports] ([site_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_resume_requests_decided_by_id] ON [permit_resume_requests] ([decided_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_resume_requests_organization_id] ON [permit_resume_requests] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_resume_requests_organization_id_status_requested_at] ON [permit_resume_requests] ([organization_id], [status], [requested_at]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_resume_requests_permit_id_organization_id] ON [permit_resume_requests] ([permit_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_resume_requests_requested_by_id] ON [permit_resume_requests] ([requested_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_resume_requests_suspension_id_permit_id] ON [permit_resume_requests] ([suspension_id], [permit_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_permit_review_cycles_id_organization_id] ON [permit_review_cycles] ([id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_review_cycles_organization_id] ON [permit_review_cycles] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_review_cycles_organization_id_permit_id_closed_at] ON [permit_review_cycles] ([organization_id], [permit_id], [closed_at]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_review_cycles_permit_id_organization_id] ON [permit_review_cycles] ([permit_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_review_cycles_started_by_id] ON [permit_review_cycles] ([started_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_revisions_approved_by_id] ON [permit_revisions] ([approved_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_revisions_changed_by_id] ON [permit_revisions] ([changed_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_revisions_permit_id] ON [permit_revisions] ([permit_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_permit_revisions_permit_id_revision_number] ON [permit_revisions] ([permit_id], [revision_number]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_safety_gates_organization_id] ON [permit_safety_gates] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_safety_gates_organization_id_permit_id_status] ON [permit_safety_gates] ([organization_id], [permit_id], [status]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_safety_gates_permit_id_organization_id] ON [permit_safety_gates] ([permit_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_safety_gates_reviewer_id] ON [permit_safety_gates] ([reviewer_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_safety_gates_verified_by_id] ON [permit_safety_gates] ([verified_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_suspensions_permit_id] ON [permit_suspensions] ([permit_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_suspensions_permit_id_suspended_at] ON [permit_suspensions] ([permit_id], [suspended_at]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_suspensions_resume_requested_by_id] ON [permit_suspensions] ([resume_requested_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_suspensions_resumed_by_id] ON [permit_suspensions] ([resumed_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_suspensions_suspended_by_id] ON [permit_suspensions] ([suspended_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_type_approval_steps_permit_type_id] ON [permit_type_approval_steps] ([permit_type_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_permit_type_approval_steps_permit_type_id_step_order] ON [permit_type_approval_steps] ([permit_type_id], [step_order]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_type_approval_steps_required_role_id] ON [permit_type_approval_steps] ([required_role_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_types_organization_id] ON [permit_types] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_permit_types_organization_id_code] ON [permit_types] ([organization_id], [code]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_types_organization_id_is_active] ON [permit_types] ([organization_id], [is_active]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_types_risk_matrix_id_organization_id] ON [permit_types] ([risk_matrix_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_workers_permit_id] ON [permit_workers] ([permit_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_workers_permit_id_briefing_review_cycle] ON [permit_workers] ([permit_id], [briefing_review_cycle]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_permit_workers_permit_id_worker_id] ON [permit_workers] ([permit_id], [worker_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permit_workers_worker_id] ON [permit_workers] ([worker_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permits_checklist_template_id_permit_type_id] ON [permits] ([checklist_template_id], [permit_type_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permits_closed_by_id] ON [permits] ([closed_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permits_contractor_id] ON [permits] ([contractor_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permits_contractor_id_organization_id] ON [permits] ([contractor_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permits_issued_by_id] ON [permits] ([issued_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permits_organization_id] ON [permits] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_permits_organization_id_permit_number] ON [permits] ([organization_id], [permit_number]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permits_organization_id_permit_type_id_status] ON [permits] ([organization_id], [permit_type_id], [status]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permits_organization_id_planned_end_at] ON [permits] ([organization_id], [planned_end_at]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permits_organization_id_site_id_status] ON [permits] ([organization_id], [site_id], [status]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permits_organization_id_status_planned_start_at] ON [permits] ([organization_id], [status], [planned_start_at]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permits_permit_type_id_organization_id] ON [permits] ([permit_type_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permits_requested_by_id] ON [permits] ([requested_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permits_requested_by_id_status] ON [permits] ([requested_by_id], [status]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permits_site_id_organization_id] ON [permits] ([site_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permits_supervisor_id] ON [permits] ([supervisor_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permits_supervisor_id_status] ON [permits] ([supervisor_id], [status]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permits_work_area_id] ON [permits] ([work_area_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_permits_work_area_id_site_id] ON [permits] ([work_area_id], [site_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_risk_assessments_created_by_id] ON [risk_assessments] ([created_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_risk_assessments_hazard_id] ON [risk_assessments] ([hazard_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_risk_assessments_hazard_id_organization_id] ON [risk_assessments] ([hazard_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_risk_assessments_organization_id_residual_risk_level] ON [risk_assessments] ([organization_id], [residual_risk_level]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_risk_assessments_permit_id] ON [risk_assessments] ([permit_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_risk_assessments_permit_id_organization_id] ON [risk_assessments] ([permit_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_risk_assessments_responsible_person_id] ON [risk_assessments] ([responsible_person_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_risk_assessments_reviewed_by_id] ON [risk_assessments] ([reviewed_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_risk_assessments_risk_matrix_id_organization_id] ON [risk_assessments] ([risk_matrix_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_risk_indicators_analyst_id] ON [risk_indicators] ([analyst_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_risk_indicators_id_organization_id] ON [risk_indicators] ([id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_risk_indicators_organization_id] ON [risk_indicators] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_risk_indicators_organization_id_site_id_status_created_at] ON [risk_indicators] ([organization_id], [site_id], [status], [created_at]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_risk_indicators_site_id_organization_id] ON [risk_indicators] ([site_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_risk_matrices_organization_id] ON [risk_matrices] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_risk_matrices_organization_id_name] ON [risk_matrices] ([organization_id], [name]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_risk_matrices_organization_id_name_version] ON [risk_matrices] ([organization_id], [name], [version]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_risk_matrix_bands_matrix_id] ON [risk_matrix_bands] ([matrix_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_risk_matrix_bands_matrix_id_level] ON [risk_matrix_bands] ([matrix_id], [level]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_risk_register_entries_id_organization_id] ON [risk_register_entries] ([id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_risk_register_entries_organization_id] ON [risk_register_entries] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_risk_register_entries_organization_id_site_id_status] ON [risk_register_entries] ([organization_id], [site_id], [status]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_risk_register_entries_owner_user_id] ON [risk_register_entries] ([owner_user_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_risk_register_entries_permit_id_site_id_organization_id] ON [risk_register_entries] ([permit_id], [site_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_risk_register_entries_permit_id_status] ON [risk_register_entries] ([permit_id], [status]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_risk_register_entries_risk_matrix_id_organization_id] ON [risk_register_entries] ([risk_matrix_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_risk_register_entries_site_id_organization_id] ON [risk_register_entries] ([site_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_risk_register_entries_work_area_id_site_id] ON [risk_register_entries] ([work_area_id], [site_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_role_permissions_permission_id] ON [role_permissions] ([permission_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_role_permissions_role_id] ON [role_permissions] ([role_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_roles_key] ON [roles] ([key]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_safety_passports_organization_id] ON [safety_passports] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_safety_passports_organization_id_site_id_valid_until] ON [safety_passports] ([organization_id], [site_id], [valid_until]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_safety_passports_organization_id_subject_user_id] ON [safety_passports] ([organization_id], [subject_user_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_safety_passports_site_id_organization_id] ON [safety_passports] ([site_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_safety_passports_subject_user_id] ON [safety_passports] ([subject_user_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_safety_passports_verified_by_id] ON [safety_passports] ([verified_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_sessions_token_hash] ON [sessions] ([token_hash]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_sessions_user_id] ON [sessions] ([user_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_sessions_user_id_expires_at] ON [sessions] ([user_id], [expires_at]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_simops_conflicts_id_organization_id] ON [simops_conflicts] ([id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_simops_conflicts_organization_id] ON [simops_conflicts] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_simops_conflicts_organization_id_permit_a_id_permit_b_id] ON [simops_conflicts] ([organization_id], [permit_a_id], [permit_b_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_simops_conflicts_organization_id_site_id_status] ON [simops_conflicts] ([organization_id], [site_id], [status]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_simops_conflicts_permit_a_id_site_id_organization_id] ON [simops_conflicts] ([permit_a_id], [site_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_simops_conflicts_permit_a_id_status] ON [simops_conflicts] ([permit_a_id], [status]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_simops_conflicts_permit_b_id_site_id_organization_id] ON [simops_conflicts] ([permit_b_id], [site_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_simops_conflicts_permit_b_id_status] ON [simops_conflicts] ([permit_b_id], [status]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_simops_conflicts_reported_by_id] ON [simops_conflicts] ([reported_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_simops_conflicts_reviewed_by_id] ON [simops_conflicts] ([reviewed_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_simops_conflicts_site_id_organization_id] ON [simops_conflicts] ([site_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_simops_conflicts_work_area_id_site_id] ON [simops_conflicts] ([work_area_id], [site_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_sites_organization_id] ON [sites] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_sites_organization_id_code] ON [sites] ([organization_id], [code]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_sites_organization_id_status] ON [sites] ([organization_id], [status]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_stop_work_cases_closed_by_id] ON [stop_work_cases] ([closed_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_stop_work_cases_organization_id] ON [stop_work_cases] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_stop_work_cases_organization_id_permit_id_status] ON [stop_work_cases] ([organization_id], [permit_id], [status]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_stop_work_cases_permit_id_organization_id] ON [stop_work_cases] ([permit_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_stop_work_cases_reported_by_id] ON [stop_work_cases] ([reported_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_stop_work_cases_reviewer_id] ON [stop_work_cases] ([reviewer_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_stop_work_cases_suspension_id_permit_id] ON [stop_work_cases] ([suspension_id], [permit_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_user_roles_granted_by_id] ON [user_roles] ([granted_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_user_roles_role_id] ON [user_roles] ([role_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_user_roles_user_id] ON [user_roles] ([user_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    EXEC(N'CREATE UNIQUE INDEX [EmailIndex] ON [users] ([normalized_email]) WHERE [normalized_email] IS NOT NULL');
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_users_email] ON [users] ([email]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_users_status] ON [users] ([status]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    EXEC(N'CREATE UNIQUE INDEX [UserNameIndex] ON [users] ([normalized_user_name]) WHERE [normalized_user_name] IS NOT NULL');
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_work_areas_organization_id] ON [work_areas] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_work_areas_site_id_code] ON [work_areas] ([site_id], [code]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_work_areas_site_id_organization_id] ON [work_areas] ([site_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_work_areas_zone_id] ON [work_areas] ([zone_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_work_areas_zone_id_site_id] ON [work_areas] ([zone_id], [site_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_zone_risk_observations_id_organization_id] ON [zone_risk_observations] ([id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_zone_risk_observations_organization_id] ON [zone_risk_observations] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_zone_risk_observations_organization_id_site_id_zone_id_status] ON [zone_risk_observations] ([organization_id], [site_id], [zone_id], [status]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_zone_risk_observations_recorded_by_id] ON [zone_risk_observations] ([recorded_by_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_zone_risk_observations_site_id_organization_id] ON [zone_risk_observations] ([site_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_zone_risk_observations_zone_id_site_id] ON [zone_risk_observations] ([zone_id], [site_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_zones_organization_id] ON [zones] ([organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE UNIQUE INDEX [IX_zones_site_id_code] ON [zones] ([site_id], [code]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    CREATE INDEX [IX_zones_site_id_organization_id] ON [zones] ([site_id], [organization_id]);
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261101203729_InitialSqlServer'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261101203729_InitialSqlServer', N'10.0.14');
END;

COMMIT;
GO

BEGIN TRANSACTION;
IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261102094813_SqlLocationCatalog'
)
BEGIN
    ALTER TABLE [work_areas] ADD [row_version] rowversion NOT NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261102094813_SqlLocationCatalog'
)
BEGIN
    ALTER TABLE [sites] ADD [description] nvarchar(500) NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261102094813_SqlLocationCatalog'
)
BEGIN
    ALTER TABLE [sites] ADD [row_version] rowversion NOT NULL;
END;

IF NOT EXISTS (
    SELECT * FROM [__EFMigrationsHistory]
    WHERE [MigrationId] = N'20261102094813_SqlLocationCatalog'
)
BEGIN
    INSERT INTO [__EFMigrationsHistory] ([MigrationId], [ProductVersion])
    VALUES (N'20261102094813_SqlLocationCatalog', N'10.0.14');
END;

COMMIT;
GO
