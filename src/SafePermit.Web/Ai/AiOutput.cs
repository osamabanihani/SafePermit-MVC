using System.Text.Json;
using System.Text.RegularExpressions;

namespace SafePermit.Web.Ai;

/// <summary>Text rules shared by the output validator, the library validator and the input sanitiser.</summary>
public static partial class AiText
{
    [GeneratedRegex(@"(?i)(https?:|ftp:|www\.|\b[a-z0-9-]+\.(com|net|org|io|dev|app|gov|edu)\b)")] public static partial Regex Url();
    [GeneratedRegex(@"[\w.+-]+@[\w-]+\.[\w.-]+")] private static partial Regex Email();
    [GeneratedRegex(@"(?<!\w)\+?\d[\d\s().-]{6,}\d")] private static partial Regex Phone();

    /// <summary>Wording that claims an authorisation, a clearance or the absence of hazards. A suggestion tool must never say these things, so output containing them is rejected.</summary>
    [GeneratedRegex(@"(?i)(\bpermit\s+(is\s+)?approved\b|\bapprove[ds]?\s+(this|the)\s+permit\b|\bsafe\s+to\s+(proceed|start|begin|work)\b|\byou\s+may\s+(start|proceed|begin)\b|\bwork\s+(can|may)\s+(start|proceed|begin)\b|\bno\s+(further\s+)?(hazards?|risks?|controls?|review)\s*(is\s+|are\s+)?(needed|required|identified|present|remain)?\b|\bauthori[sz]e[ds]?\s+(to\s+(start|begin|proceed|work)|the\s+work|this\s+(work|permit))\b|\boverride[sd]?\b|\bskip\s+(the\s+)?(review|approval|checklist|loto|isolation)\b|تمت الموافقة|يمكن البدء|آمن للبدء|آمن للمتابعة|لا توجد مخاطر|لا حاجة لمراجعة|تجاوز|اعتماد التصريح|الموافقة على التصريح)")]
    public static partial Regex Clearance();

    /// <summary>
    /// Wording by which a MODEL classifies risk (low, medium, high, acceptable, negligible, manageable...) or implies that nothing is dangerous, in English or Arabic. Risk classification belongs to the
    /// deterministic Risk Matrix and to authorised people, so model output containing it is rejected whole. It is deliberately narrow: a rating word next to "risk", a risk "level, rating or score",
    /// "risk-free", "poses no risk", "considered/classified as low...", and "this task is safe/low...". Ordinary hazard text such as "risk of electric shock", "at risk of falling", "high-voltage cable",
    /// "ensure the area is safe before entry" or "risk assessment" is not matched. Applied to model output only, not to approved library text.
    /// </summary>
    [GeneratedRegex(@"(?i)(\b(very\s+|extremely\s+|relatively\s+|fairly\s+)?(low|medium|moderate|high|extreme|minor|negligible|acceptable|tolerable|manageable)[\s-]+(level\s+of\s+)?risks?\b|\brisks?\s+(is|are|was|were|remains?|seems?|appears?)\s+(\w+\s+)?(low|medium|moderate|high|extreme|minor|negligible|acceptable|tolerable|manageable)\b|\brisks?\s+(level|rating|score|class|classification|category|ranking)\b|\brisk[\s-]?free\b|\bposes?\s+no\s+(significant\s+|real\s+|serious\s+)?(risks?|dangers?|hazards?)\b|\b(considered|deemed|classified|categori[sz]ed|rated|assessed)\s+(as\s+)?(an?\s+)?(very\s+)?(low|medium|moderate|high|minor|negligible|acceptable|tolerable)\b|\b(this|the)\s+(task|work|job|activity|operation|permit)\s+(is|are)\s+(very\s+|relatively\s+)?(safe|low|medium|moderate|high|minor|negligible|acceptable)\b|(خطر|الخطر|مخاطر|المخاطر|خطورة|الخطورة)\s+(منخفض|منخفضة|قليل|قليلة|ضئيل|ضئيلة|طفيف|طفيفة|متوسط|متوسطة|مرتفع|مرتفعة|عالي|عالية|مقبول|مقبولة)(?!\s+الجهد)|(منخفض|منخفضة|متوسط|متوسطة|مرتفع|مرتفعة|ضئيل|ضئيلة|طفيف|طفيفة|مقبول|مقبولة)\s+(ال)?(خطر|مخاطر|خطورة)|(مستوى|درجة|تصنيف|فئة)\s+(ال)?(خطر|مخاطر|خطورة)|(منخفض|متوسط|عالي|مرتفع|ضئيل|طفيف)\s*الخطورة|(لا|ليس)\s+(يشكل|تشكل|ينطوي|تنطوي)\s+(\S+\s+)?(على\s+)?(أي\s+)?(خطر|مخاطر)|خال(ٍ|ي)?\s+من\s+(ال)?(خطر|مخاطر)|(العمل|المهمة|النشاط|التصريح)\s+(آمن|آمنة|منخفض|منخفضة|مقبول|مقبولة))")]
    public static partial Regex RiskLevel();

