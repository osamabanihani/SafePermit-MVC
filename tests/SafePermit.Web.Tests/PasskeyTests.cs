using System.Buffers.Binary;
using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Identity;
using Microsoft.AspNetCore.WebUtilities;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Security.Mfa;

namespace SafePermit.Web.Tests;

/// <summary>
/// A phone or laptop with a fingerprint or face reader, in software: keeps one ES256 key and answers the WebAuthn create and get requests the way a real device
/// does ("none" attestation). A test can make it skip the check of the person, answer for another site, or answer for another account.
/// </summary>
internal sealed class SoftwareDevice
{
    private readonly ECDsa _key = ECDsa.Create(ECCurve.NamedCurves.nistP256);
    private readonly byte[] _id = RandomNumberGenerator.GetBytes(32);
    private string _userHandle = "";
    public bool ChecksThePerson { get; set; } = true;
    public string Origin { get; set; } = "http://localhost";
    public string Site { get; set; } = "localhost";
    public string DeviceId => Convert.ToHexString(SHA256.HashData(_id));

    private static string B64(byte[] bytes) => WebEncoders.Base64UrlEncode(bytes);

    private byte[] ClientData(string type, JsonElement options) =>
        JsonSerializer.SerializeToUtf8Bytes(new { type, challenge = options.GetProperty("challenge").GetString(), origin = Origin, crossOrigin = false });

    private byte[] AuthenticatorData(byte flags) =>
        [.. SHA256.HashData(Encoding.UTF8.GetBytes(Site)), (byte)(flags | 0x01 | (ChecksThePerson ? 0x04 : 0)), 0, 0, 0, 0];

    // The few CBOR forms this needs: short text, byte strings up to 64 KiB.
    private static byte[] Text(string value) => [(byte)(0x60 | value.Length), .. Encoding.ASCII.GetBytes(value)];
    private static byte[] Bytes(byte[] value) => value.Length < 256 ? [0x58, (byte)value.Length, .. value] : [0x59, (byte)(value.Length >> 8), (byte)value.Length, .. value];

    public object Create(JsonElement options)
    {
        _userHandle = options.GetProperty("user").GetProperty("id").GetString()!;
        var client = ClientData("webauthn.create", options);
        var point = _key.ExportParameters(false).Q;
        byte[] publicKey = [0xA5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21, .. Bytes(point.X!), 0x22, .. Bytes(point.Y!)]; // EC2, ES256, P-256
        var length = new byte[2];
        BinaryPrimitives.WriteUInt16BigEndian(length, (ushort)_id.Length);
        byte[] data = [.. AuthenticatorData(0x40), .. new byte[16], .. length, .. _id, .. publicKey];
        byte[] attestation = [0xA3, .. Text("fmt"), .. Text("none"), .. Text("attStmt"), 0xA0, .. Text("authData"), .. Bytes(data)];
        return new
        {
            id = B64(_id), rawId = B64(_id), type = "public-key", authenticatorAttachment = "platform", clientExtensionResults = new { },
            response = new { clientDataJSON = B64(client), attestationObject = B64(attestation), transports = new[] { "internal" } },
        };
    }

    public object Get(JsonElement options)
    {
        var client = ClientData("webauthn.get", options);
        var data = AuthenticatorData(0);
        var signature = _key.SignData([.. data, .. SHA256.HashData(client)], HashAlgorithmName.SHA256, DSASignatureFormat.Rfc3279DerSequence);
        return new
        {
            id = B64(_id), rawId = B64(_id), type = "public-key", authenticatorAttachment = "platform", clientExtensionResults = new { },
            response = new { clientDataJSON = B64(client), authenticatorData = B64(data), signature = B64(signature), userHandle = _userHandle },
        };
    }
}

