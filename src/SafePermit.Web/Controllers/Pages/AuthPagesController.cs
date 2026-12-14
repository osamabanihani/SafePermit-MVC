using Microsoft.AspNetCore.Mvc;

namespace SafePermit.Web.Controllers.Pages;

public sealed class AuthPagesController : PageControllerBase
{
    [AcceptVerbs("GET", "HEAD", Route = "/auth/login/")]
    [AcceptVerbs("GET", "HEAD", Route = "/auth/login/index.html")]
    public IActionResult Login() => Page("auth/login/index");

    [AcceptVerbs("GET", "HEAD", Route = "/auth/reset-password/")]
    [AcceptVerbs("GET", "HEAD", Route = "/auth/reset-password/index.html")]
    public IActionResult ResetPassword() => Page("auth/reset-password/index");
}
