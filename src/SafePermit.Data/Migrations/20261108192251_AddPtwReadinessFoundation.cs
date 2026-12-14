using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SafePermit.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddPtwReadinessFoundation : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "organization_lifecycle_settings",
                columns: table => new
                {
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    lifecycle_model = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false, defaultValue: "LEGACY"),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_organization_lifecycle_settings", x => x.organization_id);
                    table.CheckConstraint("CK_organization_lifecycle_legacy", "[lifecycle_model] = N'LEGACY' COLLATE Latin1_General_100_BIN2 AND DATALENGTH([lifecycle_model]) = 12");
                    table.ForeignKey(
                        name: "FK_organization_lifecycle_settings_organizations_organization_id",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });
            // Add reserved reference vocabulary only; never add or rewrite a role-permission link.
            migrationBuilder.Sql("""
INSERT INTO permissions (id, [key], description, created_at)
SELECT CONVERT(char(36),NEWID()), source.[key], N'Reserved D3 reference only; no operational grant', SYSUTCDATETIME()
FROM (VALUES (N'permit.issue'),(N'permit.authorize.start'),(N'prestart.verify'),(N'issuer.appoint')) source([key])
WHERE NOT EXISTS(SELECT 1 FROM permissions existing WHERE existing.[key]=source.[key]);
INSERT INTO organization_lifecycle_settings (organization_id, lifecycle_model, created_at)
SELECT id, N'LEGACY', SYSUTCDATETIME() FROM organizations;
""");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Keep reference permission IDs (and any later manually reviewed links). Retain populated configuration.
            migrationBuilder.Sql("""
IF EXISTS(SELECT 1 FROM organization_lifecycle_settings)
 THROW 51021, 'Lifecycle configuration exists. Retain it; a reviewed backup/retention plan is required.', 1;
""");
            migrationBuilder.DropTable(
                name: "organization_lifecycle_settings");
        }
    }
}
