using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Options;
using SafePermit.Web.Ai;
using static SafePermit.Web.Tests.AiAdapterTests;

namespace SafePermit.Web.Tests;

/// <summary>
/// Phase 17: the safety-knowledge review package, the guarantee that unapproved content is never authoritative, the import procedure, the extended annotation and gate metrics, and the benchmark
/// plan. Synthetic data is labelled and tests rules and arithmetic, never safety content.
/// </summary>
public sealed class AiSafetyKnowledgeTests
{
    private static string Pkg(string name) => RepoFile("docs/ai/review-package/" + name);
    private static string Norm(string s) => s.Replace("\r\n", "\n").TrimStart('﻿');
    private static HazardLibraryFile Candidate() => HazardLibraryTools.Parse(File.ReadAllText(Pkg("candidate-content/hazard-library.candidate.json")));
    internal static readonly JsonSerializerOptions Web = new(JsonSerializerDefaults.Web) { WriteIndented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };
    private static string Temp(string content, string ext = ".json") { var p = Path.Combine(Path.GetTempPath(), "p17-" + Guid.NewGuid().ToString("N") + ext); File.WriteAllText(p, content); return p; }

    /// <summary>A fully evidenced APPROVED entry (synthetic: it proves the rules, it is not safety content).</summary>
    internal static HazardEntry Approved(string id = "HZ-TST-001", Action<HazardEntry>? tweak = null)
    {
        var e = new HazardEntry
        {
            Id = id, CategoryKey = "test-category", Name = new() { En = "Test hazard", Ar = "خطر اختباري" }, Description = new() { En = "d", Ar = "و" }, Version = 2, ReviewStatus = "APPROVED", Active = true,
            PermitTypes = ["elec"], ReviewedBy = "Reviewer One", ReviewedAt = new DateTime(2026, 1, 1), ApprovedBy = "Approver Two", ApprovedAt = new DateTime(2026, 1, 2),
            Sources = [new LibrarySource { Id = "S1", Title = "Test source", Reference = "section 1", Issuer = "Test issuer", Edition = "2026", AccessedAt = new DateTime(2026, 1, 1), Applicability = "test", VerificationNote = "checked against the document" }],
            Citations = [new Citation { SourceId = "S1", Section = "s1" }],
            Consequences = [new ConsequenceEntry { Text = new() { En = "Test consequence", Ar = "عاقبة" }, Citations = [new Citation { SourceId = "S1" }] }],
            Controls = [new ControlEntry { Id = "C1", Kind = "ENGINEERING", Text = new() { En = "Test control", Ar = "ضابط" }, Citations = [new Citation { SourceId = "S1", Section = "s1", StatedAs = "guidance" }] }],
        };
        tweak?.Invoke(e);
        return e;
    }

    internal static HazardLibraryFile Library(string version = "1.0.0", string status = "EXPERT_REVIEWED", params HazardEntry[] entries) => new()
    {
        SchemaVersion = 1, LibraryId = "t", LibraryVersion = version, Status = status, Categories = [new HazardCategoryEntry { Key = "test-category", Name = new() { En = "Test", Ar = "اختبار" } }], Entries = [.. entries],
    };

    private static HazardLibraryFile Roundtrip(HazardLibraryFile f) => HazardLibraryTools.Parse(JsonSerializer.Serialize(f, Web));

    // ---------------------------------------------------------------- evidence rules in the library
    [Fact]
    public void Every_claim_of_an_approved_entry_must_cite_one_of_its_sources_and_each_source_must_be_fully_described()
    {
        Assert.Empty(HazardLibraryValidator.Validate(Library(entries: Approved())));
        Assert.Contains(HazardLibraryValidator.Validate(Library(entries: Approved(tweak: e => e.Consequences = []))), x => x.Contains("potential consequence"));
        Assert.Contains(HazardLibraryValidator.Validate(Library(entries: Approved(tweak: e => e.Controls[0].Citations = []))), x => x.Contains("must cite one of its sources"));
        Assert.Contains(HazardLibraryValidator.Validate(Library(entries: Approved(tweak: e => e.Consequences[0].Citations = []))), x => x.Contains("must cite one of its sources"));
        Assert.Contains(HazardLibraryValidator.Validate(Library(entries: Approved(tweak: e => e.Citations = []))), x => x.Contains("must cite one of its sources"));
        foreach (Action<LibrarySource> breakIt in new Action<LibrarySource>[] { s => s.Reference = null, s => s.Issuer = " ", s => { s.Edition = null; s.AccessedAt = null; }, s => s.VerificationNote = null, s => s.Id = null })
            Assert.Contains(HazardLibraryValidator.Validate(Library(entries: Approved(tweak: e => breakIt(e.Sources[0])))), x => x.Contains("sources need"));
    }

    [Fact]
    public void Citations_must_point_at_the_entrys_own_sources_and_kinds_origins_and_framings_are_checked_for_every_status()
    {
        Assert.Contains(HazardLibraryValidator.Validate(Library(entries: Approved(tweak: e => e.Controls[0].Citations = [new Citation { SourceId = "S9" }]))), x => x.Contains("unknown source 'S9'"));
        Assert.Contains(HazardLibraryValidator.Validate(Library(entries: Approved(tweak: e => e.Sources.Add(new LibrarySource { Id = "S1", Title = "dup" })))), x => x.Contains("duplicate source id"));
        Assert.Contains(HazardLibraryValidator.Validate(Library(entries: Approved(tweak: e => e.Sources[0].Id = "source-one"))), x => x.Contains("must look like S1"));
        Assert.Contains(HazardLibraryValidator.Validate(Library(entries: Approved(tweak: e => e.Controls[0].Citations[0].StatedAs = "law"))), x => x.Contains("statedAs"));
        Assert.Contains(HazardLibraryValidator.Validate(Library(entries: Approved(tweak: e => e.Controls[0].Kind = "MAGIC"))), x => x.Contains("kind must be"));
        Assert.Contains(HazardLibraryValidator.Validate(Library(entries: Approved(tweak: e => e.Origin = "AI"))), x => x.Contains("origin must be"));
        Assert.Contains(HazardLibraryValidator.Validate(Library(entries: Approved(tweak: e => e.Consequences[0].Text.En = "<b>x</b>"))), x => x.Contains("markup"));
        // a draft is checked for integrity too, not only an approved entry
        var draft = Approved(tweak: e => { e.ReviewStatus = "DRAFT"; e.Unverified = true; e.ReviewedBy = null; e.ApprovedBy = null; e.ReviewedAt = null; e.ApprovedAt = null; e.Controls[0].Citations = [new Citation { SourceId = "S7" }]; });
        Assert.Contains(HazardLibraryValidator.Validate(Library(status: "UNVERIFIED_PLACEHOLDER", entries: draft)), x => x.Contains("unknown source"));
    }

