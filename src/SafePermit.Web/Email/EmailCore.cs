using System.Net;
using System.Net.Mail;
using System.Security.Cryptography;
using System.Text;
using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;

namespace SafePermit.Web.Email;

public sealed record EmailMessage(string To, string Subject, string Body);

/// <summary>A send failed. Permanent means retrying cannot help (bad address, mailbox refused); Category is a short fixed word that is safe to store and log (never provider text).</summary>
public sealed class EmailSendException(string category, bool permanent) : Exception(category)
{
    public string Category { get; } = category;
    public bool Permanent { get; } = permanent;
}

/// <summary>Sends one message. Implementations hold the provider credentials (server configuration only) and must not log them or the message.</summary>
public interface IEmailSender
{
    bool Configured { get; }
    Task SendAsync(EmailMessage message, CancellationToken cancel);
}

/// <summary>
/// SMTP delivery with the framework client (no extra dependency): Email:Smtp:Host, Port (587), Security (starttls | none; none is for a local test relay only), Username, Password,
/// Email:FromAddress, Email:FromName. Messages are plain text, headers are validated (no line breaks), failures become fixed category words.
/// </summary>
public sealed class SmtpEmailSender(IConfiguration configuration) : IEmailSender
{
    public bool Configured => !string.IsNullOrWhiteSpace(configuration["Email:Smtp:Host"]) && MailAddress.TryCreate(configuration["Email:FromAddress"], out _);

    public async Task SendAsync(EmailMessage message, CancellationToken cancel)
    {
        if (!Configured) throw new EmailSendException("not-configured", permanent: false);
        MailMessage mail;
        try
        {
            mail = new MailMessage { From = new MailAddress(configuration["Email:FromAddress"]!, EmailText.Header(configuration["Email:FromName"] ?? "SafePermit", 80)), Subject = EmailText.Header(message.Subject, 200), Body = message.Body, IsBodyHtml = false, SubjectEncoding = Encoding.UTF8, BodyEncoding = Encoding.UTF8 };
            mail.To.Add(new MailAddress(message.To));
        }
        catch (FormatException) { throw new EmailSendException("bad-address", permanent: true); }
        using var _ = mail;
        var security = (configuration["Email:Smtp:Security"] ?? "starttls").ToLowerInvariant();
        using var client = new SmtpClient(configuration["Email:Smtp:Host"], configuration.GetValue("Email:Smtp:Port", 587))
        {
            EnableSsl = security != "none", DeliveryMethod = SmtpDeliveryMethod.Network, Timeout = configuration.GetValue("Email:Smtp:TimeoutSeconds", 20) * 1000,
        };
        if (!string.IsNullOrEmpty(configuration["Email:Smtp:Username"])) client.Credentials = new NetworkCredential(configuration["Email:Smtp:Username"], configuration["Email:Smtp:Password"]);
        try { await client.SendMailAsync(mail, cancel); }
        catch (SmtpFailedRecipientException) { throw new EmailSendException("recipient-refused", permanent: true); }
        catch (SmtpException e) when (e.StatusCode is SmtpStatusCode.MailboxUnavailable or SmtpStatusCode.MailboxNameNotAllowed or SmtpStatusCode.UserNotLocalTryAlternatePath or SmtpStatusCode.ExceededStorageAllocation)
        { throw new EmailSendException("recipient-refused", permanent: true); }
        catch (SmtpException e) when (e.StatusCode is SmtpStatusCode.ClientNotPermitted or SmtpStatusCode.MustIssueStartTlsFirst) { throw new EmailSendException("smtp-auth", permanent: false); }
        catch (SmtpException) { throw new EmailSendException("smtp-error", permanent: false); }
        catch (OperationCanceledException) when (!cancel.IsCancellationRequested) { throw new EmailSendException("timeout", permanent: false); }
        catch (Exception e) when (e is System.IO.IOException or InvalidOperationException or System.Net.Sockets.SocketException) { throw new EmailSendException("connection", permanent: false); }
    }
}

