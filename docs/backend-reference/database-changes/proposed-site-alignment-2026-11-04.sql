/* =====================================================================================================================
   PROPOSAL ONLY - NOT APPLIED, NOT AN EF MIGRATION, NOT EXECUTED.
   SafePermit.Mvc / SQL Server. Drafted 2026-11-04 from a comparison of the 58 existing tables with the data the
   frontend stores (tasks, planned hazards, final report, settings, limits it enforces in the browser).

   How to use: review it, change the names you do not like, turn it into an EF migration (normal startup never migrates),
   and try it on a COPY of SafePermitMvc_Sandbox_20261101 first. Nothing here is verified against a live server: the
   database could not be reached from the session that wrote this, so the script has been read, not run.

   Conventions copied from the existing schema: char(36) ids with DEFAULT (CONVERT(char(36), NEWID())), datetime2(3) UTC
   timestamps, organization_id on every business table, composite keys (id, organization_id) / (id, site_id) so a child
   cannot point at another company's row, "version" for optimistic concurrency, and no cascading deletes.

   Sections
     1  Tasks, planned hazards, safety recommendation (new tables)
     2  permits: task link, final-report exception, expiry time, default for required_ppe
     3  risk_assessments: baseline versus worker hazard
     4  Final work report (new tables)
     5  Organization settings (new table)
     6  People: department and emergency contact
     7  Rules the frontend enforces in the browser, now also enforced by the database
     8  Permit status vocabulary and allowed transitions (needs your decision)
   ===================================================================================================================== */
SET XACT_ABORT ON;
BEGIN TRANSACTION;
GO

/* ---------------------------------------------------------------------------------------------------------------------
   1. Tasks. A supervisor assigns named workers to a task; the Safety Officer recommends the planned hazards; the
      supervisor releases it; each worker then prepares a SEPARATE permit.
   --------------------------------------------------------------------------------------------------------------------- */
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
    -- AWAITING_SAFETY -> RECOMMENDED | RETURNED -> RELEASED. Workers see only RELEASED tasks.
    [stage] nvarchar(30) NOT NULL DEFAULT N'AWAITING_SAFETY',
    [released_at] datetime2(3) NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [version] int NOT NULL DEFAULT 1,
    CONSTRAINT [PK_tasks] PRIMARY KEY ([id]),
    CONSTRAINT [AK_tasks_id_organization_id] UNIQUE ([id], [organization_id]),
    CONSTRAINT [CK_tasks_stage] CHECK ([stage] IN (N'AWAITING_SAFETY', N'RECOMMENDED', N'RETURNED', N'RELEASED')),
    CONSTRAINT [CK_tasks_schedule] CHECK ([planned_end_at] > [planned_start_at]),
    CONSTRAINT [CK_tasks_released] CHECK (([stage] = N'RELEASED' AND [released_at] IS NOT NULL) OR ([stage] <> N'RELEASED' AND [released_at] IS NULL)),
    CONSTRAINT [FK_tasks_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_tasks_permit_types_permit_type_id_organization_id] FOREIGN KEY ([permit_type_id], [organization_id]) REFERENCES [permit_types] ([id], [organization_id]),
    CONSTRAINT [FK_tasks_sites_site_id_organization_id] FOREIGN KEY ([site_id], [organization_id]) REFERENCES [sites] ([id], [organization_id]),
    CONSTRAINT [FK_tasks_work_areas_work_area_id_site_id] FOREIGN KEY ([work_area_id], [site_id]) REFERENCES [work_areas] ([id], [site_id]),
    CONSTRAINT [FK_tasks_users_supervisor_id] FOREIGN KEY ([supervisor_id]) REFERENCES [users] ([id])
);
CREATE INDEX [IX_tasks_organization_id_stage] ON [tasks] ([organization_id], [stage]);
CREATE INDEX [IX_tasks_supervisor_id_stage] ON [tasks] ([supervisor_id], [stage]);
GO

-- The named workers of a task (1 to 50; the cap is checked by the application: a CHECK cannot count rows in another table).
CREATE TABLE [task_workers] (
    [task_id] char(36) NOT NULL,
    [worker_id] char(36) NOT NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_task_workers] PRIMARY KEY ([task_id], [worker_id]),
    CONSTRAINT [FK_task_workers_tasks_task_id] FOREIGN KEY ([task_id]) REFERENCES [tasks] ([id]),
    CONSTRAINT [FK_task_workers_users_worker_id] FOREIGN KEY ([worker_id]) REFERENCES [users] ([id])
);
CREATE INDEX [IX_task_workers_worker_id] ON [task_workers] ([worker_id]);
GO

