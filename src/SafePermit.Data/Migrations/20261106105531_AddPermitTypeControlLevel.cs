using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SafePermit.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddPermitTypeControlLevel : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "control_level",
                table: "permit_types",
                type: "nvarchar(20)",
                nullable: false,
                defaultValueSql: "N'STANDARD'");

            migrationBuilder.AddCheckConstraint(
                name: "CK_permit_types_control_level",
                table: "permit_types",
                sql: "[control_level] IN (N'STANDARD', N'HIGH')");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_permit_types_control_level",
                table: "permit_types");

            migrationBuilder.DropColumn(
                name: "control_level",
                table: "permit_types");
        }
    }
}
