using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SafePermit.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddCompletionReportNotes : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "notes",
                table: "permit_completion_reports",
                type: "nvarchar(500)",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "notes",
                table: "permit_completion_reports");
        }
    }
}