-- Planned hazards and controls. The database computes the scores (the client's values are never trusted) and refuses a
-- hazard whose controls do not bring the residual risk below 10 and below the starting score.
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
    [risk_score] AS ([likelihood] * [severity]) PERSISTED,
    [residual_risk_score] AS ([residual_likelihood] * [residual_severity]) PERSISTED,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_task_hazards] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_task_hazards_task_id_position] UNIQUE ([task_id], [position]),
    CONSTRAINT [CK_task_hazards_ratings] CHECK ([likelihood] BETWEEN 1 AND 5 AND [severity] BETWEEN 1 AND 5 AND [residual_likelihood] BETWEEN 1 AND 5 AND [residual_severity] BETWEEN 1 AND 5),
    CONSTRAINT [CK_task_hazards_residual] CHECK ([residual_likelihood] * [residual_severity] < 10 AND [residual_likelihood] * [residual_severity] < [likelihood] * [severity]),
    CONSTRAINT [CK_task_hazards_text] CHECK (LEN([hazard_description]) >= 3 AND LEN([control_measures]) >= 10),
    CONSTRAINT [FK_task_hazards_tasks_task_id] FOREIGN KEY ([task_id]) REFERENCES [tasks] ([id])
);
GO

-- Append-only history of the Safety Officer's answers (a returned task needs a reason of 5 characters or more).
CREATE TABLE [task_recommendations] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [task_id] char(36) NOT NULL,
    [decision] nvarchar(20) NOT NULL,
    [comment] nvarchar(500) NULL,
    [decided_by_id] char(36) NOT NULL,
    [hazards_changed] bit NOT NULL DEFAULT CAST(0 AS bit),
    [hazards_snapshot] nvarchar(max) NOT NULL,
    [created_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    CONSTRAINT [PK_task_recommendations] PRIMARY KEY ([id]),
    CONSTRAINT [CK_task_recommendations_decision] CHECK ([decision] IN (N'RECOMMENDED', N'RETURNED')),
    CONSTRAINT [CK_task_recommendations_reason] CHECK ([decision] = N'RECOMMENDED' OR LEN(ISNULL([comment], N'')) >= 5),
    CONSTRAINT [FK_task_recommendations_tasks_task_id] FOREIGN KEY ([task_id]) REFERENCES [tasks] ([id]),
    CONSTRAINT [FK_task_recommendations_users_decided_by_id] FOREIGN KEY ([decided_by_id]) REFERENCES [users] ([id])
);
CREATE INDEX [IX_task_recommendations_task_id_created_at] ON [task_recommendations] ([task_id], [created_at]);
GO

/* ---------------------------------------------------------------------------------------------------------------------
   2. permits
   --------------------------------------------------------------------------------------------------------------------- */
ALTER TABLE [permits] ADD
    [task_id] char(36) NULL,                                                  -- the task this permit was prepared for (NULL = older path)
    [closed_without_report] bit NOT NULL CONSTRAINT [DF_permits_closed_without_report] DEFAULT CAST(0 AS bit),
    [expired_at] datetime2(3) NULL;                                           -- set by the system when the scheduled end passes
GO
ALTER TABLE [permits] ADD CONSTRAINT [FK_permits_tasks_task_id_organization_id] FOREIGN KEY ([task_id], [organization_id]) REFERENCES [tasks] ([id], [organization_id]);
CREATE INDEX [IX_permits_task_id] ON [permits] ([task_id]);
GO
-- The worker wizard never asks for PPE as a separate field (it is a checklist item), yet required_ppe is NOT NULL with no default.
ALTER TABLE [permits] ADD CONSTRAINT [DF_permits_required_ppe] DEFAULT N'' FOR [required_ppe];
GO
-- A worker has one live permit per task; a rejected, cancelled or expired one frees the task for a new permit.
-- Status names follow section 8: adjust them if you choose a different vocabulary.
CREATE UNIQUE INDEX [UX_permits_task_id_requested_by_id_live] ON [permits] ([task_id], [requested_by_id])
    WHERE [task_id] IS NOT NULL AND [status] NOT IN (N'REJECTED', N'CANCELLED', N'EXPIRED');
GO