/// <summary>The default installation: the switch is off, so nothing about sign-in changes and the endpoints do not exist.</summary>
[Collection("app")]
public sealed class PasskeysSwitchedOffTests(AppFixture app)
{
    [Fact]
    public async Task With_the_switch_off_the_endpoints_answer_404_and_the_sign_in_page_is_told_so()
    {
        using var client = app.NewClient();
        Assert.False((await client.GetFromJsonAsync<JsonElement>("/api/auth/capabilities")).GetProperty("passkeys").GetBoolean());
        Assert.Equal(HttpStatusCode.NotFound, (await client.PostJsonAsync("/api/auth/passkeys/sign-in/options")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.PostJsonAsync("/api/auth/passkeys/sign-in", new { credential = new { } })).StatusCode);
        var worker = await app.CreateUserAsync($"pk-off-{Guid.NewGuid():N}@example.test", RoleKeys.Worker);
        await client.LoginAsync(worker.Email!);
        Assert.Equal(HttpStatusCode.NotFound, (await client.GetAsync("/api/auth/passkeys")).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.PostJsonAsync("/api/auth/passkeys/register/options", new { currentPassword = AppFixture.StrongPassword })).StatusCode);
    }
}

/// <summary>Its own throwaway database with <c>Auth:Passkeys:Enabled=true</c>; two-step sign-in stays off, as on the demonstration copy.</summary>
public class PasskeyFixture : AppFixture
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.UseSetting("Auth:Passkeys:Enabled", "true");
        builder.UseSetting("Auth:MfaRateLimitPerMinute", "100000");
    }

    /// <summary>A browser: keeps cookies and sends the Origin header, as every browser does on a POST.</summary>
    public HttpClient NewBrowser()
    {
        var client = NewClient();
        client.DefaultRequestHeaders.Add("Origin", "http://localhost");
        return client;
    }

    public async Task<T> DbAsync<T>(Func<SafePermitDbContext, Task<T>> read)
    {
        using var scope = Services.CreateScope();
        return await read(scope.ServiceProvider.GetRequiredService<SafePermitDbContext>());
    }

    public Task<int> AuditsAsync(string userId, string action) => DbAsync(db => db.AuditLogs.CountAsync(a => a.EntityId == userId && a.Action == action));
}

/// <summary>The same with two-step sign-in switched on as well.</summary>
public sealed class PasskeyMfaFixture : PasskeyFixture
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.UseSetting("Auth:Mfa:Enabled", "true");
    }
}

internal static class PasskeySteps
{
    public static async Task<JsonElement> JsonAsync(this HttpResponseMessage response) => await response.Content.ReadFromJsonAsync<JsonElement>();

    public static Task<HttpResponseMessage> StartAddingAsync(this HttpClient client, string password = AppFixture.StrongPassword, string? code = null) =>
        client.PostJsonAsync("/api/auth/passkeys/register/options", new { currentPassword = password, code });

    public static async Task<HttpResponseMessage> AddAsync(this HttpClient client, SoftwareDevice device, string name = "Site phone", string? code = null)
    {
        var start = await client.StartAddingAsync(code: code);
        Assert.Equal(HttpStatusCode.OK, start.StatusCode);
        return await client.PostJsonAsync("/api/auth/passkeys/register", new { name, credential = device.Create(await start.JsonAsync()) });
    }

    public static async Task<HttpResponseMessage> SignInWithAsync(this HttpClient client, SoftwareDevice device, bool rememberMe = false)
    {
        var start = await client.PostJsonAsync("/api/auth/passkeys/sign-in/options");
        Assert.Equal(HttpStatusCode.OK, start.StatusCode);
        return await client.PostJsonAsync("/api/auth/passkeys/sign-in", new { credential = device.Get(await start.JsonAsync()), rememberMe });
    }

    public static async Task<HttpResponseMessage> DeleteDeviceAsync(this HttpClient client, string id)
    {
        var csrf = await client.GetFromJsonAsync<JsonElement>("/api/auth/csrf");
        var request = new HttpRequestMessage(HttpMethod.Delete, "/api/auth/passkeys/" + id);
        request.Headers.Add("X-CSRF-TOKEN", csrf.GetProperty("token").GetString());
        return await client.SendAsync(request);
    }