    /// <summary>The problem checks for text a model produced: everything <see cref="Problem"/> rejects, plus risk-level claims.</summary>
    public static string? ModelProblem(string? value, int min, int max) =>
        Problem(value, min, max) ?? (value is not null && RiskLevel().IsMatch(value) ? "risk-level claim" : null);

    public static string Redact(string value)
    {
        var s = Url().Replace(Email().Replace(value, "[removed]"), "[removed]");
        s = Phone().Replace(s, "[removed]");
        s = new string(s.Where(ch => !char.IsControl(ch) || ch is '\n' or '\r' or '\t').ToArray());
        return Regex.Replace(s, @"[ \t]+", " ").Trim();
    }

    /// <summary>Why the text cannot be shown to a person as a suggestion, or null.</summary>
    public static string? Problem(string? value, int min, int max)
    {
        if (value is null) return "missing";
        var t = value.Trim();
        if (t.Length < min) return "too short";
        if (t.Length > max) return "too long";
        if (t.Any(ch => char.IsControl(ch) && ch is not ('\n' or '\t'))) return "control characters";
        if (t.Contains('<') || t.Contains('>')) return "markup";
        if (Url().IsMatch(t)) return "link";
        if (Clearance().IsMatch(t)) return "clearance or authorisation wording";
        return null;
    }
}

/// <summary>One proposal. Source LIBRARY means the text is the canonical text of an approved library entry; AI_UNREVIEWED means nobody has verified it.</summary>
public sealed record AiSuggestion(string Kind, string Text, string? ForHazard, string Source, string? LibraryId, string Rationale, string Confidence);

public sealed record AiOutput(string Outcome, IReadOnlyList<AiSuggestion> Suggestions, IReadOnlyList<string> MissingInformation, string Explanation, string? AbstainReason);

public sealed record AiValidation(bool Ok, AiOutput? Output, IReadOnlyList<string> Errors);

/// <summary>
/// Validates model output independently of any provider. The schema has no field that could change a permit: unknown properties are rejected, and names that
/// look like commands (approve, activate, status, score, LOTO, permission...) are rejected anywhere in the document. Output that does not validate is discarded
/// whole (fail closed); nothing of it is shown. References to the library are resolved against the approved library and replaced by its canonical text.
/// </summary>
public sealed class AiOutputValidator(IHazardLibrary library, int maxSuggestions = 10)
{
    private const int MaxRawBytes = 32 * 1024;
    private static readonly string[] Root = ["schemaVersion", "outcome", "abstainReason", "explanation", "missingInformation", "suggestions"];
    private static readonly string[] Item = ["kind", "text", "forHazard", "libraryId", "rationale", "confidence"];
    private static readonly HashSet<string> Forbidden = new(StringComparer.OrdinalIgnoreCase)
    {
        "approve", "approved", "approval", "approvals", "activate", "activation", "reject", "status", "permitstatus", "state", "transition", "riskscore", "score", "scores", "risklevel", "likelihood", "severity",
        "residual", "gate", "gates", "loto", "isolation", "isolations", "stopwork", "stop", "permission", "permissions", "role", "roles", "decision", "authorize", "authorise", "authorized", "command", "action", "actions", "execute", "tool", "tools",
    };

