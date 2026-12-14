using System.Net.Http.Json;
using System.Runtime.CompilerServices;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.ReferenceData;

namespace SafePermit.Web.Tests;

/// <summary>
/// Before/after contract of the LEGACY safety responses around isolations. Golden/legacy-isolation-contract.json was produced by running this same file against the source as it was
/// before M3-b1 (SP_CAPTURE_LEGACY_CONTRACT=path writes instead of comparing). It therefore uses only endpoints and test helpers that existed then.
/// Only these differences are allowed: (1) worker and supervisor no longer receive the decider name on isolation list rows (owner visibility decision); (2) the additive
/// `structured` summary on evidence isolation items when the feature is on; (3) the additive `structuredUnavailable` word on those items for authorised viewers when it is not.
/// </summary>
public sealed partial class PermitsApiTests
{
    private const string Switch = "Safety:StructuredIsolation:Enabled";
    private static readonly string[] RedactedViewers = ["worker", "supervisor"];
    private static readonly string[] ReasonViewers = ["safety", "admin", "systemAdmin"];
    private static string GoldenPath([CallerFilePath] string source = "") => Path.Combine(Path.GetDirectoryName(source)!, "Golden", "legacy-isolation-contract.json");

    [Theory]
    [InlineData(false, false)]
    [InlineData(true, false)]
    [InlineData(true, true)]
    public async Task Legacy_isolation_gate_evidence_and_audit_responses_match_the_recorded_pre_M3b1_contract(bool switchedOn, bool guardDisabled)
    {
        var featureAvailable = switchedOn && !guardDisabled;
        var capture = Environment.GetEnvironmentVariable("SP_CAPTURE_LEGACY_CONTRACT");
        if (capture is not null && switchedOn) return;                                   // the earlier source has no such feature: one capture is enough
        var f = await ReleasedTaskAsync();
        var permit = await ApprovedAsync(f);
        var (_, systemUser) = await SignInAsync(RoleKeys.SystemAdmin, "p-system");
        using var host = app.WithWebHostBuilder(b => b.UseSetting(Switch, switchedOn ? "true" : "false"));
        var people = new (string Key, Data.Entities.User User)[] { ("worker", f.WorkerUser), ("supervisor", f.SupervisorUser), ("safety", f.SafetyUser), ("admin", f.AdminUser), ("systemAdmin", systemUser) };
        var clients = new Dictionary<string, HttpClient>();
        foreach (var (key, user) in people) { var client = host.CreateClient(); await client.LoginAsync(user.Email!); clients[key] = client; }

        // Slice G: with the retention guard disabled the feature is unavailable and every LEGACY answer must stay what it was.
        async Task Guard(string action) { using var scope = app.Services.CreateScope(); await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().Database.ExecuteSqlRawAsync(action + " TRIGGER TR_isolation_plan_retention ON DATABASE"); }
        if (guardDisabled) await Guard("DISABLE");
        try {
        var steps = new JsonObject();
        async Task<JsonNode?> Call(string step, Task<HttpResponseMessage> pending)
        {
            var response = await pending; var text = await response.Content.ReadAsStringAsync();
            var body = text.Length == 0 ? null : JsonNode.Parse(text);
            steps[step] = new JsonObject { ["status"] = (int)response.StatusCode, ["body"] = body?.DeepClone() };
            return body;
        }
        async Task Views(string state)
        {
            foreach (var (key, _) in people)
            {
                await Call($"{state}|{key}|isolations", clients[key].GetAsync($"/api/safety/isolations?permit={permit}"));
                await Call($"{state}|{key}|gates", clients[key].GetAsync($"/api/safety/gates?permit={permit}"));
                await Call($"{state}|{key}|review", clients[key].GetAsync($"/api/safety/review/{permit}"));
                await Call($"{state}|{key}|evidence", clients[key].GetAsync($"/api/permits/{permit}/safety-evidence"));
                await Call($"{state}|{key}|permit", clients[key].GetAsync($"/api/permits/{permit}"));
            }
        }

        var safety = clients["safety"];
        var created = await Call("create", safety.PostJsonAsync("/api/safety/isolations", new { permit, title = "Contract isolation", location = "Pump room", energyAndControlDetails = "Electrical supply locked at panel 7" }));
        var iso = created!["id"]!.GetValue<string>();
        var gate = (await Call("gate-create", safety.PostJsonAsync("/api/safety/gates", new { permit, title = "Contract gate", requiredEvidence = "Gas test reading" })))!["id"]!.GetValue<string>();
        if (featureAvailable)
        {
            // A recorded plan next to the legacy record must not change anything LEGACY (these calls are not part of the compared contract).
            var draft = await (await safety.PostJsonAsync($"/api/safety/isolations/{iso}/plan/drafts", new { basedOnRevision = (int?)null })).Content.ReadFromJsonAsync<JsonElement>();
            var id = draft.GetProperty("id").GetString();
            var saved = await (await safety.PutJsonAsync($"/api/safety/isolations/{iso}/plan/drafts/{id}", new { expectedVersion = 1, points = new[] { new { label = "Breaker 4A", energyDescription = "Electrical supply 400 V" } } })).Content.ReadFromJsonAsync<JsonElement>();
            Assert.True((await safety.PostJsonAsync($"/api/safety/isolations/{iso}/plan/drafts/{id}/record", new { expectedVersion = saved.GetProperty("version").GetInt32(), recordNote = (string?)null })).IsSuccessStatusCode);
        }
        await Views("pending");
        await Call("activate-with-pending-isolation", clients["admin"].PostJsonAsync($"/api/permits/{permit}/activate", new { }));
        await Call("verify-by-worker", clients["worker"].PostJsonAsync($"/api/safety/isolations/{iso}/verify", new { evidence = "Zero energy confirmed with tester", expectedVersion = 1 }));
        await Call("verify-without-version", safety.PostJsonAsync($"/api/safety/isolations/{iso}/verify", new { evidence = "Zero energy confirmed with tester" }));
        await Call("verify-stale", safety.PostJsonAsync($"/api/safety/isolations/{iso}/verify", new { evidence = "Zero energy confirmed with tester", expectedVersion = 7 }));
        await Call("verify", safety.PostJsonAsync($"/api/safety/isolations/{iso}/verify", new { evidence = "Zero energy confirmed with tester", expectedVersion = 1 }));
        await Call("gate-verify", safety.PostJsonAsync($"/api/safety/gates/{gate}/verify", new { evidence = "Reading recorded at 0 percent LEL" }));
        await Views("verified");
        await Call("release", safety.PostJsonAsync($"/api/safety/isolations/{iso}/release", new { evidence = "Locks removed and area handed back", expectedVersion = 2 }));
        await Call("release-again", safety.PostJsonAsync($"/api/safety/isolations/{iso}/release", new { evidence = "Locks removed and area handed back", expectedVersion = 3 }));
        await Views("released");

        using (var scope = app.Services.CreateScope())
        {
            var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
            var rows = await db.AuditLogs.AsNoTracking().Where(a => a.EntityId == iso || a.EntityId == gate).OrderBy(a => a.Id).ToListAsync();
            steps["audit"] = new JsonArray(rows.Select(a => (JsonNode)new JsonObject { ["action"] = a.Action, ["entityType"] = a.EntityType, ["entity"] = a.EntityId, ["actor"] = a.ActorUserId, ["before"] = a.PreviousValues, ["after"] = a.NewValues }).ToArray());
        }

        var actual = Normalize((JsonObject)JsonNode.Parse(steps.ToJsonString())!, people.ToList());
        if (capture is not null) { await File.WriteAllTextAsync(capture, actual.ToJsonString(new JsonSerializerOptions { WriteIndented = true })); return; }

        var expected = (JsonObject)JsonNode.Parse(await File.ReadAllTextAsync(GoldenPath()))!;
        var redacted = 0; var additive = new List<string>();
        foreach (var (step, value) in expected)
        {
            var parts = step.Split('|');
            if (parts.Length == 3 && parts[2] == "isolations" && RedactedViewers.Contains(parts[1]) && value!["body"] is JsonArray rows)
                foreach (var row in rows.OfType<JsonObject>())
                {
                    Assert.True(row.ContainsKey("decidedByName"));
                    if (row["decidedByName"] is not null) { row["decidedByName"] = null; redacted++; }
                }
        }
        foreach (var (step, value) in actual)
        {
            var parts = step.Split('|');
            if (parts.Length != 3 || parts[2] != "evidence" || value!["body"]?["sections"] is not JsonArray sections) continue;
            foreach (var section in sections.OfType<JsonObject>())
                foreach (var item in section["items"]!.AsArray().OfType<JsonObject>())
                    foreach (var field in new[] { "structured", "structuredUnavailable" })
                        if (item.Remove(field, out var removed))
                        {
                            Assert.Equal("isolations", section["key"]!.GetValue<string>());
                            if (field == "structured") Assert.True(featureAvailable, step + " carried a summary with the feature unavailable");
                            else { Assert.False(featureAvailable); Assert.Contains(parts[1], ReasonViewers); Assert.Equal(guardDisabled ? "SCHEMA_MISSING" : "DISABLED", removed!.GetValue<string>()); }
                            additive.Add(parts[1] + ":" + field);
                        }
        }
        Assert.True(redacted >= 4, "the earlier source did send those names: " + redacted);
        var wanted = featureAvailable ? people.Select(p => p.Key + ":structured") : ReasonViewers.Select(k => k + ":structuredUnavailable");
        Assert.Equal(wanted.Order(), additive.Distinct().Order());
        Assert.Equal(expected.Select(p => p.Key), actual.Select(p => p.Key));
        foreach (var (step, value) in expected)
            Assert.True(JsonNode.DeepEquals(value, actual[step]), $"{step}\nbefore: {value?.ToJsonString()}\nafter:  {actual[step]?.ToJsonString()}");
        }
        finally { if (guardDisabled) await Guard("ENABLE"); }
    }

