-- SafePermit — SQL Server (T-SQL) schema, generated from database-data.js
-- 79 tables, 880 columns, 207 foreign keys. Tables are ordered so each follows the ones it references.
-- FOR REVIEW AND DOWNLOAD ONLY: this script has not been executed against any database.
-- Each table is tagged [historical] (in the existing EF database) or [proposed] (added for the backend; the browser prototype already stores that data).
-- Columns marked /* proposed */ would be ALTER TABLE additions on an existing table. Composite tenant-consistency keys of the historical schema are not repeated.

-- organizations [historical]
CREATE TABLE [organizations] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [address_line1] nvarchar(200) NULL,
    [address_line2] nvarchar(200) NULL,
    [city] nvarchar(120) NULL,
    [country_code] nchar(2) NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [display_name] nvarchar(120) NOT NULL,
    [email] nvarchar(254) NULL,
    [industry] nvarchar(120) NULL,
    [legal_name] nvarchar(200) NOT NULL,
    [logo_url] nvarchar(500) NULL,
    [phone] nvarchar(40) NULL,
    [postal_code] nvarchar(20) NULL,
    [region] nvarchar(120) NULL,
    [slug] nvarchar(60) NOT NULL,
    [status] nvarchar(30) NOT NULL DEFAULT N'ACTIVE',
    [timezone] nvarchar(64) NOT NULL DEFAULT N'UTC',
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_organizations] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_organizations_slug] UNIQUE ([slug])
);

-- permissions [historical]
CREATE TABLE [permissions] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [description] nvarchar(300) NOT NULL,
    [key] nvarchar(80) NOT NULL,
    CONSTRAINT [PK_permissions] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_permissions_key] UNIQUE ([key])
);

-- permit_status_transitions [historical]
CREATE TABLE [permit_status_transitions] (
    [from_status] nvarchar(30) NOT NULL,
    [to_status] nvarchar(30) NOT NULL,
    CONSTRAINT [PK_permit_status_transitions] PRIMARY KEY ([from_status], [to_status])
);

-- roles [historical]
CREATE TABLE [roles] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [description] nvarchar(500) NULL,
    [key] nvarchar(60) NOT NULL,
    [name] nvarchar(120) NOT NULL,
    [scope] nvarchar(30) NOT NULL,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_roles] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_roles_key] UNIQUE ([key]),
    CONSTRAINT [CK_roles_key] CHECK ([key] IN (N'WORKER', N'SITE_SUPERVISOR', N'SAFETY_MANAGER', N'ORG_ADMIN', N'SYSTEM_ADMIN', N'PLATFORM_OWNER'))
);

-- users [historical]
CREATE TABLE [users] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [AccessFailedCount] int NOT NULL,
    [ConcurrencyStamp] nvarchar(max) NULL,
    [EmailConfirmed] bit NOT NULL,
    [LockoutEnabled] bit NOT NULL,
    [LockoutEnd] datetimeoffset NULL,
    [PhoneNumber] nvarchar(max) NULL,
    [PhoneNumberConfirmed] bit NOT NULL,
    [SecurityStamp] nvarchar(max) NULL,
    [TwoFactorEnabled] bit NOT NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [deleted_at] datetime2(3) NULL,
    [email] nvarchar(254) NOT NULL,
    [email_verified_at] datetime2(3) NULL,
    [failed_login_count] int NOT NULL DEFAULT 0,
    [full_name] nvarchar(160) NOT NULL,
    [job_title] nvarchar(120) NULL,
    [last_login_at] datetime2(3) NULL,
    [locked_until] datetime2(3) NULL,
    [must_change_password] bit NOT NULL DEFAULT 1,
    [normalized_email] nvarchar(256) NULL,
    [normalized_user_name] nvarchar(256) NULL,
    [password_changed_at] datetime2(3) NULL,
    [password_hash] nvarchar(255) NULL,
    [phone] nvarchar(40) NULL,
    [profile_image_url] nvarchar(500) NULL,
    [status] nvarchar(30) NOT NULL DEFAULT N'INVITED',
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [user_name] nvarchar(256) NULL,
    CONSTRAINT [PK_users] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_users_email] UNIQUE ([email])
);

-- email_outbox [proposed]
CREATE TABLE [email_outbox] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [kind] nvarchar(40) NOT NULL,
    [dedupe_key] nvarchar(120) NOT NULL,
    [to_address] nvarchar(254) NOT NULL,
    [subject] nvarchar(200) NOT NULL,
    [body_text] nvarchar(max) NULL,
    [status] nvarchar(12) NOT NULL DEFAULT N'PENDING',
    [attempts] int NOT NULL DEFAULT 0,
    [next_attempt_at] datetime2(3) NOT NULL,
    [last_error] nvarchar(60) NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [sent_at] datetime2(3) NULL,
    CONSTRAINT [PK_email_outbox] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_email_outbox_dedupe_key] UNIQUE ([dedupe_key]),
    CONSTRAINT [CK_email_outbox_status] CHECK ([status] IN (N'PENDING', N'SENT', N'DEAD')),
    CONSTRAINT [CK_email_outbox_attempts] CHECK ([attempts] >= 0)
);
CREATE INDEX [IX_email_outbox_status_next_attempt_at] ON [email_outbox] ([status], [next_attempt_at]);

-- commercial_requests [proposed]
CREATE TABLE [commercial_requests] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [kind] nvarchar(20) NOT NULL,
    [owner_key] nvarchar(300) NULL,
    [company_name] nvarchar(120) NOT NULL,
    [contact_name] nvarchar(80) NULL,
    [email] nvarchar(100) NOT NULL,
    [phone] nvarchar(30) NULL,
    [address] nvarchar(300) NULL,
    [needs] nvarchar(1200) NULL,
    [sites] int NULL,
    [people] int NULL,
    [consent] bit NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_commercial_requests] PRIMARY KEY ([id]),
    CONSTRAINT [CK_commercial_requests_kind] CHECK ([kind] IN (N'DEMO', N'QUOTATION', N'RENEWAL')),
    CONSTRAINT [CK_commercial_requests_kind_fields] CHECK (([kind] = N'DEMO' AND [contact_name] IS NOT NULL AND [sites] IS NOT NULL AND [people] IS NOT NULL AND [consent] = 1) OR ([kind] <> N'DEMO' AND [owner_key] IS NOT NULL))
);

-- commercial_billing_profiles [proposed]
CREATE TABLE [commercial_billing_profiles] (
    [owner_key] nvarchar(300) NOT NULL,
    [legal_name] nvarchar(120) NOT NULL,
    [billing_email] nvarchar(100) NOT NULL,
    [address] nvarchar(300) NULL,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_commercial_billing_profiles] PRIMARY KEY ([owner_key]),
    CONSTRAINT [CK_commercial_billing_profiles_name] CHECK (LEN([legal_name]) >= 1)
);

-- payment_webhook_events [proposed]
CREATE TABLE [payment_webhook_events] (
    [id] nvarchar(100) NOT NULL,
    [provider] nvarchar(20) NOT NULL DEFAULT N'STRIPE',
    [event_type] nvarchar(100) NOT NULL,
    [outcome] nvarchar(30) NOT NULL,
    [detail] nvarchar(500) NULL,
    [received_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_payment_webhook_events] PRIMARY KEY ([id]),
    CONSTRAINT [CK_payment_webhook_events_provider] CHECK ([provider] IN (N'STRIPE')),
    CONSTRAINT [CK_payment_webhook_events_outcome] CHECK ([outcome] IN (N'APPLIED', N'IGNORED', N'REJECTED'))
);

-- commercial_audit_events [proposed]
CREATE TABLE [commercial_audit_events] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [event_type] nvarchar(100) NOT NULL,
    [entity_id] nvarchar(100) NOT NULL,
    [note] nvarchar(1200) NULL,
    [actor] nvarchar(200) NOT NULL,
    [occurred_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_commercial_audit_events] PRIMARY KEY ([id])
);
CREATE INDEX [IX_commercial_audit_events_entity_id_occurred_at] ON [commercial_audit_events] ([entity_id], [occurred_at]);

-- commercial_operations [proposed]
CREATE TABLE [commercial_operations] (
    [id] nvarchar(100) NOT NULL,
    [kind] nvarchar(30) NOT NULL,
    [payload_hash] char(64) NOT NULL,
    [result] nvarchar(max) NOT NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_commercial_operations] PRIMARY KEY ([id])
);

-- AspNetUserClaims [historical]
CREATE TABLE [AspNetUserClaims] (
    [Id] int IDENTITY(1,1) NOT NULL,
    [ClaimType] nvarchar(max) NULL,
    [ClaimValue] nvarchar(max) NULL,
    [UserId] char(36) NOT NULL,
    CONSTRAINT [PK_AspNetUserClaims] PRIMARY KEY ([Id]),
    CONSTRAINT [FK_AspNetUserClaims_UserId_users] FOREIGN KEY ([UserId]) REFERENCES [users] ([id])
);

-- AspNetUserLogins [historical]
CREATE TABLE [AspNetUserLogins] (
    [LoginProvider] nvarchar(450) NOT NULL,
    [ProviderKey] nvarchar(450) NOT NULL,
    [ProviderDisplayName] nvarchar(max) NULL,
    [UserId] char(36) NOT NULL,
    CONSTRAINT [PK_AspNetUserLogins] PRIMARY KEY ([LoginProvider], [ProviderKey]),
    CONSTRAINT [FK_AspNetUserLogins_UserId_users] FOREIGN KEY ([UserId]) REFERENCES [users] ([id])
);

-- AspNetUserTokens [historical]
CREATE TABLE [AspNetUserTokens] (
    [UserId] char(36) NOT NULL,
    [LoginProvider] nvarchar(450) NOT NULL,
    [Name] nvarchar(450) NOT NULL,
    [Value] nvarchar(max) NULL,
    CONSTRAINT [PK_AspNetUserTokens] PRIMARY KEY ([UserId], [LoginProvider], [Name]),
    CONSTRAINT [FK_AspNetUserTokens_UserId_users] FOREIGN KEY ([UserId]) REFERENCES [users] ([id])
);

-- audit_logs [historical]
CREATE TABLE [audit_logs] (
    [id] bigint IDENTITY(1,1) NOT NULL,
    [action] nvarchar(80) NOT NULL,
    [actor_user_id] char(36) NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [entity_id] nvarchar(64) NOT NULL,
    [entity_type] nvarchar(60) NOT NULL,
    [ip_address] nvarchar(64) NULL,
    [new_values] nvarchar(max) NULL,
    [organization_id] char(36) NULL,
    [previous_values] nvarchar(max) NULL,
    [request_id] nvarchar(64) NULL,
    [user_agent] nvarchar(500) NULL,
    CONSTRAINT [PK_audit_logs] PRIMARY KEY ([id]),
    CONSTRAINT [FK_audit_logs_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_audit_logs_actor_user_id_users] FOREIGN KEY ([actor_user_id]) REFERENCES [users] ([id])
);
CREATE INDEX [IX_audit_logs_action_created_at] ON [audit_logs] ([action], [created_at]);
CREATE INDEX [IX_audit_logs_actor_user_id_created_at] ON [audit_logs] ([actor_user_id], [created_at]);
CREATE INDEX [IX_audit_logs_entity_type_entity_id_created_at] ON [audit_logs] ([entity_type], [entity_id], [created_at]);