/* ---------------------------------------------------------------------------------------------------------------------
   3. risk_assessments: planned (baseline) hazards are locked for the worker, who can only add more.
   --------------------------------------------------------------------------------------------------------------------- */
ALTER TABLE [risk_assessments] ADD
    [source] nvarchar(20) NOT NULL CONSTRAINT [DF_risk_assessments_source] DEFAULT N'WORKER',
    [task_hazard_id] char(36) NULL;
GO
ALTER TABLE [risk_assessments] ADD CONSTRAINT [CK_risk_assessments_source] CHECK ([source] IN (N'BASELINE', N'WORKER'));
ALTER TABLE [risk_assessments] ADD CONSTRAINT [CK_risk_assessments_baseline_link] CHECK (([source] = N'BASELINE' AND [task_hazard_id] IS NOT NULL) OR ([source] <> N'BASELINE' AND [task_hazard_id] IS NULL));
ALTER TABLE [risk_assessments] ADD CONSTRAINT [FK_risk_assessments_task_hazards_task_hazard_id] FOREIGN KEY ([task_hazard_id]) REFERENCES [task_hazards] ([id]);
CREATE INDEX [IX_risk_assessments_task_hazard_id] ON [risk_assessments] ([task_hazard_id]);
GO

/* ---------------------------------------------------------------------------------------------------------------------
   4. Final work report. The worker files it on an Active or Expired permit; the assigned supervisor acknowledges it or
      returns it; a returned report is filed again as the next revision (older revisions stay as history).
   --------------------------------------------------------------------------------------------------------------------- */
CREATE TABLE [permit_completion_reports] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [organization_id] char(36) NOT NULL,
    [permit_id] char(36) NOT NULL,
    [revision] int NOT NULL DEFAULT 1,
    [status] nvarchar(20) NOT NULL DEFAULT N'SUBMITTED',
    [work_completed] nvarchar(10) NOT NULL,
    [unplanned_hazard] bit NOT NULL DEFAULT CAST(0 AS bit),
    [unplanned_description] nvarchar(500) NULL,
    [incident_level] nvarchar(20) NOT NULL DEFAULT N'NONE',
    [incident_description] nvarchar(800) NULL,
    [incident_id] char(36) NULL,                                              -- the register entry created for a near miss or incident (once per event)
    [site_left_safe] bit NOT NULL,
    [notes] nvarchar(500) NULL,
    [submitted_by_id] char(36) NOT NULL,
    [submitted_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [review_decision] nvarchar(20) NULL,
    [review_comment] nvarchar(500) NULL,
    [reviewed_by_id] char(36) NULL,
    [reviewed_at] datetime2(3) NULL,
    CONSTRAINT [PK_permit_completion_reports] PRIMARY KEY ([id]),
    CONSTRAINT [AK_permit_completion_reports_id_organization_id] UNIQUE ([id], [organization_id]),
    CONSTRAINT [UQ_permit_completion_reports_permit_id_revision] UNIQUE ([permit_id], [revision]),
    CONSTRAINT [CK_permit_completion_reports_status] CHECK ([status] IN (N'SUBMITTED', N'RETURNED', N'ACKNOWLEDGED')),
    CONSTRAINT [CK_permit_completion_reports_work] CHECK ([work_completed] IN (N'YES', N'PARTIAL')),
    CONSTRAINT [CK_permit_completion_reports_incident] CHECK ([incident_level] IN (N'NONE', N'NEAR_MISS', N'INCIDENT')),
    CONSTRAINT [CK_permit_completion_reports_site_safe] CHECK ([site_left_safe] = 1),
    CONSTRAINT [CK_permit_completion_reports_unplanned] CHECK ([unplanned_hazard] = 0 OR LEN(ISNULL([unplanned_description], N'')) >= 5),
    CONSTRAINT [CK_permit_completion_reports_incident_text] CHECK ([incident_level] = N'NONE' OR LEN(ISNULL([incident_description], N'')) >= 10),
    CONSTRAINT [CK_permit_completion_reports_review] CHECK ([review_decision] IS NULL OR [review_decision] IN (N'ACKNOWLEDGE', N'RETURN')),
    CONSTRAINT [CK_permit_completion_reports_return_reason] CHECK ([review_decision] <> N'RETURN' OR LEN(ISNULL([review_comment], N'')) >= 5),
    CONSTRAINT [FK_permit_completion_reports_permits_permit_id_organization_id] FOREIGN KEY ([permit_id], [organization_id]) REFERENCES [permits] ([id], [organization_id]),
    CONSTRAINT [FK_permit_completion_reports_incidents_incident_id_organization_id] FOREIGN KEY ([incident_id], [organization_id]) REFERENCES [incidents] ([id], [organization_id]),
    CONSTRAINT [FK_permit_completion_reports_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_permit_completion_reports_users_submitted_by_id] FOREIGN KEY ([submitted_by_id]) REFERENCES [users] ([id]),
    CONSTRAINT [FK_permit_completion_reports_users_reviewed_by_id] FOREIGN KEY ([reviewed_by_id]) REFERENCES [users] ([id])
);
CREATE INDEX [IX_permit_completion_reports_permit_id_status] ON [permit_completion_reports] ([permit_id], [status]);
GO

