using System.Globalization;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Permits;

namespace SafePermit.Web.Email;

/// <summary>Plain-text message bodies. Nothing here contains a password or a credential; account emails never carry a temporary password.</summary>
public static class EmailTemplates
{
    private const string Footer = "\n\n--\nSafePermit. This message was sent automatically; please do not reply to it.";

    public static (string Subject, string Body) PasswordReset(string link, int minutes) => ("Reset your SafePermit password",
        $"We received a request to reset the password of your SafePermit account.\n\nChoose a new password here (the link works once and expires in {minutes} minutes):\n{link}\n\nIf you did not ask for this, ignore this message: your password has not changed." + Footer);

    public static (string Subject, string Body) PasswordChanged(string when) => ("Your SafePermit password was changed",
        $"The password of your SafePermit account was changed on {when} (UTC).\n\nIf this was not you, contact your administrator at once." + Footer);

    public static (string Subject, string Body) PasswordResetByAdmin() => ("Your SafePermit password was reset by an administrator",
        "An administrator reset your SafePermit password. They will give you a temporary password in person or by phone; you will be asked to choose your own password when you sign in.\n\nThe temporary password is never sent by email." + Footer);

    public static (string Subject, string Body) AccountCreated(string name, string signInUrl) => ("Your SafePermit account is ready",
        $"Hello {name},\n\nAn administrator created a SafePermit account for you.\nSign in here: {signInUrl}\n\nYour administrator will give you your temporary password; you will choose your own at first sign-in. The temporary password is never sent by email." + Footer);

    public static (string Subject, string Body) TaskReleased(string title, string where, string start, string link) => ("A work task was assigned to you",
        $"You were named on the task \"{title}\" ({where}), planned from {start} (UTC).\nPrepare your permit before the work starts: {link}" + Footer);

    public static (string Subject, string Body) Permit(string number, string headline, string detail, string link) => ($"Permit {number}: {headline}",
        $"{headline}\n\nPermit: {number}\n{detail}\n\nOpen SafePermit: {link}" + Footer);

    public static (string Subject, string Body) InvoiceIssued(string number, string amount, string due, string link) => ($"Invoice {number} from SafePermit",
        $"An invoice record was issued for your SafePermit agreement.\n\nInvoice: {number}\nAmount: {amount}\nDue date: {due}\n\nYou can review it{(string.IsNullOrEmpty(link) ? "" : " and, where online payment is available, pay it")} after signing in as your company administrator: {link}\n\nImportant: this message and the invoice record are not a tax invoice. A tax invoice will be provided separately where the law requires one." + Footer);

    public static (string Subject, string Body) PaymentConfirmed(string number, string amount) => ($"Payment received for invoice {number}",
        $"We received your payment of {amount} for invoice {number}. Your agreement will be activated once the setup is confirmed.\n\nThis message is a payment confirmation, not a tax invoice." + Footer);

    public static (string Subject, string Body) Test() => ("SafePermit email test",
        "This is a test message from your SafePermit installation. If you can read it, outgoing email is working." + Footer);
}

/// <summary>
/// Decides who is told about permit, task and payment events and queues the message in the same unit of work as the event. Company settings that switch notification kinds off
/// (reviewAssignment, returnedRejected, finalApproval, permitExpiry) are honoured; safety-critical messages (stopped work) are always sent. Recipients are active accounts of this company only.
/// </summary>
public sealed class EmailNotifier(SafePermitDbContext db, EmailQueue queue, IConfiguration configuration)
{
    private bool? _loaded; private JsonElement _flags;

    private string Link(string workspace) => (configuration["PublicBaseUrl"] is { Length: > 0 } b ? b.TrimEnd('/') : "") + $"/{workspace}/dashboard/";

    private async Task<bool> AllowedAsync(string flag)
    {
        if (_loaded is null)
        {
            var json = await db.OrganizationSettings.AsNoTracking().Select(s => s.AdminNotificationOptions).FirstOrDefaultAsync();
            if (!string.IsNullOrEmpty(json)) { try { _flags = JsonDocument.Parse(json).RootElement.Clone(); } catch (JsonException) { /* unreadable: everything on */ } }
            _loaded = true;
        }
        return _flags.ValueKind != JsonValueKind.Object || !_flags.TryGetProperty(flag, out var v) || v.ValueKind != JsonValueKind.False;
    }

    private async Task<List<User>> UsersAsync(IEnumerable<string?> ids) =>
        await db.Users.AsNoTracking().Where(u => ids.Contains(u.Id) && u.Status == "ACTIVE" && u.DeletedAt == null && u.Email != null).ToListAsync();

    /// <summary>Active accounts holding one of the roles company-wide or for the site (through an active membership).</summary>
    private async Task<List<User>> WithRoleAsync(string siteId, params string[] roleKeys)
    {
        var companyWide = await (from ur in db.UserRoles join r in db.Roles on ur.RoleId equals r.Id where roleKeys.Contains(r.Key) select ur.UserId).ToListAsync();
        var scoped = await (from m in db.OrganizationMemberships join mr in db.MembershipRoles on m.Id equals mr.MembershipId join r in db.Roles on mr.RoleId equals r.Id
                            where m.Status == "ACTIVE" && roleKeys.Contains(r.Key) && (mr.SiteId == null || mr.SiteId == siteId) select m.UserId).ToListAsync();
        return await UsersAsync(companyWide.Concat(scoped).Distinct().Cast<string?>().ToList());
    }

