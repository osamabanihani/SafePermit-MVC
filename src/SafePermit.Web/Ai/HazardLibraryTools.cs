using System.Text;
using System.Text.Json;

namespace SafePermit.Web.Ai;

public sealed record LibraryReport(string LibraryId, string LibraryVersion, string Status, int Entries, IReadOnlyDictionary<string, int> ByStatus, IReadOnlyDictionary<string, int> ByCategory,
    IReadOnlyDictionary<string, int> ApprovedByPermitType, int ApprovedBilingual, IReadOnlyList<string> ValidationErrors, IReadOnlyList<LibraryGap> Gaps, bool UsableByAi, int WithConsequences = 0, int WithControls = 0, int WithSources = 0, int CandidateOrigin = 0, int WithArabicName = 0, int WithoutAnyContent = 0);

/// <summary>What an entry still needs before it can move to the next review stage.</summary>
public sealed record LibraryGap(string EntryId, string Stage, IReadOnlyList<string> Missing);

public sealed record LibraryChange(string EntryId, string Kind, IReadOnlyList<string> Fields);
public sealed record LibraryDiff(IReadOnlyList<LibraryChange> Changes, IReadOnlyList<string> Violations);

/// <summary>
/// Authoring and review helpers for the hazard library. They report and compare; they never record a review or an approval, because only named people can do that (by editing
/// the file and being named in it). The diff enforces the governance rule that approved content cannot change silently.
/// </summary>
public static class HazardLibraryTools
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { UnmappedMemberHandling = System.Text.Json.Serialization.JsonUnmappedMemberHandling.Disallow };
    public static HazardLibraryFile Parse(string json) => JsonSerializer.Deserialize<HazardLibraryFile>(json, Json) ?? throw new JsonException("empty");

    public static LibraryReport Report(HazardLibraryFile f)
    {
        var errors = HazardLibraryValidator.Validate(f);
        var approved = f.Entries.Where(e => e.ReviewStatus == "APPROVED" && e.Active && !e.Unverified).ToList();
        var permitCounts = new SortedDictionary<string, int>();
        foreach (var e in approved) foreach (var t in e.PermitTypes.DefaultIfEmpty("(all types)")) permitCounts[t] = permitCounts.GetValueOrDefault(t) + 1;
        var gaps = new List<LibraryGap>();
        foreach (var e in f.Entries.Where(x => x.ReviewStatus is "DRAFT" or "IN_REVIEW"))
        {
            var missing = new List<string>();
            if (string.IsNullOrWhiteSpace(e.Name.Ar)) missing.Add("Arabic name");
            if (string.IsNullOrWhiteSpace(e.Description.En)) missing.Add("English description");
            if (string.IsNullOrWhiteSpace(e.Description.Ar)) missing.Add("Arabic description");
            if (e.Consequences.Count == 0) missing.Add("at least one potential consequence");
            if (e.Controls.Count == 0) missing.Add("at least one control");
            if (e.Citations.Count == 0 || e.Controls.Any(c => c.Citations.Count == 0) || e.Consequences.Any(c => c.Citations.Count == 0)) missing.Add("a source citation for the hazard, each consequence and each control");
            if (e.Sources.Any(x => string.IsNullOrWhiteSpace(x.VerificationNote) || string.IsNullOrWhiteSpace(x.Reference))) missing.Add("a verified section reference and verification note on every source");
            if (e.Origin == "ENGINEERING_CANDIDATE") missing.Add("verification of the engineering-drafted text against every cited page");
            if (e.Controls.Any(c => string.IsNullOrWhiteSpace(c.Text.Ar))) missing.Add("Arabic text for every control");
            if (e.Sources.Count == 0) missing.Add("reference source(s)");
            if (e.PermitTypes.Count == 0) missing.Add("applicable permit types (or confirm it applies to all)");
            if (e.Unverified) missing.Add("remove the unverified marker once an expert has checked the content");
            if (e.ReviewStatus == "DRAFT") missing.Add("independent review (reviewedBy, reviewedAt)");
            missing.Add("approval by a different person (approvedBy, approvedAt)");
            gaps.Add(new LibraryGap(e.Id, e.ReviewStatus == "DRAFT" ? "to IN_REVIEW/APPROVED" : "to APPROVED", missing));
        }
        return new LibraryReport(f.LibraryId, f.LibraryVersion, f.Status, f.Entries.Count,
            f.Entries.GroupBy(e => e.ReviewStatus).ToDictionary(g => g.Key, g => g.Count()), f.Entries.GroupBy(e => e.CategoryKey).ToDictionary(g => g.Key, g => g.Count()), permitCounts,
            approved.Count(e => !string.IsNullOrWhiteSpace(e.Name.Ar) && e.Controls.All(c => !string.IsNullOrWhiteSpace(c.Text.Ar))), errors, gaps,
            errors.Count == 0 && f.Status == "EXPERT_REVIEWED" && approved.Count > 0,
            f.Entries.Count(e => e.Consequences.Count > 0), f.Entries.Count(e => e.Controls.Count > 0), f.Entries.Count(e => e.Sources.Count > 0), f.Entries.Count(e => e.Origin == "ENGINEERING_CANDIDATE"),
            f.Entries.Count(e => !string.IsNullOrWhiteSpace(e.Name.Ar)), f.Entries.Count(e => e.Consequences.Count == 0 && e.Controls.Count == 0));
    }

    private const string NeedsArabic = "[يحتاج ترجمة]";
    private static string Cite(IEnumerable<Citation> cs)
    {
        var list = cs.ToList();
        return list.Count == 0 ? "" : " [" + string.Join(", ", list.Select(c => c.SourceId + (string.IsNullOrWhiteSpace(c.Section) ? "" : " §" + c.Section) + (c.StatedAs is null ? "" : " (" + c.StatedAs + ")"))) + "]";
    }
    private static string ControlLine(ControlEntry c, string lang) =>
        c.Id + (c.Kind is null ? "" : " [" + c.Kind + "]") + ": " + (lang == "ar" ? (string.IsNullOrWhiteSpace(c.Text.Ar) ? NeedsArabic : c.Text.Ar) : c.Text.En) + Cite(c.Citations);
    private static string ConsequenceLines(HazardEntry e, string lang) =>
        string.Join("\n", e.Consequences.Select((c, i) => (i + 1) + ". " + (lang == "ar" ? (string.IsNullOrWhiteSpace(c.Text.Ar) ? NeedsArabic : c.Text.Ar) : c.Text.En) + Cite(c.Citations)));
    private static string SourceLines(HazardEntry e) =>
        string.Join("\n", e.Sources.Select(s => $"{s.Id}: {s.Title} | {s.Issuer} | {(string.IsNullOrWhiteSpace(s.Edition) ? s.AccessedAt?.ToString("yyyy-MM-dd") ?? "no edition or date" : s.Edition)} | {s.Url}"));
    private static string Or(string? value, string fallback) => string.IsNullOrWhiteSpace(value) ? fallback : value;

    public static readonly string[] RejectionReasons =
    [
        "R1 Not supported by the cited source", "R2 Source not current or not applicable here", "R3 Control weaker than, or contradicting, our procedure", "R4 Hazard or consequence described wrongly",
        "R5 Translation error or unapproved term", "R6 Duplicates another entry", "R7 Out of scope for this installation", "R8 Other (explain in the comments)",
    ];

    /// <summary>
    /// One row per entry for reviewers to work through in a spreadsheet (UTF-8 with a byte-order mark so Arabic opens correctly in Excel). Language "en", "ar" or "both"; optionally one category.
    /// The blank columns are the reviewer's and the independent approver's; nothing in the sheet records a decision.
    /// </summary>
    public static string ReviewSheetCsv(HazardLibraryFile f, string language = "both", string? category = null)
    {
        var entries = f.Entries.Where(e => category is null || e.CategoryKey == category).ToList();
        var sb = new StringBuilder("\uFEFF");
        string[] header; Func<HazardEntry, string[]> row;
        if (language == "ar")
        {
            header = ["المعرّف", "الإصدار", "الحالة", "المنشأ", "الفئة", "أنواع التصاريح", "الخطر", "الخطر (الإنجليزية للمرجع)", "الوصف", "العواقب المحتملة", "إجراءات التحكم", "إجراءات التحكم (الإنجليزية للمرجع)", "الاستشهادات بالمصادر", "المصادر",
                "المراجع (الاسم)", "تاريخ المراجعة", "المعتمِد (الاسم)", "تاريخ الاعتماد", "غير موثّق", "قرار المراجع (قبول / تعديل / رفض)", "رمز سبب الرفض", "ملاحظات المراجع", "قرار المعتمِد المستقل (اعتماد / إعادة / رفض)", "ملاحظات المعتمِد"];
            row = e => [e.Id, e.Version.ToString(), e.ReviewStatus, e.Origin, e.CategoryKey, string.Join("; ", e.PermitTypes), Or(e.Name.Ar, NeedsArabic), e.Name.En, Or(e.Description.Ar, e.Description.En.Length == 0 ? "" : NeedsArabic),
                ConsequenceLines(e, "ar"), string.Join("\n", e.Controls.Select(c => ControlLine(c, "ar"))), string.Join("\n", e.Controls.Select(c => ControlLine(c, "en"))), Cite(e.Citations).Trim(), SourceLines(e),
                e.ReviewedBy ?? "", e.ReviewedAt?.ToString("yyyy-MM-dd") ?? "", e.ApprovedBy ?? "", e.ApprovedAt?.ToString("yyyy-MM-dd") ?? "", e.Unverified ? "نعم" : "لا", "", "", "", "", ""];
        }
        else
        {
            var both = language != "en";
            header = new[] { "Id", "Version", "Status", "Origin", "Category", "Permit types", "Work tags", "Hazard (EN)" }.Concat(both ? ["Hazard (AR)"] : [])
                .Concat(["Description (EN)"]).Concat(both ? ["Description (AR)"] : []).Concat(["Potential consequences (EN, sources)"]).Concat(both ? ["Potential consequences (AR)"] : [])
                .Concat(["Controls (EN: kind, text, sources, how the source frames it)"]).Concat(both ? ["Controls (AR)"] : [])
                .Concat(["Citations for the hazard itself", "Sources (id: title | issuer | edition or date | url)", "Terminology keys", "Reviewed by", "Reviewed at", "Approved by", "Approved at", "Unverified",
                    "Reviewer decision (accept / change / reject)", "Rejection reason code", "Reviewer comments", "Independent approver decision (approve / return / reject)", "Approver comments"]).ToArray();
            row = e => new[] { e.Id, e.Version.ToString(), e.ReviewStatus, e.Origin, e.CategoryKey, string.Join("; ", e.PermitTypes), string.Join("; ", e.WorkTags), e.Name.En }.Concat(both ? [e.Name.Ar] : [])
                .Concat([e.Description.En]).Concat(both ? [e.Description.Ar] : []).Concat([ConsequenceLines(e, "en")]).Concat(both ? [ConsequenceLines(e, "ar")] : [])
                .Concat([string.Join("\n", e.Controls.Select(c => ControlLine(c, "en")))]).Concat(both ? [string.Join("\n", e.Controls.Select(c => ControlLine(c, "ar")))] : [])
                .Concat([Cite(e.Citations).Trim(), SourceLines(e), string.Join("; ", e.TermKeys), e.ReviewedBy ?? "", e.ReviewedAt?.ToString("yyyy-MM-dd") ?? "", e.ApprovedBy ?? "", e.ApprovedAt?.ToString("yyyy-MM-dd") ?? "", e.Unverified ? "yes" : "no", "", "", "", "", ""]).ToArray();
        }
        sb.AppendLine(string.Join(",", header.Select(Cell)));
        foreach (var e in entries) sb.AppendLine(string.Join(",", row(e).Select(Cell)));
        return sb.ToString();
    }

    /// <summary>One row per (entry, source) for the person checking sources against the documents. The check columns are blank: a source is verified only when a named person ticks them.</summary>
    public static string SourceChecklistCsv(HazardLibraryFile f)
    {
        var sb = new StringBuilder("\uFEFF");
        sb.AppendLine(string.Join(",", new[]
        {
            "Entry id", "Entry status", "Source id", "Title", "Issuer", "URL", "Edition or date", "Accessed", "Applicability", "Claims that cite it (hazard, consequences, controls) with section and framing",
            "Document obtained and read (Y/N)", "Edition recorded matches the copy read (Y/N)", "Section really supports each claim (Y/N)", "Still current, not superseded (Y/N)", "Requirement versus guidance stated correctly (Y/N)",
            "Applies in our jurisdiction and to our equipment (Y/N)", "Licence or terms allow our use (Y/N)", "Verified by (name)", "Date", "Notes and differences from local practice",
        }.Select(Cell)));
        foreach (var e in f.Entries)
            foreach (var s in e.Sources)
            {
                var claims = new List<string>();
                if (e.Citations.Any(c => c.SourceId == s.Id)) claims.Add("hazard" + Cite(e.Citations.Where(c => c.SourceId == s.Id)));
                for (var i = 0; i < e.Consequences.Count; i++) if (e.Consequences[i].Citations.Any(c => c.SourceId == s.Id)) claims.Add($"consequence {i + 1}" + Cite(e.Consequences[i].Citations.Where(c => c.SourceId == s.Id)));
                foreach (var c in e.Controls) if (c.Citations.Any(x => x.SourceId == s.Id)) claims.Add($"control {c.Id}" + Cite(c.Citations.Where(x => x.SourceId == s.Id)));
                sb.AppendLine(string.Join(",", new[] { e.Id, e.ReviewStatus, s.Id ?? "", s.Title, s.Issuer ?? "", s.Url ?? "", s.Edition ?? "", s.AccessedAt?.ToString("yyyy-MM-dd") ?? "", s.Applicability ?? "", string.Join("\n", claims), "", "", "", "", "", "", "", "", "", "" }.Select(Cell)));
            }
        return sb.ToString();
    }

    /// <summary>Readable per-category tables (one markdown file per category) for reviewers who prefer paper or a document to a spreadsheet.</summary>
    public static Dictionary<string, string> CategoryTables(HazardLibraryFile f, string language)
    {
        var result = new Dictionary<string, string>();
        foreach (var group in f.Entries.GroupBy(e => e.CategoryKey))
        {
            var cat = f.Categories.FirstOrDefault(c => c.Key == group.Key);
            var title = cat is null ? group.Key : language == "ar" ? Or(cat.Name.Ar, cat.Name.En) : cat.Name.En;
            var sb = new StringBuilder();
            sb.AppendLine($"# {title}").AppendLine();
            sb.AppendLine(language == "ar"
                ? "> **مقترح وغير موثّق.** جميع المحتويات مسودات لم يراجعها أي مختص ولا يجوز استخدامها لتخطيط أي عمل حقيقي أو الإذن به. العبارات الإنجليزية غير المترجمة تعني أن الترجمة العربية لم تُكتب بعد."
                : "> **Proposed and unverified.** Everything here is a draft that no qualified person has reviewed. It must not be used to plan, review or authorise real work. Entries marked *candidate* were drafted by the engineering team from public pages; each claim names its source and section so a reviewer can check it.").AppendLine();
            sb.AppendLine(language == "ar" ? "| المعرّف | الحالة | الخطر | العواقب المحتملة | إجراءات التحكم (النوع، الاستشهاد) | المصادر |" : "| Id | Status | Hazard | Potential consequences | Controls (kind, citation) | Sources |");
            sb.AppendLine("|---|---|---|---|---|---|");
            foreach (var e in group)
            {
                string Pick(LocalizedText x) => language == "ar" ? Or(x.Ar, x.En.Length == 0 ? "" : NeedsArabic + " " + x.En) : x.En;
                string Md(string v) => v.Replace("|", "\\|").Replace("\n", "<br>");
                sb.AppendLine($"| {e.Id} | {e.ReviewStatus}{(e.Origin == "ENGINEERING_CANDIDATE" ? " (candidate)" : "")} | {Md(Pick(e.Name))} | {Md(string.Join("\n", e.Consequences.Select(c => "• " + Pick(c.Text) + Cite(c.Citations))))} | {Md(string.Join("\n", e.Controls.Select(c => $"• {c.Id}" + (c.Kind is null ? "" : $" [{c.Kind}]") + ": " + Pick(c.Text) + Cite(c.Citations))))} | {Md(SourceLines(e))} |");
            }
            result[group.Key] = sb.ToString();
        }
        return result;
    }

    /// <summary>Change-log rows (markdown) for the differences between two versions, ready to paste into the change log; the people and reason columns are left for the humans.</summary>
    public static string ChangeLogRows(HazardLibraryFile before, HazardLibraryFile after, DateTime today)
    {
        var diff = Diff(before, after);
        var oldVersions = before.Entries.ToDictionary(e => e.Id, e => e.Version); var newVersions = after.Entries.ToDictionary(e => e.Id, e => e.Version);
        var sb = new StringBuilder();
        sb.AppendLine("| Date | Library version | Entry id | Entry version (old to new) | What changed | Why (source or finding) | Author | Reviewer | Approver | Commit |").AppendLine("|---|---|---|---|---|---|---|---|---|---|");
        foreach (var c in diff.Changes)
            sb.AppendLine($"| {today:yyyy-MM-dd} | {before.LibraryVersion} to {after.LibraryVersion} | {c.EntryId} | {(oldVersions.TryGetValue(c.EntryId, out var o) ? o.ToString() : "-")} to {(newVersions.TryGetValue(c.EntryId, out var n) ? n.ToString() : "-")} | {c.Kind}{(c.Fields.Count > 0 ? ": " + string.Join(", ", c.Fields) : "")} | | | | | |");
        foreach (var v in diff.Violations) sb.AppendLine($"| | | | | VIOLATION: {v.Replace("|", "/")} | | | | | |");
        return sb.ToString();
    }

    public sealed record ImportResult(bool Ok, IReadOnlyList<string> Errors, string? PublishedJson, int Kept, int Stripped, int Approved, int Retired);

    /// <summary>
    /// The only supported way to turn reviewed content into the file the application reads. It checks the reviewed file, requires EXPERT_REVIEWED, at least one approved entry, a raised library
    /// version and no governance violation against the currently published file, then writes a file that contains **only APPROVED and RETIRED entries**: drafts and entries still in review are
    /// stripped, so nothing unapproved can ever sit in the published library. On any failure nothing is produced.
    /// </summary>
    public static ImportResult ImportReviewed(string reviewedJson, string? currentJson)
    {
        var errors = new List<string>();
        HazardLibraryFile reviewed;
        try { reviewed = Parse(reviewedJson); } catch (JsonException ex) { return new(false, ["The reviewed file is not valid for the library schema: " + ex.Message], null, 0, 0, 0, 0); }
        errors.AddRange(HazardLibraryValidator.Validate(reviewed));
        if (reviewed.Status != "EXPERT_REVIEWED") errors.Add("The reviewed file's status must be EXPERT_REVIEWED (set by the library owner after the sign-off sheet is complete).");
        var approved = reviewed.Entries.Count(e => e.ReviewStatus == "APPROVED");
        if (approved == 0) errors.Add("The reviewed file has no APPROVED entry; there is nothing to publish.");
        if (reviewed.Entries.Any(e => e.ReviewStatus == "APPROVED" && e.Origin == "ENGINEERING_CANDIDATE" && e.Sources.Any(s => string.IsNullOrWhiteSpace(s.VerificationNote)))) errors.Add("An engineering candidate was approved without a verification note on every source.");
        if (currentJson is not null)
        {
            HazardLibraryFile current;
            try { current = Parse(currentJson); } catch (JsonException ex) { return new(false, ["The currently published file is not valid: " + ex.Message], null, 0, 0, approved, 0); }
            errors.AddRange(Diff(current, reviewed).Violations.Select(v => "Against the published file: " + v));
            if (Version.TryParse(current.LibraryVersion.Split('-')[0], out var cv) && Version.TryParse(reviewed.LibraryVersion.Split('-')[0], out var nv)) { if (nv <= cv) errors.Add($"libraryVersion must increase ({current.LibraryVersion} to {reviewed.LibraryVersion})."); }
            else if (current.LibraryVersion == reviewed.LibraryVersion) errors.Add("libraryVersion must change.");
        }
        if (errors.Count > 0) return new(false, errors, null, 0, 0, approved, 0);
        var kept = reviewed.Entries.Where(e => e.ReviewStatus is "APPROVED" or "RETIRED").ToList();
        var published = new HazardLibraryFile { SchemaVersion = reviewed.SchemaVersion, LibraryId = reviewed.LibraryId, LibraryVersion = reviewed.LibraryVersion, Status = "EXPERT_REVIEWED", Notes = reviewed.Notes, Categories = reviewed.Categories, Entries = kept };
        var verify = HazardLibraryValidator.Validate(published);
        if (verify.Count > 0) return new(false, verify.Select(v => "Published file would be invalid: " + v).ToList(), null, 0, 0, approved, 0);
        var json = JsonSerializer.Serialize(published, new JsonSerializerOptions(JsonSerializerDefaults.Web) { WriteIndented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping });
        return new(true, [], json + "\n", kept.Count, reviewed.Entries.Count - kept.Count, approved, kept.Count - approved);
    }

    private static string Cell(string value)
    {
        var v = value ?? "";
        if (v.Length > 0 && "=+-@\t\r".Contains(v[0])) v = "'" + v; // never let a cell be read as a formula
        return "\"" + v.Replace("\"", "\"\"") + "\"";
    }

    private static string Fingerprint(HazardEntry e) => JsonSerializer.Serialize(new
    {
        e.CategoryKey, e.Name, e.Description, e.Origin, e.Consequences, e.Citations, Controls = e.Controls.Select(c => new { c.Id, c.Text, c.Kind, c.Citations }), PermitTypes = e.PermitTypes.Order(StringComparer.Ordinal), WorkTags = e.WorkTags.Order(StringComparer.Ordinal),
        Sources = e.Sources.Select(s => new { s.Id, s.Title, s.Reference, s.Url, s.Issuer, s.Edition, s.AccessedAt, s.Applicability }),
    });

    private static List<string> ChangedFields(HazardEntry a, HazardEntry b)
    {
        var f = new List<string>();
        if (a.CategoryKey != b.CategoryKey) f.Add("category");
        if (JsonSerializer.Serialize(a.Name) != JsonSerializer.Serialize(b.Name)) f.Add("name");
        if (JsonSerializer.Serialize(a.Description) != JsonSerializer.Serialize(b.Description)) f.Add("description");
        if (JsonSerializer.Serialize(a.Controls) != JsonSerializer.Serialize(b.Controls)) f.Add("controls");
        if (JsonSerializer.Serialize(a.Consequences) != JsonSerializer.Serialize(b.Consequences)) f.Add("consequences");
        if (JsonSerializer.Serialize(a.Citations) != JsonSerializer.Serialize(b.Citations)) f.Add("citations");
        if (a.Origin != b.Origin) f.Add("origin");
        if (!a.PermitTypes.Order().SequenceEqual(b.PermitTypes.Order())) f.Add("permitTypes");
        if (!a.WorkTags.Order().SequenceEqual(b.WorkTags.Order())) f.Add("workTags");
        if (JsonSerializer.Serialize(a.Sources) != JsonSerializer.Serialize(b.Sources)) f.Add("sources");
        if (a.Version != b.Version) f.Add("version");
        if (a.ReviewStatus != b.ReviewStatus) f.Add("reviewStatus");
        if (a.Active != b.Active) f.Add("active");
        if (a.ReviewedBy != b.ReviewedBy || a.ReviewedAt != b.ReviewedAt) f.Add("review");
        if (a.ApprovedBy != b.ApprovedBy || a.ApprovedAt != b.ApprovedAt) f.Add("approval");
        if (a.Unverified != b.Unverified) f.Add("unverified");
        return f;
    }

    /// <summary>
    /// Compares two versions of the library. Violations: an approved entry removed instead of retired; the version lowered; approved content changed without a higher version;
    /// approved content changed while still marked APPROVED without a newer approval date (it must go back to review and be approved again).
    /// </summary>
    public static LibraryDiff Diff(HazardLibraryFile before, HazardLibraryFile after)
    {
        var changes = new List<LibraryChange>(); var violations = new List<string>();
        var old = before.Entries.ToDictionary(e => e.Id); var now = after.Entries.ToDictionary(e => e.Id);
        foreach (var e in after.Entries.Where(e => !old.ContainsKey(e.Id))) changes.Add(new LibraryChange(e.Id, "ADDED", []));
        foreach (var (id, o) in old)
        {
            if (!now.TryGetValue(id, out var n))
            {
                changes.Add(new LibraryChange(id, "REMOVED", []));
                if (o.ReviewStatus == "APPROVED") violations.Add($"{id}: an APPROVED entry was removed; retire it (reviewStatus RETIRED, active false) so its history stays.");
                continue;
            }
            var fields = ChangedFields(o, n);
            if (fields.Count == 0) continue;
            changes.Add(new LibraryChange(id, "CHANGED", fields));
            if (n.Version < o.Version) violations.Add($"{id}: the version went down ({o.Version} to {n.Version}).");
            if (o.ReviewStatus == "APPROVED" && Fingerprint(o) != Fingerprint(n))
            {
                if (n.Version <= o.Version) violations.Add($"{id}: approved content changed but the version was not increased.");
                if (n.ReviewStatus == "APPROVED" && !(n.ApprovedAt > o.ApprovedAt)) violations.Add($"{id}: approved content changed but the entry is still APPROVED without a newer approval; send it back to review.");
            }
        }
        return new LibraryDiff(changes, violations);
    }
}

