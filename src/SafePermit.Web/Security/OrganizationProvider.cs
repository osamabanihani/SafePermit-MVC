using Microsoft.EntityFrameworkCore;
using SafePermit.Data;
using SafePermit.Data.Entities;

namespace SafePermit.Web.Security;

/// <summary>
/// One company per installation. The organizations row is internal ownership data that the schema requires; it is created on first use
/// with a neutral name (never an invented customer) and is edited from the company settings.
/// </summary>
public sealed class OrganizationProvider(SafePermitDbContext db)
{
    private Organization? _cached;

    public async Task<Organization> GetOrCreateAsync(CancellationToken cancel = default)
    {
        if (_cached is not null) return _cached;
        var organization = await db.Organizations.OrderBy(o => o.CreatedAt).FirstOrDefaultAsync(cancel);
        if (organization is null)
        {
            organization = new Organization { LegalName = "Company", DisplayName = "Company", Slug = "company" };
            db.Organizations.Add(organization);
            await db.SaveChangesAsync(cancel);
        }
        return _cached = organization;
    }

    public async Task<Organization?> FindAsync(CancellationToken cancel = default) =>
        _cached ??= await db.Organizations.OrderBy(o => o.CreatedAt).FirstOrDefaultAsync(cancel);
}
