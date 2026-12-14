using System.ComponentModel.DataAnnotations;
using System.Text.Json;
using System.Text.Json.Serialization;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Web.Security;

namespace SafePermit.Web.Controllers;

public sealed record NotificationOptions(bool ReviewAssignment, bool ReturnedRejected, bool FinalApproval, bool PermitExpiry, int ExpiryAlertMinutes);
public sealed record SettingsView(string? SupportEmail, int DefaultPermitValidity, int MaximumPermitDuration, NotificationOptions Notifications,
    bool AutoExpirePermits, bool RequireDecisionConfirmation, bool RequireActivationConfirmation, bool RequireClosureComment, int Version, bool IsDefault);
public sealed record SettingsRequest(
    [MaxLength(100)] string? SupportEmail,
    int DefaultPermitValidity,
    int MaximumPermitDuration,
    [Required] NotificationOptions Notifications,
    int? Version)
{
    [JsonExtensionData] public Dictionary<string, JsonElement>? AdditionalFields { get; init; }
}

/// <summary>
/// Company settings the Admin page edits: default and maximum length of new tasks, which Admin notifications appear and the expiry alert lead
/// time, and the support contact. Auto-expiry, decision confirmation, activation recheck and the closure note are fixed safety rules: always on,
/// returned as true and never stored. Everyone with a product role may read; only an Admin with settings.manage may change.
/// </summary>
[ApiController]
[Route("api/settings")]
[AutoValidateAntiforgeryToken]
public sealed class SettingsController(SafePermitDbContext db, OrganizationProvider organizations, AuditWriter audit) : ControllerBase
{
    private static readonly int[] DefaultHours = [4, 8, 12, 24];
    private static readonly int[] MaximumHours = [8, 12, 24, 48];
    private static readonly int[] AlertMinutes = [15, 30, 60, 120];
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    [HttpGet]
    [Authorize(Policy = Policies.AnyRole)]
    public async Task<IActionResult> Get(CancellationToken cancel)
    {
        var organization = await organizations.FindAsync(cancel);
        var row = organization is null ? null : await db.OrganizationSettings.AsNoTracking().SingleOrDefaultAsync(s => s.OrganizationId == organization.Id, cancel);
        return Ok(ToView(row));
    }

    [HttpPut]
    [Authorize(Policy = Policies.SettingsAdmin)]
    public async Task<IActionResult> Put([FromBody] SettingsRequest request, CancellationToken cancel)
    {
        if (request.AdditionalFields?.Keys.Any(key => key.Replace("_", "").Replace("-", "").Equals("lifecyclemodel", StringComparison.OrdinalIgnoreCase)) == true)
            return Conflict(new ErrorResponse("LIFECYCLE_MODE_LOCKED", "Lifecycle mode is read-only in this release; staged activation is unavailable."));
        if (!ModelState.IsValid) return BadRequest(new ErrorResponse("INVALID_REQUEST", "Enter a valid support email address."));
        // The support email is optional: blank is stored as "none"; an address that was entered must still be valid.
        var supportEmail = request.SupportEmail?.Trim();
        if (!string.IsNullOrEmpty(supportEmail) && !new EmailAddressAttribute().IsValid(supportEmail)) return BadRequest(new ErrorResponse("INVALID_REQUEST", "Enter a valid support email address."));
        if (!DefaultHours.Contains(request.DefaultPermitValidity)) return BadRequest(new ErrorResponse("INVALID_DEFAULT", "Default permit validity must be 4, 8, 12 or 24 hours."));
        if (!MaximumHours.Contains(request.MaximumPermitDuration)) return BadRequest(new ErrorResponse("INVALID_MAXIMUM", "Maximum permit duration must be 8, 12, 24 or 48 hours."));
        if (request.DefaultPermitValidity > request.MaximumPermitDuration) return BadRequest(new ErrorResponse("DEFAULT_ABOVE_MAXIMUM", "Default Permit Validity cannot be longer than Maximum Permit Duration."));
        if (!AlertMinutes.Contains(request.Notifications.ExpiryAlertMinutes)) return BadRequest(new ErrorResponse("INVALID_ALERT", "Expiry alert lead time must be 15, 30, 60 or 120 minutes."));

        var organization = await organizations.GetOrCreateAsync(cancel);
        var row = await db.OrganizationSettings.SingleOrDefaultAsync(s => s.OrganizationId == organization.Id, cancel);
        if (row is not null && request.Version is not null && request.Version != row.Version)
            return Conflict(new ErrorResponse("CONCURRENT_UPDATE", "Someone else changed the settings. Reload and try again."));
        if (row is null) { row = new OrganizationSetting { OrganizationId = organization.Id }; db.OrganizationSettings.Add(row); }
        else row.Version++;
        var n = request.Notifications;
        row.DefaultTaskHours = request.DefaultPermitValidity;
        row.MaximumTaskHours = request.MaximumPermitDuration;
        row.SupportContact = string.IsNullOrEmpty(supportEmail) ? null : supportEmail;
        row.ExpiryAlertLeadMinutes = n.ExpiryAlertMinutes;
        row.AdminNotificationOptions = JsonSerializer.Serialize(new { n.ReviewAssignment, n.ReturnedRejected, n.FinalApproval, n.PermitExpiry }, Json);
        row.UpdatedAt = DateTime.UtcNow;
        audit.Add("SETTINGS_UPDATED", User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value, "settings", organization.Id);
        await db.SaveChangesAsync();
        return Ok(ToView(row));
    }

    /// <summary>Back to the SafePermit defaults (the stored row is removed).</summary>
    [HttpPost("reset")]
    [Authorize(Policy = Policies.SettingsAdmin)]
    public async Task<IActionResult> Reset(CancellationToken cancel)
    {
        var organization = await organizations.FindAsync(cancel);
        if (organization is not null)
        {
            var row = await db.OrganizationSettings.SingleOrDefaultAsync(s => s.OrganizationId == organization.Id, cancel);
            if (row is not null) db.OrganizationSettings.Remove(row);
            audit.Add("SETTINGS_RESET", User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value, "settings", organization.Id);
            await db.SaveChangesAsync(cancel);
        }
        return Ok(ToView(null));
    }

    private static SettingsView ToView(OrganizationSetting? row)
    {
        var notifications = new NotificationOptions(true, true, true, true, row?.ExpiryAlertLeadMinutes ?? 30);
        if (row?.AdminNotificationOptions is { Length: > 0 } json)
        {
            try
            {
                using var document = JsonDocument.Parse(json);
                bool Flag(string name) => !document.RootElement.TryGetProperty(name, out var value) || value.ValueKind != JsonValueKind.False;
                notifications = new NotificationOptions(Flag("reviewAssignment"), Flag("returnedRejected"), Flag("finalApproval"), Flag("permitExpiry"), row.ExpiryAlertLeadMinutes ?? 30);
            }
            catch (JsonException) { /* unreadable options fall back to all on */ }
        }
        return new SettingsView(row?.SupportContact, row?.DefaultTaskHours ?? 8, row?.MaximumTaskHours ?? 24, notifications, true, true, true, true, row?.Version ?? 0, row is null);
    }
}
