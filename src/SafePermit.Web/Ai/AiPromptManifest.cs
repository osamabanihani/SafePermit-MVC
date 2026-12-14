using System.Text.Json;

namespace SafePermit.Web.Ai;

public sealed class PromptManifest
{
    public string Version { get; set; } = "";
    /// <summary>DEVELOPMENT (the prompt may still change) or FROZEN (nothing may change until a new version; required before any hold-out evaluation).</summary>
    public string Status { get; set; } = "DEVELOPMENT";
    public string Sha256 { get; set; } = "";
    public string? FrozenBy { get; set; }
    public DateTime? FrozenAt { get; set; }
    public string? Notes { get; set; }
}

/// <summary>
/// The record of what the model is told. <see cref="AiPrompt.Sha256"/> covers the system prompt and the answer schema; the manifest in docs/ai/prompts holds the hash of the version under evaluation.
/// Tests require the two to agree, so no prompt or schema edit can slip in unnoticed, and a hold-out run requires FROZEN.
/// </summary>
public static class AiPromptManifest
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { UnmappedMemberHandling = System.Text.Json.Serialization.JsonUnmappedMemberHandling.Disallow };
    public static PromptManifest Parse(string json) => JsonSerializer.Deserialize<PromptManifest>(json, Json) ?? throw new JsonException("empty");

    /// <summary>Why the manifest does not match the code, or null.</summary>
    public static string? CheckMatches(PromptManifest m)
    {
        if (m.Version != AiPrompt.Version) return $"the manifest is for version '{m.Version}' but the code is '{AiPrompt.Version}'.";
        if (!string.Equals(m.Sha256, AiPrompt.Sha256, StringComparison.OrdinalIgnoreCase)) return "the prompt or schema changed since the manifest was written; bump the version, update the manifest and re-evaluate.";
        if (m.Status is not ("DEVELOPMENT" or "FROZEN")) return "status must be DEVELOPMENT or FROZEN.";
        if (m.Status == "FROZEN" && (string.IsNullOrWhiteSpace(m.FrozenBy) || m.FrozenAt is null)) return "a FROZEN manifest names who froze it and when.";
        return null;
    }

    public static string? CheckFrozen(string json)
    {
        try
        {
            var m = Parse(json);
            return CheckMatches(m) ?? (m.Status == "FROZEN" ? null : "the prompt is not FROZEN; freeze it (and record who and when) before the hold-out run.");
        }
        catch (JsonException ex) { return "the manifest is not valid: " + ex.Message; }
    }
}
