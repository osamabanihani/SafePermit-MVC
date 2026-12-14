using System.Diagnostics;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Logging.Console;

namespace SafePermit.Web.Security;

/// <summary>
/// One JSON object per log line (time, level, category, event, message, exception type, trace id) with secrets and personal data masked before anything is
/// written: connection-string passwords, API keys and webhook secrets, bearer tokens, cookie values, token-like query parameters and email addresses.
/// Stack traces are not written to the console at all; the trace id ties a line to the error shown to the user.
/// </summary>
public sealed class RedactingJsonFormatter() : ConsoleFormatter(Name)
{
    public new const string Name = "safepermit-json";

    private static readonly (Regex Pattern, string Replacement)[] Rules =
    [
        (new Regex(@"(?i)\b(password|pwd|user id|uid|secret|signingkey|clientsecret)\s*=\s*[^;,""\s]+", RegexOptions.Compiled), "$1=[redacted]"),
        (new Regex(@"(?i)""(password|currentPassword|newPassword|secret|clientSecret|signingKey|token)""\s*:\s*""[^""]*""", RegexOptions.Compiled), "\"$1\":\"[redacted]\""),
        (new Regex(@"\b(sk|rk|pk)_(live|test)_[A-Za-z0-9]+", RegexOptions.Compiled), "[redacted-key]"),
        (new Regex(@"\bwhsec_[A-Za-z0-9]+", RegexOptions.Compiled), "[redacted-secret]"),
        (new Regex(@"(?i)\bbearer\s+[A-Za-z0-9._~+/=-]+", RegexOptions.Compiled), "Bearer [redacted]"),
        (new Regex(@"\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]*", RegexOptions.Compiled), "[redacted-jwt]"),
        (new Regex(@"(?i)\b(safepermit\.[a-z]+|safepermit_[a-z]+)=[^;\s""]+", RegexOptions.Compiled), "$1=[redacted]"),
        (new Regex(@"(?i)([?&](t|token|code|key|password|secret|sig|signature)=)[^&\s""]+", RegexOptions.Compiled), "$1[redacted]"),
        (new Regex(@"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", RegexOptions.Compiled), "[email]"),
    ];

    public static string Redact(string? text)
    {
        if (string.IsNullOrEmpty(text)) return text ?? "";
        foreach (var (pattern, replacement) in Rules) text = pattern.Replace(text, replacement);
        return text;
    }

    public override void Write<TState>(in LogEntry<TState> entry, IExternalScopeProvider? scopeProvider, TextWriter writer)
    {
        var message = entry.Formatter?.Invoke(entry.State, entry.Exception);
        if (message is null && entry.Exception is null) return;
        var line = JsonSerializer.Serialize(new
        {
            time = DateTime.UtcNow.ToString("yyyy-MM-dd'T'HH:mm:ss.fff'Z'"),
            level = entry.LogLevel.ToString(),
            category = entry.Category,
            eventId = entry.EventId.Id,
            message = Redact(message),
            exception = entry.Exception is null ? null : entry.Exception.GetType().Name + ": " + Redact(entry.Exception.Message.Split('\n')[0]),
            traceId = Activity.Current?.TraceId.ToString(),
        });
        writer.WriteLine(line);
    }
}