-- One answer per planned hazard: did the control work?
CREATE TABLE [permit_completion_report_hazards] (
    [id] char(36) NOT NULL DEFAULT (CONVERT(char(36), NEWID())),
    [report_id] char(36) NOT NULL,
    [risk_assessment_id] char(36) NOT NULL,
    [controls_worked] nvarchar(10) NOT NULL,
    [comment] nvarchar(500) NULL,
    CONSTRAINT [PK_permit_completion_report_hazards] PRIMARY KEY ([id]),
    CONSTRAINT [UQ_permit_completion_report_hazards_report_id_risk_assessment_id] UNIQUE ([report_id], [risk_assessment_id]),
    CONSTRAINT [CK_permit_completion_report_hazards_worked] CHECK ([controls_worked] IN (N'YES', N'PARTLY', N'NO')),
    CONSTRAINT [CK_permit_completion_report_hazards_comment] CHECK ([controls_worked] = N'YES' OR LEN(ISNULL([comment], N'')) >= 5),
    CONSTRAINT [FK_permit_completion_report_hazards_reports_report_id] FOREIGN KEY ([report_id]) REFERENCES [permit_completion_reports] ([id]),
    CONSTRAINT [FK_permit_completion_report_hazards_risk_assessments_risk_assessment_id] FOREIGN KEY ([risk_assessment_id]) REFERENCES [risk_assessments] ([id])
);
GO

/* ---------------------------------------------------------------------------------------------------------------------
   5. Organization settings. Only these values change behaviour; auto-expiry, decision confirmation, the activation
      recheck and the closure note are fixed rules, not settings.
   --------------------------------------------------------------------------------------------------------------------- */
CREATE TABLE [organization_settings] (
    [organization_id] char(36) NOT NULL,
    [default_permit_validity_hours] int NOT NULL DEFAULT 8,
    [maximum_permit_duration_hours] int NOT NULL DEFAULT 24,
    [notify_review_assignment] bit NOT NULL DEFAULT CAST(1 AS bit),
    [notify_returned_rejected] bit NOT NULL DEFAULT CAST(1 AS bit),
    [notify_final_approval] bit NOT NULL DEFAULT CAST(1 AS bit),
    [notify_permit_expiry] bit NOT NULL DEFAULT CAST(1 AS bit),
    [expiry_alert_minutes] int NOT NULL DEFAULT 30,
    [support_email] nvarchar(254) NULL,
    [updated_at] datetime2(3) NOT NULL DEFAULT (SYSUTCDATETIME()),
    [updated_by_id] char(36) NULL,
    [version] int NOT NULL DEFAULT 1,
    CONSTRAINT [PK_organization_settings] PRIMARY KEY ([organization_id]),
    CONSTRAINT [CK_organization_settings_hours] CHECK ([default_permit_validity_hours] > 0 AND [maximum_permit_duration_hours] >= [default_permit_validity_hours]),
    CONSTRAINT [CK_organization_settings_alert] CHECK ([expiry_alert_minutes] >= 0),
    CONSTRAINT [FK_organization_settings_organizations_organization_id] FOREIGN KEY ([organization_id]) REFERENCES [organizations] ([id]),
    CONSTRAINT [FK_organization_settings_users_updated_by_id] FOREIGN KEY ([updated_by_id]) REFERENCES [users] ([id])
);
GO

/* ---------------------------------------------------------------------------------------------------------------------
   6. People: the account form keeps a department and an emergency contact that users does not have.
      Both are personal data: decide who may read them before exposing them.
   --------------------------------------------------------------------------------------------------------------------- */
