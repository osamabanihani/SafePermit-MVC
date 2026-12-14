using System.Net;
using System.Net.Sockets;
using System.Text;
using Microsoft.Extensions.Configuration;
using SafePermit.Web.Email;

namespace SafePermit.Web.Tests;

/// <summary>
/// The real SmtpEmailSender (the framework SMTP client) talking to a MOCK SMTP server on localhost. It shows what goes on the wire (addresses, sanitised headers, body) and how
/// refusals, outages and silence become categories. It does not show that any real mail service accepts or delivers the message.
/// </summary>
public sealed class SmtpSenderTests
{
    private sealed class FakeSmtpServer : IAsyncDisposable
    {
        private readonly TcpListener _listener = new(IPAddress.Loopback, 0);
        private readonly CancellationTokenSource _stop = new();
        public int Port => ((IPEndPoint)_listener.LocalEndpoint).Port;
        public readonly List<string> Data = [];
        public readonly List<string> Recipients = [];
        public string? RejectRecipientWith; public bool Silent;

        public FakeSmtpServer() { _listener.Start(); _ = Task.Run(Accept); }

        private async Task Accept()
        {
            while (!_stop.IsCancellationRequested)
            {
                TcpClient client;
                try { client = await _listener.AcceptTcpClientAsync(_stop.Token); } catch { return; }
                _ = Task.Run(() => Serve(client));
            }
        }

        private async Task Serve(TcpClient client)
        {
            using var _ = client;
            var stream = client.GetStream();
            var reader = new StreamReader(stream, Encoding.ASCII); var writer = new StreamWriter(stream, Encoding.ASCII) { NewLine = "\r\n", AutoFlush = true };
            if (Silent) { await Task.Delay(10000, _stop.Token).ContinueWith(_ => { }); return; }
            await writer.WriteLineAsync("220 fake.smtp ready");
            string? line;
            while ((line = await reader.ReadLineAsync()) is not null)
            {
                var cmd = line.ToUpperInvariant();
                if (cmd.StartsWith("EHLO") || cmd.StartsWith("HELO")) await writer.WriteLineAsync("250 fake.smtp");
                else if (cmd.StartsWith("MAIL FROM")) await writer.WriteLineAsync("250 ok");
                else if (cmd.StartsWith("RCPT TO")) { Recipients.Add(line); await writer.WriteLineAsync(RejectRecipientWith ?? "250 ok"); }
                else if (cmd == "DATA")
                {
                    await writer.WriteLineAsync("354 go ahead");
                    var sb = new StringBuilder(); string? l;
                    while ((l = await reader.ReadLineAsync()) is not null && l != ".") sb.AppendLine(l);
                    lock (Data) Data.Add(sb.ToString());
                    await writer.WriteLineAsync("250 queued");
                }
                else if (cmd == "QUIT") { await writer.WriteLineAsync("221 bye"); break; }
                else await writer.WriteLineAsync("250 ok");
            }
        }

        public async ValueTask DisposeAsync() { _stop.Cancel(); _listener.Stop(); await Task.CompletedTask; }
    }

    private static SmtpEmailSender Sender(int port, int timeoutSeconds = 20, string host = "127.0.0.1") => new(new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
    {
        ["Email:Smtp:Host"] = host, ["Email:Smtp:Port"] = port.ToString(), ["Email:Smtp:Security"] = "none", ["Email:FromAddress"] = "no-reply@safepermit.test", ["Email:FromName"] = "SafePermit\r\nBcc: spy@evil.test",
        ["Email:Smtp:TimeoutSeconds"] = timeoutSeconds.ToString(),
    }).Build());

    [Fact]
    public async Task A_message_goes_out_with_clean_headers_and_the_body_intact()
    {
        await using var server = new FakeSmtpServer();
        await Sender(server.Port).SendAsync(new EmailMessage("worker@company.test", "Permit PTW-1: approved\r\nBcc: spy@evil.test", "Line one\nLine two with ünïcode"), default);
        var data = Assert.Single(server.Data);
        Assert.Contains("To: worker@company.test", data);
        Assert.Contains("From: ", data); Assert.Contains("no-reply@safepermit.test", data);
        // The line breaks are removed, so what an attacker typed stays text inside the subject / display name and never becomes a header of its own.
        Assert.DoesNotContain(data.Split('\n'), line => line.TrimStart().StartsWith("Bcc", StringComparison.OrdinalIgnoreCase));
        Assert.Contains("Subject:", data); Assert.Single(server.Recipients);
        // UTF-8 bodies travel base64-encoded: decode the part after the headers and compare.
        var headerEnd = data.IndexOf("\n\n", StringComparison.Ordinal) >= 0 ? data.IndexOf("\n\n", StringComparison.Ordinal) : data.IndexOf("\r\n\r\n", StringComparison.Ordinal);
        var encoded = new string(data[(headerEnd + 2)..].Where(c => !char.IsWhiteSpace(c)).ToArray());
        Assert.Contains("Line one", Encoding.UTF8.GetString(Convert.FromBase64String(encoded)));
        Assert.Contains("ünïcode", Encoding.UTF8.GetString(Convert.FromBase64String(encoded)));
    }

    [Fact]
    public async Task A_refused_mailbox_is_permanent_a_busy_server_is_temporary_and_a_dead_server_or_silence_are_categories_not_exceptions_with_details()
    {
        await using (var refusing = new FakeSmtpServer { RejectRecipientWith = "550 5.1.1 no such user" })
        {
            var e = await Assert.ThrowsAsync<EmailSendException>(() => Sender(refusing.Port).SendAsync(new EmailMessage("gone@company.test", "S", "B"), default));
            Assert.Equal(("recipient-refused", true), (e.Category, e.Permanent));
        }
        await using (var busy = new FakeSmtpServer { RejectRecipientWith = "451 4.3.0 try again later" })
        {
            var e = await Assert.ThrowsAsync<EmailSendException>(() => Sender(busy.Port).SendAsync(new EmailMessage("a@company.test", "S", "B"), default));
            Assert.False(e.Permanent);
        }
        var closed = new TcpListener(IPAddress.Loopback, 0); closed.Start(); var deadPort = ((IPEndPoint)closed.LocalEndpoint).Port; closed.Stop();
        var down = await Assert.ThrowsAsync<EmailSendException>(() => Sender(deadPort).SendAsync(new EmailMessage("a@company.test", "S", "B"), default));
        Assert.False(down.Permanent); Assert.DoesNotContain("company.test", down.ToString());
        await using var silent = new FakeSmtpServer { Silent = true };
        var slow = await Assert.ThrowsAsync<EmailSendException>(() => Sender(silent.Port, timeoutSeconds: 1).SendAsync(new EmailMessage("a@company.test", "S", "B"), default));
        Assert.False(slow.Permanent);
    }

    [Fact]
    public async Task A_malformed_address_is_refused_before_anything_is_sent_and_an_unconfigured_sender_says_so()
    {
        await using var server = new FakeSmtpServer();
        var e = await Assert.ThrowsAsync<EmailSendException>(() => Sender(server.Port).SendAsync(new EmailMessage("not an address", "S", "B"), default));
        Assert.True(e.Permanent); Assert.Empty(server.Data);
        var none = new SmtpEmailSender(new ConfigurationBuilder().Build());
        Assert.False(none.Configured);
        Assert.Equal("not-configured", (await Assert.ThrowsAsync<EmailSendException>(() => none.SendAsync(new EmailMessage("a@b.test", "S", "B"), default))).Category);
    }
}