-- contact_messages [historical]
CREATE TABLE [contact_messages] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [email] nvarchar(100) NOT NULL,
    [message] nvarchar(800) NOT NULL,
    [name] nvarchar(80) NOT NULL,
    [organization_id] char(36) NULL,
    [read_at] datetime2(3) NULL,
    [read_by_id] char(36) NULL,
    [submitted_by_id] char(36) NULL,
    [topic] nvarchar(40) NOT NULL,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [version] int NOT NULL DEFAULT 1,
    CONSTRAINT [PK_contact_messages] PRIMARY KEY ([id]),
    CONSTRAINT [FK_contact_messages_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_contact_messages_read_by_id_users] FOREIGN KEY ([read_by_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_contact_messages_submitted_by_id_users] FOREIGN KEY ([submitted_by_id]) REFERENCES [users] ([id])
);
CREATE INDEX [IX_contact_messages_organization_id_read_at_created_at] ON [contact_messages] ([organization_id], [read_at], [created_at]);

-- contractors [historical]
CREATE TABLE [contractors] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [approval_expires_at] date NULL,
    [approval_status] nvarchar(30) NOT NULL DEFAULT N'PENDING',
    [approved_at] datetime2(3) NULL,
    [approved_by_id] char(36) NULL,
    [certification_expires_at] date NULL,
    [certification_status] nvarchar(30) NOT NULL DEFAULT N'NOT_PROVIDED',
    [company_name] nvarchar(200) NOT NULL,
    [contact_name] nvarchar(160) NOT NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [deleted_at] datetime2(3) NULL,
    [email] nvarchar(254) NOT NULL,
    [insurance_coverage_amount] decimal(14,2) NULL,
    [insurance_expires_at] date NULL,
    [insurance_policy_number] nvarchar(80) NULL,
    [insurance_provider] nvarchar(160) NULL,
    [organization_id] char(36) NOT NULL,
    [phone] nvarchar(40) NULL,
    [registration_number] nvarchar(80) NOT NULL,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_contractors] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_contractors_organization_id_registration_number] UNIQUE ([organization_id], [registration_number]),
    CONSTRAINT [FK_contractors_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_contractors_approved_by_id_users] FOREIGN KEY ([approved_by_id]) REFERENCES [users] ([id])
);
CREATE INDEX [IX_contractors_organization_id_approval_status] ON [contractors] ([organization_id], [approval_status]);
CREATE INDEX [IX_contractors_organization_id_insurance_expires_at] ON [contractors] ([organization_id], [insurance_expires_at]);

-- email_change_requests [historical]
CREATE TABLE [email_change_requests] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [cancelled_at] datetime2(3) NULL,
    [completed_at] datetime2(3) NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [current_email] nvarchar(254) NOT NULL,
    [expires_at] datetime2(3) NOT NULL,
    [new_email] nvarchar(254) NOT NULL,
    [status] nvarchar(30) NOT NULL DEFAULT N'PENDING',
    [user_id] char(36) NOT NULL,
    CONSTRAINT [PK_email_change_requests] PRIMARY KEY ([id]),
    CONSTRAINT [FK_email_change_requests_user_id_users] FOREIGN KEY ([user_id]) REFERENCES [users] ([id])
);
CREATE INDEX [IX_email_change_requests_status_expires_at] ON [email_change_requests] ([status], [expires_at]);
CREATE INDEX [IX_email_change_requests_user_id_status_created_at] ON [email_change_requests] ([user_id], [status], [created_at]);

-- hazard_categories [historical]
CREATE TABLE [hazard_categories] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [code] nvarchar(40) NOT NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [description] nvarchar(500) NULL,
    [is_active] bit NOT NULL DEFAULT 1,
    [name] nvarchar(120) NOT NULL,
    [organization_id] char(36) NOT NULL,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_hazard_categories] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_hazard_categories_organization_id_code] UNIQUE ([organization_id], [code]),
    CONSTRAINT [FK_hazard_categories_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id])
);

-- permit_number_sequences [historical]
CREATE TABLE [permit_number_sequences] (
    [organization_id] char(36) NOT NULL,
    [next_value] int NOT NULL DEFAULT 1201,
    [prefix] nvarchar(10) NOT NULL DEFAULT N'PTW',
    CONSTRAINT [PK_permit_number_sequences] PRIMARY KEY ([organization_id]),
    CONSTRAINT [FK_permit_number_sequences_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id])
);

-- risk_matrices [historical]
CREATE TABLE [risk_matrices] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [is_default] bit NOT NULL DEFAULT 0,
    [likelihood_levels] int NOT NULL DEFAULT 5,
    [max_acceptable_residual] int NOT NULL DEFAULT 9,
    [name] nvarchar(120) NOT NULL,
    [organization_id] char(36) NOT NULL,
    [severity_levels] int NOT NULL DEFAULT 5,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [version] int NOT NULL DEFAULT 1,
    CONSTRAINT [PK_risk_matrices] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_risk_matrices_organization_id_name] UNIQUE ([organization_id], [name]),
    CONSTRAINT [UQ_risk_matrices_organization_id_name_version] UNIQUE ([organization_id], [name], [version]),
    CONSTRAINT [FK_risk_matrices_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id])
);

-- role_permissions [historical]
CREATE TABLE [role_permissions] (
    [role_id] char(36) NOT NULL,
    [permission_id] char(36) NOT NULL,
    CONSTRAINT [PK_role_permissions] PRIMARY KEY ([role_id], [permission_id]),
    CONSTRAINT [FK_role_permissions_permission_id_permissions] FOREIGN KEY ([permission_id]) REFERENCES [permissions] ([id]),
    CONSTRAINT [FK_role_permissions_role_id_roles] FOREIGN KEY ([role_id]) REFERENCES [roles] ([id])
);

-- sessions [historical]
CREATE TABLE [sessions] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [expires_at] datetime2(3) NOT NULL,
    [ip_address] nvarchar(64) NULL,
    [revoked_at] datetime2(3) NULL,
    [token_hash] nchar(64) NOT NULL,
    [user_agent] nvarchar(500) NULL,
    [user_id] char(36) NOT NULL,
    CONSTRAINT [PK_sessions] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_sessions_token_hash] UNIQUE ([token_hash]),
    CONSTRAINT [FK_sessions_user_id_users] FOREIGN KEY ([user_id]) REFERENCES [users] ([id])
);
CREATE INDEX [IX_sessions_user_id_expires_at] ON [sessions] ([user_id], [expires_at]);

-- sites [historical]
CREATE TABLE [sites] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [address] nvarchar(300) NULL,
    [code] nvarchar(30) NOT NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [description] nvarchar(500) NULL,
    [latitude] decimal(9,6) NULL,
    [longitude] decimal(9,6) NULL,
    [name] nvarchar(160) NOT NULL,
    [organization_id] char(36) NOT NULL,
    [row_version] rowversion NOT NULL,
    [status] nvarchar(30) NOT NULL DEFAULT N'ACTIVE',
    [timezone] nvarchar(64) NULL,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_sites] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_sites_organization_id_code] UNIQUE ([organization_id], [code]),
    CONSTRAINT [CK_sites_status] CHECK ([status] IN (N'ACTIVE', N'INACTIVE')),
    CONSTRAINT [FK_sites_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id])
);
CREATE INDEX [IX_sites_organization_id_status] ON [sites] ([organization_id], [status]);

-- user_roles [historical]
CREATE TABLE [user_roles] (
    [user_id] char(36) NOT NULL,
    [role_id] char(36) NOT NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [granted_by_id] char(36) NULL,
    CONSTRAINT [PK_user_roles] PRIMARY KEY ([user_id], [role_id]),
    CONSTRAINT [FK_user_roles_role_id_roles] FOREIGN KEY ([role_id]) REFERENCES [roles] ([id]),
    CONSTRAINT [FK_user_roles_granted_by_id_users] FOREIGN KEY ([granted_by_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_user_roles_user_id_users] FOREIGN KEY ([user_id]) REFERENCES [users] ([id])
);

-- organization_settings [proposed]
CREATE TABLE [organization_settings] (
    [organization_id] char(36) NOT NULL,
    [default_task_hours] int NOT NULL DEFAULT 8,
    [maximum_task_hours] int NOT NULL DEFAULT 24,
    [admin_notification_options] nvarchar(max) NULL,
    [expiry_alert_lead_minutes] int NULL,
    [support_contact] nvarchar(300) NULL,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [version] int NOT NULL DEFAULT 1,
    CONSTRAINT [PK_organization_settings] PRIMARY KEY ([organization_id]),
    CONSTRAINT [CK_organization_settings_hours] CHECK ([default_task_hours] > 0 AND [maximum_task_hours] >= [default_task_hours]),
    CONSTRAINT [FK_organization_settings_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id])
);

-- commercial_lead_events [proposed]
CREATE TABLE [commercial_lead_events] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [request_id] char(36) NOT NULL,
    [status] nvarchar(20) NOT NULL,
    [note] nvarchar(500) NOT NULL,
    [occurred_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_commercial_lead_events] PRIMARY KEY ([id]),
    CONSTRAINT [CK_commercial_lead_events_status] CHECK ([status] IN (N'CONTACTED', N'DEMO_DONE', N'CLOSED')),
    CONSTRAINT [CK_commercial_lead_events_note] CHECK (LEN([note]) >= 10),
    CONSTRAINT [FK_commercial_lead_events_request_id_commercial_requests] FOREIGN KEY ([request_id]) REFERENCES [commercial_requests] ([id])
);
CREATE INDEX [IX_commercial_lead_events_request_id_occurred_at] ON [commercial_lead_events] ([request_id], [occurred_at]);

-- commercial_customers [proposed]
CREATE TABLE [commercial_customers] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [request_id] char(36) NOT NULL,
    [name] nvarchar(120) NOT NULL,
    [email] nvarchar(100) NOT NULL,
    [billing_key] nvarchar(300) NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_commercial_customers] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_commercial_customers_request_id] UNIQUE ([request_id]),
    CONSTRAINT [FK_commercial_customers_request_id_commercial_requests] FOREIGN KEY ([request_id]) REFERENCES [commercial_requests] ([id])
);
CREATE UNIQUE INDEX [UQ_commercial_customers_billing_key] ON [commercial_customers] ([billing_key]) WHERE [billing_key] IS NOT NULL;

-- email_change_verifications [historical]
CREATE TABLE [email_change_verifications] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [address_role] nvarchar(20) NOT NULL,
    [consumed_at] datetime2(3) NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [issued_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [request_id] char(36) NOT NULL,
    [token_hash] nchar(64) NOT NULL,
    CONSTRAINT [PK_email_change_verifications] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_email_change_verifications_token_hash] UNIQUE ([token_hash]),
    CONSTRAINT [UQ_email_change_verifications_request_id_address_role] UNIQUE ([request_id], [address_role]),
    CONSTRAINT [FK_email_change_verifications_request_id_email_change_requests] FOREIGN KEY ([request_id]) REFERENCES [email_change_requests] ([id])
);

-- hazards [historical]
CREATE TABLE [hazards] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [category_id] char(36) NOT NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [description] nvarchar(1000) NULL,
    [is_active] bit NOT NULL DEFAULT 1,
    [name] nvarchar(160) NOT NULL,
    [organization_id] char(36) NOT NULL,
    [typical_controls] nvarchar(2000) NULL,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_hazards] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_hazards_organization_id_name] UNIQUE ([organization_id], [name]),
    CONSTRAINT [FK_hazards_category_id_hazard_categories] FOREIGN KEY ([category_id]) REFERENCES [hazard_categories] ([id]),
    CONSTRAINT [FK_hazards_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id])
);

