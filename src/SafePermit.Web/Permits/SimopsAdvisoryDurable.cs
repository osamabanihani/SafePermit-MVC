using System.Data;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Controllers;
using SafePermit.Web.Security;

namespace SafePermit.Web.Permits;

/// <summary>Durable SIMOPS advisory settings (server configuration only). Nothing here is read from the browser.</summary>
public sealed record SimopsDurableOptions(bool Enabled, int IntervalSeconds, int LeaseSeconds, int StallSeconds, int MaxRecipients, int MaxPairs)
{
    public static SimopsDurableOptions From(IConfiguration c) => new(
        c.GetValue("SimopsAdvisory:Durable:Enabled", true),
        c.GetValue("SimopsAdvisory:Durable:IntervalSeconds", 15),
        Math.Max(10, c.GetValue("SimopsAdvisory:Durable:LeaseSeconds", 60)),
        Math.Max(30, c.GetValue("SimopsAdvisory:Durable:StallSeconds", 180)),
        Math.Max(1, c.GetValue("SimopsAdvisory:Durable:MaxRecipients", 500)),
        Math.Max(1, c.GetValue("SimopsAdvisory:Durable:MaxPairs", 1000)));
}

/// <summary>What the durable infrastructure looks like in this database. Read-only: it never migrates, seeds or queries a missing application table.</summary>
public sealed record SimopsDurableInfrastructure(bool Available, string[] Missing);

/// <summary>Read-only metadata probe: are the two durable tables, their columns, the unique de-duplication index and the migration present?</summary>
public sealed class SimopsAdvisoryInfrastructure(SafePermitDbContext db)
{
    public const string MigrationSuffix = "_AddSimopsAdvisoryNotices";
    private Task<SimopsDurableInfrastructure>? _state;
    public Task<SimopsDurableInfrastructure> ReadAsync(CancellationToken cancel) => _state ??= ReadCoreAsync(cancel);

    private async Task<SimopsDurableInfrastructure> ReadCoreAsync(CancellationToken cancel)
    {
        var required = new HashSet<string>(StringComparer.Ordinal);
        foreach (var type in new[] { typeof(SimopsAdvisoryNotice), typeof(SimopsAdvisoryScopeState) })
        {
            var entity = db.Model.FindEntityType(type)!; var table = entity.GetTableName()!; var store = StoreObjectIdentifier.Table(table, entity.GetSchema());
            required.Add("TABLE:dbo." + table);
            foreach (var property in entity.GetProperties()) required.Add("COLUMN:dbo." + table + "." + property.GetColumnName(store));
            foreach (var index in entity.GetIndexes().Where(index => index.IsUnique)) required.Add("INDEX:" + table + ":" + index.GetDatabaseName());
        }
        var objects = new HashSet<string>(StringComparer.Ordinal); var applied = new HashSet<string>(StringComparer.Ordinal);
        var connection = db.Database.GetDbConnection(); var opened = connection.State != ConnectionState.Open;
        try
        {
            if (opened) await connection.OpenAsync(cancel);
            await using var command = connection.CreateCommand();
            command.CommandText = """
SELECT 'TABLE:dbo.'+t.name FROM sys.tables t WHERE SCHEMA_NAME(t.schema_id)='dbo'
UNION ALL SELECT 'COLUMN:dbo.'+t.name+'.'+c.name FROM sys.columns c JOIN sys.tables t ON c.object_id=t.object_id WHERE SCHEMA_NAME(t.schema_id)='dbo' AND t.name LIKE 'simops_advisory_%'
UNION ALL SELECT 'INDEX:'+t.name+':'+i.name FROM sys.indexes i JOIN sys.tables t ON i.object_id=t.object_id WHERE SCHEMA_NAME(t.schema_id)='dbo' AND i.is_unique=1 AND i.is_disabled=0 AND t.name LIKE 'simops_advisory_%';
IF OBJECT_ID(N'dbo.__EFMigrationsHistory',N'U') IS NOT NULL SELECT MigrationId FROM dbo.__EFMigrationsHistory;
ELSE SELECT CAST(NULL AS nvarchar(150)) AS MigrationId WHERE 1=0;
""";
            await using var reader = await command.ExecuteReaderAsync(cancel);
            while (await reader.ReadAsync(cancel)) objects.Add(reader.GetString(0));
            await reader.NextResultAsync(cancel);
            while (await reader.ReadAsync(cancel)) applied.Add(reader.GetString(0));
        }
        finally { if (opened) await connection.CloseAsync(); }
        var missing = required.Except(objects).Order(StringComparer.Ordinal).ToList();
        var migration = db.Database.GetMigrations().SingleOrDefault(name => name.EndsWith(MigrationSuffix, StringComparison.Ordinal));
        if (migration is null || !applied.Contains(migration)) missing.Insert(0, "MIGRATION:" + (migration ?? "*" + MigrationSuffix));
        return new SimopsDurableInfrastructure(missing.Count == 0, [.. missing]);
    }
}

