# SQL Server / EF Core database dictionary

Generated from the actual EF relational model. This is the schema migration foundation, not a claim that the prototype pages write these tables.

Defaults describe DATABASE configuration only: SQL expressions are verbatim, literal values use JSON notation, and `none` means no database default (not a CLR default).

## AspNetUserClaims

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| Id | int | False | none |
| ClaimType | nvarchar(max) | True | none |
| ClaimValue | nvarchar(max) | True | none |
| UserId | char(36) | False | none |

Keys and indexes:

- PK_AspNetUserClaims: UNIQUE (Id)
- IX_AspNetUserClaims_UserId: INDEX (UserId)

Relationships:

- FK_AspNetUserClaims_users_UserId: (UserId) -> users (id); delete=NoAction

## AspNetUserLogins

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| LoginProvider | nvarchar(450) | False | none |
| ProviderKey | nvarchar(450) | False | none |
| ProviderDisplayName | nvarchar(max) | True | none |
| UserId | char(36) | False | none |

Keys and indexes:

- PK_AspNetUserLogins: UNIQUE (LoginProvider, ProviderKey)
- IX_AspNetUserLogins_UserId: INDEX (UserId)

Relationships:

- FK_AspNetUserLogins_users_UserId: (UserId) -> users (id); delete=NoAction

## AspNetUserTokens

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| UserId | char(36) | False | none |
| LoginProvider | nvarchar(450) | False | none |
| Name | nvarchar(450) | False | none |
| Value | nvarchar(max) | True | none |

Keys and indexes:

- PK_AspNetUserTokens: UNIQUE (UserId, LoginProvider, Name)

Relationships:

- FK_AspNetUserTokens_users_UserId: (UserId) -> users (id); delete=NoAction

## attachments

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| action_verification_id | char(36) | True | none |
| checklist_response_id | char(36) | True | none |
| contractor_id | char(36) | True | none |
| corrective_action_id | char(36) | True | none |
| deleted_at | datetime2(3) | True | none |
| document_type | nvarchar(30) | False | none |
| file_size_bytes | bigint | False | none |
| incident_id | char(36) | True | none |
| inspection_id | char(36) | True | none |
| isolation_id | char(36) | True | none |
| mime_type | nvarchar(100) | False | none |
| organization_id | char(36) | False | none |
| original_filename | nvarchar(255) | False | none |
| permit_id | char(36) | True | none |
| resume_request_id | char(36) | True | none |
| risk_assessment_id | char(36) | True | none |
| safety_gate_id | char(36) | True | none |
| safety_passport_id | char(36) | True | none |
| sha256 | nchar(64) | False | none |
| stop_work_case_id | char(36) | True | none |
| storage_key | nvarchar(500) | False | none |
| upload_state | nvarchar(30) | False | "AVAILABLE" |
| uploaded_at | datetime2(3) | False | SYSUTCDATETIME() |
| uploaded_by_id | char(36) | False | none |
| user_id | char(36) | True | none |

Keys and indexes:

- PK_attachments: UNIQUE (id)
- IX_attachments_action_verification_id_organization_id: INDEX (action_verification_id, organization_id)
- IX_attachments_checklist_response_id: INDEX (checklist_response_id)
- IX_attachments_contractor_id: INDEX (contractor_id)
- IX_attachments_contractor_id_organization_id: INDEX (contractor_id, organization_id)
- IX_attachments_corrective_action_id: INDEX (corrective_action_id)
- IX_attachments_corrective_action_id_organization_id: INDEX (corrective_action_id, organization_id)
- IX_attachments_incident_id: INDEX (incident_id)
- IX_attachments_incident_id_organization_id: INDEX (incident_id, organization_id)
- IX_attachments_inspection_id: INDEX (inspection_id)
- IX_attachments_inspection_id_organization_id: INDEX (inspection_id, organization_id)
- IX_attachments_isolation_id_organization_id: INDEX (isolation_id, organization_id)
- IX_attachments_organization_id: INDEX (organization_id)
- IX_attachments_organization_id_uploaded_at: INDEX (organization_id, uploaded_at)
- IX_attachments_permit_id: INDEX (permit_id)
- IX_attachments_permit_id_organization_id: INDEX (permit_id, organization_id)
- IX_attachments_resume_request_id_organization_id: INDEX (resume_request_id, organization_id)
- IX_attachments_risk_assessment_id: INDEX (risk_assessment_id)
- IX_attachments_risk_assessment_id_organization_id: INDEX (risk_assessment_id, organization_id)
- IX_attachments_safety_gate_id_organization_id: INDEX (safety_gate_id, organization_id)
- IX_attachments_safety_passport_id_organization_id: INDEX (safety_passport_id, organization_id)
- IX_attachments_stop_work_case_id_organization_id: INDEX (stop_work_case_id, organization_id)
- IX_attachments_storage_key: UNIQUE INDEX (storage_key)
- IX_attachments_uploaded_by_id: INDEX (uploaded_by_id)
- IX_attachments_user_id: INDEX (user_id)

Relationships:

- FK_attachments_contractors_contractor_id_organization_id: (contractor_id, organization_id) -> contractors (id, organization_id); delete=NoAction
- FK_attachments_corrective_action_verifications_action_verification_id_organization_id: (action_verification_id, organization_id) -> corrective_action_verifications (id, organization_id); delete=NoAction
- FK_attachments_corrective_actions_corrective_action_id_organization_id: (corrective_action_id, organization_id) -> corrective_actions (id, organization_id); delete=NoAction
- FK_attachments_incidents_incident_id_organization_id: (incident_id, organization_id) -> incidents (id, organization_id); delete=NoAction
- FK_attachments_inspections_inspection_id_organization_id: (inspection_id, organization_id) -> inspections (id, organization_id); delete=NoAction
- FK_attachments_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction
- FK_attachments_permit_checklist_responses_checklist_response_id: (checklist_response_id) -> permit_checklist_responses (id); delete=NoAction
- FK_attachments_permit_isolations_isolation_id_organization_id: (isolation_id, organization_id) -> permit_isolations (id, organization_id); delete=NoAction
- FK_attachments_permit_resume_requests_resume_request_id_organization_id: (resume_request_id, organization_id) -> permit_resume_requests (id, organization_id); delete=NoAction
- FK_attachments_permit_safety_gates_safety_gate_id_organization_id: (safety_gate_id, organization_id) -> permit_safety_gates (id, organization_id); delete=NoAction
- FK_attachments_permits_permit_id_organization_id: (permit_id, organization_id) -> permits (id, organization_id); delete=NoAction
- FK_attachments_risk_assessments_risk_assessment_id_organization_id: (risk_assessment_id, organization_id) -> risk_assessments (id, organization_id); delete=NoAction
- FK_attachments_safety_passports_safety_passport_id_organization_id: (safety_passport_id, organization_id) -> safety_passports (id, organization_id); delete=NoAction
- FK_attachments_stop_work_cases_stop_work_case_id_organization_id: (stop_work_case_id, organization_id) -> stop_work_cases (id, organization_id); delete=NoAction
- FK_attachments_users_uploaded_by_id: (uploaded_by_id) -> users (id); delete=NoAction
- FK_attachments_users_user_id: (user_id) -> users (id); delete=NoAction

## audit_logs

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | bigint | False | none |
| action | nvarchar(80) | False | none |
| actor_user_id | char(36) | True | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| entity_id | nvarchar(64) | False | none |
| entity_type | nvarchar(60) | False | none |
| ip_address | nvarchar(64) | True | none |
| new_values | nvarchar(max) | True | none |
| organization_id | char(36) | True | none |
| previous_values | nvarchar(max) | True | none |
| request_id | nvarchar(64) | True | none |
| user_agent | nvarchar(500) | True | none |

Keys and indexes:

- PK_audit_logs: UNIQUE (id)
- IX_audit_logs_action_created_at: INDEX (action, created_at)
- IX_audit_logs_actor_user_id: INDEX (actor_user_id)
- IX_audit_logs_actor_user_id_created_at: INDEX (actor_user_id, created_at)
- IX_audit_logs_entity_type_entity_id_created_at: INDEX (entity_type, entity_id, created_at)
- IX_audit_logs_organization_id: INDEX (organization_id)
- IX_audit_logs_organization_id_created_at: INDEX (organization_id, created_at)

Relationships:

- FK_audit_logs_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction
- FK_audit_logs_users_actor_user_id: (actor_user_id) -> users (id); delete=NoAction

## checklist_template_items

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| allow_not_applicable | bit | False | false |
| code | nvarchar(40) | False | none |
| guidance | nvarchar(1000) | True | none |
| is_required | bit | False | true |
| numeric_max | decimal(12,3) | True | none |
| numeric_min | decimal(12,3) | True | none |
| prompt | nvarchar(300) | False | none |
| requires_evidence | bit | False | false |
| response_type | nvarchar(30) | False | none |
| sort_order | int | False | none |
| template_id | char(36) | False | none |
| unit | nvarchar(20) | True | none |

Keys and indexes:

- PK_checklist_template_items: UNIQUE (id)
- IX_checklist_template_items_template_id: INDEX (template_id)
- IX_checklist_template_items_template_id_code: UNIQUE INDEX (template_id, code)
- IX_checklist_template_items_template_id_sort_order: UNIQUE INDEX (template_id, sort_order)

Relationships:

- FK_checklist_template_items_checklist_templates_template_id: (template_id) -> checklist_templates (id); delete=NoAction

## checklist_templates

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| is_active | bit | False | true |
| name | nvarchar(160) | False | none |
| organization_id | char(36) | False | none |
| permit_type_id | char(36) | False | none |
| published_at | datetime2(3) | True | none |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |
| version | int | False | 1 |

Keys and indexes:

