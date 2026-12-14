using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;

namespace SafePermit.Web.Cli;

/// <summary>
/// One-time installer commands, run from the console only (never a public endpoint):
///   dotnet run --project src/SafePermit.Web -- --seed-reference-data
///   dotnet run --project src/SafePermit.Web -- --create-first-admin
///   dotnet run --project src/SafePermit.Web -- --seed-standard-permit-types   (optional: the six standard categories)
///   dotnet run --project src/SafePermit.Web -- --create-platform-owner         (the commercial workspace owner; separate from the company Admin)
/// No account is ever created by default.
/// </summary>
public static class InstallerCommands
{
    public static bool IsInstallerRun(string[] args) =>
        args.Contains("--seed-reference-data") || args.Contains("--create-first-admin") || args.Contains("--seed-standard-permit-types") || args.Contains("--create-platform-owner");

    public static async Task<int> RunAsync(IServiceProvider services, string[] args)
    {
        using var scope = services.CreateScope();
        if (scope.ServiceProvider.GetService<SafePermitDbContext>() is null)
        {
            Console.Error.WriteLine("No database configured. Set ConnectionStrings:SafePermit (user-secrets or environment) first.");
            return 2;
        }
        var seeder = scope.ServiceProvider.GetRequiredService<ReferenceDataSeeder>();
        if (args.Contains("--seed-reference-data"))
        {
            var (roles, permissions, links) = await seeder.SeedAsync();
            Console.WriteLine($"Reference data ready. Added {roles} role(s), {permissions} permission(s), {links} link(s).");
            if (!args.Contains("--create-first-admin") && !args.Contains("--seed-standard-permit-types")) return 0;
        }
        if (args.Contains("--seed-standard-permit-types"))
        {
            // Optional: the six standard categories (electrical, hot work, height, confined space, excavation, general). Existing codes are left alone.
            var organization = await scope.ServiceProvider.GetRequiredService<Security.OrganizationProvider>().GetOrCreateAsync();
            var added = await StandardPermitTypes.SeedAsync(scope.ServiceProvider.GetRequiredService<SafePermitDbContext>(), organization.Id);
            Console.WriteLine($"Standard permit types ready. Added {added} type(s).");
            if (!args.Contains("--create-first-admin")) return 0;
        }
        if (args.Contains("--create-platform-owner"))
            return await CreatePlatformOwnerAsync(scope.ServiceProvider, Console.In, Console.Out, ReadPasswordHidden, Environment.GetEnvironmentVariable("SAFEPERMIT_PLATFORM_OWNER_PASSWORD"));
        return await CreateFirstAdminAsync(scope.ServiceProvider, Console.In, Console.Out, ReadPasswordHidden, Environment.GetEnvironmentVariable("SAFEPERMIT_FIRST_ADMIN_PASSWORD"));
    }

    /// <summary>Creates one ACTIVE PLATFORM_OWNER (commercial workspace). Console only; the account has no company role and no access to company data.</summary>
    public static async Task<int> CreatePlatformOwnerAsync(IServiceProvider services, TextReader input, TextWriter output, Func<string, string> readPassword, string? passwordFromEnvironment)
    {
        var db = services.GetRequiredService<SafePermitDbContext>();
        var users = services.GetRequiredService<UserManager<User>>();
        await services.GetRequiredService<ReferenceDataSeeder>().SeedAsync();
        output.Write("Platform owner email: ");
        var email = (input.ReadLine() ?? "").Trim();
        output.Write("Platform owner full name: ");
        var fullName = (input.ReadLine() ?? "").Trim();
        if (email.Length is 0 or > 254 || !email.Contains('@') || fullName.Length is 0 or > 160)
        {
            output.WriteLine("Refused: a valid email and a name of up to 160 characters are required.");
            return 1;
        }
        if (await users.FindByEmailAsync(email) is not null)
        {
            output.WriteLine("Refused: an account with this email already exists. The platform owner must be a separate account.");
            return 1;
        }
        var password = passwordFromEnvironment;
        if (string.IsNullOrEmpty(password))
        {
            password = readPassword("Password (8-128 characters, an uppercase letter and a digit): ");
            if (password != readPassword("Repeat password: ")) { output.WriteLine("Refused: the passwords do not match."); return 1; }
        }
        var owner = new User
        {
            UserName = email, Email = email, FullName = fullName, Status = "ACTIVE", EmailConfirmed = true,
            EmailVerifiedAt = DateTime.UtcNow, MustChangePassword = false, PasswordChangedAt = DateTime.UtcNow, LockoutEnabled = true,
        };
        var result = await users.CreateAsync(owner, password);
        if (!result.Succeeded) { output.WriteLine("Refused: " + string.Join(" ", result.Errors.Select(e => e.Description))); return 1; }
        var role = await db.Roles.SingleAsync(r => r.Key == RoleKeys.PlatformOwner);
        db.UserRoles.Add(new UserRole { UserId = owner.Id, RoleId = role.Id });
        db.AuditLogs.Add(new AuditLog { Action = "PLATFORM_OWNER_CREATED", ActorUserId = owner.Id, EntityType = "user", EntityId = owner.Id });
        await db.SaveChangesAsync();
        output.WriteLine("The platform owner was created. Sign in at /platform-owner/login/.");
        return 0;
    }

