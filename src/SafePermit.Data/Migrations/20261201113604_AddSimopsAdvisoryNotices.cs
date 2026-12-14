using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SafePermit.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddSimopsAdvisoryNotices : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "simops_advisory_notices",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    recipient_id = table.Column<string>(type: "char(36)", nullable: false),
                    pair_key = table.Column<string>(type: "nvarchar(80)", nullable: false),
                    pair_fingerprint = table.Column<string>(type: "nvarchar(40)", nullable: false),
                    rule_version = table.Column<string>(type: "nvarchar(40)", nullable: false),
                    permit_a_id = table.Column<string>(type: "char(36)", nullable: false),
                    permit_b_id = table.Column<string>(type: "char(36)", nullable: false),
                    site_id = table.Column<string>(type: "char(36)", nullable: false),
                    overlap_start = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    overlap_end = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    origin = table.Column<string>(type: "nvarchar(10)", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    read_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    superseded_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    superseded_reason = table.Column<string>(type: "nvarchar(10)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_simops_advisory_notices", x => x.id);
                    table.CheckConstraint("CK_simops_advisory_notices_origin", "[origin] IN (N'NEW', N'BASELINE')");
                    table.CheckConstraint("CK_simops_advisory_notices_reason", "[superseded_reason] IS NULL OR [superseded_reason] IN (N'CHANGED', N'ENDED')");
                    table.ForeignKey(
                        name: "FK_simops_advisory_notices_organizations_organization_id",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_simops_advisory_notices_users_recipient_id",
                        column: x => x.recipient_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "simops_advisory_scope_state",
                columns: table => new
                {
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    rule_version = table.Column<string>(type: "nvarchar(40)", nullable: false),
                    last_fingerprint = table.Column<string>(type: "nvarchar(64)", nullable: true),
                    recipients_digest = table.Column<string>(type: "nvarchar(64)", nullable: true),
                    evaluated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    checked_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    activated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    lease_owner = table.Column<string>(type: "nvarchar(64)", nullable: true),
                    lease_until = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    version = table.Column<int>(type: "int", nullable: false, defaultValue: 0),
                    consecutive_failures = table.Column<int>(type: "int", nullable: false, defaultValue: 0),
                    last_failure_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    last_error = table.Column<string>(type: "nvarchar(60)", nullable: true),
                    limited = table.Column<bool>(type: "bit", nullable: false, defaultValue: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_simops_advisory_scope_state", x => x.organization_id);
                    table.ForeignKey(
                        name: "FK_simops_advisory_scope_state_organizations_organization_id",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_simops_advisory_notices_organization_id",
                table: "simops_advisory_notices",
                column: "organization_id");

            migrationBuilder.CreateIndex(
                name: "IX_simops_advisory_notices_recipient_state",
                table: "simops_advisory_notices",
                columns: new[] { "recipient_id", "superseded_at", "read_at" });

            migrationBuilder.CreateIndex(
                name: "UX_simops_advisory_notices_recipient_pair",
                table: "simops_advisory_notices",
                columns: new[] { "recipient_id", "pair_fingerprint" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "simops_advisory_notices");

            migrationBuilder.DropTable(
                name: "simops_advisory_scope_state");
        }
    }
}