- AK_checklist_templates_id_permit_type_id: UNIQUE (id, permit_type_id)
- PK_checklist_templates: UNIQUE (id)
- IX_checklist_templates_id_organization_id: UNIQUE INDEX (id, organization_id)
- IX_checklist_templates_organization_id: INDEX (organization_id)
- IX_checklist_templates_organization_id_permit_type_id_is_active: INDEX (organization_id, permit_type_id, is_active)
- IX_checklist_templates_permit_type_id_organization_id: INDEX (permit_type_id, organization_id)
- IX_checklist_templates_permit_type_id_version: UNIQUE INDEX (permit_type_id, version)

Relationships:

- FK_checklist_templates_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction
- FK_checklist_templates_permit_types_permit_type_id_organization_id: (permit_type_id, organization_id) -> permit_types (id, organization_id); delete=NoAction

## contact_messages

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| email | nvarchar(100) | False | none |
| message | nvarchar(800) | False | none |
| name | nvarchar(80) | False | none |
| organization_id | char(36) | True | none |
| read_at | datetime2(3) | True | none |
| read_by_id | char(36) | True | none |
| submitted_by_id | char(36) | True | none |
| topic | nvarchar(40) | False | none |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |
| version | int | False | 1 |

Keys and indexes:

- PK_contact_messages: UNIQUE (id)
- IX_contact_messages_created_at: INDEX (created_at)
- IX_contact_messages_organization_id: INDEX (organization_id)
- IX_contact_messages_organization_id_read_at_created_at: INDEX (organization_id, read_at, created_at)
- IX_contact_messages_read_by_id: INDEX (read_by_id)
- IX_contact_messages_submitted_by_id: INDEX (submitted_by_id)

Relationships:

- FK_contact_messages_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction
- FK_contact_messages_users_read_by_id: (read_by_id) -> users (id); delete=NoAction
- FK_contact_messages_users_submitted_by_id: (submitted_by_id) -> users (id); delete=NoAction

## contractors

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| approval_expires_at | date | True | none |
| approval_status | nvarchar(30) | False | "PENDING" |
| approved_at | datetime2(3) | True | none |
| approved_by_id | char(36) | True | none |
| certification_expires_at | date | True | none |
| certification_status | nvarchar(30) | False | "NOT_PROVIDED" |
| company_name | nvarchar(200) | False | none |
| contact_name | nvarchar(160) | False | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| deleted_at | datetime2(3) | True | none |
| email | nvarchar(254) | False | none |
| insurance_coverage_amount | decimal(14,2) | True | none |
| insurance_expires_at | date | True | none |
| insurance_policy_number | nvarchar(80) | True | none |
| insurance_provider | nvarchar(160) | True | none |
| organization_id | char(36) | False | none |
| phone | nvarchar(40) | True | none |
| registration_number | nvarchar(80) | False | none |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |

Keys and indexes:

- AK_contractors_id_organization_id: UNIQUE (id, organization_id)
- PK_contractors: UNIQUE (id)
- IX_contractors_approved_by_id: INDEX (approved_by_id)
- IX_contractors_organization_id: INDEX (organization_id)
- IX_contractors_organization_id_approval_status: INDEX (organization_id, approval_status)
- IX_contractors_organization_id_insurance_expires_at: INDEX (organization_id, insurance_expires_at)
- IX_contractors_organization_id_registration_number: UNIQUE INDEX (organization_id, registration_number)

Relationships:

- FK_contractors_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction
- FK_contractors_users_approved_by_id: (approved_by_id) -> users (id); delete=NoAction

## corrective_action_verifications

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| corrective_action_id | char(36) | False | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| decided_at | datetime2(3) | False | SYSUTCDATETIME() |
| decision | nvarchar(30) | False | none |
| evidence | nvarchar(max) | False | none |
| organization_id | char(36) | False | none |
| reviewed_action_version | int | False | none |
| reviewer_id | char(36) | False | none |
| verification_cycle | int | False | none |

Keys and indexes:

- AK_corrective_action_verifications_id_organization_id: UNIQUE (id, organization_id)
- PK_corrective_action_verifications: UNIQUE (id)
- IX_corrective_action_verifications_corrective_action_id_organization_id: INDEX (corrective_action_id, organization_id)
- IX_corrective_action_verifications_corrective_action_id_verification_cycle: UNIQUE INDEX (corrective_action_id, verification_cycle)
- IX_corrective_action_verifications_organization_id: INDEX (organization_id)
- IX_corrective_action_verifications_reviewer_id: INDEX (reviewer_id)
- IX_corrective_action_verifications_reviewer_id_decided_at: INDEX (reviewer_id, decided_at)

Relationships:

- FK_corrective_action_verifications_corrective_actions_corrective_action_id_organization_id: (corrective_action_id, organization_id) -> corrective_actions (id, organization_id); delete=NoAction
- FK_corrective_action_verifications_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction
- FK_corrective_action_verifications_users_reviewer_id: (reviewer_id) -> users (id); delete=NoAction

## corrective_actions

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| completed_at | datetime2(3) | True | none |
| completed_by_id | char(36) | True | none |
| completion_notes | nvarchar(max) | True | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| description | nvarchar(max) | False | none |
| due_date | date | False | none |
| due_reminder_sent_at | datetime2(3) | True | none |
| incident_id | char(36) | True | none |
| inspection_finding_id | char(36) | True | none |
| mandatory | bit | False | true |
| organization_id | char(36) | False | none |
| responsible_person_id | char(36) | False | none |
| severity | nvarchar(30) | False | none |
| site_id | char(36) | True | none |
| source_type | nvarchar(30) | True | none |
| standard_reference | nvarchar(300) | True | none |
| status | nvarchar(30) | False | "OPEN" |
| title | nvarchar(160) | True | none |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |
| verification_cycle | int | False | 1 |
| version | int | False | 1 |

Keys and indexes:

- AK_corrective_actions_id_organization_id: UNIQUE (id, organization_id)
- PK_corrective_actions: UNIQUE (id)
- IX_corrective_actions_completed_by_id: INDEX (completed_by_id)
- IX_corrective_actions_incident_id: INDEX (incident_id)
- IX_corrective_actions_incident_id_organization_id: INDEX (incident_id, organization_id)
- IX_corrective_actions_inspection_finding_id: INDEX (inspection_finding_id)
- IX_corrective_actions_organization_id: INDEX (organization_id)
- IX_corrective_actions_organization_id_site_id_status_due_date: INDEX (organization_id, site_id, status, due_date)
- IX_corrective_actions_organization_id_status_due_date: INDEX (organization_id, status, due_date)
- IX_corrective_actions_responsible_person_id: INDEX (responsible_person_id)
- IX_corrective_actions_responsible_person_id_status: INDEX (responsible_person_id, status)
- IX_corrective_actions_site_id_organization_id: INDEX (site_id, organization_id)

Relationships:

- FK_corrective_actions_incidents_incident_id_organization_id: (incident_id, organization_id) -> incidents (id, organization_id); delete=NoAction
- FK_corrective_actions_inspection_findings_inspection_finding_id: (inspection_finding_id) -> inspection_findings (id); delete=NoAction
- FK_corrective_actions_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction
- FK_corrective_actions_sites_site_id_organization_id: (site_id, organization_id) -> sites (id, organization_id); delete=NoAction
- FK_corrective_actions_users_completed_by_id: (completed_by_id) -> users (id); delete=NoAction
- FK_corrective_actions_users_responsible_person_id: (responsible_person_id) -> users (id); delete=NoAction

## email_change_deliveries

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| attempt_count | int | False | 0 |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| encrypted_payload | varbinary(max) | False | none |
| encryption_key_id | nvarchar(200) | False | none |
| last_error_code | nvarchar(80) | True | none |
| lease_until | datetime2(3) | True | none |
| next_attempt_at | datetime2(3) | False | SYSUTCDATETIME() |
| provider_message_id | nvarchar(200) | True | none |
| recipient_email | nvarchar(254) | False | none |
| sent_at | datetime2(3) | True | none |
| status | nvarchar(20) | False | "PENDING" |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |
| verification_id | char(36) | False | none |

Keys and indexes:

- PK_email_change_deliveries: UNIQUE (id)
- IX_email_change_deliveries_status_next_attempt_at_lease_until: INDEX (status, next_attempt_at, lease_until)
- IX_email_change_deliveries_verification_id: UNIQUE INDEX (verification_id)

Relationships:

- FK_email_change_deliveries_email_change_verifications_verification_id: (verification_id) -> email_change_verifications (id); delete=NoAction

## email_change_requests

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| cancelled_at | datetime2(3) | True | none |
| completed_at | datetime2(3) | True | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| current_email | nvarchar(254) | False | none |
| expires_at | datetime2(3) | False | none |
| new_email | nvarchar(254) | False | none |
| status | nvarchar(30) | False | "PENDING" |
| user_id | char(36) | False | none |

Keys and indexes:

- PK_email_change_requests: UNIQUE (id)
- IX_email_change_requests_status_expires_at: INDEX (status, expires_at)
- IX_email_change_requests_user_id: INDEX (user_id)
- IX_email_change_requests_user_id_status_created_at: INDEX (user_id, status, created_at)

Relationships:

- FK_email_change_requests_users_user_id: (user_id) -> users (id); delete=NoAction

## email_change_verifications

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| address_role | nvarchar(20) | False | none |
| consumed_at | datetime2(3) | True | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| issued_at | datetime2(3) | False | SYSUTCDATETIME() |
| request_id | char(36) | False | none |
| token_hash | nchar(64) | False | none |

Keys and indexes:

- PK_email_change_verifications: UNIQUE (id)
- IX_email_change_verifications_request_id: INDEX (request_id)
- IX_email_change_verifications_request_id_address_role: UNIQUE INDEX (request_id, address_role)
- IX_email_change_verifications_token_hash: UNIQUE INDEX (token_hash)

Relationships:

- FK_email_change_verifications_email_change_requests_request_id: (request_id) -> email_change_requests (id); delete=NoAction