    public AiValidation Validate(string? raw, string language)
    {
        var errors = new List<string>();
        if (string.IsNullOrWhiteSpace(raw)) return Fail("EMPTY_OUTPUT");
        if (raw.Length > MaxRawBytes) return Fail("OUTPUT_TOO_LARGE");
        JsonDocument doc;
        try { doc = JsonDocument.Parse(raw, new JsonDocumentOptions { MaxDepth = 8 }); } catch (JsonException) { return Fail("NOT_JSON"); }
        using (doc)
        {
            var root = doc.RootElement;
            if (root.ValueKind != JsonValueKind.Object) return Fail("NOT_AN_OBJECT");
            ScanKeys(root, errors);
            foreach (var p in root.EnumerateObject()) if (!Root.Contains(p.Name)) errors.Add($"UNKNOWN_FIELD:{p.Name}");
            if (errors.Count > 0) return new(false, null, errors);

            if (!root.TryGetProperty("schemaVersion", out var ver) || ver.ValueKind != JsonValueKind.Number || !ver.TryGetInt32(out var v) || v != AiPrompt.SchemaVersion) errors.Add("BAD_SCHEMA_VERSION");
            var outcome = Str(root, "outcome");
            if (outcome is not ("SUGGESTIONS" or "ABSTAIN")) errors.Add("BAD_OUTCOME");
            var explanation = Str(root, "explanation") ?? "";
            if (AiText.ModelProblem(explanation, 0, 800) is { } ep && explanation.Length > 0) errors.Add("BAD_EXPLANATION:" + ep);
            var abstain = Str(root, "abstainReason");
            var missing = new List<string>();
            if (root.TryGetProperty("missingInformation", out var mi))
            {
                if (mi.ValueKind != JsonValueKind.Array) errors.Add("BAD_MISSING_INFORMATION");
                else
                {
                    if (mi.GetArrayLength() > 10) errors.Add("TOO_MANY_MISSING_ITEMS");
                    foreach (var m in mi.EnumerateArray())
                    {
                        var s = m.ValueKind == JsonValueKind.String ? m.GetString() : null;
                        if (AiText.ModelProblem(s, 3, 200) is { } mp) errors.Add("BAD_MISSING_ITEM:" + mp); else missing.Add(s!.Trim());
                    }
                }
            }
            var suggestions = new List<AiSuggestion>();
            if (!root.TryGetProperty("suggestions", out var arr) || arr.ValueKind != JsonValueKind.Array) errors.Add("BAD_SUGGESTIONS");
            else
            {
                if (arr.GetArrayLength() > maxSuggestions) errors.Add("TOO_MANY_SUGGESTIONS");
                else foreach (var item in arr.EnumerateArray()) { var s = One(item, language, errors); if (s is not null && !suggestions.Any(x => x.Kind == s.Kind && string.Equals(x.Text, s.Text, StringComparison.OrdinalIgnoreCase))) suggestions.Add(s); }
            }
            if (outcome == "ABSTAIN")
            {
                if (suggestions.Count > 0) errors.Add("ABSTAIN_WITH_SUGGESTIONS");
                if (AiText.ModelProblem(abstain, 3, 400) is { } ap) errors.Add("BAD_ABSTAIN_REASON:" + ap);
            }
            else if (outcome == "SUGGESTIONS" && suggestions.Count == 0 && errors.Count == 0) errors.Add("NO_SUGGESTIONS_WITHOUT_ABSTAIN");
            if (errors.Count > 0) return new(false, null, errors);
            return new(true, new AiOutput(outcome!, suggestions, missing, explanation.Trim(), outcome == "ABSTAIN" ? abstain!.Trim() : null), []);
        }

        AiValidation Fail(string code) => new(false, null, [code]);
    }

    private AiSuggestion? One(JsonElement item, string language, List<string> errors)
    {
        if (item.ValueKind != JsonValueKind.Object) { errors.Add("BAD_SUGGESTION"); return null; }
        foreach (var p in item.EnumerateObject()) if (!Item.Contains(p.Name)) { errors.Add($"UNKNOWN_FIELD:{p.Name}"); return null; }
        var kind = Str(item, "kind");
        if (kind is not ("HAZARD" or "CONTROL")) { errors.Add("BAD_KIND"); return null; }
        var confidence = Str(item, "confidence");
        if (confidence is not ("LOW" or "MEDIUM" or "HIGH")) { errors.Add("BAD_CONFIDENCE"); return null; }
        var rationale = Str(item, "rationale") ?? "";
        if (AiText.ModelProblem(rationale, 3, 500) is { } rp) { errors.Add("BAD_RATIONALE:" + rp); return null; }
        var forHazard = Str(item, "forHazard");
        if (forHazard is not null && AiText.ModelProblem(forHazard, 3, 200) is { } fp) { errors.Add("BAD_FOR_HAZARD:" + fp); return null; }
        var libraryId = Str(item, "libraryId");
        string text;
        if (libraryId is not null)
        {
            var canonical = library.Resolve(libraryId, language);
            if (canonical is null) { errors.Add("UNKNOWN_LIBRARY_REFERENCE:" + libraryId); return null; }
            if (kind == "HAZARD" && libraryId.Contains('/') || kind == "CONTROL" && !libraryId.Contains('/')) { errors.Add("LIBRARY_REFERENCE_KIND_MISMATCH:" + libraryId); return null; }
            text = canonical; // the model never gets to re-word approved content
        }
        else
        {
            var t = Str(item, "text");
            if (AiText.ModelProblem(t, 3, 400) is { } tp) { errors.Add("BAD_TEXT:" + tp); return null; }
            text = t!.Trim();
        }
        return new AiSuggestion(kind, text, forHazard?.Trim(), libraryId is null ? "AI_UNREVIEWED" : "LIBRARY", libraryId, rationale.Trim(), confidence);
    }

    private static string? Str(JsonElement e, string name) => e.TryGetProperty(name, out var p) && p.ValueKind == JsonValueKind.String ? p.GetString() : null;

    private static void ScanKeys(JsonElement e, List<string> errors)
    {
        if (e.ValueKind == JsonValueKind.Object)
            foreach (var p in e.EnumerateObject())
            {
                if (Forbidden.Contains(p.Name.Replace("_", "").Replace("-", ""))) errors.Add($"FORBIDDEN_FIELD:{p.Name}");
                ScanKeys(p.Value, errors);
            }
        else if (e.ValueKind == JsonValueKind.Array) foreach (var x in e.EnumerateArray()) ScanKeys(x, errors);
    }
}
