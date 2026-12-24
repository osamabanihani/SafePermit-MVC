using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SafePermit.Data.Migrations
{
    /// <summary>
    /// Adds one empty table, the work types for which the company requires a safety passport, and changes nothing else. Needed only while
    /// <c>Safety:PassportRequirements:Enabled</c> is on; see <see cref="FeatureMigrations"/>. Never applied automatically.
    /// </summary>
    public partial class AddPassportRequirements : Migration
    {
        public const string Id = "20261222121900_AddPassportRequirements";
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "permit_type_passport_requirements",
                columns: table => new
                {
                    permit_type_id = table.Column<string>(type: "char(36)", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_permit_type_passport_requirements", x => x.permit_type_id);
                    table.ForeignKey(
                        name: "FK_permit_type_passport_requirements_permit_type_id_permit_types",
                        column: x => x.permit_type_id,
                        principalTable: "permit_types",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "permit_type_passport_requirements");
        }
    }
}
