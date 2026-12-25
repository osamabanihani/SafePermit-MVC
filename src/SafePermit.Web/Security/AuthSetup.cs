using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Authorization.Policy;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.RateLimiting;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Security.Passkeys;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace SafePermit.Web.Security;

public static class AuthSetup
{
    public const string LoginRateLimit = "login";
    public const string ContactRateLimit = "contact";
    public const string VerifyRateLimit = "verify";
    public const string RecoveryRateLimit = "recovery";
    public const string MfaRateLimit = "mfa";

    public static IServiceCollection AddSafePermitAuth(this IServiceCollection services, IConfiguration configuration, IHostEnvironment environment)
    {
        // Identity (users + password hashes + lockout) on the existing tables. Roles are not Identity roles: grants live in user_roles / membership_roles.
        services.AddIdentityCore<User>(options =>
        {
            options.User.RequireUniqueEmail = true;
            options.Password.RequiredLength = 8;
            options.Password.RequireUppercase = true;
            options.Password.RequireDigit = true;
            options.Password.RequireLowercase = false;
            options.Password.RequireNonAlphanumeric = false;
            options.Lockout.AllowedForNewUsers = true;
            options.Lockout.MaxFailedAccessAttempts = configuration.GetValue("Auth:MaxFailedAccessAttempts", 5);
            options.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(configuration.GetValue("Auth:LockoutMinutes", 15));
        })
        .AddPasswordValidator<MaxLengthPasswordValidator>()
        .AddSignInManager()
        .AddDefaultTokenProviders(); // the in-process reset token used by the admin password reset; never sent anywhere
        services.AddScoped<IUserStore<User>, PasskeyUserStore>();
        // Passkeys (Auth:Passkeys:Enabled): the device in the person's hand, which must check the person and offer the account by itself.
        services.Configure<IdentityPasskeyOptions>(options =>
        {
            options.UserVerificationRequirement = "required";
            options.ResidentKeyRequirement = "required";
            options.AuthenticatorAttachment = "platform";
        });

        services.AddAuthentication(IdentityConstants.ApplicationScheme).AddIdentityCookies(options => { });
        services.ConfigureApplicationCookie(options =>
        {
            options.Cookie.Name = "safepermit.auth";
            options.Cookie.HttpOnly = true;
            options.Cookie.SameSite = SameSiteMode.Lax;
            // Development may run over plain loopback HTTP; everything else needs HTTPS.
            options.Cookie.SecurePolicy = environment.IsDevelopment() ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
            options.ExpireTimeSpan = TimeSpan.FromHours(8);
            options.SlidingExpiration = true;
            // The stamp is checked on every request (see below), and the stock validator marks the cookie for renewal each time it does. Every response would then
            // carry a fresh session cookie, so a request still in flight when the user signs out could finish after the logout response and bring the session back.
            // Keep the check, but leave renewal to sliding expiration alone (it still extends an active session once half of its lifetime has passed).
            var checkStamp = options.Events.OnValidatePrincipal;
            options.Events.OnValidatePrincipal = async context =>
            {
                var renewForSlidingExpiration = context.ShouldRenew;
                await checkStamp(context);
                context.ShouldRenew = renewForSlidingExpiration;
                // Server-side sessions (SessionService), only while Auth:Sessions:Enabled is on: after the stamp check, the session row must
                // still be valid. A revoked, expired or missing session ends this cookie, including copies and renewed copies of it.
                if (context.Principal is not null && SessionService.IsEnabled(configuration))
                {
                    var sessions = context.HttpContext.RequestServices.GetRequiredService<SessionService>();
                    switch (await sessions.ValidateAsync(context.Principal, context.Request, context.HttpContext.RequestAborted))
                    {
                        case SessionCheck.Ended:
                            context.RejectPrincipal();
                            await context.HttpContext.SignOutAsync(IdentityConstants.ApplicationScheme);
                            break;
                        case SessionCheck.Unavailable:
                            // Fail closed, but keep the cookie: once the migration is applied the session is checked normally again.
                            context.HttpContext.Items[SessionService.UnavailableItem] = true;
                            context.RejectPrincipal();
                            break;
                    }
                }
            };
            // While sessions are on, a background poller (header X-SafePermit-Background: 1) never renews the cookie: only the user's own
            // requests keep a session going. With the switch off nothing changes.
            options.Events.OnCheckSlidingExpiration = context =>
            {
                if (SessionService.IsEnabled(configuration) && SessionService.IsBackground(context.Request)) context.ShouldRenew = false;
                return Task.CompletedTask;
            };
            options.LoginPath = "/auth/login/";
            // The API answers with status codes; only page navigations redirect.
            options.Events.OnRedirectToLogin = context => Respond(context.Response, context.Request, StatusCodes.Status401Unauthorized, () => context.Response.Redirect(context.RedirectUri));
            options.Events.OnRedirectToAccessDenied = context => Respond(context.Response, context.Request, StatusCodes.Status403Forbidden, () => context.Response.Redirect(context.RedirectUri));
        });

        // The partial sign-in between a correct password and the second factor (see MfaController). It is not the session cookie: no policy accepts it.
        services.Configure<CookieAuthenticationOptions>(IdentityConstants.TwoFactorUserIdScheme, options =>
        {
            options.Cookie.Name = "safepermit.mfa";
            options.Cookie.HttpOnly = true;
            options.Cookie.SameSite = SameSiteMode.Strict;
            options.Cookie.SecurePolicy = environment.IsDevelopment() ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
            options.ExpireTimeSpan = TimeSpan.FromMinutes(5);
            options.SlidingExpiration = false;
        });

        services.AddAntiforgery(options =>
        {
            options.HeaderName = "X-CSRF-TOKEN";
            options.Cookie.Name = "safepermit.csrf";
            options.Cookie.HttpOnly = true;
            options.Cookie.SameSite = SameSiteMode.Strict;
            options.Cookie.SecurePolicy = environment.IsDevelopment() ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
        });

        // Check the security stamp on every request: disabling an account, resetting a password or changing a role ends its sessions at once
        // (the default would only look every 30 minutes).
        services.Configure<SecurityStampValidatorOptions>(options =>
        {
            options.ValidationInterval = TimeSpan.Zero;
            // The validator rebuilds the principal on every request; keep the session token (SessionService) in the rebuilt one.
            options.OnRefreshingPrincipal = context =>
            {
                if (context.CurrentPrincipal?.FindFirst(SessionService.TokenClaim) is { } token
                    && context.NewPrincipal?.Identity is System.Security.Claims.ClaimsIdentity identity
                    && !identity.HasClaim(c => c.Type == SessionService.TokenClaim))
                    identity.AddClaim(new System.Security.Claims.Claim(SessionService.TokenClaim, token.Value));
                return Task.CompletedTask;
            };
        });
        services.AddScoped<SessionService>();
        services.AddSingleton<SessionSchema>();
        services.AddSingleton<IAuthorizationMiddlewareResultHandler, ApiAuthorizationResultHandler>();
        services.AddScoped<AccessContext>();
        services.AddScoped<IAuthorizationHandler, AccessHandler>();
        services.AddScoped<ReferenceDataSeeder>();
        services.AddScoped<AuditWriter>();
        services.TryAddSingleton(TimeProvider.System);
        services.AddScoped<SafePermit.Web.Security.Mfa.MfaService>();
        services.AddScoped<PasskeyService>();
        services.AddScoped<SafePermit.Web.Permits.PermitConfiguration>();
        services.AddScoped<SafePermit.Web.Permits.AuditWriterForPermits>();
        services.AddScoped<SafePermit.Web.Permits.PermitService>();
        services.AddScoped<SafePermit.Web.Permits.PassportRequirements>();
        services.AddScoped<SafePermit.Web.Permits.SafetyService>();
        services.AddScoped<SafePermit.Web.Permits.SimopsAdvisoryService>();
        services.AddScoped<SafePermit.Web.Permits.SimopsAdvisoryInfrastructure>();
        services.AddScoped<SafePermit.Web.Permits.StructuredIsolationInfrastructure>();
        services.AddScoped<SafePermit.Web.Permits.SimopsAdvisoryProcessor>();
        services.AddSingleton<SafePermit.Web.Permits.PermitQrService>();
        services.AddSingleton<SafePermit.Web.Email.IEmailSender, SafePermit.Web.Email.SmtpEmailSender>();
        services.AddScoped<SafePermit.Web.Email.EmailQueue>();
        services.AddScoped<SafePermit.Web.Email.EmailNotifier>();
        services.AddScoped<SafePermit.Web.Email.EmailDispatcher>();
        services.AddHostedService<SafePermit.Web.Email.EmailDispatchService>();
        SafePermit.Web.Ai.AiServiceExtensions.AddAiFoundation(services, configuration, environment);
        SafePermit.Web.Assistant.AssistantServiceExtensions.AddAssistant(services, configuration, environment);
        // Reset tokens are data-protection tokens: they must survive restarts and be valid on every instance, so the key ring can be kept in a shared folder.
        var protection = services.AddDataProtection().SetApplicationName("SafePermit");
        if (configuration["DataProtection:KeysPath"] is { Length: > 0 } keysPath) protection.PersistKeysToFileSystem(new DirectoryInfo(keysPath));
        services.Configure<DataProtectionTokenProviderOptions>(o => o.TokenLifespan = TimeSpan.FromMinutes(Math.Max(5, configuration.GetValue("Auth:ResetTokenMinutes", 30))));
        services.AddHttpClient<SafePermit.Web.Controllers.IMeetingGateway, SafePermit.Web.Controllers.ZoomGateway>(c => c.Timeout = TimeSpan.FromSeconds(configuration.GetValue("Zoom:TimeoutSeconds", 20)));
        services.AddScoped<SafePermit.Web.Commercial.CommercialService>();
        services.AddScoped<SafePermit.Web.Reports.ReportService>();
        services.AddScoped<SafePermit.Web.Commercial.PaymentService>();
        services.AddHttpClient<SafePermit.Web.Commercial.ICliqGateway, SafePermit.Web.Commercial.JoPaccGateway>(c => c.Timeout = TimeSpan.FromSeconds(configuration.GetValue("JoPacc:TimeoutSeconds", 30)));
        services.AddScoped<SafePermit.Web.Commercial.CliqService>();
        services.AddHttpClient<SafePermit.Web.Commercial.StripeGateway>(c => c.Timeout = TimeSpan.FromSeconds(configuration.GetValue("Payments:Stripe:TimeoutSeconds", 20)));
        services.AddHttpClient<SafePermit.Web.Commercial.PayPalGateway>(c => c.Timeout = TimeSpan.FromSeconds(configuration.GetValue("Payments:PayPal:TimeoutSeconds", 20)));
        services.AddTransient<SafePermit.Web.Commercial.IPaymentGateway>(sp => sp.GetRequiredService<SafePermit.Web.Commercial.StripeGateway>());
        services.AddTransient<SafePermit.Web.Commercial.IPaymentGateway>(sp => sp.GetRequiredService<SafePermit.Web.Commercial.PayPalGateway>());
        services.AddHostedService<SafePermit.Web.Commercial.PaymentReconciliationService>();
        services.AddHostedService<SafePermit.Web.Permits.PermitExpiryService>();
        services.AddHostedService<SafePermit.Web.Permits.SimopsAdvisoryWorker>();
        services.AddScoped<OrganizationProvider>();
        services.AddScoped<SafePermit.Web.PolicyRecords.PtwInfrastructure>();
        services.AddScoped<SafePermit.Web.PolicyRecords.PtwPolicyAvailabilityFilter>();
        services.AddScoped<SafePermit.Web.PolicyRecords.PtwCompanyAccess>();
        services.AddAuthorizationBuilder()
            .AddPolicy(Policies.SignedIn, p => p.AddRequirements(new AccessRequirement([], allowPasswordChangePending: true)))
            .AddPolicy(Policies.Worker, p => p.AddRequirements(new AccessRequirement([RoleKeys.Worker])))
            .AddPolicy(Policies.Supervisor, p => p.AddRequirements(new AccessRequirement([RoleKeys.Supervisor])))
            .AddPolicy(Policies.SafetyOfficer, p => p.AddRequirements(new AccessRequirement([RoleKeys.SafetyOfficer])))
            // Admin is company-wide only: a grant limited to one site never makes someone an Admin.
            .AddPolicy(Policies.Admin, p => p.AddRequirements(new AccessRequirement([RoleKeys.Admin, RoleKeys.SystemAdmin], companyWideOnly: true)))
            .AddPolicy(Policies.Assistant, p => p.AddRequirements(new AccessRequirement([RoleKeys.Worker, RoleKeys.Supervisor, RoleKeys.SafetyOfficer, RoleKeys.Admin, RoleKeys.SystemAdmin, RoleKeys.PlatformOwner])))
            .AddPolicy(Policies.PlatformOwner, p => p.AddRequirements(new AccessRequirement([RoleKeys.PlatformOwner], companyWideOnly: true)))
            .AddPolicy(Policies.AnyRole, p => p.AddRequirements(new AccessRequirement([RoleKeys.Worker, RoleKeys.Supervisor, RoleKeys.SafetyOfficer, RoleKeys.Admin, RoleKeys.SystemAdmin])))
            .AddPolicy(Policies.SiteAdmin, p => p.AddRequirements(new AccessRequirement([RoleKeys.Admin, RoleKeys.SystemAdmin], companyWideOnly: true, permission: PermissionKeys.SiteManage)))
            .AddPolicy(Policies.SettingsAdmin, p => p.AddRequirements(new AccessRequirement([RoleKeys.Admin, RoleKeys.SystemAdmin], companyWideOnly: true, permission: PermissionKeys.SettingsManage)))
            .AddPolicy(Policies.UserAdmin, p => p.AddRequirements(new AccessRequirement([RoleKeys.Admin, RoleKeys.SystemAdmin], companyWideOnly: true, permission: PermissionKeys.UserManage)));

        services.AddRateLimiter(options =>
        {
            options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
            var permits = configuration.GetValue("Auth:LoginRateLimitPerMinute", 10);
            options.AddPolicy(LoginRateLimit, httpContext => RateLimitPartition.GetFixedWindowLimiter(
                httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = permits, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
            // The public Contact Us form: a handful of messages per minute from one address.
            options.AddPolicy(ContactRateLimit, httpContext => RateLimitPartition.GetFixedWindowLimiter(
                httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = configuration.GetValue("Auth:ContactRateLimitPerMinute", 5), Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
            // Asking for or using a password reset link: few attempts per address per minute.
            options.AddPolicy(RecoveryRateLimit, httpContext => RateLimitPartition.GetFixedWindowLimiter(
                httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = configuration.GetValue("Auth:RecoveryRateLimitPerMinute", 5), Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
            // Second-factor codes: 6 digits means guessing must stay slow; Identity lockout also counts every wrong code.
            options.AddPolicy(MfaRateLimit, httpContext => RateLimitPartition.GetFixedWindowLimiter(
                httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = configuration.GetValue("Auth:MfaRateLimitPerMinute", 10), Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
            // Public QR scans: generous for a crew at a gate, still bounded per address.
            options.AddPolicy(VerifyRateLimit, httpContext => RateLimitPartition.GetFixedWindowLimiter(
                httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
                _ => new FixedWindowRateLimiterOptions { PermitLimit = configuration.GetValue("Auth:VerifyRateLimitPerMinute", 60), Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
        });
        return services;
    }

    private static Task Respond(HttpResponse response, HttpRequest request, int status, Action redirect)
    {
        if (request.Path.StartsWithSegments("/api")) response.StatusCode = status; else redirect();
        return Task.CompletedTask;
    }
}

/// <summary>
/// Policy failures on /api answer with a status and a machine-readable code instead of a redirect: an account that is not signed in or no
/// longer active gets 401, a first-login account gets 403 PASSWORD_CHANGE_REQUIRED, anything else 403 FORBIDDEN.
/// </summary>
public sealed class ApiAuthorizationResultHandler : IAuthorizationMiddlewareResultHandler
{
    private readonly AuthorizationMiddlewareResultHandler _default = new();
    internal static readonly object SessionsUnavailable = new { code = "SESSIONS_UNAVAILABLE", message = "Sign-in is unavailable: server-side sessions are switched on but their database migration is not applied. An administrator must apply it or switch the setting off." };

    public async Task HandleAsync(RequestDelegate next, HttpContext context, AuthorizationPolicy policy, PolicyAuthorizationResult result)
    {
        if (result.Succeeded || !context.Request.Path.StartsWithSegments("/api"))
        {
            await _default.HandleAsync(next, context, policy, result);
            return;
        }
        var reasons = result.AuthorizationFailure?.FailureReasons.Select(r => r.Message).ToList() ?? [];
        if (context.Items.ContainsKey(SessionService.UnavailableItem))
        {
            context.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
            await context.Response.WriteAsJsonAsync(SessionsUnavailable);
        }
        else if (!context.User.Identity?.IsAuthenticated == true || reasons.Contains(nameof(AccessProblem.NotSignedIn)))
        {
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            await context.Response.WriteAsJsonAsync(new { code = "SIGN_IN_REQUIRED", message = "Sign in to continue." });
        }
        else if (reasons.Contains(nameof(AccessProblem.AccountInactive)))
        {
            await context.SignOutAsync(IdentityConstants.ApplicationScheme);
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            await context.Response.WriteAsJsonAsync(new { code = "ACCOUNT_INACTIVE", message = "This account cannot sign in." });
        }
        else
        {
            var change = reasons.Contains(nameof(AccessProblem.PasswordChangeRequired));
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            await context.Response.WriteAsJsonAsync(change
                ? new { code = "PASSWORD_CHANGE_REQUIRED", message = "Set a new password before continuing." }
                : new { code = "FORBIDDEN", message = "This account does not have access to that resource." });
        }
    }
}

/// <summary>Passwords are 8 to 128 characters (Identity enforces the minimum, uppercase and digit).</summary>
public sealed class MaxLengthPasswordValidator : IPasswordValidator<User>
{
    public Task<IdentityResult> ValidateAsync(UserManager<User> manager, User user, string? password) =>
        Task.FromResult(password is { Length: > 128 }
            ? IdentityResult.Failed(new IdentityError { Code = "PasswordTooLong", Description = "The password must be at most 128 characters." })
            : IdentityResult.Success);
}

/// <summary>Writes audit_logs rows. Never receives a password, hash or token.</summary>
public sealed class AuditWriter(SafePermitDbContext db, IHttpContextAccessor accessor)
{
    public void Add(string action, string? actorUserId, string entityType, string entityId, string? newValues = null)
    {
        var http = accessor.HttpContext;
        db.AuditLogs.Add(new AuditLog
        {
            Action = action,
            ActorUserId = actorUserId,
            EntityType = entityType,
            EntityId = entityId,
            NewValues = newValues,
            IpAddress = http?.Connection.RemoteIpAddress?.ToString(),
            UserAgent = http?.Request.Headers.UserAgent.ToString() is { Length: > 0 } ua ? ua[..Math.Min(ua.Length, 500)] : null,
            RequestId = http?.TraceIdentifier is { Length: > 0 } id ? id[..Math.Min(id.Length, 64)] : null,
        });
    }
}
