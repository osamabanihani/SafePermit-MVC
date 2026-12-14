using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SafePermit.Data.Migrations
{
    /// <summary>
    /// Additive: one nullable column, <c>sessions.last_activity_at</c>, for the idle timeout of server-side sessions. Existing rows keep NULL (the session's
    /// <c>created_at</c> then counts as its last activity). Needed only while <c>Auth:Sessions:Enabled</c> is on; see <see cref="FeatureMigrations"/>.
    /// </summary>
    public partial class AddSessionLastActivity : Migration
    {
        public const string Id = "20261208105619_AddSessionLastActivity";

        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "last_activity_at",
                table: "sessions",
                type: "datetime2(3)",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "last_activity_at",
                table: "sessions");
        }
    }
}
