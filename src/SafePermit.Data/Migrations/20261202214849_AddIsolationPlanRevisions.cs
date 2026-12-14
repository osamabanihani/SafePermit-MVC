using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SafePermit.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddIsolationPlanRevisions : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "isolation_plan_revisions",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    site_id = table.Column<string>(type: "char(36)", nullable: false),
                    permit_id = table.Column<string>(type: "char(36)", nullable: false),
                    isolation_id = table.Column<string>(type: "char(36)", nullable: false),
                    revision_number = table.Column<int>(type: "int", nullable: true),
                    status = table.Column<string>(type: "nvarchar(20)", nullable: false),
                    version = table.Column<int>(type: "int", nullable: false, defaultValue: 1),
                    created_by_id = table.Column<string>(type: "char(36)", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    recorded_by_id = table.Column<string>(type: "char(36)", nullable: true),
                    recorded_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    record_note = table.Column<string>(type: "nvarchar(1000)", nullable: true),
                    supersedes_revision_id = table.Column<string>(type: "char(36)", nullable: true),
                    content_hash = table.Column<string>(type: "char(64)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_isolation_plan_revisions", x => x.id);
                    table.CheckConstraint("CK_isolation_plan_revisions_number", "[revision_number] IS NULL OR [revision_number] >= 1");
                    table.CheckConstraint("CK_isolation_plan_revisions_recorded", "[status] <> N'RECORDED' OR ([revision_number] IS NOT NULL AND [recorded_by_id] IS NOT NULL AND [recorded_at] IS NOT NULL AND [content_hash] IS NOT NULL)");
                    table.CheckConstraint("CK_isolation_plan_revisions_status", "[status] IN (N'DRAFT', N'RECORDED', N'DISCARDED')");
                    table.ForeignKey(
                        name: "FK_isolation_plan_revisions_organizations_organization_id",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_isolation_plan_revisions_permit_isolations_isolation_id",
                        column: x => x.isolation_id,
                        principalTable: "permit_isolations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_isolation_plan_revisions_permits_permit_id",
                        column: x => x.permit_id,
                        principalTable: "permits",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_isolation_plan_revisions_users_created_by_id",
                        column: x => x.created_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_isolation_plan_revisions_users_recorded_by_id",
                        column: x => x.recorded_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "isolation_plan_points",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false),
                    revision_id = table.Column<string>(type: "char(36)", nullable: false),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    sequence = table.Column<int>(type: "int", nullable: false),
                    label = table.Column<string>(type: "nvarchar(160)", nullable: false),
                    equipment_reference = table.Column<string>(type: "nvarchar(200)", nullable: true),
                    location_text = table.Column<string>(type: "nvarchar(300)", nullable: true),
                    energy_type = table.Column<string>(type: "nvarchar(40)", nullable: true),
                    energy_description = table.Column<string>(type: "nvarchar(1000)", nullable: false),
                    isolation_method = table.Column<string>(type: "nvarchar(300)", nullable: true),
                    required_state = table.Column<string>(type: "nvarchar(200)", nullable: true),
                    lock_tag_reference = table.Column<string>(type: "nvarchar(100)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_isolation_plan_points", x => x.id);
                    table.CheckConstraint("CK_isolation_plan_points_sequence", "[sequence] >= 1");
                    table.ForeignKey(
                        name: "FK_isolation_plan_points_isolation_plan_revisions_revision_id",
                        column: x => x.revision_id,
                        principalTable: "isolation_plan_revisions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "UX_isolation_plan_points_sequence",
                table: "isolation_plan_points",
                columns: new[] { "revision_id", "sequence" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_isolation_plan_revisions_created_by_id",
                table: "isolation_plan_revisions",
                column: "created_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_isolation_plan_revisions_permit",
                table: "isolation_plan_revisions",
                columns: new[] { "organization_id", "permit_id" });

            migrationBuilder.CreateIndex(
                name: "IX_isolation_plan_revisions_permit_id",
                table: "isolation_plan_revisions",
                column: "permit_id");

            migrationBuilder.CreateIndex(
                name: "IX_isolation_plan_revisions_recorded_by_id",
                table: "isolation_plan_revisions",
                column: "recorded_by_id");

            migrationBuilder.CreateIndex(
                name: "UX_isolation_plan_revisions_number",
                table: "isolation_plan_revisions",
                columns: new[] { "isolation_id", "revision_number" },
                unique: true,
                filter: "[revision_number] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "UX_isolation_plan_revisions_one_draft",
                table: "isolation_plan_revisions",
                column: "isolation_id",
                unique: true,
                filter: "[status] = N'DRAFT'");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "isolation_plan_points");

            migrationBuilder.DropTable(
                name: "isolation_plan_revisions");
        }
    }
}
