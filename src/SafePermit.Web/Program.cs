using SafePermit.Web.Models;
// MVC controllers render compiled Razor views. wwwroot contains static assets only; the existing APIs and workspace guard remain authoritative.
using Microsoft.AspNetCore.HttpOverrides;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Console;
using SafePermit.Data;
using SafePermit.Web.Cli;
using SafePermit.Web.Security;

var previewMode = args.Contains("--preview", StringComparer.Ordinal);
var builder = WebApplication.CreateBuilder(args.Where(a => a != "--preview").ToArray());
if (previewMode)
{
    if (!builder.Environment.IsDevelopment())
    {
        Console.Error.WriteLine("Database-free preview is available only in Development.");
        return 1;
    }
    // This explicit preview never uses a configured database or starts background jobs.
    // Keep server-mode access checks: private workspaces and APIs remain unavailable without a database.
    builder.Configuration.AddInMemoryCollection(new Dictionary<string, string?>
    {
        ["ConnectionStrings:SafePermit"] = null,
        ["Auth:Mode"] = "server",
        ["Ai:Enabled"] = "false",
    });
    builder.WebHost.UseUrls("http://127.0.0.1:5285");
    builder.Host.UseDefaultServiceProvider(o => { o.ValidateOnBuild = false; o.ValidateScopes = false; });
}

// The offline AI commands (smoke, benchmark, plan, dataset, hazard library, prompt hash) never touch the database. In Development the host validates every registered service when it is built, and
// without a database connection string SafePermitDbContext is not registered while dozens of services need it, so the build would crash before the command ran. These commands therefore skip that
// validation; a normal start and --check-config still validate the whole container.
if (SafePermit.Web.Ai.OfflineAiCommands.IsAny(args))
    builder.Host.UseDefaultServiceProvider(o => { o.ValidateOnBuild = false; o.ValidateScopes = false; });

// One JSON line per event with secrets and personal data masked (see Security/RedactingFormatter). Development keeps the readable console unless Logging:Format=json.
if (!builder.Environment.IsDevelopment() || builder.Configuration["Logging:Format"] == "json")
{
    builder.Logging.ClearProviders();
    builder.Logging.AddConsole(o => o.FormatterName = RedactingJsonFormatter.Name);
    builder.Logging.AddConsoleFormatter<RedactingJsonFormatter, ConsoleFormatterOptions>();
}
builder.Services.AddHsts(o => { o.MaxAge = TimeSpan.FromDays(builder.Configuration.GetValue("Security:HstsDays", 365)); o.IncludeSubDomains = builder.Configuration.GetValue("Security:HstsIncludeSubDomains", false); });
var behindProxy = builder.Services.ConfigureForwardedHeaders(builder.Configuration);

// The connection string comes from configuration only: `dotnet user-secrets set "ConnectionStrings:SafePermit" "<value>"` in
// development, an environment variable or secret store in production. It is never committed. Without it the site still runs and /api returns 503.
var connectionString = builder.Configuration.GetConnectionString("SafePermit");
var databaseConfigured = !string.IsNullOrWhiteSpace(connectionString);

// A plain start (no command-line switch, as from Visual Studio or `dotnet run`) in Development without a connection string cannot work: the container validation below would reject every service that
// needs the database with a very long error. Say what to do instead. Validation stays on; commands with switches (checks, installer, offline AI tools) are not affected.
if (!databaseConfigured && args.Length == 0 && builder.Environment.IsDevelopment())
{
    Console.Error.WriteLine("SafePermit cannot start: no database connection string is configured (ConnectionStrings:SafePermit). Set it once for this machine with:");
    Console.Error.WriteLine("  dotnet user-secrets set \"ConnectionStrings:SafePermit\" \"Server=localhost;Database=SafePermit_Dev;Integrated Security=True;TrustServerCertificate=True\" --project src/SafePermit.Web");
    Console.Error.WriteLine("Use your own server name (for example Server=(localdb)\\MSSQLLocalDB for LocalDB). In Visual Studio you can also right-click the project and choose Manage User Secrets. Nothing was started.");
    return 1;
}
if (databaseConfigured)
{
    builder.Services.AddDbContext<SafePermitDbContext>(options =>
        options.UseSqlServer(connectionString, sql => sql.EnableRetryOnFailure()));
}
builder.Services.AddHttpContextAccessor();
builder.Services.AddControllersWithViews();
builder.Services.AddSafePermitAuth(builder.Configuration, builder.Environment);
if (previewMode)
{
    foreach (var service in builder.Services.Where(d => d.ServiceType == typeof(IHostedService) &&
                 d.ImplementationType?.Namespace?.StartsWith("SafePermit.", StringComparison.Ordinal) == true).ToArray())
        builder.Services.Remove(service);
}