## hazard_categories

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| code | nvarchar(40) | False | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| description | nvarchar(500) | True | none |
| is_active | bit | False | true |
| name | nvarchar(120) | False | none |
| organization_id | char(36) | False | none |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |

Keys and indexes:

- AK_hazard_categories_id_organization_id: UNIQUE (id, organization_id)
- PK_hazard_categories: UNIQUE (id)
- IX_hazard_categories_organization_id: INDEX (organization_id)
- IX_hazard_categories_organization_id_code: UNIQUE INDEX (organization_id, code)

Relationships:

- FK_hazard_categories_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction

## hazards

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| category_id | char(36) | False | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| description | nvarchar(1000) | True | none |
| is_active | bit | False | true |
| name | nvarchar(160) | False | none |
| organization_id | char(36) | False | none |
| typical_controls | nvarchar(2000) | True | none |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |

Keys and indexes:

- AK_hazards_id_organization_id: UNIQUE (id, organization_id)
- PK_hazards: UNIQUE (id)
- IX_hazards_category_id: INDEX (category_id)
- IX_hazards_category_id_organization_id: INDEX (category_id, organization_id)
- IX_hazards_organization_id: INDEX (organization_id)
- IX_hazards_organization_id_name: UNIQUE INDEX (organization_id, name)

Relationships:

- FK_hazards_hazard_categories_category_id_organization_id: (category_id, organization_id) -> hazard_categories (id, organization_id); delete=NoAction
- FK_hazards_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction

## idempotency_requests

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| actor_user_id | char(36) | False | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| email_change_request_id | char(36) | True | none |
| expires_at | datetime2(3) | False | none |
| hmac_key_id | nvarchar(80) | False | none |
| operation | nvarchar(80) | False | none |
| payload_hmac | nchar(64) | False | none |
| request_key | nvarchar(128) | False | none |
| response_body | nvarchar(max) | True | none |
| response_status | int | True | none |
| state | nvarchar(20) | False | "PENDING" |

Keys and indexes:

- PK_idempotency_requests: UNIQUE (id)
- IX_idempotency_requests_actor_user_id: INDEX (actor_user_id)
- IX_idempotency_requests_actor_user_id_operation_request_key: UNIQUE INDEX (actor_user_id, operation, request_key)
- IX_idempotency_requests_email_change_request_id: INDEX (email_change_request_id)
- IX_idempotency_requests_expires_at: INDEX (expires_at)

Relationships:

- FK_idempotency_requests_email_change_requests_email_change_request_id: (email_change_request_id) -> email_change_requests (id); delete=NoAction
- FK_idempotency_requests_users_actor_user_id: (actor_user_id) -> users (id); delete=NoAction

## incidents

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| closed_at | datetime2(3) | True | none |
| closed_by_id | char(36) | True | none |
| closure_evidence | nvarchar(max) | True | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| description | nvarchar(max) | False | none |
| immediate_action | nvarchar(max) | True | none |
| incident_type | nvarchar(30) | False | none |
| investigation_lead_id | char(36) | True | none |
| investigation_status | nvarchar(30) | False | "NOT_STARTED" |
| location_detail | nvarchar(300) | True | none |
| occurred_at | datetime2(3) | False | none |
| organization_id | char(36) | False | none |
| permit_id | char(36) | True | none |
| reported_by_id | char(36) | False | none |
| root_cause | nvarchar(max) | True | none |
| severity | nvarchar(30) | False | none |
| site_id | char(36) | False | none |
| title | nvarchar(160) | False | none |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |
| work_area_id | char(36) | True | none |

Keys and indexes:

- AK_incidents_id_organization_id: UNIQUE (id, organization_id)
- PK_incidents: UNIQUE (id)
- IX_incidents_closed_by_id: INDEX (closed_by_id)
- IX_incidents_investigation_lead_id: INDEX (investigation_lead_id)
- IX_incidents_organization_id: INDEX (organization_id)
- IX_incidents_organization_id_incident_type_severity: INDEX (organization_id, incident_type, severity)
- IX_incidents_organization_id_investigation_status: INDEX (organization_id, investigation_status)
- IX_incidents_organization_id_occurred_at: INDEX (organization_id, occurred_at)
- IX_incidents_permit_id: INDEX (permit_id)
- IX_incidents_permit_id_site_id_organization_id: INDEX (permit_id, site_id, organization_id)
- IX_incidents_reported_by_id: INDEX (reported_by_id)
- IX_incidents_site_id_organization_id: INDEX (site_id, organization_id)
- IX_incidents_work_area_id_site_id: INDEX (work_area_id, site_id)

Relationships:

- FK_incidents_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction
- FK_incidents_permits_permit_id_site_id_organization_id: (permit_id, site_id, organization_id) -> permits (id, site_id, organization_id); delete=NoAction
- FK_incidents_sites_site_id_organization_id: (site_id, organization_id) -> sites (id, organization_id); delete=NoAction
- FK_incidents_users_closed_by_id: (closed_by_id) -> users (id); delete=NoAction
- FK_incidents_users_investigation_lead_id: (investigation_lead_id) -> users (id); delete=NoAction
- FK_incidents_users_reported_by_id: (reported_by_id) -> users (id); delete=NoAction
- FK_incidents_work_areas_work_area_id_site_id: (work_area_id, site_id) -> work_areas (id, site_id); delete=NoAction

## inspection_findings

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| description | nvarchar(max) | False | none |
| inspection_id | char(36) | False | none |
| severity | nvarchar(30) | False | none |

Keys and indexes:

- PK_inspection_findings: UNIQUE (id)
- IX_inspection_findings_inspection_id: INDEX (inspection_id)

Relationships:

- FK_inspection_findings_inspections_inspection_id: (inspection_id) -> inspections (id); delete=NoAction

## inspections

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| completed_at | datetime2(3) | True | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| inspected_at | datetime2(3) | True | none |
| inspection_type | nvarchar(30) | False | none |
| inspector_id | char(36) | False | none |
| organization_id | char(36) | False | none |
| permit_id | char(36) | True | none |
| scheduled_for | datetime2(3) | True | none |
| site_id | char(36) | False | none |
| status | nvarchar(30) | False | "SCHEDULED" |
| summary | nvarchar(max) | True | none |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |
| work_area_id | char(36) | True | none |

Keys and indexes:

- AK_inspections_id_organization_id: UNIQUE (id, organization_id)
- PK_inspections: UNIQUE (id)
- IX_inspections_inspector_id: INDEX (inspector_id)
- IX_inspections_organization_id: INDEX (organization_id)
- IX_inspections_organization_id_site_id_inspected_at: INDEX (organization_id, site_id, inspected_at)
- IX_inspections_organization_id_status: INDEX (organization_id, status)
- IX_inspections_permit_id: INDEX (permit_id)
- IX_inspections_permit_id_site_id_organization_id: INDEX (permit_id, site_id, organization_id)
- IX_inspections_site_id_organization_id: INDEX (site_id, organization_id)
- IX_inspections_work_area_id_site_id: INDEX (work_area_id, site_id)

Relationships:

- FK_inspections_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction
- FK_inspections_permits_permit_id_site_id_organization_id: (permit_id, site_id, organization_id) -> permits (id, site_id, organization_id); delete=NoAction
- FK_inspections_sites_site_id_organization_id: (site_id, organization_id) -> sites (id, organization_id); delete=NoAction
- FK_inspections_users_inspector_id: (inspector_id) -> users (id); delete=NoAction
- FK_inspections_work_areas_work_area_id_site_id: (work_area_id, site_id) -> work_areas (id, site_id); delete=NoAction

## membership_roles

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| granted_by_id | char(36) | True | none |
| membership_id | char(36) | False | none |
| role_id | char(36) | False | none |
| site_id | char(36) | True | none |

Keys and indexes:

- PK_membership_roles: UNIQUE (id)
- IX_membership_roles_granted_by_id: INDEX (granted_by_id)
- IX_membership_roles_membership_id: INDEX (membership_id)
- IX_membership_roles_membership_id_role_id_site_id: UNIQUE INDEX (membership_id, role_id, site_id); WHERE [site_id] IS NOT NULL
- IX_membership_roles_role_id: INDEX (role_id)
- IX_membership_roles_site_id: INDEX (site_id)

Relationships:

- FK_membership_roles_organization_memberships_membership_id: (membership_id) -> organization_memberships (id); delete=NoAction
- FK_membership_roles_roles_role_id: (role_id) -> roles (id); delete=NoAction
- FK_membership_roles_sites_site_id: (site_id) -> sites (id); delete=NoAction
- FK_membership_roles_users_granted_by_id: (granted_by_id) -> users (id); delete=NoAction

## notifications

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| corrective_action_id | char(36) | True | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| incident_id | char(36) | True | none |
| message | nvarchar(1000) | False | none |
| organization_id | char(36) | False | none |
| permit_id | char(36) | True | none |
| read_at | datetime2(3) | True | none |
| recipient_id | char(36) | False | none |
| title | nvarchar(160) | False | none |
| type | nvarchar(30) | False | none |

Keys and indexes:

- PK_notifications: UNIQUE (id)
- IX_notifications_corrective_action_id_organization_id: INDEX (corrective_action_id, organization_id)
- IX_notifications_incident_id_organization_id: INDEX (incident_id, organization_id)
- IX_notifications_organization_id: INDEX (organization_id)
- IX_notifications_organization_id_created_at: INDEX (organization_id, created_at)
- IX_notifications_permit_id_organization_id: INDEX (permit_id, organization_id)
- IX_notifications_recipient_id: INDEX (recipient_id)
- IX_notifications_recipient_id_read_at_created_at: INDEX (recipient_id, read_at, created_at)

Relationships:

