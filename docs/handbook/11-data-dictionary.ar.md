# قاموس نموذج البيانات

مستخرج من Entity classes وDbSets وإعدادات EF في المصدر. هذا وصف للكود، وليس فحصًا لـSQL Server أو قاعدة المالك. الحقول الملاحية ليست أعمدة مستقلة، و`?` يعني nullable في C#؛ تعريف العمود والـconstraints الفعلي في configuration/migration. الحقول الموروثة من IdentityUser وIdentityRole لا تتكرر هنا؛ راجع أنواع ASP.NET Core Identity الأساسية وإعداد EF لها. لا يُحذف جدول لأن اسمه لا يظهر في رحلة مستخدم.

كيانات مفهرسة: **88**؛ تعريفات DbSet في السياق: **88**؛ migrations بالمصدر: **11**.

| الكيان | DbSet | الجدول المعرّف | المصدر |
| --- | --- | --- | --- |
| `Agreement` | `Agreements` | `agreements` | [تعريف الكيان](../../src/SafePermit.Data/Entities/Agreement.cs) |
| `AspNetUserClaim` | `AspNetUserClaims` | `AspNetUserClaims` | [تعريف الكيان](../../src/SafePermit.Data/Entities/AspNetUserClaim.cs) |
| `AspNetUserLogin` | `AspNetUserLogins` | `AspNetUserLogins` | [تعريف الكيان](../../src/SafePermit.Data/Entities/AspNetUserLogin.cs) |
| `AspNetUserToken` | `AspNetUserTokens` | `AspNetUserTokens` | [تعريف الكيان](../../src/SafePermit.Data/Entities/AspNetUserToken.cs) |
| `Attachment` | `Attachments` | `attachments` | [تعريف الكيان](../../src/SafePermit.Data/Entities/Attachment.cs) |
| `AuditLog` | `AuditLogs` | `audit_logs` | [تعريف الكيان](../../src/SafePermit.Data/Entities/AuditLog.cs) |
| `ChecklistTemplate` | `ChecklistTemplates` | `checklist_templates` | [تعريف الكيان](../../src/SafePermit.Data/Entities/ChecklistTemplate.cs) |
| `ChecklistTemplateItem` | `ChecklistTemplateItems` | `checklist_template_items` | [تعريف الكيان](../../src/SafePermit.Data/Entities/ChecklistTemplateItem.cs) |
| `CommercialAuditEvent` | `CommercialAuditEvents` | `commercial_audit_events` | [تعريف الكيان](../../src/SafePermit.Data/Entities/CommercialAuditEvent.cs) |
| `CommercialBillingProfile` | `CommercialBillingProfiles` | `commercial_billing_profiles` | [تعريف الكيان](../../src/SafePermit.Data/Entities/CommercialBillingProfile.cs) |
| `CommercialCustomer` | `CommercialCustomers` | `commercial_customers` | [تعريف الكيان](../../src/SafePermit.Data/Entities/CommercialCustomer.cs) |
| `CommercialLeadEvent` | `CommercialLeadEvents` | `commercial_lead_events` | [تعريف الكيان](../../src/SafePermit.Data/Entities/CommercialLeadEvent.cs) |
| `CommercialOperation` | `CommercialOperations` | `commercial_operations` | [تعريف الكيان](../../src/SafePermit.Data/Entities/CommercialOperation.cs) |
| `CommercialRequest` | `CommercialRequests` | `commercial_requests` | [تعريف الكيان](../../src/SafePermit.Data/Entities/CommercialRequest.cs) |
| `ContactMessage` | `ContactMessages` | `contact_messages` | [تعريف الكيان](../../src/SafePermit.Data/Entities/ContactMessage.cs) |
| `Contractor` | `Contractors` | `contractors` | [تعريف الكيان](../../src/SafePermit.Data/Entities/Contractor.cs) |
| `CorrectiveAction` | `CorrectiveActions` | `corrective_actions` | [تعريف الكيان](../../src/SafePermit.Data/Entities/CorrectiveAction.cs) |
| `CorrectiveActionVerification` | `CorrectiveActionVerifications` | `corrective_action_verifications` | [تعريف الكيان](../../src/SafePermit.Data/Entities/CorrectiveActionVerification.cs) |
| `EmailChangeDelivery` | `EmailChangeDeliveries` | `email_change_deliveries` | [تعريف الكيان](../../src/SafePermit.Data/Entities/EmailChangeDelivery.cs) |
| `EmailChangeRequest` | `EmailChangeRequests` | `email_change_requests` | [تعريف الكيان](../../src/SafePermit.Data/Entities/EmailChangeRequest.cs) |
| `EmailChangeVerification` | `EmailChangeVerifications` | `email_change_verifications` | [تعريف الكيان](../../src/SafePermit.Data/Entities/EmailChangeVerification.cs) |
| `EmailOutbox` | `EmailOutbox` | `email_outbox` | [تعريف الكيان](../../src/SafePermit.Data/Entities/EmailOutbox.cs) |
| `Hazard` | `Hazards` | `hazards` | [تعريف الكيان](../../src/SafePermit.Data/Entities/Hazard.cs) |
| `HazardCategory` | `HazardCategories` | `hazard_categories` | [تعريف الكيان](../../src/SafePermit.Data/Entities/HazardCategory.cs) |
| `IdempotencyRequest` | `IdempotencyRequests` | `idempotency_requests` | [تعريف الكيان](../../src/SafePermit.Data/Entities/IdempotencyRequest.cs) |
| `Incident` | `Incidents` | `incidents` | [تعريف الكيان](../../src/SafePermit.Data/Entities/Incident.cs) |
| `Inspection` | `Inspections` | `inspections` | [تعريف الكيان](../../src/SafePermit.Data/Entities/Inspection.cs) |
| `InspectionFinding` | `InspectionFindings` | `inspection_findings` | [تعريف الكيان](../../src/SafePermit.Data/Entities/InspectionFinding.cs) |
| `Invoix` | `Invoices` | `invoices` | [تعريف الكيان](../../src/SafePermit.Data/Entities/Invoix.cs) |
| `IsolationPlanPoint` | `IsolationPlanPoints` | `isolation_plan_points` | [تعريف الكيان](../../src/SafePermit.Data/Entities/IsolationPlanPoint.cs) |
| `IsolationPlanRevision` | `IsolationPlanRevisions` | `isolation_plan_revisions` | [تعريف الكيان](../../src/SafePermit.Data/Entities/IsolationPlanRevision.cs) |
| `MembershipRole` | `MembershipRoles` | `membership_roles` | [تعريف الكيان](../../src/SafePermit.Data/Entities/MembershipRole.cs) |
| `Notification` | `Notifications` | `notifications` | [تعريف الكيان](../../src/SafePermit.Data/Entities/Notification.cs) |
| `Organization` | `Organizations` | `organizations` | [تعريف الكيان](../../src/SafePermit.Data/Entities/Organization.cs) |
| `OrganizationLifecycleSetting` | `OrganizationLifecycleSettings` | `organization_lifecycle_settings` | [تعريف الكيان](../../src/SafePermit.Data/Entities/OrganizationLifecycleSetting.cs) |
| `OrganizationMembership` | `OrganizationMemberships` | `organization_memberships` | [تعريف الكيان](../../src/SafePermit.Data/Entities/OrganizationMembership.cs) |
| `OrganizationSetting` | `OrganizationSettings` | `organization_settings` | [تعريف الكيان](../../src/SafePermit.Data/Entities/OrganizationSetting.cs) |
| `Payment` | `Payments` | `payments` | [تعريف الكيان](../../src/SafePermit.Data/Entities/Payment.cs) |
| `PaymentCheckoutSession` | `PaymentCheckoutSessions` | `payment_checkout_sessions` | [تعريف الكيان](../../src/SafePermit.Data/Entities/PaymentCheckoutSession.cs) |
| `PaymentWebhookEvent` | `PaymentWebhookEvents` | `payment_webhook_events` | [تعريف الكيان](../../src/SafePermit.Data/Entities/PaymentWebhookEvent.cs) |
| `Permission` | `Permissions` | `permissions` | [تعريف الكيان](../../src/SafePermit.Data/Entities/Permission.cs) |
| `Permit` | `Permits` | `permits` | [تعريف الكيان](../../src/SafePermit.Data/Entities/Permit.cs) |
| `PermitApproval` | `PermitApprovals` | `permit_approvals` | [تعريف الكيان](../../src/SafePermit.Data/Entities/PermitApproval.cs) |
| `PermitChecklistResponse` | `PermitChecklistResponses` | `permit_checklist_responses` | [تعريف الكيان](../../src/SafePermit.Data/Entities/PermitChecklistResponse.cs) |
| `PermitCompletionReport` | `PermitCompletionReports` | `permit_completion_reports` | [تعريف الكيان](../../src/SafePermit.Data/Entities/PermitCompletionReport.cs) |
| `PermitCompletionReportHazard` | `PermitCompletionReportHazards` | `permit_completion_report_hazards` | [تعريف الكيان](../../src/SafePermit.Data/Entities/PermitCompletionReportHazard.cs) |
| `PermitExtension` | `PermitExtensions` | `permit_extensions` | [تعريف الكيان](../../src/SafePermit.Data/Entities/PermitExtension.cs) |
| `PermitIsolation` | `PermitIsolations` | `permit_isolations` | [تعريف الكيان](../../src/SafePermit.Data/Entities/PermitIsolation.cs) |
| `PermitNumberSequence` | `PermitNumberSequences` | `permit_number_sequences` | [تعريف الكيان](../../src/SafePermit.Data/Entities/PermitNumberSequence.cs) |
| `PermitPassport` | `PermitPassports` | `permit_passports` | [تعريف الكيان](../../src/SafePermit.Data/Entities/PermitPassport.cs) |
| `PermitResumeRequest` | `PermitResumeRequests` | `permit_resume_requests` | [تعريف الكيان](../../src/SafePermit.Data/Entities/PermitResumeRequest.cs) |
| `PermitReviewCycle` | `PermitReviewCycles` | `permit_review_cycles` | [تعريف الكيان](../../src/SafePermit.Data/Entities/PermitReviewCycle.cs) |
| `PermitRevision` | `PermitRevisions` | `permit_revisions` | [تعريف الكيان](../../src/SafePermit.Data/Entities/PermitRevision.cs) |
| `PermitSafetyGate` | `PermitSafetyGates` | `permit_safety_gates` | [تعريف الكيان](../../src/SafePermit.Data/Entities/PermitSafetyGate.cs) |
| `PermitStatusTransition` | `PermitStatusTransitions` | `permit_status_transitions` | [تعريف الكيان](../../src/SafePermit.Data/Entities/PermitStatusTransition.cs) |
| `PermitSuspension` | `PermitSuspensions` | `permit_suspensions` | [تعريف الكيان](../../src/SafePermit.Data/Entities/PermitSuspension.cs) |
| `PermitType` | `PermitTypes` | `permit_types` | [تعريف الكيان](../../src/SafePermit.Data/Entities/PermitType.cs) |
| `PermitTypeApprovalStep` | `PermitTypeApprovalSteps` | `permit_type_approval_steps` | [تعريف الكيان](../../src/SafePermit.Data/Entities/PermitTypeApprovalStep.cs) |
| `PermitWorker` | `PermitWorkers` | `permit_workers` | [تعريف الكيان](../../src/SafePermit.Data/Entities/PermitWorker.cs) |
| `PtwPolicyAttestation` | `PtwPolicyAttestations` | `ptw_policy_attestations` | [تعريف الكيان](../../src/SafePermit.Data/Entities/PtwPolicy.cs) |
| `PtwPolicyDocument` | `PtwPolicyDocuments` | `ptw_policy_documents` | [تعريف الكيان](../../src/SafePermit.Data/Entities/PtwPolicy.cs) |
| `PtwPolicyEvent` | `PtwPolicyEvents` | `ptw_policy_events` | [تعريف الكيان](../../src/SafePermit.Data/Entities/PtwPolicy.cs) |
| `PtwPolicyVersion` | `PtwPolicyVersions` | `ptw_policy_versions` | [تعريف الكيان](../../src/SafePermit.Data/Entities/PtwPolicy.cs) |
| `Quotation` | `Quotations` | `quotations` | [تعريف الكيان](../../src/SafePermit.Data/Entities/Quotation.cs) |
| `RiskAssessment` | `RiskAssessments` | `risk_assessments` | [تعريف الكيان](../../src/SafePermit.Data/Entities/RiskAssessment.cs) |
| `RiskIndicator` | `RiskIndicators` | `risk_indicators` | [تعريف الكيان](../../src/SafePermit.Data/Entities/RiskIndicator.cs) |
| `RiskMatrix` | `RiskMatrices` | `risk_matrices` | [تعريف الكيان](../../src/SafePermit.Data/Entities/RiskMatrix.cs) |
| `RiskMatrixBand` | `RiskMatrixBands` | `risk_matrix_bands` | [تعريف الكيان](../../src/SafePermit.Data/Entities/RiskMatrixBand.cs) |
| `RiskRegisterEntry` | `RiskRegisterEntries` | `risk_register_entries` | [تعريف الكيان](../../src/SafePermit.Data/Entities/RiskRegisterEntry.cs) |
| `Role` | `Roles` | `roles` | [تعريف الكيان](../../src/SafePermit.Data/Entities/Role.cs) |
| `RolePermission` | `RolePermissions` | `role_permissions` | [تعريف الكيان](../../src/SafePermit.Data/Entities/RolePermission.cs) |
| `SafetyPassport` | `SafetyPassports` | `safety_passports` | [تعريف الكيان](../../src/SafePermit.Data/Entities/SafetyPassport.cs) |
| `Session` | `Sessions` | `sessions` | [تعريف الكيان](../../src/SafePermit.Data/Entities/Session.cs) |
| `SimopsAdvisoryNotice` | `SimopsAdvisoryNotices` | `simops_advisory_notices` | [تعريف الكيان](../../src/SafePermit.Data/Entities/SimopsAdvisoryNotice.cs) |
| `SimopsAdvisoryScopeState` | `SimopsAdvisoryScopeStates` | `simops_advisory_scope_state` | [تعريف الكيان](../../src/SafePermit.Data/Entities/SimopsAdvisoryScopeState.cs) |
| `SimopsConflict` | `SimopsConflicts` | `simops_conflicts` | [تعريف الكيان](../../src/SafePermit.Data/Entities/SimopsConflict.cs) |
| `Site` | `Sites` | `sites` | [تعريف الكيان](../../src/SafePermit.Data/Entities/Site.cs) |
| `StopWorkCase` | `StopWorkCases` | `stop_work_cases` | [تعريف الكيان](../../src/SafePermit.Data/Entities/StopWorkCase.cs) |
| `TaskHazard` | `TaskHazards` | `task_hazards` | [تعريف الكيان](../../src/SafePermit.Data/Entities/TaskHazard.cs) |
| `TaskMeeting` | `TaskMeetings` | `task_meetings` | [تعريف الكيان](../../src/SafePermit.Data/Entities/TaskMeeting.cs) |
| `TaskRecommendation` | `TaskRecommendations` | `task_recommendations` | [تعريف الكيان](../../src/SafePermit.Data/Entities/TaskRecommendation.cs) |
| `TaskWorker` | `TaskWorkers` | `task_workers` | [تعريف الكيان](../../src/SafePermit.Data/Entities/TaskWorker.cs) |
| `User` | `Users` | `users` | [تعريف الكيان](../../src/SafePermit.Data/Entities/User.cs) |
| `UserRole` | `UserRoles` | `user_roles` | [تعريف الكيان](../../src/SafePermit.Data/Entities/UserRole.cs) |
| `WorkArea` | `WorkAreas` | `work_areas` | [تعريف الكيان](../../src/SafePermit.Data/Entities/WorkArea.cs) |
| `WorkTask` | `Tasks` | `tasks` | [تعريف الكيان](../../src/SafePermit.Data/Entities/WorkTask.cs) |
| `Zone` | `Zones` | `zones` | [تعريف الكيان](../../src/SafePermit.Data/Entities/Zone.cs) |
| `ZoneRiskObservation` | `ZoneRiskObservations` | `zone_risk_observations` | [تعريف الكيان](../../src/SafePermit.Data/Entities/ZoneRiskObservation.cs) |