var app = builder.Build();
if (previewMode)
{
    app.Logger.LogInformation("Database-free MVC preview: http://127.0.0.1:5285. No database is configured; application background jobs are disabled.");
    app.Use(async (context, next) =>
    {
        context.Response.Headers["X-SafePermit-Preview"] = "database-free";
        await next();
    });
}

if (DeploymentChecks.IsCheckRun(args))
{
    return await DeploymentChecks.RunAsync(app.Services, builder.Configuration, app.Environment.EnvironmentName, args, Console.Out);
}

if (InstallerCommands.IsInstallerRun(args))
{
    return await InstallerCommands.RunAsync(app.Services, args);
}

if (SafePermit.Web.Ai.HazardLibraryCommand.IsRun(args))
{
    // Offline authoring aids for the hazard library; they read files only.
    return await SafePermit.Web.Ai.HazardLibraryCommand.RunAsync(args, Console.Out);
}

if (SafePermit.Web.Ai.AiBenchmarkPlanCommand.IsRun(args))
{
    return await SafePermit.Web.Ai.AiBenchmarkPlanCommand.RunAsync(args, Console.Out);
}

if (SafePermit.Web.Ai.EvalDatasetCommand.IsRun(args))
{
    // Offline authoring and annotation aids for the evaluation dataset; they read files only.
    return await SafePermit.Web.Ai.EvalDatasetCommand.RunAsync(args, Console.Out);
}

if (SafePermit.Web.Ai.AiPromptHashCommand.IsRun(args))
{
    return await SafePermit.Web.Ai.AiPromptHashCommand.RunAsync(args, Console.Out);
}

if (SafePermit.Web.Ai.AiSmokeCommand.IsRun(args))
{
    // One real request, only with --live, fixed non-sensitive scenario; see docs/ai/REAL-PROVIDER-TEST-PROCEDURE.md.
    return await SafePermit.Web.Ai.AiSmokeCommand.RunAsync(args, app.Services.GetRequiredService<Microsoft.Extensions.Options.IOptions<SafePermit.Web.Ai.AiOptions>>().Value, !app.Environment.IsDevelopment(), Console.Out);
}

if (SafePermit.Web.Ai.AiActivationSignatures.IsKeygen(args))
{
    // For an approver, on their own machine: makes a key pair; the private key never leaves them.
    return await SafePermit.Web.Ai.AiActivationSignatures.KeygenAsync(args, Console.Out);
}

if (SafePermit.Web.Ai.AiActivationSignatures.IsSign(args))
{
    // For an approver: signs the decision record with their own private key after they have read what it covers.
    return await SafePermit.Web.Ai.AiActivationSignatures.SignAsync(args, Console.Out);
}

if (SafePermit.Web.Ai.AiActivationCommand.IsRun(args))
{
    // Reads files only: reports whether the evidence would allow operational AI.
    return await SafePermit.Web.Ai.AiActivationCommand.RunAsync(app.Services.GetRequiredService<Microsoft.Extensions.Options.IOptions<SafePermit.Web.Ai.AiOptions>>(), app.Services.GetRequiredService<SafePermit.Web.Ai.IHazardLibrary>(), app.Environment.ContentRootPath, !app.Environment.IsDevelopment(), Console.Out);
}

if (SafePermit.Web.Ai.AiBenchmarkCommand.IsRun(args))
{
    // Offline evaluation of providers on a scenario file; it never serves requests and never enables the feature. Real providers are contacted only with --live.
    return await SafePermit.Web.Ai.AiBenchmarkCommand.RunAsync(args, app.Services.GetRequiredService<SafePermit.Web.Ai.IAiProvider>(), app.Services.GetRequiredService<SafePermit.Web.Ai.IHazardLibrary>(),
        app.Services.GetRequiredService<Microsoft.Extensions.Options.IOptions<SafePermit.Web.Ai.AiOptions>>(), Console.Out, app.Services.GetRequiredService<IHttpClientFactory>(), !app.Environment.IsDevelopment());
}

// AI switched on without the evidence that allows it: the application still starts (the manual workflow must never depend on AI) and AI stays off. Say why, once.
if (builder.Configuration.GetValue("Ai:Enabled", false))
{
    var activation = app.Services.GetRequiredService<SafePermit.Web.Ai.AiActivationGate>().Current;
    if (!activation.Allowed)
        app.Services.GetRequiredService<ILoggerFactory>().CreateLogger("SafePermit.Ai").LogWarning("Ai:Enabled is true but operational AI is refused: {Problems}", string.Join(" | ", activation.Problems));
}