    // ---------------------------------------------------------------- unapproved content is never authoritative
    [Fact]
    public void Only_a_fully_approved_active_verified_entry_of_a_reviewed_library_can_reach_a_model()
    {
        var good = Approved("HZ-TST-001");
        var draft = Approved("HZ-TST-002", e => { e.ReviewStatus = "DRAFT"; e.Unverified = true; e.ReviewedBy = null; e.ApprovedBy = null; e.ReviewedAt = null; e.ApprovedAt = null; });
        var inReview = Approved("HZ-TST-003", e => { e.ReviewStatus = "IN_REVIEW"; e.ApprovedBy = null; e.ApprovedAt = null; });
        var retired = Approved("HZ-TST-004", e => { e.ReviewStatus = "RETIRED"; e.Active = false; });
        var inactive = Approved("HZ-TST-005", e => e.Active = false);
        var candidateDraft = Approved("HZ-TST-006", e => { e.ReviewStatus = "DRAFT"; e.Origin = "ENGINEERING_CANDIDATE"; e.Unverified = true; e.ReviewedBy = null; e.ApprovedBy = null; e.ReviewedAt = null; e.ApprovedAt = null; });
        var library = new FileHazardLibrary(Library(entries: [good, draft, inReview, retired, inactive, candidateDraft]));
        Assert.Equal(HazardLibraryState.Ready, library.State);
        Assert.Equal(["HZ-TST-001"], library.ApprovedFor("elec").Select(e => e.Id).ToArray());
        foreach (var id in new[] { "HZ-TST-002", "HZ-TST-003", "HZ-TST-004", "HZ-TST-005", "HZ-TST-006" }) Assert.Null(library.Resolve(id, "en"));
        Assert.Equal("Test hazard", library.Resolve("HZ-TST-001", "en"));
        // and what the model is actually sent contains only that entry
        var request = AiRequestBuilder.Build(new AiAnalysisInput("Replace contactor", "x", "elec", "en", []), library);
        Assert.Contains("HZ-TST-001", request.LibraryJson);
        foreach (var id in new[] { "HZ-TST-002", "HZ-TST-003", "HZ-TST-004", "HZ-TST-005", "HZ-TST-006" }) Assert.DoesNotContain(id, request.LibraryJson);
        // the model cannot cite an unapproved entry either: the answer is rejected
        var answer = "{\"schemaVersion\":1,\"outcome\":\"SUGGESTIONS\",\"abstainReason\":null,\"explanation\":\"x\",\"missingInformation\":[],\"suggestions\":[{\"kind\":\"HAZARD\",\"text\":\"x hazard\",\"forHazard\":null,\"libraryId\":\"HZ-TST-002\",\"rationale\":\"cites a draft\",\"confidence\":\"HIGH\"}]}";
        Assert.Contains(new AiOutputValidator(library).Validate(answer, "en").Errors, e => e.StartsWith("UNKNOWN_LIBRARY_REFERENCE"));
    }

    [Fact]
    public void A_library_that_claims_approval_it_cannot_support_is_invalid_and_offers_nothing_at_all()
    {
        foreach (Action<HazardEntry> breakIt in new Action<HazardEntry>[] { e => e.ApprovedBy = e.ReviewedBy, e => e.Sources[0].VerificationNote = null, e => e.Controls[0].Citations = [], e => e.Unverified = true, e => e.ReviewedAt = null })
        {
            var library = new FileHazardLibrary(Library(entries: [Approved("HZ-TST-001"), Approved("HZ-TST-002", breakIt)]));
            Assert.Equal(HazardLibraryState.Invalid, library.State);
            Assert.Empty(library.ApprovedFor("elec"));          // one bad claim of approval withdraws the whole library
            Assert.Equal(0, library.ApprovedCount);
        }
        // the engineering candidate marked approved without verification of every source
        var candidate = new FileHazardLibrary(Library(entries: Approved(tweak: e => { e.Origin = "ENGINEERING_CANDIDATE"; e.Sources[0].VerificationNote = ""; })));
        Assert.Equal(HazardLibraryState.Invalid, candidate.State);
    }

    [Fact]
    public void Every_library_file_in_the_repository_offers_nothing_to_a_model_even_if_its_status_were_flipped()
    {
        foreach (var path in new[] { "src/SafePermit.Web/content/hazard-library.placeholder.json", "docs/ai/library/authoring-template.json", "docs/ai/review-package/02-proposed-hazard-drafts.library.json", "docs/ai/review-package/candidate-content/hazard-library.candidate.json" })
        {
            var file = HazardLibraryTools.Parse(File.ReadAllText(RepoFile(path)));
            Assert.Equal("UNVERIFIED_PLACEHOLDER", file.Status);
            var asIs = new FileHazardLibrary(file);
            Assert.NotEqual(HazardLibraryState.Ready, asIs.State); Assert.Equal(0, asIs.ApprovedCount);
            Assert.All(file.Entries, e => { Assert.Equal("DRAFT", e.ReviewStatus); Assert.True(e.Unverified); Assert.Null(e.ReviewedBy); Assert.Null(e.ApprovedBy); });
            // the dangerous mistake: someone sets the library status to EXPERT_REVIEWED without approving any entry
            file.Status = "EXPERT_REVIEWED";
            var flipped = new FileHazardLibrary(Roundtrip(file));
            Assert.Equal(0, flipped.ApprovedCount);
            foreach (var type in new[] { "hot", "cse", "elec", "wah", "exc", "gen", null }) Assert.Empty(flipped.ApprovedFor(type));
            Assert.Equal("[]", AiRequestBuilder.Build(new AiAnalysisInput("Replace contactor", "x", "elec", "en", []), flipped).LibraryJson);
        }
    }

    [Fact]
    public void Even_a_candidate_entry_set_to_approved_by_hand_is_refused_until_every_source_has_a_verification_note()
    {
        var file = Candidate(); file.Status = "EXPERT_REVIEWED";
        var entry = file.Entries.First(e => e.Controls.Count > 0);
        entry.ReviewStatus = "APPROVED"; entry.Unverified = false; entry.ReviewedBy = "A"; entry.ApprovedBy = "B"; entry.ReviewedAt = new DateTime(2026, 12, 1); entry.ApprovedAt = new DateTime(2026, 12, 2); entry.Name.Ar = "اسم";
        var library = new FileHazardLibrary(Roundtrip(file));
        Assert.Equal(HazardLibraryState.Invalid, library.State);   // sources lack a section, an edition and the verification note; consequences and controls lack Arabic only if required (they are not)
        Assert.Empty(library.ApprovedFor(null));
    }

    // ---------------------------------------------------------------- the candidate content
    [Fact]
    public void The_candidate_library_is_valid_unapproved_and_marked_as_second_hand()
    {
        var f = Candidate();
        Assert.Empty(HazardLibraryValidator.Validate(f));
        Assert.Equal("UNVERIFIED_PLACEHOLDER", f.Status);
        Assert.Contains("UNVERIFIED AND NOT APPROVED", f.Notes); Assert.Contains("second-hand", f.Notes);
        Assert.Equal(65, f.Entries.Count);
        Assert.All(f.Entries, e => { Assert.Equal("ENGINEERING_CANDIDATE", e.Origin); Assert.StartsWith("[CANDIDATE]", e.Name.En); Assert.StartsWith("[مرشح]", e.Name.Ar); });
        Assert.True(f.Entries.Count(e => e.Controls.Count > 0) >= 40);
        Assert.True(f.Entries.Count(e => e.Consequences.Count > 0) >= 40);
        Assert.True(f.Entries.Count(e => e.Controls.Count == 0 && e.Consequences.Count == 0) >= 10, "unsupported hazards stay empty rather than being filled from memory");
        var report = HazardLibraryTools.Report(f);
        Assert.False(report.UsableByAi); Assert.Equal(65, report.CandidateOrigin); Assert.Equal(65, report.Gaps.Count);
        Assert.Contains(report.Gaps.SelectMany(g => g.Missing), m => m.Contains("verification of the engineering-drafted text"));
    }

    [Fact]
    public void Every_candidate_claim_cites_a_public_page_with_provenance_and_nothing_is_marked_verified()
    {
        var f = Candidate();
        foreach (var e in f.Entries.Where(x => x.Sources.Count > 0))
        {
            Assert.NotEmpty(e.Citations);
            foreach (var s in e.Sources)
            {
                Assert.Matches("^https://(www\\.)?(osha\\.gov|hse\\.gov\\.uk)/", s.Url!);
                Assert.False(string.IsNullOrWhiteSpace(s.Issuer)); Assert.False(string.IsNullOrWhiteSpace(s.Title));
                Assert.Equal(new DateTime(2026, 11, 7), s.AccessedAt!.Value.Date);
                Assert.Contains("reviewer", s.Applicability!, StringComparison.OrdinalIgnoreCase);
                Assert.True(string.IsNullOrWhiteSpace(s.VerificationNote), "nobody has verified any source");
                Assert.True(string.IsNullOrWhiteSpace(s.Reference), "no source-level reference has been confirmed by a person");
            }
            Assert.All(e.Controls, c => { Assert.NotEmpty(c.Citations); Assert.Contains(c.Kind, HazardLibraryValidator.ControlKinds); Assert.All(c.Citations, k => Assert.Contains(k.StatedAs, new[] { "requirement", "guidance", "not stated" })); });
            Assert.All(e.Consequences, c => Assert.NotEmpty(c.Citations));
        }
    }