/// <summary>Outcome codes of one processing pass. Only RECONCILED changes notices; the others are explained, never hidden.</summary>
public static class SimopsRunOutcome
{
    public const string Disabled = "DISABLED", SchemaMissing = "SCHEMA_MISSING", NoOrganization = "NO_ORGANIZATION", Unchanged = "UNCHANGED", Contended = "CONTENDED",
        BackingOff = "BACKING_OFF", Reconciled = "RECONCILED", Failed = "FAILED", LostRace = "LOST_RACE";
}

public sealed record SimopsRunResult(string Outcome, int Created = 0, int Superseded = 0, bool Baseline = false, int Recipients = 0);

/// <summary>Whether stored notices can be trusted as current. Code: DISABLED, SCHEMA_MISSING, NOT_ACTIVATED, CURRENT, PENDING, FAILING or UNAVAILABLE. None of them says anything about whether work is safe.</summary>
public sealed record SimopsDurableStatus(string Code, bool Durable, DateTime? EvaluatedAt, DateTime? CheckedAt, DateTime? ActivatedAt, bool Limited, int ConsecutiveFailures, string[] Missing);

/// <summary>
/// Durable SIMOPS advisory processing (Plan 62, durable M2). A pass reads committed data only: it computes the company-wide fingerprint of the live permits, compares it with the one stored at the last reconciliation and,
/// only if it differs, claims a short lease, evaluates with the same rules as the on-demand advisory and reconciles one notice per recipient per pair identity in a single transaction that also advances the stored state with an
/// optimistic-concurrency check. It creates no conflict, approval, block or audit decision; the only audit entry is one system entry per reconciliation that changed something.
/// </summary>
public sealed class SimopsAdvisoryProcessor(SafePermitDbContext db, SimopsAdvisoryService advisory, AccessContext access, SimopsAdvisoryInfrastructure infrastructure, IConfiguration configuration, ILogger<SimopsAdvisoryProcessor> log)
{
    private const int MaxBackoffSeconds = 300;
    /// <summary>Test seam: runs after the evaluation and before its reconciliation is committed, so races can be reproduced deterministically. Null in production.</summary>
    public Func<CancellationToken, Task>? BeforeReconcile { get; set; }

