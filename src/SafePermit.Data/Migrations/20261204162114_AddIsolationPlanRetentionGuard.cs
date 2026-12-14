using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SafePermit.Data.Migrations
{
    /// <summary>
    /// Retention guard for the structured isolation plan tables (documents 72 and 74). Hand written; the model does not change.
    /// Up installs a database DDL trigger that refuses to drop either plan table, empty or not.
    /// Down is refused while either table holds any row. When both are empty it first seals both tables against inserts and only then removes the guard,
    /// because the migration that drops the tables runs afterwards, in another transaction. The seal is a column that is NOT NULL and has no default: no insert,
    /// bulk loads included, can fill it by accident (a trigger or a foreign key would be skipped by a default bulk load). It disappears with the tables, or when Up runs again.
    /// It does not protect against DELETE, UPDATE, TRUNCATE, or anyone able to alter these tables, disable or drop triggers, or drop or restore the database.
    /// </summary>
    public partial class AddIsolationPlanRetentionGuard : Migration
    {
        public const string GuardTrigger = "TR_isolation_plan_retention";
        public const string SealColumn = "sealed_by_rollback";

        /// <summary>The exact text this migration installs. The application compares the stored trigger text with it, ignoring only differences in white space.
        /// Never edit it after release: a different guard is a new migration with its own definition.</summary>
        public const string GuardDefinition = """
CREATE TRIGGER TR_isolation_plan_retention ON DATABASE FOR DROP_TABLE AS
BEGIN
    SET NOCOUNT ON;
    DECLARE @schema nvarchar(128) = EVENTDATA().value('(/EVENT_INSTANCE/SchemaName)[1]', 'nvarchar(128)');
    DECLARE @table nvarchar(128) = EVENTDATA().value('(/EVENT_INSTANCE/ObjectName)[1]', 'nvarchar(128)');
    IF @schema = N'dbo' AND @table IN (N'isolation_plan_revisions', N'isolation_plan_points')
    BEGIN
        ROLLBACK;
        THROW 51030, 'Structured isolation plan tables are protected: removal refused by TR_isolation_plan_retention.', 1;
    END
END
""";

        private static string Exec(string statement) => "EXEC(N'" + statement.Replace("'", "''") + "');";

        // The guard reads EVENTDATA() with XML methods, which need these settings when the trigger is created (sqlcmd leaves QUOTED_IDENTIFIER off by default).
        private const string Settings = "SET ANSI_NULLS ON; SET ANSI_PADDING ON; SET ANSI_WARNINGS ON; SET ARITHABORT ON; SET CONCAT_NULL_YIELDS_NULL ON; SET QUOTED_IDENTIFIER ON; SET NUMERIC_ROUNDABORT OFF; SET XACT_ABORT ON;";

        private static readonly string[] Tables = ["dbo.isolation_plan_revisions", "dbo.isolation_plan_points"];

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(Settings);
            migrationBuilder.Sql(
                "IF EXISTS (SELECT 1 FROM sys.triggers WHERE parent_class = 0 AND name = N'" + GuardTrigger + "') DROP TRIGGER " + GuardTrigger + " ON DATABASE;\n" +
                string.Concat(System.Array.ConvertAll(Tables, table => "ALTER TABLE " + table + " DROP COLUMN IF EXISTS " + SealColumn + ";\n")) +
                Exec(GuardDefinition));
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.Sql(Settings);
            // The seal (document 76). Its value cannot be computed for any row: converting a text that starts with a letter to a number always fails, and reading the row's id keeps
            // it from being a constant. A statement that would store a row therefore fails, whether it leaves the column out (error 245) or names it (error 271), bulk loads included.
            // This replaces the plain NOT NULL column described in the class summary, which a writer could fill by naming it.
            const string seal = "AS (CONVERT(int, '" + SealColumn + ":' + id)) PERSISTED NOT NULL";
            // One batch, so that no part of it can run after an earlier part has failed. The exclusive table locks are held to the end of the transaction: every earlier
            // writer has finished before the rows are counted, and no later writer gets in before the seal exists. Adding the seal fails by itself on a table with rows.
            migrationBuilder.Sql(
                "DECLARE @revisions bigint = (SELECT COUNT_BIG(*) FROM dbo.isolation_plan_revisions WITH (TABLOCKX, HOLDLOCK));\n" +
                "DECLARE @points bigint = (SELECT COUNT_BIG(*) FROM dbo.isolation_plan_points WITH (TABLOCKX, HOLDLOCK));\n" +
                "IF @revisions > 0 OR @points > 0\n" +
                "    THROW 51030, 'Structured isolation plan data exists: removing the retention guard is refused.', 1;\n" +
                string.Concat(System.Array.ConvertAll(Tables, table => "ALTER TABLE " + table + " DROP COLUMN IF EXISTS " + SealColumn + ";\n")) +
                string.Concat(System.Array.ConvertAll(Tables, table => Exec("ALTER TABLE " + table + " ADD " + SealColumn + " " + seal + ";") + "\n")) +
                "IF EXISTS (SELECT 1 FROM sys.triggers WHERE parent_class = 0 AND name = N'" + GuardTrigger + "') DROP TRIGGER " + GuardTrigger + " ON DATABASE;");
        }
    }
}
