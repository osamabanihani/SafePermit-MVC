using System.Text.RegularExpressions;
using Microsoft.Data.SqlClient;

namespace SafePermit.Install;

/// <summary>A refusal: nothing was executed against the target.</summary>
public sealed class RefusedException(string code, string message) : Exception(message)
{
    public string Code { get; } = code;
}

/// <summary>One server and one database, both named by the operator. There is no default for either, and some names are refused before any connection is opened.</summary>
public sealed record Target(string Server, string Database, bool TrustServerCertificate)
{
    /// <summary>
    /// For the disposable-database tests only (document 77, section 8.5): the connection acts as this database user that has no login, so that the real preflight and refusals can be observed with restricted rights.
    /// It can only lower rights, it is not reachable from the command line, and it is refused for any database that is not named SafePermit_Test_*.
    /// </summary>
    internal string? ActAs { get; init; }

    private static readonly string[] Refused = ["SafePermit_Dev", "master", "model", "msdb", "tempdb"];

    public static Target Create(string? server, string? database, bool trustServerCertificate)
    {
        if (string.IsNullOrWhiteSpace(server)) throw new RefusedException("SERVER_REQUIRED", "Name the server with --server. There is no default.");
        if (string.IsNullOrWhiteSpace(database)) throw new RefusedException("DATABASE_REQUIRED", "Name the database with --database. There is no default.");
        if (!Regex.IsMatch(server, @"^[A-Za-z0-9_.,()\\:-]{1,128}$")) throw new RefusedException("SERVER_NAME", "The server name contains characters that are not accepted.");
        if (!Regex.IsMatch(database, @"\A[A-Za-z0-9_]{1,128}\z")) throw new RefusedException("DATABASE_NAME", "The database name may use letters, digits and underscore only.");
        if (Refused.Contains(database, StringComparer.OrdinalIgnoreCase)) throw new RefusedException("DATABASE_REFUSED", $"{database} is never a target of this tool.");
        return new Target(server, database, trustServerCertificate);
    }

    /// <summary>Windows authentication as the identity running the tool. No password is accepted, stored or printed.</summary>
    public string ConnectionString => new SqlConnectionStringBuilder
    {
        DataSource = Server, InitialCatalog = Database, IntegratedSecurity = true, TrustServerCertificate = TrustServerCertificate,
        Pooling = false, ApplicationName = "SafePermit.Install", ConnectTimeout = 30,
    }.ConnectionString;
}