    /// <summary>The permit just moved to <paramref name="newStatus"/>. Call before the caller's SaveChanges so the mail row commits with the change.</summary>
    public async Task PermitAsync(Permit p, string newStatus, string? note = null)
    {
        if (!queue.Enabled) return;
        var number = p.PermitNumber; var stamp = p.Version + ":" + newStatus;
        // Links open the dashboard of the workspace the message is about.
        async Task To(List<User> users, string headline, string detail, string fallbackWorkspace)
        {
            foreach (var user in users.DistinctBy(u => u.Id))
            {
                var (subject, body) = EmailTemplates.Permit(number, headline, detail + (string.IsNullOrWhiteSpace(note) ? "" : "\nNote: " + note.Trim()), Link(fallbackWorkspace));
                await queue.AddAsync("PERMIT", user.Email, subject, body, $"permit:{p.Id}:{stamp}:{user.Id}");
            }
        }
        var requester = await UsersAsync([p.RequestedById]);
        var supervisor = await UsersAsync([p.SupervisorId]);
        switch (newStatus)
        {
            case PermitStatus.PendingSupervisor when await AllowedAsync("reviewAssignment"): await To(supervisor, "A permit is waiting for your review", $"Work: {p.Title}\nStage: supervisor review", "supervisor"); break;
            case PermitStatus.PendingSafety when await AllowedAsync("reviewAssignment"): await To(await WithRoleAsync(p.SiteId, RoleKeys.SafetyOfficer), "A permit is waiting for safety review", $"Work: {p.Title}\nStage: safety review", "safety"); break;
            case PermitStatus.PendingAdmin when await AllowedAsync("reviewAssignment"): await To(await WithRoleAsync(p.SiteId, RoleKeys.Admin, RoleKeys.SystemAdmin), "A permit is waiting for final approval", $"Work: {p.Title}\nStage: admin approval", "admin"); break;
            case PermitStatus.Approved when await AllowedAsync("finalApproval"): await To(requester, "Your permit was approved", $"Work: {p.Title}\nThe work may start only after the permit is activated.", "worker"); break;
            case PermitStatus.Active when await AllowedAsync("finalApproval"): await To(requester.Concat(supervisor).ToList(), "The permit is now active", $"Work: {p.Title}", "worker"); break;
            case PermitStatus.Returned when await AllowedAsync("returnedRejected"): await To(requester, "Your permit was returned for correction", $"Work: {p.Title}\nOpen it, read the reviewer's comments and correct it.", "worker"); break;
            case PermitStatus.Rejected when await AllowedAsync("returnedRejected"): await To(requester, "Your permit was rejected", $"Work: {p.Title}", "worker"); break;
            case PermitStatus.Stopped: await To(requester.Concat(supervisor).ToList(), "WORK STOPPED on this permit", $"Work: {p.Title}\nDo not continue the work until the safety officer approves a controlled resume.", "worker"); break;
            case PermitStatus.Expired when await AllowedAsync("permitExpiry"): await To(requester.Concat(supervisor).ToList(), "The permit has expired", $"Work: {p.Title}\nDo not start or continue work under this permit.", "worker"); break;
            case PermitStatus.Closed: await To(requester, "The permit was closed", $"Work: {p.Title}", "worker"); break;
            case PermitStatus.Cancelled: await To(requester, "The permit was cancelled", $"Work: {p.Title}", "worker"); break;
        }
    }

    public async Task TaskReleasedAsync(WorkTask task, IEnumerable<string> workerIds, string where)
    {
        if (!queue.Enabled) return;
        foreach (var user in await UsersAsync(workerIds.Cast<string?>().ToList()))
        {
            var (subject, body) = EmailTemplates.TaskReleased(task.Title, where, task.PlannedStartAt.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture), Link("worker"));
            await queue.AddAsync("TASK_RELEASED", user.Email, subject, body, $"task:{task.Id}:released:{user.Id}");
        }
    }

    public Task AccountCreatedAsync(User user)
    {
        var (subject, body) = EmailTemplates.AccountCreated(user.FullName, Link("auth/login").Replace("/dashboard/", "/"));
        return queue.AddAsync("ACCOUNT_CREATED", user.Email, subject, body, $"welcome:{user.Id}");
    }

    public Task PasswordChangedAsync(User user, string reason)
    {
        var (subject, body) = reason == "admin" ? EmailTemplates.PasswordResetByAdmin() : EmailTemplates.PasswordChanged(DateTime.UtcNow.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture));
        return queue.AddAsync("PASSWORD_CHANGED", user.Email, subject, body, $"pwchanged:{reason}:{user.Id}:{user.SecurityStamp}");
    }

    public Task PaymentConfirmedAsync(string customerEmail, string invoiceId, string number, string amount)
    {
        var (subject, body) = EmailTemplates.PaymentConfirmed(number, amount);
        return queue.AddAsync("PAYMENT_CONFIRMED", customerEmail, subject, body, $"payment:{invoiceId}");
    }
}
