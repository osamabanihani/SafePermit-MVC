using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Migrations;

namespace SafePermit.Web.Permits;

/// <summary>
/// The company's choice of work types that need a safety passport. Off unless <c>Safety:PassportRequirements:Enabled</c> is on; it needs the
/// feature migration <see cref="AddPassportRequirements"/>. On without the migration, the safety review blocks instead of passing unchecked.
/// </summary>
public sealed class PassportRequirements(SafePermitDbContext db, IConfiguration configuration)
{
    public const string Switch = "Safety:PassportRequirements:Enabled";

    public bool Enabled => configuration.GetValue(Switch, false);

    public async Task<bool> InstalledAsync(CancellationToken cancel) =>
        (await db.Database.GetAppliedMigrationsAsync(cancel)).Contains(AddPassportRequirements.Id);

    /// <summary>Whether a permit of this type needs a passport. On but not installed counts as needed, so nothing passes unchecked.</summary>
    public async Task<bool> AppliesToAsync(string permitTypeId, CancellationToken cancel) =>
        Enabled && (!await InstalledAsync(cancel) || await db.PermitTypePassportRequirements.AsNoTracking().AnyAsync(r => r.PermitTypeId == permitTypeId, cancel));
}
