using System.Data;
using System.Reflection;
using Microsoft.Data.SqlClient;
using SafePermit.Recovery;

namespace SafePermit.Recovery.Tests;

public class ServerMetadataPermissionTests
{
    private static List<Dictionary<string, object>> Result(object? definitions, object? databases) =>
        [new() { ["definitions"] = definitions!, ["databases"] = databases! }];

    [Theory]
    [InlineData(false)] [InlineData(true)]
    public async Task Both_explicit_integer_grants_allow_only_the_expected_followup_SELECT(bool files)
    {
        var fixture = new Fixture(); var calls = new List<Statement>(); var id = Guid.NewGuid();
        await using var sql = new SqlDatabase(fixture.Settings, query =>
        {
            calls.Add(query);
            Assert.StartsWith("SELECT ", query.Text);
            if (calls.Count == 1)
            {
                Assert.Equal("SELECT HAS_PERMS_BY_NAME(NULL,NULL,'VIEW ANY DEFINITION') AS definitions,HAS_PERMS_BY_NAME(NULL,NULL,'VIEW ANY DATABASE') AS databases;", query.Text);
                Assert.Empty(query.Parameters); return Task.FromResult(Result(1, 1));
            }
            Assert.Equal(2, calls.Count);
            if (files)
            {
                Assert.Equal("SELECT physical_name FROM sys.master_files;", query.Text);
                return Task.FromResult<List<Dictionary<string, object>>>([new() { ["physical_name"] = @"C:\Synthetic\data.mdf" }]);
            }
            Assert.Contains("WHERE d.name=@name", query.Text);
            Assert.Equal("Synthetic_Source", query.Parameters["@name"]);
            return Task.FromResult<List<Dictionary<string, object>>>([new()
            {
                ["name"] = "Synthetic_Source", ["database_guid"] = id, ["family_guid"] = Guid.NewGuid(),
                ["create_date"] = new DateTime(2026, 1, 1), ["is_read_only"] = true, ["state_desc"] = "ONLINE", ["is_encrypted"] = false
            }]);
        });
        if (files) Assert.Equal(new[] { @"C:\Synthetic\data.mdf" }, await sql.PhysicalFiles());
        else Assert.Equal(id, (await sql.Database("Synthetic_Source"))!.DatabaseGuid);
        Assert.Equal(2, calls.Count);
    }

    [Theory]
    [InlineData(0, 0)] [InlineData(0, 1)] [InlineData(1, 0)]
    public async Task Explicit_denial_never_continues_to_database_or_physical_file_reads(int definitions, int databases)
        => await RefusesBoth(() => Task.FromResult(Result(definitions, databases)), "SERVER_METADATA_PERMISSION_REQUIRED");

    public static IEnumerable<object[]> InvalidResults()
    {
        foreach (var value in new object?[] { null, DBNull.Value, "1", true, (short)1, 1L, 1d, 1m, 2, -1 })
        {
            yield return new object[] { Result(value, 1) }; yield return new object[] { Result(1, value) };
        }
        yield return new object[] { new List<Dictionary<string, object>>() };
        yield return new object[] { new List<Dictionary<string, object>> { new() { ["definitions"] = 1 } } };
        yield return new object[] { new List<Dictionary<string, object>> { new() { ["databases"] = 1 } } };
        yield return new object[] { new List<Dictionary<string, object>> { new() { ["definitions"] = 1, ["databases"] = 1, ["extra"] = 1 } } };
        yield return new object[] { new List<Dictionary<string, object>> { Result(1, 1)[0], Result(1, 1)[0] } };
        yield return new object[] { new List<Dictionary<string, object>> { null! } };
    }
    [Theory, MemberData(nameof(InvalidResults))]
    public async Task Null_unavailable_unexpected_types_values_and_shapes_fail_closed(List<Dictionary<string, object>> rows)
        => await RefusesBoth(() => Task.FromResult(rows), "SERVER_METADATA_PERMISSION_UNAVAILABLE");

    [Fact]
    public async Task Missing_result_set_fails_closed()
        => await RefusesBoth(() => Task.FromResult<List<Dictionary<string, object>>>(null!), "SERVER_METADATA_PERMISSION_UNAVAILABLE");