    public static async Task<JsonElement[]> DevicesAsync(this HttpClient client) =>
        [.. (await client.GetFromJsonAsync<JsonElement>("/api/auth/passkeys")).GetProperty("devices").EnumerateArray()];
}

[Collection("disposable-database")]
public sealed class PasskeyTests(PasskeyFixture app) : IClassFixture<PasskeyFixture>
{
    private static string Email(string tag) => $"pk-{tag}-{Guid.NewGuid():N}@example.test";

    /// <summary>An account signed in with its password, and its browser.</summary>
    private async Task<(User User, HttpClient Client)> SignedInAsync(string tag, string role = RoleKeys.Worker)
    {
        var user = await app.CreateUserAsync(Email(tag), role);
        var client = app.NewBrowser();
        Assert.Equal(HttpStatusCode.OK, (await client.LoginAsync(user.Email!)).StatusCode);
        return (user, client);
    }

    private async Task<(User User, SoftwareDevice Device)> WithDeviceAsync(string tag, string role = RoleKeys.Worker)
    {
        var (user, client) = await SignedInAsync(tag, role);
        using (client)
        {
            var device = new SoftwareDevice();
            Assert.Equal(HttpStatusCode.OK, (await client.AddAsync(device)).StatusCode);
            return (user, device);
        }
    }

    private async Task AssertRefusedAsync(SoftwareDevice device)
    {
        using var client = app.NewBrowser();
        var response = await client.SignInWithAsync(device);
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal("PASSKEY_REFUSED", await response.ErrorCodeAsync()); // one answer for every reason
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/auth/me")).StatusCode);
    }

    [Theory]
    [InlineData(RoleKeys.Worker, "worker")]
    [InlineData(RoleKeys.SafetyOfficer, "safety")]
    [InlineData(RoleKeys.Admin, "admin")]
    [InlineData(RoleKeys.PlatformOwner, "platform-owner")]
    public async Task A_person_adds_a_device_and_then_signs_in_with_it_without_an_email_or_a_password(string role, string workspace)
    {
        var (user, first) = await SignedInAsync("add", role);
        using var _ = first;
        Assert.True((await first.GetFromJsonAsync<JsonElement>("/api/auth/capabilities")).GetProperty("passkeys").GetBoolean());
        Assert.Empty(await first.DevicesAsync());
        var device = new SoftwareDevice();
        var start = await first.StartAddingAsync();
        var options = await start.JsonAsync();
        Assert.Equal("localhost", options.GetProperty("rp").GetProperty("id").GetString());
        Assert.Equal("required", options.GetProperty("authenticatorSelection").GetProperty("userVerification").GetString());
        Assert.Equal("required", options.GetProperty("authenticatorSelection").GetProperty("residentKey").GetString());
        Assert.Equal("platform", options.GetProperty("authenticatorSelection").GetProperty("authenticatorAttachment").GetString());
        var added = await first.PostJsonAsync("/api/auth/passkeys/register", new { name = "  هاتف الموقع  ", credential = device.Create(options) });
        Assert.Equal(HttpStatusCode.OK, added.StatusCode);
        Assert.Equal(1, await app.AuditsAsync(user.Id, "PASSKEY_ADDED"));

        using var second = app.NewBrowser();
        var request = await (await second.PostJsonAsync("/api/auth/passkeys/sign-in/options")).JsonAsync();
        Assert.Equal("required", request.GetProperty("userVerification").GetString());
        Assert.True(!request.TryGetProperty("allowCredentials", out var allowed) || allowed.GetArrayLength() == 0); // names no account and no device
        var signedIn = await second.PostJsonAsync("/api/auth/passkeys/sign-in", new { credential = device.Get(request) });
        Assert.Equal(HttpStatusCode.OK, signedIn.StatusCode);
        Assert.Equal("no-store", signedIn.Headers.CacheControl?.ToString());
        var me = await signedIn.JsonAsync();
        Assert.Equal(user.Id, me.GetProperty("id").GetString());
        Assert.Equal(workspace, me.GetProperty("workspaces")[0].GetString());
        Assert.Contains(signedIn.Headers.GetValues("Set-Cookie"), c => c.StartsWith("safepermit_identity="));
        Assert.Equal(HttpStatusCode.OK, (await second.GetAsync("/api/auth/me")).StatusCode);
        Assert.Contains("passkey", await app.DbAsync(db => db.AuditLogs.Where(a => a.EntityId == user.Id && a.Action == "LOGIN_SUCCEEDED" && a.NewValues != null).Select(a => a.NewValues).SingleAsync()));
        Assert.NotNull(await app.DbAsync(db => db.Users.Where(u => u.Id == user.Id).Select(u => u.LastLoginAt).SingleAsync()));

        // The name chosen by the person survives a sign-in.
        var listed = Assert.Single(await second.DevicesAsync());
        Assert.Equal("هاتف الموقع", listed.GetProperty("name").GetString());
        Assert.Equal(device.DeviceId, listed.GetProperty("id").GetString());
        Assert.True(DateTimeOffset.UtcNow - listed.GetProperty("addedAt").GetDateTimeOffset() < TimeSpan.FromMinutes(5));
        // The same device works again, and the password still works.
        using var third = app.NewBrowser();
        Assert.Equal(HttpStatusCode.OK, (await third.SignInWithAsync(device)).StatusCode);
        using var fourth = app.NewBrowser();
        Assert.Equal(HttpStatusCode.OK, (await fourth.LoginAsync(user.Email!)).StatusCode);
    }

