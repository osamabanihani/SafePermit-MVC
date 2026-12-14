using System.Text;
using System.Text.RegularExpressions;

namespace SafePermit.Web.Security;

/// <summary>
/// Release A demonstration disclosure. Off by default. It is switched on only by server configuration (Demo:Enabled together with Demo:ReleaseReference,
/// the identifier of the approved demo configuration) and is read once at start-up; nothing in the browser can turn it on or off, and it is independent of
/// Auth:Mode and of the safepermit_mode cookie. When it is on, every HTML page the host serves carries the same bilingual notice, placed in the markup by
/// the server so it is present even when scripts fail. It changes no authorization, permit lifecycle or safety rule.
/// </summary>
public sealed record DemoDisclosureSettings(bool Enabled, string? ReleaseReference, string? Problem)
{
    public static DemoDisclosureSettings From(IConfiguration configuration)
    {
        var raw = configuration["Demo:Enabled"]?.Trim();
        var reference = configuration["Demo:ReleaseReference"]?.Trim();
        if (string.IsNullOrEmpty(raw)) return new(false, reference, null);
        if (!bool.TryParse(raw, out var enabled)) return new(false, reference, "Demo:Enabled must be true or false.");
        if (enabled && string.IsNullOrEmpty(reference)) return new(true, null, "Demo:Enabled is true but Demo:ReleaseReference is empty. Set it to the identifier of the approved demonstration configuration.");
        return new(enabled, reference, null);
    }
}

public static class DemoDisclosure
{
    public const string LabelEn = "Demonstration — Not for Real Work Authorization";
    public const string BodyEn = "This is a demonstration environment for training and evaluation only, and it uses synthetic data. No permit, approval or verification result shown here authorizes starting or resuming real work.";
    public const string VerifyEn = "This verification result comes from a demonstration environment. Do not rely on it to start or resume real work.";
    public const string LabelAr = "عرض تجريبي — غير مخصص لتصاريح العمل الفعلية";
    public const string BodyAr = "هذه بيئة عرض تجريبي مخصّصة للتدريب والتقييم فقط، وتستخدم بيانات اصطناعية. لا يُعدّ أي تصريح أو موافقة أو نتيجة تحقق معروضة هنا إذنًا لبدء عمل فعلي أو استئنافه.";
    public const string VerifyAr = "نتيجة التحقق هذه صادرة عن بيئة عرض تجريبي. لا تعتمد عليها لبدء عمل فعلي أو استئنافه.";

    private const string Stylesheet = "<link rel=\"stylesheet\" href=\"/shared/css/demo-disclosure.css\">";
    private static readonly Regex Body = new("<body\\b[^>]*>", RegexOptions.IgnoreCase | RegexOptions.Compiled);
    private static readonly Regex HeadEnd = new("</head\\s*>", RegexOptions.IgnoreCase | RegexOptions.Compiled);

    /// <summary>The notice. No link, button or script: it cannot take focus, and it is not a dialog or a live region.</summary>
    public static string Fragment(bool verification) =>
        "<aside class=\"sp-demo-disclosure\" role=\"region\" aria-labelledby=\"sp-demo-disclosure-en sp-demo-disclosure-ar\" data-sp-demo-disclosure data-i18n-ignore>" +
        $"<p lang=\"en\" dir=\"ltr\"><strong id=\"sp-demo-disclosure-en\">{LabelEn}</strong> <span>{BodyEn}{(verification ? " " + VerifyEn : "")}</span></p>" +
        $"<p lang=\"ar\" dir=\"rtl\"><strong id=\"sp-demo-disclosure-ar\">{LabelAr}</strong> <span>{BodyAr}{(verification ? " " + VerifyAr : "")}</span></p>" +
        "</aside>";

    /// <summary>The page file a request path stands for, or null when the request is not for a page (scripts, styles, images, the API, shared page fragments).</summary>
    public static string? PageFile(string path)
    {
        if (path.StartsWith("/api", StringComparison.OrdinalIgnoreCase) || path.StartsWith("/shared/", StringComparison.OrdinalIgnoreCase) || path.StartsWith("/assets/", StringComparison.OrdinalIgnoreCase)) return null;
        if (path.EndsWith('/')) return path + "index.html";
        return path.EndsWith(".html", StringComparison.OrdinalIgnoreCase) ? path : null;
    }

    /// <summary>Adds the stylesheet and the notice to a page. A document without a body tag is returned unchanged.</summary>
    public static string Apply(string html, bool verification)
    {
        var body = Body.Match(html);
        if (!body.Success || html.Contains("data-sp-demo-disclosure", StringComparison.Ordinal)) return html;
        var at = body.Index + body.Length;
        html = html[..at] + Fragment(verification) + html[at..];
        var head = HeadEnd.Match(html);
        return head.Success && head.Index < at ? html[..head.Index] + Stylesheet + html[head.Index..] : html;
    }

    /// <summary>Registered only when the demonstration setting is on, after the workspace guard: a page that would be refused is still refused.</summary>
    public static IApplicationBuilder UseDemoDisclosure(this IApplicationBuilder app, IWebHostEnvironment environment) => app.Use(async (context, next) =>
    {
        var request = context.Request;
        var file = HttpMethods.IsGet(request.Method) || HttpMethods.IsHead(request.Method) ? PageFile(request.Path.Value ?? "/") : null;
        var info = file is null ? null : environment.WebRootFileProvider.GetFileInfo(file);
        if (info is null || !info.Exists || info.IsDirectory) { await next(); return; }

        string html;
        await using (var stream = info.CreateReadStream())
        using (var reader = new StreamReader(stream, Encoding.UTF8))
            html = await reader.ReadToEndAsync(context.RequestAborted);
        var bytes = new UTF8Encoding(false).GetBytes(Apply(html, request.Path.StartsWithSegments("/permit-verify")));

        context.Response.ContentType = "text/html; charset=utf-8";
        context.Response.ContentLength = bytes.Length;
        context.Response.Headers.CacheControl = "no-store"; // never let a cached copy outlive the setting
        if (HttpMethods.IsGet(request.Method)) await context.Response.Body.WriteAsync(bytes, context.RequestAborted);
    });
}