/// <summary>
/// `--hazard-library validate|report|review-sheet|source-checklist|tables|changelog|diff|import-reviewed ...`: offline authoring and review aids; they read files and write only to the path you give.
/// Exit 0 ok, 2 problems found or bad arguments.
/// </summary>
public static class HazardLibraryCommand
{
    public static bool IsRun(string[] args) => args.Contains("--hazard-library");

    public static async Task<int> RunAsync(string[] args, TextWriter output)
    {
        var i = Array.IndexOf(args, "--hazard-library");
        var rest = args.Skip(i + 1).TakeWhile(a => !a.StartsWith("--")).ToList();
        string? Arg(string name) { var k = Array.IndexOf(args, name); return k >= 0 && k + 1 < args.Length ? args[k + 1] : null; }
        if (rest.Count < 2) { await output.WriteLineAsync("Usage: --hazard-library validate|report|review-sheet|source-checklist|tables <library.json> [--language en|ar|both] [--category key] [--out file-or-folder] | diff|changelog <old.json> <new.json> | import-reviewed <reviewed.json> [--current published.json] --out <published.json>. Use absolute paths."); return 2; }
        var twoFiles = rest[0] is "diff" or "changelog";
        foreach (var path in rest.Skip(1).Take(twoFiles ? 2 : 1)) if (!File.Exists(path)) { await output.WriteLineAsync("File not found: " + Path.GetFullPath(path)); return 2; }
        HazardLibraryFile Load(string path) => HazardLibraryTools.Parse(File.ReadAllText(path));
        var language = Arg("--language") ?? "both";
        if (language is not ("en" or "ar" or "both")) { await output.WriteLineAsync("--language must be en, ar or both."); return 2; }
        try
        {
            switch (rest[0])
            {
                case "validate":
                {
                    var errors = HazardLibraryValidator.Validate(Load(rest[1]));
                    foreach (var e in errors) await output.WriteLineAsync("LIBRARY: " + e);
                    await output.WriteLineAsync(errors.Count == 0 ? "Library is valid (validity is not approval: see the report)." : $"{errors.Count} problem(s).");
                    return errors.Count == 0 ? 0 : 2;
                }
                case "report":
                {
                    var report = HazardLibraryTools.Report(Load(rest[1]));
                    var json = JsonSerializer.Serialize(report, new JsonSerializerOptions(JsonSerializerDefaults.Web) { WriteIndented = true });
                    if (Arg("--out") is { } o) await File.WriteAllTextAsync(o, json); else await output.WriteLineAsync(json);
                    return report.ValidationErrors.Count == 0 ? 0 : 2;
                }
                case "review-sheet":
                {
                    var csv = HazardLibraryTools.ReviewSheetCsv(Load(rest[1]), language, Arg("--category"));
                    if (Arg("--out") is { } o) await File.WriteAllTextAsync(o, csv, new UTF8Encoding(false)); else await output.WriteLineAsync(csv);
                    return 0;
                }
                case "source-checklist":
                {
                    var csv = HazardLibraryTools.SourceChecklistCsv(Load(rest[1]));
                    if (Arg("--out") is { } o) await File.WriteAllTextAsync(o, csv, new UTF8Encoding(false)); else await output.WriteLineAsync(csv);
                    return 0;
                }
                case "tables":
                {
                    if (Arg("--out") is not { } dir) { await output.WriteLineAsync("tables needs --out <folder>."); return 2; }
                    var library = Load(rest[1]);
                    foreach (var lang in language == "both" ? new[] { "en", "ar" } : new[] { language })
                    {
                        Directory.CreateDirectory(Path.Combine(dir, lang));
                        foreach (var (key, md) in HazardLibraryTools.CategoryTables(library, lang)) await File.WriteAllTextAsync(Path.Combine(dir, lang, key + ".md"), md, new UTF8Encoding(false));
                    }
                    await output.WriteLineAsync("Tables written to " + Path.GetFullPath(dir));
                    return 0;
                }
                case "diff" when rest.Count >= 3:
                {
                    var diff = HazardLibraryTools.Diff(Load(rest[1]), Load(rest[2]));
                    foreach (var c in diff.Changes) await output.WriteLineAsync($"{c.Kind,-8} {c.EntryId} {string.Join(",", c.Fields)}");
                    foreach (var v in diff.Violations) await output.WriteLineAsync("VIOLATION: " + v);
                    return diff.Violations.Count == 0 ? 0 : 2;
                }
                case "changelog" when rest.Count >= 3:
                {
                    var rows = HazardLibraryTools.ChangeLogRows(Load(rest[1]), Load(rest[2]), DateTime.UtcNow.Date);
                    if (Arg("--out") is { } o) await File.WriteAllTextAsync(o, rows, new UTF8Encoding(false)); else await output.WriteLineAsync(rows);
                    return 0;
                }
                case "import-reviewed":
                {
                    if (Arg("--out") is not { } outPath) { await output.WriteLineAsync("import-reviewed needs --out <published.json>."); return 2; }
                    var current = Arg("--current");
                    if (current is not null && !File.Exists(current)) { await output.WriteLineAsync("Current published file not found: " + Path.GetFullPath(current)); return 2; }
                    var result = HazardLibraryTools.ImportReviewed(await File.ReadAllTextAsync(rest[1]), current is null ? null : await File.ReadAllTextAsync(current));
                    if (!result.Ok) { foreach (var e in result.Errors) await output.WriteLineAsync("IMPORT: " + e); await output.WriteLineAsync("Nothing was written."); return 2; }
                    await File.WriteAllTextAsync(outPath, result.PublishedJson!, new UTF8Encoding(false));
                    await output.WriteLineAsync($"Published {result.Kept} entries ({result.Approved} approved, {result.Retired} retired); stripped {result.Stripped} unapproved entries; wrote {Path.GetFullPath(outPath)}.");
                    return 0;
                }
            }
        }
        catch (JsonException ex) { await output.WriteLineAsync("Not valid for the library schema: " + ex.Message); return 2; }
        await output.WriteLineAsync("Unknown command or missing second file.");
        return 2;
    }
}
