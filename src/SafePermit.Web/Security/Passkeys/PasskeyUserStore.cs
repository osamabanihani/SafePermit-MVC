using System.Security.Cryptography;
using System.Text.Json;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.Identity.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;

namespace SafePermit.Web.Security.Passkeys;

/// <summary>
/// One registered device (passkey), kept as a row of the existing <c>AspNetUserTokens</c> table, so no schema change is needed. It holds the device's public key
/// and what the person called it. Nothing in it is secret: the private key, the fingerprint and the face never leave the device.
/// </summary>
public sealed record PasskeyDevice(byte[] CredentialId, byte[] PublicKey, string Name, DateTimeOffset CreatedAt,
    uint SignCount, string[] Transports, bool BackupEligible, bool BackedUp)
{
    public const string Provider = "[SafePermit:Passkey]";
    private const string Prefix = "PK:";
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    /// <summary>SHA-256 of the credential id, in hex: a credential id may be longer than the column, and the column compares without case.</summary>
    public static string IdOf(byte[] credentialId) => Convert.ToHexString(SHA256.HashData(credentialId));
    public static string RowName(string id) => Prefix + id;

    public string ToValue() => JsonSerializer.Serialize(this, Json);
    public static PasskeyDevice From(AspNetUserToken row) => JsonSerializer.Deserialize<PasskeyDevice>(row.Value!, Json)!;

    public static PasskeyDevice From(UserPasskeyInfo passkey, string name) => new(passkey.CredentialId, passkey.PublicKey, name, passkey.CreatedAt,
        passkey.SignCount, passkey.Transports ?? [], passkey.IsBackupEligible, passkey.IsBackedUp);

    /// <summary>For Identity's check of a sign-in. The registration evidence is not kept (no attestation is asked for), so it is empty.</summary>
    public UserPasskeyInfo ToIdentity() => new(CredentialId, PublicKey, CreatedAt, SignCount, Transports, isUserVerified: true, BackupEligible, BackedUp, [], []) { Name = Name };
}

/// <summary>
/// The account store with passkeys read from <see cref="PasskeyDevice"/> rows. Identity's own version needs a separate table. Identity only reads through it;
/// <see cref="PasskeyService"/> writes, so each change is saved together with its audit record.
/// </summary>
public sealed class PasskeyUserStore(SafePermitDbContext context, IdentityErrorDescriber? describer = null)
    : UserOnlyStore<User, SafePermitDbContext, string, AspNetUserClaim, AspNetUserLogin, AspNetUserToken>(context, describer)
{
    public override async Task<IList<UserPasskeyInfo>> GetPasskeysAsync(User user, CancellationToken cancellationToken) =>
        [.. (await Context.AspNetUserTokens.AsNoTracking().Where(t => t.UserId == user.Id && t.LoginProvider == PasskeyDevice.Provider).ToListAsync(cancellationToken))
            .Select(row => PasskeyDevice.From(row).ToIdentity())];

    public override async Task<UserPasskeyInfo?> FindPasskeyAsync(User user, byte[] credentialId, CancellationToken cancellationToken)
    {
        var name = PasskeyDevice.RowName(PasskeyDevice.IdOf(credentialId));
        var row = await Context.AspNetUserTokens.AsNoTracking()
            .SingleOrDefaultAsync(t => t.UserId == user.Id && t.LoginProvider == PasskeyDevice.Provider && t.Name == name, cancellationToken);
        return row is null ? null : PasskeyDevice.From(row).ToIdentity();
    }

    public override async Task<User?> FindByPasskeyIdAsync(byte[] credentialId, CancellationToken cancellationToken)
    {
        var name = PasskeyDevice.RowName(PasskeyDevice.IdOf(credentialId));
        return await Context.AspNetUserTokens.AsNoTracking().Where(t => t.LoginProvider == PasskeyDevice.Provider && t.Name == name).Select(t => t.User).FirstOrDefaultAsync(cancellationToken);
    }

    public override Task AddOrUpdatePasskeyAsync(User user, UserPasskeyInfo passkey, CancellationToken cancellationToken) =>
        throw new NotSupportedException("Devices are added through PasskeyService.");

    public override Task RemovePasskeyAsync(User user, byte[] credentialId, CancellationToken cancellationToken) =>
        throw new NotSupportedException("Devices are removed through PasskeyService.");
}
