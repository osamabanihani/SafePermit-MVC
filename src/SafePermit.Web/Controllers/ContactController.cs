using System.ComponentModel.DataAnnotations;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Web.Security;

namespace SafePermit.Web.Controllers;

public sealed record ContactRequest([Required, StringLength(80)] string Name, [Required, StringLength(100)] string Email, [Required] string Topic, [Required, StringLength(800)] string Message);
public sealed record ContactMessageView(string Id, string Name, string Email, string Topic, string Message, DateTime CreatedAt, DateTime? ReadAt);

/// <summary>
/// The Contact Us form (public, rate limited, CSRF protected) and the Admin inbox. A message is stored on the server with the time it arrived; an Admin marks it read.
/// </summary>
[ApiController]
[AutoValidateAntiforgeryToken]
public sealed class ContactController(SafePermitDbContext db, AuditWriter audit) : ControllerBase
{
    private static readonly string[] Topics = ["General question", "Permit workflow", "Safety and risk", "Technical support"];

    [HttpPost("api/contact")]
    [AllowAnonymous]
    [EnableRateLimiting(AuthSetup.ContactRateLimit)]
    public async Task<IActionResult> Submit([FromBody] ContactRequest request, CancellationToken cancel)
    {
        var name = (request.Name ?? "").Trim(); var email = (request.Email ?? "").Trim(); var message = (request.Message ?? "").Trim();
        if (!ModelState.IsValid || name.Length is 0 or > 80 || email.Length > 100 || !System.Text.RegularExpressions.Regex.IsMatch(email, @"^[^\s@]+@[^\s@]+\.[^\s@]+$") || !Topics.Contains(request.Topic) || message.Length is < 10 or > 800)
            return BadRequest(new ErrorResponse("INVALID_MESSAGE", "Enter your name, a valid email, a topic and a message of 10 to 800 characters."));
        var organizationId = await db.Organizations.OrderBy(o => o.CreatedAt).Select(o => o.Id).FirstOrDefaultAsync(cancel);
        var row = new ContactMessage { OrganizationId = organizationId, Name = name, Email = email, Topic = request.Topic, Message = message, SubmittedById = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value };
        db.ContactMessages.Add(row);
        await db.SaveChangesAsync(cancel);
        return Created($"/api/admin/messages/{row.Id}", new { id = row.Id });
    }

    [HttpGet("api/admin/messages")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> List(CancellationToken cancel) =>
        Ok(await db.ContactMessages.AsNoTracking().OrderByDescending(m => m.CreatedAt).Select(m => new ContactMessageView(m.Id, m.Name, m.Email, m.Topic, m.Message, m.CreatedAt, m.ReadAt)).ToListAsync(cancel));

    [HttpPost("api/admin/messages/{id}/read")]
    [Authorize(Policy = Policies.Admin)]
    public async Task<IActionResult> MarkRead(string id, CancellationToken cancel)
    {
        var row = await db.ContactMessages.SingleOrDefaultAsync(m => m.Id == id, cancel);
        if (row is null) return NotFound(new ErrorResponse("MESSAGE_NOT_FOUND", "No such message."));
        if (row.ReadAt is null)
        {
            row.ReadAt = DateTime.UtcNow; row.ReadById = User.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)!.Value; row.UpdatedAt = DateTime.UtcNow; row.Version += 1;
            audit.Add("CONTACT_MESSAGE_READ", row.ReadById, "contact_message", id);
            await db.SaveChangesAsync(cancel);
        }
        return Ok(new ContactMessageView(row.Id, row.Name, row.Email, row.Topic, row.Message, row.CreatedAt, row.ReadAt));
    }
}