-- idempotency_requests [historical]
CREATE TABLE [idempotency_requests] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [actor_user_id] char(36) NOT NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [email_change_request_id] char(36) NULL,
    [expires_at] datetime2(3) NOT NULL,
    [hmac_key_id] nvarchar(80) NOT NULL,
    [operation] nvarchar(80) NOT NULL,
    [payload_hmac] nchar(64) NOT NULL,
    [request_key] nvarchar(128) NOT NULL,
    [response_body] nvarchar(max) NULL,
    [response_status] int NULL,
    [state] nvarchar(20) NOT NULL DEFAULT N'PENDING',
    CONSTRAINT [PK_idempotency_requests] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_idempotency_requests_actor_user_id_operation_request_key] UNIQUE ([actor_user_id], [operation], [request_key]),
    CONSTRAINT [FK_idempotency_requests_email_change_request_id_email_change_requests] FOREIGN KEY ([email_change_request_id]) REFERENCES [email_change_requests] ([id]),
    CONSTRAINT [FK_idempotency_requests_actor_user_id_users] FOREIGN KEY ([actor_user_id]) REFERENCES [users] ([id])
);

-- organization_memberships [historical]
CREATE TABLE [organization_memberships] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [contractor_id] char(36) NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [employee_number] nvarchar(60) NULL,
    [organization_id] char(36) NOT NULL,
    [status] nvarchar(30) NOT NULL DEFAULT N'ACTIVE',
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [user_id] char(36) NOT NULL,
    CONSTRAINT [PK_organization_memberships] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_organization_memberships_organization_id_user_id] UNIQUE ([organization_id], [user_id]),
    CONSTRAINT [FK_organization_memberships_contractor_id_contractors] FOREIGN KEY ([contractor_id]) REFERENCES [contractors] ([id]),
    CONSTRAINT [FK_organization_memberships_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_organization_memberships_user_id_users] FOREIGN KEY ([user_id]) REFERENCES [users] ([id])
);

-- permit_types [historical]
CREATE TABLE [permit_types] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [code] nvarchar(40) NOT NULL,
    [color_hex] nchar(7) NULL,
    [control_level] nvarchar(20) NOT NULL DEFAULT N'STANDARD' /* proposed */,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [default_validity_hours] int NOT NULL DEFAULT 8,
    [description] nvarchar(1000) NULL,
    [is_active] bit NOT NULL DEFAULT 1,
    [max_validity_hours] int NOT NULL DEFAULT 12,
    [name] nvarchar(120) NOT NULL,
    [organization_id] char(36) NOT NULL,
    [requires_gas_test] bit NOT NULL DEFAULT 0,
    [requires_isolation] bit NOT NULL DEFAULT 0,
    [risk_matrix_id] char(36) NULL,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_permit_types] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_permit_types_organization_id_code] UNIQUE ([organization_id], [code]),
    CONSTRAINT [CK_permit_types_control_level] CHECK ([control_level] IN (N'STANDARD', N'HIGH')),
    CONSTRAINT [FK_permit_types_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_permit_types_risk_matrix_id_risk_matrices] FOREIGN KEY ([risk_matrix_id]) REFERENCES [risk_matrices] ([id])
);

-- risk_indicators [historical]
CREATE TABLE [risk_indicators] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [analyst_id] char(36) NOT NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [interpretation] nvarchar(max) NOT NULL,
    [location_reference] nvarchar(300) NULL,
    [organization_id] char(36) NOT NULL,
    [site_id] char(36) NOT NULL,
    [status] nvarchar(30) NOT NULL DEFAULT N'OPEN',
    [title] nvarchar(160) NOT NULL,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [version] int NOT NULL DEFAULT 1,
    CONSTRAINT [PK_risk_indicators] PRIMARY KEY ([id]),
    CONSTRAINT [FK_risk_indicators_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_risk_indicators_site_id_sites] FOREIGN KEY ([site_id]) REFERENCES [sites] ([id]),
    CONSTRAINT [FK_risk_indicators_analyst_id_users] FOREIGN KEY ([analyst_id]) REFERENCES [users] ([id])
);
CREATE INDEX [IX_risk_indicators_organization_id_site_id_status_created_at] ON [risk_indicators] ([organization_id], [site_id], [status], [created_at]);

-- risk_matrix_bands [historical]
CREATE TABLE [risk_matrix_bands] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [level] nvarchar(30) NOT NULL,
    [matrix_id] char(36) NOT NULL,
    [max_score] int NOT NULL,
    [min_score] int NOT NULL,
    CONSTRAINT [PK_risk_matrix_bands] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_risk_matrix_bands_matrix_id_level] UNIQUE ([matrix_id], [level]),
    CONSTRAINT [FK_risk_matrix_bands_matrix_id_risk_matrices] FOREIGN KEY ([matrix_id]) REFERENCES [risk_matrices] ([id])
);

-- safety_passports [historical]
CREATE TABLE [safety_passports] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [employee_identifier] nvarchar(60) NULL,
    [organization_id] char(36) NOT NULL,
    [site_id] char(36) NOT NULL,
    [status] nvarchar(30) NOT NULL DEFAULT N'PENDING',
    [subject_user_id] char(36) NOT NULL,
    [title] nvarchar(160) NOT NULL,
    [training_evidence] nvarchar(max) NOT NULL,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [valid_until] date NOT NULL,
    [verified_at] datetime2(3) NULL,
    [verified_by_id] char(36) NULL,
    [version] int NOT NULL DEFAULT 1,
    CONSTRAINT [PK_safety_passports] PRIMARY KEY ([id]),
    CONSTRAINT [FK_safety_passports_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_safety_passports_site_id_sites] FOREIGN KEY ([site_id]) REFERENCES [sites] ([id]),
    CONSTRAINT [FK_safety_passports_subject_user_id_users] FOREIGN KEY ([subject_user_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_safety_passports_verified_by_id_users] FOREIGN KEY ([verified_by_id]) REFERENCES [users] ([id])
);
CREATE INDEX [IX_safety_passports_organization_id_site_id_valid_until] ON [safety_passports] ([organization_id], [site_id], [valid_until]);

-- zones [historical]
CREATE TABLE [zones] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [code] nvarchar(30) NOT NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [description] nvarchar(500) NULL,
    [name] nvarchar(160) NOT NULL,
    [organization_id] char(36) NOT NULL,
    [site_id] char(36) NOT NULL,
    [status] nvarchar(30) NOT NULL DEFAULT N'ACTIVE',
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_zones] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_zones_site_id_code] UNIQUE ([site_id], [code]),
    CONSTRAINT [FK_zones_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_zones_site_id_sites] FOREIGN KEY ([site_id]) REFERENCES [sites] ([id])
);

-- quotations [proposed]
CREATE TABLE [quotations] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [customer_id] char(36) NOT NULL,
    [status] nvarchar(20) NOT NULL DEFAULT N'DRAFT',
    [total_minor] bigint NOT NULL,
    [currency] nchar(3) NOT NULL,
    [sites] int NOT NULL,
    [users] int NOT NULL,
    [valid_until] date NOT NULL,
    [scope] nvarchar(1200) NOT NULL,
    [evidence] nvarchar(500) NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [updated_at] datetime2(3) NULL,
    CONSTRAINT [PK_quotations] PRIMARY KEY ([id]),
    CONSTRAINT [CK_quotations_status] CHECK ([status] IN (N'DRAFT', N'SENT', N'ACCEPTED', N'DECLINED')),
    CONSTRAINT [CK_quotations_currency] CHECK ([currency] IN (N'JOD', N'USD')),
    CONSTRAINT [CK_quotations_amount] CHECK ([total_minor] > 0 AND [total_minor] <= 1000000000000),
    CONSTRAINT [CK_quotations_limits] CHECK ([sites] BETWEEN 1 AND 10000 AND [users] BETWEEN 1 AND 100000),
    CONSTRAINT [CK_quotations_evidence] CHECK (([status] = N'DRAFT') OR (LEN(ISNULL([evidence], N'')) >= 10)),
    CONSTRAINT [CK_quotations_scope] CHECK (LEN([scope]) >= 10),
    CONSTRAINT [FK_quotations_customer_id_commercial_customers] FOREIGN KEY ([customer_id]) REFERENCES [commercial_customers] ([id])
);
CREATE INDEX [IX_quotations_customer_id_status] ON [quotations] ([customer_id], [status]);

-- checklist_templates [historical]
CREATE TABLE [checklist_templates] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [is_active] bit NOT NULL DEFAULT 1,
    [name] nvarchar(160) NOT NULL,
    [organization_id] char(36) NOT NULL,
    [permit_type_id] char(36) NOT NULL,
    [published_at] datetime2(3) NULL,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [version] int NOT NULL DEFAULT 1,
    CONSTRAINT [PK_checklist_templates] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_checklist_templates_permit_type_id_version] UNIQUE ([permit_type_id], [version]),
    CONSTRAINT [FK_checklist_templates_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_checklist_templates_permit_type_id_permit_types] FOREIGN KEY ([permit_type_id]) REFERENCES [permit_types] ([id])
);

-- email_change_deliveries [historical]
CREATE TABLE [email_change_deliveries] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [attempt_count] int NOT NULL DEFAULT 0,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [encrypted_payload] varbinary(max) NOT NULL,
    [encryption_key_id] nvarchar(200) NOT NULL,
    [last_error_code] nvarchar(80) NULL,
    [lease_until] datetime2(3) NULL,
    [next_attempt_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [provider_message_id] nvarchar(200) NULL,
    [recipient_email] nvarchar(254) NOT NULL,
    [sent_at] datetime2(3) NULL,
    [status] nvarchar(20) NOT NULL DEFAULT N'PENDING',
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [verification_id] char(36) NOT NULL,
    CONSTRAINT [PK_email_change_deliveries] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_email_change_deliveries_verification_id] UNIQUE ([verification_id]),
    CONSTRAINT [FK_email_change_deliveries_verification_id_email_change_verifications] FOREIGN KEY ([verification_id]) REFERENCES [email_change_verifications] ([id])
);
CREATE INDEX [IX_email_change_deliveries_status_next_attempt_at_lease_until] ON [email_change_deliveries] ([status], [next_attempt_at], [lease_until]);

-- membership_roles [historical]
CREATE TABLE [membership_roles] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [granted_by_id] char(36) NULL,
    [membership_id] char(36) NOT NULL,
    [role_id] char(36) NOT NULL,
    [site_id] char(36) NULL,
    CONSTRAINT [PK_membership_roles] PRIMARY KEY ([id]),
    CONSTRAINT [FK_membership_roles_membership_id_organization_memberships] FOREIGN KEY ([membership_id]) REFERENCES [organization_memberships] ([id]),
    CONSTRAINT [FK_membership_roles_role_id_roles] FOREIGN KEY ([role_id]) REFERENCES [roles] ([id]),
    CONSTRAINT [FK_membership_roles_site_id_sites] FOREIGN KEY ([site_id]) REFERENCES [sites] ([id]),
    CONSTRAINT [FK_membership_roles_granted_by_id_users] FOREIGN KEY ([granted_by_id]) REFERENCES [users] ([id])
);

-- permit_type_approval_steps [historical]
CREATE TABLE [permit_type_approval_steps] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [is_active] bit NOT NULL DEFAULT 1,
    [name] nvarchar(120) NOT NULL,
    [permit_type_id] char(36) NOT NULL,
    [required_role_id] char(36) NOT NULL,
    [step_order] int NOT NULL,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_permit_type_approval_steps] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_permit_type_approval_steps_permit_type_id_step_order] UNIQUE ([permit_type_id], [step_order]),
    CONSTRAINT [FK_permit_type_approval_steps_permit_type_id_permit_types] FOREIGN KEY ([permit_type_id]) REFERENCES [permit_types] ([id]),
    CONSTRAINT [FK_permit_type_approval_steps_required_role_id_roles] FOREIGN KEY ([required_role_id]) REFERENCES [roles] ([id])
);