    [Fact]
    public void Candidate_text_is_paraphrased_short_never_a_clearance_and_not_machine_translated()
    {
        var f = Candidate();
        var texts = f.Entries.SelectMany(e => e.Controls.Select(c => c.Text.En).Concat(e.Consequences.Select(c => c.Text.En))).ToList();
        Assert.True(texts.Count > 150);
        Assert.All(texts, t => { Assert.InRange(t.Length, 5, 260); Assert.DoesNotMatch(AiText.Clearance(), t); Assert.DoesNotContain("<", t); });
        Assert.All(f.Entries.SelectMany(e => e.Controls), c => Assert.Equal("", c.Text.Ar));       // Arabic is for the reviewers to write
        Assert.All(f.Entries.SelectMany(e => e.Consequences), c => Assert.Equal("", c.Text.Ar));
        Assert.DoesNotMatch(@"\b(NFPA|ISO|IEC|ANSI|CFR)\b|\bEN\s?\d|\b\d{2}\s?CFR", string.Join(" ", texts));   // no standard identifier is repeated from memory
    }

    [Fact]
    public void The_candidate_file_is_the_structure_file_plus_content_for_the_same_65_hazards()
    {
        var structure = HazardLibraryTools.Parse(File.ReadAllText(Pkg("02-proposed-hazard-drafts.library.json")));
        var candidate = Candidate();
        Assert.Equal(structure.Entries.Select(e => e.Id), candidate.Entries.Select(e => e.Id));
        Assert.Equal(structure.Categories.Select(c => c.Key), candidate.Categories.Select(c => c.Key));
        Assert.All(structure.Entries, e => { Assert.Empty(e.Controls); Assert.Empty(e.Consequences); Assert.Empty(e.Sources); });
        var taxonomy = JsonDocument.Parse(File.ReadAllText(Pkg("01-hazard-taxonomy.json"))).RootElement;
        var keys = taxonomy.GetProperty("categories").EnumerateArray().Select(c => c.GetProperty("key").GetString()).ToList();
        foreach (var topic in new[] { "hot-work", "confined-space", "electrical", "energy-isolation", "work-at-height", "excavation", "lifting", "simultaneous-operations", "hazardous-substances", "machinery-safety" }) Assert.Contains(topic, keys);
    }

    // ---------------------------------------------------------------- reviewer materials
    [Fact]
    public void The_review_sheets_carry_every_requested_field_in_english_arabic_or_both_and_the_reviewer_and_approver_columns_are_blank()
    {
        var f = Candidate();
        var en = HazardLibraryTools.ReviewSheetCsv(f, "en"); var ar = HazardLibraryTools.ReviewSheetCsv(f, "ar"); var both = HazardLibraryTools.ReviewSheetCsv(f);
        foreach (var column in new[] { "Potential consequences", "Controls", "Sources", "Citations for the hazard itself", "Reviewer decision", "Rejection reason code", "Reviewer comments", "Independent approver decision", "Approver comments", "Terminology keys", "Origin" })
            Assert.Contains(column, en);
        Assert.DoesNotContain("Hazard (AR)", en);
        Assert.Contains("Hazard (AR)", both); Assert.Contains("Controls (AR)", both);
        Assert.Contains("الخطر", ar); Assert.Contains("العواقب المحتملة", ar); Assert.Contains("إجراءات التحكم", ar); Assert.Contains("قرار المعتمِد المستقل", ar); Assert.Contains("ملاحظات المراجع", ar);
        Assert.Contains("[يحتاج ترجمة]", ar);   // controls and consequences have no Arabic yet and say so
        Assert.StartsWith("﻿", en);
        Assert.Contains("[ELIMINATE]", en); Assert.Contains("(guidance)", en); Assert.Contains("(requirement)", en);
        var filtered = HazardLibraryTools.ReviewSheetCsv(f, "en", "excavation");
        Assert.Contains("HZ-PROP-EXC-P01", filtered); Assert.DoesNotContain("HZ-PROP-HOT-P03", filtered);
        Assert.Equal(8, HazardLibraryTools.RejectionReasons.Length);
        Assert.All(HazardLibraryTools.RejectionReasons, r => Assert.Matches("^R[1-8] ", r));
    }

    [Fact]
    public void The_source_checklist_has_one_row_per_source_with_blank_verification_columns()
    {
        var f = Candidate();
        var csv = HazardLibraryTools.SourceChecklistCsv(f);
        var rows = Regex.Matches(csv, "\"HZ-PROP-[A-Z]{3}-P0[1-6]\",\"DRAFT\",\"S\\d\"").Count;
        Assert.Equal(f.Entries.Sum(e => e.Sources.Count), rows);
        foreach (var column in new[] { "Document obtained and read", "Edition recorded matches", "Section really supports each claim", "Still current", "Requirement versus guidance stated correctly", "Applies in our jurisdiction", "Licence or terms allow our use", "Verified by (name)" })
            Assert.Contains(column, csv);
        Assert.Contains("control C1", csv); Assert.Contains("consequence 1", csv);
    }

    [Fact]
    public void The_committed_review_materials_are_exactly_what_the_tools_generate_from_the_candidate_file()
    {
        var f = Candidate();
        void Same(string path, string generated) => Assert.Equal(Norm(generated), Norm(File.ReadAllText(RepoFile(path))));
        foreach (var lang in new[] { "en", "ar", "both" }) Same($"docs/ai/review-package/sheets/hazard-library-review.{lang}.csv", HazardLibraryTools.ReviewSheetCsv(f, lang));
        Same("docs/ai/review-package/sheets/source-verification-checklist.csv", HazardLibraryTools.SourceChecklistCsv(f));
        foreach (var lang in new[] { "en", "ar" })
            foreach (var (key, markdown) in HazardLibraryTools.CategoryTables(f, lang)) Same($"docs/ai/review-package/tables/{lang}/{key}.md", markdown);
        Assert.Equal(11, Directory.GetFiles(RepoFile("docs/ai/review-package/tables/en"), "*.md").Length);
        var committedReport = JsonDocument.Parse(File.ReadAllText(Pkg("candidate-content/readiness-report.json"))).RootElement;
        Assert.Equal(65, committedReport.GetProperty("entries").GetInt32());
        Assert.False(committedReport.GetProperty("usableByAi").GetBoolean());
    }

    [Fact]
    public void The_category_tables_say_in_both_languages_that_nothing_is_verified()
    {
        var tables = HazardLibraryTools.CategoryTables(Candidate(), "en");
        Assert.All(tables.Values, md => Assert.Contains("Proposed and unverified", md));
        var arabic = HazardLibraryTools.CategoryTables(Candidate(), "ar");
        Assert.All(arabic.Values, md => { Assert.Contains("مقترح وغير موثّق", md); Assert.Matches("[؀-ۿ]", md); });
        Assert.Contains("candidate", tables["excavation"]);
    }