    /// <summary>Creates exactly one ACTIVE SYSTEM_ADMIN on an empty installation. Refuses if any user exists.</summary>
    public static async Task<int> CreateFirstAdminAsync(IServiceProvider services, TextReader input, TextWriter output, Func<string, string> readPassword, string? passwordFromEnvironment)
    {
        var db = services.GetRequiredService<SafePermitDbContext>();
        var users = services.GetRequiredService<UserManager<User>>();
        var seeder = services.GetRequiredService<ReferenceDataSeeder>();
        if (await db.Users.AnyAsync(u => !db.UserRoles.Any(ur => ur.UserId == u.Id && db.Roles.Any(r => r.Id == ur.RoleId && r.Key == RoleKeys.PlatformOwner))))
        {
            output.WriteLine("Refused: this installation already has users. The first administrator can only be created on an empty database.");
            return 1;
        }
        output.Write("Administrator email: ");
        var email = (input.ReadLine() ?? "").Trim();
        output.Write("Administrator full name: ");
        var fullName = (input.ReadLine() ?? "").Trim();
        if (email.Length is 0 or > 254 || !email.Contains('@') || fullName.Length is 0 or > 160)
        {
            output.WriteLine("Refused: a valid email and a name of up to 160 characters are required.");
            return 1;
        }
        var password = passwordFromEnvironment;
        if (string.IsNullOrEmpty(password))
        {
            password = readPassword("Password (8-128 characters, an uppercase letter and a digit): ");
            if (password != readPassword("Repeat password: ")) { output.WriteLine("Refused: the passwords do not match."); return 1; }
        }

        await seeder.SeedAsync();
        var strategy = db.Database.CreateExecutionStrategy();
        var created = await strategy.ExecuteAsync(async () =>
        {
            await using var transaction = await db.Database.BeginTransactionAsync();
            if (await db.Users.AnyAsync(u => !db.UserRoles.Any(ur => ur.UserId == u.Id && db.Roles.Any(r => r.Id == ur.RoleId && r.Key == RoleKeys.PlatformOwner)))) return IdentityResult.Failed(new IdentityError { Code = "AlreadyInstalled", Description = "Another user was created meanwhile." });
            var admin = new User
            {
                UserName = email, Email = email, FullName = fullName, Status = "ACTIVE", EmailConfirmed = true,
                EmailVerifiedAt = DateTime.UtcNow, MustChangePassword = false, PasswordChangedAt = DateTime.UtcNow, LockoutEnabled = true,
            };
            var result = await users.CreateAsync(admin, password);
            if (!result.Succeeded) return result;
            var role = await db.Roles.SingleAsync(r => r.Key == RoleKeys.SystemAdmin);
            db.UserRoles.Add(new UserRole { UserId = admin.Id, RoleId = role.Id });
            db.AuditLogs.Add(new AuditLog { Action = "FIRST_ADMIN_CREATED", ActorUserId = admin.Id, EntityType = "user", EntityId = admin.Id });
            await db.SaveChangesAsync();
            await transaction.CommitAsync();
            return IdentityResult.Success;
        });
        if (!created.Succeeded)
        {
            output.WriteLine("Refused: " + string.Join(" ", created.Errors.Select(e => e.Description)));
            return 1;
        }
        output.WriteLine("The first administrator was created. Sign in and add the company's employees from the Admin workspace.");
        return 0;
    }

    private static string ReadPasswordHidden(string prompt)
    {
        Console.Write(prompt);
        var chars = new List<char>();
        while (true)
        {
            var key = Console.ReadKey(intercept: true);
            if (key.Key == ConsoleKey.Enter) break;
            if (key.Key == ConsoleKey.Backspace) { if (chars.Count > 0) chars.RemoveAt(chars.Count - 1); }
            else if (!char.IsControl(key.KeyChar)) chars.Add(key.KeyChar);
        }
        Console.WriteLine();
        return new string([.. chars]);
    }
}
