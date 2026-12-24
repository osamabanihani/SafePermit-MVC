namespace SafePermit.Data.Migrations;

/// <summary>
/// Migrations that only one switched feature needs. They are part of the normal chain (a plain update applies them), but:
/// the install tool's reviewed target stops before them and never applies them; the deployment check reports them as failures only while
/// their switch is on; and PTW readiness does not count them, since they are not PTW infrastructure. The feature itself refuses to work
/// without its migration (it fails closed) instead of running untracked.
/// </summary>
public static class FeatureMigrations
{
    /// <summary>Migration id to the configuration switch that needs it, in chain order.</summary>
    public static readonly IReadOnlyList<(string Migration, string Switch)> All =
    [
        (AddSessionLastActivity.Id, "Auth:Sessions:Enabled"),
        (AddPayPalPayments.Id, "Payments:PayPal:Enabled"),
        (AddPassportRequirements.Id, "Safety:PassportRequirements:Enabled"),
    ];

    public static bool Contains(string migration) => All.Any(m => m.Migration == migration);
}