    private static string Digest(string text) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text)))[..32].ToLowerInvariant();

    private sealed record Recipient(string UserId, bool Company, IReadOnlySet<string> Sites);

    /// <summary>Active accounts that hold the Safety Officer role, with where each may look. Admin, Platform Owner, supervisors and workers are not recipients.</summary>
    private async Task<List<Recipient>> RecipientsAsync(int max, CancellationToken cancel)
    {
        var candidates = await (from ur in db.UserRoles join r in db.Roles on ur.RoleId equals r.Id where r.Key == RoleKeys.SafetyOfficer select ur.UserId)
            .Union(from m in db.OrganizationMemberships join mr in db.MembershipRoles on m.Id equals mr.MembershipId join r in db.Roles on mr.RoleId equals r.Id where r.Key == RoleKeys.SafetyOfficer && m.Status == "ACTIVE" select m.UserId)
            .Distinct().OrderBy(id => id).Take(max).ToListAsync(cancel);
        var active = await db.Users.AsNoTracking().Where(u => candidates.Contains(u.Id) && u.Status == "ACTIVE" && u.DeletedAt == null).Select(u => u.Id).ToListAsync(cancel);
        var list = new List<Recipient>();
        foreach (var id in active.Order(StringComparer.Ordinal))
        {
            var sites = await access.SiteScopeAsync(id, RoleKeys.SafetyOfficer, cancel);
            if (sites is null) list.Add(new Recipient(id, true, new HashSet<string>()));
            else if (sites.Count > 0) list.Add(new Recipient(id, false, sites));
        }
        return list;
    }

    private static string RecipientsDigest(IEnumerable<Recipient> recipients) =>
        Digest(string.Join("|", recipients.Select(r => r.UserId + ":" + (r.Company ? "*" : string.Join(",", r.Sites.Order(StringComparer.Ordinal))))));

    private static readonly AdvisoryScope CompanyScope = new(true, new HashSet<string>());

    public async Task<SimopsRunResult> RunOnceAsync(string worker, CancellationToken cancel)
    {
        var options = SimopsDurableOptions.From(configuration);
        if (!options.Enabled) return new(SimopsRunOutcome.Disabled);
        if (!(await infrastructure.ReadAsync(cancel)).Available) return new(SimopsRunOutcome.SchemaMissing);
        var organization = await db.Organizations.AsNoTracking().OrderBy(o => o.CreatedAt).FirstOrDefaultAsync(cancel);
        if (organization is null) return new(SimopsRunOutcome.NoOrganization);
        var orgId = organization.Id; var now = DateTime.UtcNow;

        var state = await db.SimopsAdvisoryScopeStates.AsNoTracking().SingleOrDefaultAsync(s => s.OrganizationId == orgId, cancel);
        if (state is null)
        {
            // First activation: the row marks the moment from which pairs count as new. Two workers may race to create it; the loser simply reads the winner's row.
            try { db.SimopsAdvisoryScopeStates.Add(new SimopsAdvisoryScopeState { OrganizationId = orgId, RuleVersion = SimopsAdvisoryRules.RuleVersion, ActivatedAt = now, CheckedAt = now }); await db.SaveChangesAsync(cancel); }
            catch (DbUpdateException) { db.ChangeTracker.Clear(); }
            state = await db.SimopsAdvisoryScopeStates.AsNoTracking().SingleAsync(s => s.OrganizationId == orgId, cancel);
        }
        if (state.ConsecutiveFailures > 0 && state.LastFailureAt is { } failedAt && failedAt.AddSeconds(Math.Min(MaxBackoffSeconds, 15 * Math.Pow(2, Math.Min(state.ConsecutiveFailures - 1, 5)))) > now)
            return new(SimopsRunOutcome.BackingOff);

        var recipients = await RecipientsAsync(options.MaxRecipients, cancel);
        var recipientsDigest = RecipientsDigest(recipients);
        var permitFingerprint = (await advisory.FreshnessAsync(CompanyScope, null, SimopsAdvisoryRules.DefaultMaxPermits, cancel)).CurrentFingerprint;
        if (state.CheckedAt is null || state.CheckedAt < now.AddSeconds(-60))
            await db.SimopsAdvisoryScopeStates.Where(s => s.OrganizationId == orgId).ExecuteUpdateAsync(s => s.SetProperty(x => x.CheckedAt, now), cancel);   // liveness only; does not touch the version
        if (state.EvaluatedAt is not null && state.LastFingerprint == permitFingerprint && state.RecipientsDigest == recipientsDigest && state.RuleVersion == SimopsAdvisoryRules.RuleVersion)
            return new(SimopsRunOutcome.Unchanged);

        var leaseUntil = now.AddSeconds(options.LeaseSeconds);
        var claimed = await db.SimopsAdvisoryScopeStates.Where(s => s.OrganizationId == orgId && (s.LeaseUntil == null || s.LeaseUntil < now))
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.LeaseOwner, worker).SetProperty(x => x.LeaseUntil, leaseUntil), cancel);
        if (claimed == 0) return new(SimopsRunOutcome.Contended);

        try
        {
            var result = await advisory.EvaluateAsync(CompanyScope, SimopsAdvisoryRules.DefaultMaxPermits, options.MaxPairs, cancel);
            if (BeforeReconcile is not null) await BeforeReconcile(cancel);
            var siteOf = await SitesOfAsync(result, cancel);
            SimopsRunResult? outcome = null;
            await db.Database.CreateExecutionStrategy().ExecuteAsync(async () =>
            {
                db.ChangeTracker.Clear();
                await using var tx = await db.Database.BeginTransactionAsync(cancel);
                var tracked = await db.SimopsAdvisoryScopeStates.SingleAsync(s => s.OrganizationId == orgId, cancel);
                if (tracked.LeaseOwner != worker) { outcome = new(SimopsRunOutcome.LostRace); return; }          // the lease was taken over; a newer pass owns the state
                var baseline = tracked.EvaluatedAt is null; var at = DateTime.UtcNow;
                var (created, superseded) = await ReconcileAsync(orgId, recipients, result, siteOf, baseline, at, cancel);
                tracked.LastFingerprint = result.InputFingerprint;   // the digest of the data actually evaluated: a change made while this pass ran is seen by the next one
                tracked.RecipientsDigest = recipientsDigest; tracked.RuleVersion = SimopsAdvisoryRules.RuleVersion; tracked.EvaluatedAt = at; tracked.CheckedAt = at;
                tracked.Limited = result.Coverage.Limited; tracked.ConsecutiveFailures = 0; tracked.LastFailureAt = null; tracked.LastError = null;
                tracked.LeaseOwner = null; tracked.LeaseUntil = null; tracked.Version += 1;
                if (created + superseded > 0 || baseline)
                    db.AuditLogs.Add(new AuditLog { Action = "SIMOPS_ADVISORY_NOTICES_UPDATED", ActorUserId = null, EntityType = "organization", EntityId = orgId, OrganizationId = orgId, CreatedAt = at,
                        NewValues = JsonSerializer.Serialize(new { system = true, created, superseded, baseline, recipients = recipients.Count, ruleVersion = SimopsAdvisoryRules.RuleVersion, limited = result.Coverage.Limited }) });
                await db.SaveChangesAsync(cancel);
                await tx.CommitAsync(cancel);
                outcome = new(SimopsRunOutcome.Reconciled, created, superseded, baseline, recipients.Count);
            });
            return outcome ?? new(SimopsRunOutcome.Failed);
        }
        catch (DbUpdateConcurrencyException) { db.ChangeTracker.Clear(); await ReleaseAsync(orgId, worker, null, now); return new(SimopsRunOutcome.LostRace); }
        catch (DbUpdateException ex) when (ex.InnerException is SqlException { Number: 2601 or 2627 }) { db.ChangeTracker.Clear(); await ReleaseAsync(orgId, worker, null, now); return new(SimopsRunOutcome.LostRace); }
        catch (OperationCanceledException) { db.ChangeTracker.Clear(); await ReleaseAsync(orgId, worker, null, now, CancellationToken.None); throw; }
        catch (Exception ex)
        {
            db.ChangeTracker.Clear();
            log.LogWarning(ex, "SIMOPS advisory reconciliation failed and will be retried.");
            await ReleaseAsync(orgId, worker, ex.GetType().Name, now);
            return new(SimopsRunOutcome.Failed);
        }
    }

    private async Task ReleaseAsync(string orgId, string worker, string? error, DateTime now, CancellationToken? cancel = null)
    {
        var token = cancel ?? CancellationToken.None;
        try
        {
            if (error is null) await db.SimopsAdvisoryScopeStates.Where(s => s.OrganizationId == orgId && s.LeaseOwner == worker).ExecuteUpdateAsync(s => s.SetProperty(x => x.LeaseOwner, (string?)null).SetProperty(x => x.LeaseUntil, (DateTime?)null), token);
            else
            {
                var category = error.Length > 60 ? error[..60] : error;
                await db.SimopsAdvisoryScopeStates.Where(s => s.OrganizationId == orgId && s.LeaseOwner == worker).ExecuteUpdateAsync(s => s.SetProperty(x => x.LeaseOwner, (string?)null).SetProperty(x => x.LeaseUntil, (DateTime?)null)
                    .SetProperty(x => x.ConsecutiveFailures, x => x.ConsecutiveFailures + 1).SetProperty(x => x.LastFailureAt, now).SetProperty(x => x.LastError, category), token);
            }
        }
        catch (Exception ex) { log.LogWarning(ex, "The SIMOPS advisory lease could not be released; it expires on its own."); }
    }

    private async Task<Dictionary<string, string>> SitesOfAsync(AdvisoryResult result, CancellationToken cancel)
    {
        var ids = result.Pairs.SelectMany(p => new[] { p.PermitA.Id, p.PermitB.Id }).Distinct().ToList();
        return ids.Count == 0 ? [] : await db.Permits.AsNoTracking().Where(p => ids.Contains(p.Id)).ToDictionaryAsync(p => p.Id, p => p.SiteId, cancel);
    }

    /// <summary>One notice per recipient per pair identity. Pairs that already existed at first activation are stored as read BASELINE rows (no flood). Pairs that disappeared or changed are marked superseded, never deleted.</summary>
    private async Task<(int Created, int Superseded)> ReconcileAsync(string orgId, List<Recipient> recipients, AdvisoryResult result, Dictionary<string, string> siteOf, bool baseline, DateTime at, CancellationToken cancel)
    {
        int created = 0, superseded = 0;
        var recipientIds = recipients.Select(r => r.UserId).ToList();
        var currentByKey = result.Pairs.ToDictionary(p => p.PairKey, p => p.PairFingerprint, StringComparer.Ordinal);
        foreach (var recipient in recipients)
        {
            var visible = result.Pairs.Where(p => recipient.Company || (siteOf.TryGetValue(p.PermitA.Id, out var site) && recipient.Sites.Contains(site))).ToList();
            var visibleFingerprints = visible.Select(p => p.PairFingerprint).ToList();
            var existing = await db.SimopsAdvisoryNotices.Where(n => n.RecipientId == recipient.UserId && (n.SupersededAt == null || visibleFingerprints.Contains(n.PairFingerprint))).ToListAsync(cancel);
            foreach (var pair in visible)
            {
                var row = existing.FirstOrDefault(n => n.PairFingerprint == pair.PairFingerprint);
                if (row is null)
                {
                    db.SimopsAdvisoryNotices.Add(new SimopsAdvisoryNotice
                    {
                        OrganizationId = orgId, RecipientId = recipient.UserId, PairKey = pair.PairKey, PairFingerprint = pair.PairFingerprint, RuleVersion = result.RuleVersion, PermitAId = pair.PermitA.Id, PermitBId = pair.PermitB.Id,
                        SiteId = siteOf.GetValueOrDefault(pair.PermitA.Id, ""), OverlapStart = pair.Overlap.Start, OverlapEnd = pair.Overlap.End, Origin = baseline ? "BASELINE" : "NEW", CreatedAt = at, ReadAt = baseline ? at : null
                    });
                    created++;
                }
                else if (row.SupersededAt is not null) { row.SupersededAt = null; row.SupersededReason = null; row.ReadAt = null; created++; }   // the same identity is listed again: announce it again
            }
            var unresolved = existing.Where(n => n.SupersededAt == null && !visibleFingerprints.Contains(n.PairFingerprint)).ToList();
            // When coverage is limited, absence from the partial list proves nothing, so the pair is looked at directly: it ended only if one of its permits left the live set or the schedules no longer overlap.
            var live = result.Coverage.Limited && unresolved.Count > 0 ? await LivePairsAsync(unresolved, cancel) : [];
            foreach (var row in unresolved)
            {
                var inScope = recipient.Company || recipient.Sites.Contains(row.SiteId);
                string? now = null; var known = inScope && (currentByKey.TryGetValue(row.PairKey, out now) || live.TryGetValue(row.PairKey, out now));
                if (known && now == row.PairFingerprint) continue;   // still overlapping and unchanged, only outside the limited list: the notice stays
                row.SupersededAt = at; row.SupersededReason = known ? "CHANGED" : "ENDED"; superseded++;
            }
        }
        // Accounts that are no longer recipients (role removed, deactivated, site changed away) keep no active notices.
        var stale = await db.SimopsAdvisoryNotices.Where(n => n.OrganizationId == orgId && n.SupersededAt == null && !recipientIds.Contains(n.RecipientId)).ToListAsync(cancel);
        foreach (var row in stale) { row.SupersededAt = at; row.SupersededReason = "ENDED"; superseded++; }
        return (created, superseded);
    }

    /// <summary>Of the given notices' pairs, those whose two permits are both still live and whose planned schedules still overlap (the operational predicate), with the pair's current identity. Used only when the evaluation was limited.</summary>
    private async Task<Dictionary<string, string>> LivePairsAsync(List<SimopsAdvisoryNotice> rows, CancellationToken cancel)
    {
        var ids = rows.SelectMany(n => new[] { n.PermitAId, n.PermitBId }).Distinct().ToList();
        var permits = await db.Permits.AsNoTracking().Where(p => ids.Contains(p.Id) && SafetyService.LiveStatuses.Contains(p.Status)).ToDictionaryAsync(p => p.Id, cancel);
        var keys = new Dictionary<string, string>(StringComparer.Ordinal);
        foreach (var row in rows)
            if (permits.TryGetValue(row.PermitAId, out var a) && permits.TryGetValue(row.PermitBId, out var b) && SimopsAdvisoryRules.Pairs([a, b]) is [var pair]) keys[row.PairKey] = SimopsAdvisoryRules.PairFingerprint(pair.A, pair.B);
        return keys;
    }

    /// <summary>The honest state of the stored notices: current, pending, failing, unavailable, not yet activated, switched off or not installed.</summary>
    public async Task<SimopsDurableStatus> StatusAsync(CancellationToken cancel)
    {
        var options = SimopsDurableOptions.From(configuration);
        if (!options.Enabled) return new("DISABLED", false, null, null, null, false, 0, []);
        var infra = await infrastructure.ReadAsync(cancel);
        if (!infra.Available) return new("SCHEMA_MISSING", false, null, null, null, false, 0, infra.Missing);
        var organization = await db.Organizations.AsNoTracking().OrderBy(o => o.CreatedAt).FirstOrDefaultAsync(cancel);
        var state = organization is null ? null : await db.SimopsAdvisoryScopeStates.AsNoTracking().SingleOrDefaultAsync(s => s.OrganizationId == organization.Id, cancel);
        if (state is null || state.EvaluatedAt is null) return new("NOT_ACTIVATED", true, state?.EvaluatedAt, state?.CheckedAt, state?.ActivatedAt, false, state?.ConsecutiveFailures ?? 0, []);
        string Code(bool outdated)
        {
            if (state.ConsecutiveFailures > 0) return "FAILING";
            if (!outdated) return "CURRENT";
            return state.CheckedAt is null || state.CheckedAt < DateTime.UtcNow.AddSeconds(-options.StallSeconds) ? "UNAVAILABLE" : "PENDING";
        }
        var current = (await advisory.FreshnessAsync(CompanyScope, null, SimopsAdvisoryRules.DefaultMaxPermits, cancel)).CurrentFingerprint;
        return new(Code(state.LastFingerprint != current || state.RuleVersion != SimopsAdvisoryRules.RuleVersion), true, state.EvaluatedAt, state.CheckedAt, state.ActivatedAt, state.Limited, state.ConsecutiveFailures, []);
    }
}