    [Theory]
    [InlineData(229)] [InlineData(-2)] [InlineData(1205)] [InlineData(50000)]
    public async Task Sql_denial_timeout_deadlock_and_unexpected_errors_are_sanitized_and_never_retried(int number)
    {
        var error = SqlError(number);
        Assert.Equal(number, error.Number); // Real SqlClient exception type; no socket/SQL command creates it.
        await RefusesBoth(() => Task.FromException<List<Dictionary<string, object>>>(error), "SERVER_METADATA_PERMISSION_UNAVAILABLE");
    }
    [Theory]
    [InlineData("state")] [InlineData("data")] [InlineData("timeout")]
    public async Task Provider_read_failures_cannot_be_treated_as_grants(string kind)
    {
        Exception error = kind switch { "state" => new InvalidOperationException("private provider detail"), "data" => new DataException("private provider detail"), _ => new TimeoutException("private provider detail") };
        await RefusesBoth(() => Task.FromException<List<Dictionary<string, object>>>(error), "SERVER_METADATA_PERMISSION_UNAVAILABLE");
    }
    [Fact]
    public async Task Cancellation_propagates_without_any_followup_read()
    {
        var fixture = new Fixture(); var calls = 0;
        await using var sql = new SqlDatabase(fixture.Settings, _ => { calls++; throw new OperationCanceledException(); });
        await Assert.ThrowsAsync<OperationCanceledException>(() => sql.Database("Synthetic_Source")); Assert.Equal(1, calls);
    }
    [Fact]
    public async Task Grants_are_rechecked_on_each_public_catalogue_operation_not_cached_after_success()
    {
        var fixture = new Fixture(); var probes = 0; var followups = 0;
        await using var sql = new SqlDatabase(fixture.Settings, query =>
        {
            if (query.Text == SqlDatabase.ServerMetadataPermissionSql) return Task.FromResult(Result(++probes == 1 ? 1 : 0, 1));
            followups++; return Task.FromResult(new List<Dictionary<string, object>>());
        });
        Assert.Null(await sql.Database("Synthetic_Source"));
        var refusal = await Assert.ThrowsAsync<Refusal>(() => sql.PhysicalFiles());
        Assert.Equal("SERVER_METADATA_PERMISSION_REQUIRED", refusal.Code); Assert.Equal(2, probes); Assert.Equal(1, followups);
    }
    private static async Task RefusesBoth(Func<Task<List<Dictionary<string, object>>>> read, string code)
    {
        foreach (var files in new[] { false, true })
        {
            var fixture = new Fixture(); var calls = 0;
            await using var sql = new SqlDatabase(fixture.Settings, query =>
            {
                Assert.Equal(SqlDatabase.ServerMetadataPermissionSql, query.Text);
                calls++; Assert.Equal(1, calls); return read(); // A followup read or a retry is a failure.
            });
            var refusal = await Assert.ThrowsAsync<Refusal>(async () => { if (files) await sql.PhysicalFiles(); else await sql.Database("Synthetic_Source"); });
            Assert.Equal(code, refusal.Code); Assert.Null(refusal.InnerException); Assert.DoesNotContain("private", refusal.Message); Assert.Equal(1, calls);
        }
    }
    private static SqlException SqlError(int number)
    {
        // Build an actual provider exception without connecting. Reflection is confined to this pinned-provider test helper.
        var constructor = typeof(SqlError).GetConstructors(BindingFlags.NonPublic | BindingFlags.Instance)
            .Where(c => c.GetParameters().Any(p => p.Name == "infoNumber")).OrderBy(c => c.GetParameters().Length).First();
        var args = constructor.GetParameters().Select(p => p.Name == "infoNumber" ? (object)number
            : p.ParameterType == typeof(string) ? "private provider detail"
            : p.ParameterType.IsValueType ? Activator.CreateInstance(p.ParameterType) : null).ToArray();
        var error = (SqlError)constructor.Invoke(args);
        var errors = (SqlErrorCollection)Activator.CreateInstance(typeof(SqlErrorCollection), true)!;
        typeof(SqlErrorCollection).GetMethod("Add", BindingFlags.NonPublic | BindingFlags.Instance)!.Invoke(errors, [error]);
        var factory = typeof(SqlException).GetMethods(BindingFlags.NonPublic | BindingFlags.Static)
            .Where(m => m.Name == "CreateException" && m.GetParameters()[0].ParameterType == typeof(SqlErrorCollection))
            .OrderBy(m => m.GetParameters().Length).First();
        var values = factory.GetParameters().Select(p => p.ParameterType == typeof(SqlErrorCollection) ? (object)errors
            : p.ParameterType == typeof(string) ? "17.0.0.0" : p.ParameterType.IsValueType ? Activator.CreateInstance(p.ParameterType) : null).ToArray();
        return (SqlException)factory.Invoke(null, values)!;
    }
}