- FK_notifications_corrective_actions_corrective_action_id_organization_id: (corrective_action_id, organization_id) -> corrective_actions (id, organization_id); delete=NoAction
- FK_notifications_incidents_incident_id_organization_id: (incident_id, organization_id) -> incidents (id, organization_id); delete=NoAction
- FK_notifications_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction
- FK_notifications_permits_permit_id_organization_id: (permit_id, organization_id) -> permits (id, organization_id); delete=NoAction
- FK_notifications_users_recipient_id: (recipient_id) -> users (id); delete=NoAction

## organization_memberships

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| contractor_id | char(36) | True | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| employee_number | nvarchar(60) | True | none |
| organization_id | char(36) | False | none |
| status | nvarchar(30) | False | "ACTIVE" |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |
| user_id | char(36) | False | none |

Keys and indexes:

- PK_organization_memberships: UNIQUE (id)
- IX_organization_memberships_contractor_id: INDEX (contractor_id)
- IX_organization_memberships_contractor_id_organization_id: INDEX (contractor_id, organization_id)
- IX_organization_memberships_organization_id: INDEX (organization_id)
- IX_organization_memberships_organization_id_employee_number: INDEX (organization_id, employee_number)
- IX_organization_memberships_organization_id_user_id: UNIQUE INDEX (organization_id, user_id)
- IX_organization_memberships_user_id: INDEX (user_id)

Relationships:

- FK_organization_memberships_contractors_contractor_id_organization_id: (contractor_id, organization_id) -> contractors (id, organization_id); delete=NoAction
- FK_organization_memberships_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction
- FK_organization_memberships_users_user_id: (user_id) -> users (id); delete=NoAction

## organizations

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| address_line1 | nvarchar(200) | True | none |
| address_line2 | nvarchar(200) | True | none |
| city | nvarchar(120) | True | none |
| country_code | nchar(2) | True | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| display_name | nvarchar(120) | False | none |
| email | nvarchar(254) | True | none |
| industry | nvarchar(120) | True | none |
| legal_name | nvarchar(200) | False | none |
| logo_url | nvarchar(500) | True | none |
| phone | nvarchar(40) | True | none |
| postal_code | nvarchar(20) | True | none |
| region | nvarchar(120) | True | none |
| slug | nvarchar(60) | False | none |
| status | nvarchar(30) | False | "ACTIVE" |
| timezone | nvarchar(64) | False | "UTC" |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |

Keys and indexes:

- PK_organizations: UNIQUE (id)
- IX_organizations_slug: UNIQUE INDEX (slug)
- IX_organizations_status: INDEX (status)

Relationships:


## permissions

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| description | nvarchar(300) | False | none |
| key | nvarchar(80) | False | none |

Keys and indexes:

- PK_permissions: UNIQUE (id)
- IX_permissions_key: UNIQUE INDEX (key)

Relationships:


## permit_approvals

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| assigned_reviewer_id | char(36) | True | none |
| comments | nvarchar(max) | True | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| decided_at | datetime2(3) | True | none |
| decided_by_id | char(36) | True | none |
| decision | nvarchar(30) | False | "PENDING" |
| permit_id | char(36) | False | none |
| rejection_reason | nvarchar(max) | True | none |
| required_role_id | char(36) | False | none |
| review_cycle | int | False | none |
| review_cycle_record_id | char(36) | True | none |
| reviewed_permit_version | int | True | none |
| step_name | nvarchar(120) | False | none |
| step_order | int | False | none |

Keys and indexes:

- PK_permit_approvals: UNIQUE (id)
- IX_permit_approvals_assigned_reviewer_id: INDEX (assigned_reviewer_id)
- IX_permit_approvals_assigned_reviewer_id_decision: INDEX (assigned_reviewer_id, decision)
- IX_permit_approvals_decided_by_id: INDEX (decided_by_id)
- IX_permit_approvals_decision_required_role_id: INDEX (decision, required_role_id)
- IX_permit_approvals_permit_id: INDEX (permit_id)
- IX_permit_approvals_permit_id_review_cycle_step_order: UNIQUE INDEX (permit_id, review_cycle, step_order)
- IX_permit_approvals_required_role_id: INDEX (required_role_id)
- IX_permit_approvals_review_cycle_record_id_decided_by_id: UNIQUE INDEX (review_cycle_record_id, decided_by_id); WHERE [review_cycle_record_id] IS NOT NULL AND [decided_by_id] IS NOT NULL
- IX_permit_approvals_review_cycle_record_id_permit_id_review_cycle: INDEX (review_cycle_record_id, permit_id, review_cycle)

Relationships:

- FK_permit_approvals_permit_review_cycles_review_cycle_record_id_permit_id_review_cycle: (review_cycle_record_id, permit_id, review_cycle) -> permit_review_cycles (id, permit_id, cycle_number); delete=NoAction
- FK_permit_approvals_permits_permit_id: (permit_id) -> permits (id); delete=NoAction
- FK_permit_approvals_roles_required_role_id: (required_role_id) -> roles (id); delete=NoAction
- FK_permit_approvals_users_assigned_reviewer_id: (assigned_reviewer_id) -> users (id); delete=NoAction
- FK_permit_approvals_users_decided_by_id: (decided_by_id) -> users (id); delete=NoAction

## permit_checklist_responses

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| completed_at | datetime2(3) | True | none |
| completed_by_id | char(36) | True | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| notes | nvarchar(2000) | True | none |
| numeric_value | decimal(12,3) | True | none |
| permit_id | char(36) | False | none |
| template_item_id | char(36) | False | none |
| text_value | nvarchar(2000) | True | none |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |
| yes_no_na | nvarchar(30) | True | none |

Keys and indexes:

- PK_permit_checklist_responses: UNIQUE (id)
- IX_permit_checklist_responses_completed_by_id: INDEX (completed_by_id)
- IX_permit_checklist_responses_permit_id: INDEX (permit_id)
- IX_permit_checklist_responses_permit_id_template_item_id: UNIQUE INDEX (permit_id, template_item_id)
- IX_permit_checklist_responses_template_item_id: INDEX (template_item_id)

Relationships:

- FK_permit_checklist_responses_checklist_template_items_template_item_id: (template_item_id) -> checklist_template_items (id); delete=NoAction
- FK_permit_checklist_responses_permits_permit_id: (permit_id) -> permits (id); delete=NoAction
- FK_permit_checklist_responses_users_completed_by_id: (completed_by_id) -> users (id); delete=NoAction

## permit_extensions

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| decided_at | datetime2(3) | True | none |
| decided_by_id | char(36) | True | none |
| decision_comment | nvarchar(1000) | True | none |
| permit_id | char(36) | False | none |
| previous_end_at | datetime2(3) | False | none |
| reason | nvarchar(1000) | False | none |
| requested_by_id | char(36) | False | none |
| requested_end_at | datetime2(3) | False | none |
| status | nvarchar(30) | False | "PENDING" |

Keys and indexes:

- PK_permit_extensions: UNIQUE (id)
- IX_permit_extensions_decided_by_id: INDEX (decided_by_id)
- IX_permit_extensions_permit_id: INDEX (permit_id)
- IX_permit_extensions_permit_id_status: INDEX (permit_id, status)
- IX_permit_extensions_requested_by_id: INDEX (requested_by_id)

Relationships:

- FK_permit_extensions_permits_permit_id: (permit_id) -> permits (id); delete=NoAction
- FK_permit_extensions_users_decided_by_id: (decided_by_id) -> users (id); delete=NoAction
- FK_permit_extensions_users_requested_by_id: (requested_by_id) -> users (id); delete=NoAction

## permit_isolations

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| energy_and_control_details | nvarchar(max) | False | none |
| location_reference | nvarchar(300) | True | none |
| organization_id | char(36) | False | none |
| permit_id | char(36) | False | none |
| status | nvarchar(30) | False | "PENDING" |
| title | nvarchar(160) | False | none |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |
| verification_evidence | nvarchar(max) | True | none |
| verified_at | datetime2(3) | True | none |
| verified_by_id | char(36) | True | none |
| verifier_id | char(36) | True | none |
| version | int | False | 1 |

Keys and indexes:

- AK_permit_isolations_id_organization_id: UNIQUE (id, organization_id)
- PK_permit_isolations: UNIQUE (id)
- IX_permit_isolations_organization_id: INDEX (organization_id)
- IX_permit_isolations_organization_id_permit_id_status: INDEX (organization_id, permit_id, status)
- IX_permit_isolations_permit_id_organization_id: INDEX (permit_id, organization_id)
- IX_permit_isolations_verified_by_id: INDEX (verified_by_id)
- IX_permit_isolations_verifier_id: INDEX (verifier_id)

Relationships:

- FK_permit_isolations_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction
- FK_permit_isolations_permits_permit_id_organization_id: (permit_id, organization_id) -> permits (id, organization_id); delete=NoAction
- FK_permit_isolations_users_verified_by_id: (verified_by_id) -> users (id); delete=NoAction
- FK_permit_isolations_users_verifier_id: (verifier_id) -> users (id); delete=NoAction

## permit_number_sequences

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| organization_id | char(36) | False | none |
| next_value | int | False | 1201 |
| prefix | nvarchar(10) | False | "PTW" |

Keys and indexes:

- PK_permit_number_sequences: UNIQUE (organization_id)
- IX_permit_number_sequences_organization_id: INDEX (organization_id)

Relationships:

- FK_permit_number_sequences_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction

## permit_passports

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| linked_by_id | char(36) | False | none |
| organization_id | char(36) | False | none |
| passport_id | char(36) | False | none |
| permit_id | char(36) | False | none |
| site_id | char(36) | False | none |

Keys and indexes:

