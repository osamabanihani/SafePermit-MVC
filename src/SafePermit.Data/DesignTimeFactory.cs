using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Design;

namespace SafePermit.Data;

/// <summary>
/// Used only by `dotnet ef`. Adding or scripting a migration never connects to a database. To apply migrations, set the
/// SAFEPERMIT_CONNECTION environment variable for that one command; no connection string is stored in the repository.
/// </summary>
public class DesignTimeFactory : IDesignTimeDbContextFactory<SafePermitDbContext>
{
    public SafePermitDbContext CreateDbContext(string[] args)
    {
        var connection = Environment.GetEnvironmentVariable("SAFEPERMIT_CONNECTION")
            ?? "Server=(local);Database=SafePermit_Design_Only;Trusted_Connection=True;TrustServerCertificate=True";
        var options = new DbContextOptionsBuilder<SafePermitDbContext>().UseSqlServer(connection).Options;
        return new SafePermitDbContext(options);
    }
}