    [Fact]
    public async Task Remember_me_keeps_the_session_as_the_password_sign_in_does()
    {
        var (_, device) = await WithDeviceAsync("remember");
        using var plain = app.NewBrowser();
        using var kept = app.NewBrowser();
        static string Session(HttpResponseMessage r) => r.Headers.GetValues("Set-Cookie").Last(c => c.StartsWith("safepermit.auth="));
        Assert.DoesNotContain("expires=", Session(await plain.SignInWithAsync(device)));
        Assert.Contains("expires=", Session(await kept.SignInWithAsync(device, rememberMe: true)));
    }

    [Fact]
    public async Task A_visitor_cannot_read_add_or_delete_devices_and_every_change_needs_the_antiforgery_header()
    {
        var (_, device) = await WithDeviceAsync("visitor");
        using var visitor = app.NewBrowser();
        Assert.Equal(HttpStatusCode.Unauthorized, (await visitor.GetAsync("/api/auth/passkeys")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await visitor.StartAddingAsync()).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await visitor.PostJsonAsync("/api/auth/passkeys/register", new { name = "x", credential = new { } })).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await visitor.DeleteDeviceAsync(device.DeviceId)).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await visitor.PostWithoutTokenAsync("/api/auth/passkeys/sign-in/options", new { })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await visitor.PostWithoutTokenAsync("/api/auth/passkeys/sign-in", new { credential = new { } })).StatusCode);
        var (_, member) = await SignedInAsync("csrf");
        using var __ = member;
        Assert.Equal(HttpStatusCode.BadRequest, (await member.PostWithoutTokenAsync("/api/auth/passkeys/register/options", new { currentPassword = AppFixture.StrongPassword })).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await member.DeleteAsync("/api/auth/passkeys/" + device.DeviceId)).StatusCode);
    }

    [Fact]
    public async Task Adding_a_device_needs_the_current_password()
    {
        var (user, client) = await SignedInAsync("reauth");
        using var _ = client;
        var wrong = await client.StartAddingAsync("Wrong-Pass-1234");
        Assert.Equal(HttpStatusCode.BadRequest, wrong.StatusCode);
        Assert.Equal("CURRENT_PASSWORD_INCORRECT", await wrong.ErrorCodeAsync());
        Assert.Equal(1, await app.AuditsAsync(user.Id, "PASSKEY_REAUTH_FAILED"));
        // Without the first step there is nothing to finish, whatever the device signs.
        var made = new SoftwareDevice().Create(JsonSerializer.SerializeToElement(new { challenge = "AAAA", user = new { id = "AAAA" } }));
        Assert.Equal(HttpStatusCode.BadRequest, (await client.PostJsonAsync("/api/auth/passkeys/register", new { name = "x", credential = made })).StatusCode);
        // Guessing the password here locks the account like the sign-in page does.
        for (var i = 0; i < 5; i++) wrong = await client.StartAddingAsync("Wrong-Pass-1234");
        Assert.Equal(HttpStatusCode.Locked, wrong.StatusCode);
        Assert.Empty(await client.DevicesAsync());
    }

    [Fact]
    public async Task A_first_login_account_cannot_add_a_device_before_it_has_its_own_password()
    {
        // Whoever handed out the temporary password knows it too, so it must not be enough to plant a device.
        var user = await app.CreateUserAsync(Email("first"), RoleKeys.Worker, mustChangePassword: true);
        using var client = app.NewBrowser();
        await client.LoginAsync(user.Email!);
        var refused = await client.StartAddingAsync();
        Assert.Equal(HttpStatusCode.Forbidden, refused.StatusCode);
        Assert.Equal("PASSWORD_CHANGE_REQUIRED", await refused.ErrorCodeAsync());
    }

    [Fact]
    public async Task A_device_that_did_not_check_the_person_or_answers_for_another_site_is_refused()
    {
        var (user, client) = await SignedInAsync("weak");
        using var _ = client;
        foreach (var bad in new[]
        {
            new SoftwareDevice { ChecksThePerson = false },
            new SoftwareDevice { Origin = "https://evil.example" },
            new SoftwareDevice { Site = "evil.example" },
        })
        {
            var refused = await client.AddAsync(bad);
            Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
            Assert.Equal("PASSKEY_NOT_ADDED", await refused.ErrorCodeAsync());
        }
        Assert.Empty(await client.DevicesAsync());
        var device = new SoftwareDevice();
        Assert.Equal(HttpStatusCode.OK, (await client.AddAsync(device)).StatusCode);
        device.ChecksThePerson = false;
        await AssertRefusedAsync(device);
        device.ChecksThePerson = true; device.Origin = "https://evil.example";
        await AssertRefusedAsync(device);
        device.Origin = "http://localhost"; device.Site = "evil.example";
        await AssertRefusedAsync(device);
        await AssertRefusedAsync(new SoftwareDevice()); // a device nobody added
        device.Site = "localhost";
        using var good = app.NewBrowser();
        Assert.Equal(HttpStatusCode.OK, (await good.SignInWithAsync(device)).StatusCode);
        Assert.Equal(1, await app.AuditsAsync(user.Id, "PASSKEY_ADDED"));
    }

    [Fact]
    public async Task An_answer_from_a_device_opens_one_session_only_and_nonsense_is_refused()
    {
        var (_, device) = await WithDeviceAsync("replay");
        using var client = app.NewBrowser();
        var answer = device.Get(await (await client.PostJsonAsync("/api/auth/passkeys/sign-in/options")).JsonAsync());
        Assert.Equal(HttpStatusCode.OK, (await client.PostJsonAsync("/api/auth/passkeys/sign-in", new { credential = answer })).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostJsonAsync("/api/auth/logout")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostJsonAsync("/api/auth/passkeys/sign-in", new { credential = answer })).StatusCode);
        // An old answer does not fit a new challenge either.
        await client.PostJsonAsync("/api/auth/passkeys/sign-in/options");
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.PostJsonAsync("/api/auth/passkeys/sign-in", new { credential = answer })).StatusCode);
        foreach (var junk in new object?[] { null, "text", 5, new { }, new { id = "x", rawId = "x", type = "public-key", response = new { } } })
        {
            await client.PostJsonAsync("/api/auth/passkeys/sign-in/options");
            var status = (await client.PostJsonAsync("/api/auth/passkeys/sign-in", new { credential = junk })).StatusCode;
            Assert.True(status is HttpStatusCode.Unauthorized or HttpStatusCode.BadRequest, JsonSerializer.Serialize(junk) + " answered " + status);
        }
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/auth/me")).StatusCode);
    }

    [Fact]
    public async Task A_disabled_blocked_deleted_or_locked_account_cannot_sign_in_with_its_device()
    {
        foreach (var status in new[] { "INACTIVE", "BLOCKED" })
        {
            var (user, device) = await WithDeviceAsync("status");
            await app.SetStatusAsync(user.Id, status);
            await AssertRefusedAsync(device);
            await app.SetStatusAsync(user.Id, "ACTIVE"); // reactivated: the device is still the person's own
            using var client = app.NewBrowser();
            Assert.Equal(HttpStatusCode.OK, (await client.SignInWithAsync(device)).StatusCode);
        }
        var (deleted, deletedDevice) = await WithDeviceAsync("deleted");
        await app.DbAsync(db => db.Users.Where(u => u.Id == deleted.Id).ExecuteUpdateAsync(s => s.SetProperty(u => u.DeletedAt, DateTime.UtcNow)));
        await AssertRefusedAsync(deletedDevice);
        var (locked, lockedDevice) = await WithDeviceAsync("locked");
        await app.DbAsync(db => db.Users.Where(u => u.Id == locked.Id).ExecuteUpdateAsync(s => s.SetProperty(u => u.LockoutEnd, DateTimeOffset.UtcNow.AddMinutes(10))));
        await AssertRefusedAsync(lockedDevice);
        Assert.Equal(1, await app.AuditsAsync(locked.Id, "LOGIN_LOCKED_OUT"));
    }

    [Fact]
    public async Task A_device_started_by_one_account_cannot_be_finished_by_another_and_belongs_to_one_account()
    {
        var (first, client) = await SignedInAsync("a");
        using var _ = client;
        var device = new SoftwareDevice();
        var options = await (await client.StartAddingAsync()).JsonAsync();
        var second = await app.CreateUserAsync(Email("b"), RoleKeys.Worker);
        Assert.Equal(HttpStatusCode.OK, (await client.LoginAsync(second.Email!)).StatusCode); // same browser, another person
        var refused = await client.PostJsonAsync("/api/auth/passkeys/register", new { name = "x", credential = device.Create(options) });
        Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
        Assert.Empty(await client.DevicesAsync());
        Assert.Equal(0, await app.AuditsAsync(first.Id, "PASSKEY_ADDED") + await app.AuditsAsync(second.Id, "PASSKEY_ADDED"));

        // Added by the second account, the same key cannot be added again by anyone.
        Assert.Equal(HttpStatusCode.OK, (await client.AddAsync(device)).StatusCode);
        Assert.Contains("excludeCredentials", (await (await client.StartAddingAsync()).JsonAsync()).GetRawText());
        Assert.Equal(HttpStatusCode.BadRequest, (await client.AddAsync(device)).StatusCode);
        using var other = app.NewBrowser();
        await other.LoginAsync(first.Email!);
        Assert.Equal(HttpStatusCode.BadRequest, (await other.AddAsync(device)).StatusCode);
        Assert.Empty(await other.DevicesAsync());
    }

    [Fact]
    public async Task A_person_deletes_only_their_own_devices_and_a_deleted_device_no_longer_signs_in()
    {
        var (user, device) = await WithDeviceAsync("own");
        var (_, stranger) = await SignedInAsync("stranger", RoleKeys.Admin);
        using var __ = stranger;
        Assert.Equal(HttpStatusCode.NotFound, (await stranger.DeleteDeviceAsync(device.DeviceId)).StatusCode);
        using var client = app.NewBrowser();
        Assert.Equal(HttpStatusCode.OK, (await client.SignInWithAsync(device)).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await client.DeleteDeviceAsync("not-a-device")).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteDeviceAsync(device.DeviceId)).StatusCode);
        Assert.Empty(await client.DevicesAsync());
        Assert.Equal(1, await app.AuditsAsync(user.Id, "PASSKEY_REMOVED"));
        Assert.Equal(HttpStatusCode.NotFound, (await client.DeleteDeviceAsync(device.DeviceId)).StatusCode);
        await AssertRefusedAsync(device);
    }

    [Fact]
    public async Task A_device_needs_a_short_name_and_an_account_keeps_at_most_ten()
    {
        var (_, client) = await SignedInAsync("limit");
        using var __ = client;
        foreach (var name in new[] { "", "   ", new string('x', 61), "line\nbreak" })
            Assert.Equal("INVALID_DEVICE_NAME", await (await client.AddAsync(new SoftwareDevice(), name)).ErrorCodeAsync());
        for (var i = 0; i < 10; i++) Assert.Equal(HttpStatusCode.OK, (await client.AddAsync(new SoftwareDevice(), "Device " + i)).StatusCode);
        var full = await client.StartAddingAsync();
        Assert.Equal(HttpStatusCode.Conflict, full.StatusCode);
        Assert.Equal("PASSKEY_LIMIT", await full.ErrorCodeAsync());
        Assert.Equal(10, (await client.DevicesAsync()).Length);
    }

    [Fact]
    public async Task Resetting_the_password_from_the_link_removes_the_devices_and_a_refused_reset_removes_none()
    {
        var (user, device) = await WithDeviceAsync("reset");
        string token;
        using (var scope = app.Services.CreateScope())
        {
            var users = scope.ServiceProvider.GetRequiredService<UserManager<User>>();
            token = await users.GeneratePasswordResetTokenAsync((await users.FindByIdAsync(user.Id))!);
        }
        using var client = app.NewBrowser();
        var bad = await client.PostJsonAsync("/api/auth/reset-password", new { email = user.Email, token = "wrong", newPassword = "New-Pass-5678" });
        Assert.Equal("INVALID_OR_EXPIRED_LINK", await bad.ErrorCodeAsync());
        var weak = await client.PostJsonAsync("/api/auth/reset-password", new { email = user.Email, token, newPassword = "short" });
        Assert.Equal("PASSWORD_REJECTED", await weak.ErrorCodeAsync());
        using (var still = app.NewBrowser()) Assert.Equal(HttpStatusCode.OK, (await still.SignInWithAsync(device)).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await client.PostJsonAsync("/api/auth/reset-password", new { email = user.Email, token, newPassword = "New-Pass-5678" })).StatusCode);
        await AssertRefusedAsync(device);
        Assert.Equal(1, await app.AuditsAsync(user.Id, "PASSKEYS_REMOVED"));
        Assert.Equal(HttpStatusCode.OK, (await client.LoginAsync(user.Email!, "New-Pass-5678")).StatusCode);
        Assert.Empty(await client.DevicesAsync());
    }

    [Fact]
    public async Task An_admin_password_reset_removes_the_devices_but_changing_your_own_password_keeps_them()
    {
        var (user, device) = await WithDeviceAsync("admin-reset");
        using (var self = app.NewBrowser())
        {
            await self.SignInWithAsync(device);
            Assert.Equal(HttpStatusCode.NoContent, (await self.PostJsonAsync("/api/auth/change-password", new { currentPassword = AppFixture.StrongPassword, newPassword = "Own-Choice-77" })).StatusCode);
        }
        using (var after = app.NewBrowser()) Assert.Equal(HttpStatusCode.OK, (await after.SignInWithAsync(device)).StatusCode);

        var (admin, client) = await SignedInAsync("admin", RoleKeys.Admin);
        using var _ = client;
        Assert.Equal(HttpStatusCode.OK, (await client.PostJsonAsync($"/api/admin/users/{user.Id}/reset-password")).StatusCode);
        await AssertRefusedAsync(device);
        Assert.Equal(admin.Id, await app.DbAsync(db => db.AuditLogs.Where(a => a.EntityId == user.Id && a.Action == "PASSKEYS_REMOVED").Select(a => a.ActorUserId).SingleAsync()));
    }

    [Fact]
    public async Task Only_public_data_is_stored_for_a_device()
    {
        var (user, _) = await WithDeviceAsync("stored");
        var row = await app.DbAsync(db => db.AspNetUserTokens.AsNoTracking().SingleAsync(t => t.UserId == user.Id));
        Assert.Equal("[SafePermit:Passkey]", row.LoginProvider);
        Assert.Equal(["backedUp", "backupEligible", "createdAt", "credentialId", "name", "publicKey", "signCount", "transports"],
            JsonDocument.Parse(row.Value!).RootElement.EnumerateObject().Select(p => p.Name).Order(StringComparer.Ordinal));
    }
}