/// <summary>Runs the processor on a timer in every application instance; the stored lease and version make several instances safe. Interval 0 switches it off.</summary>
public sealed class SimopsAdvisoryWorker(IServiceScopeFactory scopes, IConfiguration configuration, ILogger<SimopsAdvisoryWorker> logger) : BackgroundService
{
    private readonly string _worker = (Environment.MachineName + ":" + Environment.ProcessId + ":" + Guid.NewGuid().ToString("N")[..8]).Truncate(64);
    private DateTime _lastSchemaWarning = DateTime.MinValue;

    protected override async Task ExecuteAsync(CancellationToken stopping)
    {
        var options = SimopsDurableOptions.From(configuration);
        if (!options.Enabled || options.IntervalSeconds <= 0 || string.IsNullOrWhiteSpace(configuration.GetConnectionString("SafePermit"))) return;
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(options.IntervalSeconds));
        do
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var result = await scope.ServiceProvider.GetRequiredService<SimopsAdvisoryProcessor>().RunOnceAsync(_worker, stopping);
                if (result.Outcome == SimopsRunOutcome.Reconciled) logger.LogInformation("SIMOPS advisory reconciled: {Created} notice(s) created, {Superseded} superseded, baseline {Baseline}, {Recipients} recipient(s).", result.Created, result.Superseded, result.Baseline, result.Recipients);
                else if (result.Outcome == SimopsRunOutcome.SchemaMissing && DateTime.UtcNow - _lastSchemaWarning > TimeSpan.FromMinutes(10))
                { _lastSchemaWarning = DateTime.UtcNow; logger.LogWarning("The durable SIMOPS advisory is not installed in this database (migration {Migration} not applied). The rest of the application is unaffected.", "AddSimopsAdvisoryNotices"); }
            }
            catch (OperationCanceledException) when (stopping.IsCancellationRequested) { }
            catch (Exception error) { logger.LogWarning("The durable SIMOPS advisory pass failed and will run again: {Error}", error.GetType().Name); }
        }
        while (await timer.WaitForNextTickAsync(stopping));
    }
}