public static class EmailText
{
    /// <summary>A header value (subject, display name): control characters and line breaks removed so nothing can inject extra headers.</summary>
    public static string Header(string value, int max)
    {
        var clean = new string((value ?? "").Where(c => !char.IsControl(c)).ToArray()).Trim();
        return clean.Length <= max ? clean : clean[..max];
    }

    public static string Money(long minor, string currency) => currency == "JOD" ? $"{minor / 1000m:0.000} JOD" : $"{minor / 100m:0.00} {currency}";
}

/// <summary>Where links in emails point. Always the configured PublicBaseUrl: the Host header of a request is never trusted for a link that carries a token.</summary>
public static class PublicLinks
{
    public static string? Base(IConfiguration configuration, IHostEnvironment environment, HttpRequest? request)
    {
        var configured = configuration["PublicBaseUrl"];
        if (!string.IsNullOrWhiteSpace(configured)) return configured.TrimEnd('/');
        return environment.IsDevelopment() && request is not null ? $"{request.Scheme}://{request.Host}" : null;
    }
}

/// <summary>
/// Puts mail in the outbox. A row is added to the caller's unit of work (committed together with the event that caused it), is unique per idempotency key (the same event never mails
/// twice) and is only created when a provider is configured. Nothing here sends: the dispatcher does, with retries.
/// </summary>
public sealed class EmailQueue(SafePermitDbContext db, IEmailSender sender)
{
    public bool Enabled => sender.Configured;

    public async Task<bool> AddAsync(string kind, string? to, string subject, string body, string dedupeKey, CancellationToken cancel = default)
    {
        if (!Enabled || string.IsNullOrWhiteSpace(to)) return false;
        to = to.Trim();
        if (to.Length > 254 || !MailAddress.TryCreate(to, out var parsed) || parsed.Address != to) return false;
        var key = dedupeKey.Length <= 120 ? dedupeKey : Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(dedupeKey))).ToLowerInvariant();
        if (db.EmailOutbox.Local.Any(e => e.DedupeKey == key) || await db.EmailOutbox.AnyAsync(e => e.DedupeKey == key, cancel)) return false;
        db.EmailOutbox.Add(new EmailOutbox { Kind = kind, DedupeKey = key, ToAddress = to, Subject = EmailText.Header(subject, 200), BodyText = body, NextAttemptAt = DateTime.UtcNow });
        return true;
    }

    /// <summary>Adds and saves on its own (for callers with no other change to commit). A lost race on the key counts as "already queued".</summary>
    public async Task<bool> AddAndSaveAsync(string kind, string? to, string subject, string body, string dedupeKey, CancellationToken cancel = default)
    {
        if (!await AddAsync(kind, to, subject, body, dedupeKey, cancel)) return false;
        try { await db.SaveChangesAsync(cancel); return true; }
        catch (DbUpdateException) { db.ChangeTracker.Clear(); return false; }
    }
}

/// <summary>
/// Delivers due outbox rows. A row is claimed by an atomic attempt-counter update (two instances cannot both send it), failures back off (1, 5, 30, 120, 360 minutes), a permanent
/// failure or the sixth failed attempt makes it DEAD, and the message text is erased once the row is SENT or DEAD. Only fixed category words are stored or logged, never the address,
/// the text or provider replies.
/// </summary>
public sealed class EmailDispatcher(SafePermitDbContext db, IEmailSender sender, ILogger<EmailDispatcher> logger)
{
    public const int MaxAttempts = 6;
    private static readonly int[] BackoffMinutes = [1, 5, 30, 120, 360];