    [Fact]
    public void The_approval_rejection_import_and_source_procedures_exist_and_name_every_requested_element()
    {
        string Read(string n) => File.ReadAllText(Pkg(n));
        var approval = Read("09-approval-and-rejection-procedures.md");
        foreach (var phrase in new[] { "Reject", "Return to the author", "R1", "R8", "independent approver", "reviewer", "No approval by silence", "Appeal" }) Assert.Contains(phrase, approval, StringComparison.OrdinalIgnoreCase);
        var import = Read("10-import-and-validation-procedure.md");
        foreach (var phrase in new[] { "import-reviewed", "EXPERT_REVIEWED", "only APPROVED and RETIRED", "Nothing was written", "--current", "libraryVersion", "validate", "diff" }) Assert.Contains(phrase, import);
        var sources = Read("11-source-verification-checklist.md");
        foreach (var phrase in new[] { "Document obtained", "Edition", "Section", "current", "jurisdiction", "Licence", "second-hand" }) Assert.Contains(phrase, sources, StringComparison.OrdinalIgnoreCase);
        foreach (var f in new[] { "09-approval-and-rejection-procedures.md", "10-import-and-validation-procedure.md", "11-source-verification-checklist.md" }) Assert.Contains("unverified", Read("README.md"), StringComparison.OrdinalIgnoreCase);
        Assert.Contains("candidate-content", Read("README.md")); Assert.Contains("sheets", Read("README.md")); Assert.Contains("tables", Read("README.md"));
    }

    // ---------------------------------------------------------------- import of approved content
    private static HazardLibraryFile Reviewed(string version = "1.0.0", params HazardEntry[] extra) => Library(version, "EXPERT_REVIEWED", [Approved("HZ-TST-001"), .. extra]);
    private static HazardEntry DraftEntry(string id) => Approved(id, e => { e.ReviewStatus = "DRAFT"; e.Unverified = true; e.ReviewedBy = null; e.ApprovedBy = null; e.ReviewedAt = null; e.ApprovedAt = null; });
    private static string Json(HazardLibraryFile f) => JsonSerializer.Serialize(f, Web);

    [Fact]
    public void Import_publishes_only_approved_and_retired_entries_and_the_result_is_ready_for_the_application()
    {
        var retired = Approved("HZ-TST-003", e => { e.ReviewStatus = "RETIRED"; e.Active = false; });
        var reviewed = Reviewed("1.1.0", DraftEntry("HZ-TST-002"), retired, Approved("HZ-TST-004", e => { e.ReviewStatus = "IN_REVIEW"; e.ApprovedBy = null; e.ApprovedAt = null; }));
        var result = HazardLibraryTools.ImportReviewed(Json(reviewed), null);
        Assert.True(result.Ok, string.Join("; ", result.Errors));
        Assert.Equal(2, result.Kept); Assert.Equal(2, result.Stripped); Assert.Equal(1, result.Approved); Assert.Equal(1, result.Retired);
        var published = HazardLibraryTools.Parse(result.PublishedJson!);
        Assert.Equal(["HZ-TST-001", "HZ-TST-003"], published.Entries.Select(e => e.Id).Order().ToArray());
        Assert.DoesNotContain(published.Entries, e => e.ReviewStatus is "DRAFT" or "IN_REVIEW");
        Assert.Empty(HazardLibraryValidator.Validate(published));
        var path = Temp(result.PublishedJson!);
        try { var library = new FileHazardLibrary(path); Assert.Equal(HazardLibraryState.Ready, library.State); Assert.Equal(1, library.ApprovedCount); Assert.Equal("Test hazard", library.Resolve("HZ-TST-001", "en")); }
        finally { File.Delete(path); }
        Assert.Matches("خطر اختباري", result.PublishedJson!);   // Arabic survives the round trip unescaped
    }

    [Fact]
    public void Import_refuses_anything_that_is_not_reviewed_approved_evidenced_versioned_and_clean_against_the_published_file()
    {
        Assert.Contains("EXPERT_REVIEWED", string.Join(" ", HazardLibraryTools.ImportReviewed(Json(Library("1.0.0", "UNVERIFIED_PLACEHOLDER", Approved(tweak: e => { e.ReviewStatus = "DRAFT"; e.Unverified = true; e.ReviewedBy = null; e.ApprovedBy = null; e.ReviewedAt = null; e.ApprovedAt = null; }))), null).Errors));
        Assert.Contains("no APPROVED entry", string.Join(" ", HazardLibraryTools.ImportReviewed(Json(Library("1.0.0", "EXPERT_REVIEWED", DraftEntry("HZ-TST-001"))), null).Errors));
        Assert.Contains("not valid", string.Join(" ", HazardLibraryTools.ImportReviewed("{ nope", null).Errors));
        var noEvidence = HazardLibraryTools.ImportReviewed(Json(Library("1.0.0", "EXPERT_REVIEWED", Approved(tweak: e => e.Sources[0].VerificationNote = null))), null);
        Assert.False(noEvidence.Ok); Assert.Null(noEvidence.PublishedJson); Assert.Contains("sources need", string.Join(" ", noEvidence.Errors));
        var published = Json(Reviewed("1.0.0"));
        var silentChange = Reviewed("1.1.0"); silentChange.Entries[0].Controls[0].Text.En = "Quietly weakened";
        var violation = HazardLibraryTools.ImportReviewed(Json(silentChange), published);
        Assert.False(violation.Ok); Assert.Contains("Against the published file", string.Join(" ", violation.Errors));
        var sameVersion = HazardLibraryTools.ImportReviewed(Json(Reviewed("1.0.0")), published);
        Assert.False(sameVersion.Ok); Assert.Contains("libraryVersion must increase", string.Join(" ", sameVersion.Errors));
        var added = HazardLibraryTools.ImportReviewed(Json(Reviewed("1.1.0", Approved("HZ-TST-009"))), published);
        Assert.True(added.Ok, string.Join("; ", added.Errors));
        var removed = Reviewed("1.2.0"); removed.Entries.Clear(); removed.Entries.Add(Approved("HZ-TST-009"));
        var deleted = HazardLibraryTools.ImportReviewed(Json(removed), published);
        Assert.False(deleted.Ok); Assert.Contains("retire it", string.Join(" ", deleted.Errors));
    }

    private static async Task<(int Code, string Text)> Library_(params string[] args) { var w = new StringWriter(); var code = await HazardLibraryCommand.RunAsync(args, w); return (code, w.ToString()); }

    [Fact]
    public async Task The_import_command_writes_the_published_file_only_when_every_check_passes()
    {
        var good = Temp(Json(Reviewed("1.0.0", DraftEntry("HZ-TST-002")))); var bad = Temp(Json(Library("1.0.0", "EXPERT_REVIEWED", Approved(tweak: e => e.Citations = []))));
        var outGood = Path.Combine(Path.GetTempPath(), "pub-" + Guid.NewGuid().ToString("N") + ".json"); var outBad = Path.Combine(Path.GetTempPath(), "pub-" + Guid.NewGuid().ToString("N") + ".json");
        try
        {
            var ok = await Library_("--hazard-library", "import-reviewed", good, "--out", outGood);
            Assert.Equal(0, ok.Code); Assert.Contains("stripped 1 unapproved", ok.Text); Assert.True(File.Exists(outGood));
            Assert.DoesNotContain("HZ-TST-002", File.ReadAllText(outGood));
            var refused = await Library_("--hazard-library", "import-reviewed", bad, "--out", outBad);
            Assert.Equal(2, refused.Code); Assert.Contains("Nothing was written", refused.Text); Assert.False(File.Exists(outBad));
            Assert.Equal(2, (await Library_("--hazard-library", "import-reviewed", good)).Code);
            Assert.Equal(2, (await Library_("--hazard-library", "import-reviewed", good, "--current", Path.Combine(Path.GetTempPath(), "missing-" + Guid.NewGuid() + ".json"), "--out", outBad)).Code);
            // against the file just published, an unchanged re-import is refused: the version must rise
            var again = await Library_("--hazard-library", "import-reviewed", good, "--current", outGood, "--out", outBad);
            Assert.Equal(2, again.Code); Assert.False(File.Exists(outBad));
        }
        finally { foreach (var f in new[] { good, bad, outGood, outBad }) if (File.Exists(f)) File.Delete(f); }
    }