## الحقول حسب الكيان

### Agreement

[المصدر](../../src/SafePermit.Data/Entities/Agreement.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `CustomerId` | `string` | قيمة |
| `QuotationId` | `string` | قيمة |
| `StartDate` | `DateOnly` | قيمة |
| `EndDate` | `DateOnly` | قيمة |
| `Status` | `string` | قيمة |
| `SetupEvidence` | `string?` | قيمة |
| `SetupRecordedAt` | `DateTime?` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `Customer` | `CommercialCustomer` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Quotation` | `Quotation` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1730)؛ CHECK: `CK_agreements_status`, `CK_agreements_term`, `CK_agreements_setup`.

### AspNetUserClaim

[المصدر](../../src/SafePermit.Data/Entities/AspNetUserClaim.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `User` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L11)؛ CHECK: لا CHECK التقطه الفهرس.

### AspNetUserLogin

[المصدر](../../src/SafePermit.Data/Entities/AspNetUserLogin.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `User` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L24)؛ CHECK: لا CHECK التقطه الفهرس.

### AspNetUserToken

[المصدر](../../src/SafePermit.Data/Entities/AspNetUserToken.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `User` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L37)؛ CHECK: لا CHECK التقطه الفهرس.

### Attachment

[المصدر](../../src/SafePermit.Data/Entities/Attachment.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `ActionVerificationId` | `string?` | قيمة |
| `ChecklistResponseId` | `string?` | قيمة |
| `ContractorId` | `string?` | قيمة |
| `CorrectiveActionId` | `string?` | قيمة |
| `DeletedAt` | `DateTime?` | قيمة |
| `DocumentType` | `string` | قيمة |
| `FileSizeBytes` | `long` | قيمة |
| `IncidentId` | `string?` | قيمة |
| `InspectionId` | `string?` | قيمة |
| `IsolationId` | `string?` | قيمة |
| `MimeType` | `string` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `OriginalFilename` | `string` | قيمة |
| `PermitId` | `string?` | قيمة |
| `ResumeRequestId` | `string?` | قيمة |
| `RiskAssessmentId` | `string?` | قيمة |
| `SafetyGateId` | `string?` | قيمة |
| `SafetyPassportId` | `string?` | قيمة |
| `Sha256` | `string` | قيمة |
| `StopWorkCaseId` | `string?` | قيمة |
| `StorageKey` | `string` | قيمة |
| `UploadState` | `string` | قيمة |
| `UploadedAt` | `DateTime` | قيمة |
| `UploadedById` | `string` | قيمة |
| `UserId` | `string?` | قيمة |
| `Contractor` | `Contractor?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `ActionVerification` | `CorrectiveActionVerification?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `CorrectiveAction` | `CorrectiveAction?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Incident` | `Incident?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Inspection` | `Inspection?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `ChecklistResponse` | `PermitChecklistResponse?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Isolation` | `PermitIsolation?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `ResumeRequest` | `PermitResumeRequest?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `SafetyGate` | `PermitSafetyGate?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Permit` | `Permit?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `RiskAssessment` | `RiskAssessment?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `SafetyPassport` | `SafetyPassport?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `StopWorkCase` | `StopWorkCase?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `UploadedBy` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `User` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L50)؛ CHECK: لا CHECK التقطه الفهرس.

