using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SafePermit.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddOnlinePayments : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropCheckConstraint(
                name: "CK_roles_key",
                table: "roles");

            migrationBuilder.DropCheckConstraint(
                name: "CK_payments_method",
                table: "payments");

            migrationBuilder.AddColumn<string>(
                name: "provider_ref",
                table: "payments",
                type: "nvarchar(100)",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "commercial_billing_profiles",
                columns: table => new
                {
                    owner_key = table.Column<string>(type: "nvarchar(300)", nullable: false),
                    legal_name = table.Column<string>(type: "nvarchar(120)", nullable: false),
                    billing_email = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    address = table.Column<string>(type: "nvarchar(300)", nullable: true),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_commercial_billing_profiles", x => x.owner_key);
                    table.CheckConstraint("CK_commercial_billing_profiles_name", "LEN([legal_name]) >= 1");
                });

            migrationBuilder.CreateTable(
                name: "payment_checkout_sessions",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    invoice_id = table.Column<string>(type: "char(36)", nullable: false),
                    provider = table.Column<string>(type: "nvarchar(20)", nullable: false, defaultValueSql: "N'STRIPE'"),
                    provider_session_id = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    amount_minor = table.Column<long>(type: "bigint", nullable: false),
                    currency = table.Column<string>(type: "nchar(3)", nullable: false),
                    status = table.Column<string>(type: "nvarchar(20)", nullable: false, defaultValueSql: "N'OPEN'"),
                    requested_by = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    completed_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_payment_checkout_sessions", x => x.id);
                    table.CheckConstraint("CK_payment_checkout_sessions_amount", "[amount_minor] > 0 AND [amount_minor] <= 1000000000000");
                    table.CheckConstraint("CK_payment_checkout_sessions_currency", "[currency] IN (N'JOD', N'USD')");
                    table.CheckConstraint("CK_payment_checkout_sessions_provider", "[provider] IN (N'STRIPE')");
                    table.CheckConstraint("CK_payment_checkout_sessions_status", "[status] IN (N'OPEN', N'COMPLETED', N'EXPIRED')");
                    table.ForeignKey(
                        name: "FK_payment_checkout_sessions_invoice_id_invoices",
                        column: x => x.invoice_id,
                        principalTable: "invoices",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "payment_webhook_events",
                columns: table => new
                {
                    id = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    provider = table.Column<string>(type: "nvarchar(20)", nullable: false, defaultValueSql: "N'STRIPE'"),
                    event_type = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    outcome = table.Column<string>(type: "nvarchar(30)", nullable: false),
                    detail = table.Column<string>(type: "nvarchar(500)", nullable: true),
                    received_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_payment_webhook_events", x => x.id);
                    table.CheckConstraint("CK_payment_webhook_events_outcome", "[outcome] IN (N'APPLIED', N'IGNORED', N'REJECTED')");
                    table.CheckConstraint("CK_payment_webhook_events_provider", "[provider] IN (N'STRIPE')");
                });

            migrationBuilder.AddCheckConstraint(
                name: "CK_roles_key",
                table: "roles",
                sql: "[key] IN (N'WORKER', N'SITE_SUPERVISOR', N'SAFETY_MANAGER', N'ORG_ADMIN', N'SYSTEM_ADMIN', N'PLATFORM_OWNER')");

            migrationBuilder.CreateIndex(
                name: "UQ_payments_provider_ref",
                table: "payments",
                column: "provider_ref",
                unique: true,
                filter: "[provider_ref] IS NOT NULL");

            migrationBuilder.AddCheckConstraint(
                name: "CK_payments_method",
                table: "payments",
                sql: "[method] IN (N'BANK_TRANSFER', N'ONLINE_CARD')");

            migrationBuilder.CreateIndex(
                name: "IX_payment_checkout_sessions_invoice_id_status",
                table: "payment_checkout_sessions",
                columns: new[] { "invoice_id", "status" });

            migrationBuilder.CreateIndex(
                name: "UQ_payment_checkout_sessions_provider_session_id",
                table: "payment_checkout_sessions",
                column: "provider_session_id",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "commercial_billing_profiles");

            migrationBuilder.DropTable(
                name: "payment_checkout_sessions");

            migrationBuilder.DropTable(
                name: "payment_webhook_events");

            migrationBuilder.DropCheckConstraint(
                name: "CK_roles_key",
                table: "roles");

            migrationBuilder.DropIndex(
                name: "UQ_payments_provider_ref",
                table: "payments");

            migrationBuilder.DropCheckConstraint(
                name: "CK_payments_method",
                table: "payments");

            migrationBuilder.DropColumn(
                name: "provider_ref",
                table: "payments");

            migrationBuilder.AddCheckConstraint(
                name: "CK_roles_key",
                table: "roles",
                sql: "[key] IN (N'WORKER', N'SITE_SUPERVISOR', N'SAFETY_MANAGER', N'ORG_ADMIN', N'SYSTEM_ADMIN')");

            migrationBuilder.AddCheckConstraint(
                name: "CK_payments_method",
                table: "payments",
                sql: "[method] IN (N'BANK_TRANSFER')");
        }
    }
}