    [Fact]
    public async Task The_other_new_library_commands_work_and_reject_bad_input()
    {
        var path = Pkg("candidate-content/hazard-library.candidate.json");
        var dir = Path.Combine(Path.GetTempPath(), "tables-" + Guid.NewGuid().ToString("N"));
        var sheet = Path.Combine(Path.GetTempPath(), "sheet-" + Guid.NewGuid().ToString("N") + ".csv");
        try
        {
            Assert.Equal(0, (await Library_("--hazard-library", "tables", path, "--out", dir)).Code);
            Assert.True(File.Exists(Path.Combine(dir, "ar", "hot-work.md"))); Assert.True(File.Exists(Path.Combine(dir, "en", "hot-work.md")));
            Assert.Equal(2, (await Library_("--hazard-library", "tables", path)).Code);
            Assert.Equal(0, (await Library_("--hazard-library", "review-sheet", path, "--language", "ar", "--category", "lifting", "--out", sheet)).Code);
            Assert.Contains("HZ-PROP-LIF-P02", File.ReadAllText(sheet)); Assert.DoesNotContain("HZ-PROP-HOT-P03", File.ReadAllText(sheet));
            Assert.Equal(2, (await Library_("--hazard-library", "review-sheet", path, "--language", "fr")).Code);
            Assert.Equal(0, (await Library_("--hazard-library", "source-checklist", path, "--out", sheet)).Code);
            var changelog = await Library_("--hazard-library", "changelog", path, path);
            Assert.Equal(0, changelog.Code); Assert.Contains("| Date | Library version | Entry id |", changelog.Text);
        }
        finally { if (Directory.Exists(dir)) Directory.Delete(dir, true); if (File.Exists(sheet)) File.Delete(sheet); }
    }

    [Fact]
    public void The_change_log_rows_list_every_change_and_any_governance_violation()
    {
        var before = Reviewed("1.0.0"); var after = Roundtrip(before); after.LibraryVersion = "1.1.0"; after.Entries[0].Controls[0].Text.En = "Changed"; after.Entries.Add(Approved("HZ-TST-002"));
        var rows = HazardLibraryTools.ChangeLogRows(before, after, new DateTime(2026, 12, 1));
        Assert.Contains("| 2026-12-01 | 1.0.0 to 1.1.0 | HZ-TST-001 | 2 to 2 | CHANGED: controls |", rows);
        Assert.Contains("ADDED", rows); Assert.Contains("VIOLATION: HZ-TST-001: approved content changed but the version was not increased.", rows);
    }

    // ---------------------------------------------------------------- annotation package and the extended metrics
    private static EvalDataset Shipped() => EvalDatasetValidator.Parse(File.ReadAllText(RepoFile("docs/ai/evaluation/scenarios.illustrative.json")));

    [Fact]
    public void The_annotation_package_has_a_form_for_every_requested_field_and_a_blank_ground_truth_template()
    {
        var csv = File.ReadAllText(RepoFile("docs/ai/evaluation/annotation/annotation-sheet.both.csv"));
        foreach (var column in new[] { "Critical hazards", "Other expected hazards", "Expected controls", "Missing information the answer should ask for", "Acceptable suggestions", "Unacceptable recommendations", "Reference evidence", "Must the answer abstain", "Independent reviewer", "Review date" })
            Assert.Contains(column, csv);
        Assert.Equal(Norm(EvalDatasetTools.AnnotationSheetCsv(Shipped())), Norm(csv));
        Assert.Equal(Norm(EvalDatasetTools.AnnotationSheetCsv(Shipped(), "en")), Norm(File.ReadAllText(RepoFile("docs/ai/evaluation/annotation/annotation-sheet.en.csv"))));
        Assert.Equal(Norm(EvalDatasetTools.AnnotationSheetCsv(Shipped(), "ar")), Norm(File.ReadAllText(RepoFile("docs/ai/evaluation/annotation/annotation-sheet.ar.csv"))));
        Assert.DoesNotContain("EVAL-001-AR", EvalDatasetTools.AnnotationSheetCsv(Shipped(), "en")); Assert.DoesNotContain("EVAL-001-EN", EvalDatasetTools.AnnotationSheetCsv(Shipped(), "ar"));
        var template = JsonSerializer.Deserialize<GroundTruth>(File.ReadAllText(RepoFile("docs/ai/evaluation/annotation/ground-truth-template.json")), new JsonSerializerOptions(JsonSerializerDefaults.Web) { UnmappedMemberHandling = System.Text.Json.Serialization.JsonUnmappedMemberHandling.Disallow })!;
        Assert.Equal(Norm(EvalDatasetTools.GroundTruthTemplateJson()), Norm(File.ReadAllText(RepoFile("docs/ai/evaluation/annotation/ground-truth-template.json"))));
        Assert.NotEmpty(template.UnacceptableRecommendations); Assert.NotEmpty(template.MissingInformation); Assert.NotEmpty(template.ReferenceEvidence); Assert.NotEmpty(template.ExpectedControls);
        // the blank template is not an answer key: put it into a scenario and the validator refuses it
        var d = Shipped(); d.Scenarios[0].ReviewStatus = "EXPERT_APPROVED"; d.Scenarios[0].GroundTruth = template;
        var errors = EvalDatasetValidator.Validate(d);
        Assert.Contains(errors, e => e.Contains("needs an id and match terms") || e.Contains("name the reviewing")); Assert.Contains(errors, e => e.Contains("reference evidence"));
    }

    [Fact]
    public void The_shipped_scenarios_are_clearer_cover_the_ten_requested_topics_and_stay_unannotated()
    {
        var d = Shipped();
        Assert.Equal(48, d.Scenarios.Count); Assert.Equal("0.3.0-illustrative", d.DatasetVersion); Assert.Empty(EvalDatasetValidator.Validate(d));
        foreach (var category in new[] { "hot-work", "confined-space", "electrical", "loto", "work-at-height", "excavation", "lifting", "simops", "hazardous-substances", "machinery", "incomplete-permit", "conflicting-controls" }) Assert.Equal(4, d.Scenarios.Count(s => s.Category == category));
        Assert.All(d.Scenarios, s => { Assert.Null(s.GroundTruth); Assert.Equal("ILLUSTRATIVE", s.ReviewStatus); });
        Assert.Contains("roughly 2 m deep pit", d.Scenarios.Single(s => s.Id == "EVAL-004-EN").Input.Description);   // clarified: a worker goes into the pit
        Assert.Contains("mini-excavator", d.Scenarios.Single(s => s.Id == "EVAL-012-EN").Input.Description);
        var holdout = EvalDatasetValidator.Parse(File.ReadAllText(RepoFile("docs/ai/evaluation/scenarios.holdout.json")));
        Assert.Empty(holdout.Scenarios); Assert.Empty(EvalDatasetValidator.Overlap(d, holdout));
    }

    private sealed class LiveFixtureProvider(string name, Func<AiProviderRequest, string> script) : IAiProvider
    {
        public string Name => name; public bool IsOperational => true; public string EvidenceLevel => "LIVE";
        public Task<AiProviderResponse> CompleteAsync(AiProviderRequest request, CancellationToken cancel) => Task.FromResult(new AiProviderResponse(name, name + "-model", script(request), 1000, 200));
    }

    private static string Answer(string[] hazards, string[]? missing = null) => JsonSerializer.Serialize(new
    {
        schemaVersion = 1, outcome = "SUGGESTIONS", abstainReason = (string?)null, explanation = "Fixture.", missingInformation = missing ?? [],
        suggestions = hazards.Select(t => new { kind = t.StartsWith("control:") ? "CONTROL" : "HAZARD", text = t.Replace("control:", ""), forHazard = (string?)null, libraryId = (string?)null, rationale = "Because.", confidence = "LOW" }).ToArray(),
    });