### AuditLog

[المصدر](../../src/SafePermit.Data/Entities/AuditLog.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `long` | قيمة |
| `Action` | `string` | قيمة |
| `ActorUserId` | `string?` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `EntityId` | `string` | قيمة |
| `EntityType` | `string` | قيمة |
| `IpAddress` | `string?` | قيمة |
| `NewValues` | `string?` | قيمة |
| `OrganizationId` | `string?` | قيمة |
| `PreviousValues` | `string?` | قيمة |
| `RequestId` | `string?` | قيمة |
| `UserAgent` | `string?` | قيمة |
| `Organization` | `Organization?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `ActorUser` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L102)؛ CHECK: لا CHECK التقطه الفهرس.

### ChecklistTemplate

[المصدر](../../src/SafePermit.Data/Entities/ChecklistTemplate.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `IsActive` | `bool` | قيمة |
| `Name` | `string` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `PermitTypeId` | `string` | قيمة |
| `PublishedAt` | `DateTime?` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `Version` | `int` | قيمة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `PermitType` | `PermitType` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L151)؛ CHECK: لا CHECK التقطه الفهرس.

### ChecklistTemplateItem

[المصدر](../../src/SafePermit.Data/Entities/ChecklistTemplateItem.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `AllowNotApplicable` | `bool` | قيمة |
| `Code` | `string` | قيمة |
| `Guidance` | `string?` | قيمة |
| `IsRequired` | `bool` | قيمة |
| `NumericMax` | `decimal?` | قيمة |
| `NumericMin` | `decimal?` | قيمة |
| `Prompt` | `string` | قيمة |
| `RequiresEvidence` | `bool` | قيمة |
| `ResponseType` | `string` | قيمة |
| `SortOrder` | `int` | قيمة |
| `TemplateId` | `string` | قيمة |
| `Unit` | `string?` | قيمة |
| `Template` | `ChecklistTemplate` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L127)؛ CHECK: لا CHECK التقطه الفهرس.

### CommercialAuditEvent

[المصدر](../../src/SafePermit.Data/Entities/CommercialAuditEvent.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `EventType` | `string` | قيمة |
| `EntityId` | `string` | قيمة |
| `Note` | `string?` | قيمة |
| `Actor` | `string` | قيمة |
| `OccurredAt` | `DateTime` | قيمة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1857)؛ CHECK: لا CHECK التقطه الفهرس.

### CommercialBillingProfile

[المصدر](../../src/SafePermit.Data/Entities/CommercialBillingProfile.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `OwnerKey` | `string` | قيمة |
| `LegalName` | `string` | قيمة |
| `BillingEmail` | `string` | قيمة |
| `Address` | `string?` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1802)؛ CHECK: `CK_commercial_billing_profiles_name`.

### CommercialCustomer

[المصدر](../../src/SafePermit.Data/Entities/CommercialCustomer.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `RequestId` | `string` | قيمة |
| `Name` | `string` | قيمة |
| `Email` | `string` | قيمة |
| `BillingKey` | `string?` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `Request` | `CommercialRequest` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1685)؛ CHECK: لا CHECK التقطه الفهرس.

### CommercialLeadEvent

[المصدر](../../src/SafePermit.Data/Entities/CommercialLeadEvent.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `RequestId` | `string` | قيمة |
| `Status` | `string` | قيمة |
| `Note` | `string` | قيمة |
| `OccurredAt` | `DateTime` | قيمة |
| `Request` | `CommercialRequest` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1668)؛ CHECK: `CK_commercial_lead_events_status`, `CK_commercial_lead_events_note`.

### CommercialOperation

[المصدر](../../src/SafePermit.Data/Entities/CommercialOperation.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `Kind` | `string` | قيمة |
| `PayloadHash` | `string` | قيمة |
| `Result` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1872)؛ CHECK: لا CHECK التقطه الفهرس.

### CommercialRequest

[المصدر](../../src/SafePermit.Data/Entities/CommercialRequest.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `Kind` | `string` | قيمة |
| `OwnerKey` | `string?` | قيمة |
| `CompanyName` | `string` | قيمة |
| `ContactName` | `string?` | قيمة |
| `Email` | `string` | قيمة |
| `Phone` | `string?` | قيمة |
| `Address` | `string?` | قيمة |
| `Needs` | `string?` | قيمة |
| `Sites` | `int?` | قيمة |
| `People` | `int?` | قيمة |
| `Consent` | `bool?` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1645)؛ CHECK: `CK_commercial_requests_kind`, `CK_commercial_requests_kind_fields`.

### ContactMessage

[المصدر](../../src/SafePermit.Data/Entities/ContactMessage.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `Email` | `string` | قيمة |
| `Message` | `string` | قيمة |
| `Name` | `string` | قيمة |
| `OrganizationId` | `string?` | قيمة |
| `ReadAt` | `DateTime?` | قيمة |
| `ReadById` | `string?` | قيمة |
| `SubmittedById` | `string?` | قيمة |
| `Topic` | `string` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `Version` | `int` | قيمة |
| `Organization` | `Organization?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `ReadBy` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `SubmittedBy` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L171)؛ CHECK: لا CHECK التقطه الفهرس.

### Contractor

[المصدر](../../src/SafePermit.Data/Entities/Contractor.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `ApprovalExpiresAt` | `DateOnly?` | قيمة |
| `ApprovalStatus` | `string` | قيمة |
| `ApprovedAt` | `DateTime?` | قيمة |
| `ApprovedById` | `string?` | قيمة |
| `CertificationExpiresAt` | `DateOnly?` | قيمة |
| `CertificationStatus` | `string` | قيمة |
| `CompanyName` | `string` | قيمة |
| `ContactName` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `DeletedAt` | `DateTime?` | قيمة |
| `Email` | `string` | قيمة |
| `InsuranceCoverageAmount` | `decimal?` | قيمة |
| `InsuranceExpiresAt` | `DateOnly?` | قيمة |
| `InsurancePolicyNumber` | `string?` | قيمة |
| `InsuranceProvider` | `string?` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `Phone` | `string?` | قيمة |
| `RegistrationNumber` | `string` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `ApprovedBy` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L195)؛ CHECK: لا CHECK التقطه الفهرس.

### CorrectiveAction

[المصدر](../../src/SafePermit.Data/Entities/CorrectiveAction.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `CompletedAt` | `DateTime?` | قيمة |
| `CompletedById` | `string?` | قيمة |
| `CompletionNotes` | `string?` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `Description` | `string` | قيمة |
| `DueDate` | `DateOnly` | قيمة |
| `DueReminderSentAt` | `DateTime?` | قيمة |
| `IncidentId` | `string?` | قيمة |
| `InspectionFindingId` | `string?` | قيمة |
| `Mandatory` | `bool` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `ResponsiblePersonId` | `string` | قيمة |
| `Severity` | `string` | قيمة |
| `SiteId` | `string?` | قيمة |
| `SourceType` | `string?` | قيمة |
| `StandardReference` | `string?` | قيمة |
| `Status` | `string` | قيمة |
| `Title` | `string?` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `VerificationCycle` | `int` | قيمة |
| `Version` | `int` | قيمة |
| `Incident` | `Incident?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `InspectionFinding` | `InspectionFinding?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Site` | `Site?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `CompletedBy` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `ResponsiblePerson` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L251)؛ CHECK: لا CHECK التقطه الفهرس.

### CorrectiveActionVerification

