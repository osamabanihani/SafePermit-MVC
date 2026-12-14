using SafePermit.Data;

namespace SafePermit.Web.Permits;

/// <summary>Every minute (Permits:ExpiryCheckSeconds), turns Approved, Active and Stopped permits whose scheduled end has passed into Expired (audited as a system action).</summary>
public sealed class PermitExpiryService(IServiceScopeFactory scopes, IConfiguration configuration, ILogger<PermitExpiryService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stopping)
    {
        if (string.IsNullOrWhiteSpace(configuration.GetConnectionString("SafePermit"))) return;
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(Math.Max(1, configuration.GetValue("Permits:ExpiryCheckSeconds", 60))));
        do
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                var changed = await scope.ServiceProvider.GetRequiredService<PermitService>().ExpireOverdueAsync(cancel: stopping);
                if (changed > 0) logger.LogInformation("Expired {Count} overdue permit(s).", changed);
            }
            catch (OperationCanceledException) when (stopping.IsCancellationRequested) { }
            catch (Exception error) { logger.LogWarning(error, "The permit expiry check failed and will run again."); }
        }
        while (await timer.WaitForNextTickAsync(stopping));
    }
}