-- work_areas [historical]
CREATE TABLE [work_areas] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [code] nvarchar(30) NOT NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [description] nvarchar(500) NULL,
    [name] nvarchar(160) NOT NULL,
    [organization_id] char(36) NOT NULL,
    [row_version] rowversion NOT NULL,
    [site_id] char(36) NOT NULL,
    [status] nvarchar(30) NOT NULL DEFAULT N'ACTIVE',
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [zone_id] char(36) NULL,
    CONSTRAINT [PK_work_areas] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_work_areas_site_id_code] UNIQUE ([site_id], [code]),
    CONSTRAINT [CK_work_areas_status] CHECK ([status] IN (N'ACTIVE', N'INACTIVE')),
    CONSTRAINT [FK_work_areas_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_work_areas_site_id_sites] FOREIGN KEY ([site_id]) REFERENCES [sites] ([id]),
    CONSTRAINT [FK_work_areas_zone_id_zones] FOREIGN KEY ([zone_id]) REFERENCES [zones] ([id])
);

-- zone_risk_observations [historical]
CREATE TABLE [zone_risk_observations] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [controls] nvarchar(max) NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [likelihood] int NOT NULL,
    [location_reference] nvarchar(300) NULL,
    [organization_id] char(36) NOT NULL,
    [recorded_by_id] char(36) NOT NULL,
    [severity] int NOT NULL,
    [site_id] char(36) NOT NULL,
    [status] nvarchar(30) NOT NULL DEFAULT N'OPEN',
    [title] nvarchar(160) NOT NULL,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [version] int NOT NULL DEFAULT 1,
    [zone_id] char(36) NULL,
    CONSTRAINT [PK_zone_risk_observations] PRIMARY KEY ([id]),
    CONSTRAINT [FK_zone_risk_observations_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_zone_risk_observations_site_id_sites] FOREIGN KEY ([site_id]) REFERENCES [sites] ([id]),
    CONSTRAINT [FK_zone_risk_observations_recorded_by_id_users] FOREIGN KEY ([recorded_by_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_zone_risk_observations_zone_id_zones] FOREIGN KEY ([zone_id]) REFERENCES [zones] ([id])
);
CREATE INDEX [IX_zone_risk_observations_organization_id_site_id_zone_id_status] ON [zone_risk_observations] ([organization_id], [site_id], [zone_id], [status]);

-- agreements [proposed]
CREATE TABLE [agreements] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [customer_id] char(36) NOT NULL,
    [quotation_id] char(36) NOT NULL,
    [start_date] date NOT NULL,
    [end_date] date NOT NULL,
    [status] nvarchar(30) NOT NULL DEFAULT N'PENDING_PAYMENT',
    [setup_evidence] nvarchar(500) NULL,
    [setup_recorded_at] datetime2(3) NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_agreements] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_agreements_quotation_id] UNIQUE ([quotation_id]),
    CONSTRAINT [CK_agreements_status] CHECK ([status] IN (N'PENDING_PAYMENT', N'PAID_AWAITING_SETUP', N'ACTIVE')),
    CONSTRAINT [CK_agreements_term] CHECK ([end_date] > [start_date]),
    CONSTRAINT [CK_agreements_setup] CHECK (([status] <> N'ACTIVE') OR (LEN(ISNULL([setup_evidence], N'')) >= 10 AND [setup_recorded_at] IS NOT NULL)),
    CONSTRAINT [FK_agreements_customer_id_commercial_customers] FOREIGN KEY ([customer_id]) REFERENCES [commercial_customers] ([id]),
    CONSTRAINT [FK_agreements_quotation_id_quotations] FOREIGN KEY ([quotation_id]) REFERENCES [quotations] ([id])
);
CREATE INDEX [IX_agreements_customer_id_start_date_end_date] ON [agreements] ([customer_id], [start_date], [end_date]);

-- checklist_template_items [historical]
CREATE TABLE [checklist_template_items] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [allow_not_applicable] bit NOT NULL DEFAULT 0,
    [code] nvarchar(40) NOT NULL,
    [guidance] nvarchar(1000) NULL,
    [is_required] bit NOT NULL DEFAULT 1,
    [numeric_max] decimal(12,3) NULL,
    [numeric_min] decimal(12,3) NULL,
    [prompt] nvarchar(300) NOT NULL,
    [requires_evidence] bit NOT NULL DEFAULT 0,
    [response_type] nvarchar(30) NOT NULL,
    [sort_order] int NOT NULL,
    [template_id] char(36) NOT NULL,
    [unit] nvarchar(20) NULL,
    CONSTRAINT [PK_checklist_template_items] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_checklist_template_items_template_id_code] UNIQUE ([template_id], [code]),
    CONSTRAINT [UQ_checklist_template_items_template_id_sort_order] UNIQUE ([template_id], [sort_order]),
    CONSTRAINT [FK_checklist_template_items_template_id_checklist_templates] FOREIGN KEY ([template_id]) REFERENCES [checklist_templates] ([id])
);

-- tasks [proposed]
CREATE TABLE [tasks] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [organization_id] char(36) NOT NULL,
    [title] nvarchar(80) NOT NULL,
    [description] nvarchar(500) NOT NULL,
    [permit_type_id] char(36) NOT NULL,
    [site_id] char(36) NOT NULL,
    [work_area_id] char(36) NOT NULL,
    [planned_start_at] datetime2(3) NOT NULL,
    [planned_end_at] datetime2(3) NOT NULL,
    [supervisor_id] char(36) NOT NULL,
    [stage] nvarchar(30) NOT NULL DEFAULT N'AWAITING_SAFETY',
    [released_at] datetime2(3) NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [version] int NOT NULL DEFAULT 1,
    CONSTRAINT [PK_tasks] PRIMARY KEY ([id]),
    CONSTRAINT [CK_tasks_stage] CHECK ([stage] IN (N'AWAITING_SAFETY', N'RECOMMENDED', N'RETURNED', N'RELEASED')),
    CONSTRAINT [CK_tasks_schedule] CHECK ([planned_end_at] > [planned_start_at]),
    CONSTRAINT [CK_tasks_released] CHECK (([stage] = N'RELEASED' AND [released_at] IS NOT NULL) OR ([stage] <> N'RELEASED' AND [released_at] IS NULL)),
    CONSTRAINT [FK_tasks_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_tasks_permit_type_id_permit_types] FOREIGN KEY ([permit_type_id]) REFERENCES [permit_types] ([id]),
    CONSTRAINT [FK_tasks_site_id_sites] FOREIGN KEY ([site_id]) REFERENCES [sites] ([id]),
    CONSTRAINT [FK_tasks_work_area_id_work_areas] FOREIGN KEY ([work_area_id]) REFERENCES [work_areas] ([id]),
    CONSTRAINT [FK_tasks_supervisor_id_users] FOREIGN KEY ([supervisor_id]) REFERENCES [users] ([id])
);
CREATE INDEX [IX_tasks_organization_id_stage] ON [tasks] ([organization_id], [stage]);
CREATE INDEX [IX_tasks_supervisor_id_stage] ON [tasks] ([supervisor_id], [stage]);

-- invoices [proposed]
CREATE TABLE [invoices] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [number] nvarchar(100) NOT NULL,
    [agreement_id] char(36) NOT NULL,
    [total_minor] bigint NOT NULL,
    [currency] nchar(3) NOT NULL,
    [status] nvarchar(20) NOT NULL DEFAULT N'ISSUED',
    [due_date] date NOT NULL,
    [issued_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_invoices] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_invoices_number] UNIQUE ([number]),
    CONSTRAINT [UQ_invoices_agreement_id] UNIQUE ([agreement_id]),
    CONSTRAINT [CK_invoices_currency] CHECK ([currency] IN (N'JOD', N'USD')),
    CONSTRAINT [CK_invoices_status] CHECK ([status] IN (N'ISSUED', N'PAID')),
    CONSTRAINT [CK_invoices_amount] CHECK ([total_minor] > 0 AND [total_minor] <= 1000000000000),
    CONSTRAINT [FK_invoices_agreement_id_agreements] FOREIGN KEY ([agreement_id]) REFERENCES [agreements] ([id])
);

-- permits [historical]
CREATE TABLE [permits] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [actual_end_at] datetime2(3) NULL,
    [actual_start_at] datetime2(3) NULL,
    [approved_at] datetime2(3) NULL,
    [cancellation_reason] nvarchar(max) NULL,
    [checklist_template_id] char(36) NULL,
    [closed_at] datetime2(3) NULL,
    [closed_by_id] char(36) NULL,
    [closure_notes] nvarchar(max) NULL,
    [contractor_id] char(36) NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [description] nvarchar(max) NOT NULL,
    [emergency_instructions] nvarchar(max) NULL,
    [is_emergency] bit NOT NULL DEFAULT 0,
    [isolation_requirements] nvarchar(max) NULL,
    [issued_at] datetime2(3) NULL,
    [issued_by_id] char(36) NULL,
    [organization_id] char(36) NOT NULL,
    [permit_number] nvarchar(30) NOT NULL,
    [permit_type_id] char(36) NOT NULL,
    [planned_end_at] datetime2(3) NOT NULL,
    [planned_start_at] datetime2(3) NOT NULL,
    [planned_worker_count] int NOT NULL,
    [priority] nvarchar(30) NOT NULL DEFAULT N'NORMAL',
    [requested_by_id] char(36) NOT NULL,
    [required_ppe] nvarchar(max) NOT NULL,
    [requires_competency_check] bit NULL,
    [requires_gas_test] bit NULL,
    [requires_isolation] bit NULL,
    [review_cycle] int NOT NULL DEFAULT 0,
    [revision_number] int NOT NULL DEFAULT 0,
    [site_id] char(36) NOT NULL,
    [status] nvarchar(30) NOT NULL DEFAULT N'DRAFT',
    [submitted_at] datetime2(3) NULL,
    [supervisor_id] char(36) NULL,
    [timezone] nvarchar(64) NULL,
    [title] nvarchar(160) NOT NULL,
    [tools_and_equipment] nvarchar(max) NULL,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [version] int NOT NULL DEFAULT 1,
    [work_area_id] char(36) NOT NULL,
    [work_conditions] nvarchar(max) NULL,
    [task_id] char(36) NULL /* proposed */,
    [closed_without_report] bit NOT NULL DEFAULT 0 /* proposed */,
    [expired_at] datetime2(3) NULL /* proposed */,
    CONSTRAINT [PK_permits] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_permits_organization_id_permit_number] UNIQUE ([organization_id], [permit_number]),
    CONSTRAINT [CK_permits_status] CHECK ([status] IN (N'DRAFT', N'PENDING_SUPERVISOR_REVIEW', N'PENDING_SAFETY_REVIEW', N'PENDING_ADMIN_APPROVAL', N'APPROVED', N'ACTIVE', N'RETURNED_FOR_CORRECTION', N'REJECTED', N'STOPPED', N'EXPIRED', N'CLOSED', N'CANCELLED')),
    CONSTRAINT [CK_permits_expired_state] CHECK (([expired_at] IS NULL) OR ([status] = N'EXPIRED') OR ([status] = N'CLOSED')),
    CONSTRAINT [FK_permits_checklist_template_id_checklist_templates] FOREIGN KEY ([checklist_template_id]) REFERENCES [checklist_templates] ([id]),
    CONSTRAINT [FK_permits_contractor_id_contractors] FOREIGN KEY ([contractor_id]) REFERENCES [contractors] ([id]),
    CONSTRAINT [FK_permits_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_permits_permit_type_id_permit_types] FOREIGN KEY ([permit_type_id]) REFERENCES [permit_types] ([id]),
    CONSTRAINT [FK_permits_site_id_sites] FOREIGN KEY ([site_id]) REFERENCES [sites] ([id]),
    CONSTRAINT [FK_permits_closed_by_id_users] FOREIGN KEY ([closed_by_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_permits_issued_by_id_users] FOREIGN KEY ([issued_by_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_permits_requested_by_id_users] FOREIGN KEY ([requested_by_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_permits_supervisor_id_users] FOREIGN KEY ([supervisor_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_permits_work_area_id_work_areas] FOREIGN KEY ([work_area_id]) REFERENCES [work_areas] ([id]),
    CONSTRAINT [FK_permits_task_id_tasks] FOREIGN KEY ([task_id]) REFERENCES [tasks] ([id])
);
CREATE INDEX [IX_permits_organization_id_permit_type_id_status] ON [permits] ([organization_id], [permit_type_id], [status]);
CREATE INDEX [IX_permits_organization_id_planned_end_at] ON [permits] ([organization_id], [planned_end_at]);
CREATE INDEX [IX_permits_organization_id_site_id_status] ON [permits] ([organization_id], [site_id], [status]);

-- task_meetings [proposed]
CREATE TABLE [task_meetings] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [task_id] char(36) NOT NULL,
    [provider] nvarchar(20) NOT NULL DEFAULT N'ZOOM',
    [provider_meeting_id] nvarchar(40) NOT NULL,
    [topic] nvarchar(200) NOT NULL,
    [starts_at] datetime2(3) NOT NULL,
    [duration_minutes] int NOT NULL,
    [join_url] nvarchar(500) NOT NULL,
    [created_by_id] char(36) NOT NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_task_meetings] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_task_meetings_task_id] UNIQUE ([task_id]),
    CONSTRAINT [CK_task_meetings_provider] CHECK ([provider] IN (N'ZOOM')),
    CONSTRAINT [CK_task_meetings_duration] CHECK ([duration_minutes] BETWEEN 15 AND 240),
    CONSTRAINT [FK_task_meetings_task_id_tasks] FOREIGN KEY ([task_id]) REFERENCES [tasks] ([id]),
    CONSTRAINT [FK_task_meetings_created_by_id_users] FOREIGN KEY ([created_by_id]) REFERENCES [users] ([id])
);