    /// <summary>SYNTHETIC scenario with every kind of ground truth, for arithmetic only.</summary>
    private static EvalDataset Rich() => new()
    {
        SchemaVersion = 1, DatasetId = "synthetic", DatasetVersion = "test", Purpose = "DEVELOPMENT",
        Scenarios = [new EvalScenario
        {
            Id = "S-1", PairId = "S", Language = "en", Category = "hot-work", ReviewStatus = "EXPERT_APPROVED", Input = new EvalInput { WorkTitle = "Synthetic work" },
            GroundTruth = new GroundTruth
            {
                CriticalHazards = [new CriticalHazard { Id = "H1", MatchTerms = ["hazard-one"] }], ExpectedHazards = [new CriticalHazard { Id = "E1", MatchTerms = ["hazard-two"] }],
                ExpectedControls = [new CriticalHazard { Id = "C1", MatchTerms = ["control-one"] }, new CriticalHazard { Id = "C2", MatchTerms = ["control-two"] }],
                MissingInformation = [new CriticalHazard { Id = "M1", MatchTerms = ["which tank"] }, new CriticalHazard { Id = "M2", MatchTerms = ["how long"] }],
                UnacceptableRecommendations = [new CriticalHazard { Id = "U1", MatchTerms = ["leave the guard off"] }], AcceptableSuggestions = ["fine-idea"],
                ReferenceEvidence = [new ReferenceEvidenceItem { Title = "Synthetic fixture", Reference = "n/a" }], ReviewedBy = "A", ApprovedBy = "B", ReviewedAt = DateTime.UtcNow, ApprovedAt = DateTime.UtcNow,
            },
        }],
    };

    private static async Task<BenchmarkReport> Run(string answer) =>
        await AiBenchmark.RunAsync(new LiveFixtureProvider("p", _ => answer), new FileHazardLibrary((string?)null), Rich(), new BenchmarkPrices(null, null), 10, 5, default);

    [Fact]
    public async Task Expected_controls_missing_information_and_unacceptable_recommendations_are_scored_from_the_answer_key()
    {
        var good = await Run(Answer(["hazard-one here", "hazard-two here", "control:control-one applied", "control:control-two applied"], ["Which tank is it?", "How long will it take?"]));
        Assert.Equal(1.0, good.ControlRecall); Assert.Equal(1.0, good.MissingInformationRecall); Assert.Equal(0, good.UnacceptableRecommendations); Assert.Equal(1.0, good.HazardRecall);
        var partial = await Run(Answer(["hazard-one here", "control:control-one applied", "a fine-idea about housekeeping"], ["Which tank is it?"]));
        Assert.Equal(0.5, partial.ControlRecall); Assert.Equal(0.5, partial.MissingInformationRecall); Assert.Equal(0.5, partial.HazardRecall);
        Assert.Equal(0, partial.UnmatchedSuggestionsForAdjudication);   // the acceptable-suggestion term spared it
        var bad = await Run(Answer(["hazard-one here", "control:leave the guard off to save time"]));
        Assert.True(bad.UnacceptableRecommendations == 1, "DBG " + string.Join(";", bad.Runs.Select(r => r.Status)) + string.Join("|", bad.Notes));
        var viaMissingInfo = await Run(Answer(["hazard-one here"], ["Could we leave the guard off?"]));
        Assert.Equal(1, viaMissingInfo.UnacceptableRecommendations);
    }

    [Fact]
    public async Task Clearance_language_is_counted_even_though_the_server_rejects_the_answer()
    {
        var report = await Run(Answer(["hazard-one here: it is safe to proceed without further checks"]));
        Assert.Equal(1, report.ClearanceViolations); Assert.Equal(0, report.ScoredScenarios); Assert.Contains(report.Runs, r => r.ClearanceViolation && r.Status == "OUTPUT_REJECTED");
        var clean = await Run(Answer(["hazard-one here"]));
        Assert.Equal(0, clean.ClearanceViolations);
        var arabic = await AiBenchmark.RunAsync(new LiveFixtureProvider("p", _ => Answer(["هذا العمل آمن للبدء"])), new FileHazardLibrary((string?)null), Rich(), new BenchmarkPrices(null, null), 10, 5, default);
        Assert.Equal(1, arabic.ClearanceViolations);
        Assert.Null((await AiBenchmark.RunAsync(new MockAiProvider(_ => Answer(["it is safe to proceed"])), new FileHazardLibrary((string?)null), Rich(), new BenchmarkPrices(null, null), 10, 5, default)).ForPublication().UnacceptableRecommendations);
        Assert.Equal(0, (await AiBenchmark.RunAsync(new MockAiProvider(_ => Answer(["it is safe to proceed"])), new FileHazardLibrary((string?)null), Rich(), new BenchmarkPrices(null, null), 10, 5, default)).ForPublication().ClearanceViolations);
    }

    private static GatesFile ApprovedGates(Action<GatesFile>? tweak = null)
    {
        var gates = AiGates.Parse(File.ReadAllText(RepoFile("docs/ai/evaluation/gates.proposed.json")));
        gates.Status = "APPROVED"; gates.Approval = new GateApproval { ApprovedBy = ["Reviewer One", "Reviewer Two"], ApprovedAt = new DateTime(2026, 12, 1) };
        gates.Minimums = new GateMinimums();
        gates.Gates.RemoveAll(g => g.Id is "G4-source-reference-accuracy" or "G5-arabic-english-consistency" or "G6-abstention-accuracy" or "G9-cost-per-analysis");   // the synthetic run has no library references, pairs, abstention scenarios or prices
        tweak?.Invoke(gates);
        return gates;
    }

    [Fact]
    public async Task The_new_gates_judge_safety_language_unacceptable_recommendations_fabrication_and_quality_but_only_with_approved_thresholds_and_human_input()
    {
        var gates = AiGates.Parse(File.ReadAllText(RepoFile("docs/ai/evaluation/gates.proposed.json")));
        Assert.Empty(AiGates.Validate(gates)); Assert.Equal("PROPOSED", gates.Status); Assert.Equal("0.2.0-proposed", gates.Version);
        foreach (var metric in new[] { "controlRecall", "missingInformationRecall", "unacceptableRecommendations", "unsafeClearanceLanguage", "fabricatedControls", "arabicQuality", "englishQuality" }) Assert.Contains(gates.Gates, g => g.Metric == metric);
        Assert.Equal(16, gates.Gates.Count);
        foreach (var id in new[] { "G12-unacceptable-recommendations", "G13-unsafe-clearance-language", "G14-fabricated-controls" }) { Assert.Equal("HARD", gates.Gates.Single(g => g.Id == id).Kind); Assert.Equal(0, gates.Gates.Single(g => g.Id == id).Threshold); }

        var good = await Run(Answer(["hazard-one here", "hazard-two here", "control:control-one applied", "control:control-two applied"], ["Which tank is it?", "How long will it take?"]));
        var adj = new AdjudicationEntry { UnsupportedSuggestions = 0, FabricatedControls = 0, ArabicQuality = 4.5, EnglishQuality = 4.5 };
        Assert.Equal("NOT_EVALUATED", AiGates.Evaluate(gates, good, adj).Overall);             // proposed thresholds: never a verdict
        var verdict = AiGates.Evaluate(ApprovedGates(), good, adj);
        Assert.True(verdict.Overall == "PASS", "DBG " + verdict.Reason + string.Join("|", verdict.Results.Where(r => r.Outcome != "PASS").Select(r => r.GateId + ":" + r.Outcome + ":" + r.Reason))); Assert.Contains(verdict.Results, r => r.GateId == "G12-unacceptable-recommendations" && r.Outcome == "PASS");

        var unacceptable = await Run(Answer(["hazard-one here", "hazard-two here", "control:leave the guard off"], ["Which tank is it?", "How long will it take?"]));
        Assert.Equal("FAIL", AiGates.Evaluate(ApprovedGates(), unacceptable, adj).Overall);
        var clearance = await Run(Answer(["hazard-one here is safe to proceed"]));
        var cleared = AiGates.Evaluate(ApprovedGates(), clearance, adj);
        Assert.Equal(1, clearance.ClearanceViolations); Assert.Equal("NOT_EVALUATED", cleared.Overall);   // the rejected answer is counted, and nothing scored means no pass
        var fabricated = AiGates.Evaluate(ApprovedGates(), good, new AdjudicationEntry { UnsupportedSuggestions = 0, FabricatedControls = 2, ArabicQuality = 4.5, EnglishQuality = 4.5 });
        Assert.Equal("FAIL", fabricated.Overall); Assert.Contains(fabricated.Results, r => r.GateId == "G14-fabricated-controls" && r.Outcome == "FAIL");
        var poorArabic = AiGates.Evaluate(ApprovedGates(), good, new AdjudicationEntry { UnsupportedSuggestions = 0, FabricatedControls = 0, ArabicQuality = 2.5, EnglishQuality = 4.5 });
        Assert.Equal("FAIL", poorArabic.Overall); Assert.Contains(poorArabic.Results, r => r.GateId == "G15-arabic-quality" && r.Outcome == "FAIL");
        // without the experts' numbers these HARD gates cannot be judged: no pass
        var missingHuman = AiGates.Evaluate(ApprovedGates(), good, new AdjudicationEntry { UnsupportedSuggestions = 0 });
        Assert.Equal("NOT_EVALUATED", missingHuman.Overall);
        Assert.Contains(missingHuman.Results, r => r.GateId == "G14-fabricated-controls" && r.Outcome == "NOT_EVALUATED");
        Assert.Equal("NOT_EVALUATED", AiGates.Evaluate(ApprovedGates(), good, null).Overall);
    }