internal static class StringTruncation { public static string Truncate(this string s, int max) => s.Length <= max ? s : s[..max]; }

public sealed record SimopsNoticePermit(string Id, string PermitNumber, string Title, string Status, string Site, string WorkArea, DateTime PlannedStartAt, DateTime PlannedEndAt);
public sealed record SimopsNoticeView(string Id, string PairKey, string PairFingerprint, string Origin, DateTime CreatedAt, DateTime? ReadAt, bool Unread, DateTime? SupersededAt, string? SupersededReason,
    DateTime OverlapStart, DateTime OverlapEnd, SimopsNoticePermit? PermitA, SimopsNoticePermit? PermitB);
public sealed record SimopsNoticeList(string RuleVersion, SimopsDurableStatus Status, int Unread, IReadOnlyList<SimopsNoticeView> Notices, IReadOnlyList<SimopsNoticeView> History, string Notice);

/// <summary>
/// The caller's own stored SIMOPS advisory notices. Safety Officers only (Admin and Platform Owner are not recipients and are refused). GET never writes; marking read changes only the caller's own read marker.
/// </summary>
[ApiController]
[Route("api/safety/simops/notices")]
[Authorize(Policy = Policies.SafetyOfficer)]
public sealed class SimopsNoticesController(SafePermitDbContext db, SimopsAdvisoryProcessor processor, SimopsAdvisoryInfrastructure infrastructure, AccessContext access, IConfiguration configuration, ILogger<SimopsNoticesController> log) : ControllerBase
{
    private string? UserId => User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value;
    private IActionResult Unavailable(SimopsDurableStatus status) =>
        StatusCode(StatusCodes.Status503ServiceUnavailable, new ErrorResponse(status.Code == "DISABLED" ? "SIMOPS_NOTICES_DISABLED" : "SIMOPS_NOTICES_UNAVAILABLE", "Stored SIMOPS notices are not available. Nothing was changed."));