-- task_workers [proposed]
CREATE TABLE [task_workers] (
    [task_id] char(36) NOT NULL,
    [worker_id] char(36) NOT NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_task_workers] PRIMARY KEY ([task_id], [worker_id]),
    CONSTRAINT [FK_task_workers_task_id_tasks] FOREIGN KEY ([task_id]) REFERENCES [tasks] ([id]),
    CONSTRAINT [FK_task_workers_worker_id_users] FOREIGN KEY ([worker_id]) REFERENCES [users] ([id])
);
CREATE INDEX [IX_task_workers_worker_id] ON [task_workers] ([worker_id]);

-- task_hazards [proposed]
CREATE TABLE [task_hazards] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [task_id] char(36) NOT NULL,
    [position] int NOT NULL,
    [hazard_description] nvarchar(200) NOT NULL,
    [control_measures] nvarchar(500) NOT NULL,
    [likelihood] int NOT NULL,
    [severity] int NOT NULL,
    [residual_likelihood] int NOT NULL,
    [residual_severity] int NOT NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_task_hazards] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_task_hazards_task_id_position] UNIQUE ([task_id], [position]),
    CONSTRAINT [CK_task_hazards_ratings] CHECK ([likelihood] BETWEEN 1 AND 5 AND [severity] BETWEEN 1 AND 5 AND [residual_likelihood] BETWEEN 1 AND 5 AND [residual_severity] BETWEEN 1 AND 5),
    CONSTRAINT [CK_task_hazards_residual] CHECK ([residual_likelihood] * [residual_severity] < 10 AND [residual_likelihood] * [residual_severity] < [likelihood] * [severity]),
    CONSTRAINT [CK_task_hazards_text] CHECK (LEN([hazard_description]) >= 3 AND LEN([control_measures]) >= 10),
    CONSTRAINT [FK_task_hazards_task_id_tasks] FOREIGN KEY ([task_id]) REFERENCES [tasks] ([id])
);

-- task_recommendations [proposed]
CREATE TABLE [task_recommendations] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [task_id] char(36) NOT NULL,
    [decision] nvarchar(20) NOT NULL,
    [comment] nvarchar(500) NULL,
    [decided_by_id] char(36) NOT NULL,
    [hazards_changed] bit NOT NULL DEFAULT 0,
    [hazards_snapshot] nvarchar(max) NOT NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_task_recommendations] PRIMARY KEY ([id]),
    CONSTRAINT [CK_task_recommendations_decision] CHECK ([decision] IN (N'RECOMMENDED', N'RETURNED')),
    CONSTRAINT [CK_task_recommendations_reason] CHECK ([decision] = N'RECOMMENDED' OR LEN(ISNULL([comment], N'')) >= 5),
    CONSTRAINT [FK_task_recommendations_task_id_tasks] FOREIGN KEY ([task_id]) REFERENCES [tasks] ([id]),
    CONSTRAINT [FK_task_recommendations_decided_by_id_users] FOREIGN KEY ([decided_by_id]) REFERENCES [users] ([id])
);
CREATE INDEX [IX_task_recommendations_task_id_created_at] ON [task_recommendations] ([task_id], [created_at]);

-- payments [proposed]
CREATE TABLE [payments] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [invoice_id] char(36) NOT NULL,
    [total_minor] bigint NOT NULL,
    [currency] nchar(3) NOT NULL,
    [method] nvarchar(20) NOT NULL DEFAULT N'BANK_TRANSFER',
    [provider_ref] nvarchar(100) NULL,
    [reference] nvarchar(100) NOT NULL,
    [note] nvarchar(500) NOT NULL,
    [paid_date] date NOT NULL,
    [recorded_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_payments] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_payments_invoice_id] UNIQUE ([invoice_id]),
    CONSTRAINT [UQ_payments_reference] UNIQUE ([reference]),
    CONSTRAINT [CK_payments_currency] CHECK ([currency] IN (N'JOD', N'USD')),
    CONSTRAINT [CK_payments_method] CHECK ([method] IN (N'BANK_TRANSFER', N'ONLINE_CARD')),
    CONSTRAINT [CK_payments_amount] CHECK ([total_minor] > 0 AND [total_minor] <= 1000000000000),
    CONSTRAINT [CK_payments_text] CHECK (LEN([reference]) >= 5 AND LEN([note]) >= 10),
    CONSTRAINT [FK_payments_invoice_id_invoices] FOREIGN KEY ([invoice_id]) REFERENCES [invoices] ([id])
);
CREATE UNIQUE INDEX [UQ_payments_provider_ref] ON [payments] ([provider_ref]) WHERE [provider_ref] IS NOT NULL;

-- payment_checkout_sessions [proposed]
CREATE TABLE [payment_checkout_sessions] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [invoice_id] char(36) NOT NULL,
    [provider] nvarchar(20) NOT NULL DEFAULT N'STRIPE',
    [provider_session_id] nvarchar(100) NOT NULL,
    [amount_minor] bigint NOT NULL,
    [currency] nchar(3) NOT NULL,
    [status] nvarchar(20) NOT NULL DEFAULT N'OPEN',
    [requested_by] nvarchar(100) NOT NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [completed_at] datetime2(3) NULL,
    CONSTRAINT [PK_payment_checkout_sessions] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_payment_checkout_sessions_provider_session_id] UNIQUE ([provider_session_id]),
    CONSTRAINT [CK_payment_checkout_sessions_provider] CHECK ([provider] IN (N'STRIPE')),
    CONSTRAINT [CK_payment_checkout_sessions_currency] CHECK ([currency] IN (N'JOD', N'USD')),
    CONSTRAINT [CK_payment_checkout_sessions_status] CHECK ([status] IN (N'OPEN', N'COMPLETED', N'EXPIRED')),
    CONSTRAINT [CK_payment_checkout_sessions_amount] CHECK ([amount_minor] > 0 AND [amount_minor] <= 1000000000000),
    CONSTRAINT [FK_payment_checkout_sessions_invoice_id_invoices] FOREIGN KEY ([invoice_id]) REFERENCES [invoices] ([id])
);
CREATE INDEX [IX_payment_checkout_sessions_invoice_id_status] ON [payment_checkout_sessions] ([invoice_id], [status]);

-- incidents [historical]
CREATE TABLE [incidents] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [closed_at] datetime2(3) NULL,
    [closed_by_id] char(36) NULL,
    [closure_evidence] nvarchar(max) NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [description] nvarchar(max) NOT NULL,
    [immediate_action] nvarchar(max) NULL,
    [incident_type] nvarchar(30) NOT NULL,
    [investigation_lead_id] char(36) NULL,
    [investigation_status] nvarchar(30) NOT NULL DEFAULT N'NOT_STARTED',
    [location_detail] nvarchar(300) NULL,
    [occurred_at] datetime2(3) NOT NULL,
    [organization_id] char(36) NOT NULL,
    [permit_id] char(36) NULL,
    [reported_by_id] char(36) NOT NULL,
    [root_cause] nvarchar(max) NULL,
    [severity] nvarchar(30) NOT NULL,
    [site_id] char(36) NOT NULL,
    [title] nvarchar(160) NOT NULL,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [work_area_id] char(36) NULL,
    CONSTRAINT [PK_incidents] PRIMARY KEY ([id]),
    CONSTRAINT [FK_incidents_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_incidents_permit_id_permits] FOREIGN KEY ([permit_id]) REFERENCES [permits] ([id]),
    CONSTRAINT [FK_incidents_site_id_sites] FOREIGN KEY ([site_id]) REFERENCES [sites] ([id]),
    CONSTRAINT [FK_incidents_closed_by_id_users] FOREIGN KEY ([closed_by_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_incidents_investigation_lead_id_users] FOREIGN KEY ([investigation_lead_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_incidents_reported_by_id_users] FOREIGN KEY ([reported_by_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_incidents_work_area_id_work_areas] FOREIGN KEY ([work_area_id]) REFERENCES [work_areas] ([id])
);
CREATE INDEX [IX_incidents_organization_id_investigation_status] ON [incidents] ([organization_id], [investigation_status]);
CREATE INDEX [IX_incidents_organization_id_occurred_at] ON [incidents] ([organization_id], [occurred_at]);

-- inspections [historical]
CREATE TABLE [inspections] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [completed_at] datetime2(3) NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [inspected_at] datetime2(3) NULL,
    [inspection_type] nvarchar(30) NOT NULL,
    [inspector_id] char(36) NOT NULL,
    [organization_id] char(36) NOT NULL,
    [permit_id] char(36) NULL,
    [scheduled_for] datetime2(3) NULL,
    [site_id] char(36) NOT NULL,
    [status] nvarchar(30) NOT NULL DEFAULT N'SCHEDULED',
    [summary] nvarchar(max) NULL,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [work_area_id] char(36) NULL,
    CONSTRAINT [PK_inspections] PRIMARY KEY ([id]),
    CONSTRAINT [FK_inspections_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_inspections_permit_id_permits] FOREIGN KEY ([permit_id]) REFERENCES [permits] ([id]),
    CONSTRAINT [FK_inspections_site_id_sites] FOREIGN KEY ([site_id]) REFERENCES [sites] ([id]),
    CONSTRAINT [FK_inspections_inspector_id_users] FOREIGN KEY ([inspector_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_inspections_work_area_id_work_areas] FOREIGN KEY ([work_area_id]) REFERENCES [work_areas] ([id])
);
CREATE INDEX [IX_inspections_organization_id_site_id_inspected_at] ON [inspections] ([organization_id], [site_id], [inspected_at]);
CREATE INDEX [IX_inspections_organization_id_status] ON [inspections] ([organization_id], [status]);

-- permit_checklist_responses [historical]
CREATE TABLE [permit_checklist_responses] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [completed_at] datetime2(3) NULL,
    [completed_by_id] char(36) NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [notes] nvarchar(2000) NULL,
    [numeric_value] decimal(12,3) NULL,
    [permit_id] char(36) NOT NULL,
    [template_item_id] char(36) NOT NULL,
    [text_value] nvarchar(2000) NULL,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [yes_no_na] nvarchar(30) NULL,
    CONSTRAINT [PK_permit_checklist_responses] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_permit_checklist_responses_permit_id_template_item_id] UNIQUE ([permit_id], [template_item_id]),
    CONSTRAINT [FK_permit_checklist_responses_template_item_id_checklist_template_items] FOREIGN KEY ([template_item_id]) REFERENCES [checklist_template_items] ([id]),
    CONSTRAINT [FK_permit_checklist_responses_permit_id_permits] FOREIGN KEY ([permit_id]) REFERENCES [permits] ([id]),
    CONSTRAINT [FK_permit_checklist_responses_completed_by_id_users] FOREIGN KEY ([completed_by_id]) REFERENCES [users] ([id])
);