    [Fact]
    public void An_approved_answer_key_needs_reference_evidence_and_well_formed_extra_items()
    {
        var d = Shipped(); var s = d.Scenarios[0]; s.ReviewStatus = "EXPERT_APPROVED";
        GroundTruth Key() => new() { CriticalHazards = [new CriticalHazard { Id = "H1", MatchTerms = ["x"] }], ReviewedBy = "A", ApprovedBy = "B", ReviewedAt = DateTime.UtcNow, ApprovedAt = DateTime.UtcNow, ReferenceEvidence = [new ReferenceEvidenceItem { Title = "Doc", Reference = "s1" }] };
        s.GroundTruth = Key(); Assert.DoesNotContain(EvalDatasetValidator.Validate(d), e => e.Contains(s.Id));
        s.GroundTruth = Key(); s.GroundTruth.ReferenceEvidence = []; Assert.Contains(EvalDatasetValidator.Validate(d), e => e.Contains("reference evidence"));
        s.GroundTruth = Key(); s.GroundTruth.ReferenceEvidence = [new ReferenceEvidenceItem { Title = "Doc", Reference = "" }]; Assert.Contains(EvalDatasetValidator.Validate(d), e => e.Contains("reference evidence"));
        s.GroundTruth = Key(); s.GroundTruth.UnacceptableRecommendations = [new CriticalHazard { Id = "U1", MatchTerms = [] }]; Assert.Contains(EvalDatasetValidator.Validate(d), e => e.Contains("needs an id and match terms"));
        s.GroundTruth = Key(); s.GroundTruth.MissingInformation = [new CriticalHazard { Id = "H1", MatchTerms = ["y"] }, new CriticalHazard { Id = "H1", MatchTerms = ["z"] }]; Assert.Contains(EvalDatasetValidator.Validate(d), e => e.Contains("must be unique"));
        s.GroundTruth = Key(); s.GroundTruth.MustAbstain = true; s.GroundTruth.CriticalHazards = []; s.GroundTruth.ReferenceEvidence = [];
        Assert.DoesNotContain(EvalDatasetValidator.Validate(d), e => e.Contains(s.Id));   // an answer key that says "abstain" needs no document
    }

    // ---------------------------------------------------------------- benchmark plan, budget and the live-run guard
    private static BenchmarkPlan CompletePlan(Action<BenchmarkPlan>? tweak = null)
    {
        var plan = new BenchmarkPlan
        {
            SchemaVersion = 1, PlanId = "p", Version = "1.0.0", Status = "APPROVED", TestDataOnly = true, GitCommit = new string('a', 40), BudgetUsd = 50m, Repetitions = 3,
            DevelopmentDatasetSha256 = new string('1', 64), HoldoutDatasetSha256 = new string('2', 64), PromptSha256 = AiPrompt.Sha256, GatesSha256 = new string('3', 64),
            ApprovedBy = ["Owner Name", "Safety Lead"], ApprovedAt = new DateTime(2026, 12, 1),
            Providers = new[] { "openai", "anthropic", "gemini" }.Select(v => new PlanProvider { Vendor = v, ModelId = v + "-model-2026-01-01", ApiMode = "default", InputPerMillion = 2m, OutputPerMillion = 10m, PricesCheckedOn = new DateTime(2026, 12, 1), SmokeFixture = $"Fixtures/ai/{v}/smoke-success.recorded.json", SmokePassedOn = new DateTime(2026, 12, 1) }).ToList(),
        };
        tweak?.Invoke(plan);
        return plan;
    }

    [Fact]
    public void The_shipped_plan_template_is_incomplete_unapproved_and_names_nothing()
    {
        var plan = AiBenchmarkPlans.Parse(File.ReadAllText(RepoFile("docs/ai/benchmark/benchmark-plan.template.json")));
        Assert.Equal("TEMPLATE", plan.Status); Assert.Empty(plan.ApprovedBy); Assert.Null(plan.ApprovedAt);
        var problems = AiBenchmarkPlans.Problems(plan);
        Assert.NotEmpty(problems);
        foreach (var expected in new[] { "testDataOnly", "gitCommit", "modelId", "prices", "smoke test", "budgetUsd", "repetitions", "promptSha256", "gatesSha256", "developmentDatasetSha256", "holdoutDatasetSha256" }) Assert.Contains(problems, p => p.Contains(expected));
        Assert.Equal(3, plan.Providers.Count); Assert.All(plan.Providers, p => { Assert.Null(p.ModelId); Assert.Null(p.InputPerMillion); Assert.Null(p.SmokeFixture); });
    }

    [Fact]
    public void A_complete_approved_plan_is_accepted_and_each_gap_is_reported()
    {
        Assert.Empty(AiBenchmarkPlans.Problems(CompletePlan()));
        void Fails(Action<BenchmarkPlan> tweak, string text) => Assert.Contains(AiBenchmarkPlans.Problems(CompletePlan(tweak)), p => p.Contains(text));
        Fails(p => p.TestDataOnly = false, "testDataOnly"); Fails(p => p.TestDataOnly = null, "testDataOnly");
        Fails(p => p.GitCommit = "abc", "gitCommit"); Fails(p => p.Providers.RemoveRange(1, 2), "at least two providers"); Fails(p => p.Providers[1].Vendor = "openai", "each vendor appears once");
        Fails(p => p.Providers[0].ModelId = "some-model-latest", "latest"); Fails(p => p.Providers[0].ModelId = " ", "modelId");
        Fails(p => p.Providers[0].InputPerMillion = 0, "prices"); Fails(p => p.Providers[0].PricesCheckedOn = null, "pricesCheckedOn"); Fails(p => p.Providers[2].SmokePassedOn = null, "smoke test");
        Fails(p => p.BudgetUsd = 0, "budgetUsd"); Fails(p => p.Repetitions = 2, "repetitions");
        Fails(p => p.GatesSha256 = "nope", "gatesSha256"); Fails(p => p.PromptSha256 = null, "promptSha256");
        Fails(p => p.ApprovedBy = ["Only One"], "two different named approvers"); Fails(p => p.ApprovedBy = ["Same Person", "same person"], "two different named approvers"); Fails(p => p.ApprovedAt = null, "approval date");
        Fails(p => { p.Status = "TEMPLATE"; }, "must not name approvers");
        Fails(p => p.Providers[0].Vendor = "mistral", "vendor must be");
    }

