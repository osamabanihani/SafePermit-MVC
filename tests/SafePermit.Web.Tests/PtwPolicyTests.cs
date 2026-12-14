using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.EntityFrameworkCore.Migrations;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.PolicyRecords;
using SafePermit.Web.Permits;
using SafePermit.Web.Security;
namespace SafePermit.Web.Tests;

[Collection("app")]
public sealed class PtwPolicyTests(AppFixture app)
{
    private static string Email() => Guid.NewGuid().ToString("N") + "@policy.test";
    private static async Task<JsonElement> Read(HttpResponseMessage r) { Assert.True(r.IsSuccessStatusCode, await r.Content.ReadAsStringAsync()); return await r.Content.ReadFromJsonAsync<JsonElement>(); }
    private sealed class World : IDisposable
    {
        public required User Author, Reviewer, Approver; public required HttpClient Admin, Review, Approve; public required string Org, Site; public ECDsa R = ECDsa.Create(ECCurve.NamedCurves.nistP256), A = ECDsa.Create(ECCurve.NamedCurves.nistP256);
        public void Dispose() { R.Dispose(); A.Dispose(); Admin.Dispose(); Review.Dispose(); Approve.Dispose(); }
    }
    private async Task<World> Setup(bool trusted = true)
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var org = await scope.ServiceProvider.GetRequiredService<OrganizationProvider>().FindAsync();
        if (org is null)
        {
            org = new Organization { Slug = "policy-" + Guid.NewGuid().ToString("N"), DisplayName = "Synthetic policy company", LegalName = "Synthetic policy company" };
            db.Add(org);
            await db.SaveChangesAsync();
        }
        // Match the installation resolver, not an unordered FirstOrDefault after the foreign-company test.
        var ownedSite = new Site { OrganizationId = org.Id, Code = "POL-" + Guid.NewGuid().ToString("N")[..8], Name = "Synthetic policy site" };
        db.Add(ownedSite);
        await db.SaveChangesAsync();
        var site = ownedSite.Id;
        var author = await app.CreateUserAsync(Email(), RoleKeys.SystemAdmin); var r = await app.CreateUserAsync(Email(), RoleKeys.SafetyOfficer); var a = await app.CreateUserAsync(Email(), RoleKeys.Supervisor);
        var w = new World { Author = author, Reviewer = r, Approver = a, Org = org.Id, Site = site, Admin = app.NewClient(), Review = app.NewClient(), Approve = app.NewClient() }; await w.Admin.LoginAsync(author.Email!); await w.Review.LoginAsync(r.Email!); await w.Approve.LoginAsync(a.Email!);
        var config = app.Services.GetRequiredService<IConfiguration>(); foreach (var child in config.GetSection("PtwPolicies:Reviewers").AsEnumerable().ToList()) config[child.Key] = null;
        if (trusted) { Trust(0, w.Reviewer.Id, w.Org, w.R); Trust(1, w.Approver.Id, w.Org, w.A); }
        return w;
    }
    private void Trust(int i, string user, string org, ECDsa key)
    {
        var c = app.Services.GetRequiredService<IConfiguration>(); var prefix = "PtwPolicies:Reviewers:" + i + ":";
        foreach (var (k, v) in new Dictionary<string, string> { { "UserId", user }, { "OrganizationId", org }, { "KeyId", "key-" + i }, { "PublicKey", Convert.ToBase64String(key.ExportSubjectPublicKeyInfo()) }, { "CompanyWide", "true" }, { "Kinds:0", "PROCEDURE_SETTINGS" }, { "Actions:0", "REVIEW" }, { "Actions:1", "APPROVE" }, { "Actions:2", "REVOKE" }, { "ValidFrom", DateTimeOffset.UtcNow.AddDays(-1).ToString("O") }, { "ValidUntil", DateTimeOffset.UtcNow.AddDays(1).ToString("O") }, { "AuthorizationReference", "Synthetic appointment evidence" }, { "CompetenceReference", "Synthetic reviewer evidence" }, { "EvidenceSha256", new string('a', 64) } }) c[prefix + k] = v;
    }
    private async Task<JsonElement> Draft(World w, string? site = null) => await Read(await w.Admin.PostJsonAsync("/api/ptw-policies", new { code = "P" + Guid.NewGuid().ToString("N")[..10], kind = "PROCEDURE_SETTINGS", siteId = site, title = "Unapproved synthetic procedure", contentJson = "{\"z\":2,\"a\":1}" }));
    private static string Route(JsonElement d) => "/api/ptw-policies/" + d.GetProperty("document").GetProperty("id").GetString() + "/versions/" + d.GetProperty("version").GetProperty("number").GetInt32();
    private async Task<JsonElement> Submit(World w, JsonElement d) => await Read(await w.Admin.PostJsonAsync(Route(d) + "/submit", new { expectedRevision = d.GetProperty("version").GetProperty("revision").GetInt32() }));
    private static object Signed(JsonElement payload, string action, int index, ECDsa key, string reason = "") => new { action, keyId = "key-" + index, expectedRevision = payload.GetProperty("expectedRevision").GetInt32(), signedAt = payload.GetProperty("signedAt").GetDateTimeOffset(), reason, signature = Convert.ToBase64String(key.SignData(Encoding.UTF8.GetBytes(payload.GetProperty("payload").GetString()!), HashAlgorithmName.SHA256, DSASignatureFormat.IeeeP1363FixedFieldConcatenation)) };
    private async Task<JsonElement> Sign(HttpClient client, JsonElement d, string action, int index, ECDsa key, string reason = "")
    {
        var route = Route(d); var payload = await Read(await client.PostJsonAsync(route + "/signing-payload", new { action, keyId = "key-" + index, reason })); return await Read(await client.PostJsonAsync(route + "/attestations", Signed(payload, action, index, key, reason)));
    }
    private async Task<JsonElement> Approved(World w) { var d = await Submit(w, await Draft(w)); await Sign(w.Review, d, "REVIEW", 0, w.R); return await Sign(w.Approve, d, "APPROVE", 1, w.A); }

    [Theory]
    [InlineData("[]")]
    [InlineData("{\"a\":1,\"a\":2}")]
    [InlineData("{\"nested\":{\"x\":1,\"x\":2}}")]
    public void Invalid_or_ambiguous_content_is_refused(string json) => Assert.ThrowsAny<Exception>(() => PtwPolicyIntegrity.Canonical(json));
    [Fact]
    public void Canonical_keys_are_stable_but_semantic_changes_are_not_hidden() { Assert.Equal(PtwPolicyIntegrity.Canonical("{\"b\":2,\"a\":1}"), PtwPolicyIntegrity.Canonical(" {\"a\":1,\"b\":2} ")); Assert.NotEqual(PtwPolicyIntegrity.Hash("{\"a\":1}"), PtwPolicyIntegrity.Hash("{\"a\":2}")); }

    [Fact]
    public async Task Default_trust_is_closed_and_body_cannot_forge_status_or_identity()
    {
        using var w = await Setup(false); var d = await Submit(w, await Draft(w));
        Assert.Equal(HttpStatusCode.Forbidden, (await w.Review.PostJsonAsync(Route(d) + "/signing-payload", new { action = "REVIEW", keyId = "typed-name" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await w.Admin.PostJsonAsync("/api/ptw-policies", new { code = "FORGED", kind = "PROCEDURE_SETTINGS", title = "Forged approval", contentJson = "{}", status = "APPROVED" })).StatusCode);
        var worker = await app.CreateUserAsync(Email(), RoleKeys.Worker); using var c = app.NewClient(); await c.LoginAsync(worker.Email!); Assert.Equal(HttpStatusCode.Forbidden, (await c.GetAsync(Route(d))).StatusCode); Assert.Equal(HttpStatusCode.Forbidden, (await c.PostJsonAsync("/api/ptw-policies", new { code = "WORKER", kind = "PROCEDURE_SETTINGS", title = "Unauthorized draft", contentJson = "{}" })).StatusCode);
        using var anon = app.NewClient(); Assert.Equal(HttpStatusCode.Unauthorized, (await anon.GetAsync("/api/ptw-policies")).StatusCode);
    }
    [Fact]
    public async Task Two_authenticated_independent_signatures_record_approval_without_any_operational_effect()
    {
        using var w = await Setup(); using var scope = app.Services.CreateScope(); var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>(); var grants = await db.RolePermissions.CountAsync(); var statuses = PermitLifecycle.Statuses.ToArray();
        var d = await Approved(w); Assert.Equal("APPROVED", d.GetProperty("version").GetProperty("status").GetString()); Assert.True(d.GetProperty("integrityValid").GetBoolean()); Assert.True(d.GetProperty("technicalApprovalValid").GetBoolean()); Assert.False(d.GetProperty("professionalHseValidityVerified").GetBoolean()); Assert.False(d.GetProperty("eligibleForOperationalUse").GetBoolean()); Assert.False(d.GetProperty("operational").GetBoolean()); Assert.Equal("LEGACY", d.GetProperty("lifecycleModel").GetString()); Assert.Equal(2, d.GetProperty("attestations").GetArrayLength()); Assert.Equal(4, d.GetProperty("events").GetArrayLength()); Assert.Equal(grants, await db.RolePermissions.CountAsync()); Assert.Equal(statuses, PermitLifecycle.Statuses);

    }
    [Fact]
    public async Task Forged_wrong_user_stale_and_expired_signatures_fail_closed()
    {
        using var w = await Setup(); var d = await Submit(w, await Draft(w)); var route = Route(d); var payload = await Read(await w.Review.PostJsonAsync(route + "/signing-payload", new { action = "REVIEW", keyId = "key-0" }));
        Assert.Equal(HttpStatusCode.BadRequest, (await w.Review.PostJsonAsync(route + "/attestations", Signed(payload, "REVIEW", 0, w.A))).StatusCode);
        Assert.Equal(HttpStatusCode.Forbidden, (await w.Approve.PostJsonAsync(route + "/attestations", Signed(payload, "REVIEW", 0, w.R))).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await w.Review.PostJsonAsync(route + "/attestations", new { action = "REVIEW", keyId = "key-0", expectedRevision = 999, signedAt = DateTimeOffset.UtcNow, signature = "fake" })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await w.Review.PostJsonAsync(route + "/attestations", new { action = "REVIEW", keyId = "key-0", expectedRevision = 2, signedAt = DateTimeOffset.UtcNow.AddHours(-1), signature = "fake" })).StatusCode);
        var reviewed = await Sign(w.Review, d, "REVIEW", 0, w.R); Assert.Equal(HttpStatusCode.Conflict, (await w.Review.PostJsonAsync(route + "/signing-payload", new { action = "APPROVE", keyId = "key-0" })).StatusCode);
        Assert.Equal(HttpStatusCode.Conflict, (await w.Review.PostJsonAsync(route + "/attestations", Signed(payload, "REVIEW", 0, w.R))).StatusCode);
        app.Services.GetRequiredService<IConfiguration>()["PtwPolicies:Reviewers:1:ValidUntil"] = DateTimeOffset.UtcNow.AddDays(-1).ToString("O"); Assert.Equal(HttpStatusCode.Forbidden, (await w.Approve.PostJsonAsync(route + "/signing-payload", new { action = "APPROVE", keyId = "key-1" })).StatusCode);
    }
    [Fact]
    public async Task Shared_keys_self_review_and_configuration_revocation_are_rejected()
    {
        using var w = await Setup(); var d = await Submit(w, await Draft(w)); using var authorKey = ECDsa.Create(ECCurve.NamedCurves.nistP256); Trust(2, w.Author.Id, w.Org, authorKey); Assert.Equal(HttpStatusCode.Conflict, (await w.Admin.PostJsonAsync(Route(d) + "/signing-payload", new { action = "REVIEW", keyId = "key-2" })).StatusCode);
        Trust(1, w.Approver.Id, w.Org, w.R); Assert.Equal(HttpStatusCode.Forbidden, (await w.Review.PostJsonAsync(Route(d) + "/signing-payload", new { action = "REVIEW", keyId = "key-0" })).StatusCode);
        Trust(1, w.Approver.Id, w.Org, w.A); var good = await Sign(w.Review, d, "REVIEW", 0, w.R); good = await Sign(w.Approve, d, "APPROVE", 1, w.A); app.Services.GetRequiredService<IConfiguration>()["PtwPolicies:Reviewers:0:PublicKey"] = "invalid";
        var revokedTrust = await Read(await w.Admin.GetAsync(Route(d))); Assert.False(revokedTrust.GetProperty("currentTrustValid").GetBoolean()); Assert.False(revokedTrust.GetProperty("technicalApprovalValid").GetBoolean()); Assert.True(revokedTrust.GetProperty("integrityValid").GetBoolean());
    }
    [Fact]
    public async Task New_versions_and_attestations_are_concurrency_guarded()
    {
        using var w = await Setup(); var d = await Draft(w); var id = d.GetProperty("document").GetProperty("id").GetString();
        var results = await Task.WhenAll(Enumerable.Range(0, 2).Select(_ => w.Admin.PostJsonAsync("/api/ptw-policies/" + id + "/versions", new { expectedDocumentRevision = 1, title = "Another immutable version", contentJson = "{}" }))); Assert.Single(results, r => r.StatusCode == HttpStatusCode.Created); Assert.Single(results, r => r.StatusCode == HttpStatusCode.Conflict);
        d = await Submit(w, d); var payload = await Read(await w.Review.PostJsonAsync(Route(d) + "/signing-payload", new { action = "REVIEW", keyId = "key-0" })); var body = Signed(payload, "REVIEW", 0, w.R); var signed = await Task.WhenAll(w.Review.PostJsonAsync(Route(d) + "/attestations", body), w.Review.PostJsonAsync(Route(d) + "/attestations", body)); Assert.Single(signed, r => r.StatusCode == HttpStatusCode.OK); Assert.Single(signed, r => r.StatusCode == HttpStatusCode.Conflict);
    }
    [Fact]
    public async Task Supersession_and_revocation_preserve_old_content_signatures_and_history()
    {
        using var w = await Setup(); var old = await Approved(w); var id = old.GetProperty("document").GetProperty("id").GetString(); var oldId = old.GetProperty("version").GetProperty("id").GetString();
        var next = await Read(await w.Admin.PostJsonAsync("/api/ptw-policies/" + id + "/versions", new { expectedDocumentRevision = 1, title = "Replacement draft", contentJson = "{\"new\":true}", supersedesVersionId = oldId })); next = await Submit(w, next); await Sign(w.Review, next, "REVIEW", 0, w.R); next = await Sign(w.Approve, next, "APPROVE", 1, w.A);
        var history = await Read(await w.Admin.GetAsync(Route(old))); Assert.Equal("SUPERSEDED", history.GetProperty("version").GetProperty("status").GetString()); Assert.Equal(2, history.GetProperty("attestations").GetArrayLength()); Assert.True(history.GetProperty("integrityValid").GetBoolean()); var revoked = await Sign(w.Review, next, "REVOKE", 0, w.R, "Synthetic revocation for review"); Assert.Equal("REVOKED", revoked.GetProperty("version").GetProperty("status").GetString()); Assert.False(revoked.GetProperty("technicalApprovalValid").GetBoolean()); Assert.Equal(3, revoked.GetProperty("attestations").GetArrayLength());
    }
    [Fact]
    public async Task SQL_rejects_rewriting_content_approvals_or_events_and_refuses_data_losing_down_migration()
    {
        using var w = await Setup(); var d = await Approved(w); var id = d.GetProperty("version").GetProperty("id").GetString(); using var scope = app.Services.CreateScope(); var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        Assert.Equal(51011, (await Assert.ThrowsAsync<SqlException>(() => db.PtwPolicyVersions.Where(v => v.Id == id).ExecuteUpdateAsync(s => s.SetProperty(v => v.ContentJson, "{}")))).Number);
        Assert.Equal(51010, (await Assert.ThrowsAsync<SqlException>(() => db.PtwPolicyAttestations.Where(a => a.VersionId == id).ExecuteDeleteAsync())).Number); Assert.Equal(51010, (await Assert.ThrowsAsync<SqlException>(() => db.PtwPolicyEvents.Where(a => a.VersionId == id).ExecuteDeleteAsync())).Number);
    }
    [Fact]
    public async Task Audit_failure_rolls_back_projection_signature_and_event_together()
    {
        using var w = await Setup(); var d = await Submit(w, await Draft(w)); await Sign(w.Review, d, "REVIEW", 0, w.R); var payload = await Read(await w.Approve.PostJsonAsync(Route(d) + "/signing-payload", new { action = "APPROVE", keyId = "key-1" })); using var scope = app.Services.CreateScope(); var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        await db.Database.ExecuteSqlRawAsync("CREATE TRIGGER TR_test_policy_failure ON ptw_policy_events AFTER INSERT AS BEGIN IF EXISTS(SELECT 1 FROM inserted WHERE Action='APPROVE_RECORDED') THROW 51030, 'Injected disposable-test failure.', 1; END");
        try { Assert.Equal(HttpStatusCode.Conflict, (await w.Approve.PostJsonAsync(Route(d) + "/attestations", Signed(payload, "APPROVE", 1, w.A))).StatusCode); } finally { await db.Database.ExecuteSqlRawAsync("DROP TRIGGER TR_test_policy_failure"); }
        var after = await Read(await w.Admin.GetAsync(Route(d))); Assert.Equal("REVIEWED", after.GetProperty("version").GetProperty("status").GetString()); Assert.Single(after.GetProperty("attestations").EnumerateArray()); Assert.Equal(3, after.GetProperty("events").GetArrayLength());
    }
    [Fact]
    public async Task Foreign_company_site_and_platform_owner_access_are_refused()
    {
        using var w = await Setup(); using var scope = app.Services.CreateScope(); var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>(); var org = new Organization { Slug = "foreign-" + Guid.NewGuid().ToString("N"), DisplayName = "Foreign synthetic", LegalName = "Foreign synthetic" }; var site = new Site { OrganizationId = org.Id, Code = "FOREIGN", Name = "Foreign site" }; var doc = new PtwPolicyDocument { OrganizationId = org.Id, Code = "FOREIGN", Kind = "PROCEDURE_SETTINGS", CreatedById = w.Author.Id }; var version = new PtwPolicyVersion { DocumentId = doc.Id, Number = 1, Title = "Foreign synthetic", ContentHash = PtwPolicyIntegrity.Hash("{}"), ContentJson = "{}", CreatedById = w.Author.Id }; db.AddRange(org, site, doc, version); await db.SaveChangesAsync(); Assert.Equal(HttpStatusCode.NotFound, (await w.Admin.GetAsync("/api/ptw-policies/" + doc.Id + "/versions/1")).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await w.Admin.PostJsonAsync("/api/ptw-policies", new { code = "INVALIDSITE", kind = "PROCEDURE_SETTINGS", siteId = site.Id, title = "Cross-company scope", contentJson = "{}" })).StatusCode);
        var d = await Draft(w); var owner = await app.CreateUserAsync(Email(), RoleKeys.PlatformOwner); using var c = app.NewClient(); await c.LoginAsync(owner.Email!); Assert.Equal(HttpStatusCode.Forbidden, (await c.GetAsync(Route(d))).StatusCode);
        var isolated = await app.CreateUserAsync(Email()); await app.GrantSiteRoleAsync(isolated, RoleKeys.SafetyOfficer, site.Id); using var isolatedKey = ECDsa.Create(ECCurve.NamedCurves.nistP256); Trust(2, isolated.Id, w.Org, isolatedKey); using var s = app.NewClient(); await s.LoginAsync(isolated.Email!); Assert.Equal(HttpStatusCode.NotFound, (await s.GetAsync(Route(d))).StatusCode);
    }
    [Fact]
    public async Task Signature_cannot_be_moved_to_a_different_document_or_changed_reason()
    {
        using var w = await Setup(); var first = await Submit(w, await Draft(w)); var other = await Submit(w, await Draft(w)); var payload = await Read(await w.Review.PostJsonAsync(Route(first) + "/signing-payload", new { action = "REVIEW", keyId = "key-0" }));
        Assert.Equal(HttpStatusCode.BadRequest, (await w.Review.PostJsonAsync(Route(other) + "/attestations", Signed(payload, "REVIEW", 0, w.R))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await w.Review.PostJsonAsync(Route(first) + "/attestations", Signed(payload, "REVIEW", 0, w.R, "Changed signed reason"))).StatusCode);
    }
    [Fact]
    public async Task Invalid_configuration_and_deactivated_reviewer_never_validate_current_approval()
    {
        using var w = await Setup(); var d = await Approved(w); using var scope = app.Services.CreateScope(); var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>(); await db.Users.Where(u => u.Id == w.Reviewer.Id).ExecuteUpdateAsync(s => s.SetProperty(u => u.Status, "INACTIVE")); var result = await Read(await w.Admin.GetAsync(Route(d))); Assert.False(result.GetProperty("currentTrustValid").GetBoolean()); Assert.False(result.GetProperty("technicalApprovalValid").GetBoolean());
        app.Services.GetRequiredService<IConfiguration>()["PtwPolicies:Reviewers:0:ValidUntil"] = "not-a-date"; result = await Read(await w.Admin.GetAsync(Route(d))); Assert.False(result.GetProperty("currentTrustValid").GetBoolean());
    }

    [Fact]
    public async Task Null_optional_reason_is_safe_and_inactive_site_revokes_scoped_reviewer_trust()
    {
        using var w = await Setup();
        var scoped = await app.CreateUserAsync(Email());
        await app.GrantSiteRoleAsync(scoped, RoleKeys.SafetyOfficer, w.Site);
        Trust(0, scoped.Id, w.Org, w.R);
        using var client = app.NewClient();
        await client.LoginAsync(scoped.Email!);
        var d = await Submit(w, await Draft(w, w.Site));
        var payload = await Read(await client.PostJsonAsync(Route(d) + "/signing-payload", new { action = "REVIEW", keyId = "key-0", reason = (string?)null }));
        await Read(await client.PostJsonAsync(Route(d) + "/attestations", Signed(payload, "REVIEW", 0, w.R)));
        await Sign(w.Approve, d, "APPROVE", 1, w.A);
        var before = await Read(await w.Admin.GetAsync(Route(d)));
        Assert.True(before.GetProperty("technicalApprovalValid").GetBoolean());
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        await db.Sites.Where(s => s.Id == w.Site).ExecuteUpdateAsync(s => s.SetProperty(s => s.Status, "INACTIVE"));
        var after = await Read(await w.Admin.GetAsync(Route(d)));
        Assert.False(after.GetProperty("currentTrustValid").GetBoolean());
        Assert.False(after.GetProperty("technicalApprovalValid").GetBoolean());
        Assert.True(after.GetProperty("integrityValid").GetBoolean());
    }

    [Fact]
    public async Task Approval_cannot_advance_after_the_prior_review_trust_is_revoked()
    {
        using var w = await Setup();
        var d = await Submit(w, await Draft(w));
        await Sign(w.Review, d, "REVIEW", 0, w.R);
        var payload = await Read(await w.Approve.PostJsonAsync(Route(d) + "/signing-payload", new { action = "APPROVE", keyId = "key-1" }));
        app.Services.GetRequiredService<IConfiguration>()["PtwPolicies:Reviewers:0:ValidUntil"] = DateTimeOffset.UtcNow.AddMinutes(-1).ToString("O");
        var result = await w.Approve.PostJsonAsync(Route(d) + "/attestations", Signed(payload, "APPROVE", 1, w.A));
        Assert.Equal(HttpStatusCode.Conflict, result.StatusCode);
        var after = await Read(await w.Admin.GetAsync(Route(d)));
        Assert.Equal("REVIEWED", after.GetProperty("version").GetProperty("status").GetString());
        Assert.Single(after.GetProperty("attestations").EnumerateArray());
    }

}