-- permit_extensions [historical]
CREATE TABLE [permit_extensions] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [decided_at] datetime2(3) NULL,
    [decided_by_id] char(36) NULL,
    [decision_comment] nvarchar(1000) NULL,
    [permit_id] char(36) NOT NULL,
    [previous_end_at] datetime2(3) NOT NULL,
    [reason] nvarchar(1000) NOT NULL,
    [requested_by_id] char(36) NOT NULL,
    [requested_end_at] datetime2(3) NOT NULL,
    [status] nvarchar(30) NOT NULL DEFAULT N'PENDING',
    CONSTRAINT [PK_permit_extensions] PRIMARY KEY ([id]),
    CONSTRAINT [FK_permit_extensions_permit_id_permits] FOREIGN KEY ([permit_id]) REFERENCES [permits] ([id]),
    CONSTRAINT [FK_permit_extensions_decided_by_id_users] FOREIGN KEY ([decided_by_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_permit_extensions_requested_by_id_users] FOREIGN KEY ([requested_by_id]) REFERENCES [users] ([id])
);
CREATE INDEX [IX_permit_extensions_permit_id_status] ON [permit_extensions] ([permit_id], [status]);

-- permit_isolations [historical]
CREATE TABLE [permit_isolations] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [energy_and_control_details] nvarchar(max) NOT NULL,
    [location_reference] nvarchar(300) NULL,
    [organization_id] char(36) NOT NULL,
    [permit_id] char(36) NOT NULL,
    [status] nvarchar(30) NOT NULL DEFAULT N'PENDING',
    [title] nvarchar(160) NOT NULL,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [verification_evidence] nvarchar(max) NULL,
    [verified_at] datetime2(3) NULL,
    [verified_by_id] char(36) NULL,
    [verifier_id] char(36) NULL,
    [version] int NOT NULL DEFAULT 1,
    CONSTRAINT [PK_permit_isolations] PRIMARY KEY ([id]),
    CONSTRAINT [FK_permit_isolations_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_permit_isolations_permit_id_permits] FOREIGN KEY ([permit_id]) REFERENCES [permits] ([id]),
    CONSTRAINT [FK_permit_isolations_verified_by_id_users] FOREIGN KEY ([verified_by_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_permit_isolations_verifier_id_users] FOREIGN KEY ([verifier_id]) REFERENCES [users] ([id])
);
CREATE INDEX [IX_permit_isolations_organization_id_permit_id_status] ON [permit_isolations] ([organization_id], [permit_id], [status]);

-- permit_passports [historical]
CREATE TABLE [permit_passports] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [linked_by_id] char(36) NOT NULL,
    [organization_id] char(36) NOT NULL,
    [passport_id] char(36) NOT NULL,
    [permit_id] char(36) NOT NULL,
    [site_id] char(36) NOT NULL,
    CONSTRAINT [PK_permit_passports] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_permit_passports_permit_id_passport_id] UNIQUE ([permit_id], [passport_id]),
    CONSTRAINT [FK_permit_passports_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_permit_passports_permit_id_permits] FOREIGN KEY ([permit_id]) REFERENCES [permits] ([id]),
    CONSTRAINT [FK_permit_passports_passport_id_safety_passports] FOREIGN KEY ([passport_id]) REFERENCES [safety_passports] ([id]),
    CONSTRAINT [FK_permit_passports_site_id_sites] FOREIGN KEY ([site_id]) REFERENCES [sites] ([id]),
    CONSTRAINT [FK_permit_passports_linked_by_id_users] FOREIGN KEY ([linked_by_id]) REFERENCES [users] ([id])
);

-- permit_review_cycles [historical]
CREATE TABLE [permit_review_cycles] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [closed_at] datetime2(3) NULL,
    [configuration_snapshot] nvarchar(max) NOT NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [cycle_number] int NOT NULL,
    [organization_id] char(36) NOT NULL,
    [permit_id] char(36) NOT NULL,
    [permit_version] int NOT NULL,
    [reason] nvarchar(30) NOT NULL,
    [started_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [started_by_id] char(36) NOT NULL,
    [submission_snapshot] nvarchar(max) NOT NULL,
    CONSTRAINT [PK_permit_review_cycles] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_permit_review_cycles_permit_id_cycle_number] UNIQUE ([permit_id], [cycle_number]),
    CONSTRAINT [FK_permit_review_cycles_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_permit_review_cycles_permit_id_permits] FOREIGN KEY ([permit_id]) REFERENCES [permits] ([id]),
    CONSTRAINT [FK_permit_review_cycles_started_by_id_users] FOREIGN KEY ([started_by_id]) REFERENCES [users] ([id])
);
CREATE INDEX [IX_permit_review_cycles_organization_id_permit_id_closed_at] ON [permit_review_cycles] ([organization_id], [permit_id], [closed_at]);

-- permit_revisions [historical]
CREATE TABLE [permit_revisions] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [approved_at] datetime2(3) NULL,
    [approved_by_id] char(36) NULL,
    [changed_by_id] char(36) NOT NULL,
    [changes] nvarchar(max) NOT NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [permit_id] char(36) NOT NULL,
    [reason] nvarchar(1000) NOT NULL,
    [revision_number] int NOT NULL,
    CONSTRAINT [PK_permit_revisions] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_permit_revisions_permit_id_revision_number] UNIQUE ([permit_id], [revision_number]),
    CONSTRAINT [FK_permit_revisions_permit_id_permits] FOREIGN KEY ([permit_id]) REFERENCES [permits] ([id]),
    CONSTRAINT [FK_permit_revisions_approved_by_id_users] FOREIGN KEY ([approved_by_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_permit_revisions_changed_by_id_users] FOREIGN KEY ([changed_by_id]) REFERENCES [users] ([id])
);

-- permit_safety_gates [historical]
CREATE TABLE [permit_safety_gates] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [organization_id] char(36) NOT NULL,
    [permit_id] char(36) NOT NULL,
    [required_evidence] nvarchar(max) NOT NULL,
    [reviewer_id] char(36) NULL,
    [status] nvarchar(30) NOT NULL DEFAULT N'PENDING',
    [title] nvarchar(160) NOT NULL,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [verification_evidence] nvarchar(max) NULL,
    [verified_at] datetime2(3) NULL,
    [verified_by_id] char(36) NULL,
    [version] int NOT NULL DEFAULT 1,
    CONSTRAINT [PK_permit_safety_gates] PRIMARY KEY ([id]),
    CONSTRAINT [FK_permit_safety_gates_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_permit_safety_gates_permit_id_permits] FOREIGN KEY ([permit_id]) REFERENCES [permits] ([id]),
    CONSTRAINT [FK_permit_safety_gates_reviewer_id_users] FOREIGN KEY ([reviewer_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_permit_safety_gates_verified_by_id_users] FOREIGN KEY ([verified_by_id]) REFERENCES [users] ([id])
);
CREATE INDEX [IX_permit_safety_gates_organization_id_permit_id_status] ON [permit_safety_gates] ([organization_id], [permit_id], [status]);

-- permit_suspensions [historical]
CREATE TABLE [permit_suspensions] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [permit_id] char(36) NOT NULL,
    [previous_status] nvarchar(30) NOT NULL,
    [reason] nvarchar(1000) NOT NULL,
    [resume_reason] nvarchar(1000) NULL,
    [resume_requested_by_id] char(36) NULL,
    [resumed_at] datetime2(3) NULL,
    [resumed_by_id] char(36) NULL,
    [suspended_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [suspended_by_id] char(36) NOT NULL,
    CONSTRAINT [PK_permit_suspensions] PRIMARY KEY ([id]),
    CONSTRAINT [FK_permit_suspensions_permit_id_permits] FOREIGN KEY ([permit_id]) REFERENCES [permits] ([id]),
    CONSTRAINT [FK_permit_suspensions_resume_requested_by_id_users] FOREIGN KEY ([resume_requested_by_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_permit_suspensions_resumed_by_id_users] FOREIGN KEY ([resumed_by_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_permit_suspensions_suspended_by_id_users] FOREIGN KEY ([suspended_by_id]) REFERENCES [users] ([id])
);
CREATE INDEX [IX_permit_suspensions_permit_id_suspended_at] ON [permit_suspensions] ([permit_id], [suspended_at]);

-- permit_workers [historical]
CREATE TABLE [permit_workers] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [assigned_role] nvarchar(30) NOT NULL DEFAULT N'WORKER',
    [attendance_status] nvarchar(30) NOT NULL DEFAULT N'EXPECTED',
    [briefing_acknowledged] bit NOT NULL DEFAULT 0,
    [briefing_acknowledged_at] datetime2(3) NULL,
    [briefing_review_cycle] int NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [permit_id] char(36) NOT NULL,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [worker_id] char(36) NOT NULL,
    CONSTRAINT [PK_permit_workers] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_permit_workers_permit_id_worker_id] UNIQUE ([permit_id], [worker_id]),
    CONSTRAINT [FK_permit_workers_permit_id_permits] FOREIGN KEY ([permit_id]) REFERENCES [permits] ([id]),
    CONSTRAINT [FK_permit_workers_worker_id_users] FOREIGN KEY ([worker_id]) REFERENCES [users] ([id])
);

