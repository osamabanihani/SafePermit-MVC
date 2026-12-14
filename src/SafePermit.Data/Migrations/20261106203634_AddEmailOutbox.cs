using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SafePermit.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddEmailOutbox : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "email_outbox",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    kind = table.Column<string>(type: "nvarchar(40)", nullable: false),
                    dedupe_key = table.Column<string>(type: "nvarchar(120)", nullable: false),
                    to_address = table.Column<string>(type: "nvarchar(254)", nullable: false),
                    subject = table.Column<string>(type: "nvarchar(200)", nullable: false),
                    body_text = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    status = table.Column<string>(type: "nvarchar(12)", nullable: false, defaultValueSql: "N'PENDING'"),
                    attempts = table.Column<int>(type: "int", nullable: false, defaultValueSql: "0"),
                    next_attempt_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    last_error = table.Column<string>(type: "nvarchar(60)", nullable: true),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    sent_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_email_outbox", x => x.id);
                    table.CheckConstraint("CK_email_outbox_attempts", "[attempts] >= 0");
                    table.CheckConstraint("CK_email_outbox_status", "[status] IN (N'PENDING', N'SENT', N'DEAD')");
                });

            migrationBuilder.CreateIndex(
                name: "IX_email_outbox_status_next_attempt_at",
                table: "email_outbox",
                columns: new[] { "status", "next_attempt_at" });

            migrationBuilder.CreateIndex(
                name: "UQ_email_outbox_dedupe_key",
                table: "email_outbox",
                column: "dedupe_key",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "email_outbox");
        }
    }
}
