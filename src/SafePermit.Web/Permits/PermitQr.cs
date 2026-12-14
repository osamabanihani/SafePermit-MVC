using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using QRCoder;
using SafePermit.Data;
using SafePermit.Web.Controllers;
using SafePermit.Web.Security;

namespace SafePermit.Web.Permits;

/// <summary>
/// Signed permit QR codes. The code holds only a link with the permit's random id and a signature (HMAC-SHA256 with the server key Qr:SigningKey);
/// nothing sensitive is inside, and what a scan shows is read from the server at scan time. A forged or altered code verifies as nothing.
/// </summary>
public sealed class PermitQrService(IConfiguration configuration)
{
    private byte[]? Key => configuration["Qr:SigningKey"] is { Length: >= 32 } k ? Encoding.UTF8.GetBytes(k) : null;
    public bool Configured => Key is not null;

    private static string Mac(byte[] key, string id) =>
        Convert.ToBase64String(HMACSHA256.HashData(key, Encoding.UTF8.GetBytes("permit-qr:v1:" + id))[..16]).TrimEnd('=').Replace('+', '-').Replace('/', '_');

    public string Token(string permitId) => permitId + "." + Mac(Key ?? throw new InvalidOperationException("Qr:SigningKey is not configured."), permitId);

    /// <summary>The permit id inside a genuine token, or null for anything else (wrong signature, wrong shape, no key).</summary>
    public string? Verify(string? token)
    {
        var key = Key;
        if (key is null || token is null || token.Length > 120) return null;
        var dot = token.IndexOf('.');
        if (dot != 36 || !Guid.TryParseExact(token[..36], "D", out _)) return null;
        var id = token[..36];
        return CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(Mac(key, id)), Encoding.UTF8.GetBytes(token[(dot + 1)..])) ? id : null;
    }

    public static string Svg(string url)
    {
        using var generator = new QRCodeGenerator();
        using var data = generator.CreateQrCode(url, QRCodeGenerator.ECCLevel.M);
        return new SvgQRCode(data).GetGraphic(6, "#000000", "#ffffff", drawQuietZones: true, sizingMode: SvgQRCode.SizingMode.ViewBoxAttribute);
    }
}

/// <summary>What anyone who scans a permit QR may see: no names of people, no free text, only the live standing of the permit.</summary>
[ApiController]
[Route("api/verify")]
public sealed class PermitVerifyController(SafePermitDbContext db, PermitQrService qr) : ControllerBase
{
    [HttpGet("permit")]
    [AllowAnonymous]
    [EnableRateLimiting(AuthSetup.VerifyRateLimit)]
    public async Task<IActionResult> Permit([FromQuery(Name = "t")] string? token, CancellationToken cancel)
    {
        Response.Headers.CacheControl = "no-store";
        if (!qr.Configured) return StatusCode(StatusCodes.Status503ServiceUnavailable, new ErrorResponse("QR_NOT_CONFIGURED", "Permit QR verification is not configured."));
        var id = qr.Verify(token);
        var row = id is null ? null : await (from p in db.Permits.AsNoTracking()
                                             join t in db.PermitTypes on p.PermitTypeId equals t.Id
                                             join s in db.Sites on p.SiteId equals s.Id
                                             join a in db.WorkAreas on p.WorkAreaId equals a.Id
                                             where p.Id == id
                                             select new { p.PermitNumber, p.Status, p.PlannedStartAt, p.PlannedEndAt, Type = t.Name, Site = s.Name, Area = a.Name }).SingleOrDefaultAsync(cancel);
        // Same answer for a forged code and for a permit that no longer exists.
        if (row is null) return NotFound(new ErrorResponse("NOT_VERIFIED", "This code is not a genuine SafePermit permit code."));
        var now = DateTime.UtcNow;
        var authorized = row.Status == PermitStatus.Active && row.PlannedStartAt <= now && row.PlannedEndAt > now;
        return Ok(new
        {
            verified = true, permitNumber = row.PermitNumber, status = row.Status, authorized,
            validFrom = DateTime.SpecifyKind(row.PlannedStartAt, DateTimeKind.Utc), validUntil = DateTime.SpecifyKind(row.PlannedEndAt, DateTimeKind.Utc),
            workType = row.Type, site = row.Site, area = row.Area, checkedAt = now,
        });
    }
}