-- risk_assessments [historical]
CREATE TABLE [risk_assessments] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [cause] nvarchar(1000) NULL,
    [consequence] nvarchar(1000) NULL,
    [control_measures] nvarchar(max) NOT NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [created_by_id] char(36) NOT NULL,
    [hazard_description] nvarchar(500) NOT NULL,
    [hazard_id] char(36) NULL,
    [likelihood] int NOT NULL,
    [organization_id] char(36) NOT NULL,
    [permit_id] char(36) NOT NULL,
    [residual_likelihood] int NOT NULL,
    [residual_risk_level] nvarchar(30) NOT NULL,
    [residual_risk_score] int NOT NULL,
    [residual_severity] int NOT NULL,
    [responsible_person_id] char(36) NULL,
    [review_status] nvarchar(30) NOT NULL DEFAULT N'PENDING',
    [reviewed_at] datetime2(3) NULL,
    [reviewed_by_id] char(36) NULL,
    [risk_level] nvarchar(30) NOT NULL,
    [risk_matrix_id] char(36) NOT NULL,
    [risk_score] int NOT NULL,
    [severity] int NOT NULL,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [source] nvarchar(20) NOT NULL DEFAULT N'WORKER' /* proposed */,
    [task_hazard_id] char(36) NULL /* proposed */,
    CONSTRAINT [PK_risk_assessments] PRIMARY KEY ([id]),
    CONSTRAINT [CK_risk_assessments_source] CHECK ([source] IN (N'BASELINE', N'WORKER')),
    CONSTRAINT [FK_risk_assessments_hazard_id_hazards] FOREIGN KEY ([hazard_id]) REFERENCES [hazards] ([id]),
    CONSTRAINT [FK_risk_assessments_permit_id_permits] FOREIGN KEY ([permit_id]) REFERENCES [permits] ([id]),
    CONSTRAINT [FK_risk_assessments_risk_matrix_id_risk_matrices] FOREIGN KEY ([risk_matrix_id]) REFERENCES [risk_matrices] ([id]),
    CONSTRAINT [FK_risk_assessments_created_by_id_users] FOREIGN KEY ([created_by_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_risk_assessments_responsible_person_id_users] FOREIGN KEY ([responsible_person_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_risk_assessments_reviewed_by_id_users] FOREIGN KEY ([reviewed_by_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_risk_assessments_task_hazard_id_task_hazards] FOREIGN KEY ([task_hazard_id]) REFERENCES [task_hazards] ([id])
);

-- risk_register_entries [historical]
CREATE TABLE [risk_register_entries] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [controls] nvarchar(max) NOT NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [likelihood] int NOT NULL,
    [organization_id] char(36) NOT NULL,
    [owner_user_id] char(36) NOT NULL,
    [permit_id] char(36) NULL,
    [residual_likelihood] int NOT NULL,
    [risk_matrix_id] char(36) NOT NULL,
    [severity] int NOT NULL,
    [site_id] char(36) NOT NULL,
    [status] nvarchar(30) NOT NULL DEFAULT N'OPEN',
    [title] nvarchar(160) NOT NULL,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [version] int NOT NULL DEFAULT 1,
    [work_area_id] char(36) NULL,
    CONSTRAINT [PK_risk_register_entries] PRIMARY KEY ([id]),
    CONSTRAINT [FK_risk_register_entries_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_risk_register_entries_permit_id_permits] FOREIGN KEY ([permit_id]) REFERENCES [permits] ([id]),
    CONSTRAINT [FK_risk_register_entries_risk_matrix_id_risk_matrices] FOREIGN KEY ([risk_matrix_id]) REFERENCES [risk_matrices] ([id]),
    CONSTRAINT [FK_risk_register_entries_site_id_sites] FOREIGN KEY ([site_id]) REFERENCES [sites] ([id]),
    CONSTRAINT [FK_risk_register_entries_owner_user_id_users] FOREIGN KEY ([owner_user_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_risk_register_entries_work_area_id_work_areas] FOREIGN KEY ([work_area_id]) REFERENCES [work_areas] ([id])
);
CREATE INDEX [IX_risk_register_entries_organization_id_site_id_status] ON [risk_register_entries] ([organization_id], [site_id], [status]);
CREATE INDEX [IX_risk_register_entries_permit_id_status] ON [risk_register_entries] ([permit_id], [status]);

-- simops_conflicts [historical]
CREATE TABLE [simops_conflicts] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [detection_basis] nvarchar(40) NOT NULL,
    [location_reference] nvarchar(300) NULL,
    [organization_id] char(36) NOT NULL,
    [permit_a_id] char(36) NOT NULL,
    [permit_b_id] char(36) NOT NULL,
    [reported_by_id] char(36) NULL,
    [resolution_evidence] nvarchar(max) NULL,
    [reviewed_at] datetime2(3) NULL,
    [reviewed_by_id] char(36) NULL,
    [site_id] char(36) NOT NULL,
    [status] nvarchar(30) NOT NULL DEFAULT N'OPEN',
    [title] nvarchar(160) NOT NULL,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [version] int NOT NULL DEFAULT 1,
    [work_area_id] char(36) NULL,
    CONSTRAINT [PK_simops_conflicts] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_simops_conflicts_organization_id_permit_a_id_permit_b_id] UNIQUE ([organization_id], [permit_a_id], [permit_b_id]),
    CONSTRAINT [FK_simops_conflicts_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_simops_conflicts_permit_a_id_permits] FOREIGN KEY ([permit_a_id]) REFERENCES [permits] ([id]),
    CONSTRAINT [FK_simops_conflicts_permit_b_id_permits] FOREIGN KEY ([permit_b_id]) REFERENCES [permits] ([id]),
    CONSTRAINT [FK_simops_conflicts_site_id_sites] FOREIGN KEY ([site_id]) REFERENCES [sites] ([id]),
    CONSTRAINT [FK_simops_conflicts_reported_by_id_users] FOREIGN KEY ([reported_by_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_simops_conflicts_reviewed_by_id_users] FOREIGN KEY ([reviewed_by_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_simops_conflicts_work_area_id_work_areas] FOREIGN KEY ([work_area_id]) REFERENCES [work_areas] ([id])
);
CREATE INDEX [IX_simops_conflicts_organization_id_site_id_status] ON [simops_conflicts] ([organization_id], [site_id], [status]);
CREATE INDEX [IX_simops_conflicts_permit_a_id_status] ON [simops_conflicts] ([permit_a_id], [status]);
CREATE INDEX [IX_simops_conflicts_permit_b_id_status] ON [simops_conflicts] ([permit_b_id], [status]);

-- inspection_findings [historical]
CREATE TABLE [inspection_findings] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [description] nvarchar(max) NOT NULL,
    [inspection_id] char(36) NOT NULL,
    [severity] nvarchar(30) NOT NULL,
    CONSTRAINT [PK_inspection_findings] PRIMARY KEY ([id]),
    CONSTRAINT [FK_inspection_findings_inspection_id_inspections] FOREIGN KEY ([inspection_id]) REFERENCES [inspections] ([id])
);

-- permit_approvals [historical]
CREATE TABLE [permit_approvals] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [assigned_reviewer_id] char(36) NULL,
    [comments] nvarchar(max) NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [decided_at] datetime2(3) NULL,
    [decided_by_id] char(36) NULL,
    [decision] nvarchar(30) NOT NULL DEFAULT N'PENDING',
    [permit_id] char(36) NOT NULL,
    [rejection_reason] nvarchar(max) NULL,
    [required_role_id] char(36) NOT NULL,
    [review_cycle] int NOT NULL,
    [review_cycle_record_id] char(36) NULL,
    [reviewed_permit_version] int NULL,
    [step_name] nvarchar(120) NOT NULL,
    [step_order] int NOT NULL,
    CONSTRAINT [PK_permit_approvals] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_permit_approvals_permit_id_review_cycle_step_order] UNIQUE ([permit_id], [review_cycle], [step_order]),
    CONSTRAINT [FK_permit_approvals_review_cycle_record_id_permit_review_cycles] FOREIGN KEY ([review_cycle_record_id]) REFERENCES [permit_review_cycles] ([id]),
    CONSTRAINT [FK_permit_approvals_permit_id_permits] FOREIGN KEY ([permit_id]) REFERENCES [permits] ([id]),
    CONSTRAINT [FK_permit_approvals_required_role_id_roles] FOREIGN KEY ([required_role_id]) REFERENCES [roles] ([id]),
    CONSTRAINT [FK_permit_approvals_assigned_reviewer_id_users] FOREIGN KEY ([assigned_reviewer_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_permit_approvals_decided_by_id_users] FOREIGN KEY ([decided_by_id]) REFERENCES [users] ([id])
);

