using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SafePermit.Data.Migrations
{
    /// <inheritdoc />
    public partial class AddInertPtwPolicies : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "ptw_policy_documents",
                columns: table => new
                {
                    Id = table.Column<string>(type: "char(36)", nullable: false),
                    OrganizationId = table.Column<string>(type: "char(36)", nullable: false),
                    SiteId = table.Column<string>(type: "char(36)", nullable: true),
                    Code = table.Column<string>(type: "nvarchar(60)", maxLength: 60, nullable: false),
                    Kind = table.Column<string>(type: "nvarchar(30)", maxLength: 30, nullable: false),
                    CreatedById = table.Column<string>(type: "char(36)", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    Revision = table.Column<int>(type: "int", nullable: false),
                    NextVersion = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ptw_policy_documents", x => x.Id);
                    table.CheckConstraint("CK_ptw_policy_counter", "[Revision] > 0 AND [NextVersion] > 1");
                    table.CheckConstraint("CK_ptw_policy_kind", "[Kind] IN ('REGULATORY_PROFILE','INDUSTRY_PACK','PROCEDURE_SETTINGS')");
                    table.ForeignKey(
                        name: "FK_ptw_policy_documents_organizations_OrganizationId",
                        column: x => x.OrganizationId,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ptw_policy_documents_sites_SiteId",
                        column: x => x.SiteId,
                        principalTable: "sites",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ptw_policy_documents_users_CreatedById",
                        column: x => x.CreatedById,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ptw_policy_versions",
                columns: table => new
                {
                    Id = table.Column<string>(type: "char(36)", nullable: false),
                    DocumentId = table.Column<string>(type: "char(36)", nullable: false),
                    Number = table.Column<int>(type: "int", nullable: false),
                    Title = table.Column<string>(type: "nvarchar(160)", maxLength: 160, nullable: false),
                    ContentJson = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    ContentHash = table.Column<string>(type: "char(64)", nullable: false),
                    CreatedById = table.Column<string>(type: "char(36)", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    SupersedesVersionId = table.Column<string>(type: "char(36)", nullable: true),
                    Status = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    Revision = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ptw_policy_versions", x => x.Id);
                    table.UniqueConstraint("AK_ptw_policy_versions_DocumentId_Id", x => new { x.DocumentId, x.Id });
                    table.CheckConstraint("CK_ptw_policy_status", "[Status] IN ('DRAFT','IN_REVIEW','REVIEWED','APPROVED','REVOKED','SUPERSEDED')");
                    table.CheckConstraint("CK_ptw_policy_version", "[Number] > 0 AND [Revision] > 0 AND ISJSON([ContentJson])=1");
                    table.ForeignKey(
                        name: "FK_ptw_policy_versions_ptw_policy_documents_DocumentId",
                        column: x => x.DocumentId,
                        principalTable: "ptw_policy_documents",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ptw_policy_versions_ptw_policy_versions_DocumentId_SupersedesVersionId",
                        columns: x => new { x.DocumentId, x.SupersedesVersionId },
                        principalTable: "ptw_policy_versions",
                        principalColumns: new[] { "DocumentId", "Id" },
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ptw_policy_versions_users_CreatedById",
                        column: x => x.CreatedById,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ptw_policy_attestations",
                columns: table => new
                {
                    Id = table.Column<string>(type: "char(36)", nullable: false),
                    VersionId = table.Column<string>(type: "char(36)", nullable: false),
                    Action = table.Column<string>(type: "nvarchar(12)", maxLength: 12, nullable: false),
                    ExpectedRevision = table.Column<int>(type: "int", nullable: false),
                    ActorUserId = table.Column<string>(type: "char(36)", nullable: false),
                    KeyId = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: false),
                    Signature = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    PublicKey = table.Column<string>(type: "nvarchar(500)", maxLength: 500, nullable: false),
                    AuthorizationReference = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    CompetenceReference = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    EvidenceSha256 = table.Column<string>(type: "char(64)", nullable: false),
                    TrustValidUntil = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    SignedAt = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: false),
                    RecordedAt = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    Reason = table.Column<string>(type: "nvarchar(1000)", maxLength: 1000, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ptw_policy_attestations", x => x.Id);
                    table.CheckConstraint("CK_ptw_policy_action", "[Action] IN ('REVIEW','APPROVE','REVOKE')");
                    table.ForeignKey(
                        name: "FK_ptw_policy_attestations_ptw_policy_versions_VersionId",
                        column: x => x.VersionId,
                        principalTable: "ptw_policy_versions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ptw_policy_attestations_users_ActorUserId",
                        column: x => x.ActorUserId,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "ptw_policy_events",
                columns: table => new
                {
                    Id = table.Column<string>(type: "char(36)", nullable: false),
                    VersionId = table.Column<string>(type: "char(36)", nullable: false),
                    Sequence = table.Column<int>(type: "int", nullable: false),
                    Action = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    ActorUserId = table.Column<string>(type: "char(36)", nullable: false),
                    At = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    ContentHash = table.Column<string>(type: "char(64)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ptw_policy_events", x => x.Id);
                    table.ForeignKey(
                        name: "FK_ptw_policy_events_ptw_policy_versions_VersionId",
                        column: x => x.VersionId,
                        principalTable: "ptw_policy_versions",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_ptw_policy_events_users_ActorUserId",
                        column: x => x.ActorUserId,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ptw_policy_attestations_ActorUserId",
                table: "ptw_policy_attestations",
                column: "ActorUserId");

            migrationBuilder.CreateIndex(
                name: "IX_ptw_policy_attestations_VersionId_Action",
                table: "ptw_policy_attestations",
                columns: new[] { "VersionId", "Action" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ptw_policy_documents_CreatedById",
                table: "ptw_policy_documents",
                column: "CreatedById");

            migrationBuilder.CreateIndex(
                name: "IX_ptw_policy_documents_OrganizationId_Code",
                table: "ptw_policy_documents",
                columns: new[] { "OrganizationId", "Code" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ptw_policy_documents_SiteId",
                table: "ptw_policy_documents",
                column: "SiteId");

            migrationBuilder.CreateIndex(
                name: "IX_ptw_policy_events_ActorUserId",
                table: "ptw_policy_events",
                column: "ActorUserId");

            migrationBuilder.CreateIndex(
                name: "IX_ptw_policy_events_VersionId_Sequence",
                table: "ptw_policy_events",
                columns: new[] { "VersionId", "Sequence" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ptw_policy_versions_CreatedById",
                table: "ptw_policy_versions",
                column: "CreatedById");

            migrationBuilder.CreateIndex(
                name: "IX_ptw_policy_versions_DocumentId_Number",
                table: "ptw_policy_versions",
                columns: new[] { "DocumentId", "Number" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_ptw_policy_versions_DocumentId_SupersedesVersionId",
                table: "ptw_policy_versions",
                columns: new[] { "DocumentId", "SupersedesVersionId" });
            migrationBuilder.Sql("""
EXEC(N'CREATE TRIGGER TR_ptw_policy_attestations_append_only ON ptw_policy_attestations AFTER UPDATE, DELETE AS
BEGIN
 SET NOCOUNT ON;
 IF EXISTS(SELECT 1 FROM deleted) THROW 51010, ''Policy history is append-only.'', 1;
END');
""");

            migrationBuilder.Sql("""
EXEC(N'CREATE TRIGGER TR_ptw_policy_events_append_only ON ptw_policy_events AFTER UPDATE, DELETE AS
BEGIN
 SET NOCOUNT ON;
 IF EXISTS(SELECT 1 FROM deleted) THROW 51010, ''Policy history is append-only.'', 1;
END');
""");

            migrationBuilder.Sql("""
EXEC(N'CREATE TRIGGER TR_ptw_policy_versions_immutable ON ptw_policy_versions AFTER UPDATE, DELETE AS
BEGIN
 SET NOCOUNT ON;
 IF EXISTS(SELECT Id,DocumentId,Number,CONVERT(varbinary(max),Title) AS Title,CONVERT(varbinary(max),ContentJson) AS ContentJson,ContentHash,CreatedById,CreatedAt,SupersedesVersionId FROM deleted
 EXCEPT SELECT Id,DocumentId,Number,CONVERT(varbinary(max),Title),CONVERT(varbinary(max),ContentJson),ContentHash,CreatedById,CreatedAt,SupersedesVersionId FROM inserted)
 THROW 51011, ''Policy version content and provenance are immutable. Create another version.'', 1;
END');
""");
            migrationBuilder.Sql("""
EXEC(N'CREATE TRIGGER TR_ptw_policy_documents_scope ON ptw_policy_documents AFTER INSERT, UPDATE, DELETE AS
BEGIN
 SET NOCOUNT ON;
 IF EXISTS(SELECT Id,OrganizationId,SiteId,Code,Kind,CreatedById,CreatedAt FROM deleted EXCEPT SELECT Id,OrganizationId,SiteId,Code,Kind,CreatedById,CreatedAt FROM inserted)
 THROW 51012, ''Policy identity and company scope are immutable.'', 1;
 IF EXISTS(SELECT 1 FROM inserted i JOIN sites s ON i.SiteId=s.id WHERE s.organization_id<>i.OrganizationId)
 THROW 51013, ''Policy site belongs to another company.'', 1;
END');
""");

        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            // Refuse destructive rollback once evidence exists. In production retain these inert tables.
            migrationBuilder.Sql("""
IF EXISTS(SELECT 1 FROM ptw_policy_documents) OR EXISTS(SELECT 1 FROM ptw_policy_versions) OR EXISTS(SELECT 1 FROM ptw_policy_attestations) OR EXISTS(SELECT 1 FROM ptw_policy_events)
 THROW 51020, 'Policy evidence exists. Retain the tables; a reviewed export/restore plan is required.', 1;
""");
            migrationBuilder.DropTable(
                name: "ptw_policy_attestations");

            migrationBuilder.DropTable(
                name: "ptw_policy_events");

            migrationBuilder.DropTable(
                name: "ptw_policy_versions");

            migrationBuilder.DropTable(
                name: "ptw_policy_documents");
        }
    }
}
