using System.Text;
using System.Text.Json;
using SafePermit.Web.Controllers;

namespace SafePermit.Web.Security;

/// <summary>
/// A readable (non-HttpOnly) cookie with the DISPLAY identity (name, email, role labels, workspaces) so the static pages can show who is
/// signed in and which workspace to open without waiting for a request. It carries no secret and decides nothing: access is decided by the
/// HttpOnly session cookie and the live database.
/// </summary>
public static class IdentityCookie
{
    public const string Name = "safepermit_identity";

    public static void Write(HttpResponse response, MeResponse me)
    {
        var json = JsonSerializer.Serialize(new
        {
            id = me.Id,
            fullName = me.FullName,
            email = me.Email,
            mustChangePassword = me.MustChangePassword,
            roles = me.Roles.Select(r => r.Label),
            workspaces = me.Workspaces,
        }, new JsonSerializerOptions(JsonSerializerDefaults.Web));
        var value = Convert.ToBase64String(Encoding.UTF8.GetBytes(json)).Replace('+', '-').Replace('/', '_').TrimEnd('=');
        response.Cookies.Append(Name, value, Options(response.HttpContext));
    }

    public static void Clear(HttpResponse response) => response.Cookies.Delete(Name, Options(response.HttpContext));

    private static CookieOptions Options(HttpContext context) => new()
    {
        Path = "/",
        HttpOnly = false,
        SameSite = SameSiteMode.Lax,
        Secure = context.Request.IsHttps,
    };
}