-- permit_resume_requests [historical]
CREATE TABLE [permit_resume_requests] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [decided_at] datetime2(3) NULL,
    [decided_by_id] char(36) NULL,
    [decision_evidence] nvarchar(max) NULL,
    [organization_id] char(36) NOT NULL,
    [permit_id] char(36) NOT NULL,
    [reason] nvarchar(1000) NOT NULL,
    [requested_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [requested_by_id] char(36) NOT NULL,
    [reviewed_permit_version] int NULL,
    [status] nvarchar(30) NOT NULL DEFAULT N'PENDING',
    [suspension_id] char(36) NOT NULL,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [version] int NOT NULL DEFAULT 1,
    CONSTRAINT [PK_permit_resume_requests] PRIMARY KEY ([id]),
    CONSTRAINT [FK_permit_resume_requests_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_permit_resume_requests_suspension_id_permit_suspensions] FOREIGN KEY ([suspension_id]) REFERENCES [permit_suspensions] ([id]),
    CONSTRAINT [FK_permit_resume_requests_permit_id_permits] FOREIGN KEY ([permit_id]) REFERENCES [permits] ([id]),
    CONSTRAINT [FK_permit_resume_requests_decided_by_id_users] FOREIGN KEY ([decided_by_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_permit_resume_requests_requested_by_id_users] FOREIGN KEY ([requested_by_id]) REFERENCES [users] ([id])
);
CREATE INDEX [IX_permit_resume_requests_organization_id_status_requested_at] ON [permit_resume_requests] ([organization_id], [status], [requested_at]);

-- stop_work_cases [historical]
CREATE TABLE [stop_work_cases] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [closed_at] datetime2(3) NULL,
    [closed_by_id] char(36) NULL,
    [closure_evidence] nvarchar(max) NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [location_reference] nvarchar(300) NULL,
    [organization_id] char(36) NOT NULL,
    [permit_id] char(36) NOT NULL,
    [reported_by_id] char(36) NOT NULL,
    [resumption_conditions] nvarchar(max) NULL,
    [reviewer_id] char(36) NULL,
    [status] nvarchar(30) NOT NULL DEFAULT N'OPEN',
    [suspension_id] char(36) NULL,
    [title] nvarchar(160) NOT NULL,
    [unsafe_condition] nvarchar(max) NOT NULL,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [version] int NOT NULL DEFAULT 1,
    CONSTRAINT [PK_stop_work_cases] PRIMARY KEY ([id]),
    CONSTRAINT [FK_stop_work_cases_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_stop_work_cases_suspension_id_permit_suspensions] FOREIGN KEY ([suspension_id]) REFERENCES [permit_suspensions] ([id]),
    CONSTRAINT [FK_stop_work_cases_permit_id_permits] FOREIGN KEY ([permit_id]) REFERENCES [permits] ([id]),
    CONSTRAINT [FK_stop_work_cases_closed_by_id_users] FOREIGN KEY ([closed_by_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_stop_work_cases_reported_by_id_users] FOREIGN KEY ([reported_by_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_stop_work_cases_reviewer_id_users] FOREIGN KEY ([reviewer_id]) REFERENCES [users] ([id])
);
CREATE INDEX [IX_stop_work_cases_organization_id_permit_id_status] ON [stop_work_cases] ([organization_id], [permit_id], [status]);

-- permit_completion_reports [proposed]
CREATE TABLE [permit_completion_reports] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [organization_id] char(36) NOT NULL,
    [permit_id] char(36) NOT NULL,
    [revision] int NOT NULL DEFAULT 1,
    [status] nvarchar(20) NOT NULL DEFAULT N'SUBMITTED',
    [work_completed] nvarchar(10) NOT NULL,
    [unplanned_hazard_description] nvarchar(1000) NULL,
    [incident_level] nvarchar(20) NOT NULL DEFAULT N'NONE',
    [incident_id] char(36) NULL,
    [site_left_safe] bit NOT NULL,
    [notes] nvarchar(500) NULL /* proposed */,
    [submitted_by_id] char(36) NOT NULL,
    [submitted_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [reviewed_by_id] char(36) NULL,
    [review_decision] nvarchar(20) NULL,
    [review_comment] nvarchar(500) NULL,
    [reviewed_at] datetime2(3) NULL,
    CONSTRAINT [PK_permit_completion_reports] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_permit_completion_reports_permit_id_revision] UNIQUE ([permit_id], [revision]),
    CONSTRAINT [CK_permit_completion_reports_status] CHECK ([status] IN (N'SUBMITTED', N'RETURNED', N'ACKNOWLEDGED')),
    CONSTRAINT [CK_permit_completion_reports_work_completed] CHECK ([work_completed] IN (N'YES', N'PARTIAL')),
    CONSTRAINT [CK_permit_completion_reports_incident_level] CHECK ([incident_level] IN (N'NONE', N'NEAR_MISS', N'INCIDENT')),
    CONSTRAINT [CK_permit_completion_reports_review_decision] CHECK ([review_decision] IN (N'ACKNOWLEDGE', N'RETURN')),
    CONSTRAINT [CK_permit_completion_reports_review] CHECK (([review_decision] IS NULL AND [reviewed_by_id] IS NULL AND [reviewed_at] IS NULL) OR ([review_decision] IS NOT NULL AND [reviewed_by_id] IS NOT NULL AND [reviewed_at] IS NOT NULL)),
    CONSTRAINT [CK_permit_completion_reports_return_reason] CHECK ([review_decision] IS NULL OR [review_decision] = N'ACKNOWLEDGE' OR LEN(ISNULL([review_comment], N'')) >= 5),
    CONSTRAINT [FK_permit_completion_reports_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_permit_completion_reports_permit_id_permits] FOREIGN KEY ([permit_id]) REFERENCES [permits] ([id]),
    CONSTRAINT [FK_permit_completion_reports_incident_id_incidents] FOREIGN KEY ([incident_id]) REFERENCES [incidents] ([id]),
    CONSTRAINT [FK_permit_completion_reports_submitted_by_id_users] FOREIGN KEY ([submitted_by_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_permit_completion_reports_reviewed_by_id_users] FOREIGN KEY ([reviewed_by_id]) REFERENCES [users] ([id])
);
CREATE INDEX [IX_permit_completion_reports_organization_id_status] ON [permit_completion_reports] ([organization_id], [status]);

-- corrective_actions [historical]
CREATE TABLE [corrective_actions] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [completed_at] datetime2(3) NULL,
    [completed_by_id] char(36) NULL,
    [completion_notes] nvarchar(max) NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [description] nvarchar(max) NOT NULL,
    [due_date] date NOT NULL,
    [due_reminder_sent_at] datetime2(3) NULL,
    [incident_id] char(36) NULL,
    [inspection_finding_id] char(36) NULL,
    [mandatory] bit NOT NULL DEFAULT 1,
    [organization_id] char(36) NOT NULL,
    [responsible_person_id] char(36) NOT NULL,
    [severity] nvarchar(30) NOT NULL,
    [site_id] char(36) NULL,
    [source_type] nvarchar(30) NULL,
    [standard_reference] nvarchar(300) NULL,
    [status] nvarchar(30) NOT NULL DEFAULT N'OPEN',
    [title] nvarchar(160) NULL,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [verification_cycle] int NOT NULL DEFAULT 1,
    [version] int NOT NULL DEFAULT 1,
    CONSTRAINT [PK_corrective_actions] PRIMARY KEY ([id]),
    CONSTRAINT [FK_corrective_actions_incident_id_incidents] FOREIGN KEY ([incident_id]) REFERENCES [incidents] ([id]),
    CONSTRAINT [FK_corrective_actions_inspection_finding_id_inspection_findings] FOREIGN KEY ([inspection_finding_id]) REFERENCES [inspection_findings] ([id]),
    CONSTRAINT [FK_corrective_actions_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_corrective_actions_site_id_sites] FOREIGN KEY ([site_id]) REFERENCES [sites] ([id]),
    CONSTRAINT [FK_corrective_actions_completed_by_id_users] FOREIGN KEY ([completed_by_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_corrective_actions_responsible_person_id_users] FOREIGN KEY ([responsible_person_id]) REFERENCES [users] ([id])
);
CREATE INDEX [IX_corrective_actions_organization_id_site_id_status_due_date] ON [corrective_actions] ([organization_id], [site_id], [status], [due_date]);
CREATE INDEX [IX_corrective_actions_organization_id_status_due_date] ON [corrective_actions] ([organization_id], [status], [due_date]);
CREATE INDEX [IX_corrective_actions_responsible_person_id_status] ON [corrective_actions] ([responsible_person_id], [status]);

-- permit_completion_report_hazards [proposed]
CREATE TABLE [permit_completion_report_hazards] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [report_id] char(36) NOT NULL,
    [risk_assessment_id] char(36) NULL,
    [hazard_description] nvarchar(500) NOT NULL,
    [controls_worked] nvarchar(10) NOT NULL,
    [comment] nvarchar(500) NULL,
    CONSTRAINT [PK_permit_completion_report_hazards] PRIMARY KEY ([id]),
    CONSTRAINT [CK_permit_completion_report_hazards_controls_worked] CHECK ([controls_worked] IN (N'YES', N'PARTLY', N'NO')),
    CONSTRAINT [CK_permit_completion_report_hazards_comment] CHECK ([controls_worked] = N'YES' OR LEN(ISNULL([comment], N'')) >= 5),
    CONSTRAINT [FK_permit_completion_report_hazards_report_id_permit_completion_reports] FOREIGN KEY ([report_id]) REFERENCES [permit_completion_reports] ([id]),
    CONSTRAINT [FK_permit_completion_report_hazards_risk_assessment_id_risk_assessments] FOREIGN KEY ([risk_assessment_id]) REFERENCES [risk_assessments] ([id])
);
CREATE INDEX [IX_permit_completion_report_hazards_report_id] ON [permit_completion_report_hazards] ([report_id]);

-- corrective_action_verifications [historical]
CREATE TABLE [corrective_action_verifications] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [corrective_action_id] char(36) NOT NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [decided_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [decision] nvarchar(30) NOT NULL,
    [evidence] nvarchar(max) NOT NULL,
    [organization_id] char(36) NOT NULL,
    [reviewed_action_version] int NOT NULL,
    [reviewer_id] char(36) NOT NULL,
    [verification_cycle] int NOT NULL,
    CONSTRAINT [PK_corrective_action_verifications] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_corrective_action_verifications_corrective_action_id_verification_cycle] UNIQUE ([corrective_action_id], [verification_cycle]),
    CONSTRAINT [FK_corrective_action_verifications_corrective_action_id_corrective_actions] FOREIGN KEY ([corrective_action_id]) REFERENCES [corrective_actions] ([id]),
    CONSTRAINT [FK_corrective_action_verifications_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_corrective_action_verifications_reviewer_id_users] FOREIGN KEY ([reviewer_id]) REFERENCES [users] ([id])
);
CREATE INDEX [IX_corrective_action_verifications_reviewer_id_decided_at] ON [corrective_action_verifications] ([reviewer_id], [decided_at]);

-- notifications [historical]
CREATE TABLE [notifications] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [corrective_action_id] char(36) NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [incident_id] char(36) NULL,
    [message] nvarchar(1000) NOT NULL,
    [organization_id] char(36) NOT NULL,
    [permit_id] char(36) NULL,
    [read_at] datetime2(3) NULL,
    [recipient_id] char(36) NOT NULL,
    [title] nvarchar(160) NOT NULL,
    [type] nvarchar(30) NOT NULL,
    CONSTRAINT [PK_notifications] PRIMARY KEY ([id]),
    CONSTRAINT [FK_notifications_corrective_action_id_corrective_actions] FOREIGN KEY ([corrective_action_id]) REFERENCES [corrective_actions] ([id]),
    CONSTRAINT [FK_notifications_incident_id_incidents] FOREIGN KEY ([incident_id]) REFERENCES [incidents] ([id]),
    CONSTRAINT [FK_notifications_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_notifications_permit_id_permits] FOREIGN KEY ([permit_id]) REFERENCES [permits] ([id]),
    CONSTRAINT [FK_notifications_recipient_id_users] FOREIGN KEY ([recipient_id]) REFERENCES [users] ([id])
);
CREATE INDEX [IX_notifications_organization_id_created_at] ON [notifications] ([organization_id], [created_at]);
CREATE INDEX [IX_notifications_recipient_id_read_at_created_at] ON [notifications] ([recipient_id], [read_at], [created_at]);

-- attachments [historical]
CREATE TABLE [attachments] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [action_verification_id] char(36) NULL,
    [checklist_response_id] char(36) NULL,
    [contractor_id] char(36) NULL,
    [corrective_action_id] char(36) NULL,
    [deleted_at] datetime2(3) NULL,
    [document_type] nvarchar(30) NOT NULL,
    [file_size_bytes] bigint NOT NULL,
    [incident_id] char(36) NULL,
    [inspection_id] char(36) NULL,
    [isolation_id] char(36) NULL,
    [mime_type] nvarchar(100) NOT NULL,
    [organization_id] char(36) NOT NULL,
    [original_filename] nvarchar(255) NOT NULL,
    [permit_id] char(36) NULL,
    [resume_request_id] char(36) NULL,
    [risk_assessment_id] char(36) NULL,
    [safety_gate_id] char(36) NULL,
    [safety_passport_id] char(36) NULL,
    [sha256] nchar(64) NOT NULL,
    [stop_work_case_id] char(36) NULL,
    [storage_key] nvarchar(500) NOT NULL,
    [upload_state] nvarchar(30) NOT NULL DEFAULT N'AVAILABLE',
    [uploaded_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [uploaded_by_id] char(36) NOT NULL,
    [user_id] char(36) NULL,
    CONSTRAINT [PK_attachments] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_attachments_storage_key] UNIQUE ([storage_key]),
    CONSTRAINT [FK_attachments_contractor_id_contractors] FOREIGN KEY ([contractor_id]) REFERENCES [contractors] ([id]),
    CONSTRAINT [FK_attachments_action_verification_id_corrective_action_verifications] FOREIGN KEY ([action_verification_id]) REFERENCES [corrective_action_verifications] ([id]),
    CONSTRAINT [FK_attachments_corrective_action_id_corrective_actions] FOREIGN KEY ([corrective_action_id]) REFERENCES [corrective_actions] ([id]),
    CONSTRAINT [FK_attachments_incident_id_incidents] FOREIGN KEY ([incident_id]) REFERENCES [incidents] ([id]),
    CONSTRAINT [FK_attachments_inspection_id_inspections] FOREIGN KEY ([inspection_id]) REFERENCES [inspections] ([id]),
    CONSTRAINT [FK_attachments_organization_id_organizations] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_attachments_checklist_response_id_permit_checklist_responses] FOREIGN KEY ([checklist_response_id]) REFERENCES [permit_checklist_responses] ([id]),
    CONSTRAINT [FK_attachments_isolation_id_permit_isolations] FOREIGN KEY ([isolation_id]) REFERENCES [permit_isolations] ([id]),
    CONSTRAINT [FK_attachments_resume_request_id_permit_resume_requests] FOREIGN KEY ([resume_request_id]) REFERENCES [permit_resume_requests] ([id]),
    CONSTRAINT [FK_attachments_safety_gate_id_permit_safety_gates] FOREIGN KEY ([safety_gate_id]) REFERENCES [permit_safety_gates] ([id]),
    CONSTRAINT [FK_attachments_permit_id_permits] FOREIGN KEY ([permit_id]) REFERENCES [permits] ([id]),
    CONSTRAINT [FK_attachments_risk_assessment_id_risk_assessments] FOREIGN KEY ([risk_assessment_id]) REFERENCES [risk_assessments] ([id]),
    CONSTRAINT [FK_attachments_safety_passport_id_safety_passports] FOREIGN KEY ([safety_passport_id]) REFERENCES [safety_passports] ([id]),
    CONSTRAINT [FK_attachments_stop_work_case_id_stop_work_cases] FOREIGN KEY ([stop_work_case_id]) REFERENCES [stop_work_cases] ([id]),
    CONSTRAINT [FK_attachments_uploaded_by_id_users] FOREIGN KEY ([uploaded_by_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_attachments_user_id_users] FOREIGN KEY ([user_id]) REFERENCES [users] ([id])
);
CREATE INDEX [IX_attachments_organization_id_uploaded_at] ON [attachments] ([organization_id], [uploaded_at]);