- PK_permit_passports: UNIQUE (id)
- IX_permit_passports_id_organization_id: UNIQUE INDEX (id, organization_id)
- IX_permit_passports_linked_by_id: INDEX (linked_by_id)
- IX_permit_passports_organization_id: INDEX (organization_id)
- IX_permit_passports_passport_id_site_id_organization_id: INDEX (passport_id, site_id, organization_id)
- IX_permit_passports_permit_id_passport_id: UNIQUE INDEX (permit_id, passport_id)
- IX_permit_passports_permit_id_site_id_organization_id: INDEX (permit_id, site_id, organization_id)
- IX_permit_passports_site_id_organization_id: INDEX (site_id, organization_id)

Relationships:

- FK_permit_passports_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction
- FK_permit_passports_permits_permit_id_site_id_organization_id: (permit_id, site_id, organization_id) -> permits (id, site_id, organization_id); delete=NoAction
- FK_permit_passports_safety_passports_passport_id_site_id_organization_id: (passport_id, site_id, organization_id) -> safety_passports (id, site_id, organization_id); delete=NoAction
- FK_permit_passports_sites_site_id_organization_id: (site_id, organization_id) -> sites (id, organization_id); delete=NoAction
- FK_permit_passports_users_linked_by_id: (linked_by_id) -> users (id); delete=NoAction

## permit_resume_requests

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| decided_at | datetime2(3) | True | none |
| decided_by_id | char(36) | True | none |
| decision_evidence | nvarchar(max) | True | none |
| organization_id | char(36) | False | none |
| permit_id | char(36) | False | none |
| reason | nvarchar(1000) | False | none |
| requested_at | datetime2(3) | False | SYSUTCDATETIME() |
| requested_by_id | char(36) | False | none |
| reviewed_permit_version | int | True | none |
| status | nvarchar(30) | False | "PENDING" |
| suspension_id | char(36) | False | none |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |
| version | int | False | 1 |

Keys and indexes:

- AK_permit_resume_requests_id_organization_id: UNIQUE (id, organization_id)
- PK_permit_resume_requests: UNIQUE (id)
- IX_permit_resume_requests_decided_by_id: INDEX (decided_by_id)
- IX_permit_resume_requests_organization_id: INDEX (organization_id)
- IX_permit_resume_requests_organization_id_status_requested_at: INDEX (organization_id, status, requested_at)
- IX_permit_resume_requests_permit_id_organization_id: INDEX (permit_id, organization_id)
- IX_permit_resume_requests_requested_by_id: INDEX (requested_by_id)
- IX_permit_resume_requests_suspension_id_permit_id: INDEX (suspension_id, permit_id)

Relationships:

- FK_permit_resume_requests_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction
- FK_permit_resume_requests_permit_suspensions_suspension_id_permit_id: (suspension_id, permit_id) -> permit_suspensions (id, permit_id); delete=NoAction
- FK_permit_resume_requests_permits_permit_id_organization_id: (permit_id, organization_id) -> permits (id, organization_id); delete=NoAction
- FK_permit_resume_requests_users_decided_by_id: (decided_by_id) -> users (id); delete=NoAction
- FK_permit_resume_requests_users_requested_by_id: (requested_by_id) -> users (id); delete=NoAction

## permit_review_cycles

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| closed_at | datetime2(3) | True | none |
| configuration_snapshot | nvarchar(max) | False | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| cycle_number | int | False | none |
| organization_id | char(36) | False | none |
| permit_id | char(36) | False | none |
| permit_version | int | False | none |
| reason | nvarchar(30) | False | none |
| started_at | datetime2(3) | False | SYSUTCDATETIME() |
| started_by_id | char(36) | False | none |
| submission_snapshot | nvarchar(max) | False | none |

Keys and indexes:

- AK_permit_review_cycles_id_permit_id_cycle_number: UNIQUE (id, permit_id, cycle_number)
- AK_permit_review_cycles_permit_id_cycle_number: UNIQUE (permit_id, cycle_number)
- PK_permit_review_cycles: UNIQUE (id)
- IX_permit_review_cycles_id_organization_id: UNIQUE INDEX (id, organization_id)
- IX_permit_review_cycles_organization_id: INDEX (organization_id)
- IX_permit_review_cycles_organization_id_permit_id_closed_at: INDEX (organization_id, permit_id, closed_at)
- IX_permit_review_cycles_permit_id_organization_id: INDEX (permit_id, organization_id)
- IX_permit_review_cycles_started_by_id: INDEX (started_by_id)

Relationships:

- FK_permit_review_cycles_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction
- FK_permit_review_cycles_permits_permit_id_organization_id: (permit_id, organization_id) -> permits (id, organization_id); delete=NoAction
- FK_permit_review_cycles_users_started_by_id: (started_by_id) -> users (id); delete=NoAction

## permit_revisions

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| approved_at | datetime2(3) | True | none |
| approved_by_id | char(36) | True | none |
| changed_by_id | char(36) | False | none |
| changes | nvarchar(max) | False | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| permit_id | char(36) | False | none |
| reason | nvarchar(1000) | False | none |
| revision_number | int | False | none |

Keys and indexes:

- PK_permit_revisions: UNIQUE (id)
- IX_permit_revisions_approved_by_id: INDEX (approved_by_id)
- IX_permit_revisions_changed_by_id: INDEX (changed_by_id)
- IX_permit_revisions_permit_id: INDEX (permit_id)
- IX_permit_revisions_permit_id_revision_number: UNIQUE INDEX (permit_id, revision_number)

Relationships:

- FK_permit_revisions_permits_permit_id: (permit_id) -> permits (id); delete=NoAction
- FK_permit_revisions_users_approved_by_id: (approved_by_id) -> users (id); delete=NoAction
- FK_permit_revisions_users_changed_by_id: (changed_by_id) -> users (id); delete=NoAction

## permit_safety_gates

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| organization_id | char(36) | False | none |
| permit_id | char(36) | False | none |
| required_evidence | nvarchar(max) | False | none |
| reviewer_id | char(36) | True | none |
| status | nvarchar(30) | False | "PENDING" |
| title | nvarchar(160) | False | none |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |
| verification_evidence | nvarchar(max) | True | none |
| verified_at | datetime2(3) | True | none |
| verified_by_id | char(36) | True | none |
| version | int | False | 1 |

Keys and indexes:

- AK_permit_safety_gates_id_organization_id: UNIQUE (id, organization_id)
- PK_permit_safety_gates: UNIQUE (id)
- IX_permit_safety_gates_organization_id: INDEX (organization_id)
- IX_permit_safety_gates_organization_id_permit_id_status: INDEX (organization_id, permit_id, status)
- IX_permit_safety_gates_permit_id_organization_id: INDEX (permit_id, organization_id)
- IX_permit_safety_gates_reviewer_id: INDEX (reviewer_id)
- IX_permit_safety_gates_verified_by_id: INDEX (verified_by_id)

Relationships:

- FK_permit_safety_gates_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction
- FK_permit_safety_gates_permits_permit_id_organization_id: (permit_id, organization_id) -> permits (id, organization_id); delete=NoAction
- FK_permit_safety_gates_users_reviewer_id: (reviewer_id) -> users (id); delete=NoAction
- FK_permit_safety_gates_users_verified_by_id: (verified_by_id) -> users (id); delete=NoAction

## permit_status_transitions

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| from_status | nvarchar(30) | False | none |
| to_status | nvarchar(30) | False | none |

Keys and indexes:

- PK_permit_status_transitions: UNIQUE (from_status, to_status)

Relationships:


## permit_suspensions

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| permit_id | char(36) | False | none |
| previous_status | nvarchar(30) | False | none |
| reason | nvarchar(1000) | False | none |
| resume_reason | nvarchar(1000) | True | none |
| resume_requested_by_id | char(36) | True | none |
| resumed_at | datetime2(3) | True | none |
| resumed_by_id | char(36) | True | none |
| suspended_at | datetime2(3) | False | SYSUTCDATETIME() |
| suspended_by_id | char(36) | False | none |

Keys and indexes:

- AK_permit_suspensions_id_permit_id: UNIQUE (id, permit_id)
- PK_permit_suspensions: UNIQUE (id)
- IX_permit_suspensions_permit_id: INDEX (permit_id)
- IX_permit_suspensions_permit_id_suspended_at: INDEX (permit_id, suspended_at)
- IX_permit_suspensions_resume_requested_by_id: INDEX (resume_requested_by_id)
- IX_permit_suspensions_resumed_by_id: INDEX (resumed_by_id)
- IX_permit_suspensions_suspended_by_id: INDEX (suspended_by_id)

Relationships:

- FK_permit_suspensions_permits_permit_id: (permit_id) -> permits (id); delete=NoAction
- FK_permit_suspensions_users_resume_requested_by_id: (resume_requested_by_id) -> users (id); delete=NoAction
- FK_permit_suspensions_users_resumed_by_id: (resumed_by_id) -> users (id); delete=NoAction
- FK_permit_suspensions_users_suspended_by_id: (suspended_by_id) -> users (id); delete=NoAction

## permit_type_approval_steps

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| is_active | bit | False | true |
| name | nvarchar(120) | False | none |
| permit_type_id | char(36) | False | none |
| required_role_id | char(36) | False | none |
| step_order | int | False | none |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |

Keys and indexes:

- PK_permit_type_approval_steps: UNIQUE (id)
- IX_permit_type_approval_steps_permit_type_id: INDEX (permit_type_id)
- IX_permit_type_approval_steps_permit_type_id_step_order: UNIQUE INDEX (permit_type_id, step_order)
- IX_permit_type_approval_steps_required_role_id: INDEX (required_role_id)

Relationships:

- FK_permit_type_approval_steps_permit_types_permit_type_id: (permit_type_id) -> permit_types (id); delete=NoAction
- FK_permit_type_approval_steps_roles_required_role_id: (required_role_id) -> roles (id); delete=NoAction