    /// <summary>Replaces what legitimately differs from run to run (identifiers, people, times, generated numbers and fixture names) with stable placeholders in order of first appearance.
    /// It works on each string value, so identifiers inside the JSON text of an audit row are reached too.</summary>
    private static JsonObject Normalize(JsonObject source, List<(string Key, Data.Entities.User User)> people)
    {
        var seen = new Dictionary<string, string>(StringComparer.Ordinal);
        string Stable(string kind, string value) { if (!seen.TryGetValue(value, out var name)) seen[value] = name = $"<{kind}-{seen.Count + 1}>"; return name; }
        string Text(string value)
        {
            foreach (var (key, user) in people)
            {
                value = value.Replace(user.Id, $"<{key}-id>").Replace(user.Email!, $"<{key}-email>", StringComparison.OrdinalIgnoreCase);
                if (!string.IsNullOrEmpty(user.FullName)) value = value.Replace(user.FullName, $"<{key}-name>");
            }
            value = Regex.Replace(value, @"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)?", "<time>");
            value = Regex.Replace(value, @"\d{4}-\d\d-\d\d", "<date>");
            value = Regex.Replace(value, @"\b[0-9a-fA-F]{8}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{4}-?[0-9a-fA-F]{12}\b", m => Stable("id", m.Value));
            value = Regex.Replace(value, @"\b(Type|Site|Area) [0-9a-fA-F]{6}\b", "$1 <fixture>");
            return Regex.Replace(value, @"\b(PTW|TSK|TASK)-[A-Z0-9-]+\b", m => Stable("number", m.Value));
        }
        JsonNode? Walk(JsonNode? node) => node switch
        {
            JsonObject o => new JsonObject(o.Select(p => KeyValuePair.Create(p.Key, Walk(p.Value)))),
            JsonArray a => new JsonArray(a.Select(Walk).ToArray()),
            JsonValue v when v.TryGetValue<string>(out var s) => JsonValue.Create(Text(s)),
            _ => node?.DeepClone(),
        };
        return (JsonObject)Walk(source)!;
    }
}