[المصدر](../../src/SafePermit.Data/Entities/CorrectiveActionVerification.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `CorrectiveActionId` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `DecidedAt` | `DateTime` | قيمة |
| `Decision` | `string` | قيمة |
| `Evidence` | `string` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `ReviewedActionVersion` | `int` | قيمة |
| `ReviewerId` | `string` | قيمة |
| `VerificationCycle` | `int` | قيمة |
| `CorrectiveAction` | `CorrectiveAction` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Reviewer` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L228)؛ CHECK: لا CHECK التقطه الفهرس.

### EmailChangeDelivery

[المصدر](../../src/SafePermit.Data/Entities/EmailChangeDelivery.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `AttemptCount` | `int` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `EncryptedPayload` | `byte[]` | قيمة |
| `EncryptionKeyId` | `string` | قيمة |
| `LastErrorCode` | `string?` | قيمة |
| `LeaseUntil` | `DateTime?` | قيمة |
| `NextAttemptAt` | `DateTime` | قيمة |
| `ProviderMessageId` | `string?` | قيمة |
| `RecipientEmail` | `string` | قيمة |
| `SentAt` | `DateTime?` | قيمة |
| `Status` | `string` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `VerificationId` | `string` | قيمة |
| `Verification` | `EmailChangeVerification` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L290)؛ CHECK: لا CHECK التقطه الفهرس.

### EmailChangeRequest

[المصدر](../../src/SafePermit.Data/Entities/EmailChangeRequest.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `CancelledAt` | `DateTime?` | قيمة |
| `CompletedAt` | `DateTime?` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `CurrentEmail` | `string` | قيمة |
| `ExpiresAt` | `DateTime` | قيمة |
| `NewEmail` | `string` | قيمة |
| `Status` | `string` | قيمة |
| `UserId` | `string` | قيمة |
| `User` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L315)؛ CHECK: لا CHECK التقطه الفهرس.

### EmailChangeVerification

[المصدر](../../src/SafePermit.Data/Entities/EmailChangeVerification.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `AddressRole` | `string` | قيمة |
| `ConsumedAt` | `DateTime?` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `IssuedAt` | `DateTime` | قيمة |
| `RequestId` | `string` | قيمة |
| `TokenHash` | `string` | قيمة |
| `Request` | `EmailChangeRequest` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L335)؛ CHECK: لا CHECK التقطه الفهرس.

### EmailOutbox

[المصدر](../../src/SafePermit.Data/Entities/EmailOutbox.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `Kind` | `string` | قيمة |
| `DedupeKey` | `string` | قيمة |
| `ToAddress` | `string` | قيمة |
| `Subject` | `string` | قيمة |
| `BodyText` | `string?` | قيمة |
| `Status` | `string` | قيمة |
| `Attempts` | `int` | قيمة |
| `NextAttemptAt` | `DateTime` | قيمة |
| `LastError` | `string?` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `SentAt` | `DateTime?` | قيمة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1464)؛ CHECK: `CK_email_outbox_status`, `CK_email_outbox_attempts`.

### Hazard

[المصدر](../../src/SafePermit.Data/Entities/Hazard.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `CategoryId` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `Description` | `string?` | قيمة |
| `IsActive` | `bool` | قيمة |
| `Name` | `string` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `TypicalControls` | `string?` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `Category` | `HazardCategory` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L371)؛ CHECK: لا CHECK التقطه الفهرس.

### HazardCategory

[المصدر](../../src/SafePermit.Data/Entities/HazardCategory.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `Code` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `Description` | `string?` | قيمة |
| `IsActive` | `bool` | قيمة |
| `Name` | `string` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L353)؛ CHECK: لا CHECK التقطه الفهرس.

### IdempotencyRequest

[المصدر](../../src/SafePermit.Data/Entities/IdempotencyRequest.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `ActorUserId` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `EmailChangeRequestId` | `string?` | قيمة |
| `ExpiresAt` | `DateTime` | قيمة |
| `HmacKeyId` | `string` | قيمة |
| `Operation` | `string` | قيمة |
| `PayloadHmac` | `string` | قيمة |
| `RequestKey` | `string` | قيمة |
| `ResponseBody` | `string?` | قيمة |
| `ResponseStatus` | `int?` | قيمة |
| `State` | `string` | قيمة |
| `EmailChangeRequest` | `EmailChangeRequest?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `ActorUser` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L391)؛ CHECK: لا CHECK التقطه الفهرس.

### Incident

