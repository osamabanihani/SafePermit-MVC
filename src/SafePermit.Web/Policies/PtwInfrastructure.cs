using System.Data;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.Mvc.Filters;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata;
using SafePermit.Data;
using SafePermit.Data.Entities;

namespace SafePermit.Web.PolicyRecords;

public sealed record PtwInfrastructureState(bool PoliciesAvailable, bool ConfigurationAvailable,
    string[] MissingMigrations, string[] MissingPolicyObjects, string[] MissingConfigurationObjects);

/// <summary>Read-only, request-scoped metadata probe. Never migrates, seeds or queries a missing application table.</summary>
public sealed class PtwInfrastructure(SafePermitDbContext db)
{
    public const string S4Migration = "20261108181636_AddInertPtwPolicies";
    private Task<PtwInfrastructureState>? _state;
    public Task<PtwInfrastructureState> ReadAsync(CancellationToken cancel) => _state ??= ReadCoreAsync(cancel);

    private HashSet<string> Requirements(params Type[] types)
    {
        var required = new HashSet<string>(StringComparer.Ordinal);
        foreach (var type in types)
        {
            var entity = db.Model.FindEntityType(type)!;
            var table = entity.GetTableName()!;
            var store = StoreObjectIdentifier.Table(table, entity.GetSchema());
            required.Add("TABLE:dbo." + table);
            foreach (var property in entity.GetProperties()) required.Add("COLUMN:dbo." + table + "." + property.GetColumnName(store));
            foreach (var key in entity.GetKeys()) required.Add("KEY:" + key.GetName());
            foreach (var key in entity.GetForeignKeys()) required.Add("FK:" + key.GetConstraintName());
            foreach (var index in entity.GetIndexes().Where(index => index.IsUnique)) required.Add("INDEX:" + table + ":" + index.GetDatabaseName());
        }
        return required;
    }

    private async Task<PtwInfrastructureState> ReadCoreAsync(CancellationToken cancel)
    {
        var objects = new HashSet<string>(StringComparer.Ordinal);
        var applied = new HashSet<string>(StringComparer.Ordinal);
        var connection = db.Database.GetDbConnection();
        var opened = connection.State != ConnectionState.Open;
        try
        {
            if (opened) await connection.OpenAsync(cancel);
            await using var command = connection.CreateCommand();
            command.CommandText = """
SELECT 'TABLE:dbo.'+t.name FROM sys.tables t WHERE SCHEMA_NAME(t.schema_id)='dbo'
UNION ALL SELECT 'COLUMN:dbo.'+t.name+'.'+c.name FROM sys.columns c JOIN sys.tables t ON c.object_id=t.object_id WHERE SCHEMA_NAME(t.schema_id)='dbo'
UNION ALL SELECT 'KEY:'+k.name FROM sys.key_constraints k WHERE SCHEMA_NAME(k.schema_id)='dbo'
UNION ALL SELECT 'FK:'+f.name FROM sys.foreign_keys f WHERE SCHEMA_NAME(f.schema_id)='dbo' AND f.is_disabled=0 AND f.is_not_trusted=0 AND f.delete_referential_action=0
UNION ALL SELECT 'INDEX:'+t.name+':'+i.name FROM sys.indexes i JOIN sys.tables t ON i.object_id=t.object_id WHERE SCHEMA_NAME(t.schema_id)='dbo' AND i.is_unique=1 AND i.is_disabled=0
UNION ALL SELECT 'CHECK:'+c.name FROM sys.check_constraints c WHERE SCHEMA_NAME(c.schema_id)='dbo' AND c.is_disabled=0 AND c.is_not_trusted=0
UNION ALL SELECT 'TRIGGER:'+tr.name+':'+OBJECT_NAME(tr.parent_id) FROM sys.triggers tr WHERE tr.is_disabled=0 AND OBJECT_SCHEMA_NAME(tr.parent_id)='dbo';
IF OBJECT_ID(N'dbo.__EFMigrationsHistory',N'U') IS NOT NULL
 SELECT MigrationId FROM dbo.__EFMigrationsHistory;
ELSE SELECT CAST(NULL AS nvarchar(150)) AS MigrationId WHERE 1=0;
""";
            await using var reader = await command.ExecuteReaderAsync(cancel);
            while (await reader.ReadAsync(cancel)) objects.Add(reader.GetString(0));
            await reader.NextResultAsync(cancel);
            while (await reader.ReadAsync(cancel)) applied.Add(reader.GetString(0));
        }
        finally { if (opened) await connection.CloseAsync(); }

        var policy = Requirements(typeof(PtwPolicyDocument), typeof(PtwPolicyVersion), typeof(PtwPolicyAttestation), typeof(PtwPolicyEvent));
        foreach (var name in new[] { "kind", "counter", "status", "version", "action" }) policy.Add("CHECK:CK_ptw_policy_" + name);
        foreach (var (name, table) in new[] { ("attestations_append_only", "attestations"), ("events_append_only", "events"), ("versions_immutable", "versions"), ("documents_scope", "documents") })
            policy.Add("TRIGGER:TR_ptw_policy_" + name + ":ptw_policy_" + table);
        var configuration = Requirements(typeof(OrganizationLifecycleSetting));
        configuration.Add("CHECK:CK_organization_lifecycle_legacy");
        var missingPolicy = policy.Except(objects).Order(StringComparer.Ordinal).ToArray();
        var missingConfiguration = configuration.Except(objects).Order(StringComparer.Ordinal).ToArray();
        var migrations = db.Database.GetMigrations().ToArray();
        var s5 = migrations.SingleOrDefault(name => name.EndsWith("_AddPtwReadinessFoundation", StringComparison.Ordinal));
        return new(applied.Contains(S4Migration) && missingPolicy.Length == 0,
            s5 != null && applied.Contains(s5) && missingConfiguration.Length == 0,
            migrations.Except(applied).Where(m => !SafePermit.Data.Migrations.FeatureMigrations.Contains(m)).ToArray(), missingPolicy, missingConfiguration);   // feature migrations are not PTW infrastructure
    }
}

/// <summary>Authorization runs first; absent/partial S4 returns an actionable 503, never SQL errors or fabricated records.</summary>
public sealed class PtwPolicyAvailabilityFilter(PtwInfrastructure infrastructure) : IAsyncActionFilter
{
    public async Task OnActionExecutionAsync(ActionExecutingContext context, ActionExecutionDelegate next)
    {
        try
        {
            if ((await infrastructure.ReadAsync(context.HttpContext.RequestAborted)).PoliciesAvailable)
            {
                await next();
                return;
            }
        }
        catch (SqlException) { /* Do not expose connection details or raw database exceptions. */ }
        context.Result = new ObjectResult(new { code = "POLICY_INFRASTRUCTURE_UNAVAILABLE", message = "Policy storage is unavailable. An administrator must review the database migrations." }) { StatusCode = 503 };
    }
}