## permit_types

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| code | nvarchar(40) | False | none |
| color_hex | nchar(7) | True | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| default_validity_hours | int | False | 8 |
| description | nvarchar(1000) | True | none |
| is_active | bit | False | true |
| max_validity_hours | int | False | 12 |
| name | nvarchar(120) | False | none |
| organization_id | char(36) | False | none |
| requires_gas_test | bit | False | false |
| requires_isolation | bit | False | false |
| risk_matrix_id | char(36) | True | none |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |

Keys and indexes:

- AK_permit_types_id_organization_id: UNIQUE (id, organization_id)
- PK_permit_types: UNIQUE (id)
- IX_permit_types_organization_id: INDEX (organization_id)
- IX_permit_types_organization_id_code: UNIQUE INDEX (organization_id, code)
- IX_permit_types_organization_id_is_active: INDEX (organization_id, is_active)
- IX_permit_types_risk_matrix_id_organization_id: INDEX (risk_matrix_id, organization_id)

Relationships:

- FK_permit_types_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction
- FK_permit_types_risk_matrices_risk_matrix_id_organization_id: (risk_matrix_id, organization_id) -> risk_matrices (id, organization_id); delete=NoAction

## permit_workers

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| assigned_role | nvarchar(30) | False | "WORKER" |
| attendance_status | nvarchar(30) | False | "EXPECTED" |
| briefing_acknowledged | bit | False | false |
| briefing_acknowledged_at | datetime2(3) | True | none |
| briefing_review_cycle | int | True | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| permit_id | char(36) | False | none |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |
| worker_id | char(36) | False | none |

Keys and indexes:

- PK_permit_workers: UNIQUE (id)
- IX_permit_workers_permit_id: INDEX (permit_id)
- IX_permit_workers_permit_id_briefing_review_cycle: INDEX (permit_id, briefing_review_cycle)
- IX_permit_workers_permit_id_worker_id: UNIQUE INDEX (permit_id, worker_id)
- IX_permit_workers_worker_id: INDEX (worker_id)

Relationships:

- FK_permit_workers_permit_review_cycles_permit_id_briefing_review_cycle: (permit_id, briefing_review_cycle) -> permit_review_cycles (permit_id, cycle_number); delete=NoAction
- FK_permit_workers_permits_permit_id: (permit_id) -> permits (id); delete=NoAction
- FK_permit_workers_users_worker_id: (worker_id) -> users (id); delete=NoAction

## permits

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| actual_end_at | datetime2(3) | True | none |
| actual_start_at | datetime2(3) | True | none |
| approved_at | datetime2(3) | True | none |
| cancellation_reason | nvarchar(max) | True | none |
| checklist_template_id | char(36) | True | none |
| closed_at | datetime2(3) | True | none |
| closed_by_id | char(36) | True | none |
| closure_notes | nvarchar(max) | True | none |
| contractor_id | char(36) | True | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| description | nvarchar(max) | False | none |
| emergency_instructions | nvarchar(max) | True | none |
| is_emergency | bit | False | false |
| isolation_requirements | nvarchar(max) | True | none |
| issued_at | datetime2(3) | True | none |
| issued_by_id | char(36) | True | none |
| organization_id | char(36) | False | none |
| permit_number | nvarchar(30) | False | none |
| permit_type_id | char(36) | False | none |
| planned_end_at | datetime2(3) | False | none |
| planned_start_at | datetime2(3) | False | none |
| planned_worker_count | int | False | none |
| priority | nvarchar(30) | False | "NORMAL" |
| requested_by_id | char(36) | False | none |
| required_ppe | nvarchar(max) | False | none |
| requires_competency_check | bit | True | none |
| requires_gas_test | bit | True | none |
| requires_isolation | bit | True | none |
| review_cycle | int | False | 0 |
| revision_number | int | False | 0 |
| site_id | char(36) | False | none |
| status | nvarchar(30) | False | "DRAFT" |
| submitted_at | datetime2(3) | True | none |
| supervisor_id | char(36) | True | none |
| timezone | nvarchar(64) | True | none |
| title | nvarchar(160) | False | none |
| tools_and_equipment | nvarchar(max) | True | none |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |
| version | int | False | 1 |
| work_area_id | char(36) | False | none |
| work_conditions | nvarchar(max) | True | none |

Keys and indexes:

- AK_permits_id_organization_id: UNIQUE (id, organization_id)
- AK_permits_id_site_id_organization_id: UNIQUE (id, site_id, organization_id)
- PK_permits: UNIQUE (id)
- IX_permits_checklist_template_id_permit_type_id: INDEX (checklist_template_id, permit_type_id)
- IX_permits_closed_by_id: INDEX (closed_by_id)
- IX_permits_contractor_id: INDEX (contractor_id)
- IX_permits_contractor_id_organization_id: INDEX (contractor_id, organization_id)
- IX_permits_issued_by_id: INDEX (issued_by_id)
- IX_permits_organization_id: INDEX (organization_id)
- IX_permits_organization_id_permit_number: UNIQUE INDEX (organization_id, permit_number)
- IX_permits_organization_id_permit_type_id_status: INDEX (organization_id, permit_type_id, status)
- IX_permits_organization_id_planned_end_at: INDEX (organization_id, planned_end_at)
- IX_permits_organization_id_site_id_status: INDEX (organization_id, site_id, status)
- IX_permits_organization_id_status_planned_start_at: INDEX (organization_id, status, planned_start_at)
- IX_permits_permit_type_id_organization_id: INDEX (permit_type_id, organization_id)
- IX_permits_requested_by_id: INDEX (requested_by_id)
- IX_permits_requested_by_id_status: INDEX (requested_by_id, status)
- IX_permits_site_id_organization_id: INDEX (site_id, organization_id)
- IX_permits_supervisor_id: INDEX (supervisor_id)
- IX_permits_supervisor_id_status: INDEX (supervisor_id, status)
- IX_permits_work_area_id: INDEX (work_area_id)
- IX_permits_work_area_id_site_id: INDEX (work_area_id, site_id)

Relationships:

- FK_permits_checklist_templates_checklist_template_id_permit_type_id: (checklist_template_id, permit_type_id) -> checklist_templates (id, permit_type_id); delete=NoAction
- FK_permits_contractors_contractor_id_organization_id: (contractor_id, organization_id) -> contractors (id, organization_id); delete=NoAction
- FK_permits_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction
- FK_permits_permit_types_permit_type_id_organization_id: (permit_type_id, organization_id) -> permit_types (id, organization_id); delete=NoAction
- FK_permits_sites_site_id_organization_id: (site_id, organization_id) -> sites (id, organization_id); delete=NoAction
- FK_permits_users_closed_by_id: (closed_by_id) -> users (id); delete=NoAction
- FK_permits_users_issued_by_id: (issued_by_id) -> users (id); delete=NoAction
- FK_permits_users_requested_by_id: (requested_by_id) -> users (id); delete=NoAction
- FK_permits_users_supervisor_id: (supervisor_id) -> users (id); delete=NoAction
- FK_permits_work_areas_work_area_id_site_id: (work_area_id, site_id) -> work_areas (id, site_id); delete=NoAction

## risk_assessments

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| cause | nvarchar(1000) | True | none |
| consequence | nvarchar(1000) | True | none |
| control_measures | nvarchar(max) | False | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| created_by_id | char(36) | False | none |
| hazard_description | nvarchar(500) | False | none |
| hazard_id | char(36) | True | none |
| likelihood | int | False | none |
| organization_id | char(36) | False | none |
| permit_id | char(36) | False | none |
| residual_likelihood | int | False | none |
| residual_risk_level | nvarchar(30) | False | none |
| residual_risk_score | int | False | none |
| residual_severity | int | False | none |
| responsible_person_id | char(36) | True | none |
| review_status | nvarchar(30) | False | "PENDING" |
| reviewed_at | datetime2(3) | True | none |
| reviewed_by_id | char(36) | True | none |
| risk_level | nvarchar(30) | False | none |
| risk_matrix_id | char(36) | False | none |
| risk_score | int | False | none |
| severity | int | False | none |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |

Keys and indexes:

- AK_risk_assessments_id_organization_id: UNIQUE (id, organization_id)
- PK_risk_assessments: UNIQUE (id)
- IX_risk_assessments_created_by_id: INDEX (created_by_id)
- IX_risk_assessments_hazard_id: INDEX (hazard_id)
- IX_risk_assessments_hazard_id_organization_id: INDEX (hazard_id, organization_id)
- IX_risk_assessments_organization_id_residual_risk_level: INDEX (organization_id, residual_risk_level)
- IX_risk_assessments_permit_id: INDEX (permit_id)
- IX_risk_assessments_permit_id_organization_id: INDEX (permit_id, organization_id)
- IX_risk_assessments_responsible_person_id: INDEX (responsible_person_id)
- IX_risk_assessments_reviewed_by_id: INDEX (reviewed_by_id)
- IX_risk_assessments_risk_matrix_id_organization_id: INDEX (risk_matrix_id, organization_id)

Relationships:

- FK_risk_assessments_hazards_hazard_id_organization_id: (hazard_id, organization_id) -> hazards (id, organization_id); delete=NoAction
- FK_risk_assessments_permits_permit_id_organization_id: (permit_id, organization_id) -> permits (id, organization_id); delete=NoAction
- FK_risk_assessments_risk_matrices_risk_matrix_id_organization_id: (risk_matrix_id, organization_id) -> risk_matrices (id, organization_id); delete=NoAction
- FK_risk_assessments_users_created_by_id: (created_by_id) -> users (id); delete=NoAction
- FK_risk_assessments_users_responsible_person_id: (responsible_person_id) -> users (id); delete=NoAction
- FK_risk_assessments_users_reviewed_by_id: (reviewed_by_id) -> users (id); delete=NoAction

## risk_indicators

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| analyst_id | char(36) | False | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| interpretation | nvarchar(max) | False | none |
| location_reference | nvarchar(300) | True | none |
| organization_id | char(36) | False | none |
| site_id | char(36) | False | none |
| status | nvarchar(30) | False | "OPEN" |
| title | nvarchar(160) | False | none |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |
| version | int | False | 1 |