ALTER TABLE [organization_memberships] ADD [department] nvarchar(120) NULL;
ALTER TABLE [users] ADD
    [emergency_contact_name] nvarchar(120) NULL,
    [emergency_contact_phone] nvarchar(40) NULL;
GO

/* ---------------------------------------------------------------------------------------------------------------------
   7. Limits the frontend checks only in the browser. They apply to rows added from now on only if you add them
      WITH NOCHECK; WITH CHECK (shown) fails if an existing row already breaks the rule, so try it on a copy first.
      The "residual below 10 and below the starting score" rule is NOT put on risk_assessments: a worker may record a
      hazard that the reviewers then refuse, so that rule stays in task_hazards (above) and in the approval logic.
   --------------------------------------------------------------------------------------------------------------------- */
ALTER TABLE [permits] WITH CHECK ADD CONSTRAINT [CK_permits_worker_count] CHECK ([planned_worker_count] BETWEEN 1 AND 50);
ALTER TABLE [permits] WITH CHECK ADD CONSTRAINT [CK_permits_schedule] CHECK ([planned_end_at] > [planned_start_at]);
ALTER TABLE [risk_assessments] WITH CHECK ADD CONSTRAINT [CK_risk_assessments_ratings] CHECK ([likelihood] BETWEEN 1 AND 5 AND [severity] BETWEEN 1 AND 5 AND [residual_likelihood] BETWEEN 1 AND 5 AND [residual_severity] BETWEEN 1 AND 5);
GO

/* ---------------------------------------------------------------------------------------------------------------------
   8. Permit statuses. permits.status is free text (default DRAFT) and permit_status_transitions has no visible content,
      so the vocabulary below is a PROPOSAL that mirrors the frontend lifecycle in UPPER_SNAKE. Agree on the names first;
      sections 2 and 3 use REJECTED / CANCELLED / EXPIRED.
        Frontend                       Proposed value
        Draft                          DRAFT
        Pending Supervisor Review      PENDING_SUPERVISOR_REVIEW
        Pending Safety Review          PENDING_SAFETY_REVIEW
        Pending Admin Approval         PENDING_ADMIN_APPROVAL
        Approved                       APPROVED          (authorization only; work has not started)
        Active                         ACTIVE
        Returned for Correction        RETURNED_FOR_CORRECTION
        Rejected                       REJECTED
        Stopped                        STOPPED
        Closed                         CLOSED
        Cancelled                      CANCELLED
        Expired                        EXPIRED           (set by the system, terminal for work)
      Approving the resume of a permit that was ACTIVE goes to PENDING_SAFETY_REVIEW, never straight back to ACTIVE.
   --------------------------------------------------------------------------------------------------------------------- */
INSERT INTO [permit_status_transitions] ([from_status], [to_status]) VALUES
    (N'DRAFT', N'PENDING_SUPERVISOR_REVIEW'),
    (N'PENDING_SUPERVISOR_REVIEW', N'PENDING_SAFETY_REVIEW'),
    (N'PENDING_SUPERVISOR_REVIEW', N'RETURNED_FOR_CORRECTION'),
    (N'PENDING_SUPERVISOR_REVIEW', N'REJECTED'),
    (N'PENDING_SAFETY_REVIEW', N'PENDING_ADMIN_APPROVAL'),
    (N'PENDING_SAFETY_REVIEW', N'RETURNED_FOR_CORRECTION'),
    (N'PENDING_SAFETY_REVIEW', N'REJECTED'),
    (N'PENDING_ADMIN_APPROVAL', N'APPROVED'),
    (N'PENDING_ADMIN_APPROVAL', N'RETURNED_FOR_CORRECTION'),
    (N'PENDING_ADMIN_APPROVAL', N'REJECTED'),
    (N'RETURNED_FOR_CORRECTION', N'PENDING_SUPERVISOR_REVIEW'),
    (N'APPROVED', N'ACTIVE'),
    (N'APPROVED', N'CANCELLED'),
    (N'APPROVED', N'EXPIRED'),
    (N'APPROVED', N'STOPPED'),
    (N'ACTIVE', N'CLOSED'),
    (N'ACTIVE', N'STOPPED'),
    (N'ACTIVE', N'EXPIRED'),
    (N'STOPPED', N'PENDING_SAFETY_REVIEW'),
    (N'STOPPED', N'APPROVED'),
    (N'STOPPED', N'CANCELLED'),
    (N'STOPPED', N'EXPIRED');
GO

COMMIT TRANSACTION;
GO
