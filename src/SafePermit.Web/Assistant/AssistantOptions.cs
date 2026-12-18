namespace SafePermit.Web.Assistant;

/// <summary>
/// Settings of the usage assistant (section "Assistant"). Off by default. It is separate from the safety AI ("Ai"): switching one on never
/// switches on the other. The model is a local Ollama, so questions and records never leave this machine.
/// </summary>
public sealed class AssistantOptions
{
    public bool Enabled { get; set; }
    public string OllamaUrl { get; set; } = "http://127.0.0.1:11434";
    public string Model { get; set; } = "qwen2.5:7b";
    public int TimeoutSeconds { get; set; } = 120;
    public int ContextTokens { get; set; } = 8192;
    public int RequestsPerMinute { get; set; } = 10;

    /// <summary>Only an Ollama on this machine is accepted: a remote address would send company records elsewhere.</summary>
    public static bool IsLocal(string? url) =>
        Uri.TryCreate(url, UriKind.Absolute, out var uri) && uri.Scheme is "http" or "https" && uri.IsLoopback && uri.UserInfo.Length == 0;
}
