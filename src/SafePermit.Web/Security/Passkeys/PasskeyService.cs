using System.Text.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;

namespace SafePermit.Web.Security.Passkeys;

/// <summary>
/// Sign-in with a device's own fingerprint or face check (passkeys, WebAuthn). OFF unless <c>Auth:Passkeys:Enabled</c> is true; when off, sign-in behaves exactly
/// as before. It is for signing in only: it grants no role or permission and approves no permit.
/// </summary>
public sealed class PasskeyService(SafePermitDbContext db, UserManager<User> users, AuditWriter audit, IConfiguration configuration)
{
    public const int MaxDevices = 10, MaxNameLength = 60;

    public static bool IsEnabled(IConfiguration configuration) => configuration.GetValue("Auth:Passkeys:Enabled", false);
    public bool Enabled => IsEnabled(configuration);

    private IQueryable<AspNetUserToken> Rows(string userId) => db.AspNetUserTokens.Where(t => t.UserId == userId && t.LoginProvider == PasskeyDevice.Provider);

    public async Task<IReadOnlyList<PasskeyDevice>> ListAsync(string userId, CancellationToken cancel) =>
        [.. (await Rows(userId).AsNoTracking().ToListAsync(cancel)).Select(PasskeyDevice.From).OrderBy(d => d.CreatedAt)];

    public async Task<PasskeyDevice> AddAsync(User user, UserPasskeyInfo passkey, string name, CancellationToken cancel)
    {
        var device = PasskeyDevice.From(passkey, name);
        var id = PasskeyDevice.IdOf(device.CredentialId);
        db.AspNetUserTokens.Add(new AspNetUserToken { UserId = user.Id, LoginProvider = PasskeyDevice.Provider, Name = PasskeyDevice.RowName(id), Value = device.ToValue() });
        audit.Add("PASSKEY_ADDED", user.Id, "user", user.Id, Detail(id, name));
        await db.SaveChangesAsync(cancel);
        return device;
    }

    /// <summary>Removes one of the account's own devices. False when the account has no such device.</summary>
    public async Task<bool> RemoveAsync(User user, string id, CancellationToken cancel)
    {
        var name = PasskeyDevice.RowName(id);
        var row = await Rows(user.Id).SingleOrDefaultAsync(t => t.Name == name, cancel);
        if (row is null) return false;
        db.AspNetUserTokens.Remove(row);
        audit.Add("PASSKEY_REMOVED", user.Id, "user", user.Id, Detail(id, PasskeyDevice.From(row).Name));
        await db.SaveChangesAsync(cancel);
        return true;
    }

    /// <summary>
    /// Records an accepted sign-in on the device's row. Only ever updates the row the check was made against: false when it was deleted or used by another
    /// sign-in in the meantime, and then this sign-in must be refused.
    /// </summary>
    public async Task<bool> RecordUseAsync(User user, UserPasskeyInfo passkey, CancellationToken cancel)
    {
        var name = PasskeyDevice.RowName(PasskeyDevice.IdOf(passkey.CredentialId));
        var row = await Rows(user.Id).AsNoTracking().SingleOrDefaultAsync(t => t.Name == name, cancel);
        if (row is null) return false;
        var before = row.Value;
        var after = (PasskeyDevice.From(row) with { SignCount = passkey.SignCount, BackedUp = passkey.IsBackedUp }).ToValue();
        return await Rows(user.Id).Where(t => t.Name == name && t.Value == before).ExecuteUpdateAsync(s => s.SetProperty(t => t.Value, after), cancel) == 1;
    }

    /// <summary>
    /// Resets the password and, in the same save, removes every device of the account: a reset is how a person takes back an account someone else got into, so a
    /// device that person added must not stay. A refused reset leaves the devices. Works while the switch is off too, for devices added when it was on.
    /// </summary>
    public async Task<IdentityResult> ResetPasswordAsync(User user, string token, string newPassword, string? actorId, CancellationToken cancel)
    {
        var rows = await Rows(user.Id).ToListAsync(cancel);
        db.AspNetUserTokens.RemoveRange(rows);
        var result = await users.ResetPasswordAsync(user, token, newPassword);
        // Nothing was saved: forget the removals, or the caller's next save would carry them out.
        if (!result.Succeeded) foreach (var row in rows) db.Entry(row).State = EntityState.Unchanged;
        else if (rows.Count > 0) audit.Add("PASSKEYS_REMOVED", actorId, "user", user.Id, JsonSerializer.Serialize(new { reason = "PASSWORD_RESET", count = rows.Count }));
        return result;
    }

    private static string Detail(string id, string name) => JsonSerializer.Serialize(new { device = id[..12], name });
}