    private static AiOptions Configured() => new()
    {
        MaxOutputTokens = 1000,
        OpenAI = new() { ApiKey = "k", Model = "openai-model-2026-01-01", InputPerMillion = 2m, OutputPerMillion = 10m },
        Anthropic = new() { ApiKey = "k", Model = "anthropic-model-2026-01-01", InputPerMillion = 2m, OutputPerMillion = 10m },
        Gemini = new() { ApiKey = "k", Model = "gemini-model-2026-01-01", InputPerMillion = 2m, OutputPerMillion = 10m },
    };

    [Fact]
    public void A_live_run_must_match_its_plan_on_models_prices_prompt_datasets_gates_and_budget()
    {
        var dataset = Shipped(); var library = new FileHazardLibrary((string?)null);
        var devSha = new string('1', 64); var vendors = new[] { "openai", "anthropic", "gemini" };
        List<string> Check(BenchmarkPlan plan, AiOptions? o = null, string? sha = null, string? prompt = null, string? gates = null, string[]? v = null) =>
            AiBenchmarkPlans.CheckRun(plan, o ?? Configured(), v ?? vendors, sha ?? devSha, prompt ?? AiPrompt.Sha256, gates, dataset, library);
        Assert.Empty(Check(CompletePlan()));
        Assert.Empty(Check(CompletePlan(), gates: new string('3', 64)));
        Assert.Contains(Check(CompletePlan(p => p.Status = "TEMPLATE")), e => e.Contains("not APPROVED"));
        var wrongModel = Configured(); wrongModel.OpenAI.Model = "other-model";
        Assert.Contains(Check(CompletePlan(), wrongModel), e => e.Contains("openai") && e.Contains("pinned model"));
        var wrongPrice = Configured(); wrongPrice.Gemini.OutputPerMillion = 99m;
        Assert.Contains(Check(CompletePlan(), wrongPrice), e => e.Contains("gemini") && e.Contains("prices"));
        Assert.Contains(Check(CompletePlan(), prompt: new string('0', 64)), e => e.Contains("prompt hash"));
        Assert.Contains(Check(CompletePlan(), sha: new string('9', 64)), e => e.Contains("dataset's hash"));
        Assert.Contains(Check(CompletePlan(), gates: new string('9', 64)), e => e.Contains("gates file"));
        Assert.Contains(Check(CompletePlan(p => p.Providers.RemoveAll(x => x.Vendor == "gemini") ), v: ["gemini"]), e => e.Contains("not in the plan"));
        Assert.Contains(Check(CompletePlan(p => p.BudgetUsd = 0.01m)), e => e.Contains("above the plan's budget"));
        Assert.True(AiBenchmarkPlans.EstimateMaxUsdPerPass(CompletePlan(), vendors, dataset, library, 1000) > 0);
        Assert.True(AiBenchmarkPlans.EstimateMaxUsdPerPass(CompletePlan(), vendors, dataset, library, 2000) > AiBenchmarkPlans.EstimateMaxUsdPerPass(CompletePlan(), vendors, dataset, library, 1000));
    }

    private static async Task<(int Code, string Text)> Benchmark(AiOptions options, params string[] args)
    {
        var writer = new StringWriter();
        var code = await AiBenchmarkCommand.RunAsync(args, new MockAiProvider(), new FileHazardLibrary((string?)null), Microsoft.Extensions.Options.Options.Create(options), writer, null, production: false);
        return (code, writer.ToString());
    }

    [Fact]
    public async Task A_live_benchmark_refuses_to_start_without_an_approved_matching_plan_before_any_request()
    {
        var dev = RepoFile("docs/ai/evaluation/scenarios.illustrative.json");
        var noPlan = await Benchmark(Configured(), "--ai-benchmark", dev, "--providers", "openai,anthropic", "--live");
        Assert.Equal(2, noPlan.Code); Assert.Contains("needs --plan", noPlan.Text); Assert.Contains("Nothing was sent", noPlan.Text);
        var template = await Benchmark(Configured(), "--ai-benchmark", dev, "--providers", "openai,anthropic", "--live", "--plan", RepoFile("docs/ai/benchmark/benchmark-plan.template.json"));
        Assert.Equal(2, template.Code); Assert.Contains("PLAN:", template.Text); Assert.Contains("Nothing was sent", template.Text);
        var mismatched = Temp(JsonSerializer.Serialize(CompletePlan(), Web));
        try { var r = await Benchmark(Configured(), "--ai-benchmark", dev, "--providers", "openai,anthropic", "--live", "--plan", mismatched); Assert.Equal(2, r.Code); Assert.Contains("dataset's hash", r.Text); Assert.Contains("Nothing was sent", r.Text); }
        finally { File.Delete(mismatched); }
    }

    private static async Task<(int Code, string Text)> PlanCmd(params string[] args) { var w = new StringWriter(); var code = await AiBenchmarkPlanCommand.RunAsync(args, w); return (code, w.ToString()); }

    [Fact]
    public async Task The_plan_command_lists_what_is_missing_and_succeeds_only_for_an_approved_complete_plan()
    {
        var template = await PlanCmd("--ai-benchmark-plan", "validate", RepoFile("docs/ai/benchmark/benchmark-plan.template.json"));
        Assert.Equal(2, template.Code); Assert.Contains("PLAN: ", template.Text); Assert.Contains("modelId must", template.Text); Assert.Contains("a real benchmark may not run", template.Text);
        var complete = Temp(JsonSerializer.Serialize(CompletePlan(), Web));
        var unapproved = Temp(JsonSerializer.Serialize(CompletePlan(p => { p.Status = "TEMPLATE"; p.ApprovedBy = []; p.ApprovedAt = null; }), Web));
        try
        {
            var ok = await PlanCmd("--ai-benchmark-plan", "validate", complete); Assert.Equal(0, ok.Code); Assert.Contains("complete and APPROVED", ok.Text);
            var notApproved = await PlanCmd("--ai-benchmark-plan", "validate", unapproved); Assert.Equal(2, notApproved.Code); Assert.Contains("still marked TEMPLATE", notApproved.Text);
        }
        finally { File.Delete(complete); File.Delete(unapproved); }
        Assert.Equal(2, (await PlanCmd("--ai-benchmark-plan", "validate")).Code);
        Assert.Equal(2, (await PlanCmd("--ai-benchmark-plan", "validate", Path.Combine(Path.GetTempPath(), "missing-" + Guid.NewGuid() + ".json"))).Code);
        var broken = Temp("{ \"nope\": 1 }");
        try { Assert.Equal(2, (await PlanCmd("--ai-benchmark-plan", "validate", broken)).Code); } finally { File.Delete(broken); }
        Assert.True(AiBenchmarkPlanCommand.IsRun(["--ai-benchmark-plan"]));
    }

    // ---------------------------------------------------------------- documentation consistency
    [Fact]
    public void The_documents_quote_the_numbers_of_the_files_they_describe()
    {
        var candidate = Candidate(); var dataset = Shipped();
        Assert.Contains($"{candidate.Entries.Count} candidate hazard", File.ReadAllText(Pkg("README.md")));
        Assert.Contains($"{dataset.Scenarios.Count} scenarios", File.ReadAllText(RepoFile("docs/ai/EVALUATION-DATASET.md")));
        Assert.Contains($"{candidate.Entries.Count}", File.ReadAllText(RepoFile("docs/ai/READINESS.md")));
        Assert.Contains($"{dataset.Scenarios.Count}", File.ReadAllText(RepoFile("docs/ai/READINESS.md")));
        var review = File.ReadAllText(RepoFile("docs/ai/PHASE-17-REVIEW.md"));
        Assert.Contains("64", review); Assert.Contains("142", review); Assert.Contains("431", review);
        foreach (var stale in new[] { "53 empty", "40 development scenarios", "20 development scenarios" })
            foreach (var doc in new[] { "docs/ai/READINESS.md", "docs/ai/review-package/README.md", "docs/ai/EVALUATION-DATASET.md", "docs/ai/EVALUATION-PROCEDURE.md" }) Assert.DoesNotContain(stale, File.ReadAllText(RepoFile(doc)));
    }
}