Keys and indexes:

- PK_risk_indicators: UNIQUE (id)
- IX_risk_indicators_analyst_id: INDEX (analyst_id)
- IX_risk_indicators_id_organization_id: UNIQUE INDEX (id, organization_id)
- IX_risk_indicators_organization_id: INDEX (organization_id)
- IX_risk_indicators_organization_id_site_id_status_created_at: INDEX (organization_id, site_id, status, created_at)
- IX_risk_indicators_site_id_organization_id: INDEX (site_id, organization_id)

Relationships:

- FK_risk_indicators_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction
- FK_risk_indicators_sites_site_id_organization_id: (site_id, organization_id) -> sites (id, organization_id); delete=NoAction
- FK_risk_indicators_users_analyst_id: (analyst_id) -> users (id); delete=NoAction

## risk_matrices

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| is_default | bit | False | false |
| likelihood_levels | int | False | 5 |
| max_acceptable_residual | int | False | 9 |
| name | nvarchar(120) | False | none |
| organization_id | char(36) | False | none |
| severity_levels | int | False | 5 |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |
| version | int | False | 1 |

Keys and indexes:

- AK_risk_matrices_id_organization_id: UNIQUE (id, organization_id)
- PK_risk_matrices: UNIQUE (id)
- IX_risk_matrices_organization_id: INDEX (organization_id)
- IX_risk_matrices_organization_id_name: UNIQUE INDEX (organization_id, name)
- IX_risk_matrices_organization_id_name_version: UNIQUE INDEX (organization_id, name, version)

Relationships:

- FK_risk_matrices_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction

## risk_matrix_bands

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| level | nvarchar(30) | False | none |
| matrix_id | char(36) | False | none |
| max_score | int | False | none |
| min_score | int | False | none |

Keys and indexes:

- PK_risk_matrix_bands: UNIQUE (id)
- IX_risk_matrix_bands_matrix_id: INDEX (matrix_id)
- IX_risk_matrix_bands_matrix_id_level: UNIQUE INDEX (matrix_id, level)

Relationships:

- FK_risk_matrix_bands_risk_matrices_matrix_id: (matrix_id) -> risk_matrices (id); delete=NoAction

## risk_register_entries

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| controls | nvarchar(max) | False | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| likelihood | int | False | none |
| organization_id | char(36) | False | none |
| owner_user_id | char(36) | False | none |
| permit_id | char(36) | True | none |
| residual_likelihood | int | False | none |
| risk_matrix_id | char(36) | False | none |
| severity | int | False | none |
| site_id | char(36) | False | none |
| status | nvarchar(30) | False | "OPEN" |
| title | nvarchar(160) | False | none |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |
| version | int | False | 1 |
| work_area_id | char(36) | True | none |

Keys and indexes:

- PK_risk_register_entries: UNIQUE (id)
- IX_risk_register_entries_id_organization_id: UNIQUE INDEX (id, organization_id)
- IX_risk_register_entries_organization_id: INDEX (organization_id)
- IX_risk_register_entries_organization_id_site_id_status: INDEX (organization_id, site_id, status)
- IX_risk_register_entries_owner_user_id: INDEX (owner_user_id)
- IX_risk_register_entries_permit_id_site_id_organization_id: INDEX (permit_id, site_id, organization_id)
- IX_risk_register_entries_permit_id_status: INDEX (permit_id, status)
- IX_risk_register_entries_risk_matrix_id_organization_id: INDEX (risk_matrix_id, organization_id)
- IX_risk_register_entries_site_id_organization_id: INDEX (site_id, organization_id)
- IX_risk_register_entries_work_area_id_site_id: INDEX (work_area_id, site_id)

Relationships:

- FK_risk_register_entries_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction
- FK_risk_register_entries_permits_permit_id_site_id_organization_id: (permit_id, site_id, organization_id) -> permits (id, site_id, organization_id); delete=NoAction
- FK_risk_register_entries_risk_matrices_risk_matrix_id_organization_id: (risk_matrix_id, organization_id) -> risk_matrices (id, organization_id); delete=NoAction
- FK_risk_register_entries_sites_site_id_organization_id: (site_id, organization_id) -> sites (id, organization_id); delete=NoAction
- FK_risk_register_entries_users_owner_user_id: (owner_user_id) -> users (id); delete=NoAction
- FK_risk_register_entries_work_areas_work_area_id_site_id: (work_area_id, site_id) -> work_areas (id, site_id); delete=NoAction

## role_permissions

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| role_id | char(36) | False | none |
| permission_id | char(36) | False | none |

Keys and indexes:

- PK_role_permissions: UNIQUE (role_id, permission_id)
- IX_role_permissions_permission_id: INDEX (permission_id)
- IX_role_permissions_role_id: INDEX (role_id)

Relationships:

- FK_role_permissions_permissions_permission_id: (permission_id) -> permissions (id); delete=NoAction
- FK_role_permissions_roles_role_id: (role_id) -> roles (id); delete=NoAction

## roles

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| description | nvarchar(500) | True | none |
| key | nvarchar(60) | False | none |
| name | nvarchar(120) | False | none |
| scope | nvarchar(30) | False | none |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |

Keys and indexes:

- PK_roles: UNIQUE (id)
- IX_roles_key: UNIQUE INDEX (key)

Relationships:


## safety_passports

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| employee_identifier | nvarchar(60) | True | none |
| organization_id | char(36) | False | none |
| site_id | char(36) | False | none |
| status | nvarchar(30) | False | "PENDING" |
| subject_user_id | char(36) | False | none |
| title | nvarchar(160) | False | none |
| training_evidence | nvarchar(max) | False | none |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |
| valid_until | date | False | none |
| verified_at | datetime2(3) | True | none |
| verified_by_id | char(36) | True | none |
| version | int | False | 1 |

Keys and indexes:

- AK_safety_passports_id_organization_id: UNIQUE (id, organization_id)
- AK_safety_passports_id_site_id_organization_id: UNIQUE (id, site_id, organization_id)
- PK_safety_passports: UNIQUE (id)
- IX_safety_passports_organization_id: INDEX (organization_id)
- IX_safety_passports_organization_id_site_id_valid_until: INDEX (organization_id, site_id, valid_until)
- IX_safety_passports_organization_id_subject_user_id: INDEX (organization_id, subject_user_id)
- IX_safety_passports_site_id_organization_id: INDEX (site_id, organization_id)
- IX_safety_passports_subject_user_id: INDEX (subject_user_id)
- IX_safety_passports_verified_by_id: INDEX (verified_by_id)

Relationships:

- FK_safety_passports_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction
- FK_safety_passports_sites_site_id_organization_id: (site_id, organization_id) -> sites (id, organization_id); delete=NoAction
- FK_safety_passports_users_subject_user_id: (subject_user_id) -> users (id); delete=NoAction
- FK_safety_passports_users_verified_by_id: (verified_by_id) -> users (id); delete=NoAction

## sessions

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| expires_at | datetime2(3) | False | none |
| ip_address | nvarchar(64) | True | none |
| revoked_at | datetime2(3) | True | none |
| token_hash | nchar(64) | False | none |
| user_agent | nvarchar(500) | True | none |
| user_id | char(36) | False | none |

Keys and indexes:

- PK_sessions: UNIQUE (id)
- IX_sessions_token_hash: UNIQUE INDEX (token_hash)
- IX_sessions_user_id: INDEX (user_id)
- IX_sessions_user_id_expires_at: INDEX (user_id, expires_at)

Relationships:

- FK_sessions_users_user_id: (user_id) -> users (id); delete=NoAction

## simops_conflicts

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| detection_basis | nvarchar(40) | False | none |
| location_reference | nvarchar(300) | True | none |
| organization_id | char(36) | False | none |
| permit_a_id | char(36) | False | none |
| permit_b_id | char(36) | False | none |
| reported_by_id | char(36) | True | none |
| resolution_evidence | nvarchar(max) | True | none |
| reviewed_at | datetime2(3) | True | none |
| reviewed_by_id | char(36) | True | none |
| site_id | char(36) | False | none |
| status | nvarchar(30) | False | "OPEN" |
| title | nvarchar(160) | False | none |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |
| version | int | False | 1 |
| work_area_id | char(36) | True | none |

Keys and indexes:

- PK_simops_conflicts: UNIQUE (id)
- IX_simops_conflicts_id_organization_id: UNIQUE INDEX (id, organization_id)
- IX_simops_conflicts_organization_id: INDEX (organization_id)
- IX_simops_conflicts_organization_id_permit_a_id_permit_b_id: UNIQUE INDEX (organization_id, permit_a_id, permit_b_id)
- IX_simops_conflicts_organization_id_site_id_status: INDEX (organization_id, site_id, status)
- IX_simops_conflicts_permit_a_id_site_id_organization_id: INDEX (permit_a_id, site_id, organization_id)
- IX_simops_conflicts_permit_a_id_status: INDEX (permit_a_id, status)
- IX_simops_conflicts_permit_b_id_site_id_organization_id: INDEX (permit_b_id, site_id, organization_id)
- IX_simops_conflicts_permit_b_id_status: INDEX (permit_b_id, status)
- IX_simops_conflicts_reported_by_id: INDEX (reported_by_id)
- IX_simops_conflicts_reviewed_by_id: INDEX (reviewed_by_id)
- IX_simops_conflicts_site_id_organization_id: INDEX (site_id, organization_id)
- IX_simops_conflicts_work_area_id_site_id: INDEX (work_area_id, site_id)

Relationships:

