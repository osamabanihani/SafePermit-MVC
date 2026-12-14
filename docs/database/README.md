# SafePermit database design — historical reference model

> **Current application (2026-11-23).** SafePermit is now server-backed. The current EF model is documented in [ef-model-inventory.html](ef-model-inventory.html) and [ef-erd.html](ef-erd.html): **84 tables, 925 columns, 218 foreign-key relationships**, verified from model metadata without SQL access. These counts describe the latest model, not which migrations are installed on a particular database. The 79-table reference below is historical/proposed documentation and its DDL must not be applied as an installation step. See the [current handoff](../deployment/FINAL-HANDOFF.ar.md).

SQL Server (T-SQL) reference model: **79 tables, 880 columns, 207 relationships, 9 groups.**

This file is generated from [`database-data.js`](database-data.js), the single source of truth. The interactive version (ER diagram, schema diagram, tables explorer, SQL, rules) is [`database.html`](database.html); open it through a local web server. The SQL is in [`database.sql`](database.sql).

> **Historical status.** This section describes documentation and reference DDL from the browser-prototype stage. Its claim of browser-only storage applied to that earlier stage; it does not describe the current server-backed application. The reference SQL is not an operational migration script.

## Contents

1. [Where each table comes from](#1-where-each-table-comes-from)
2. [ERD: overview of all relationships](#2-erd-overview)
3. [ERD and schema by group](#3-erd-and-schema-by-group)
4. [Tables](#4-tables)
5. [Relations](#5-relations)
6. [Files in this folder](#6-files-in-this-folder)

## 1. Where each table comes from

| Label | Meaning | Tables |
|---|---|---|
| Browser prototype + historical database | The prototype stores this data today and the historical database already has the table. | 32 |
| Historical database only | In the historical dictionary; the browser prototype does not use it yet. | 26 |
| Proposed table, stored by the browser prototype | Not in the historical database. The frontend keeps this data in the browser and a backend needs a table for it. | 21 |

- **Baseline:** one company per installation, SQL Server, ASP.NET Core MVC with EF Core and ASP.NET Identity.
- **Platform Owner:** the commercial tables (group *Platform Owner (commercial)*) are a separate boundary. No foreign key links them to company tables; where they are deployed is an open decision.
- Columns marked **new** in the tables below are part of the backend proposal and do not exist in the historical database.

## 2. ERD overview

Relationships between all tables (crow's-foot notation). Attributes are omitted here; see section 3. If your viewer cannot render a diagram this large, use `database.html`.

```mermaid
erDiagram
    AspNetUserClaims }o--|| users : "belongs to"
    AspNetUserLogins }o--|| users : "belongs to"
    AspNetUserTokens }o--|| users : "belongs to"
    attachments }o--o| contractors : "refers to"
    attachments }o--o| corrective_action_verifications : "action verification"
    attachments }o--o| corrective_actions : "refers to"
    attachments }o--o| incidents : "refers to"
    attachments }o--o| inspections : "refers to"
    attachments }o--|| organizations : "belongs to"
    attachments }o--o| permit_checklist_responses : "checklist response"
    attachments }o--o| permit_isolations : "isolation"
    attachments }o--o| permit_resume_requests : "resume request"
    attachments }o--o| permit_safety_gates : "safety gate"
    attachments }o--o| permits : "for permit"
    attachments }o--o| risk_assessments : "refers to"
    attachments }o--o| safety_passports : "refers to"
    attachments }o--o| stop_work_cases : "stop work case"
    attachments }o--|| users : "uploaded by"
    attachments }o--o| users : "belongs to"
    audit_logs }o--o| organizations : "belongs to"
    audit_logs }o--o| users : "actor user"
    checklist_template_items }o--|| checklist_templates : "part of"
    checklist_templates }o--|| organizations : "belongs to"
    checklist_templates }o--|| permit_types : "refers to"
    contact_messages }o--o| organizations : "belongs to"
    contact_messages }o--o| users : "read by"
    contact_messages }o--o| users : "submitted by"
    contractors }o--|| organizations : "belongs to"
    contractors }o--o| users : "approved by"
    corrective_action_verifications }o--|| corrective_actions : "part of"
    corrective_action_verifications }o--|| organizations : "belongs to"
    corrective_action_verifications }o--|| users : "reviewer"
    corrective_actions }o--o| incidents : "refers to"
    corrective_actions }o--o| inspection_findings : "refers to"
    corrective_actions }o--|| organizations : "belongs to"
    corrective_actions }o--o| sites : "located at"
    corrective_actions }o--o| users : "completed by"
    corrective_actions }o--|| users : "responsible person"
    email_change_deliveries |o--|| email_change_verifications : "verification"
    email_change_requests }o--|| users : "belongs to"
    email_change_verifications }o--|| email_change_requests : "request"
    hazard_categories }o--|| organizations : "belongs to"
    hazards }o--|| hazard_categories : "category"
    hazards }o--|| organizations : "belongs to"
    idempotency_requests }o--o| email_change_requests : "refers to"
    idempotency_requests }o--|| users : "actor user"
    incidents }o--|| organizations : "belongs to"
    incidents }o--o| permits : "for permit"
    incidents }o--|| sites : "located at"
    incidents }o--o| users : "closed by"
    incidents }o--o| users : "investigation lead"
    incidents }o--|| users : "reported by"
    incidents }o--o| work_areas : "located at"
    inspection_findings }o--|| inspections : "part of"
    inspections }o--|| organizations : "belongs to"
    inspections }o--o| permits : "for permit"
    inspections }o--|| sites : "located at"
    inspections }o--|| users : "inspector"
    inspections }o--o| work_areas : "located at"
    membership_roles }o--|| organization_memberships : "membership"
    membership_roles }o--|| roles : "refers to"
    membership_roles }o--o| sites : "located at"
    membership_roles }o--o| users : "granted by"
    notifications }o--o| corrective_actions : "refers to"
    notifications }o--o| incidents : "refers to"
    notifications }o--|| organizations : "belongs to"
    notifications }o--o| permits : "for permit"
    notifications }o--|| users : "recipient"
    organization_memberships }o--o| contractors : "refers to"
    organization_memberships }o--|| organizations : "belongs to"
    organization_memberships }o--|| users : "belongs to"
    permit_approvals }o--o| permit_review_cycles : "review cycle record"
    permit_approvals }o--|| permits : "part of"
    permit_approvals }o--|| roles : "required role"
    permit_approvals }o--o| users : "assigned reviewer"
    permit_approvals }o--o| users : "decided by"
    permit_checklist_responses }o--|| checklist_template_items : "template item"
    permit_checklist_responses }o--|| permits : "part of"
    permit_checklist_responses }o--o| users : "completed by"
    permit_extensions }o--|| permits : "part of"
    permit_extensions }o--o| users : "decided by"
    permit_extensions }o--|| users : "requested by"
    permit_isolations }o--|| organizations : "belongs to"
    permit_isolations }o--|| permits : "part of"
    permit_isolations }o--o| users : "verified by"
    permit_isolations }o--o| users : "verifier"
    permit_number_sequences |o--|| organizations : "belongs to"
    permit_passports }o--|| organizations : "belongs to"
    permit_passports }o--|| permits : "part of"
    permit_passports }o--|| safety_passports : "passport"
    permit_passports }o--|| sites : "located at"
    permit_passports }o--|| users : "linked by"
    permit_resume_requests }o--|| organizations : "belongs to"
    permit_resume_requests }o--|| permit_suspensions : "suspension"
    permit_resume_requests }o--|| permits : "part of"
    permit_resume_requests }o--o| users : "decided by"
    permit_resume_requests }o--|| users : "requested by"
    permit_review_cycles }o--|| organizations : "belongs to"
    permit_review_cycles }o--|| permits : "part of"
    permit_review_cycles }o--|| users : "started by"
    permit_revisions }o--|| permits : "part of"
    permit_revisions }o--o| users : "approved by"
    permit_revisions }o--|| users : "changed by"
    permit_safety_gates }o--|| organizations : "belongs to"
    permit_safety_gates }o--|| permits : "part of"
    permit_safety_gates }o--o| users : "reviewer"
    permit_safety_gates }o--o| users : "verified by"
    permit_suspensions }o--|| permits : "part of"
    permit_suspensions }o--o| users : "resume requested by"
    permit_suspensions }o--o| users : "resumed by"
    permit_suspensions }o--|| users : "suspended by"
    permit_type_approval_steps }o--|| permit_types : "part of"
    permit_type_approval_steps }o--|| roles : "required role"
    permit_types }o--|| organizations : "belongs to"
    permit_types }o--o| risk_matrices : "risk matrix"
    permit_workers }o--|| permits : "part of"
    permit_workers }o--|| users : "worker"
    permits }o--o| checklist_templates : "refers to"
    permits }o--o| contractors : "refers to"
    permits }o--|| organizations : "belongs to"
    permits }o--|| permit_types : "refers to"
    permits }o--|| sites : "located at"
    permits }o--o| users : "closed by"
    permits }o--o| users : "issued by"
    permits }o--|| users : "requested by"
    permits }o--o| users : "supervisor"
    permits }o--|| work_areas : "located at"
    risk_assessments }o--o| hazards : "refers to"
    risk_assessments }o--|| permits : "for permit"
    risk_assessments }o--|| risk_matrices : "risk matrix"
    risk_assessments }o--|| users : "created by"
    risk_assessments }o--o| users : "responsible person"
    risk_assessments }o--o| users : "reviewed by"
    risk_indicators }o--|| organizations : "belongs to"
    risk_indicators }o--|| sites : "located at"
    risk_indicators }o--|| users : "analyst"
    risk_matrices }o--|| organizations : "belongs to"
    risk_matrix_bands }o--|| risk_matrices : "matrix"
    risk_register_entries }o--|| organizations : "belongs to"
    risk_register_entries }o--o| permits : "for permit"
    risk_register_entries }o--|| risk_matrices : "risk matrix"
    risk_register_entries }o--|| sites : "located at"
    risk_register_entries }o--|| users : "owner user"
    risk_register_entries }o--o| work_areas : "located at"
    role_permissions }o--|| permissions : "refers to"
    role_permissions }o--|| roles : "part of"
    safety_passports }o--|| organizations : "belongs to"
    safety_passports }o--|| sites : "located at"
    safety_passports }o--|| users : "subject user"
    safety_passports }o--o| users : "verified by"
    sessions }o--|| users : "belongs to"
    simops_conflicts }o--|| organizations : "belongs to"
    simops_conflicts }o--|| permits : "permit a"
    simops_conflicts }o--|| permits : "permit b"
    simops_conflicts }o--|| sites : "located at"
    simops_conflicts }o--o| users : "reported by"
    simops_conflicts }o--o| users : "reviewed by"
    simops_conflicts }o--o| work_areas : "located at"
    sites }o--|| organizations : "belongs to"
    stop_work_cases }o--|| organizations : "belongs to"
    stop_work_cases }o--o| permit_suspensions : "suspension"
    stop_work_cases }o--|| permits : "for permit"
    stop_work_cases }o--o| users : "closed by"
    stop_work_cases }o--|| users : "reported by"
    stop_work_cases }o--o| users : "reviewer"
    user_roles }o--|| roles : "refers to"
    user_roles }o--o| users : "part of"
    user_roles }o--|| users : "part of"
    work_areas }o--|| organizations : "belongs to"
    work_areas }o--|| sites : "located at"
    work_areas }o--o| zones : "located at"
    zone_risk_observations }o--|| organizations : "belongs to"
    zone_risk_observations }o--|| sites : "located at"
    zone_risk_observations }o--|| users : "recorded by"
    zone_risk_observations }o--o| zones : "part of"
    zones }o--|| organizations : "belongs to"
    zones }o--|| sites : "located at"
    tasks }o--|| organizations : "belongs to"
    tasks }o--|| permit_types : "of type"
    tasks }o--|| sites : "at site"
    tasks }o--|| work_areas : "in area"
    tasks }o--|| users : "assigned by"
    task_workers }o--|| tasks : "names worker on"
    task_workers }o--|| users : "assigned worker"
    task_hazards }o--|| tasks : "plans hazard for"
    task_recommendations }o--|| tasks : "answers"
    task_recommendations }o--|| users : "decided by"
    permits }o--o| tasks : "prepared for"
    risk_assessments }o--o| task_hazards : "copied from"
    permit_completion_reports }o--|| organizations : "belongs to"
    permit_completion_reports }o--|| permits : "reports on"
    permit_completion_reports }o--o| incidents : "raised incident"
    permit_completion_reports }o--|| users : "submitted by"
    permit_completion_reports }o--o| users : "reviewed by"
    permit_completion_report_hazards }o--|| permit_completion_reports : "part of"
    permit_completion_report_hazards }o--o| risk_assessments : "about hazard"
    organization_settings |o--|| organizations : "configures"
    commercial_lead_events }o--|| commercial_requests : "follows up"
    commercial_customers |o--|| commercial_requests : "created from"
    quotations }o--|| commercial_customers : "offered to"
    agreements }o--|| commercial_customers : "signed by"
    agreements |o--|| quotations : "made from"
    invoices |o--|| agreements : "bills"
    payments |o--|| invoices : "settles"
    task_meetings |o--|| tasks : "has"
    task_meetings }o--|| users : "created by"
    payment_checkout_sessions }o--|| invoices : "pays through"
```

Notation: `||` exactly one, `|o` / `o|` zero or one, `}o` / `o{` zero or more.

## 3. ERD and schema by group

### 3.1 Organization & access (15 tables)

```mermaid
erDiagram
    AspNetUserClaims {
        int Id PK
        char UserId FK
    }
    AspNetUserLogins {
        nvarchar LoginProvider PK
        nvarchar ProviderKey PK
        char UserId FK
    }
    AspNetUserTokens {
        char UserId PK, FK
        nvarchar LoginProvider PK
        nvarchar Name PK
    }
    email_change_deliveries {
        char id PK
        char verification_id FK, UK
    }
    email_change_requests {
        char id PK
        char user_id FK
    }
    email_change_verifications {
        char id PK
        char request_id FK
        nchar token_hash UK
    }
    membership_roles {
        char id PK
        char granted_by_id FK
        char membership_id FK
        char role_id FK
        char site_id FK
    }
    organization_memberships {
        char id PK
        char contractor_id FK
        char organization_id FK
        char user_id FK
    }
    organizations {
        char id PK
        nvarchar slug UK
    }
    permissions {
        char id PK
        nvarchar key UK
    }
    role_permissions {
        char role_id PK, FK
        char permission_id PK, FK
    }
    roles {
        char id PK
        nvarchar key UK
    }
    sessions {
        char id PK
        nchar token_hash UK
        char user_id FK
    }
    user_roles {
        char user_id PK, FK
        char role_id PK, FK
        char granted_by_id FK
    }
    users {
        char id PK
        nvarchar email UK
    }
    AspNetUserClaims }o--|| users : "belongs to"
    AspNetUserLogins }o--|| users : "belongs to"
    AspNetUserTokens }o--|| users : "belongs to"
    email_change_deliveries |o--|| email_change_verifications : "verification"
    email_change_requests }o--|| users : "belongs to"
    email_change_verifications }o--|| email_change_requests : "request"
    membership_roles }o--|| organization_memberships : "membership"
    membership_roles }o--|| roles : "refers to"
    membership_roles }o--o| users : "granted by"
    organization_memberships }o--|| organizations : "belongs to"
    organization_memberships }o--|| users : "belongs to"
    role_permissions }o--|| permissions : "refers to"
    role_permissions }o--|| roles : "part of"
    sessions }o--|| users : "belongs to"
    user_roles }o--|| roles : "refers to"
    user_roles }o--o| users : "part of"
    user_roles }o--|| users : "part of"
```

Keys only (PK, FK, UK). Relationships drawn are the ones inside this group; links to other groups are listed per table below.

#### `AspNetUserClaims`

ASP.NET Identity: extra claims attached to a user. *(Historical DB only; 4 columns; key: Id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `Id` | `int` | no | PK |  |
| `ClaimType` | `nvarchar(max)` | yes |  |  |
| `ClaimValue` | `nvarchar(max)` | yes |  |  |
| `UserId` | `char(36)` | no | FK |  |

Points to: `users`  
Referenced by: nothing

#### `AspNetUserLogins`

ASP.NET Identity: external login providers linked to a user. *(Historical DB only; 4 columns; key: LoginProvider + ProviderKey)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `LoginProvider` | `nvarchar(450)` | no | PK |  |
| `ProviderKey` | `nvarchar(450)` | no | PK |  |
| `ProviderDisplayName` | `nvarchar(max)` | yes |  |  |
| `UserId` | `char(36)` | no | FK |  |

Points to: `users`  
Referenced by: nothing

#### `AspNetUserTokens`

ASP.NET Identity: stored tokens for a user. *(Historical DB only; 4 columns; key: UserId + LoginProvider + Name)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `UserId` | `char(36)` | no | PK, FK |  |
| `LoginProvider` | `nvarchar(450)` | no | PK |  |
| `Name` | `nvarchar(450)` | no | PK |  |
| `Value` | `nvarchar(max)` | yes |  |  |

Points to: `users`  
Referenced by: nothing

#### `email_change_deliveries`

Queue of verification emails to send, with retry and lease state. *(Historical DB only; 14 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `attempt_count` | `int` | no |  | `0` |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `encrypted_payload` | `varbinary(max)` | no |  |  |
| `encryption_key_id` | `nvarchar(200)` | no |  |  |
| `last_error_code` | `nvarchar(80)` | yes |  |  |
| `lease_until` | `datetime2(3)` | yes |  |  |
| `next_attempt_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `provider_message_id` | `nvarchar(200)` | yes |  |  |
| `recipient_email` | `nvarchar(254)` | no |  |  |
| `sent_at` | `datetime2(3)` | yes |  |  |
| `status` | `nvarchar(20)` | no |  | `N'PENDING'` |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `verification_id` | `char(36)` | no | FK, UQ |  |

Constraints: index (status, next_attempt_at, lease_until)

Points to: `email_change_verifications`  
Referenced by: nothing

#### `email_change_requests`

A user asking to change their sign-in email, with its status and expiry. *(Historical DB only; 9 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `cancelled_at` | `datetime2(3)` | yes |  |  |
| `completed_at` | `datetime2(3)` | yes |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `current_email` | `nvarchar(254)` | no |  |  |
| `expires_at` | `datetime2(3)` | no |  |  |
| `new_email` | `nvarchar(254)` | no |  |  |
| `status` | `nvarchar(30)` | no |  | `N'PENDING'` |
| `user_id` | `char(36)` | no | FK |  |

Constraints: index (status, expires_at) · index (user_id, status, created_at)

Points to: `users`  
Referenced by: `email_change_verifications`, `idempotency_requests`

#### `email_change_verifications`

One verification token per address (old and new) for an email change. *(Historical DB only; 7 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `address_role` | `nvarchar(20)` | no |  |  |
| `consumed_at` | `datetime2(3)` | yes |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `issued_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `request_id` | `char(36)` | no | FK |  |
| `token_hash` | `nchar(64)` | no | UQ |  |

Constraints: unique (request_id, address_role)

Points to: `email_change_requests`  
Referenced by: `email_change_deliveries`

#### `membership_roles`

Roles granted to a membership, optionally limited to one site. *(Historical DB only; 6 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `granted_by_id` | `char(36)` | yes | FK |  |
| `membership_id` | `char(36)` | no | FK |  |
| `role_id` | `char(36)` | no | FK |  |
| `site_id` | `char(36)` | yes | FK |  |

Points to: `organization_memberships`, `roles`, `sites`, `users`  
Referenced by: nothing

#### `organization_memberships`

A user belonging to the company, with employee number and optional contractor. *(Prototype + historical DB; 8 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `contractor_id` | `char(36)` | yes | FK |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `employee_number` | `nvarchar(60)` | yes |  |  |
| `organization_id` | `char(36)` | no | FK |  |
| `status` | `nvarchar(30)` | no |  | `N'ACTIVE'` |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `user_id` | `char(36)` | no | FK |  |

Constraints: unique (organization_id, user_id)

Points to: `contractors`, `organizations`, `users`  
Referenced by: `membership_roles`

#### `organizations`

The single company that owns this installation: legal name, address, time zone. *(Historical DB only; 18 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `address_line1` | `nvarchar(200)` | yes |  |  |
| `address_line2` | `nvarchar(200)` | yes |  |  |
| `city` | `nvarchar(120)` | yes |  |  |
| `country_code` | `nchar(2)` | yes |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `display_name` | `nvarchar(120)` | no |  |  |
| `email` | `nvarchar(254)` | yes |  |  |
| `industry` | `nvarchar(120)` | yes |  |  |
| `legal_name` | `nvarchar(200)` | no |  |  |
| `logo_url` | `nvarchar(500)` | yes |  |  |
| `phone` | `nvarchar(40)` | yes |  |  |
| `postal_code` | `nvarchar(20)` | yes |  |  |
| `region` | `nvarchar(120)` | yes |  |  |
| `slug` | `nvarchar(60)` | no | UQ |  |
| `status` | `nvarchar(30)` | no |  | `N'ACTIVE'` |
| `timezone` | `nvarchar(64)` | no |  | `N'UTC'` |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |

Points to: nothing  
Referenced by: `attachments`, `audit_logs`, `checklist_templates`, `contact_messages`, `contractors`, `corrective_action_verifications`, `corrective_actions`, `hazard_categories`, `hazards`, `incidents`, `inspections`, `notifications`, `organization_memberships`, `permit_isolations`, `permit_number_sequences`, `permit_passports`, `permit_resume_requests`, `permit_review_cycles`, `permit_safety_gates`, `permit_types`, `permits`, `risk_indicators`, `risk_matrices`, `risk_register_entries`, `safety_passports`, `simops_conflicts`, `sites`, `stop_work_cases`, `work_areas`, `zone_risk_observations`, `zones`, `tasks`, `permit_completion_reports`, `organization_settings`

#### `permissions`

Named permissions that roles can be granted. *(Historical DB only; 4 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `description` | `nvarchar(300)` | no |  |  |
| `key` | `nvarchar(80)` | no | UQ |  |

Points to: nothing  
Referenced by: `role_permissions`

#### `role_permissions`

Which permissions each role holds. *(Historical DB only; 2 columns; key: role_id + permission_id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `role_id` | `char(36)` | no | PK, FK |  |
| `permission_id` | `char(36)` | no | PK, FK |  |

Points to: `permissions`, `roles`  
Referenced by: nothing

#### `roles`

The role definitions (Worker, Supervisor, Safety Officer, Admin and the bootstrap system admin). *(Prototype + historical DB; 7 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `description` | `nvarchar(500)` | yes |  |  |
| `key` | `nvarchar(60)` | no | UQ | one of: `WORKER`, `SITE_SUPERVISOR`, `SAFETY_MANAGER`, `ORG_ADMIN`, `SYSTEM_ADMIN`, `PLATFORM_OWNER` |
| `name` | `nvarchar(120)` | no |  |  |
| `scope` | `nvarchar(30)` | no |  |  |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |

Points to: nothing  
Referenced by: `membership_roles`, `permit_approvals`, `permit_type_approval_steps`, `role_permissions`, `user_roles`

#### `sessions`

Server sessions: token hash, expiry and revocation per user. *(Historical DB only; 8 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `expires_at` | `datetime2(3)` | no |  |  |
| `ip_address` | `nvarchar(64)` | yes |  |  |
| `revoked_at` | `datetime2(3)` | yes |  |  |
| `token_hash` | `nchar(64)` | no | UQ |  |
| `user_agent` | `nvarchar(500)` | yes |  |  |
| `user_id` | `char(36)` | no | FK |  |

Constraints: index (user_id, expires_at)

Points to: `users`  
Referenced by: nothing

#### `user_roles`

Company-wide roles granted to a user, and who granted them. *(Historical DB only; 4 columns; key: user_id + role_id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `user_id` | `char(36)` | no | PK, FK |  |
| `role_id` | `char(36)` | no | PK, FK |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `granted_by_id` | `char(36)` | yes | FK |  |

Points to: `roles`, `users`  
Referenced by: nothing

#### `users`

Every person who can sign in, with login security fields and profile details. *(Prototype + historical DB; 29 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `AccessFailedCount` | `int` | no |  |  |
| `ConcurrencyStamp` | `nvarchar(max)` | yes |  |  |
| `EmailConfirmed` | `bit` | no |  |  |
| `LockoutEnabled` | `bit` | no |  |  |
| `LockoutEnd` | `datetimeoffset` | yes |  |  |
| `PhoneNumber` | `nvarchar(max)` | yes |  |  |
| `PhoneNumberConfirmed` | `bit` | no |  |  |
| `SecurityStamp` | `nvarchar(max)` | yes |  |  |
| `TwoFactorEnabled` | `bit` | no |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `deleted_at` | `datetime2(3)` | yes |  |  |
| `email` | `nvarchar(254)` | no | UQ |  |
| `email_verified_at` | `datetime2(3)` | yes |  |  |
| `failed_login_count` | `int` | no |  | `0` |
| `full_name` | `nvarchar(160)` | no |  |  |
| `job_title` | `nvarchar(120)` | yes |  |  |
| `last_login_at` | `datetime2(3)` | yes |  |  |
| `locked_until` | `datetime2(3)` | yes |  |  |
| `must_change_password` | `bit` | no |  | `1` |
| `normalized_email` | `nvarchar(256)` | yes |  |  |
| `normalized_user_name` | `nvarchar(256)` | yes |  |  |
| `password_changed_at` | `datetime2(3)` | yes |  |  |
| `password_hash` | `nvarchar(255)` | yes |  |  |
| `phone` | `nvarchar(40)` | yes |  |  |
| `profile_image_url` | `nvarchar(500)` | yes |  |  |
| `status` | `nvarchar(30)` | no |  | `N'INVITED'` |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `user_name` | `nvarchar(256)` | yes |  |  |

Points to: nothing  
Referenced by: `AspNetUserClaims`, `AspNetUserLogins`, `AspNetUserTokens`, `attachments`, `audit_logs`, `contact_messages`, `contractors`, `corrective_action_verifications`, `corrective_actions`, `email_change_requests`, `idempotency_requests`, `incidents`, `inspections`, `membership_roles`, `notifications`, `organization_memberships`, `permit_approvals`, `permit_checklist_responses`, `permit_extensions`, `permit_isolations`, `permit_passports`, `permit_resume_requests`, `permit_review_cycles`, `permit_revisions`, `permit_safety_gates`, `permit_suspensions`, `permit_workers`, `permits`, `risk_assessments`, `risk_indicators`, `risk_register_entries`, `safety_passports`, `sessions`, `simops_conflicts`, `stop_work_cases`, `user_roles`, `zone_risk_observations`, `tasks`, `task_workers`, `task_recommendations`, `permit_completion_reports`, `task_meetings`

### 3.2 Sites & contractors (8 tables)

```mermaid
erDiagram
    contractors {
        char id PK
        char approved_by_id FK
        char organization_id FK
    }
    risk_indicators {
        char id PK
        char analyst_id FK
        char organization_id FK
        char site_id FK
    }
    risk_register_entries {
        char id PK
        char organization_id FK
        char owner_user_id FK
        char permit_id FK
        char risk_matrix_id FK
        char site_id FK
        char work_area_id FK
    }
    safety_passports {
        char id PK
        char organization_id FK
        char site_id FK
        char subject_user_id FK
        char verified_by_id FK
    }
    sites {
        char id PK
        char organization_id FK
    }
    work_areas {
        char id PK
        char organization_id FK
        char site_id FK
        char zone_id FK
    }
    zone_risk_observations {
        char id PK
        char organization_id FK
        char recorded_by_id FK
        char site_id FK
        char zone_id FK
    }
    zones {
        char id PK
        char organization_id FK
        char site_id FK
    }
    risk_indicators }o--|| sites : "located at"
    risk_register_entries }o--|| sites : "located at"
    risk_register_entries }o--o| work_areas : "located at"
    safety_passports }o--|| sites : "located at"
    work_areas }o--|| sites : "located at"
    work_areas }o--o| zones : "located at"
    zone_risk_observations }o--|| sites : "located at"
    zone_risk_observations }o--o| zones : "part of"
    zones }o--|| sites : "located at"
```

Keys only (PK, FK, UK). Relationships drawn are the ones inside this group; links to other groups are listed per table below.

#### `contractors`

External contractor companies with approval, certification and insurance details. *(Historical DB only; 20 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `approval_expires_at` | `date` | yes |  |  |
| `approval_status` | `nvarchar(30)` | no |  | `N'PENDING'` |
| `approved_at` | `datetime2(3)` | yes |  |  |
| `approved_by_id` | `char(36)` | yes | FK |  |
| `certification_expires_at` | `date` | yes |  |  |
| `certification_status` | `nvarchar(30)` | no |  | `N'NOT_PROVIDED'` |
| `company_name` | `nvarchar(200)` | no |  |  |
| `contact_name` | `nvarchar(160)` | no |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `deleted_at` | `datetime2(3)` | yes |  |  |
| `email` | `nvarchar(254)` | no |  |  |
| `insurance_coverage_amount` | `decimal(14,2)` | yes |  |  |
| `insurance_expires_at` | `date` | yes |  |  |
| `insurance_policy_number` | `nvarchar(80)` | yes |  |  |
| `insurance_provider` | `nvarchar(160)` | yes |  |  |
| `organization_id` | `char(36)` | no | FK |  |
| `phone` | `nvarchar(40)` | yes |  |  |
| `registration_number` | `nvarchar(80)` | no |  |  |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |

Constraints: unique (organization_id, registration_number) · index (organization_id, approval_status) · index (organization_id, insurance_expires_at)

Points to: `organizations`, `users`  
Referenced by: `attachments`, `organization_memberships`, `permits`

#### `risk_indicators`

Descriptive risk indicators an analyst records for a site. *(Prototype + historical DB; 11 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `analyst_id` | `char(36)` | no | FK |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `interpretation` | `nvarchar(max)` | no |  |  |
| `location_reference` | `nvarchar(300)` | yes |  |  |
| `organization_id` | `char(36)` | no | FK |  |
| `site_id` | `char(36)` | no | FK |  |
| `status` | `nvarchar(30)` | no |  | `N'OPEN'` |
| `title` | `nvarchar(160)` | no |  |  |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `version` | `int` | no |  | `1` |

Constraints: index (organization_id, site_id, status, created_at)

Points to: `organizations`, `sites`, `users`  
Referenced by: nothing

#### `risk_register_entries`

The risk register: hazards found on site with severity, likelihood and controls. *(Prototype + historical DB; 16 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `controls` | `nvarchar(max)` | no |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `likelihood` | `int` | no |  |  |
| `organization_id` | `char(36)` | no | FK |  |
| `owner_user_id` | `char(36)` | no | FK |  |
| `permit_id` | `char(36)` | yes | FK |  |
| `residual_likelihood` | `int` | no |  |  |
| `risk_matrix_id` | `char(36)` | no | FK |  |
| `severity` | `int` | no |  |  |
| `site_id` | `char(36)` | no | FK |  |
| `status` | `nvarchar(30)` | no |  | `N'OPEN'` |
| `title` | `nvarchar(160)` | no |  |  |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `version` | `int` | no |  | `1` |
| `work_area_id` | `char(36)` | yes | FK |  |

Constraints: index (organization_id, site_id, status) · index (permit_id, status)

Points to: `organizations`, `permits`, `risk_matrices`, `sites`, `users`, `work_areas`  
Referenced by: nothing

#### `safety_passports`

Training and competency records (safety passports) for people at a site. *(Prototype + historical DB; 14 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `employee_identifier` | `nvarchar(60)` | yes |  |  |
| `organization_id` | `char(36)` | no | FK |  |
| `site_id` | `char(36)` | no | FK |  |
| `status` | `nvarchar(30)` | no |  | `N'PENDING'` |
| `subject_user_id` | `char(36)` | no | FK |  |
| `title` | `nvarchar(160)` | no |  |  |
| `training_evidence` | `nvarchar(max)` | no |  |  |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `valid_until` | `date` | no |  |  |
| `verified_at` | `datetime2(3)` | yes |  |  |
| `verified_by_id` | `char(36)` | yes | FK |  |
| `version` | `int` | no |  | `1` |

Constraints: index (organization_id, site_id, valid_until)

Points to: `organizations`, `sites`, `users`  
Referenced by: `attachments`, `permit_passports`

#### `sites`

Physical sites of the company, with code, address, coordinates and status. *(Prototype + historical DB; 13 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `address` | `nvarchar(300)` | yes |  |  |
| `code` | `nvarchar(30)` | no |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `description` | `nvarchar(500)` | yes |  |  |
| `latitude` | `decimal(9,6)` | yes |  |  |
| `longitude` | `decimal(9,6)` | yes |  |  |
| `name` | `nvarchar(160)` | no |  |  |
| `organization_id` | `char(36)` | no | FK |  |
| `row_version` | `rowversion` | no |  |  |
| `status` | `nvarchar(30)` | no |  | `N'ACTIVE'`; one of: `ACTIVE`, `INACTIVE` |
| `timezone` | `nvarchar(64)` | yes |  |  |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |

Constraints: unique (organization_id, code) · index (organization_id, status)

Points to: `organizations`  
Referenced by: `corrective_actions`, `incidents`, `inspections`, `membership_roles`, `permit_passports`, `permits`, `risk_indicators`, `risk_register_entries`, `safety_passports`, `simops_conflicts`, `work_areas`, `zone_risk_observations`, `zones`, `tasks`

#### `work_areas`

Work areas where permits apply, optionally inside a zone. *(Prototype + historical DB; 11 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `code` | `nvarchar(30)` | no |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `description` | `nvarchar(500)` | yes |  |  |
| `name` | `nvarchar(160)` | no |  |  |
| `organization_id` | `char(36)` | no | FK |  |
| `row_version` | `rowversion` | no |  |  |
| `site_id` | `char(36)` | no | FK |  |
| `status` | `nvarchar(30)` | no |  | `N'ACTIVE'`; one of: `ACTIVE`, `INACTIVE` |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `zone_id` | `char(36)` | yes | FK |  |

Constraints: unique (site_id, code)

Points to: `organizations`, `sites`, `zones`  
Referenced by: `incidents`, `inspections`, `permits`, `risk_register_entries`, `simops_conflicts`, `tasks`

#### `zone_risk_observations`

Risk observations recorded for a zone. *(Prototype + historical DB; 14 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `controls` | `nvarchar(max)` | yes |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `likelihood` | `int` | no |  |  |
| `location_reference` | `nvarchar(300)` | yes |  |  |
| `organization_id` | `char(36)` | no | FK |  |
| `recorded_by_id` | `char(36)` | no | FK |  |
| `severity` | `int` | no |  |  |
| `site_id` | `char(36)` | no | FK |  |
| `status` | `nvarchar(30)` | no |  | `N'OPEN'` |
| `title` | `nvarchar(160)` | no |  |  |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `version` | `int` | no |  | `1` |
| `zone_id` | `char(36)` | yes | FK |  |

Constraints: index (organization_id, site_id, zone_id, status)

Points to: `organizations`, `sites`, `users`, `zones`  
Referenced by: nothing

#### `zones`

Named zones inside a site. *(Prototype + historical DB; 9 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `code` | `nvarchar(30)` | no |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `description` | `nvarchar(500)` | yes |  |  |
| `name` | `nvarchar(160)` | no |  |  |
| `organization_id` | `char(36)` | no | FK |  |
| `site_id` | `char(36)` | no | FK |  |
| `status` | `nvarchar(30)` | no |  | `N'ACTIVE'` |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |

Constraints: unique (site_id, code)

Points to: `organizations`, `sites`  
Referenced by: `work_areas`, `zone_risk_observations`

### 3.3 Permit setup (10 tables)

```mermaid
erDiagram
    checklist_template_items {
        char id PK
        char template_id FK
    }
    checklist_templates {
        char id PK
        char organization_id FK
        char permit_type_id FK
    }
    hazard_categories {
        char id PK
        char organization_id FK
    }
    hazards {
        char id PK
        char category_id FK
        char organization_id FK
    }
    permit_number_sequences {
        char organization_id PK, FK
    }
    permit_status_transitions {
        nvarchar from_status PK
        nvarchar to_status PK
    }
    permit_type_approval_steps {
        char id PK
        char permit_type_id FK
        char required_role_id FK
    }
    permit_types {
        char id PK
        char organization_id FK
        char risk_matrix_id FK
    }
    risk_matrices {
        char id PK
        char organization_id FK
    }
    risk_matrix_bands {
        char id PK
        char matrix_id FK
    }
    checklist_template_items }o--|| checklist_templates : "part of"
    checklist_templates }o--|| permit_types : "refers to"
    hazards }o--|| hazard_categories : "category"
    permit_type_approval_steps }o--|| permit_types : "part of"
    permit_types }o--o| risk_matrices : "risk matrix"
    risk_matrix_bands }o--|| risk_matrices : "matrix"
```

Keys only (PK, FK, UK). Relationships drawn are the ones inside this group; links to other groups are listed per table below.

#### `checklist_template_items`

The questions of a checklist template, with answer type and limits. *(Historical DB only; 13 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `allow_not_applicable` | `bit` | no |  | `0` |
| `code` | `nvarchar(40)` | no |  |  |
| `guidance` | `nvarchar(1000)` | yes |  |  |
| `is_required` | `bit` | no |  | `1` |
| `numeric_max` | `decimal(12,3)` | yes |  |  |
| `numeric_min` | `decimal(12,3)` | yes |  |  |
| `prompt` | `nvarchar(300)` | no |  |  |
| `requires_evidence` | `bit` | no |  | `0` |
| `response_type` | `nvarchar(30)` | no |  |  |
| `sort_order` | `int` | no |  |  |
| `template_id` | `char(36)` | no | FK |  |
| `unit` | `nvarchar(20)` | yes |  |  |

Constraints: unique (template_id, code) · unique (template_id, sort_order)

Points to: `checklist_templates`  
Referenced by: `permit_checklist_responses`

#### `checklist_templates`

Versioned safety checklists attached to a permit type. *(Prototype + historical DB; 9 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `is_active` | `bit` | no |  | `1` |
| `name` | `nvarchar(160)` | no |  |  |
| `organization_id` | `char(36)` | no | FK |  |
| `permit_type_id` | `char(36)` | no | FK |  |
| `published_at` | `datetime2(3)` | yes |  |  |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `version` | `int` | no |  | `1` |

Constraints: unique (permit_type_id, version)

Points to: `organizations`, `permit_types`  
Referenced by: `checklist_template_items`, `permits`

#### `hazard_categories`

Categories used to group hazards. *(Historical DB only; 8 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `code` | `nvarchar(40)` | no |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `description` | `nvarchar(500)` | yes |  |  |
| `is_active` | `bit` | no |  | `1` |
| `name` | `nvarchar(120)` | no |  |  |
| `organization_id` | `char(36)` | no | FK |  |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |

Constraints: unique (organization_id, code)

Points to: `organizations`  
Referenced by: `hazards`

#### `hazards`

The hazard library with typical controls. *(Historical DB only; 9 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `category_id` | `char(36)` | no | FK |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `description` | `nvarchar(1000)` | yes |  |  |
| `is_active` | `bit` | no |  | `1` |
| `name` | `nvarchar(160)` | no |  |  |
| `organization_id` | `char(36)` | no | FK |  |
| `typical_controls` | `nvarchar(2000)` | yes |  |  |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |

Constraints: unique (organization_id, name)

Points to: `hazard_categories`, `organizations`  
Referenced by: `risk_assessments`

#### `permit_number_sequences`

The running counter and prefix used to number permits. *(Historical DB only; 3 columns; key: organization_id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `organization_id` | `char(36)` | no | PK, FK |  |
| `next_value` | `int` | no |  | `1201` |
| `prefix` | `nvarchar(10)` | no |  | `N'PTW'` |

Points to: `organizations`  
Referenced by: nothing

#### `permit_status_transitions`

The allowed moves from one permit status to the next. *(Historical DB only; 2 columns; key: from_status + to_status)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `from_status` | `nvarchar(30)` | no | PK |  |
| `to_status` | `nvarchar(30)` | no | PK |  |

Points to: nothing  
Referenced by: nothing

#### `permit_type_approval_steps`

The ordered approval steps and required role for each permit type. *(Historical DB only; 8 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `is_active` | `bit` | no |  | `1` |
| `name` | `nvarchar(120)` | no |  |  |
| `permit_type_id` | `char(36)` | no | FK |  |
| `required_role_id` | `char(36)` | no | FK |  |
| `step_order` | `int` | no |  |  |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |

Constraints: unique (permit_type_id, step_order)

Points to: `permit_types`, `roles`  
Referenced by: nothing

#### `permit_types`

Kinds of work permit (code, validity hours, whether isolation or gas test is required). *(Prototype + historical DB; 15 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `code` | `nvarchar(40)` | no |  |  |
| `color_hex` | `nchar(7)` | yes |  |  |
| `control_level` | `nvarchar(20)` | no | **new** | `N'STANDARD'`; one of: `STANDARD`, `HIGH` |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `default_validity_hours` | `int` | no |  | `8` |
| `description` | `nvarchar(1000)` | yes |  |  |
| `is_active` | `bit` | no |  | `1` |
| `max_validity_hours` | `int` | no |  | `12` |
| `name` | `nvarchar(120)` | no |  |  |
| `organization_id` | `char(36)` | no | FK |  |
| `requires_gas_test` | `bit` | no |  | `0` |
| `requires_isolation` | `bit` | no |  | `0` |
| `risk_matrix_id` | `char(36)` | yes | FK |  |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |

Constraints: unique (organization_id, code)

Points to: `organizations`, `risk_matrices`  
Referenced by: `checklist_templates`, `permit_type_approval_steps`, `permits`, `tasks`

#### `risk_matrices`

Risk matrices: severity and likelihood levels and the acceptable residual score. *(Historical DB only; 10 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `is_default` | `bit` | no |  | `0` |
| `likelihood_levels` | `int` | no |  | `5` |
| `max_acceptable_residual` | `int` | no |  | `9` |
| `name` | `nvarchar(120)` | no |  |  |
| `organization_id` | `char(36)` | no | FK |  |
| `severity_levels` | `int` | no |  | `5` |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `version` | `int` | no |  | `1` |

Constraints: unique (organization_id, name) · unique (organization_id, name, version)

Points to: `organizations`  
Referenced by: `permit_types`, `risk_assessments`, `risk_matrix_bands`, `risk_register_entries`

#### `risk_matrix_bands`

Score ranges that map to a risk level (Low, Medium, High, Critical) in a matrix. *(Historical DB only; 5 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `level` | `nvarchar(30)` | no |  |  |
| `matrix_id` | `char(36)` | no | FK |  |
| `max_score` | `int` | no |  |  |
| `min_score` | `int` | no |  |  |

Constraints: unique (matrix_id, level)

Points to: `risk_matrices`  
Referenced by: nothing

### 3.4 Permits (8 tables)

```mermaid
erDiagram
    permit_approvals {
        char id PK
        char assigned_reviewer_id FK
        char decided_by_id FK
        char permit_id FK
        char required_role_id FK
        char review_cycle_record_id FK
    }
    permit_checklist_responses {
        char id PK
        char completed_by_id FK
        char permit_id FK
        char template_item_id FK
    }
    permit_extensions {
        char id PK
        char decided_by_id FK
        char permit_id FK
        char requested_by_id FK
    }
    permit_review_cycles {
        char id PK
        char organization_id FK
        char permit_id FK
        char started_by_id FK
    }
    permit_revisions {
        char id PK
        char approved_by_id FK
        char changed_by_id FK
        char permit_id FK
    }
    permit_workers {
        char id PK
        char permit_id FK
        char worker_id FK
    }
    permits {
        char id PK
        char checklist_template_id FK
        char closed_by_id FK
        char contractor_id FK
        char issued_by_id FK
        char organization_id FK
        char permit_type_id FK
        char requested_by_id FK
        char site_id FK
        char supervisor_id FK
        char work_area_id FK
        char task_id FK
    }
    risk_assessments {
        char id PK
        char created_by_id FK
        char hazard_id FK
        char permit_id FK
        char responsible_person_id FK
        char reviewed_by_id FK
        char risk_matrix_id FK
        char task_hazard_id FK
    }
    permit_approvals }o--o| permit_review_cycles : "review cycle record"
    permit_approvals }o--|| permits : "part of"
    permit_checklist_responses }o--|| permits : "part of"
    permit_extensions }o--|| permits : "part of"
    permit_review_cycles }o--|| permits : "part of"
    permit_revisions }o--|| permits : "part of"
    permit_workers }o--|| permits : "part of"
    risk_assessments }o--|| permits : "for permit"
```

Keys only (PK, FK, UK). Relationships drawn are the ones inside this group; links to other groups are listed per table below.

#### `permit_approvals`

One approval step of a review cycle: who must decide and what they decided. *(Prototype + historical DB; 15 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `assigned_reviewer_id` | `char(36)` | yes | FK |  |
| `comments` | `nvarchar(max)` | yes |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `decided_at` | `datetime2(3)` | yes |  |  |
| `decided_by_id` | `char(36)` | yes | FK |  |
| `decision` | `nvarchar(30)` | no |  | `N'PENDING'` |
| `permit_id` | `char(36)` | no | FK |  |
| `rejection_reason` | `nvarchar(max)` | yes |  |  |
| `required_role_id` | `char(36)` | no | FK |  |
| `review_cycle` | `int` | no |  |  |
| `review_cycle_record_id` | `char(36)` | yes | FK |  |
| `reviewed_permit_version` | `int` | yes |  |  |
| `step_name` | `nvarchar(120)` | no |  |  |
| `step_order` | `int` | no |  |  |

Constraints: unique (permit_id, review_cycle, step_order)

Points to: `permit_review_cycles`, `permits`, `roles`, `users`  
Referenced by: nothing

#### `permit_checklist_responses`

The answers a worker gave to the checklist items of a permit. *(Prototype + historical DB; 11 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `completed_at` | `datetime2(3)` | yes |  |  |
| `completed_by_id` | `char(36)` | yes | FK |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `notes` | `nvarchar(2000)` | yes |  |  |
| `numeric_value` | `decimal(12,3)` | yes |  |  |
| `permit_id` | `char(36)` | no | FK |  |
| `template_item_id` | `char(36)` | no | FK |  |
| `text_value` | `nvarchar(2000)` | yes |  |  |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `yes_no_na` | `nvarchar(30)` | yes |  |  |

Constraints: unique (permit_id, template_item_id)

Points to: `checklist_template_items`, `permits`, `users`  
Referenced by: `attachments`

#### `permit_extensions`

Requests to extend a permit past its planned end, and the decision. *(Historical DB only; 11 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `decided_at` | `datetime2(3)` | yes |  |  |
| `decided_by_id` | `char(36)` | yes | FK |  |
| `decision_comment` | `nvarchar(1000)` | yes |  |  |
| `permit_id` | `char(36)` | no | FK |  |
| `previous_end_at` | `datetime2(3)` | no |  |  |
| `reason` | `nvarchar(1000)` | no |  |  |
| `requested_by_id` | `char(36)` | no | FK |  |
| `requested_end_at` | `datetime2(3)` | no |  |  |
| `status` | `nvarchar(30)` | no |  | `N'PENDING'` |

Constraints: index (permit_id, status)

Points to: `permits`, `users`  
Referenced by: nothing

#### `permit_review_cycles`

Each review round of a permit, with a snapshot of what was submitted. *(Prototype + historical DB; 12 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `closed_at` | `datetime2(3)` | yes |  |  |
| `configuration_snapshot` | `nvarchar(max)` | no |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `cycle_number` | `int` | no |  |  |
| `organization_id` | `char(36)` | no | FK |  |
| `permit_id` | `char(36)` | no | FK |  |
| `permit_version` | `int` | no |  |  |
| `reason` | `nvarchar(30)` | no |  |  |
| `started_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `started_by_id` | `char(36)` | no | FK |  |
| `submission_snapshot` | `nvarchar(max)` | no |  |  |

Constraints: unique (permit_id, cycle_number) · index (organization_id, permit_id, closed_at)

Points to: `organizations`, `permits`, `users`  
Referenced by: `permit_approvals`

#### `permit_revisions`

Numbered revisions of a permit with what changed and why. *(Prototype + historical DB; 9 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `approved_at` | `datetime2(3)` | yes |  |  |
| `approved_by_id` | `char(36)` | yes | FK |  |
| `changed_by_id` | `char(36)` | no | FK |  |
| `changes` | `nvarchar(max)` | no |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `permit_id` | `char(36)` | no | FK |  |
| `reason` | `nvarchar(1000)` | no |  |  |
| `revision_number` | `int` | no |  |  |

Constraints: unique (permit_id, revision_number)

Points to: `permits`, `users`  
Referenced by: nothing

#### `permit_workers`

Workers named on a permit, with briefing acknowledgement and attendance. briefing_review_cycle records which review cycle the briefing belongs to (a composite link to permit_review_cycles, not drawn as a single-column key). *(Prototype + historical DB; 10 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `assigned_role` | `nvarchar(30)` | no |  | `N'WORKER'` |
| `attendance_status` | `nvarchar(30)` | no |  | `N'EXPECTED'` |
| `briefing_acknowledged` | `bit` | no |  | `0` |
| `briefing_acknowledged_at` | `datetime2(3)` | yes |  |  |
| `briefing_review_cycle` | `int` | yes |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `permit_id` | `char(36)` | no | FK |  |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `worker_id` | `char(36)` | no | FK |  |

Constraints: unique (permit_id, worker_id)

Points to: `permits`, `users`  
Referenced by: nothing

#### `permits`

The work permit itself: scope, schedule, people, status and closure. *(Prototype + historical DB; 45 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `actual_end_at` | `datetime2(3)` | yes |  |  |
| `actual_start_at` | `datetime2(3)` | yes |  |  |
| `approved_at` | `datetime2(3)` | yes |  |  |
| `cancellation_reason` | `nvarchar(max)` | yes |  |  |
| `checklist_template_id` | `char(36)` | yes | FK |  |
| `closed_at` | `datetime2(3)` | yes |  |  |
| `closed_by_id` | `char(36)` | yes | FK |  |
| `closure_notes` | `nvarchar(max)` | yes |  |  |
| `contractor_id` | `char(36)` | yes | FK |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `description` | `nvarchar(max)` | no |  |  |
| `emergency_instructions` | `nvarchar(max)` | yes |  |  |
| `is_emergency` | `bit` | no |  | `0` |
| `isolation_requirements` | `nvarchar(max)` | yes |  |  |
| `issued_at` | `datetime2(3)` | yes |  |  |
| `issued_by_id` | `char(36)` | yes | FK |  |
| `organization_id` | `char(36)` | no | FK |  |
| `permit_number` | `nvarchar(30)` | no |  |  |
| `permit_type_id` | `char(36)` | no | FK |  |
| `planned_end_at` | `datetime2(3)` | no |  |  |
| `planned_start_at` | `datetime2(3)` | no |  |  |
| `planned_worker_count` | `int` | no |  |  |
| `priority` | `nvarchar(30)` | no |  | `N'NORMAL'` |
| `requested_by_id` | `char(36)` | no | FK |  |
| `required_ppe` | `nvarchar(max)` | no |  |  |
| `requires_competency_check` | `bit` | yes |  |  |
| `requires_gas_test` | `bit` | yes |  |  |
| `requires_isolation` | `bit` | yes |  |  |
| `review_cycle` | `int` | no |  | `0` |
| `revision_number` | `int` | no |  | `0` |
| `site_id` | `char(36)` | no | FK |  |
| `status` | `nvarchar(30)` | no |  | `N'DRAFT'`; one of: `DRAFT`, `PENDING_SUPERVISOR_REVIEW`, `PENDING_SAFETY_REVIEW`, `PENDING_ADMIN_APPROVAL`, `APPROVED`, `ACTIVE`, `RETURNED_FOR_CORRECTION`, `REJECTED`, `STOPPED`, `EXPIRED`, `CLOSED`, `CANCELLED` |
| `submitted_at` | `datetime2(3)` | yes |  |  |
| `supervisor_id` | `char(36)` | yes | FK |  |
| `timezone` | `nvarchar(64)` | yes |  |  |
| `title` | `nvarchar(160)` | no |  |  |
| `tools_and_equipment` | `nvarchar(max)` | yes |  |  |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `version` | `int` | no |  | `1` |
| `work_area_id` | `char(36)` | no | FK |  |
| `work_conditions` | `nvarchar(max)` | yes |  |  |
| `task_id` | `char(36)` | yes | FK, **new** |  |
| `closed_without_report` | `bit` | no | **new** | `0` |
| `expired_at` | `datetime2(3)` | yes | **new** |  |

Constraints: unique (organization_id, permit_number) · check `CK_permits_expired_state`: `([expired_at] IS NULL) OR ([status] = N'EXPIRED') OR ([status] = N'CLOSED')` · index (organization_id, permit_type_id, status) · index (organization_id, planned_end_at) · index (organization_id, site_id, status)

Points to: `checklist_templates`, `contractors`, `organizations`, `permit_types`, `sites`, `users`, `work_areas`, `tasks`  
Referenced by: `attachments`, `incidents`, `inspections`, `notifications`, `permit_approvals`, `permit_checklist_responses`, `permit_extensions`, `permit_isolations`, `permit_passports`, `permit_resume_requests`, `permit_review_cycles`, `permit_revisions`, `permit_safety_gates`, `permit_suspensions`, `permit_workers`, `risk_assessments`, `risk_register_entries`, `simops_conflicts`, `stop_work_cases`, `permit_completion_reports`

#### `risk_assessments`

Hazards assessed for a permit: risk before and after controls. *(Prototype + historical DB; 26 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `cause` | `nvarchar(1000)` | yes |  |  |
| `consequence` | `nvarchar(1000)` | yes |  |  |
| `control_measures` | `nvarchar(max)` | no |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `created_by_id` | `char(36)` | no | FK |  |
| `hazard_description` | `nvarchar(500)` | no |  |  |
| `hazard_id` | `char(36)` | yes | FK |  |
| `likelihood` | `int` | no |  |  |
| `organization_id` | `char(36)` | no |  |  |
| `permit_id` | `char(36)` | no | FK |  |
| `residual_likelihood` | `int` | no |  |  |
| `residual_risk_level` | `nvarchar(30)` | no |  |  |
| `residual_risk_score` | `int` | no |  |  |
| `residual_severity` | `int` | no |  |  |
| `responsible_person_id` | `char(36)` | yes | FK |  |
| `review_status` | `nvarchar(30)` | no |  | `N'PENDING'` |
| `reviewed_at` | `datetime2(3)` | yes |  |  |
| `reviewed_by_id` | `char(36)` | yes | FK |  |
| `risk_level` | `nvarchar(30)` | no |  |  |
| `risk_matrix_id` | `char(36)` | no | FK |  |
| `risk_score` | `int` | no |  |  |
| `severity` | `int` | no |  |  |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `source` | `nvarchar(20)` | no | **new** | `N'WORKER'`; one of: `BASELINE`, `WORKER` |
| `task_hazard_id` | `char(36)` | yes | FK, **new** |  |

Points to: `hazards`, `permits`, `risk_matrices`, `users`, `task_hazards`  
Referenced by: `attachments`, `permit_completion_report_hazards`

### 3.5 Safety controls (7 tables)

```mermaid
erDiagram
    permit_isolations {
        char id PK
        char organization_id FK
        char permit_id FK
        char verified_by_id FK
        char verifier_id FK
    }
    permit_passports {
        char id PK
        char linked_by_id FK
        char organization_id FK
        char passport_id FK
        char permit_id FK
        char site_id FK
    }
    permit_resume_requests {
        char id PK
        char decided_by_id FK
        char organization_id FK
        char permit_id FK
        char requested_by_id FK
        char suspension_id FK
    }
    permit_safety_gates {
        char id PK
        char organization_id FK
        char permit_id FK
        char reviewer_id FK
        char verified_by_id FK
    }
    permit_suspensions {
        char id PK
        char permit_id FK
        char resume_requested_by_id FK
        char resumed_by_id FK
        char suspended_by_id FK
    }
    simops_conflicts {
        char id PK
        char organization_id FK
        char permit_a_id FK
        char permit_b_id FK
        char reported_by_id FK
        char reviewed_by_id FK
        char site_id FK
        char work_area_id FK
    }
    stop_work_cases {
        char id PK
        char closed_by_id FK
        char organization_id FK
        char permit_id FK
        char reported_by_id FK
        char reviewer_id FK
        char suspension_id FK
    }
    permit_resume_requests }o--|| permit_suspensions : "suspension"
    stop_work_cases }o--o| permit_suspensions : "suspension"
```

Keys only (PK, FK, UK). Relationships drawn are the ones inside this group; links to other groups are listed per table below.

#### `permit_isolations`

Isolation (lock-out / tag-out) records for a permit and their verification. *(Prototype + historical DB; 14 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `energy_and_control_details` | `nvarchar(max)` | no |  |  |
| `location_reference` | `nvarchar(300)` | yes |  |  |
| `organization_id` | `char(36)` | no | FK |  |
| `permit_id` | `char(36)` | no | FK |  |
| `status` | `nvarchar(30)` | no |  | `N'PENDING'` |
| `title` | `nvarchar(160)` | no |  |  |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `verification_evidence` | `nvarchar(max)` | yes |  |  |
| `verified_at` | `datetime2(3)` | yes |  |  |
| `verified_by_id` | `char(36)` | yes | FK |  |
| `verifier_id` | `char(36)` | yes | FK |  |
| `version` | `int` | no |  | `1` |

Constraints: index (organization_id, permit_id, status)

Points to: `organizations`, `permits`, `users`  
Referenced by: `attachments`

#### `permit_passports`

Links between a permit and the safety passports of the people on it. *(Prototype + historical DB; 7 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `linked_by_id` | `char(36)` | no | FK |  |
| `organization_id` | `char(36)` | no | FK |  |
| `passport_id` | `char(36)` | no | FK |  |
| `permit_id` | `char(36)` | no | FK |  |
| `site_id` | `char(36)` | no | FK |  |

Constraints: unique (permit_id, passport_id)

Points to: `organizations`, `permits`, `safety_passports`, `sites`, `users`  
Referenced by: nothing

#### `permit_resume_requests`

A request to resume a suspended permit and the decision with its evidence. *(Prototype + historical DB; 15 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `decided_at` | `datetime2(3)` | yes |  |  |
| `decided_by_id` | `char(36)` | yes | FK |  |
| `decision_evidence` | `nvarchar(max)` | yes |  |  |
| `organization_id` | `char(36)` | no | FK |  |
| `permit_id` | `char(36)` | no | FK |  |
| `reason` | `nvarchar(1000)` | no |  |  |
| `requested_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `requested_by_id` | `char(36)` | no | FK |  |
| `reviewed_permit_version` | `int` | yes |  |  |
| `status` | `nvarchar(30)` | no |  | `N'PENDING'` |
| `suspension_id` | `char(36)` | no | FK |  |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `version` | `int` | no |  | `1` |

Constraints: index (organization_id, status, requested_at)

Points to: `organizations`, `permit_suspensions`, `permits`, `users`  
Referenced by: `attachments`

#### `permit_safety_gates`

Checks a permit must clear (for example a gas test), with verification evidence. *(Prototype + historical DB; 13 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `organization_id` | `char(36)` | no | FK |  |
| `permit_id` | `char(36)` | no | FK |  |
| `required_evidence` | `nvarchar(max)` | no |  |  |
| `reviewer_id` | `char(36)` | yes | FK |  |
| `status` | `nvarchar(30)` | no |  | `N'PENDING'` |
| `title` | `nvarchar(160)` | no |  |  |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `verification_evidence` | `nvarchar(max)` | yes |  |  |
| `verified_at` | `datetime2(3)` | yes |  |  |
| `verified_by_id` | `char(36)` | yes | FK |  |
| `version` | `int` | no |  | `1` |

Constraints: index (organization_id, permit_id, status)

Points to: `organizations`, `permits`, `users`  
Referenced by: `attachments`

#### `permit_suspensions`

Times a permit was suspended, why, and when it resumed. *(Prototype + historical DB; 10 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `permit_id` | `char(36)` | no | FK |  |
| `previous_status` | `nvarchar(30)` | no |  |  |
| `reason` | `nvarchar(1000)` | no |  |  |
| `resume_reason` | `nvarchar(1000)` | yes |  |  |
| `resume_requested_by_id` | `char(36)` | yes | FK |  |
| `resumed_at` | `datetime2(3)` | yes |  |  |
| `resumed_by_id` | `char(36)` | yes | FK |  |
| `suspended_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `suspended_by_id` | `char(36)` | no | FK |  |

Constraints: index (permit_id, suspended_at)

Points to: `permits`, `users`  
Referenced by: `permit_resume_requests`, `stop_work_cases`

#### `simops_conflicts`

Two permits planned in the same area at overlapping times, and their review. *(Prototype + historical DB; 17 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `detection_basis` | `nvarchar(40)` | no |  |  |
| `location_reference` | `nvarchar(300)` | yes |  |  |
| `organization_id` | `char(36)` | no | FK |  |
| `permit_a_id` | `char(36)` | no | FK |  |
| `permit_b_id` | `char(36)` | no | FK |  |
| `reported_by_id` | `char(36)` | yes | FK |  |
| `resolution_evidence` | `nvarchar(max)` | yes |  |  |
| `reviewed_at` | `datetime2(3)` | yes |  |  |
| `reviewed_by_id` | `char(36)` | yes | FK |  |
| `site_id` | `char(36)` | no | FK |  |
| `status` | `nvarchar(30)` | no |  | `N'OPEN'` |
| `title` | `nvarchar(160)` | no |  |  |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `version` | `int` | no |  | `1` |
| `work_area_id` | `char(36)` | yes | FK |  |

Constraints: unique (organization_id, permit_a_id, permit_b_id) · index (organization_id, site_id, status) · index (permit_a_id, status) · index (permit_b_id, status)

Points to: `organizations`, `permits`, `sites`, `users`, `work_areas`  
Referenced by: nothing

#### `stop_work_cases`

Stop-work reports against a permit, with the conditions needed to resume. *(Prototype + historical DB; 17 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `closed_at` | `datetime2(3)` | yes |  |  |
| `closed_by_id` | `char(36)` | yes | FK |  |
| `closure_evidence` | `nvarchar(max)` | yes |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `location_reference` | `nvarchar(300)` | yes |  |  |
| `organization_id` | `char(36)` | no | FK |  |
| `permit_id` | `char(36)` | no | FK |  |
| `reported_by_id` | `char(36)` | no | FK |  |
| `resumption_conditions` | `nvarchar(max)` | yes |  |  |
| `reviewer_id` | `char(36)` | yes | FK |  |
| `status` | `nvarchar(30)` | no |  | `N'OPEN'` |
| `suspension_id` | `char(36)` | yes | FK |  |
| `title` | `nvarchar(160)` | no |  |  |
| `unsafe_condition` | `nvarchar(max)` | no |  |  |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `version` | `int` | no |  | `1` |

Constraints: index (organization_id, permit_id, status)

Points to: `organizations`, `permit_suspensions`, `permits`, `users`  
Referenced by: `attachments`

### 3.6 Incidents & follow-up (5 tables)

```mermaid
erDiagram
    corrective_action_verifications {
        char id PK
        char corrective_action_id FK
        char organization_id FK
        char reviewer_id FK
    }
    corrective_actions {
        char id PK
        char completed_by_id FK
        char incident_id FK
        char inspection_finding_id FK
        char organization_id FK
        char responsible_person_id FK
        char site_id FK
    }
    incidents {
        char id PK
        char closed_by_id FK
        char investigation_lead_id FK
        char organization_id FK
        char permit_id FK
        char reported_by_id FK
        char site_id FK
        char work_area_id FK
    }
    inspection_findings {
        char id PK
        char inspection_id FK
    }
    inspections {
        char id PK
        char inspector_id FK
        char organization_id FK
        char permit_id FK
        char site_id FK
        char work_area_id FK
    }
    corrective_action_verifications }o--|| corrective_actions : "part of"
    corrective_actions }o--o| incidents : "refers to"
    corrective_actions }o--o| inspection_findings : "refers to"
    inspection_findings }o--|| inspections : "part of"
```

Keys only (PK, FK, UK). Relationships drawn are the ones inside this group; links to other groups are listed per table below.

#### `corrective_action_verifications`

The HSE verification decisions for a corrective action, per cycle. *(Prototype + historical DB; 10 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `corrective_action_id` | `char(36)` | no | FK |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `decided_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `decision` | `nvarchar(30)` | no |  |  |
| `evidence` | `nvarchar(max)` | no |  |  |
| `organization_id` | `char(36)` | no | FK |  |
| `reviewed_action_version` | `int` | no |  |  |
| `reviewer_id` | `char(36)` | no | FK |  |
| `verification_cycle` | `int` | no |  |  |

Constraints: unique (corrective_action_id, verification_cycle) · index (reviewer_id, decided_at)

Points to: `corrective_actions`, `organizations`, `users`  
Referenced by: `attachments`

#### `corrective_actions`

Actions that must be done after an incident or inspection finding. *(Prototype + historical DB; 22 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `completed_at` | `datetime2(3)` | yes |  |  |
| `completed_by_id` | `char(36)` | yes | FK |  |
| `completion_notes` | `nvarchar(max)` | yes |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `description` | `nvarchar(max)` | no |  |  |
| `due_date` | `date` | no |  |  |
| `due_reminder_sent_at` | `datetime2(3)` | yes |  |  |
| `incident_id` | `char(36)` | yes | FK |  |
| `inspection_finding_id` | `char(36)` | yes | FK |  |
| `mandatory` | `bit` | no |  | `1` |
| `organization_id` | `char(36)` | no | FK |  |
| `responsible_person_id` | `char(36)` | no | FK |  |
| `severity` | `nvarchar(30)` | no |  |  |
| `site_id` | `char(36)` | yes | FK |  |
| `source_type` | `nvarchar(30)` | yes |  |  |
| `standard_reference` | `nvarchar(300)` | yes |  |  |
| `status` | `nvarchar(30)` | no |  | `N'OPEN'` |
| `title` | `nvarchar(160)` | yes |  |  |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `verification_cycle` | `int` | no |  | `1` |
| `version` | `int` | no |  | `1` |

Constraints: index (organization_id, site_id, status, due_date) · index (organization_id, status, due_date) · index (responsible_person_id, status)

Points to: `incidents`, `inspection_findings`, `organizations`, `sites`, `users`  
Referenced by: `attachments`, `corrective_action_verifications`, `notifications`

#### `incidents`

Incidents and near misses, with investigation, root cause and closure. *(Prototype + historical DB; 21 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `closed_at` | `datetime2(3)` | yes |  |  |
| `closed_by_id` | `char(36)` | yes | FK |  |
| `closure_evidence` | `nvarchar(max)` | yes |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `description` | `nvarchar(max)` | no |  |  |
| `immediate_action` | `nvarchar(max)` | yes |  |  |
| `incident_type` | `nvarchar(30)` | no |  |  |
| `investigation_lead_id` | `char(36)` | yes | FK |  |
| `investigation_status` | `nvarchar(30)` | no |  | `N'NOT_STARTED'` |
| `location_detail` | `nvarchar(300)` | yes |  |  |
| `occurred_at` | `datetime2(3)` | no |  |  |
| `organization_id` | `char(36)` | no | FK |  |
| `permit_id` | `char(36)` | yes | FK |  |
| `reported_by_id` | `char(36)` | no | FK |  |
| `root_cause` | `nvarchar(max)` | yes |  |  |
| `severity` | `nvarchar(30)` | no |  |  |
| `site_id` | `char(36)` | no | FK |  |
| `title` | `nvarchar(160)` | no |  |  |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `work_area_id` | `char(36)` | yes | FK |  |

Constraints: index (organization_id, investigation_status) · index (organization_id, occurred_at)

Points to: `organizations`, `permits`, `sites`, `users`, `work_areas`  
Referenced by: `attachments`, `corrective_actions`, `notifications`, `permit_completion_reports`

#### `inspection_findings`

Findings recorded during an inspection. *(Historical DB only; 5 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `description` | `nvarchar(max)` | no |  |  |
| `inspection_id` | `char(36)` | no | FK |  |
| `severity` | `nvarchar(30)` | no |  |  |

Points to: `inspections`  
Referenced by: `corrective_actions`

#### `inspections`

Scheduled and completed inspections of a site or work area. *(Historical DB only; 14 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `completed_at` | `datetime2(3)` | yes |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `inspected_at` | `datetime2(3)` | yes |  |  |
| `inspection_type` | `nvarchar(30)` | no |  |  |
| `inspector_id` | `char(36)` | no | FK |  |
| `organization_id` | `char(36)` | no | FK |  |
| `permit_id` | `char(36)` | yes | FK |  |
| `scheduled_for` | `datetime2(3)` | yes |  |  |
| `site_id` | `char(36)` | no | FK |  |
| `status` | `nvarchar(30)` | no |  | `N'SCHEDULED'` |
| `summary` | `nvarchar(max)` | yes |  |  |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `work_area_id` | `char(36)` | yes | FK |  |

Constraints: index (organization_id, site_id, inspected_at) · index (organization_id, status)

Points to: `organizations`, `permits`, `sites`, `users`, `work_areas`  
Referenced by: `attachments`, `inspection_findings`

### 3.7 System & messages (6 tables)

```mermaid
erDiagram
    attachments {
        char id PK
        char action_verification_id FK
        char checklist_response_id FK
        char contractor_id FK
        char corrective_action_id FK
        char incident_id FK
        char inspection_id FK
        char isolation_id FK
        char organization_id FK
        char permit_id FK
        char resume_request_id FK
        char risk_assessment_id FK
        char safety_gate_id FK
        char safety_passport_id FK
        char stop_work_case_id FK
        nvarchar storage_key UK
        char uploaded_by_id FK
        char user_id FK
    }
    audit_logs {
        bigint id PK
        char actor_user_id FK
        char organization_id FK
    }
    contact_messages {
        char id PK
        char organization_id FK
        char read_by_id FK
        char submitted_by_id FK
    }
    idempotency_requests {
        char id PK
        char actor_user_id FK
        char email_change_request_id FK
    }
    notifications {
        char id PK
        char corrective_action_id FK
        char incident_id FK
        char organization_id FK
        char permit_id FK
        char recipient_id FK
    }
    email_outbox {
        char id PK
        nvarchar dedupe_key UK
    }
```

Keys only (PK, FK, UK). Relationships drawn are the ones inside this group; links to other groups are listed per table below.

#### `attachments`

Uploaded files (stored by key, hashed) attached to permits, incidents, evidence and more. *(Historical DB only; 26 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `action_verification_id` | `char(36)` | yes | FK |  |
| `checklist_response_id` | `char(36)` | yes | FK |  |
| `contractor_id` | `char(36)` | yes | FK |  |
| `corrective_action_id` | `char(36)` | yes | FK |  |
| `deleted_at` | `datetime2(3)` | yes |  |  |
| `document_type` | `nvarchar(30)` | no |  |  |
| `file_size_bytes` | `bigint` | no |  |  |
| `incident_id` | `char(36)` | yes | FK |  |
| `inspection_id` | `char(36)` | yes | FK |  |
| `isolation_id` | `char(36)` | yes | FK |  |
| `mime_type` | `nvarchar(100)` | no |  |  |
| `organization_id` | `char(36)` | no | FK |  |
| `original_filename` | `nvarchar(255)` | no |  |  |
| `permit_id` | `char(36)` | yes | FK |  |
| `resume_request_id` | `char(36)` | yes | FK |  |
| `risk_assessment_id` | `char(36)` | yes | FK |  |
| `safety_gate_id` | `char(36)` | yes | FK |  |
| `safety_passport_id` | `char(36)` | yes | FK |  |
| `sha256` | `nchar(64)` | no |  |  |
| `stop_work_case_id` | `char(36)` | yes | FK |  |
| `storage_key` | `nvarchar(500)` | no | UQ |  |
| `upload_state` | `nvarchar(30)` | no |  | `N'AVAILABLE'` |
| `uploaded_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `uploaded_by_id` | `char(36)` | no | FK |  |
| `user_id` | `char(36)` | yes | FK |  |

Constraints: index (organization_id, uploaded_at)

Points to: `contractors`, `corrective_action_verifications`, `corrective_actions`, `incidents`, `inspections`, `organizations`, `permit_checklist_responses`, `permit_isolations`, `permit_resume_requests`, `permit_safety_gates`, `permits`, `risk_assessments`, `safety_passports`, `stop_work_cases`, `users`  
Referenced by: nothing

#### `audit_logs`

Who did what to which record, with before and after values. *(Prototype + historical DB; 12 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `bigint` | no | PK |  |
| `action` | `nvarchar(80)` | no |  |  |
| `actor_user_id` | `char(36)` | yes | FK |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `entity_id` | `nvarchar(64)` | no |  |  |
| `entity_type` | `nvarchar(60)` | no |  |  |
| `ip_address` | `nvarchar(64)` | yes |  |  |
| `new_values` | `nvarchar(max)` | yes |  |  |
| `organization_id` | `char(36)` | yes | FK |  |
| `previous_values` | `nvarchar(max)` | yes |  |  |
| `request_id` | `nvarchar(64)` | yes |  |  |
| `user_agent` | `nvarchar(500)` | yes |  |  |

Constraints: index (action, created_at) · index (actor_user_id, created_at) · index (entity_type, entity_id, created_at)

Points to: `organizations`, `users`  
Referenced by: nothing

#### `contact_messages`

Messages sent from the public Contact form, with read state. *(Prototype + historical DB; 12 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `email` | `nvarchar(100)` | no |  |  |
| `message` | `nvarchar(800)` | no |  |  |
| `name` | `nvarchar(80)` | no |  |  |
| `organization_id` | `char(36)` | yes | FK |  |
| `read_at` | `datetime2(3)` | yes |  |  |
| `read_by_id` | `char(36)` | yes | FK |  |
| `submitted_by_id` | `char(36)` | yes | FK |  |
| `topic` | `nvarchar(40)` | no |  |  |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `version` | `int` | no |  | `1` |

Constraints: index (organization_id, read_at, created_at)

Points to: `organizations`, `users`  
Referenced by: nothing

#### `idempotency_requests`

Remembered request keys so a repeated request is answered once. *(Historical DB only; 12 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `actor_user_id` | `char(36)` | no | FK |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `email_change_request_id` | `char(36)` | yes | FK |  |
| `expires_at` | `datetime2(3)` | no |  |  |
| `hmac_key_id` | `nvarchar(80)` | no |  |  |
| `operation` | `nvarchar(80)` | no |  |  |
| `payload_hmac` | `nchar(64)` | no |  |  |
| `request_key` | `nvarchar(128)` | no |  |  |
| `response_body` | `nvarchar(max)` | yes |  |  |
| `response_status` | `int` | yes |  |  |
| `state` | `nvarchar(20)` | no |  | `N'PENDING'` |

Constraints: unique (actor_user_id, operation, request_key)

Points to: `email_change_requests`, `users`  
Referenced by: nothing

#### `notifications`

Messages shown to a user about a permit, incident or action. *(Prototype + historical DB; 11 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `corrective_action_id` | `char(36)` | yes | FK |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `incident_id` | `char(36)` | yes | FK |  |
| `message` | `nvarchar(1000)` | no |  |  |
| `organization_id` | `char(36)` | no | FK |  |
| `permit_id` | `char(36)` | yes | FK |  |
| `read_at` | `datetime2(3)` | yes |  |  |
| `recipient_id` | `char(36)` | no | FK |  |
| `title` | `nvarchar(160)` | no |  |  |
| `type` | `nvarchar(30)` | no |  |  |

Constraints: index (organization_id, created_at) · index (recipient_id, read_at, created_at)

Points to: `corrective_actions`, `incidents`, `organizations`, `permits`, `users`  
Referenced by: nothing

#### `email_outbox`

Email waiting to be sent, being retried, sent or given up on. A row is created together with the event that caused it (idempotency key), a background job delivers it with retries, and the message text is erased as soon as it is sent or abandoned so that links and tokens do not stay at rest. *(Proposed (prototype stores it); 12 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `kind` | `nvarchar(40)` | no |  |  |
| `dedupe_key` | `nvarchar(120)` | no | UQ |  |
| `to_address` | `nvarchar(254)` | no |  |  |
| `subject` | `nvarchar(200)` | no |  |  |
| `body_text` | `nvarchar(max)` | yes |  |  |
| `status` | `nvarchar(12)` | no |  | `N'PENDING'`; one of: `PENDING`, `SENT`, `DEAD` |
| `attempts` | `int` | no |  | `0` |
| `next_attempt_at` | `datetime2(3)` | no |  |  |
| `last_error` | `nvarchar(60)` | yes |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `sent_at` | `datetime2(3)` | yes |  |  |

Constraints: check `CK_email_outbox_attempts`: `[attempts] >= 0` · index (status, next_attempt_at)

Points to: nothing  
Referenced by: nothing

### 3.8 Tasks & final reports (8 tables)

```mermaid
erDiagram
    tasks {
        char id PK
        char organization_id FK
        char permit_type_id FK
        char site_id FK
        char work_area_id FK
        char supervisor_id FK
    }
    task_meetings {
        char id PK
        char task_id FK, UK
        char created_by_id FK
    }
    task_workers {
        char task_id PK, FK
        char worker_id PK, FK
    }
    task_hazards {
        char id PK
        char task_id FK
    }
    task_recommendations {
        char id PK
        char task_id FK
        char decided_by_id FK
    }
    permit_completion_reports {
        char id PK
        char organization_id FK
        char permit_id FK
        char incident_id FK
        char submitted_by_id FK
        char reviewed_by_id FK
    }
    permit_completion_report_hazards {
        char id PK
        char report_id FK
        char risk_assessment_id FK
    }
    organization_settings {
        char organization_id PK, FK
    }
    task_workers }o--|| tasks : "names worker on"
    task_hazards }o--|| tasks : "plans hazard for"
    task_recommendations }o--|| tasks : "answers"
    permit_completion_report_hazards }o--|| permit_completion_reports : "part of"
    task_meetings |o--|| tasks : "has"
```

Keys only (PK, FK, UK). Relationships drawn are the ones inside this group; links to other groups are listed per table below.

#### `tasks`

A supervisor task: scope, place, schedule and its safety stage. Each named worker later prepares a separate permit. Browser key safePermitWorkAssignments:v1. *(Proposed (prototype stores it); 15 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `organization_id` | `char(36)` | no | FK |  |
| `title` | `nvarchar(80)` | no |  |  |
| `description` | `nvarchar(500)` | no |  |  |
| `permit_type_id` | `char(36)` | no | FK |  |
| `site_id` | `char(36)` | no | FK |  |
| `work_area_id` | `char(36)` | no | FK |  |
| `planned_start_at` | `datetime2(3)` | no |  |  |
| `planned_end_at` | `datetime2(3)` | no |  |  |
| `supervisor_id` | `char(36)` | no | FK |  |
| `stage` | `nvarchar(30)` | no |  | `N'AWAITING_SAFETY'`; one of: `AWAITING_SAFETY`, `RECOMMENDED`, `RETURNED`, `RELEASED` |
| `released_at` | `datetime2(3)` | yes |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `version` | `int` | no |  | `1` |

Constraints: check `CK_tasks_schedule`: `[planned_end_at] > [planned_start_at]` · check `CK_tasks_released`: `([stage] = N'RELEASED' AND [released_at] IS NOT NULL) OR ([stage] <> N'RELEASED' AND [released_at] IS NULL)` · index (organization_id, stage) · index (supervisor_id, stage)

Points to: `organizations`, `permit_types`, `sites`, `work_areas`, `users`  
Referenced by: `task_workers`, `task_hazards`, `task_recommendations`, `permits`, `task_meetings`

#### `task_meetings`

A Zoom meeting a supervisor created for one task (for example a toolbox talk). Only the join link is kept; the host start link and Zoom credentials are never stored. One meeting per task. *(Proposed (prototype stores it); 10 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `task_id` | `char(36)` | no | FK, UQ |  |
| `provider` | `nvarchar(20)` | no |  | `N'ZOOM'`; one of: `ZOOM` |
| `provider_meeting_id` | `nvarchar(40)` | no |  |  |
| `topic` | `nvarchar(200)` | no |  |  |
| `starts_at` | `datetime2(3)` | no |  |  |
| `duration_minutes` | `int` | no |  |  |
| `join_url` | `nvarchar(500)` | no |  |  |
| `created_by_id` | `char(36)` | no | FK |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |

Constraints: check `CK_task_meetings_duration`: `[duration_minutes] BETWEEN 15 AND 240`

Points to: `tasks`, `users`  
Referenced by: nothing

#### `task_workers`

The named workers of a task (1 to 50, counted by the backend). One row per worker; each worker prepares a separate permit. *(Proposed (prototype stores it); 3 columns; key: task_id + worker_id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `task_id` | `char(36)` | no | PK, FK |  |
| `worker_id` | `char(36)` | no | PK, FK |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |

Constraints: index (worker_id)

Points to: `tasks`, `users`  
Referenced by: nothing

#### `task_hazards`

Planned hazards and controls recorded when a task is created. Scores are derived by the backend (likelihood x severity), never taken from the browser. *(Proposed (prototype stores it); 11 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `task_id` | `char(36)` | no | FK |  |
| `position` | `int` | no |  |  |
| `hazard_description` | `nvarchar(200)` | no |  |  |
| `control_measures` | `nvarchar(500)` | no |  |  |
| `likelihood` | `int` | no |  |  |
| `severity` | `int` | no |  |  |
| `residual_likelihood` | `int` | no |  |  |
| `residual_severity` | `int` | no |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |

Constraints: unique (task_id, position) · check `CK_task_hazards_ratings`: `[likelihood] BETWEEN 1 AND 5 AND [severity] BETWEEN 1 AND 5 AND [residual_likelihood] BETWEEN 1 AND 5 AND [residual_severity] BETWEEN 1 AND 5` · check `CK_task_hazards_residual`: `[residual_likelihood] * [residual_severity] < 10 AND [residual_likelihood] * [residual_severity] < [likelihood] * [severity]` · check `CK_task_hazards_text`: `LEN([hazard_description]) >= 3 AND LEN([control_measures]) >= 10`

Points to: `tasks`  
Referenced by: `risk_assessments`

#### `task_recommendations`

Append-only history of the Safety Officer's answer on a task's planned hazards (recommend or return, with a reason when returned). *(Proposed (prototype stores it); 8 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `task_id` | `char(36)` | no | FK |  |
| `decision` | `nvarchar(20)` | no |  | one of: `RECOMMENDED`, `RETURNED` |
| `comment` | `nvarchar(500)` | yes |  |  |
| `decided_by_id` | `char(36)` | no | FK |  |
| `hazards_changed` | `bit` | no |  | `0` |
| `hazards_snapshot` | `nvarchar(max)` | no |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |

Constraints: check `CK_task_recommendations_reason`: `[decision] = N'RECOMMENDED' OR LEN(ISNULL([comment], N'')) >= 5` · index (task_id, created_at)

Points to: `tasks`, `users`  
Referenced by: nothing

#### `permit_completion_reports`

The worker's final work report on an Active or Expired permit, one row per revision, with the supervisor's acknowledgment or return. *(Proposed (prototype stores it); 17 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `organization_id` | `char(36)` | no | FK |  |
| `permit_id` | `char(36)` | no | FK |  |
| `revision` | `int` | no |  | `1` |
| `status` | `nvarchar(20)` | no |  | `N'SUBMITTED'`; one of: `SUBMITTED`, `RETURNED`, `ACKNOWLEDGED` |
| `work_completed` | `nvarchar(10)` | no |  | one of: `YES`, `PARTIAL` |
| `unplanned_hazard_description` | `nvarchar(1000)` | yes |  |  |
| `incident_level` | `nvarchar(20)` | no |  | `N'NONE'`; one of: `NONE`, `NEAR_MISS`, `INCIDENT` |
| `incident_id` | `char(36)` | yes | FK |  |
| `site_left_safe` | `bit` | no |  |  |
| `notes` | `nvarchar(500)` | yes | **new** |  |
| `submitted_by_id` | `char(36)` | no | FK |  |
| `submitted_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `reviewed_by_id` | `char(36)` | yes | FK |  |
| `review_decision` | `nvarchar(20)` | yes |  | one of: `ACKNOWLEDGE`, `RETURN` |
| `review_comment` | `nvarchar(500)` | yes |  |  |
| `reviewed_at` | `datetime2(3)` | yes |  |  |

Constraints: unique (permit_id, revision) · check `CK_permit_completion_reports_review`: `([review_decision] IS NULL AND [reviewed_by_id] IS NULL AND [reviewed_at] IS NULL) OR ([review_decision] IS NOT NULL AND [reviewed_by_id] IS NOT NULL AND [reviewed_at] IS NOT NULL)` · check `CK_permit_completion_reports_return_reason`: `[review_decision] IS NULL OR [review_decision] = N'ACKNOWLEDGE' OR LEN(ISNULL([review_comment], N'')) >= 5` · index (organization_id, status)

Points to: `organizations`, `permits`, `incidents`, `users`  
Referenced by: `permit_completion_report_hazards`

#### `permit_completion_report_hazards`

For each planned hazard of the permit: whether its controls worked, with a comment when they did not fully work. *(Proposed (prototype stores it); 6 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `report_id` | `char(36)` | no | FK |  |
| `risk_assessment_id` | `char(36)` | yes | FK |  |
| `hazard_description` | `nvarchar(500)` | no |  |  |
| `controls_worked` | `nvarchar(10)` | no |  | one of: `YES`, `PARTLY`, `NO` |
| `comment` | `nvarchar(500)` | yes |  |  |

Constraints: check `CK_permit_completion_report_hazards_comment`: `[controls_worked] = N'YES' OR LEN(ISNULL([comment], N'')) >= 5` · index (report_id)

Points to: `permit_completion_reports`, `risk_assessments`  
Referenced by: nothing

#### `organization_settings`

Company Admin settings the prototype saves in the browser: default and maximum task length, which Admin notifications appear, expiry alert lead time and support contact. *(Proposed (prototype stores it); 8 columns; key: organization_id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `organization_id` | `char(36)` | no | PK, FK |  |
| `default_task_hours` | `int` | no |  | `8` |
| `maximum_task_hours` | `int` | no |  | `24` |
| `admin_notification_options` | `nvarchar(max)` | yes |  |  |
| `expiry_alert_lead_minutes` | `int` | yes |  |  |
| `support_contact` | `nvarchar(300)` | yes |  |  |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `version` | `int` | no |  | `1` |

Constraints: check `CK_organization_settings_hours`: `[default_task_hours] > 0 AND [maximum_task_hours] >= [default_task_hours]`

Points to: `organizations`  
Referenced by: nothing

### 3.9 Platform Owner (commercial) (12 tables)

```mermaid
erDiagram
    commercial_requests {
        char id PK
    }
    commercial_lead_events {
        char id PK
        char request_id FK
    }
    commercial_customers {
        char id PK
        char request_id FK, UK
        nvarchar billing_key UK
    }
    quotations {
        char id PK
        char customer_id FK
    }
    agreements {
        char id PK
        char customer_id FK
        char quotation_id FK, UK
    }
    invoices {
        char id PK
        nvarchar number UK
        char agreement_id FK, UK
    }
    payments {
        char id PK
        char invoice_id FK, UK
        nvarchar provider_ref UK
        nvarchar reference UK
    }
    commercial_billing_profiles {
        nvarchar owner_key PK
    }
    payment_checkout_sessions {
        char id PK
        char invoice_id FK
        nvarchar provider_session_id UK
    }
    payment_webhook_events {
        nvarchar id PK
    }
    commercial_audit_events {
        char id PK
    }
    commercial_operations {
        nvarchar id PK
    }
    commercial_lead_events }o--|| commercial_requests : "follows up"
    commercial_customers |o--|| commercial_requests : "created from"
    quotations }o--|| commercial_customers : "offered to"
    agreements }o--|| commercial_customers : "signed by"
    agreements |o--|| quotations : "made from"
    invoices |o--|| agreements : "bills"
    payments |o--|| invoices : "settles"
    payment_checkout_sessions }o--|| invoices : "pays through"
```

Keys only (PK, FK, UK). Relationships drawn are the ones inside this group; links to other groups are listed per table below.

#### `commercial_requests`

A public demo request or a company quotation/renewal request. No account, agreement or permit access is created by it. *(Proposed (prototype stores it); 13 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `kind` | `nvarchar(20)` | no |  | one of: `DEMO`, `QUOTATION`, `RENEWAL` |
| `owner_key` | `nvarchar(300)` | yes |  |  |
| `company_name` | `nvarchar(120)` | no |  |  |
| `contact_name` | `nvarchar(80)` | yes |  |  |
| `email` | `nvarchar(100)` | no |  |  |
| `phone` | `nvarchar(30)` | yes |  |  |
| `address` | `nvarchar(300)` | yes |  |  |
| `needs` | `nvarchar(1200)` | yes |  |  |
| `sites` | `int` | yes |  |  |
| `people` | `int` | yes |  |  |
| `consent` | `bit` | yes |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |

Constraints: check `CK_commercial_requests_kind_fields`: `([kind] = N'DEMO' AND [contact_name] IS NOT NULL AND [sites] IS NOT NULL AND [people] IS NOT NULL AND [consent] = 1) OR ([kind] <> N'DEMO' AND [owner_key] IS NOT NULL)`

Points to: nothing  
Referenced by: `commercial_lead_events`, `commercial_customers`

#### `commercial_lead_events`

Append-only follow-up on a request. A request with no event is New; the flow is contacted, then demonstration done, then closed. *(Proposed (prototype stores it); 5 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `request_id` | `char(36)` | no | FK |  |
| `status` | `nvarchar(20)` | no |  | one of: `CONTACTED`, `DEMO_DONE`, `CLOSED` |
| `note` | `nvarchar(500)` | no |  |  |
| `occurred_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |

Constraints: check `CK_commercial_lead_events_note`: `LEN([note]) >= 10` · index (request_id, occurred_at)

Points to: `commercial_requests`  
Referenced by: nothing

#### `commercial_customers`

The commercial customer record created from a contacted request, with billing details. It is not a company installation and grants no operational access. *(Proposed (prototype stores it); 6 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `request_id` | `char(36)` | no | FK, UQ |  |
| `name` | `nvarchar(120)` | no |  |  |
| `email` | `nvarchar(100)` | no |  |  |
| `billing_key` | `nvarchar(300)` | yes | UQ |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |

Points to: `commercial_requests`  
Referenced by: `quotations`, `agreements`

#### `quotations`

A price offer. Money is stored in integer minor units with an ISO currency. Pilot terms, if any, are written in the scope text. *(Proposed (prototype stores it); 12 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `customer_id` | `char(36)` | no | FK |  |
| `status` | `nvarchar(20)` | no |  | `N'DRAFT'`; one of: `DRAFT`, `SENT`, `ACCEPTED`, `DECLINED` |
| `total_minor` | `bigint` | no |  |  |
| `currency` | `nchar(3)` | no |  | one of: `JOD`, `USD` |
| `sites` | `int` | no |  |  |
| `users` | `int` | no |  |  |
| `valid_until` | `date` | no |  |  |
| `scope` | `nvarchar(1200)` | no |  |  |
| `evidence` | `nvarchar(500)` | yes |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `updated_at` | `datetime2(3)` | yes |  |  |

Constraints: check `CK_quotations_amount`: `[total_minor] > 0 AND [total_minor] <= 1000000000000` · check `CK_quotations_limits`: `[sites] BETWEEN 1 AND 10000 AND [users] BETWEEN 1 AND 100000` · check `CK_quotations_evidence`: `([status] = N'DRAFT') OR (LEN(ISNULL([evidence], N'')) >= 10)` · check `CK_quotations_scope`: `LEN([scope]) >= 10` · index (customer_id, status)

Points to: `commercial_customers`  
Referenced by: `agreements`

#### `agreements`

The agreement made from an accepted quotation. Its start and end dates define the term (the annual offering). One agreement per quotation. *(Proposed (prototype stores it); 9 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `customer_id` | `char(36)` | no | FK |  |
| `quotation_id` | `char(36)` | no | FK, UQ |  |
| `start_date` | `date` | no |  |  |
| `end_date` | `date` | no |  |  |
| `status` | `nvarchar(30)` | no |  | `N'PENDING_PAYMENT'`; one of: `PENDING_PAYMENT`, `PAID_AWAITING_SETUP`, `ACTIVE` |
| `setup_evidence` | `nvarchar(500)` | yes |  |  |
| `setup_recorded_at` | `datetime2(3)` | yes |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |

Constraints: check `CK_agreements_term`: `[end_date] > [start_date]` · check `CK_agreements_setup`: `([status] <> N'ACTIVE') OR (LEN(ISNULL([setup_evidence], N'')) >= 10 AND [setup_recorded_at] IS NOT NULL)` · index (customer_id, start_date, end_date)

Points to: `commercial_customers`, `quotations`  
Referenced by: `invoices`

#### `invoices`

A preview invoice for an agreement. The amount is a snapshot of the accepted quotation. Not a tax invoice and not an email delivery. *(Proposed (prototype stores it); 8 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `number` | `nvarchar(100)` | no | UQ |  |
| `agreement_id` | `char(36)` | no | FK, UQ |  |
| `total_minor` | `bigint` | no |  |  |
| `currency` | `nchar(3)` | no |  | one of: `JOD`, `USD` |
| `status` | `nvarchar(20)` | no |  | `N'ISSUED'`; one of: `ISSUED`, `PAID` |
| `due_date` | `date` | no |  |  |
| `issued_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |

Constraints: check `CK_invoices_amount`: `[total_minor] > 0 AND [total_minor] <= 1000000000000`

Points to: `agreements`  
Referenced by: `payments`, `payment_checkout_sessions`

#### `payments`

The full payment of one invoice: a manually recorded bank transfer (not a verified bank receipt), or an online card payment confirmed by the payment provider's signed webhook (provider_ref holds the provider's payment id). *(Proposed (prototype stores it); 10 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `invoice_id` | `char(36)` | no | FK, UQ |  |
| `total_minor` | `bigint` | no |  |  |
| `currency` | `nchar(3)` | no |  | one of: `JOD`, `USD` |
| `method` | `nvarchar(20)` | no |  | `N'BANK_TRANSFER'`; one of: `BANK_TRANSFER`, `ONLINE_CARD` |
| `provider_ref` | `nvarchar(100)` | yes | UQ |  |
| `reference` | `nvarchar(100)` | no | UQ |  |
| `note` | `nvarchar(500)` | no |  |  |
| `paid_date` | `date` | no |  |  |
| `recorded_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |

Constraints: check `CK_payments_amount`: `[total_minor] > 0 AND [total_minor] <= 1000000000000` · check `CK_payments_text`: `LEN([reference]) >= 5 AND LEN([note]) >= 10`

Points to: `invoices`  
Referenced by: nothing

#### `commercial_billing_profiles`

The latest billing details a company Admin saved (legal name, billing email, address). One row per billing key (the Admin account); it is copied into quotation and renewal requests and grants no operational access. *(Proposed (prototype stores it); 5 columns; key: owner_key)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `owner_key` | `nvarchar(300)` | no | PK |  |
| `legal_name` | `nvarchar(120)` | no |  |  |
| `billing_email` | `nvarchar(100)` | no |  |  |
| `address` | `nvarchar(300)` | yes |  |  |
| `updated_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |

Constraints: check `CK_commercial_billing_profiles_name`: `LEN([legal_name]) >= 1`

Points to: nothing  
Referenced by: nothing

#### `payment_checkout_sessions`

A hosted checkout page opened at the payment provider for one invoice. It holds no card data; the invoice is paid only when the provider's signed webhook is verified. *(Proposed (prototype stores it); 10 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `invoice_id` | `char(36)` | no | FK |  |
| `provider` | `nvarchar(20)` | no |  | `N'STRIPE'`; one of: `STRIPE` |
| `provider_session_id` | `nvarchar(100)` | no | UQ |  |
| `amount_minor` | `bigint` | no |  |  |
| `currency` | `nchar(3)` | no |  | one of: `JOD`, `USD` |
| `status` | `nvarchar(20)` | no |  | `N'OPEN'`; one of: `OPEN`, `COMPLETED`, `EXPIRED` |
| `requested_by` | `nvarchar(100)` | no |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |
| `completed_at` | `datetime2(3)` | yes |  |  |

Constraints: check `CK_payment_checkout_sessions_amount`: `[amount_minor] > 0 AND [amount_minor] <= 1000000000000` · index (invoice_id, status)

Points to: `invoices`  
Referenced by: nothing

#### `payment_webhook_events`

Every signed event received from the payment provider, keyed by the provider's event id so a redelivered event is never applied twice. Only verified events are stored. *(Proposed (prototype stores it); 6 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `nvarchar(100)` | no | PK |  |
| `provider` | `nvarchar(20)` | no |  | `N'STRIPE'`; one of: `STRIPE` |
| `event_type` | `nvarchar(100)` | no |  |  |
| `outcome` | `nvarchar(30)` | no |  | one of: `APPLIED`, `IGNORED`, `REJECTED` |
| `detail` | `nvarchar(500)` | yes |  |  |
| `received_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |

Points to: nothing  
Referenced by: nothing

#### `commercial_audit_events`

Append-only history of commercial actions. The entity reference points at any commercial record, so it has no foreign key. *(Proposed (prototype stores it); 6 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `char(36)` | no | PK | `CONVERT(char(36), NEWID())` |
| `event_type` | `nvarchar(100)` | no |  |  |
| `entity_id` | `nvarchar(100)` | no |  |  |
| `note` | `nvarchar(1200)` | yes |  |  |
| `actor` | `nvarchar(200)` | no |  |  |
| `occurred_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |

Constraints: index (entity_id, occurred_at)

Points to: nothing  
Referenced by: nothing

#### `commercial_operations`

Idempotency keys for owner commands: the same key with the same payload returns the first result, a different payload is a conflict. *(Proposed (prototype stores it); 5 columns; key: id)*

| Column | Type | Null | Keys | Default / allowed values |
|---|---|---|---|---|
| `id` | `nvarchar(100)` | no | PK |  |
| `kind` | `nvarchar(30)` | no |  |  |
| `payload_hash` | `char(64)` | no |  |  |
| `result` | `nvarchar(max)` | no |  |  |
| `created_at` | `datetime2(3)` | no |  | `SYSUTCDATETIME()` |

Points to: nothing  
Referenced by: nothing

## 4. Tables

| # | Table | Group | Source | Columns | Key | Description |
|---|---|---|---|---|---|---|
| 1 | `agreements` | Platform Owner (commercial) | Proposed (prototype stores it) | 9 | id | The agreement made from an accepted quotation. Its start and end dates define the term (the annual offering). One agreement per quotation. |
| 2 | `AspNetUserClaims` | Organization & access | Historical DB only | 4 | Id | ASP.NET Identity: extra claims attached to a user. |
| 3 | `AspNetUserLogins` | Organization & access | Historical DB only | 4 | LoginProvider + ProviderKey | ASP.NET Identity: external login providers linked to a user. |
| 4 | `AspNetUserTokens` | Organization & access | Historical DB only | 4 | UserId + LoginProvider + Name | ASP.NET Identity: stored tokens for a user. |
| 5 | `attachments` | System & messages | Historical DB only | 26 | id | Uploaded files (stored by key, hashed) attached to permits, incidents, evidence and more. |
| 6 | `audit_logs` | System & messages | Prototype + historical DB | 12 | id | Who did what to which record, with before and after values. |
| 7 | `checklist_template_items` | Permit setup | Historical DB only | 13 | id | The questions of a checklist template, with answer type and limits. |
| 8 | `checklist_templates` | Permit setup | Prototype + historical DB | 9 | id | Versioned safety checklists attached to a permit type. |
| 9 | `commercial_audit_events` | Platform Owner (commercial) | Proposed (prototype stores it) | 6 | id | Append-only history of commercial actions. The entity reference points at any commercial record, so it has no foreign key. |
| 10 | `commercial_billing_profiles` | Platform Owner (commercial) | Proposed (prototype stores it) | 5 | owner_key | The latest billing details a company Admin saved (legal name, billing email, address). One row per billing key (the Admin account); it is copied into quotation and renewal requests and grants no operational access. |
| 11 | `commercial_customers` | Platform Owner (commercial) | Proposed (prototype stores it) | 6 | id | The commercial customer record created from a contacted request, with billing details. It is not a company installation and grants no operational access. |
| 12 | `commercial_lead_events` | Platform Owner (commercial) | Proposed (prototype stores it) | 5 | id | Append-only follow-up on a request. A request with no event is New; the flow is contacted, then demonstration done, then closed. |
| 13 | `commercial_operations` | Platform Owner (commercial) | Proposed (prototype stores it) | 5 | id | Idempotency keys for owner commands: the same key with the same payload returns the first result, a different payload is a conflict. |
| 14 | `commercial_requests` | Platform Owner (commercial) | Proposed (prototype stores it) | 13 | id | A public demo request or a company quotation/renewal request. No account, agreement or permit access is created by it. |
| 15 | `contact_messages` | System & messages | Prototype + historical DB | 12 | id | Messages sent from the public Contact form, with read state. |
| 16 | `contractors` | Sites & contractors | Historical DB only | 20 | id | External contractor companies with approval, certification and insurance details. |
| 17 | `corrective_action_verifications` | Incidents & follow-up | Prototype + historical DB | 10 | id | The HSE verification decisions for a corrective action, per cycle. |
| 18 | `corrective_actions` | Incidents & follow-up | Prototype + historical DB | 22 | id | Actions that must be done after an incident or inspection finding. |
| 19 | `email_change_deliveries` | Organization & access | Historical DB only | 14 | id | Queue of verification emails to send, with retry and lease state. |
| 20 | `email_change_requests` | Organization & access | Historical DB only | 9 | id | A user asking to change their sign-in email, with its status and expiry. |
| 21 | `email_change_verifications` | Organization & access | Historical DB only | 7 | id | One verification token per address (old and new) for an email change. |
| 22 | `email_outbox` | System & messages | Proposed (prototype stores it) | 12 | id | Email waiting to be sent, being retried, sent or given up on. A row is created together with the event that caused it (idempotency key), a background job delivers it with retries, and the message text is erased as soon as it is sent or abandoned so that links and tokens do not stay at rest. |
| 23 | `hazard_categories` | Permit setup | Historical DB only | 8 | id | Categories used to group hazards. |
| 24 | `hazards` | Permit setup | Historical DB only | 9 | id | The hazard library with typical controls. |
| 25 | `idempotency_requests` | System & messages | Historical DB only | 12 | id | Remembered request keys so a repeated request is answered once. |
| 26 | `incidents` | Incidents & follow-up | Prototype + historical DB | 21 | id | Incidents and near misses, with investigation, root cause and closure. |
| 27 | `inspection_findings` | Incidents & follow-up | Historical DB only | 5 | id | Findings recorded during an inspection. |
| 28 | `inspections` | Incidents & follow-up | Historical DB only | 14 | id | Scheduled and completed inspections of a site or work area. |
| 29 | `invoices` | Platform Owner (commercial) | Proposed (prototype stores it) | 8 | id | A preview invoice for an agreement. The amount is a snapshot of the accepted quotation. Not a tax invoice and not an email delivery. |
| 30 | `membership_roles` | Organization & access | Historical DB only | 6 | id | Roles granted to a membership, optionally limited to one site. |
| 31 | `notifications` | System & messages | Prototype + historical DB | 11 | id | Messages shown to a user about a permit, incident or action. |
| 32 | `organization_memberships` | Organization & access | Prototype + historical DB | 8 | id | A user belonging to the company, with employee number and optional contractor. |
| 33 | `organization_settings` | Tasks & final reports | Proposed (prototype stores it) | 8 | organization_id | Company Admin settings the prototype saves in the browser: default and maximum task length, which Admin notifications appear, expiry alert lead time and support contact. |
| 34 | `organizations` | Organization & access | Historical DB only | 18 | id | The single company that owns this installation: legal name, address, time zone. |
| 35 | `payment_checkout_sessions` | Platform Owner (commercial) | Proposed (prototype stores it) | 10 | id | A hosted checkout page opened at the payment provider for one invoice. It holds no card data; the invoice is paid only when the provider's signed webhook is verified. |
| 36 | `payment_webhook_events` | Platform Owner (commercial) | Proposed (prototype stores it) | 6 | id | Every signed event received from the payment provider, keyed by the provider's event id so a redelivered event is never applied twice. Only verified events are stored. |
| 37 | `payments` | Platform Owner (commercial) | Proposed (prototype stores it) | 10 | id | The full payment of one invoice: a manually recorded bank transfer (not a verified bank receipt), or an online card payment confirmed by the payment provider's signed webhook (provider_ref holds the provider's payment id). |
| 38 | `permissions` | Organization & access | Historical DB only | 4 | id | Named permissions that roles can be granted. |
| 39 | `permit_approvals` | Permits | Prototype + historical DB | 15 | id | One approval step of a review cycle: who must decide and what they decided. |
| 40 | `permit_checklist_responses` | Permits | Prototype + historical DB | 11 | id | The answers a worker gave to the checklist items of a permit. |
| 41 | `permit_completion_report_hazards` | Tasks & final reports | Proposed (prototype stores it) | 6 | id | For each planned hazard of the permit: whether its controls worked, with a comment when they did not fully work. |
| 42 | `permit_completion_reports` | Tasks & final reports | Proposed (prototype stores it) | 17 | id | The worker's final work report on an Active or Expired permit, one row per revision, with the supervisor's acknowledgment or return. |
| 43 | `permit_extensions` | Permits | Historical DB only | 11 | id | Requests to extend a permit past its planned end, and the decision. |
| 44 | `permit_isolations` | Safety controls | Prototype + historical DB | 14 | id | Isolation (lock-out / tag-out) records for a permit and their verification. |
| 45 | `permit_number_sequences` | Permit setup | Historical DB only | 3 | organization_id | The running counter and prefix used to number permits. |
| 46 | `permit_passports` | Safety controls | Prototype + historical DB | 7 | id | Links between a permit and the safety passports of the people on it. |
| 47 | `permit_resume_requests` | Safety controls | Prototype + historical DB | 15 | id | A request to resume a suspended permit and the decision with its evidence. |
| 48 | `permit_review_cycles` | Permits | Prototype + historical DB | 12 | id | Each review round of a permit, with a snapshot of what was submitted. |
| 49 | `permit_revisions` | Permits | Prototype + historical DB | 9 | id | Numbered revisions of a permit with what changed and why. |
| 50 | `permit_safety_gates` | Safety controls | Prototype + historical DB | 13 | id | Checks a permit must clear (for example a gas test), with verification evidence. |
| 51 | `permit_status_transitions` | Permit setup | Historical DB only | 2 | from_status + to_status | The allowed moves from one permit status to the next. |
| 52 | `permit_suspensions` | Safety controls | Prototype + historical DB | 10 | id | Times a permit was suspended, why, and when it resumed. |
| 53 | `permit_type_approval_steps` | Permit setup | Historical DB only | 8 | id | The ordered approval steps and required role for each permit type. |
| 54 | `permit_types` | Permit setup | Prototype + historical DB | 15 | id | Kinds of work permit (code, validity hours, whether isolation or gas test is required). |
| 55 | `permit_workers` | Permits | Prototype + historical DB | 10 | id | Workers named on a permit, with briefing acknowledgement and attendance. briefing_review_cycle records which review cycle the briefing belongs to (a composite link to permit_review_cycles, not drawn as a single-column key). |
| 56 | `permits` | Permits | Prototype + historical DB | 45 | id | The work permit itself: scope, schedule, people, status and closure. |
| 57 | `quotations` | Platform Owner (commercial) | Proposed (prototype stores it) | 12 | id | A price offer. Money is stored in integer minor units with an ISO currency. Pilot terms, if any, are written in the scope text. |
| 58 | `risk_assessments` | Permits | Prototype + historical DB | 26 | id | Hazards assessed for a permit: risk before and after controls. |
| 59 | `risk_indicators` | Sites & contractors | Prototype + historical DB | 11 | id | Descriptive risk indicators an analyst records for a site. |
| 60 | `risk_matrices` | Permit setup | Historical DB only | 10 | id | Risk matrices: severity and likelihood levels and the acceptable residual score. |
| 61 | `risk_matrix_bands` | Permit setup | Historical DB only | 5 | id | Score ranges that map to a risk level (Low, Medium, High, Critical) in a matrix. |
| 62 | `risk_register_entries` | Sites & contractors | Prototype + historical DB | 16 | id | The risk register: hazards found on site with severity, likelihood and controls. |
| 63 | `role_permissions` | Organization & access | Historical DB only | 2 | role_id + permission_id | Which permissions each role holds. |
| 64 | `roles` | Organization & access | Prototype + historical DB | 7 | id | The role definitions (Worker, Supervisor, Safety Officer, Admin and the bootstrap system admin). |
| 65 | `safety_passports` | Sites & contractors | Prototype + historical DB | 14 | id | Training and competency records (safety passports) for people at a site. |
| 66 | `sessions` | Organization & access | Historical DB only | 8 | id | Server sessions: token hash, expiry and revocation per user. |
| 67 | `simops_conflicts` | Safety controls | Prototype + historical DB | 17 | id | Two permits planned in the same area at overlapping times, and their review. |
| 68 | `sites` | Sites & contractors | Prototype + historical DB | 13 | id | Physical sites of the company, with code, address, coordinates and status. |
| 69 | `stop_work_cases` | Safety controls | Prototype + historical DB | 17 | id | Stop-work reports against a permit, with the conditions needed to resume. |
| 70 | `task_hazards` | Tasks & final reports | Proposed (prototype stores it) | 11 | id | Planned hazards and controls recorded when a task is created. Scores are derived by the backend (likelihood x severity), never taken from the browser. |
| 71 | `task_meetings` | Tasks & final reports | Proposed (prototype stores it) | 10 | id | A Zoom meeting a supervisor created for one task (for example a toolbox talk). Only the join link is kept; the host start link and Zoom credentials are never stored. One meeting per task. |
| 72 | `task_recommendations` | Tasks & final reports | Proposed (prototype stores it) | 8 | id | Append-only history of the Safety Officer's answer on a task's planned hazards (recommend or return, with a reason when returned). |
| 73 | `task_workers` | Tasks & final reports | Proposed (prototype stores it) | 3 | task_id + worker_id | The named workers of a task (1 to 50, counted by the backend). One row per worker; each worker prepares a separate permit. |
| 74 | `tasks` | Tasks & final reports | Proposed (prototype stores it) | 15 | id | A supervisor task: scope, place, schedule and its safety stage. Each named worker later prepares a separate permit. Browser key safePermitWorkAssignments:v1. |
| 75 | `user_roles` | Organization & access | Historical DB only | 4 | user_id + role_id | Company-wide roles granted to a user, and who granted them. |
| 76 | `users` | Organization & access | Prototype + historical DB | 29 | id | Every person who can sign in, with login security fields and profile details. |
| 77 | `work_areas` | Sites & contractors | Prototype + historical DB | 11 | id | Work areas where permits apply, optionally inside a zone. |
| 78 | `zone_risk_observations` | Sites & contractors | Prototype + historical DB | 14 | id | Risk observations recorded for a zone. |
| 79 | `zones` | Sites & contractors | Prototype + historical DB | 9 | id | Named zones inside a site. |

## 5. Relations

Each row is one foreign key: the column on the child table that points to the primary key of the parent table.

| # | Child table | Column | Parent table | Child side | Parent side | Meaning |
|---|---|---|---|---|---|---|
| 1 | `AspNetUserClaims` | `UserId` | `users` | zero or more | exactly one | belongs to |
| 2 | `AspNetUserLogins` | `UserId` | `users` | zero or more | exactly one | belongs to |
| 3 | `AspNetUserTokens` | `UserId` | `users` | zero or more | exactly one | belongs to |
| 4 | `attachments` | `contractor_id` | `contractors` | zero or more | zero or one | refers to |
| 5 | `attachments` | `action_verification_id` | `corrective_action_verifications` | zero or more | zero or one | action verification |
| 6 | `attachments` | `corrective_action_id` | `corrective_actions` | zero or more | zero or one | refers to |
| 7 | `attachments` | `incident_id` | `incidents` | zero or more | zero or one | refers to |
| 8 | `attachments` | `inspection_id` | `inspections` | zero or more | zero or one | refers to |
| 9 | `attachments` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 10 | `attachments` | `checklist_response_id` | `permit_checklist_responses` | zero or more | zero or one | checklist response |
| 11 | `attachments` | `isolation_id` | `permit_isolations` | zero or more | zero or one | isolation |
| 12 | `attachments` | `resume_request_id` | `permit_resume_requests` | zero or more | zero or one | resume request |
| 13 | `attachments` | `safety_gate_id` | `permit_safety_gates` | zero or more | zero or one | safety gate |
| 14 | `attachments` | `permit_id` | `permits` | zero or more | zero or one | for permit |
| 15 | `attachments` | `risk_assessment_id` | `risk_assessments` | zero or more | zero or one | refers to |
| 16 | `attachments` | `safety_passport_id` | `safety_passports` | zero or more | zero or one | refers to |
| 17 | `attachments` | `stop_work_case_id` | `stop_work_cases` | zero or more | zero or one | stop work case |
| 18 | `attachments` | `uploaded_by_id` | `users` | zero or more | exactly one | uploaded by |
| 19 | `attachments` | `user_id` | `users` | zero or more | zero or one | belongs to |
| 20 | `audit_logs` | `organization_id` | `organizations` | zero or more | zero or one | belongs to |
| 21 | `audit_logs` | `actor_user_id` | `users` | zero or more | zero or one | actor user |
| 22 | `checklist_template_items` | `template_id` | `checklist_templates` | zero or more | exactly one | part of |
| 23 | `checklist_templates` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 24 | `checklist_templates` | `permit_type_id` | `permit_types` | zero or more | exactly one | refers to |
| 25 | `contact_messages` | `organization_id` | `organizations` | zero or more | zero or one | belongs to |
| 26 | `contact_messages` | `read_by_id` | `users` | zero or more | zero or one | read by |
| 27 | `contact_messages` | `submitted_by_id` | `users` | zero or more | zero or one | submitted by |
| 28 | `contractors` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 29 | `contractors` | `approved_by_id` | `users` | zero or more | zero or one | approved by |
| 30 | `corrective_action_verifications` | `corrective_action_id` | `corrective_actions` | zero or more | exactly one | part of |
| 31 | `corrective_action_verifications` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 32 | `corrective_action_verifications` | `reviewer_id` | `users` | zero or more | exactly one | reviewer |
| 33 | `corrective_actions` | `incident_id` | `incidents` | zero or more | zero or one | refers to |
| 34 | `corrective_actions` | `inspection_finding_id` | `inspection_findings` | zero or more | zero or one | refers to |
| 35 | `corrective_actions` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 36 | `corrective_actions` | `site_id` | `sites` | zero or more | zero or one | located at |
| 37 | `corrective_actions` | `completed_by_id` | `users` | zero or more | zero or one | completed by |
| 38 | `corrective_actions` | `responsible_person_id` | `users` | zero or more | exactly one | responsible person |
| 39 | `email_change_deliveries` | `verification_id` | `email_change_verifications` | zero or one | exactly one | verification |
| 40 | `email_change_requests` | `user_id` | `users` | zero or more | exactly one | belongs to |
| 41 | `email_change_verifications` | `request_id` | `email_change_requests` | zero or more | exactly one | request |
| 42 | `hazard_categories` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 43 | `hazards` | `category_id` | `hazard_categories` | zero or more | exactly one | category |
| 44 | `hazards` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 45 | `idempotency_requests` | `email_change_request_id` | `email_change_requests` | zero or more | zero or one | refers to |
| 46 | `idempotency_requests` | `actor_user_id` | `users` | zero or more | exactly one | actor user |
| 47 | `incidents` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 48 | `incidents` | `permit_id` | `permits` | zero or more | zero or one | for permit |
| 49 | `incidents` | `site_id` | `sites` | zero or more | exactly one | located at |
| 50 | `incidents` | `closed_by_id` | `users` | zero or more | zero or one | closed by |
| 51 | `incidents` | `investigation_lead_id` | `users` | zero or more | zero or one | investigation lead |
| 52 | `incidents` | `reported_by_id` | `users` | zero or more | exactly one | reported by |
| 53 | `incidents` | `work_area_id` | `work_areas` | zero or more | zero or one | located at |
| 54 | `inspection_findings` | `inspection_id` | `inspections` | zero or more | exactly one | part of |
| 55 | `inspections` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 56 | `inspections` | `permit_id` | `permits` | zero or more | zero or one | for permit |
| 57 | `inspections` | `site_id` | `sites` | zero or more | exactly one | located at |
| 58 | `inspections` | `inspector_id` | `users` | zero or more | exactly one | inspector |
| 59 | `inspections` | `work_area_id` | `work_areas` | zero or more | zero or one | located at |
| 60 | `membership_roles` | `membership_id` | `organization_memberships` | zero or more | exactly one | membership |
| 61 | `membership_roles` | `role_id` | `roles` | zero or more | exactly one | refers to |
| 62 | `membership_roles` | `site_id` | `sites` | zero or more | zero or one | located at |
| 63 | `membership_roles` | `granted_by_id` | `users` | zero or more | zero or one | granted by |
| 64 | `notifications` | `corrective_action_id` | `corrective_actions` | zero or more | zero or one | refers to |
| 65 | `notifications` | `incident_id` | `incidents` | zero or more | zero or one | refers to |
| 66 | `notifications` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 67 | `notifications` | `permit_id` | `permits` | zero or more | zero or one | for permit |
| 68 | `notifications` | `recipient_id` | `users` | zero or more | exactly one | recipient |
| 69 | `organization_memberships` | `contractor_id` | `contractors` | zero or more | zero or one | refers to |
| 70 | `organization_memberships` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 71 | `organization_memberships` | `user_id` | `users` | zero or more | exactly one | belongs to |
| 72 | `permit_approvals` | `review_cycle_record_id` | `permit_review_cycles` | zero or more | zero or one | review cycle record |
| 73 | `permit_approvals` | `permit_id` | `permits` | zero or more | exactly one | part of |
| 74 | `permit_approvals` | `required_role_id` | `roles` | zero or more | exactly one | required role |
| 75 | `permit_approvals` | `assigned_reviewer_id` | `users` | zero or more | zero or one | assigned reviewer |
| 76 | `permit_approvals` | `decided_by_id` | `users` | zero or more | zero or one | decided by |
| 77 | `permit_checklist_responses` | `template_item_id` | `checklist_template_items` | zero or more | exactly one | template item |
| 78 | `permit_checklist_responses` | `permit_id` | `permits` | zero or more | exactly one | part of |
| 79 | `permit_checklist_responses` | `completed_by_id` | `users` | zero or more | zero or one | completed by |
| 80 | `permit_extensions` | `permit_id` | `permits` | zero or more | exactly one | part of |
| 81 | `permit_extensions` | `decided_by_id` | `users` | zero or more | zero or one | decided by |
| 82 | `permit_extensions` | `requested_by_id` | `users` | zero or more | exactly one | requested by |
| 83 | `permit_isolations` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 84 | `permit_isolations` | `permit_id` | `permits` | zero or more | exactly one | part of |
| 85 | `permit_isolations` | `verified_by_id` | `users` | zero or more | zero or one | verified by |
| 86 | `permit_isolations` | `verifier_id` | `users` | zero or more | zero or one | verifier |
| 87 | `permit_number_sequences` | `organization_id` | `organizations` | zero or one | exactly one | belongs to |
| 88 | `permit_passports` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 89 | `permit_passports` | `permit_id` | `permits` | zero or more | exactly one | part of |
| 90 | `permit_passports` | `passport_id` | `safety_passports` | zero or more | exactly one | passport |
| 91 | `permit_passports` | `site_id` | `sites` | zero or more | exactly one | located at |
| 92 | `permit_passports` | `linked_by_id` | `users` | zero or more | exactly one | linked by |
| 93 | `permit_resume_requests` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 94 | `permit_resume_requests` | `suspension_id` | `permit_suspensions` | zero or more | exactly one | suspension |
| 95 | `permit_resume_requests` | `permit_id` | `permits` | zero or more | exactly one | part of |
| 96 | `permit_resume_requests` | `decided_by_id` | `users` | zero or more | zero or one | decided by |
| 97 | `permit_resume_requests` | `requested_by_id` | `users` | zero or more | exactly one | requested by |
| 98 | `permit_review_cycles` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 99 | `permit_review_cycles` | `permit_id` | `permits` | zero or more | exactly one | part of |
| 100 | `permit_review_cycles` | `started_by_id` | `users` | zero or more | exactly one | started by |
| 101 | `permit_revisions` | `permit_id` | `permits` | zero or more | exactly one | part of |
| 102 | `permit_revisions` | `approved_by_id` | `users` | zero or more | zero or one | approved by |
| 103 | `permit_revisions` | `changed_by_id` | `users` | zero or more | exactly one | changed by |
| 104 | `permit_safety_gates` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 105 | `permit_safety_gates` | `permit_id` | `permits` | zero or more | exactly one | part of |
| 106 | `permit_safety_gates` | `reviewer_id` | `users` | zero or more | zero or one | reviewer |
| 107 | `permit_safety_gates` | `verified_by_id` | `users` | zero or more | zero or one | verified by |
| 108 | `permit_suspensions` | `permit_id` | `permits` | zero or more | exactly one | part of |
| 109 | `permit_suspensions` | `resume_requested_by_id` | `users` | zero or more | zero or one | resume requested by |
| 110 | `permit_suspensions` | `resumed_by_id` | `users` | zero or more | zero or one | resumed by |
| 111 | `permit_suspensions` | `suspended_by_id` | `users` | zero or more | exactly one | suspended by |
| 112 | `permit_type_approval_steps` | `permit_type_id` | `permit_types` | zero or more | exactly one | part of |
| 113 | `permit_type_approval_steps` | `required_role_id` | `roles` | zero or more | exactly one | required role |
| 114 | `permit_types` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 115 | `permit_types` | `risk_matrix_id` | `risk_matrices` | zero or more | zero or one | risk matrix |
| 116 | `permit_workers` | `permit_id` | `permits` | zero or more | exactly one | part of |
| 117 | `permit_workers` | `worker_id` | `users` | zero or more | exactly one | worker |
| 118 | `permits` | `checklist_template_id` | `checklist_templates` | zero or more | zero or one | refers to |
| 119 | `permits` | `contractor_id` | `contractors` | zero or more | zero or one | refers to |
| 120 | `permits` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 121 | `permits` | `permit_type_id` | `permit_types` | zero or more | exactly one | refers to |
| 122 | `permits` | `site_id` | `sites` | zero or more | exactly one | located at |
| 123 | `permits` | `closed_by_id` | `users` | zero or more | zero or one | closed by |
| 124 | `permits` | `issued_by_id` | `users` | zero or more | zero or one | issued by |
| 125 | `permits` | `requested_by_id` | `users` | zero or more | exactly one | requested by |
| 126 | `permits` | `supervisor_id` | `users` | zero or more | zero or one | supervisor |
| 127 | `permits` | `work_area_id` | `work_areas` | zero or more | exactly one | located at |
| 128 | `risk_assessments` | `hazard_id` | `hazards` | zero or more | zero or one | refers to |
| 129 | `risk_assessments` | `permit_id` | `permits` | zero or more | exactly one | for permit |
| 130 | `risk_assessments` | `risk_matrix_id` | `risk_matrices` | zero or more | exactly one | risk matrix |
| 131 | `risk_assessments` | `created_by_id` | `users` | zero or more | exactly one | created by |
| 132 | `risk_assessments` | `responsible_person_id` | `users` | zero or more | zero or one | responsible person |
| 133 | `risk_assessments` | `reviewed_by_id` | `users` | zero or more | zero or one | reviewed by |
| 134 | `risk_indicators` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 135 | `risk_indicators` | `site_id` | `sites` | zero or more | exactly one | located at |
| 136 | `risk_indicators` | `analyst_id` | `users` | zero or more | exactly one | analyst |
| 137 | `risk_matrices` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 138 | `risk_matrix_bands` | `matrix_id` | `risk_matrices` | zero or more | exactly one | matrix |
| 139 | `risk_register_entries` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 140 | `risk_register_entries` | `permit_id` | `permits` | zero or more | zero or one | for permit |
| 141 | `risk_register_entries` | `risk_matrix_id` | `risk_matrices` | zero or more | exactly one | risk matrix |
| 142 | `risk_register_entries` | `site_id` | `sites` | zero or more | exactly one | located at |
| 143 | `risk_register_entries` | `owner_user_id` | `users` | zero or more | exactly one | owner user |
| 144 | `risk_register_entries` | `work_area_id` | `work_areas` | zero or more | zero or one | located at |
| 145 | `role_permissions` | `permission_id` | `permissions` | zero or more | exactly one | refers to |
| 146 | `role_permissions` | `role_id` | `roles` | zero or more | exactly one | part of |
| 147 | `safety_passports` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 148 | `safety_passports` | `site_id` | `sites` | zero or more | exactly one | located at |
| 149 | `safety_passports` | `subject_user_id` | `users` | zero or more | exactly one | subject user |
| 150 | `safety_passports` | `verified_by_id` | `users` | zero or more | zero or one | verified by |
| 151 | `sessions` | `user_id` | `users` | zero or more | exactly one | belongs to |
| 152 | `simops_conflicts` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 153 | `simops_conflicts` | `permit_a_id` | `permits` | zero or more | exactly one | permit a |
| 154 | `simops_conflicts` | `permit_b_id` | `permits` | zero or more | exactly one | permit b |
| 155 | `simops_conflicts` | `site_id` | `sites` | zero or more | exactly one | located at |
| 156 | `simops_conflicts` | `reported_by_id` | `users` | zero or more | zero or one | reported by |
| 157 | `simops_conflicts` | `reviewed_by_id` | `users` | zero or more | zero or one | reviewed by |
| 158 | `simops_conflicts` | `work_area_id` | `work_areas` | zero or more | zero or one | located at |
| 159 | `sites` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 160 | `stop_work_cases` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 161 | `stop_work_cases` | `suspension_id` | `permit_suspensions` | zero or more | zero or one | suspension |
| 162 | `stop_work_cases` | `permit_id` | `permits` | zero or more | exactly one | for permit |
| 163 | `stop_work_cases` | `closed_by_id` | `users` | zero or more | zero or one | closed by |
| 164 | `stop_work_cases` | `reported_by_id` | `users` | zero or more | exactly one | reported by |
| 165 | `stop_work_cases` | `reviewer_id` | `users` | zero or more | zero or one | reviewer |
| 166 | `user_roles` | `role_id` | `roles` | zero or more | exactly one | refers to |
| 167 | `user_roles` | `granted_by_id` | `users` | zero or more | zero or one | part of |
| 168 | `user_roles` | `user_id` | `users` | zero or more | exactly one | part of |
| 169 | `work_areas` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 170 | `work_areas` | `site_id` | `sites` | zero or more | exactly one | located at |
| 171 | `work_areas` | `zone_id` | `zones` | zero or more | zero or one | located at |
| 172 | `zone_risk_observations` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 173 | `zone_risk_observations` | `site_id` | `sites` | zero or more | exactly one | located at |
| 174 | `zone_risk_observations` | `recorded_by_id` | `users` | zero or more | exactly one | recorded by |
| 175 | `zone_risk_observations` | `zone_id` | `zones` | zero or more | zero or one | part of |
| 176 | `zones` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 177 | `zones` | `site_id` | `sites` | zero or more | exactly one | located at |
| 178 | `tasks` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 179 | `tasks` | `permit_type_id` | `permit_types` | zero or more | exactly one | of type |
| 180 | `tasks` | `site_id` | `sites` | zero or more | exactly one | at site |
| 181 | `tasks` | `work_area_id` | `work_areas` | zero or more | exactly one | in area |
| 182 | `tasks` | `supervisor_id` | `users` | zero or more | exactly one | assigned by |
| 183 | `task_workers` | `task_id` | `tasks` | zero or more | exactly one | names worker on |
| 184 | `task_workers` | `worker_id` | `users` | zero or more | exactly one | assigned worker |
| 185 | `task_hazards` | `task_id` | `tasks` | zero or more | exactly one | plans hazard for |
| 186 | `task_recommendations` | `task_id` | `tasks` | zero or more | exactly one | answers |
| 187 | `task_recommendations` | `decided_by_id` | `users` | zero or more | exactly one | decided by |
| 188 | `permits` | `task_id` | `tasks` | zero or more | zero or one | prepared for |
| 189 | `risk_assessments` | `task_hazard_id` | `task_hazards` | zero or more | zero or one | copied from |
| 190 | `permit_completion_reports` | `organization_id` | `organizations` | zero or more | exactly one | belongs to |
| 191 | `permit_completion_reports` | `permit_id` | `permits` | zero or more | exactly one | reports on |
| 192 | `permit_completion_reports` | `incident_id` | `incidents` | zero or more | zero or one | raised incident |
| 193 | `permit_completion_reports` | `submitted_by_id` | `users` | zero or more | exactly one | submitted by |
| 194 | `permit_completion_reports` | `reviewed_by_id` | `users` | zero or more | zero or one | reviewed by |
| 195 | `permit_completion_report_hazards` | `report_id` | `permit_completion_reports` | zero or more | exactly one | part of |
| 196 | `permit_completion_report_hazards` | `risk_assessment_id` | `risk_assessments` | zero or more | zero or one | about hazard |
| 197 | `organization_settings` | `organization_id` | `organizations` | zero or one | exactly one | configures |
| 198 | `commercial_lead_events` | `request_id` | `commercial_requests` | zero or more | exactly one | follows up |
| 199 | `commercial_customers` | `request_id` | `commercial_requests` | zero or one | exactly one | created from |
| 200 | `quotations` | `customer_id` | `commercial_customers` | zero or more | exactly one | offered to |
| 201 | `agreements` | `customer_id` | `commercial_customers` | zero or more | exactly one | signed by |
| 202 | `agreements` | `quotation_id` | `quotations` | zero or one | exactly one | made from |
| 203 | `invoices` | `agreement_id` | `agreements` | zero or one | exactly one | bills |
| 204 | `payments` | `invoice_id` | `invoices` | zero or one | exactly one | settles |
| 205 | `task_meetings` | `task_id` | `tasks` | zero or one | exactly one | has |
| 206 | `task_meetings` | `created_by_id` | `users` | zero or more | exactly one | created by |
| 207 | `payment_checkout_sessions` | `invoice_id` | `invoices` | zero or more | exactly one | pays through |

Composite company/site consistency keys of the historical database are shown once, as the single logical link they protect.

## 6. Files in this folder

| File | Purpose |
|---|---|
| `database-data.js` | The model: tables, columns, relationships, layout, rules, status maps, gaps. Edit this file; everything else follows. |
| `database.html`, `database.css`, `database.js` | The interactive documentation (five views). |
| `database.sql` | SQL Server DDL generated from the model, for review and download. Not executed. |
| `README.md` | This document. |

After changing `database-data.js`, regenerate `README.md` and `database.sql` so they match the page. The browser test `tests/database-docs-browser.test.cjs` checks the page against the data file.