    /// <summary>Stored notices can be changed only when the capability is switched on and installed; otherwise a 503 names which.</summary>
    private async Task<IActionResult?> UnavailableAsync(CancellationToken cancel)
    {
        if (!SimopsDurableOptions.From(configuration).Enabled) return Unavailable(new SimopsDurableStatus("DISABLED", false, null, null, null, false, 0, []));
        if (!(await infrastructure.ReadAsync(cancel)).Available) return Unavailable(new SimopsDurableStatus("SCHEMA_MISSING", false, null, null, null, false, 0, []));
        return null;
    }

    [HttpGet]
    public async Task<IActionResult> List([FromQuery] bool history, CancellationToken cancel)
    {
        if (UserId is not { } userId) return Unauthorized();
        try
        {
            Response.Headers.CacheControl = "no-store";
            var status = await processor.StatusAsync(cancel);
            if (!status.Durable) return Ok(new SimopsNoticeList(SimopsAdvisoryRules.RuleVersion, status, 0, [], [], SimopsAdvisoryRules.Notice));
            var sites = await access.SiteScopeAsync(userId, RoleKeys.SafetyOfficer, cancel);
            if (sites is { Count: 0 }) return StatusCode(StatusCodes.Status403Forbidden, new ErrorResponse("FORBIDDEN", "Only a Safety Officer can read SIMOPS notices."));
            var mine = db.SimopsAdvisoryNotices.AsNoTracking().Where(n => n.RecipientId == userId && (sites == null || sites.Contains(n.SiteId)));
            var active = await mine.Where(n => n.SupersededAt == null).OrderByDescending(n => n.CreatedAt).ThenBy(n => n.PairKey).Take(200).ToListAsync(cancel);
            var past = history ? await mine.Where(n => n.SupersededAt != null).OrderByDescending(n => n.SupersededAt).Take(50).ToListAsync(cancel) : [];
            var unread = await mine.CountAsync(n => n.SupersededAt == null && n.ReadAt == null, cancel);
            var permitIds = active.Concat(past).SelectMany(n => new[] { n.PermitAId, n.PermitBId }).Distinct().ToList();
            var permits = permitIds.Count == 0 ? [] : await db.Permits.AsNoTracking().Where(p => permitIds.Contains(p.Id) && (sites == null || sites.Contains(p.SiteId))).ToListAsync(cancel);
            var siteNames = await db.Sites.AsNoTracking().Where(s => permits.Select(p => p.SiteId).Contains(s.Id)).ToDictionaryAsync(s => s.Id, s => s.Name, cancel);
            var areaNames = await db.WorkAreas.AsNoTracking().Where(a => permits.Select(p => p.WorkAreaId).Contains(a.Id)).ToDictionaryAsync(a => a.Id, a => a.Name, cancel);
            SimopsNoticePermit? View(string id) => permits.Where(p => p.Id == id).Select(p => new SimopsNoticePermit(p.Id, p.PermitNumber, p.Title, p.Status, siteNames.GetValueOrDefault(p.SiteId, ""), areaNames.GetValueOrDefault(p.WorkAreaId, ""), p.PlannedStartAt, p.PlannedEndAt)).FirstOrDefault();
            SimopsNoticeView Map(SimopsAdvisoryNotice n) => new(n.Id, n.PairKey, n.PairFingerprint, n.Origin, n.CreatedAt, n.ReadAt, n.ReadAt is null && n.SupersededAt is null, n.SupersededAt, n.SupersededReason, n.OverlapStart, n.OverlapEnd, View(n.PermitAId), View(n.PermitBId));
            return Ok(new SimopsNoticeList(SimopsAdvisoryRules.RuleVersion, status, unread, active.Select(Map).ToList(), past.Select(Map).ToList(), SimopsAdvisoryRules.Notice));
        }
        catch (OperationCanceledException) { throw; }
        catch (Exception ex)
        {
            log.LogError(ex, "Reading SIMOPS notices failed");
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new ErrorResponse("SIMOPS_NOTICES_UNAVAILABLE", "Stored SIMOPS notices could not be read. Nothing was changed."));
        }
    }

    /// <summary>Marks one of the caller's own notices read. It is the caller's reading state only: no permit, conflict, approval or audit decision changes.</summary>
    [HttpPost("{id}/read")]
    public async Task<IActionResult> Read(string id, CancellationToken cancel)
    {
        if (UserId is not { } userId) return Unauthorized();
        if (await UnavailableAsync(cancel) is { } unavailable) return unavailable;
        var now = DateTime.UtcNow;
        await db.SimopsAdvisoryNotices.Where(n => n.Id == id && n.RecipientId == userId && n.ReadAt == null).ExecuteUpdateAsync(s => s.SetProperty(n => n.ReadAt, now), cancel);
        var readAt = await db.SimopsAdvisoryNotices.AsNoTracking().Where(n => n.Id == id && n.RecipientId == userId).Select(n => n.ReadAt).SingleOrDefaultAsync(cancel);
        return readAt is null ? NotFound(new ErrorResponse("NOT_FOUND", "That notice does not exist.")) : Ok(new { id, readAt });
    }

    [HttpPost("read-all")]
    public async Task<IActionResult> ReadAll(CancellationToken cancel)
    {
        if (UserId is not { } userId) return Unauthorized();
        if (await UnavailableAsync(cancel) is { } unavailable) return unavailable;
        var sites = await access.SiteScopeAsync(userId, RoleKeys.SafetyOfficer, cancel);
        var now = DateTime.UtcNow;
        var marked = await db.SimopsAdvisoryNotices.Where(n => n.RecipientId == userId && n.ReadAt == null && n.SupersededAt == null && (sites == null || sites.Contains(n.SiteId))).ExecuteUpdateAsync(s => s.SetProperty(n => n.ReadAt, now), cancel);
        return Ok(new { marked });
    }
}