// Outside Development a configuration error stops the host before it serves anything; warnings are logged once.
if (!app.Environment.IsDevelopment())
{
    var startupLog = app.Services.GetRequiredService<ILoggerFactory>().CreateLogger("SafePermit.Startup");
    var issues = ConfigurationCheck.Run(builder.Configuration, app.Environment.EnvironmentName);
    foreach (var issue in issues) startupLog.Log(issue.Level == CheckLevel.Error ? LogLevel.Error : LogLevel.Warning, "Configuration {Key}: {Problem}", issue.Key, issue.Message);
    if (issues.Any(i => i.Level == CheckLevel.Error)) { startupLog.LogCritical("Startup stopped: fix the configuration errors above (run with --check-config for the full report)."); return 1; }
}

if (behindProxy) app.UseForwardedHeaders();
if (!app.Environment.IsDevelopment())
{
    app.UseSafeExceptionHandler();
    app.UseHsts();
    app.UseHttpsRedirection();
}
app.UseSecurityHeaders(builder.Configuration);

// Auth:Mode=server makes the server the authority for the workspaces (pages are only served to the right signed-in role) and tells the
// pages so. Server is the default since phase 5; "local" (Auth:Mode=local) only serves the legacy browser-test harness and is removed with it in phase 6.
if (WorkspacePages.ServerMode(builder.Configuration))
{
    if (databaseConfigured)
    {
        app.UseAuthModeCookie();
        app.UseWorkspacePageGuard();
    }
    else
    {
        // Fail closed: server mode without a database must not publish the workspaces.
        app.UseWhen(c => WorkspacePages.WorkspaceOf(c.Request.Path) is not null, branch => branch.Run(async c =>
        {
            c.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
            await c.Response.WriteAsync("Database not configured");
        }));
    }
}

// Release A demonstration disclosure: off unless the server configuration switches it on (never a cookie or anything else the browser controls).
// It sits after the workspace guard, so it only ever decorates a page the guard has already allowed.
var demoDisclosure = DemoDisclosureSettings.From(builder.Configuration);
if (demoDisclosure.Problem is not null)
{
    app.Services.GetRequiredService<ILoggerFactory>().CreateLogger("SafePermit.Startup").LogCritical("Startup stopped: {Problem}", demoDisclosure.Problem);
    return 1;
}
if (demoDisclosure.Enabled)
{
    app.Services.GetRequiredService<ILoggerFactory>().CreateLogger("SafePermit.Startup").LogWarning("Demonstration disclosure is active (Demo:ReleaseReference {Reference}). Every page carries the demonstration notice.", demoDisclosure.ReleaseReference);
    // The shared Razor layout renders the approved disclosure after the workspace guard.
}

// Canonical directory URLs preserve the existing relative asset and navigation links.
app.UseMvcPageCanonicalUrls();
// Assets keep stable addresses, so the browser must ask whether its copy is current (a 304 when it is).
app.UseStaticFiles(new StaticFileOptions { OnPrepareResponse = c => c.Context.Response.Headers.CacheControl = "no-cache" });

if (!databaseConfigured)
{
    app.Use(async (context, next) =>
    {
        if (context.Request.Path.StartsWithSegments("/api") && !context.Request.Path.StartsWithSegments("/api/health"))
        {
            context.Response.StatusCode = StatusCodes.Status503ServiceUnavailable;
            await context.Response.WriteAsJsonAsync(new { code = "DATABASE_NOT_CONFIGURED" });
            return;
        }
        await next();
    });
}

app.UseRateLimiter();
app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/healthz", () => Results.Ok(new { status = "ok" }));

// Database readiness only; never returns connection details or exception text.
app.MapGet("/healthz/db", async (IServiceProvider services, CancellationToken cancel) =>
{
    var db = services.GetService<SafePermitDbContext>();
    if (db is null) return Results.Json(new { status = "not-configured" }, statusCode: StatusCodes.Status503ServiceUnavailable);
    var reachable = await db.Database.CanConnectAsync(cancel);
    return Results.Json(new { status = reachable ? "ok" : "unreachable" }, statusCode: reachable ? 200 : StatusCodes.Status503ServiceUnavailable);
});

app.MapControllers();

app.Run();
return 0;

// Needed by WebApplicationFactory in the integration tests.
public partial class Program;