    public async Task<(int Sent, int Retrying, int Dead)> DispatchDueAsync(int batch, CancellationToken cancel)
    {
        if (!sender.Configured) return (0, 0, 0);
        int sent = 0, retrying = 0, dead = 0;
        var now = DateTime.UtcNow;
        var due = await db.EmailOutbox.AsNoTracking().Where(e => e.Status == "PENDING" && e.NextAttemptAt <= now).OrderBy(e => e.NextAttemptAt).Take(batch).Select(e => new { e.Id, e.Attempts }).ToListAsync(cancel);
        foreach (var item in due)
        {
            var attempts = item.Attempts;
            // Claim: only one dispatcher moves the attempt counter; the lease keeps the row away from others while this send is running.
            var claimed = await db.EmailOutbox.Where(e => e.Id == item.Id && e.Status == "PENDING" && e.Attempts == attempts)
                .ExecuteUpdateAsync(s => s.SetProperty(e => e.Attempts, attempts + 1).SetProperty(e => e.NextAttemptAt, DateTime.UtcNow.AddMinutes(5)), cancel);
            if (claimed == 0) continue;
            var row = await db.EmailOutbox.AsNoTracking().SingleAsync(e => e.Id == item.Id, cancel);
            try
            {
                if (string.IsNullOrEmpty(row.BodyText)) throw new EmailSendException("empty", permanent: true);
                await sender.SendAsync(new EmailMessage(row.ToAddress, row.Subject, row.BodyText), cancel);
                await db.EmailOutbox.Where(e => e.Id == row.Id).ExecuteUpdateAsync(s => s.SetProperty(e => e.Status, "SENT").SetProperty(e => e.SentAt, DateTime.UtcNow).SetProperty(e => e.BodyText, (string?)null).SetProperty(e => e.LastError, (string?)null), cancel);
                sent++;
            }
            catch (Exception error) when (error is not OperationCanceledException || !cancel.IsCancellationRequested)
            {
                var failure = error as EmailSendException ?? new EmailSendException("error", permanent: false);
                var attemptNumber = attempts + 1;
                if (failure.Permanent || attemptNumber >= MaxAttempts)
                {
                    await db.EmailOutbox.Where(e => e.Id == row.Id).ExecuteUpdateAsync(s => s.SetProperty(e => e.Status, "DEAD").SetProperty(e => e.BodyText, (string?)null).SetProperty(e => e.LastError, failure.Category), cancel);
                    dead++;
                    logger.LogWarning("Email {Id} ({Kind}) given up after {Attempts} attempt(s): {Category}", row.Id, row.Kind, attemptNumber, failure.Category);
                }
                else
                {
                    var next = DateTime.UtcNow.AddMinutes(BackoffMinutes[Math.Min(attempts, BackoffMinutes.Length - 1)]);
                    await db.EmailOutbox.Where(e => e.Id == row.Id).ExecuteUpdateAsync(s => s.SetProperty(e => e.NextAttemptAt, next).SetProperty(e => e.LastError, failure.Category), cancel);
                    retrying++;
                    logger.LogInformation("Email {Id} ({Kind}) will be retried: {Category}", row.Id, row.Kind, failure.Category);
                }
            }
        }
        return (sent, retrying, dead);
    }
}

/// <summary>Runs the dispatcher on a timer (Email:DispatchIntervalSeconds, default 15, 0 = off).</summary>
public sealed class EmailDispatchService(IServiceScopeFactory scopes, IConfiguration configuration, ILogger<EmailDispatchService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stopping)
    {
        var seconds = configuration.GetValue("Email:DispatchIntervalSeconds", 15);
        if (seconds <= 0 || string.IsNullOrWhiteSpace(configuration.GetConnectionString("SafePermit"))) return;
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(Math.Max(1, seconds)));
        do
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var dispatcher = scope.ServiceProvider.GetRequiredService<EmailDispatcher>();
                var batch = Math.Max(1, configuration.GetValue("Email:DispatchBatch", 25));
                // A burst (for example a whole shift released at once) is worked off in this tick, a bounded number of batches at a time.
                for (var round = 0; round < 20; round++)
                {
                    var (sent, retrying, dead) = await dispatcher.DispatchDueAsync(batch, stopping);
                    if (sent + retrying + dead < batch) break;
                }
            }
            catch (OperationCanceledException) when (stopping.IsCancellationRequested) { }
            catch (Exception error) { logger.LogWarning("Email dispatch failed and will run again: {Error}", error.GetType().Name); }
        }
        while (await timer.WaitForNextTickAsync(stopping));
    }
}