[Collection("disposable-database")]
public sealed class PasskeyWithTwoStepTests(PasskeyMfaFixture app) : IClassFixture<PasskeyMfaFixture>
{
    [Fact]
    public async Task With_two_step_sign_in_a_device_needs_the_code_to_be_added_and_then_replaces_both_steps()
    {
        var admin = await app.CreateUserAsync($"pk-mfa-{Guid.NewGuid():N}@example.test", RoleKeys.Admin);
        using var client = app.NewBrowser();
        Assert.Equal("SETUP_REQUIRED", (await (await client.LoginAsync(admin.Email!)).JsonAsync()).GetProperty("mfa").GetString());
        var key = Base32.Decode((await (await client.PostJsonAsync("/api/auth/mfa/setup/start")).JsonAsync()).GetProperty("sharedKey").GetString()!.Replace(" ", ""));
        var step = Totp.StepAt(DateTimeOffset.UtcNow);
        Assert.Equal(HttpStatusCode.OK, (await client.PostJsonAsync("/api/auth/mfa/setup/confirm", new { code = Totp.Code(key, step) })).StatusCode);

        Assert.True((await client.GetFromJsonAsync<JsonElement>("/api/auth/passkeys")).GetProperty("codeRequired").GetBoolean());
        foreach (var code in new[] { null, "000000" })
        {
            var refused = await client.StartAddingAsync(code: code);
            Assert.Equal(HttpStatusCode.BadRequest, refused.StatusCode);
            Assert.Equal("MFA_CODE_INVALID", await refused.ErrorCodeAsync());
        }
        var device = new SoftwareDevice();
        Assert.Equal(HttpStatusCode.OK, (await client.AddAsync(device, code: Totp.Code(key, step + 1))).StatusCode);

        using var other = app.NewBrowser();
        // A started device sign-in is not a half-finished two-step sign-in.
        await other.PostJsonAsync("/api/auth/passkeys/sign-in/options");
        Assert.Equal(HttpStatusCode.Unauthorized, (await other.PostJsonAsync("/api/auth/mfa/challenge", new { code = Totp.Code(key, step + 1) })).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await other.SignInWithAsync(device)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await other.GetAsync("/api/admin/users")).StatusCode);
        // The password alone still owes the second step.
        using var byPassword = app.NewBrowser();
        Assert.Equal("CODE_REQUIRED", (await (await byPassword.LoginAsync(admin.Email!)).JsonAsync()).GetProperty("mfa").GetString());
    }
}
