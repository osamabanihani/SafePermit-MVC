using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Security;

namespace SafePermit.Web.PolicyRecords;

[ApiController, Route("api/ptw-readiness"), Authorize(Policy = Security.Policies.SettingsAdmin)]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class PtwReadinessController(SafePermitDbContext db, PtwInfrastructure infrastructure,
    OrganizationProvider organizations, PtwCompanyAccess companyAccess) : ControllerBase
{
    // These decisions are not verified by this release. A stored signature is not professional HSE acceptance.
    public static readonly string[] UnresolvedHseDecisions =
        ["D3-0", "D3-1", "D3-2", "D3-3", "D3-4", "D3-5", "D3-6", "D3-7", "D3-8", "D3-9", "D3-10", "D3-11"];

    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken cancel)
    {
        try
        {
            if (!await companyAccess.MayReadAsync(User, cancel)) return Forbid();
            var organization = await organizations.FindAsync(cancel);
            if (organization != null && organization.Status != "ACTIVE") return Forbid();
            var schema = await infrastructure.ReadAsync(cancel);
            var configuration = schema.ConfigurationAvailable && organization != null
                ? await db.OrganizationLifecycleSettings.AsNoTracking().SingleOrDefaultAsync(row => row.OrganizationId == organization.Id, cancel) : null;
            var registered = await db.Permissions.Where(permission => PermissionKeys.StagedReferenceKeys.Contains(permission.Key))
                .Select(permission => new { permission.Id, permission.Key }).ToListAsync(cancel);
            var references = new List<object>();
            var grants = 0;
            var permissionsMissing = false;
            foreach (var key in PermissionKeys.StagedReferenceKeys)
            {
                var row = registered.SingleOrDefault(permission => permission.Key == key);
                permissionsMissing |= row == null;
                var count = row == null ? 0 : await db.RolePermissions.CountAsync(link => link.PermissionId == row.Id, cancel);
                grants += count;
                references.Add(new { key, present = row != null, roleGrantCount = count, operational = false });
            }
            int? documents = null, versions = null;
            if (schema.PoliciesAvailable && organization != null)
            {
                documents = await db.PtwPolicyDocuments.CountAsync(row => row.OrganizationId == organization.Id, cancel);
                versions = await (from version in db.PtwPolicyVersions join document in db.PtwPolicyDocuments on version.DocumentId equals document.Id
                                  where document.OrganizationId == organization.Id select version.Id).CountAsync(cancel);
            }
            var modeValid = configuration == null || configuration.LifecycleModel == OrganizationLifecycleSetting.Legacy;
            var blockers = new List<string> { "STAGED_IMPLEMENTATION_NOT_ENABLED", "HSE_APPROVALS_NOT_VERIFIED", "ISSUER_APPOINTMENTS_NOT_IMPLEMENTED", "ISSUER_COMPETENCE_NOT_VERIFIED" };
            if (organization == null) blockers.Add("COMPANY_NOT_CONFIGURED");
            if (!schema.PoliciesAvailable) blockers.Add("POLICY_INFRASTRUCTURE_UNAVAILABLE");
            if (!schema.ConfigurationAvailable) blockers.Add("LIFECYCLE_CONFIGURATION_UNAVAILABLE");
            if (schema.MissingMigrations.Length > 0) blockers.Add("MIGRATIONS_PENDING");
            if (permissionsMissing) blockers.Add("REFERENCE_PERMISSIONS_MISSING");
            if (grants > 0) blockers.Add("UNEXPECTED_REFERENCE_PERMISSION_GRANTS");
            if (!modeValid) blockers.Add("UNSUPPORTED_CONFIGURED_MODE");
            return Ok(new
            {
                checkedAt = DateTimeOffset.UtcNow,
                companyAvailable = organization != null,
                lifecycle = new { effectiveMode = OrganizationLifecycleSetting.Legacy, configuredMode = configuration?.LifecycleModel,
                    configurationValid = schema.ConfigurationAvailable ? (bool?)modeValid : null, source = !schema.ConfigurationAvailable ? "INFRASTRUCTURE_UNAVAILABLE" : configuration == null ? "DEFAULT_NO_ROW" : "DATABASE",
                    modeChangeAllowed = false, stagedActivationAvailable = false },
                infrastructure = schema,
                policies = new { documentCount = documents, versionCount = versions, professionalHseValidityVerified = false, operational = false },
                referencePermissions = references,
                hse = new { verificationImplemented = false, unresolvedDecisions = UnresolvedHseDecisions },
                issuer = new { appointmentRegisterImplemented = false, competenceVerificationImplemented = false, verifiedAppointmentCount = (int?)null },
                blockers,
            });
        }
        catch (SqlException)
        {
            return StatusCode(503, new { code = "READINESS_UNAVAILABLE", message = "Readiness could not be checked. Retry or ask your administrator to inspect database availability." });
        }
    }
}
