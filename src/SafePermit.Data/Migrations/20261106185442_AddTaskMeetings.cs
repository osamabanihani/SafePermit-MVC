using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SafePermit.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddTaskMeetings : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "task_meetings",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    task_id = table.Column<string>(type: "char(36)", nullable: false),
                    provider = table.Column<string>(type: "nvarchar(20)", nullable: false, defaultValueSql: "N'ZOOM'"),
                    provider_meeting_id = table.Column<string>(type: "nvarchar(40)", nullable: false),
                    topic = table.Column<string>(type: "nvarchar(200)", nullable: false),
                    starts_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    duration_minutes = table.Column<int>(type: "int", nullable: false),
                    join_url = table.Column<string>(type: "nvarchar(500)", nullable: false),
                    created_by_id = table.Column<string>(type: "char(36)", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_task_meetings", x => x.id);
                    table.CheckConstraint("CK_task_meetings_duration", "[duration_minutes] BETWEEN 15 AND 240");
                    table.CheckConstraint("CK_task_meetings_provider", "[provider] IN (N'ZOOM')");
                    table.ForeignKey(
                        name: "FK_task_meetings_created_by_id_users",
                        column: x => x.created_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_task_meetings_task_id_tasks",
                        column: x => x.task_id,
                        principalTable: "tasks",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_task_meetings_created_by_id",
                table: "task_meetings",
                column: "created_by_id");

            migrationBuilder.CreateIndex(
                name: "UQ_task_meetings_task_id",
                table: "task_meetings",
                column: "task_id",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "task_meetings");
        }
    }
}