[المصدر](../../src/SafePermit.Data/Entities/Incident.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `ClosedAt` | `DateTime?` | قيمة |
| `ClosedById` | `string?` | قيمة |
| `ClosureEvidence` | `string?` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `Description` | `string` | قيمة |
| `ImmediateAction` | `string?` | قيمة |
| `IncidentType` | `string` | قيمة |
| `InvestigationLeadId` | `string?` | قيمة |
| `InvestigationStatus` | `string` | قيمة |
| `LocationDetail` | `string?` | قيمة |
| `OccurredAt` | `DateTime` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `PermitId` | `string?` | قيمة |
| `ReportedById` | `string` | قيمة |
| `RootCause` | `string?` | قيمة |
| `Severity` | `string` | قيمة |
| `SiteId` | `string` | قيمة |
| `Title` | `string` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `WorkAreaId` | `string?` | قيمة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Permit` | `Permit?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Site` | `Site` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `ClosedBy` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `InvestigationLead` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `ReportedBy` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `WorkArea` | `WorkArea?` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L414)؛ CHECK: لا CHECK التقطه الفهرس.

### Inspection

[المصدر](../../src/SafePermit.Data/Entities/Inspection.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `CompletedAt` | `DateTime?` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `InspectedAt` | `DateTime?` | قيمة |
| `InspectionType` | `string` | قيمة |
| `InspectorId` | `string` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `PermitId` | `string?` | قيمة |
| `ScheduledFor` | `DateTime?` | قيمة |
| `SiteId` | `string` | قيمة |
| `Status` | `string` | قيمة |
| `Summary` | `string?` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `WorkAreaId` | `string?` | قيمة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Permit` | `Permit?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Site` | `Site` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Inspector` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `WorkArea` | `WorkArea?` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L466)؛ CHECK: لا CHECK التقطه الفهرس.

### InspectionFinding

[المصدر](../../src/SafePermit.Data/Entities/InspectionFinding.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `Description` | `string` | قيمة |
| `InspectionId` | `string` | قيمة |
| `Severity` | `string` | قيمة |
| `Inspection` | `Inspection` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L452)؛ CHECK: لا CHECK التقطه الفهرس.

### Invoix

[المصدر](../../src/SafePermit.Data/Entities/Invoix.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `Number` | `string` | قيمة |
| `AgreementId` | `string` | قيمة |
| `TotalMinor` | `long` | قيمة |
| `Currency` | `string` | قيمة |
| `Status` | `string` | قيمة |
| `DueDate` | `DateOnly` | قيمة |
| `IssuedAt` | `DateTime` | قيمة |
| `Agreement` | `Agreement` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1754)؛ CHECK: `CK_invoices_currency`, `CK_invoices_status`, `CK_invoices_amount`.

### IsolationPlanPoint

[المصدر](../../src/SafePermit.Data/Entities/IsolationPlanPoint.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `RevisionId` | `string` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `Sequence` | `int` | قيمة |
| `Label` | `string` | قيمة |
| `EquipmentReference` | `string?` | قيمة |
| `LocationText` | `string?` | قيمة |
| `EnergyType` | `string?` | قيمة |
| `EnergyDescription` | `string` | قيمة |
| `IsolationMethod` | `string?` | قيمة |
| `RequiredState` | `string?` | قيمة |
| `LockTagReference` | `string?` | قيمة |
| `Revision` | `IsolationPlanRevision` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/IsolationPlanConfiguration.cs#L45)؛ CHECK: `CK_isolation_plan_points_sequence`.

### IsolationPlanRevision

[المصدر](../../src/SafePermit.Data/Entities/IsolationPlanRevision.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `SiteId` | `string` | قيمة |
| `PermitId` | `string` | قيمة |
| `IsolationId` | `string` | قيمة |
| `RevisionNumber` | `int?` | قيمة |
| `Status` | `string` | قيمة |
| `Version` | `int` | قيمة |
| `CreatedById` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `RecordedById` | `string?` | قيمة |
| `RecordedAt` | `DateTime?` | قيمة |
| `RecordNote` | `string?` | قيمة |
| `SupersedesRevisionId` | `string?` | قيمة |
| `ContentHash` | `string?` | قيمة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Permit` | `Permit` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Isolation` | `PermitIsolation` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `CreatedBy` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `RecordedBy` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Points` | `ICollection<IsolationPlanPoint>` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/IsolationPlanConfiguration.cs#L10)؛ CHECK: `CK_isolation_plan_revisions_status`, `CK_isolation_plan_revisions_recorded`, `CK_isolation_plan_revisions_number`.

### MembershipRole

[المصدر](../../src/SafePermit.Data/Entities/MembershipRole.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `GrantedById` | `string?` | قيمة |
| `MembershipId` | `string` | قيمة |
| `RoleId` | `string` | قيمة |
| `SiteId` | `string?` | قيمة |
| `Membership` | `OrganizationMembership` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Role` | `Role` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Site` | `Site?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `GrantedBy` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L495)؛ CHECK: لا CHECK التقطه الفهرس.

### Notification

[المصدر](../../src/SafePermit.Data/Entities/Notification.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `CorrectiveActionId` | `string?` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `IncidentId` | `string?` | قيمة |
| `Message` | `string` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `PermitId` | `string?` | قيمة |
| `ReadAt` | `DateTime?` | قيمة |
| `RecipientId` | `string` | قيمة |
| `Title` | `string` | قيمة |
| `Type` | `string` | قيمة |
| `CorrectiveAction` | `CorrectiveAction?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Incident` | `Incident?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Permit` | `Permit?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Recipient` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L513)؛ CHECK: لا CHECK التقطه الفهرس.

### Organization

[المصدر](../../src/SafePermit.Data/Entities/Organization.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `AddressLine1` | `string?` | قيمة |
| `AddressLine2` | `string?` | قيمة |
| `City` | `string?` | قيمة |
| `CountryCode` | `string?` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `DisplayName` | `string` | قيمة |
| `Email` | `string?` | قيمة |
| `Industry` | `string?` | قيمة |
| `LegalName` | `string` | قيمة |
| `LogoUrl` | `string?` | قيمة |
| `Phone` | `string?` | قيمة |
| `PostalCode` | `string?` | قيمة |
| `Region` | `string?` | قيمة |
| `Slug` | `string` | قيمة |
| `Status` | `string` | قيمة |
| `Timezone` | `string` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L559)؛ CHECK: لا CHECK التقطه الفهرس.

### OrganizationLifecycleSetting

[المصدر](../../src/SafePermit.Data/Entities/OrganizationLifecycleSetting.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `OrganizationId` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/OrganizationLifecycleSettingConfiguration.cs#L10)؛ CHECK: `CK_organization_lifecycle_legacy`.

### OrganizationMembership

[المصدر](../../src/SafePermit.Data/Entities/OrganizationMembership.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `ContractorId` | `string?` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `EmployeeNumber` | `string?` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `Status` | `string` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `UserId` | `string` | قيمة |
| `Contractor` | `Contractor?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `User` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L539)؛ CHECK: لا CHECK التقطه الفهرس.

### OrganizationSetting

[المصدر](../../src/SafePermit.Data/Entities/OrganizationSetting.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `OrganizationId` | `string` | قيمة |
| `DefaultTaskHours` | `int` | قيمة |
| `MaximumTaskHours` | `int` | قيمة |
| `AdminNotificationOptions` | `string?` | قيمة |
| `ExpiryAlertLeadMinutes` | `int?` | قيمة |
| `SupportContact` | `string?` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `Version` | `int` | قيمة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1627)؛ CHECK: `CK_organization_settings_hours`.

### Payment

[المصدر](../../src/SafePermit.Data/Entities/Payment.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `InvoiceId` | `string` | قيمة |
| `TotalMinor` | `long` | قيمة |
| `Currency` | `string` | قيمة |
| `Method` | `string` | قيمة |
| `ProviderRef` | `string?` | قيمة |
| `Reference` | `string` | قيمة |
| `Note` | `string` | قيمة |
| `PaidDate` | `DateOnly` | قيمة |
| `RecordedAt` | `DateTime` | قيمة |
| `Invoice` | `Invoix` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1776)؛ CHECK: `CK_payments_currency`, `CK_payments_method`, `CK_payments_amount`, `CK_payments_text`.

### PaymentCheckoutSession

[المصدر](../../src/SafePermit.Data/Entities/PaymentCheckoutSession.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `InvoiceId` | `string` | قيمة |
| `Provider` | `string` | قيمة |
| `ProviderSessionId` | `string` | قيمة |
| `AmountMinor` | `long` | قيمة |
| `Currency` | `string` | قيمة |
| `Status` | `string` | قيمة |
| `RequestedBy` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `CompletedAt` | `DateTime?` | قيمة |
| `Invoice` | `Invoix` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1816)؛ CHECK: `CK_payment_checkout_sessions_provider`, `CK_payment_checkout_sessions_currency`, `CK_payment_checkout_sessions_status`, `CK_payment_checkout_sessions_amount`.

### PaymentWebhookEvent

[المصدر](../../src/SafePermit.Data/Entities/PaymentWebhookEvent.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `Provider` | `string` | قيمة |
| `EventType` | `string` | قيمة |
| `Outcome` | `string` | قيمة |
| `Detail` | `string?` | قيمة |
| `ReceivedAt` | `DateTime` | قيمة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1841)؛ CHECK: `CK_payment_webhook_events_provider`, `CK_payment_webhook_events_outcome`.

### Permission

[المصدر](../../src/SafePermit.Data/Entities/Permission.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `Description` | `string` | قيمة |
| `Key` | `string` | قيمة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L586)؛ CHECK: لا CHECK التقطه الفهرس.

### Permit

[المصدر](../../src/SafePermit.Data/Entities/Permit.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `ActualEndAt` | `DateTime?` | قيمة |
| `ActualStartAt` | `DateTime?` | قيمة |
| `ApprovedAt` | `DateTime?` | قيمة |
| `CancellationReason` | `string?` | قيمة |
| `ChecklistTemplateId` | `string?` | قيمة |
| `ClosedAt` | `DateTime?` | قيمة |
| `ClosedById` | `string?` | قيمة |
| `ClosureNotes` | `string?` | قيمة |
| `ContractorId` | `string?` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `Description` | `string` | قيمة |
| `EmergencyInstructions` | `string?` | قيمة |
| `IsEmergency` | `bool` | قيمة |
| `IsolationRequirements` | `string?` | قيمة |
| `IssuedAt` | `DateTime?` | قيمة |
| `IssuedById` | `string?` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `PermitNumber` | `string` | قيمة |
| `PermitTypeId` | `string` | قيمة |
| `PlannedEndAt` | `DateTime` | قيمة |
| `PlannedStartAt` | `DateTime` | قيمة |
| `PlannedWorkerCount` | `int` | قيمة |
| `Priority` | `string` | قيمة |
| `RequestedById` | `string` | قيمة |
| `RequiredPpe` | `string` | قيمة |
| `RequiresCompetencyCheck` | `bool?` | قيمة |
| `RequiresGasTest` | `bool?` | قيمة |
| `RequiresIsolation` | `bool?` | قيمة |
| `ReviewCycle` | `int` | قيمة |
| `RevisionNumber` | `int` | قيمة |
| `SiteId` | `string` | قيمة |
| `Status` | `string` | قيمة |
| `SubmittedAt` | `DateTime?` | قيمة |
| `SupervisorId` | `string?` | قيمة |
| `Timezone` | `string?` | قيمة |
| `Title` | `string` | قيمة |
| `ToolsAndEquipment` | `string?` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `Version` | `int` | قيمة |
| `WorkAreaId` | `string` | قيمة |
| `WorkConditions` | `string?` | قيمة |
| `TaskId` | `string?` | قيمة |
| `ClosedWithoutReport` | `bool` | قيمة |
| `ExpiredAt` | `DateTime?` | قيمة |
| `ChecklistTemplate` | `ChecklistTemplate?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Contractor` | `Contractor?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `PermitType` | `PermitType` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Site` | `Site` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `ClosedBy` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `IssuedBy` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `RequestedBy` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Supervisor` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `WorkArea` | `WorkArea` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Task` | `WorkTask?` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L935)؛ CHECK: `CK_permits_status`, `CK_permits_expired_state`.

### PermitApproval

[المصدر](../../src/SafePermit.Data/Entities/PermitApproval.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `AssignedReviewerId` | `string?` | قيمة |
| `Comments` | `string?` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `DecidedAt` | `DateTime?` | قيمة |
| `DecidedById` | `string?` | قيمة |
| `Decision` | `string` | قيمة |
| `PermitId` | `string` | قيمة |
| `RejectionReason` | `string?` | قيمة |
| `RequiredRoleId` | `string` | قيمة |
| `ReviewCycle` | `int` | قيمة |
| `ReviewCycleRecordId` | `string?` | قيمة |
| `ReviewedPermitVersion` | `int?` | قيمة |
| `StepName` | `string` | قيمة |
| `StepOrder` | `int` | قيمة |
| `ReviewCycleRecord` | `PermitReviewCycle?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Permit` | `Permit` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `RequiredRole` | `Role` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `AssignedReviewer` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `DecidedBy` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L599)؛ CHECK: لا CHECK التقطه الفهرس.

### PermitChecklistResponse

[المصدر](../../src/SafePermit.Data/Entities/PermitChecklistResponse.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `CompletedAt` | `DateTime?` | قيمة |
| `CompletedById` | `string?` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `Notes` | `string?` | قيمة |
| `NumericValue` | `decimal?` | قيمة |
| `PermitId` | `string` | قيمة |
| `TemplateItemId` | `string` | قيمة |
| `TextValue` | `string?` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `YesNoNa` | `string?` | قيمة |
| `TemplateItem` | `ChecklistTemplateItem` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Permit` | `Permit` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `CompletedBy` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L628)؛ CHECK: لا CHECK التقطه الفهرس.

### PermitCompletionReport

[المصدر](../../src/SafePermit.Data/Entities/PermitCompletionReport.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `PermitId` | `string` | قيمة |
| `Revision` | `int` | قيمة |
| `Status` | `string` | قيمة |
| `WorkCompleted` | `string` | قيمة |
| `UnplannedHazardDescription` | `string?` | قيمة |
| `IncidentLevel` | `string` | قيمة |
| `IncidentId` | `string?` | قيمة |
| `SiteLeftSafe` | `bool` | قيمة |
| `Notes` | `string?` | قيمة |
| `SubmittedById` | `string` | قيمة |
| `SubmittedAt` | `DateTime` | قيمة |
| `ReviewedById` | `string?` | قيمة |
| `ReviewDecision` | `string?` | قيمة |
| `ReviewComment` | `string?` | قيمة |
| `ReviewedAt` | `DateTime?` | قيمة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Permit` | `Permit` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Incident` | `Incident?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `SubmittedBy` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `ReviewedBy` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1570)؛ CHECK: `CK_permit_completion_reports_status`, `CK_permit_completion_reports_work_completed`, `CK_permit_completion_reports_incident_level`, `CK_permit_completion_reports_review_decision`, `CK_permit_completion_reports_review`, `CK_permit_completion_reports_return_reason`.

### PermitCompletionReportHazard

[المصدر](../../src/SafePermit.Data/Entities/PermitCompletionReportHazard.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `ReportId` | `string` | قيمة |
| `RiskAssessmentId` | `string?` | قيمة |
| `HazardDescription` | `string` | قيمة |
| `ControlsWorked` | `string` | قيمة |
| `Comment` | `string?` | قيمة |
| `Report` | `PermitCompletionReport` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `RiskAssessment` | `RiskAssessment?` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1608)؛ CHECK: `CK_permit_completion_report_hazards_controls_worked`, `CK_permit_completion_report_hazards_comment`.

### PermitExtension

[المصدر](../../src/SafePermit.Data/Entities/PermitExtension.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `DecidedAt` | `DateTime?` | قيمة |
| `DecidedById` | `string?` | قيمة |
| `DecisionComment` | `string?` | قيمة |
| `PermitId` | `string` | قيمة |
| `PreviousEndAt` | `DateTime` | قيمة |
| `Reason` | `string` | قيمة |
| `RequestedById` | `string` | قيمة |
| `RequestedEndAt` | `DateTime` | قيمة |
| `Status` | `string` | قيمة |
| `Permit` | `Permit` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `DecidedBy` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `RequestedBy` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L651)؛ CHECK: لا CHECK التقطه الفهرس.

### PermitIsolation

[المصدر](../../src/SafePermit.Data/Entities/PermitIsolation.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `EnergyAndControlDetails` | `string` | قيمة |
| `LocationReference` | `string?` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `PermitId` | `string` | قيمة |
| `Status` | `string` | قيمة |
| `Title` | `string` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `VerificationEvidence` | `string?` | قيمة |
| `VerifiedAt` | `DateTime?` | قيمة |
| `VerifiedById` | `string?` | قيمة |
| `VerifierId` | `string?` | قيمة |
| `Version` | `int` | قيمة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Permit` | `Permit` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `VerifiedBy` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Verifier` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L674)؛ CHECK: لا CHECK التقطه الفهرس.

### PermitNumberSequence

[المصدر](../../src/SafePermit.Data/Entities/PermitNumberSequence.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `OrganizationId` | `string` | قيمة |
| `NextValue` | `int` | قيمة |
| `Prefix` | `string` | قيمة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L701)؛ CHECK: لا CHECK التقطه الفهرس.

### PermitPassport

[المصدر](../../src/SafePermit.Data/Entities/PermitPassport.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `LinkedById` | `string` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `PassportId` | `string` | قيمة |
| `PermitId` | `string` | قيمة |
| `SiteId` | `string` | قيمة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Permit` | `Permit` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Passport` | `SafetyPassport` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Site` | `Site` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `LinkedBy` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L713)؛ CHECK: لا CHECK التقطه الفهرس.

### PermitResumeRequest

[المصدر](../../src/SafePermit.Data/Entities/PermitResumeRequest.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `DecidedAt` | `DateTime?` | قيمة |
| `DecidedById` | `string?` | قيمة |
| `DecisionEvidence` | `string?` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `PermitId` | `string` | قيمة |
| `Reason` | `string` | قيمة |
| `RequestedAt` | `DateTime` | قيمة |
| `RequestedById` | `string` | قيمة |
| `ReviewedPermitVersion` | `int?` | قيمة |
| `Status` | `string` | قيمة |
| `SuspensionId` | `string` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `Version` | `int` | قيمة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Suspension` | `PermitSuspension` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Permit` | `Permit` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `DecidedBy` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `RequestedBy` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L734)؛ CHECK: لا CHECK التقطه الفهرس.

### PermitReviewCycle

[المصدر](../../src/SafePermit.Data/Entities/PermitReviewCycle.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `ClosedAt` | `DateTime?` | قيمة |
| `ConfigurationSnapshot` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `CycleNumber` | `int` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `PermitId` | `string` | قيمة |
| `PermitVersion` | `int` | قيمة |
| `Reason` | `string` | قيمة |
| `StartedAt` | `DateTime` | قيمة |
| `StartedById` | `string` | قيمة |
| `SubmissionSnapshot` | `string` | قيمة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Permit` | `Permit` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `StartedBy` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L763)؛ CHECK: لا CHECK التقطه الفهرس.

### PermitRevision

[المصدر](../../src/SafePermit.Data/Entities/PermitRevision.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `ApprovedAt` | `DateTime?` | قيمة |
| `ApprovedById` | `string?` | قيمة |
| `ChangedById` | `string` | قيمة |
| `Changes` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `PermitId` | `string` | قيمة |
| `Reason` | `string` | قيمة |
| `RevisionNumber` | `int` | قيمة |
| `Permit` | `Permit` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `ApprovedBy` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `ChangedBy` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L788)؛ CHECK: لا CHECK التقطه الفهرس.

### PermitSafetyGate

[المصدر](../../src/SafePermit.Data/Entities/PermitSafetyGate.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `PermitId` | `string` | قيمة |
| `RequiredEvidence` | `string` | قيمة |
| `ReviewerId` | `string?` | قيمة |
| `Status` | `string` | قيمة |
| `Title` | `string` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `VerificationEvidence` | `string?` | قيمة |
| `VerifiedAt` | `DateTime?` | قيمة |
| `VerifiedById` | `string?` | قيمة |
| `Version` | `int` | قيمة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Permit` | `Permit` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Reviewer` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `VerifiedBy` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L809)؛ CHECK: لا CHECK التقطه الفهرس.

### PermitStatusTransition

[المصدر](../../src/SafePermit.Data/Entities/PermitStatusTransition.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `FromStatus` | `string` | قيمة |
| `ToStatus` | `string` | قيمة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L835)؛ CHECK: لا CHECK التقطه الفهرس.

### PermitSuspension

[المصدر](../../src/SafePermit.Data/Entities/PermitSuspension.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `PermitId` | `string` | قيمة |
| `PreviousStatus` | `string` | قيمة |
| `Reason` | `string` | قيمة |
| `ResumeReason` | `string?` | قيمة |
| `ResumeRequestedById` | `string?` | قيمة |
| `ResumedAt` | `DateTime?` | قيمة |
| `ResumedById` | `string?` | قيمة |
| `SuspendedAt` | `DateTime` | قيمة |
| `SuspendedById` | `string` | قيمة |
| `Permit` | `Permit` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `ResumeRequestedBy` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `ResumedBy` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `SuspendedBy` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L845)؛ CHECK: لا CHECK التقطه الفهرس.

### PermitType

[المصدر](../../src/SafePermit.Data/Entities/PermitType.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `Code` | `string` | قيمة |
| `ColorHex` | `string?` | قيمة |
| `ControlLevel` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `DefaultValidityHours` | `int` | قيمة |
| `Description` | `string?` | قيمة |
| `IsActive` | `bool` | قيمة |
| `MaxValidityHours` | `int` | قيمة |
| `Name` | `string` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `RequiresGasTest` | `bool` | قيمة |
| `RequiresIsolation` | `bool` | قيمة |
| `RiskMatrixId` | `string?` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `RiskMatrix` | `RiskMatrix?` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L887)؛ CHECK: `CK_permit_types_control_level`.

### PermitTypeApprovalStep

[المصدر](../../src/SafePermit.Data/Entities/PermitTypeApprovalStep.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `IsActive` | `bool` | قيمة |
| `Name` | `string` | قيمة |
| `PermitTypeId` | `string` | قيمة |
| `RequiredRoleId` | `string` | قيمة |
| `StepOrder` | `int` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `PermitType` | `PermitType` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `RequiredRole` | `Role` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L868)؛ CHECK: لا CHECK التقطه الفهرس.

### PermitWorker

[المصدر](../../src/SafePermit.Data/Entities/PermitWorker.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `AssignedRole` | `string` | قيمة |
| `AttendanceStatus` | `string` | قيمة |
| `BriefingAcknowledged` | `bool` | قيمة |
| `BriefingAcknowledgedAt` | `DateTime?` | قيمة |
| `BriefingReviewCycle` | `int?` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `PermitId` | `string` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `WorkerId` | `string` | قيمة |
| `Permit` | `Permit` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Worker` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L914)؛ CHECK: لا CHECK التقطه الفهرس.

### PtwPolicyAttestation

[المصدر](../../src/SafePermit.Data/Entities/PtwPolicy.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `VersionId` | `string` | قيمة |
| `Action` | `string` | قيمة |
| `ExpectedRevision` | `int` | قيمة |
| `ActorUserId` | `string` | قيمة |
| `KeyId` | `string` | قيمة |
| `Signature` | `string` | قيمة |
| `PublicKey` | `string` | قيمة |
| `AuthorizationReference` | `string` | قيمة |
| `CompetenceReference` | `string` | قيمة |
| `EvidenceSha256` | `string` | قيمة |
| `TrustValidUntil` | `DateTimeOffset` | قيمة |
| `SignedAt` | `DateTimeOffset` | قيمة |
| `RecordedAt` | `DateTime` | قيمة |
| `Reason` | `string` | قيمة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/PtwPolicyConfiguration.cs#L22)؛ CHECK: `CK_ptw_policy_action`.

### PtwPolicyDocument

[المصدر](../../src/SafePermit.Data/Entities/PtwPolicy.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `SiteId` | `string?` | قيمة |
| `Code` | `string` | قيمة |
| `Kind` | `string` | قيمة |
| `CreatedById` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `Revision` | `int` | قيمة |
| `NextVersion` | `int` | قيمة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/PtwPolicyConfiguration.cs#L9)؛ CHECK: `CK_ptw_policy_kind`, `CK_ptw_policy_counter`.

### PtwPolicyEvent

[المصدر](../../src/SafePermit.Data/Entities/PtwPolicy.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `VersionId` | `string` | قيمة |
| `Sequence` | `int` | قيمة |
| `Action` | `string` | قيمة |
| `ActorUserId` | `string` | قيمة |
| `At` | `DateTime` | قيمة |
| `ContentHash` | `string` | قيمة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/PtwPolicyConfiguration.cs#L27)؛ CHECK: لا CHECK التقطه الفهرس.

### PtwPolicyVersion

[المصدر](../../src/SafePermit.Data/Entities/PtwPolicy.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `DocumentId` | `string` | قيمة |
| `Number` | `int` | قيمة |
| `Title` | `string` | قيمة |
| `ContentJson` | `string` | قيمة |
| `ContentHash` | `string` | قيمة |
| `CreatedById` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `SupersedesVersionId` | `string?` | قيمة |
| `Status` | `string` | قيمة |
| `Revision` | `int` | قيمة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/PtwPolicyConfiguration.cs#L16)؛ CHECK: `CK_ptw_policy_status`, `CK_ptw_policy_version`.

### Quotation

[المصدر](../../src/SafePermit.Data/Entities/Quotation.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `CustomerId` | `string` | قيمة |
| `Status` | `string` | قيمة |
| `TotalMinor` | `long` | قيمة |
| `Currency` | `string` | قيمة |
| `Sites` | `int` | قيمة |
| `Users` | `int` | قيمة |
| `ValidUntil` | `DateOnly` | قيمة |
| `Scope` | `string` | قيمة |
| `Evidence` | `string?` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `UpdatedAt` | `DateTime?` | قيمة |
| `Customer` | `CommercialCustomer` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1702)؛ CHECK: `CK_quotations_status`, `CK_quotations_currency`, `CK_quotations_amount`, `CK_quotations_limits`, `CK_quotations_evidence`, `CK_quotations_scope`.

### RiskAssessment

[المصدر](../../src/SafePermit.Data/Entities/RiskAssessment.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `Cause` | `string?` | قيمة |
| `Consequence` | `string?` | قيمة |
| `ControlMeasures` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `CreatedById` | `string` | قيمة |
| `HazardDescription` | `string` | قيمة |
| `HazardId` | `string?` | قيمة |
| `Likelihood` | `int` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `PermitId` | `string` | قيمة |
| `ResidualLikelihood` | `int` | قيمة |
| `ResidualRiskLevel` | `string` | قيمة |
| `ResidualRiskScore` | `int` | قيمة |
| `ResidualSeverity` | `int` | قيمة |
| `ResponsiblePersonId` | `string?` | قيمة |
| `ReviewStatus` | `string` | قيمة |
| `ReviewedAt` | `DateTime?` | قيمة |
| `ReviewedById` | `string?` | قيمة |
| `RiskLevel` | `string` | قيمة |
| `RiskMatrixId` | `string` | قيمة |
| `RiskScore` | `int` | قيمة |
| `Severity` | `int` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `Source` | `string` | قيمة |
| `TaskHazardId` | `string?` | قيمة |
| `Hazard` | `Hazard?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Permit` | `Permit` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `RiskMatrix` | `RiskMatrix` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `CreatedBy` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `ResponsiblePerson` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `ReviewedBy` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `TaskHazard` | `TaskHazard?` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1005)؛ CHECK: `CK_risk_assessments_source`.

### RiskIndicator

[المصدر](../../src/SafePermit.Data/Entities/RiskIndicator.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `AnalystId` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `Interpretation` | `string` | قيمة |
| `LocationReference` | `string?` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `SiteId` | `string` | قيمة |
| `Status` | `string` | قيمة |
| `Title` | `string` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `Version` | `int` | قيمة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Site` | `Site` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Analyst` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1047)؛ CHECK: لا CHECK التقطه الفهرس.

### RiskMatrix

[المصدر](../../src/SafePermit.Data/Entities/RiskMatrix.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `IsDefault` | `bool` | قيمة |
| `LikelihoodLevels` | `int` | قيمة |
| `MaxAcceptableResidual` | `int` | قيمة |
| `Name` | `string` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `SeverityLevels` | `int` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `Version` | `int` | قيمة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1070)؛ CHECK: لا CHECK التقطه الفهرس.

### RiskMatrixBand

[المصدر](../../src/SafePermit.Data/Entities/RiskMatrixBand.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `Level` | `string` | قيمة |
| `MatrixId` | `string` | قيمة |
| `MaxScore` | `int` | قيمة |
| `MinScore` | `int` | قيمة |
| `Matrix` | `RiskMatrix` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1091)؛ CHECK: لا CHECK التقطه الفهرس.

### RiskRegisterEntry

[المصدر](../../src/SafePermit.Data/Entities/RiskRegisterEntry.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `Controls` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `Likelihood` | `int` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `OwnerUserId` | `string` | قيمة |
| `PermitId` | `string?` | قيمة |
| `ResidualLikelihood` | `int` | قيمة |
| `RiskMatrixId` | `string` | قيمة |
| `Severity` | `int` | قيمة |
| `SiteId` | `string` | قيمة |
| `Status` | `string` | قيمة |
| `Title` | `string` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `Version` | `int` | قيمة |
| `WorkAreaId` | `string?` | قيمة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Permit` | `Permit?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `RiskMatrix` | `RiskMatrix` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Site` | `Site` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `OwnerUser` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `WorkArea` | `WorkArea?` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1106)؛ CHECK: لا CHECK التقطه الفهرس.

### Role

[المصدر](../../src/SafePermit.Data/Entities/Role.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `Description` | `string?` | قيمة |
| `Key` | `string` | قيمة |
| `Name` | `string` | قيمة |
| `Scope` | `string` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1150)؛ CHECK: `CK_roles_key`.

### RolePermission

[المصدر](../../src/SafePermit.Data/Entities/RolePermission.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `RoleId` | `string` | قيمة |
| `PermissionId` | `string` | قيمة |
| `Permission` | `Permission` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Role` | `Role` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1138)؛ CHECK: لا CHECK التقطه الفهرس.

### SafetyPassport

[المصدر](../../src/SafePermit.Data/Entities/SafetyPassport.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `EmployeeIdentifier` | `string?` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `SiteId` | `string` | قيمة |
| `Status` | `string` | قيمة |
| `SubjectUserId` | `string` | قيمة |
| `Title` | `string` | قيمة |
| `TrainingEvidence` | `string` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `ValidUntil` | `DateOnly` | قيمة |
| `VerifiedAt` | `DateTime?` | قيمة |
| `VerifiedById` | `string?` | قيمة |
| `Version` | `int` | قيمة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Site` | `Site` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `SubjectUser` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `VerifiedBy` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1167)؛ CHECK: لا CHECK التقطه الفهرس.

### Session

[المصدر](../../src/SafePermit.Data/Entities/Session.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `ExpiresAt` | `DateTime` | قيمة |
| `IpAddress` | `string?` | قيمة |
| `RevokedAt` | `DateTime?` | قيمة |
| `TokenHash` | `string` | قيمة |
| `UserAgent` | `string?` | قيمة |
| `UserId` | `string` | قيمة |
| `User` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1194)؛ CHECK: لا CHECK التقطه الفهرس.

### SimopsAdvisoryNotice

[المصدر](../../src/SafePermit.Data/Entities/SimopsAdvisoryNotice.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `RecipientId` | `string` | قيمة |
| `PairKey` | `string` | قيمة |
| `PairFingerprint` | `string` | قيمة |
| `RuleVersion` | `string` | قيمة |
| `PermitAId` | `string` | قيمة |
| `PermitBId` | `string` | قيمة |
| `SiteId` | `string` | قيمة |
| `OverlapStart` | `DateTime` | قيمة |
| `OverlapEnd` | `DateTime` | قيمة |
| `Origin` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `ReadAt` | `DateTime?` | قيمة |
| `SupersededAt` | `DateTime?` | قيمة |
| `SupersededReason` | `string?` | قيمة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Recipient` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/SimopsAdvisoryConfiguration.cs#L29)؛ CHECK: `CK_simops_advisory_notices_origin`, `CK_simops_advisory_notices_reason`.

### SimopsAdvisoryScopeState

[المصدر](../../src/SafePermit.Data/Entities/SimopsAdvisoryScopeState.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `OrganizationId` | `string` | قيمة |
| `RuleVersion` | `string` | قيمة |
| `LastFingerprint` | `string?` | قيمة |
| `RecipientsDigest` | `string?` | قيمة |
| `EvaluatedAt` | `DateTime?` | قيمة |
| `CheckedAt` | `DateTime?` | قيمة |
| `ActivatedAt` | `DateTime` | قيمة |
| `LeaseOwner` | `string?` | قيمة |
| `LeaseUntil` | `DateTime?` | قيمة |
| `Version` | `int` | قيمة |
| `ConsecutiveFailures` | `int` | قيمة |
| `LastFailureAt` | `DateTime?` | قيمة |
| `LastError` | `string?` | قيمة |
| `Limited` | `bool` | قيمة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/SimopsAdvisoryConfiguration.cs#L9)؛ CHECK: لا CHECK التقطه الفهرس.

### SimopsConflict

[المصدر](../../src/SafePermit.Data/Entities/SimopsConflict.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `DetectionBasis` | `string` | قيمة |
| `LocationReference` | `string?` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `PermitAId` | `string` | قيمة |
| `PermitBId` | `string` | قيمة |
| `ReportedById` | `string?` | قيمة |
| `ResolutionEvidence` | `string?` | قيمة |
| `ReviewedAt` | `DateTime?` | قيمة |
| `ReviewedById` | `string?` | قيمة |
| `SiteId` | `string` | قيمة |
| `Status` | `string` | قيمة |
| `Title` | `string` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `Version` | `int` | قيمة |
| `WorkAreaId` | `string?` | قيمة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `PermitA` | `Permit` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `PermitB` | `Permit` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Site` | `Site` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `ReportedBy` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `ReviewedBy` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `WorkArea` | `WorkArea?` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1213)؛ CHECK: لا CHECK التقطه الفهرس.

### Site

[المصدر](../../src/SafePermit.Data/Entities/Site.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `Address` | `string?` | قيمة |
| `Code` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `Description` | `string?` | قيمة |
| `Latitude` | `decimal?` | قيمة |
| `Longitude` | `decimal?` | قيمة |
| `Name` | `string` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `RowVersion` | `byte[]` | قيمة |
| `Status` | `string` | قيمة |
| `Timezone` | `string?` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1249)؛ CHECK: `CK_sites_status`.

### StopWorkCase

[المصدر](../../src/SafePermit.Data/Entities/StopWorkCase.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `ClosedAt` | `DateTime?` | قيمة |
| `ClosedById` | `string?` | قيمة |
| `ClosureEvidence` | `string?` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `LocationReference` | `string?` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `PermitId` | `string` | قيمة |
| `ReportedById` | `string` | قيمة |
| `ResumptionConditions` | `string?` | قيمة |
| `ReviewerId` | `string?` | قيمة |
| `Status` | `string` | قيمة |
| `SuspensionId` | `string?` | قيمة |
| `Title` | `string` | قيمة |
| `UnsafeCondition` | `string` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `Version` | `int` | قيمة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Suspension` | `PermitSuspension?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Permit` | `Permit` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `ClosedBy` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `ReportedBy` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Reviewer` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1274)؛ CHECK: لا CHECK التقطه الفهرس.

### TaskHazard

[المصدر](../../src/SafePermit.Data/Entities/TaskHazard.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `TaskId` | `string` | قيمة |
| `Position` | `int` | قيمة |
| `HazardDescription` | `string` | قيمة |
| `ControlMeasures` | `string` | قيمة |
| `Likelihood` | `int` | قيمة |
| `Severity` | `int` | قيمة |
| `ResidualLikelihood` | `int` | قيمة |
| `ResidualSeverity` | `int` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `Task` | `WorkTask` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1525)؛ CHECK: `CK_task_hazards_ratings`, `CK_task_hazards_residual`, `CK_task_hazards_text`.

### TaskMeeting

[المصدر](../../src/SafePermit.Data/Entities/TaskMeeting.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `TaskId` | `string` | قيمة |
| `Provider` | `string` | قيمة |
| `ProviderMeetingId` | `string` | قيمة |
| `Topic` | `string` | قيمة |
| `StartsAt` | `DateTime` | قيمة |
| `DurationMinutes` | `int` | قيمة |
| `JoinUrl` | `string` | قيمة |
| `CreatedById` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `Task` | `WorkTask` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `CreatedBy` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1488)؛ CHECK: `CK_task_meetings_provider`, `CK_task_meetings_duration`.

### TaskRecommendation

[المصدر](../../src/SafePermit.Data/Entities/TaskRecommendation.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `TaskId` | `string` | قيمة |
| `Decision` | `string` | قيمة |
| `Comment` | `string?` | قيمة |
| `DecidedById` | `string` | قيمة |
| `HazardsChanged` | `bool` | قيمة |
| `HazardsSnapshot` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `Task` | `WorkTask` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `DecidedBy` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1549)؛ CHECK: `CK_task_recommendations_decision`, `CK_task_recommendations_reason`.

### TaskWorker

[المصدر](../../src/SafePermit.Data/Entities/TaskWorker.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `TaskId` | `string` | قيمة |
| `WorkerId` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `Task` | `WorkTask` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Worker` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1511)؛ CHECK: لا CHECK التقطه الفهرس.

### User

[المصدر](../../src/SafePermit.Data/Entities/User.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `CreatedAt` | `DateTime` | قيمة |
| `DeletedAt` | `DateTime?` | قيمة |
| `EmailVerifiedAt` | `DateTime?` | قيمة |
| `FailedLoginCount` | `int` | قيمة |
| `FullName` | `string` | قيمة |
| `JobTitle` | `string?` | قيمة |
| `LastLoginAt` | `DateTime?` | قيمة |
| `LockedUntil` | `DateTime?` | قيمة |
| `MustChangePassword` | `bool` | قيمة |
| `PasswordChangedAt` | `DateTime?` | قيمة |
| `Phone` | `string?` | قيمة |
| `ProfileImageUrl` | `string?` | قيمة |
| `Status` | `string` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1321)؛ CHECK: لا CHECK التقطه الفهرس.

### UserRole

[المصدر](../../src/SafePermit.Data/Entities/UserRole.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `UserId` | `string` | قيمة |
| `RoleId` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `GrantedById` | `string?` | قيمة |
| `Role` | `Role` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `GrantedBy` | `User?` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `User` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1306)؛ CHECK: لا CHECK التقطه الفهرس.

### WorkArea

[المصدر](../../src/SafePermit.Data/Entities/WorkArea.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `Code` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `Description` | `string?` | قيمة |
| `Name` | `string` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `RowVersion` | `byte[]` | قيمة |
| `SiteId` | `string` | قيمة |
| `Status` | `string` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `ZoneId` | `string?` | قيمة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Site` | `Site` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Zone` | `Zone?` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1360)؛ CHECK: `CK_work_areas_status`.

### WorkTask

[المصدر](../../src/SafePermit.Data/Entities/WorkTask.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `Title` | `string` | قيمة |
| `Description` | `string` | قيمة |
| `PermitTypeId` | `string` | قيمة |
| `SiteId` | `string` | قيمة |
| `WorkAreaId` | `string` | قيمة |
| `PlannedStartAt` | `DateTime` | قيمة |
| `PlannedEndAt` | `DateTime` | قيمة |
| `SupervisorId` | `string` | قيمة |
| `Stage` | `string` | قيمة |
| `ReleasedAt` | `DateTime?` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `Version` | `int` | قيمة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `PermitType` | `PermitType` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Site` | `Site` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `WorkArea` | `WorkArea` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Supervisor` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1431)؛ CHECK: `CK_tasks_stage`, `CK_tasks_schedule`, `CK_tasks_released`.

### Zone

[المصدر](../../src/SafePermit.Data/Entities/Zone.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `Code` | `string` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `Description` | `string?` | قيمة |
| `Name` | `string` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `SiteId` | `string` | قيمة |
| `Status` | `string` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Site` | `Site` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1411)؛ CHECK: لا CHECK التقطه الفهرس.

### ZoneRiskObservation

[المصدر](../../src/SafePermit.Data/Entities/ZoneRiskObservation.cs)

| الحقل | نوع C# | التصنيف |
| --- | --- | --- |
| `Id` | `string` | قيمة |
| `Controls` | `string?` | قيمة |
| `CreatedAt` | `DateTime` | قيمة |
| `Likelihood` | `int` | قيمة |
| `LocationReference` | `string?` | قيمة |
| `OrganizationId` | `string` | قيمة |
| `RecordedById` | `string` | قيمة |
| `Severity` | `int` | قيمة |
| `SiteId` | `string` | قيمة |
| `Status` | `string` | قيمة |
| `Title` | `string` | قيمة |
| `UpdatedAt` | `DateTime` | قيمة |
| `Version` | `int` | قيمة |
| `ZoneId` | `string?` | قيمة |
| `Organization` | `Organization` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Site` | `Site` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `RecordedBy` | `User` | علاقة ملاحية أو نوع يحتاج مراجعة |
| `Zone` | `Zone?` | علاقة ملاحية أو نوع يحتاج مراجعة |

[إعداد الجدول والقيود](../../src/SafePermit.Data/Configurations/ModelConfiguration.cs#L1384)؛ CHECK: لا CHECK التقطه الفهرس.