- FK_simops_conflicts_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction
- FK_simops_conflicts_permits_permit_a_id_site_id_organization_id: (permit_a_id, site_id, organization_id) -> permits (id, site_id, organization_id); delete=NoAction
- FK_simops_conflicts_permits_permit_b_id_site_id_organization_id: (permit_b_id, site_id, organization_id) -> permits (id, site_id, organization_id); delete=NoAction
- FK_simops_conflicts_sites_site_id_organization_id: (site_id, organization_id) -> sites (id, organization_id); delete=NoAction
- FK_simops_conflicts_users_reported_by_id: (reported_by_id) -> users (id); delete=NoAction
- FK_simops_conflicts_users_reviewed_by_id: (reviewed_by_id) -> users (id); delete=NoAction
- FK_simops_conflicts_work_areas_work_area_id_site_id: (work_area_id, site_id) -> work_areas (id, site_id); delete=NoAction

## sites

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| address | nvarchar(300) | True | none |
| code | nvarchar(30) | False | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| description | nvarchar(500) | True | none |
| latitude | decimal(9,6) | True | none |
| longitude | decimal(9,6) | True | none |
| name | nvarchar(160) | False | none |
| organization_id | char(36) | False | none |
| row_version | rowversion | False | none |
| status | nvarchar(30) | False | "ACTIVE" |
| timezone | nvarchar(64) | True | none |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |

Keys and indexes:

- AK_sites_id_organization_id: UNIQUE (id, organization_id)
- PK_sites: UNIQUE (id)
- IX_sites_organization_id: INDEX (organization_id)
- IX_sites_organization_id_code: UNIQUE INDEX (organization_id, code)
- IX_sites_organization_id_status: INDEX (organization_id, status)

Relationships:

- FK_sites_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction

## stop_work_cases

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| closed_at | datetime2(3) | True | none |
| closed_by_id | char(36) | True | none |
| closure_evidence | nvarchar(max) | True | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| location_reference | nvarchar(300) | True | none |
| organization_id | char(36) | False | none |
| permit_id | char(36) | False | none |
| reported_by_id | char(36) | False | none |
| resumption_conditions | nvarchar(max) | True | none |
| reviewer_id | char(36) | True | none |
| status | nvarchar(30) | False | "OPEN" |
| suspension_id | char(36) | True | none |
| title | nvarchar(160) | False | none |
| unsafe_condition | nvarchar(max) | False | none |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |
| version | int | False | 1 |

Keys and indexes:

- AK_stop_work_cases_id_organization_id: UNIQUE (id, organization_id)
- PK_stop_work_cases: UNIQUE (id)
- IX_stop_work_cases_closed_by_id: INDEX (closed_by_id)
- IX_stop_work_cases_organization_id: INDEX (organization_id)
- IX_stop_work_cases_organization_id_permit_id_status: INDEX (organization_id, permit_id, status)
- IX_stop_work_cases_permit_id_organization_id: INDEX (permit_id, organization_id)
- IX_stop_work_cases_reported_by_id: INDEX (reported_by_id)
- IX_stop_work_cases_reviewer_id: INDEX (reviewer_id)
- IX_stop_work_cases_suspension_id_permit_id: INDEX (suspension_id, permit_id)

Relationships:

- FK_stop_work_cases_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction
- FK_stop_work_cases_permit_suspensions_suspension_id_permit_id: (suspension_id, permit_id) -> permit_suspensions (id, permit_id); delete=NoAction
- FK_stop_work_cases_permits_permit_id_organization_id: (permit_id, organization_id) -> permits (id, organization_id); delete=NoAction
- FK_stop_work_cases_users_closed_by_id: (closed_by_id) -> users (id); delete=NoAction
- FK_stop_work_cases_users_reported_by_id: (reported_by_id) -> users (id); delete=NoAction
- FK_stop_work_cases_users_reviewer_id: (reviewer_id) -> users (id); delete=NoAction

## user_roles

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| user_id | char(36) | False | none |
| role_id | char(36) | False | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| granted_by_id | char(36) | True | none |

Keys and indexes:

- PK_user_roles: UNIQUE (user_id, role_id)
- IX_user_roles_granted_by_id: INDEX (granted_by_id)
- IX_user_roles_role_id: INDEX (role_id)
- IX_user_roles_user_id: INDEX (user_id)

Relationships:

- FK_user_roles_roles_role_id: (role_id) -> roles (id); delete=NoAction
- FK_user_roles_users_granted_by_id: (granted_by_id) -> users (id); delete=NoAction
- FK_user_roles_users_user_id: (user_id) -> users (id); delete=NoAction

## users

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| AccessFailedCount | int | False | none |
| ConcurrencyStamp | nvarchar(max) | True | none |
| EmailConfirmed | bit | False | none |
| LockoutEnabled | bit | False | none |
| LockoutEnd | datetimeoffset | True | none |
| PhoneNumber | nvarchar(max) | True | none |
| PhoneNumberConfirmed | bit | False | none |
| SecurityStamp | nvarchar(max) | True | none |
| TwoFactorEnabled | bit | False | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| deleted_at | datetime2(3) | True | none |
| email | nvarchar(254) | False | none |
| email_verified_at | datetime2(3) | True | none |
| failed_login_count | int | False | 0 |
| full_name | nvarchar(160) | False | none |
| job_title | nvarchar(120) | True | none |
| last_login_at | datetime2(3) | True | none |
| locked_until | datetime2(3) | True | none |
| must_change_password | bit | False | true |
| normalized_email | nvarchar(256) | True | none |
| normalized_user_name | nvarchar(256) | True | none |
| password_changed_at | datetime2(3) | True | none |
| password_hash | nvarchar(255) | True | none |
| phone | nvarchar(40) | True | none |
| profile_image_url | nvarchar(500) | True | none |
| status | nvarchar(30) | False | "INVITED" |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |
| user_name | nvarchar(256) | True | none |

Keys and indexes:

- PK_users: UNIQUE (id)
- EmailIndex: UNIQUE INDEX (normalized_email); WHERE [normalized_email] IS NOT NULL
- IX_users_email: UNIQUE INDEX (email)
- IX_users_status: INDEX (status)
- UserNameIndex: UNIQUE INDEX (normalized_user_name); WHERE [normalized_user_name] IS NOT NULL

Relationships:


## work_areas

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| code | nvarchar(30) | False | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| description | nvarchar(500) | True | none |
| name | nvarchar(160) | False | none |
| organization_id | char(36) | False | none |
| row_version | rowversion | False | none |
| site_id | char(36) | False | none |
| status | nvarchar(30) | False | "ACTIVE" |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |
| zone_id | char(36) | True | none |

Keys and indexes:

- AK_work_areas_id_site_id: UNIQUE (id, site_id)
- PK_work_areas: UNIQUE (id)
- IX_work_areas_organization_id: INDEX (organization_id)
- IX_work_areas_site_id_code: UNIQUE INDEX (site_id, code)
- IX_work_areas_site_id_organization_id: INDEX (site_id, organization_id)
- IX_work_areas_zone_id: INDEX (zone_id)
- IX_work_areas_zone_id_site_id: INDEX (zone_id, site_id)

Relationships:

- FK_work_areas_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction
- FK_work_areas_sites_site_id_organization_id: (site_id, organization_id) -> sites (id, organization_id); delete=NoAction
- FK_work_areas_zones_zone_id_site_id: (zone_id, site_id) -> zones (id, site_id); delete=NoAction

## zone_risk_observations

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| controls | nvarchar(max) | True | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| likelihood | int | False | none |
| location_reference | nvarchar(300) | True | none |
| organization_id | char(36) | False | none |
| recorded_by_id | char(36) | False | none |
| severity | int | False | none |
| site_id | char(36) | False | none |
| status | nvarchar(30) | False | "OPEN" |
| title | nvarchar(160) | False | none |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |
| version | int | False | 1 |
| zone_id | char(36) | True | none |

Keys and indexes:

- PK_zone_risk_observations: UNIQUE (id)
- IX_zone_risk_observations_id_organization_id: UNIQUE INDEX (id, organization_id)
- IX_zone_risk_observations_organization_id: INDEX (organization_id)
- IX_zone_risk_observations_organization_id_site_id_zone_id_status: INDEX (organization_id, site_id, zone_id, status)
- IX_zone_risk_observations_recorded_by_id: INDEX (recorded_by_id)
- IX_zone_risk_observations_site_id_organization_id: INDEX (site_id, organization_id)
- IX_zone_risk_observations_zone_id_site_id: INDEX (zone_id, site_id)

Relationships:

- FK_zone_risk_observations_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction
- FK_zone_risk_observations_sites_site_id_organization_id: (site_id, organization_id) -> sites (id, organization_id); delete=NoAction
- FK_zone_risk_observations_users_recorded_by_id: (recorded_by_id) -> users (id); delete=NoAction
- FK_zone_risk_observations_zones_zone_id_site_id: (zone_id, site_id) -> zones (id, site_id); delete=NoAction

## zones

| Column | SQL type | Nullable | Default |
|---|---|---|---|
| id | char(36) | False | CONVERT(char(36), NEWID()) |
| code | nvarchar(30) | False | none |
| created_at | datetime2(3) | False | SYSUTCDATETIME() |
| description | nvarchar(500) | True | none |
| name | nvarchar(160) | False | none |
| organization_id | char(36) | False | none |
| site_id | char(36) | False | none |
| status | nvarchar(30) | False | "ACTIVE" |
| updated_at | datetime2(3) | False | SYSUTCDATETIME() |

Keys and indexes:

- AK_zones_id_site_id: UNIQUE (id, site_id)
- PK_zones: UNIQUE (id)
- IX_zones_organization_id: INDEX (organization_id)
- IX_zones_site_id_code: UNIQUE INDEX (site_id, code)
- IX_zones_site_id_organization_id: INDEX (site_id, organization_id)

Relationships:

- FK_zones_organizations_organization_id: (organization_id) -> organizations (id); delete=NoAction
- FK_zones_sites_site_id_organization_id: (site_id, organization_id) -> sites (id, organization_id); delete=NoAction
