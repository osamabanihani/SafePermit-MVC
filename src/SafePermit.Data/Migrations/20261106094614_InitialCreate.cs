using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SafePermit.Data.Migrations
{
    /// <inheritdoc />
    public partial class InitialCreate : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "commercial_audit_events",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    event_type = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    entity_id = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    note = table.Column<string>(type: "nvarchar(1200)", nullable: true),
                    actor = table.Column<string>(type: "nvarchar(200)", nullable: false),
                    occurred_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_commercial_audit_events", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "commercial_operations",
                columns: table => new
                {
                    id = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    kind = table.Column<string>(type: "nvarchar(30)", nullable: false),
                    payload_hash = table.Column<string>(type: "char(64)", nullable: false),
                    result = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_commercial_operations", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "commercial_requests",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    kind = table.Column<string>(type: "nvarchar(20)", nullable: false),
                    owner_key = table.Column<string>(type: "nvarchar(300)", nullable: true),
                    company_name = table.Column<string>(type: "nvarchar(120)", nullable: false),
                    contact_name = table.Column<string>(type: "nvarchar(80)", nullable: true),
                    email = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    phone = table.Column<string>(type: "nvarchar(30)", nullable: true),
                    address = table.Column<string>(type: "nvarchar(300)", nullable: true),
                    needs = table.Column<string>(type: "nvarchar(1200)", nullable: true),
                    sites = table.Column<int>(type: "int", nullable: true),
                    people = table.Column<int>(type: "int", nullable: true),
                    consent = table.Column<bool>(type: "bit", nullable: true),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_commercial_requests", x => x.id);
                    table.CheckConstraint("CK_commercial_requests_kind", "[kind] IN (N'DEMO', N'QUOTATION', N'RENEWAL')");
                    table.CheckConstraint("CK_commercial_requests_kind_fields", "([kind] = N'DEMO' AND [contact_name] IS NOT NULL AND [sites] IS NOT NULL AND [people] IS NOT NULL AND [consent] = 1) OR ([kind] <> N'DEMO' AND [owner_key] IS NOT NULL)");
                });

            migrationBuilder.CreateTable(
                name: "organizations",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    address_line1 = table.Column<string>(type: "nvarchar(200)", nullable: true),
                    address_line2 = table.Column<string>(type: "nvarchar(200)", nullable: true),
                    city = table.Column<string>(type: "nvarchar(120)", nullable: true),
                    country_code = table.Column<string>(type: "nchar(2)", nullable: true),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    display_name = table.Column<string>(type: "nvarchar(120)", nullable: false),
                    email = table.Column<string>(type: "nvarchar(254)", nullable: true),
                    industry = table.Column<string>(type: "nvarchar(120)", nullable: true),
                    legal_name = table.Column<string>(type: "nvarchar(200)", nullable: false),
                    logo_url = table.Column<string>(type: "nvarchar(500)", nullable: true),
                    phone = table.Column<string>(type: "nvarchar(40)", nullable: true),
                    postal_code = table.Column<string>(type: "nvarchar(20)", nullable: true),
                    region = table.Column<string>(type: "nvarchar(120)", nullable: true),
                    slug = table.Column<string>(type: "nvarchar(60)", nullable: false),
                    status = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'ACTIVE'"),
                    timezone = table.Column<string>(type: "nvarchar(64)", nullable: false, defaultValueSql: "N'UTC'"),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_organizations", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "permissions",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    description = table.Column<string>(type: "nvarchar(300)", nullable: false),
                    key = table.Column<string>(type: "nvarchar(80)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_permissions", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "permit_status_transitions",
                columns: table => new
                {
                    from_status = table.Column<string>(type: "nvarchar(30)", nullable: false),
                    to_status = table.Column<string>(type: "nvarchar(30)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_permit_status_transitions", x => new { x.from_status, x.to_status });
                });

            migrationBuilder.CreateTable(
                name: "roles",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    description = table.Column<string>(type: "nvarchar(500)", nullable: true),
                    key = table.Column<string>(type: "nvarchar(60)", nullable: false),
                    name = table.Column<string>(type: "nvarchar(120)", nullable: false),
                    scope = table.Column<string>(type: "nvarchar(30)", nullable: false),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_roles", x => x.id);
                    table.CheckConstraint("CK_roles_key", "[key] IN (N'WORKER', N'SITE_SUPERVISOR', N'SAFETY_MANAGER', N'ORG_ADMIN', N'SYSTEM_ADMIN')");
                });

            migrationBuilder.CreateTable(
                name: "users",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    deleted_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    email_verified_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    failed_login_count = table.Column<int>(type: "int", nullable: false, defaultValueSql: "0"),
                    full_name = table.Column<string>(type: "nvarchar(160)", nullable: false),
                    job_title = table.Column<string>(type: "nvarchar(120)", nullable: true),
                    last_login_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    locked_until = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    must_change_password = table.Column<bool>(type: "bit", nullable: false, defaultValueSql: "1"),
                    password_changed_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    phone = table.Column<string>(type: "nvarchar(40)", nullable: true),
                    profile_image_url = table.Column<string>(type: "nvarchar(500)", nullable: true),
                    status = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'INVITED'"),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    user_name = table.Column<string>(type: "nvarchar(256)", nullable: true),
                    normalized_user_name = table.Column<string>(type: "nvarchar(256)", nullable: true),
                    email = table.Column<string>(type: "nvarchar(254)", nullable: false),
                    normalized_email = table.Column<string>(type: "nvarchar(256)", nullable: true),
                    EmailConfirmed = table.Column<bool>(type: "bit", nullable: false),
                    password_hash = table.Column<string>(type: "nvarchar(255)", nullable: true),
                    SecurityStamp = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    ConcurrencyStamp = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    PhoneNumber = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    PhoneNumberConfirmed = table.Column<bool>(type: "bit", nullable: false),
                    TwoFactorEnabled = table.Column<bool>(type: "bit", nullable: false),
                    LockoutEnd = table.Column<DateTimeOffset>(type: "datetimeoffset", nullable: true),
                    LockoutEnabled = table.Column<bool>(type: "bit", nullable: false),
                    AccessFailedCount = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_users", x => x.id);
                });

            migrationBuilder.CreateTable(
                name: "commercial_customers",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    request_id = table.Column<string>(type: "char(36)", nullable: false),
                    name = table.Column<string>(type: "nvarchar(120)", nullable: false),
                    email = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    billing_key = table.Column<string>(type: "nvarchar(300)", nullable: true),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_commercial_customers", x => x.id);
                    table.ForeignKey(
                        name: "FK_commercial_customers_request_id_commercial_requests",
                        column: x => x.request_id,
                        principalTable: "commercial_requests",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "commercial_lead_events",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    request_id = table.Column<string>(type: "char(36)", nullable: false),
                    status = table.Column<string>(type: "nvarchar(20)", nullable: false),
                    note = table.Column<string>(type: "nvarchar(500)", nullable: false),
                    occurred_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_commercial_lead_events", x => x.id);
                    table.CheckConstraint("CK_commercial_lead_events_note", "LEN([note]) >= 10");
                    table.CheckConstraint("CK_commercial_lead_events_status", "[status] IN (N'CONTACTED', N'DEMO_DONE', N'CLOSED')");
                    table.ForeignKey(
                        name: "FK_commercial_lead_events_request_id_commercial_requests",
                        column: x => x.request_id,
                        principalTable: "commercial_requests",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "hazard_categories",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    code = table.Column<string>(type: "nvarchar(40)", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    description = table.Column<string>(type: "nvarchar(500)", nullable: true),
                    is_active = table.Column<bool>(type: "bit", nullable: false, defaultValueSql: "1"),
                    name = table.Column<string>(type: "nvarchar(120)", nullable: false),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_hazard_categories", x => x.id);
                    table.ForeignKey(
                        name: "FK_hazard_categories_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "organization_settings",
                columns: table => new
                {
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    default_task_hours = table.Column<int>(type: "int", nullable: false, defaultValueSql: "8"),
                    maximum_task_hours = table.Column<int>(type: "int", nullable: false, defaultValueSql: "24"),
                    admin_notification_options = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    expiry_alert_lead_minutes = table.Column<int>(type: "int", nullable: true),
                    support_contact = table.Column<string>(type: "nvarchar(300)", nullable: true),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    version = table.Column<int>(type: "int", nullable: false, defaultValueSql: "1")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_organization_settings", x => x.organization_id);
                    table.CheckConstraint("CK_organization_settings_hours", "[default_task_hours] > 0 AND [maximum_task_hours] >= [default_task_hours]");
                    table.ForeignKey(
                        name: "FK_organization_settings_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "permit_number_sequences",
                columns: table => new
                {
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    next_value = table.Column<int>(type: "int", nullable: false, defaultValueSql: "1201"),
                    prefix = table.Column<string>(type: "nvarchar(10)", nullable: false, defaultValueSql: "N'PTW'")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_permit_number_sequences", x => x.organization_id);
                    table.ForeignKey(
                        name: "FK_permit_number_sequences_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "risk_matrices",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    is_default = table.Column<bool>(type: "bit", nullable: false, defaultValueSql: "0"),
                    likelihood_levels = table.Column<int>(type: "int", nullable: false, defaultValueSql: "5"),
                    max_acceptable_residual = table.Column<int>(type: "int", nullable: false, defaultValueSql: "9"),
                    name = table.Column<string>(type: "nvarchar(120)", nullable: false),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    severity_levels = table.Column<int>(type: "int", nullable: false, defaultValueSql: "5"),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    version = table.Column<int>(type: "int", nullable: false, defaultValueSql: "1")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_risk_matrices", x => x.id);
                    table.ForeignKey(
                        name: "FK_risk_matrices_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "sites",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    address = table.Column<string>(type: "nvarchar(300)", nullable: true),
                    code = table.Column<string>(type: "nvarchar(30)", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    description = table.Column<string>(type: "nvarchar(500)", nullable: true),
                    latitude = table.Column<decimal>(type: "decimal(9,6)", nullable: true),
                    longitude = table.Column<decimal>(type: "decimal(9,6)", nullable: true),
                    name = table.Column<string>(type: "nvarchar(160)", nullable: false),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    row_version = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false),
                    status = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'ACTIVE'"),
                    timezone = table.Column<string>(type: "nvarchar(64)", nullable: true),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_sites", x => x.id);
                    table.CheckConstraint("CK_sites_status", "[status] IN (N'ACTIVE', N'INACTIVE')");
                    table.ForeignKey(
                        name: "FK_sites_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "role_permissions",
                columns: table => new
                {
                    role_id = table.Column<string>(type: "char(36)", nullable: false),
                    permission_id = table.Column<string>(type: "char(36)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_role_permissions", x => new { x.role_id, x.permission_id });
                    table.ForeignKey(
                        name: "FK_role_permissions_permission_id_permissions",
                        column: x => x.permission_id,
                        principalTable: "permissions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_role_permissions_role_id_roles",
                        column: x => x.role_id,
                        principalTable: "roles",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "AspNetUserClaims",
                columns: table => new
                {
                    Id = table.Column<int>(type: "int", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    UserId = table.Column<string>(type: "char(36)", nullable: false),
                    ClaimType = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    ClaimValue = table.Column<string>(type: "nvarchar(max)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AspNetUserClaims", x => x.Id);
                    table.ForeignKey(
                        name: "FK_AspNetUserClaims_UserId_users",
                        column: x => x.UserId,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "AspNetUserLogins",
                columns: table => new
                {
                    LoginProvider = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    ProviderKey = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    ProviderDisplayName = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    UserId = table.Column<string>(type: "char(36)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AspNetUserLogins", x => new { x.LoginProvider, x.ProviderKey });
                    table.ForeignKey(
                        name: "FK_AspNetUserLogins_UserId_users",
                        column: x => x.UserId,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "AspNetUserTokens",
                columns: table => new
                {
                    UserId = table.Column<string>(type: "char(36)", nullable: false),
                    LoginProvider = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(450)", nullable: false),
                    Value = table.Column<string>(type: "nvarchar(max)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_AspNetUserTokens", x => new { x.UserId, x.LoginProvider, x.Name });
                    table.ForeignKey(
                        name: "FK_AspNetUserTokens_UserId_users",
                        column: x => x.UserId,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "audit_logs",
                columns: table => new
                {
                    id = table.Column<long>(type: "bigint", nullable: false)
                        .Annotation("SqlServer:Identity", "1, 1"),
                    action = table.Column<string>(type: "nvarchar(80)", nullable: false),
                    actor_user_id = table.Column<string>(type: "char(36)", nullable: true),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    entity_id = table.Column<string>(type: "nvarchar(64)", nullable: false),
                    entity_type = table.Column<string>(type: "nvarchar(60)", nullable: false),
                    ip_address = table.Column<string>(type: "nvarchar(64)", nullable: true),
                    new_values = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    organization_id = table.Column<string>(type: "char(36)", nullable: true),
                    previous_values = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    request_id = table.Column<string>(type: "nvarchar(64)", nullable: true),
                    user_agent = table.Column<string>(type: "nvarchar(500)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_audit_logs", x => x.id);
                    table.ForeignKey(
                        name: "FK_audit_logs_actor_user_id_users",
                        column: x => x.actor_user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_audit_logs_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "contact_messages",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    email = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    message = table.Column<string>(type: "nvarchar(800)", nullable: false),
                    name = table.Column<string>(type: "nvarchar(80)", nullable: false),
                    organization_id = table.Column<string>(type: "char(36)", nullable: true),
                    read_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    read_by_id = table.Column<string>(type: "char(36)", nullable: true),
                    submitted_by_id = table.Column<string>(type: "char(36)", nullable: true),
                    topic = table.Column<string>(type: "nvarchar(40)", nullable: false),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    version = table.Column<int>(type: "int", nullable: false, defaultValueSql: "1")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_contact_messages", x => x.id);
                    table.ForeignKey(
                        name: "FK_contact_messages_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_contact_messages_read_by_id_users",
                        column: x => x.read_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_contact_messages_submitted_by_id_users",
                        column: x => x.submitted_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "contractors",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    approval_expires_at = table.Column<DateOnly>(type: "date", nullable: true),
                    approval_status = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'PENDING'"),
                    approved_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    approved_by_id = table.Column<string>(type: "char(36)", nullable: true),
                    certification_expires_at = table.Column<DateOnly>(type: "date", nullable: true),
                    certification_status = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'NOT_PROVIDED'"),
                    company_name = table.Column<string>(type: "nvarchar(200)", nullable: false),
                    contact_name = table.Column<string>(type: "nvarchar(160)", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    deleted_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    email = table.Column<string>(type: "nvarchar(254)", nullable: false),
                    insurance_coverage_amount = table.Column<decimal>(type: "decimal(14,2)", nullable: true),
                    insurance_expires_at = table.Column<DateOnly>(type: "date", nullable: true),
                    insurance_policy_number = table.Column<string>(type: "nvarchar(80)", nullable: true),
                    insurance_provider = table.Column<string>(type: "nvarchar(160)", nullable: true),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    phone = table.Column<string>(type: "nvarchar(40)", nullable: true),
                    registration_number = table.Column<string>(type: "nvarchar(80)", nullable: false),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_contractors", x => x.id);
                    table.ForeignKey(
                        name: "FK_contractors_approved_by_id_users",
                        column: x => x.approved_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_contractors_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "email_change_requests",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    cancelled_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    completed_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    current_email = table.Column<string>(type: "nvarchar(254)", nullable: false),
                    expires_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    new_email = table.Column<string>(type: "nvarchar(254)", nullable: false),
                    status = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'PENDING'"),
                    user_id = table.Column<string>(type: "char(36)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_email_change_requests", x => x.id);
                    table.ForeignKey(
                        name: "FK_email_change_requests_user_id_users",
                        column: x => x.user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "sessions",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    expires_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    ip_address = table.Column<string>(type: "nvarchar(64)", nullable: true),
                    revoked_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    token_hash = table.Column<string>(type: "nchar(64)", nullable: false),
                    user_agent = table.Column<string>(type: "nvarchar(500)", nullable: true),
                    user_id = table.Column<string>(type: "char(36)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_sessions", x => x.id);
                    table.ForeignKey(
                        name: "FK_sessions_user_id_users",
                        column: x => x.user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "user_roles",
                columns: table => new
                {
                    user_id = table.Column<string>(type: "char(36)", nullable: false),
                    role_id = table.Column<string>(type: "char(36)", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    granted_by_id = table.Column<string>(type: "char(36)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_user_roles", x => new { x.user_id, x.role_id });
                    table.ForeignKey(
                        name: "FK_user_roles_granted_by_id_users",
                        column: x => x.granted_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_user_roles_role_id_roles",
                        column: x => x.role_id,
                        principalTable: "roles",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_user_roles_user_id_users",
                        column: x => x.user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "quotations",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    customer_id = table.Column<string>(type: "char(36)", nullable: false),
                    status = table.Column<string>(type: "nvarchar(20)", nullable: false, defaultValueSql: "N'DRAFT'"),
                    total_minor = table.Column<long>(type: "bigint", nullable: false),
                    currency = table.Column<string>(type: "nchar(3)", nullable: false),
                    sites = table.Column<int>(type: "int", nullable: false),
                    users = table.Column<int>(type: "int", nullable: false),
                    valid_until = table.Column<DateOnly>(type: "date", nullable: false),
                    scope = table.Column<string>(type: "nvarchar(1200)", nullable: false),
                    evidence = table.Column<string>(type: "nvarchar(500)", nullable: true),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_quotations", x => x.id);
                    table.CheckConstraint("CK_quotations_amount", "[total_minor] > 0 AND [total_minor] <= 1000000000000");
                    table.CheckConstraint("CK_quotations_currency", "[currency] IN (N'JOD', N'USD')");
                    table.CheckConstraint("CK_quotations_evidence", "([status] = N'DRAFT') OR (LEN(ISNULL([evidence], N'')) >= 10)");
                    table.CheckConstraint("CK_quotations_limits", "[sites] BETWEEN 1 AND 10000 AND [users] BETWEEN 1 AND 100000");
                    table.CheckConstraint("CK_quotations_scope", "LEN([scope]) >= 10");
                    table.CheckConstraint("CK_quotations_status", "[status] IN (N'DRAFT', N'SENT', N'ACCEPTED', N'DECLINED')");
                    table.ForeignKey(
                        name: "FK_quotations_customer_id_commercial_customers",
                        column: x => x.customer_id,
                        principalTable: "commercial_customers",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "hazards",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    category_id = table.Column<string>(type: "char(36)", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    description = table.Column<string>(type: "nvarchar(1000)", nullable: true),
                    is_active = table.Column<bool>(type: "bit", nullable: false, defaultValueSql: "1"),
                    name = table.Column<string>(type: "nvarchar(160)", nullable: false),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    typical_controls = table.Column<string>(type: "nvarchar(2000)", nullable: true),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_hazards", x => x.id);
                    table.ForeignKey(
                        name: "FK_hazards_category_id_hazard_categories",
                        column: x => x.category_id,
                        principalTable: "hazard_categories",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_hazards_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "permit_types",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    code = table.Column<string>(type: "nvarchar(40)", nullable: false),
                    color_hex = table.Column<string>(type: "nchar(7)", nullable: true),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    default_validity_hours = table.Column<int>(type: "int", nullable: false, defaultValueSql: "8"),
                    description = table.Column<string>(type: "nvarchar(1000)", nullable: true),
                    is_active = table.Column<bool>(type: "bit", nullable: false, defaultValueSql: "1"),
                    max_validity_hours = table.Column<int>(type: "int", nullable: false, defaultValueSql: "12"),
                    name = table.Column<string>(type: "nvarchar(120)", nullable: false),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    requires_gas_test = table.Column<bool>(type: "bit", nullable: false, defaultValueSql: "0"),
                    requires_isolation = table.Column<bool>(type: "bit", nullable: false, defaultValueSql: "0"),
                    risk_matrix_id = table.Column<string>(type: "char(36)", nullable: true),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_permit_types", x => x.id);
                    table.ForeignKey(
                        name: "FK_permit_types_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_types_risk_matrix_id_risk_matrices",
                        column: x => x.risk_matrix_id,
                        principalTable: "risk_matrices",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "risk_matrix_bands",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    level = table.Column<string>(type: "nvarchar(30)", nullable: false),
                    matrix_id = table.Column<string>(type: "char(36)", nullable: false),
                    max_score = table.Column<int>(type: "int", nullable: false),
                    min_score = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_risk_matrix_bands", x => x.id);
                    table.ForeignKey(
                        name: "FK_risk_matrix_bands_matrix_id_risk_matrices",
                        column: x => x.matrix_id,
                        principalTable: "risk_matrices",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "risk_indicators",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    analyst_id = table.Column<string>(type: "char(36)", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    interpretation = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    location_reference = table.Column<string>(type: "nvarchar(300)", nullable: true),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    site_id = table.Column<string>(type: "char(36)", nullable: false),
                    status = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'OPEN'"),
                    title = table.Column<string>(type: "nvarchar(160)", nullable: false),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    version = table.Column<int>(type: "int", nullable: false, defaultValueSql: "1")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_risk_indicators", x => x.id);
                    table.ForeignKey(
                        name: "FK_risk_indicators_analyst_id_users",
                        column: x => x.analyst_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_risk_indicators_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_risk_indicators_site_id_sites",
                        column: x => x.site_id,
                        principalTable: "sites",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "safety_passports",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    employee_identifier = table.Column<string>(type: "nvarchar(60)", nullable: true),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    site_id = table.Column<string>(type: "char(36)", nullable: false),
                    status = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'PENDING'"),
                    subject_user_id = table.Column<string>(type: "char(36)", nullable: false),
                    title = table.Column<string>(type: "nvarchar(160)", nullable: false),
                    training_evidence = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    valid_until = table.Column<DateOnly>(type: "date", nullable: false),
                    verified_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    verified_by_id = table.Column<string>(type: "char(36)", nullable: true),
                    version = table.Column<int>(type: "int", nullable: false, defaultValueSql: "1")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_safety_passports", x => x.id);
                    table.ForeignKey(
                        name: "FK_safety_passports_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_safety_passports_site_id_sites",
                        column: x => x.site_id,
                        principalTable: "sites",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_safety_passports_subject_user_id_users",
                        column: x => x.subject_user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_safety_passports_verified_by_id_users",
                        column: x => x.verified_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "zones",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    code = table.Column<string>(type: "nvarchar(30)", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    description = table.Column<string>(type: "nvarchar(500)", nullable: true),
                    name = table.Column<string>(type: "nvarchar(160)", nullable: false),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    site_id = table.Column<string>(type: "char(36)", nullable: false),
                    status = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'ACTIVE'"),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_zones", x => x.id);
                    table.ForeignKey(
                        name: "FK_zones_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_zones_site_id_sites",
                        column: x => x.site_id,
                        principalTable: "sites",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "organization_memberships",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    contractor_id = table.Column<string>(type: "char(36)", nullable: true),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    employee_number = table.Column<string>(type: "nvarchar(60)", nullable: true),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    status = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'ACTIVE'"),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    user_id = table.Column<string>(type: "char(36)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_organization_memberships", x => x.id);
                    table.ForeignKey(
                        name: "FK_organization_memberships_contractor_id_contractors",
                        column: x => x.contractor_id,
                        principalTable: "contractors",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_organization_memberships_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_organization_memberships_user_id_users",
                        column: x => x.user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "email_change_verifications",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    address_role = table.Column<string>(type: "nvarchar(20)", nullable: false),
                    consumed_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    issued_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    request_id = table.Column<string>(type: "char(36)", nullable: false),
                    token_hash = table.Column<string>(type: "nchar(64)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_email_change_verifications", x => x.id);
                    table.ForeignKey(
                        name: "FK_email_change_verifications_request_id_email_change_requests",
                        column: x => x.request_id,
                        principalTable: "email_change_requests",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "idempotency_requests",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    actor_user_id = table.Column<string>(type: "char(36)", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    email_change_request_id = table.Column<string>(type: "char(36)", nullable: true),
                    expires_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    hmac_key_id = table.Column<string>(type: "nvarchar(80)", nullable: false),
                    operation = table.Column<string>(type: "nvarchar(80)", nullable: false),
                    payload_hmac = table.Column<string>(type: "nchar(64)", nullable: false),
                    request_key = table.Column<string>(type: "nvarchar(128)", nullable: false),
                    response_body = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    response_status = table.Column<int>(type: "int", nullable: true),
                    state = table.Column<string>(type: "nvarchar(20)", nullable: false, defaultValueSql: "N'PENDING'")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_idempotency_requests", x => x.id);
                    table.ForeignKey(
                        name: "FK_idempotency_requests_actor_user_id_users",
                        column: x => x.actor_user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_idempotency_requests_email_change_request_id_email_change_requests",
                        column: x => x.email_change_request_id,
                        principalTable: "email_change_requests",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "agreements",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    customer_id = table.Column<string>(type: "char(36)", nullable: false),
                    quotation_id = table.Column<string>(type: "char(36)", nullable: false),
                    start_date = table.Column<DateOnly>(type: "date", nullable: false),
                    end_date = table.Column<DateOnly>(type: "date", nullable: false),
                    status = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'PENDING_PAYMENT'"),
                    setup_evidence = table.Column<string>(type: "nvarchar(500)", nullable: true),
                    setup_recorded_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_agreements", x => x.id);
                    table.CheckConstraint("CK_agreements_setup", "([status] <> N'ACTIVE') OR (LEN(ISNULL([setup_evidence], N'')) >= 10 AND [setup_recorded_at] IS NOT NULL)");
                    table.CheckConstraint("CK_agreements_status", "[status] IN (N'PENDING_PAYMENT', N'PAID_AWAITING_SETUP', N'ACTIVE')");
                    table.CheckConstraint("CK_agreements_term", "[end_date] > [start_date]");
                    table.ForeignKey(
                        name: "FK_agreements_customer_id_commercial_customers",
                        column: x => x.customer_id,
                        principalTable: "commercial_customers",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_agreements_quotation_id_quotations",
                        column: x => x.quotation_id,
                        principalTable: "quotations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "checklist_templates",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    is_active = table.Column<bool>(type: "bit", nullable: false, defaultValueSql: "1"),
                    name = table.Column<string>(type: "nvarchar(160)", nullable: false),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    permit_type_id = table.Column<string>(type: "char(36)", nullable: false),
                    published_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    version = table.Column<int>(type: "int", nullable: false, defaultValueSql: "1")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_checklist_templates", x => x.id);
                    table.ForeignKey(
                        name: "FK_checklist_templates_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_checklist_templates_permit_type_id_permit_types",
                        column: x => x.permit_type_id,
                        principalTable: "permit_types",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "permit_type_approval_steps",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    is_active = table.Column<bool>(type: "bit", nullable: false, defaultValueSql: "1"),
                    name = table.Column<string>(type: "nvarchar(120)", nullable: false),
                    permit_type_id = table.Column<string>(type: "char(36)", nullable: false),
                    required_role_id = table.Column<string>(type: "char(36)", nullable: false),
                    step_order = table.Column<int>(type: "int", nullable: false),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_permit_type_approval_steps", x => x.id);
                    table.ForeignKey(
                        name: "FK_permit_type_approval_steps_permit_type_id_permit_types",
                        column: x => x.permit_type_id,
                        principalTable: "permit_types",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_type_approval_steps_required_role_id_roles",
                        column: x => x.required_role_id,
                        principalTable: "roles",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "work_areas",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    code = table.Column<string>(type: "nvarchar(30)", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    description = table.Column<string>(type: "nvarchar(500)", nullable: true),
                    name = table.Column<string>(type: "nvarchar(160)", nullable: false),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    row_version = table.Column<byte[]>(type: "rowversion", rowVersion: true, nullable: false),
                    site_id = table.Column<string>(type: "char(36)", nullable: false),
                    status = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'ACTIVE'"),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    zone_id = table.Column<string>(type: "char(36)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_work_areas", x => x.id);
                    table.CheckConstraint("CK_work_areas_status", "[status] IN (N'ACTIVE', N'INACTIVE')");
                    table.ForeignKey(
                        name: "FK_work_areas_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_work_areas_site_id_sites",
                        column: x => x.site_id,
                        principalTable: "sites",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_work_areas_zone_id_zones",
                        column: x => x.zone_id,
                        principalTable: "zones",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "zone_risk_observations",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    controls = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    likelihood = table.Column<int>(type: "int", nullable: false),
                    location_reference = table.Column<string>(type: "nvarchar(300)", nullable: true),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    recorded_by_id = table.Column<string>(type: "char(36)", nullable: false),
                    severity = table.Column<int>(type: "int", nullable: false),
                    site_id = table.Column<string>(type: "char(36)", nullable: false),
                    status = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'OPEN'"),
                    title = table.Column<string>(type: "nvarchar(160)", nullable: false),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    version = table.Column<int>(type: "int", nullable: false, defaultValueSql: "1"),
                    zone_id = table.Column<string>(type: "char(36)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_zone_risk_observations", x => x.id);
                    table.ForeignKey(
                        name: "FK_zone_risk_observations_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_zone_risk_observations_recorded_by_id_users",
                        column: x => x.recorded_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_zone_risk_observations_site_id_sites",
                        column: x => x.site_id,
                        principalTable: "sites",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_zone_risk_observations_zone_id_zones",
                        column: x => x.zone_id,
                        principalTable: "zones",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "membership_roles",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    granted_by_id = table.Column<string>(type: "char(36)", nullable: true),
                    membership_id = table.Column<string>(type: "char(36)", nullable: false),
                    role_id = table.Column<string>(type: "char(36)", nullable: false),
                    site_id = table.Column<string>(type: "char(36)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_membership_roles", x => x.id);
                    table.ForeignKey(
                        name: "FK_membership_roles_granted_by_id_users",
                        column: x => x.granted_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_membership_roles_membership_id_organization_memberships",
                        column: x => x.membership_id,
                        principalTable: "organization_memberships",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_membership_roles_role_id_roles",
                        column: x => x.role_id,
                        principalTable: "roles",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_membership_roles_site_id_sites",
                        column: x => x.site_id,
                        principalTable: "sites",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "email_change_deliveries",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    attempt_count = table.Column<int>(type: "int", nullable: false, defaultValueSql: "0"),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    encrypted_payload = table.Column<byte[]>(type: "varbinary(max)", nullable: false),
                    encryption_key_id = table.Column<string>(type: "nvarchar(200)", nullable: false),
                    last_error_code = table.Column<string>(type: "nvarchar(80)", nullable: true),
                    lease_until = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    next_attempt_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    provider_message_id = table.Column<string>(type: "nvarchar(200)", nullable: true),
                    recipient_email = table.Column<string>(type: "nvarchar(254)", nullable: false),
                    sent_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    status = table.Column<string>(type: "nvarchar(20)", nullable: false, defaultValueSql: "N'PENDING'"),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    verification_id = table.Column<string>(type: "char(36)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_email_change_deliveries", x => x.id);
                    table.ForeignKey(
                        name: "FK_email_change_deliveries_verification_id_email_change_verifications",
                        column: x => x.verification_id,
                        principalTable: "email_change_verifications",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "invoices",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    number = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    agreement_id = table.Column<string>(type: "char(36)", nullable: false),
                    total_minor = table.Column<long>(type: "bigint", nullable: false),
                    currency = table.Column<string>(type: "nchar(3)", nullable: false),
                    status = table.Column<string>(type: "nvarchar(20)", nullable: false, defaultValueSql: "N'ISSUED'"),
                    due_date = table.Column<DateOnly>(type: "date", nullable: false),
                    issued_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_invoices", x => x.id);
                    table.CheckConstraint("CK_invoices_amount", "[total_minor] > 0 AND [total_minor] <= 1000000000000");
                    table.CheckConstraint("CK_invoices_currency", "[currency] IN (N'JOD', N'USD')");
                    table.CheckConstraint("CK_invoices_status", "[status] IN (N'ISSUED', N'PAID')");
                    table.ForeignKey(
                        name: "FK_invoices_agreement_id_agreements",
                        column: x => x.agreement_id,
                        principalTable: "agreements",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "checklist_template_items",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    allow_not_applicable = table.Column<bool>(type: "bit", nullable: false, defaultValueSql: "0"),
                    code = table.Column<string>(type: "nvarchar(40)", nullable: false),
                    guidance = table.Column<string>(type: "nvarchar(1000)", nullable: true),
                    is_required = table.Column<bool>(type: "bit", nullable: false, defaultValueSql: "1"),
                    numeric_max = table.Column<decimal>(type: "decimal(12,3)", nullable: true),
                    numeric_min = table.Column<decimal>(type: "decimal(12,3)", nullable: true),
                    prompt = table.Column<string>(type: "nvarchar(300)", nullable: false),
                    requires_evidence = table.Column<bool>(type: "bit", nullable: false, defaultValueSql: "0"),
                    response_type = table.Column<string>(type: "nvarchar(30)", nullable: false),
                    sort_order = table.Column<int>(type: "int", nullable: false),
                    template_id = table.Column<string>(type: "char(36)", nullable: false),
                    unit = table.Column<string>(type: "nvarchar(20)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_checklist_template_items", x => x.id);
                    table.ForeignKey(
                        name: "FK_checklist_template_items_template_id_checklist_templates",
                        column: x => x.template_id,
                        principalTable: "checklist_templates",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "tasks",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    title = table.Column<string>(type: "nvarchar(80)", nullable: false),
                    description = table.Column<string>(type: "nvarchar(500)", nullable: false),
                    permit_type_id = table.Column<string>(type: "char(36)", nullable: false),
                    site_id = table.Column<string>(type: "char(36)", nullable: false),
                    work_area_id = table.Column<string>(type: "char(36)", nullable: false),
                    planned_start_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    planned_end_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    supervisor_id = table.Column<string>(type: "char(36)", nullable: false),
                    stage = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'AWAITING_SAFETY'"),
                    released_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    version = table.Column<int>(type: "int", nullable: false, defaultValueSql: "1")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_tasks", x => x.id);
                    table.CheckConstraint("CK_tasks_released", "([stage] = N'RELEASED' AND [released_at] IS NOT NULL) OR ([stage] <> N'RELEASED' AND [released_at] IS NULL)");
                    table.CheckConstraint("CK_tasks_schedule", "[planned_end_at] > [planned_start_at]");
                    table.CheckConstraint("CK_tasks_stage", "[stage] IN (N'AWAITING_SAFETY', N'RECOMMENDED', N'RETURNED', N'RELEASED')");
                    table.ForeignKey(
                        name: "FK_tasks_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_tasks_permit_type_id_permit_types",
                        column: x => x.permit_type_id,
                        principalTable: "permit_types",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_tasks_site_id_sites",
                        column: x => x.site_id,
                        principalTable: "sites",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_tasks_supervisor_id_users",
                        column: x => x.supervisor_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_tasks_work_area_id_work_areas",
                        column: x => x.work_area_id,
                        principalTable: "work_areas",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "payments",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    invoice_id = table.Column<string>(type: "char(36)", nullable: false),
                    total_minor = table.Column<long>(type: "bigint", nullable: false),
                    currency = table.Column<string>(type: "nchar(3)", nullable: false),
                    method = table.Column<string>(type: "nvarchar(20)", nullable: false, defaultValueSql: "N'BANK_TRANSFER'"),
                    reference = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    note = table.Column<string>(type: "nvarchar(500)", nullable: false),
                    paid_date = table.Column<DateOnly>(type: "date", nullable: false),
                    recorded_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_payments", x => x.id);
                    table.CheckConstraint("CK_payments_amount", "[total_minor] > 0 AND [total_minor] <= 1000000000000");
                    table.CheckConstraint("CK_payments_currency", "[currency] IN (N'JOD', N'USD')");
                    table.CheckConstraint("CK_payments_method", "[method] IN (N'BANK_TRANSFER')");
                    table.CheckConstraint("CK_payments_text", "LEN([reference]) >= 5 AND LEN([note]) >= 10");
                    table.ForeignKey(
                        name: "FK_payments_invoice_id_invoices",
                        column: x => x.invoice_id,
                        principalTable: "invoices",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "permits",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    actual_end_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    actual_start_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    approved_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    cancellation_reason = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    checklist_template_id = table.Column<string>(type: "char(36)", nullable: true),
                    closed_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    closed_by_id = table.Column<string>(type: "char(36)", nullable: true),
                    closure_notes = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    contractor_id = table.Column<string>(type: "char(36)", nullable: true),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    description = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    emergency_instructions = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    is_emergency = table.Column<bool>(type: "bit", nullable: false, defaultValueSql: "0"),
                    isolation_requirements = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    issued_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    issued_by_id = table.Column<string>(type: "char(36)", nullable: true),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    permit_number = table.Column<string>(type: "nvarchar(30)", nullable: false),
                    permit_type_id = table.Column<string>(type: "char(36)", nullable: false),
                    planned_end_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    planned_start_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    planned_worker_count = table.Column<int>(type: "int", nullable: false),
                    priority = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'NORMAL'"),
                    requested_by_id = table.Column<string>(type: "char(36)", nullable: false),
                    required_ppe = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    requires_competency_check = table.Column<bool>(type: "bit", nullable: true),
                    requires_gas_test = table.Column<bool>(type: "bit", nullable: true),
                    requires_isolation = table.Column<bool>(type: "bit", nullable: true),
                    review_cycle = table.Column<int>(type: "int", nullable: false, defaultValueSql: "0"),
                    revision_number = table.Column<int>(type: "int", nullable: false, defaultValueSql: "0"),
                    site_id = table.Column<string>(type: "char(36)", nullable: false),
                    status = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'DRAFT'"),
                    submitted_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    supervisor_id = table.Column<string>(type: "char(36)", nullable: true),
                    timezone = table.Column<string>(type: "nvarchar(64)", nullable: true),
                    title = table.Column<string>(type: "nvarchar(160)", nullable: false),
                    tools_and_equipment = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    version = table.Column<int>(type: "int", nullable: false, defaultValueSql: "1"),
                    work_area_id = table.Column<string>(type: "char(36)", nullable: false),
                    work_conditions = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    task_id = table.Column<string>(type: "char(36)", nullable: true),
                    closed_without_report = table.Column<bool>(type: "bit", nullable: false, defaultValueSql: "0"),
                    expired_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_permits", x => x.id);
                    table.CheckConstraint("CK_permits_expired_state", "([expired_at] IS NULL) OR ([status] = N'EXPIRED') OR ([status] = N'CLOSED')");
                    table.CheckConstraint("CK_permits_status", "[status] IN (N'DRAFT', N'PENDING_SUPERVISOR_REVIEW', N'PENDING_SAFETY_REVIEW', N'PENDING_ADMIN_APPROVAL', N'APPROVED', N'ACTIVE', N'RETURNED_FOR_CORRECTION', N'REJECTED', N'STOPPED', N'EXPIRED', N'CLOSED', N'CANCELLED')");
                    table.ForeignKey(
                        name: "FK_permits_checklist_template_id_checklist_templates",
                        column: x => x.checklist_template_id,
                        principalTable: "checklist_templates",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permits_closed_by_id_users",
                        column: x => x.closed_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permits_contractor_id_contractors",
                        column: x => x.contractor_id,
                        principalTable: "contractors",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permits_issued_by_id_users",
                        column: x => x.issued_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permits_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permits_permit_type_id_permit_types",
                        column: x => x.permit_type_id,
                        principalTable: "permit_types",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permits_requested_by_id_users",
                        column: x => x.requested_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permits_site_id_sites",
                        column: x => x.site_id,
                        principalTable: "sites",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permits_supervisor_id_users",
                        column: x => x.supervisor_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permits_task_id_tasks",
                        column: x => x.task_id,
                        principalTable: "tasks",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permits_work_area_id_work_areas",
                        column: x => x.work_area_id,
                        principalTable: "work_areas",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "task_hazards",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    task_id = table.Column<string>(type: "char(36)", nullable: false),
                    position = table.Column<int>(type: "int", nullable: false),
                    hazard_description = table.Column<string>(type: "nvarchar(200)", nullable: false),
                    control_measures = table.Column<string>(type: "nvarchar(500)", nullable: false),
                    likelihood = table.Column<int>(type: "int", nullable: false),
                    severity = table.Column<int>(type: "int", nullable: false),
                    residual_likelihood = table.Column<int>(type: "int", nullable: false),
                    residual_severity = table.Column<int>(type: "int", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_task_hazards", x => x.id);
                    table.CheckConstraint("CK_task_hazards_ratings", "[likelihood] BETWEEN 1 AND 5 AND [severity] BETWEEN 1 AND 5 AND [residual_likelihood] BETWEEN 1 AND 5 AND [residual_severity] BETWEEN 1 AND 5");
                    table.CheckConstraint("CK_task_hazards_residual", "[residual_likelihood] * [residual_severity] < 10 AND [residual_likelihood] * [residual_severity] < [likelihood] * [severity]");
                    table.CheckConstraint("CK_task_hazards_text", "LEN([hazard_description]) >= 3 AND LEN([control_measures]) >= 10");
                    table.ForeignKey(
                        name: "FK_task_hazards_task_id_tasks",
                        column: x => x.task_id,
                        principalTable: "tasks",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "task_recommendations",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    task_id = table.Column<string>(type: "char(36)", nullable: false),
                    decision = table.Column<string>(type: "nvarchar(20)", nullable: false),
                    comment = table.Column<string>(type: "nvarchar(500)", nullable: true),
                    decided_by_id = table.Column<string>(type: "char(36)", nullable: false),
                    hazards_changed = table.Column<bool>(type: "bit", nullable: false, defaultValueSql: "0"),
                    hazards_snapshot = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_task_recommendations", x => x.id);
                    table.CheckConstraint("CK_task_recommendations_decision", "[decision] IN (N'RECOMMENDED', N'RETURNED')");
                    table.CheckConstraint("CK_task_recommendations_reason", "[decision] = N'RECOMMENDED' OR LEN(ISNULL([comment], N'')) >= 5");
                    table.ForeignKey(
                        name: "FK_task_recommendations_decided_by_id_users",
                        column: x => x.decided_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_task_recommendations_task_id_tasks",
                        column: x => x.task_id,
                        principalTable: "tasks",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "task_workers",
                columns: table => new
                {
                    task_id = table.Column<string>(type: "char(36)", nullable: false),
                    worker_id = table.Column<string>(type: "char(36)", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_task_workers", x => new { x.task_id, x.worker_id });
                    table.ForeignKey(
                        name: "FK_task_workers_task_id_tasks",
                        column: x => x.task_id,
                        principalTable: "tasks",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_task_workers_worker_id_users",
                        column: x => x.worker_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "incidents",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    closed_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    closed_by_id = table.Column<string>(type: "char(36)", nullable: true),
                    closure_evidence = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    description = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    immediate_action = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    incident_type = table.Column<string>(type: "nvarchar(30)", nullable: false),
                    investigation_lead_id = table.Column<string>(type: "char(36)", nullable: true),
                    investigation_status = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'NOT_STARTED'"),
                    location_detail = table.Column<string>(type: "nvarchar(300)", nullable: true),
                    occurred_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    permit_id = table.Column<string>(type: "char(36)", nullable: true),
                    reported_by_id = table.Column<string>(type: "char(36)", nullable: false),
                    root_cause = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    severity = table.Column<string>(type: "nvarchar(30)", nullable: false),
                    site_id = table.Column<string>(type: "char(36)", nullable: false),
                    title = table.Column<string>(type: "nvarchar(160)", nullable: false),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    work_area_id = table.Column<string>(type: "char(36)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_incidents", x => x.id);
                    table.ForeignKey(
                        name: "FK_incidents_closed_by_id_users",
                        column: x => x.closed_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_incidents_investigation_lead_id_users",
                        column: x => x.investigation_lead_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_incidents_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_incidents_permit_id_permits",
                        column: x => x.permit_id,
                        principalTable: "permits",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_incidents_reported_by_id_users",
                        column: x => x.reported_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_incidents_site_id_sites",
                        column: x => x.site_id,
                        principalTable: "sites",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_incidents_work_area_id_work_areas",
                        column: x => x.work_area_id,
                        principalTable: "work_areas",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "inspections",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    completed_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    inspected_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    inspection_type = table.Column<string>(type: "nvarchar(30)", nullable: false),
                    inspector_id = table.Column<string>(type: "char(36)", nullable: false),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    permit_id = table.Column<string>(type: "char(36)", nullable: true),
                    scheduled_for = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    site_id = table.Column<string>(type: "char(36)", nullable: false),
                    status = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'SCHEDULED'"),
                    summary = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    work_area_id = table.Column<string>(type: "char(36)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_inspections", x => x.id);
                    table.ForeignKey(
                        name: "FK_inspections_inspector_id_users",
                        column: x => x.inspector_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_inspections_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_inspections_permit_id_permits",
                        column: x => x.permit_id,
                        principalTable: "permits",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_inspections_site_id_sites",
                        column: x => x.site_id,
                        principalTable: "sites",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_inspections_work_area_id_work_areas",
                        column: x => x.work_area_id,
                        principalTable: "work_areas",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "permit_checklist_responses",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    completed_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    completed_by_id = table.Column<string>(type: "char(36)", nullable: true),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    notes = table.Column<string>(type: "nvarchar(2000)", nullable: true),
                    numeric_value = table.Column<decimal>(type: "decimal(12,3)", nullable: true),
                    permit_id = table.Column<string>(type: "char(36)", nullable: false),
                    template_item_id = table.Column<string>(type: "char(36)", nullable: false),
                    text_value = table.Column<string>(type: "nvarchar(2000)", nullable: true),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    yes_no_na = table.Column<string>(type: "nvarchar(30)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_permit_checklist_responses", x => x.id);
                    table.ForeignKey(
                        name: "FK_permit_checklist_responses_completed_by_id_users",
                        column: x => x.completed_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_checklist_responses_permit_id_permits",
                        column: x => x.permit_id,
                        principalTable: "permits",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_checklist_responses_template_item_id_checklist_template_items",
                        column: x => x.template_item_id,
                        principalTable: "checklist_template_items",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "permit_extensions",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    decided_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    decided_by_id = table.Column<string>(type: "char(36)", nullable: true),
                    decision_comment = table.Column<string>(type: "nvarchar(1000)", nullable: true),
                    permit_id = table.Column<string>(type: "char(36)", nullable: false),
                    previous_end_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    reason = table.Column<string>(type: "nvarchar(1000)", nullable: false),
                    requested_by_id = table.Column<string>(type: "char(36)", nullable: false),
                    requested_end_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false),
                    status = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'PENDING'")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_permit_extensions", x => x.id);
                    table.ForeignKey(
                        name: "FK_permit_extensions_decided_by_id_users",
                        column: x => x.decided_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_extensions_permit_id_permits",
                        column: x => x.permit_id,
                        principalTable: "permits",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_extensions_requested_by_id_users",
                        column: x => x.requested_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "permit_isolations",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    energy_and_control_details = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    location_reference = table.Column<string>(type: "nvarchar(300)", nullable: true),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    permit_id = table.Column<string>(type: "char(36)", nullable: false),
                    status = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'PENDING'"),
                    title = table.Column<string>(type: "nvarchar(160)", nullable: false),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    verification_evidence = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    verified_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    verified_by_id = table.Column<string>(type: "char(36)", nullable: true),
                    verifier_id = table.Column<string>(type: "char(36)", nullable: true),
                    version = table.Column<int>(type: "int", nullable: false, defaultValueSql: "1")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_permit_isolations", x => x.id);
                    table.ForeignKey(
                        name: "FK_permit_isolations_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_isolations_permit_id_permits",
                        column: x => x.permit_id,
                        principalTable: "permits",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_isolations_verified_by_id_users",
                        column: x => x.verified_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_isolations_verifier_id_users",
                        column: x => x.verifier_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "permit_passports",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    linked_by_id = table.Column<string>(type: "char(36)", nullable: false),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    passport_id = table.Column<string>(type: "char(36)", nullable: false),
                    permit_id = table.Column<string>(type: "char(36)", nullable: false),
                    site_id = table.Column<string>(type: "char(36)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_permit_passports", x => x.id);
                    table.ForeignKey(
                        name: "FK_permit_passports_linked_by_id_users",
                        column: x => x.linked_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_passports_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_passports_passport_id_safety_passports",
                        column: x => x.passport_id,
                        principalTable: "safety_passports",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_passports_permit_id_permits",
                        column: x => x.permit_id,
                        principalTable: "permits",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_passports_site_id_sites",
                        column: x => x.site_id,
                        principalTable: "sites",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "permit_review_cycles",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    closed_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    configuration_snapshot = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    cycle_number = table.Column<int>(type: "int", nullable: false),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    permit_id = table.Column<string>(type: "char(36)", nullable: false),
                    permit_version = table.Column<int>(type: "int", nullable: false),
                    reason = table.Column<string>(type: "nvarchar(30)", nullable: false),
                    started_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    started_by_id = table.Column<string>(type: "char(36)", nullable: false),
                    submission_snapshot = table.Column<string>(type: "nvarchar(max)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_permit_review_cycles", x => x.id);
                    table.ForeignKey(
                        name: "FK_permit_review_cycles_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_review_cycles_permit_id_permits",
                        column: x => x.permit_id,
                        principalTable: "permits",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_review_cycles_started_by_id_users",
                        column: x => x.started_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "permit_revisions",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    approved_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    approved_by_id = table.Column<string>(type: "char(36)", nullable: true),
                    changed_by_id = table.Column<string>(type: "char(36)", nullable: false),
                    changes = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    permit_id = table.Column<string>(type: "char(36)", nullable: false),
                    reason = table.Column<string>(type: "nvarchar(1000)", nullable: false),
                    revision_number = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_permit_revisions", x => x.id);
                    table.ForeignKey(
                        name: "FK_permit_revisions_approved_by_id_users",
                        column: x => x.approved_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_revisions_changed_by_id_users",
                        column: x => x.changed_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_revisions_permit_id_permits",
                        column: x => x.permit_id,
                        principalTable: "permits",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "permit_safety_gates",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    permit_id = table.Column<string>(type: "char(36)", nullable: false),
                    required_evidence = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    reviewer_id = table.Column<string>(type: "char(36)", nullable: true),
                    status = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'PENDING'"),
                    title = table.Column<string>(type: "nvarchar(160)", nullable: false),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    verification_evidence = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    verified_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    verified_by_id = table.Column<string>(type: "char(36)", nullable: true),
                    version = table.Column<int>(type: "int", nullable: false, defaultValueSql: "1")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_permit_safety_gates", x => x.id);
                    table.ForeignKey(
                        name: "FK_permit_safety_gates_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_safety_gates_permit_id_permits",
                        column: x => x.permit_id,
                        principalTable: "permits",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_safety_gates_reviewer_id_users",
                        column: x => x.reviewer_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_safety_gates_verified_by_id_users",
                        column: x => x.verified_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "permit_suspensions",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    permit_id = table.Column<string>(type: "char(36)", nullable: false),
                    previous_status = table.Column<string>(type: "nvarchar(30)", nullable: false),
                    reason = table.Column<string>(type: "nvarchar(1000)", nullable: false),
                    resume_reason = table.Column<string>(type: "nvarchar(1000)", nullable: true),
                    resume_requested_by_id = table.Column<string>(type: "char(36)", nullable: true),
                    resumed_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    resumed_by_id = table.Column<string>(type: "char(36)", nullable: true),
                    suspended_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    suspended_by_id = table.Column<string>(type: "char(36)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_permit_suspensions", x => x.id);
                    table.ForeignKey(
                        name: "FK_permit_suspensions_permit_id_permits",
                        column: x => x.permit_id,
                        principalTable: "permits",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_suspensions_resume_requested_by_id_users",
                        column: x => x.resume_requested_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_suspensions_resumed_by_id_users",
                        column: x => x.resumed_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_suspensions_suspended_by_id_users",
                        column: x => x.suspended_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "permit_workers",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    assigned_role = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'WORKER'"),
                    attendance_status = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'EXPECTED'"),
                    briefing_acknowledged = table.Column<bool>(type: "bit", nullable: false, defaultValueSql: "0"),
                    briefing_acknowledged_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    briefing_review_cycle = table.Column<int>(type: "int", nullable: true),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    permit_id = table.Column<string>(type: "char(36)", nullable: false),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    worker_id = table.Column<string>(type: "char(36)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_permit_workers", x => x.id);
                    table.ForeignKey(
                        name: "FK_permit_workers_permit_id_permits",
                        column: x => x.permit_id,
                        principalTable: "permits",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_workers_worker_id_users",
                        column: x => x.worker_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "risk_register_entries",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    controls = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    likelihood = table.Column<int>(type: "int", nullable: false),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    owner_user_id = table.Column<string>(type: "char(36)", nullable: false),
                    permit_id = table.Column<string>(type: "char(36)", nullable: true),
                    residual_likelihood = table.Column<int>(type: "int", nullable: false),
                    risk_matrix_id = table.Column<string>(type: "char(36)", nullable: false),
                    severity = table.Column<int>(type: "int", nullable: false),
                    site_id = table.Column<string>(type: "char(36)", nullable: false),
                    status = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'OPEN'"),
                    title = table.Column<string>(type: "nvarchar(160)", nullable: false),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    version = table.Column<int>(type: "int", nullable: false, defaultValueSql: "1"),
                    work_area_id = table.Column<string>(type: "char(36)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_risk_register_entries", x => x.id);
                    table.ForeignKey(
                        name: "FK_risk_register_entries_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_risk_register_entries_owner_user_id_users",
                        column: x => x.owner_user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_risk_register_entries_permit_id_permits",
                        column: x => x.permit_id,
                        principalTable: "permits",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_risk_register_entries_risk_matrix_id_risk_matrices",
                        column: x => x.risk_matrix_id,
                        principalTable: "risk_matrices",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_risk_register_entries_site_id_sites",
                        column: x => x.site_id,
                        principalTable: "sites",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_risk_register_entries_work_area_id_work_areas",
                        column: x => x.work_area_id,
                        principalTable: "work_areas",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "simops_conflicts",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    detection_basis = table.Column<string>(type: "nvarchar(40)", nullable: false),
                    location_reference = table.Column<string>(type: "nvarchar(300)", nullable: true),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    permit_a_id = table.Column<string>(type: "char(36)", nullable: false),
                    permit_b_id = table.Column<string>(type: "char(36)", nullable: false),
                    reported_by_id = table.Column<string>(type: "char(36)", nullable: true),
                    resolution_evidence = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    reviewed_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    reviewed_by_id = table.Column<string>(type: "char(36)", nullable: true),
                    site_id = table.Column<string>(type: "char(36)", nullable: false),
                    status = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'OPEN'"),
                    title = table.Column<string>(type: "nvarchar(160)", nullable: false),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    version = table.Column<int>(type: "int", nullable: false, defaultValueSql: "1"),
                    work_area_id = table.Column<string>(type: "char(36)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_simops_conflicts", x => x.id);
                    table.ForeignKey(
                        name: "FK_simops_conflicts_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_simops_conflicts_permit_a_id_permits",
                        column: x => x.permit_a_id,
                        principalTable: "permits",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_simops_conflicts_permit_b_id_permits",
                        column: x => x.permit_b_id,
                        principalTable: "permits",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_simops_conflicts_reported_by_id_users",
                        column: x => x.reported_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_simops_conflicts_reviewed_by_id_users",
                        column: x => x.reviewed_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_simops_conflicts_site_id_sites",
                        column: x => x.site_id,
                        principalTable: "sites",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_simops_conflicts_work_area_id_work_areas",
                        column: x => x.work_area_id,
                        principalTable: "work_areas",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "risk_assessments",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    cause = table.Column<string>(type: "nvarchar(1000)", nullable: true),
                    consequence = table.Column<string>(type: "nvarchar(1000)", nullable: true),
                    control_measures = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    created_by_id = table.Column<string>(type: "char(36)", nullable: false),
                    hazard_description = table.Column<string>(type: "nvarchar(500)", nullable: false),
                    hazard_id = table.Column<string>(type: "char(36)", nullable: true),
                    likelihood = table.Column<int>(type: "int", nullable: false),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    permit_id = table.Column<string>(type: "char(36)", nullable: false),
                    residual_likelihood = table.Column<int>(type: "int", nullable: false),
                    residual_risk_level = table.Column<string>(type: "nvarchar(30)", nullable: false),
                    residual_risk_score = table.Column<int>(type: "int", nullable: false),
                    residual_severity = table.Column<int>(type: "int", nullable: false),
                    responsible_person_id = table.Column<string>(type: "char(36)", nullable: true),
                    review_status = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'PENDING'"),
                    reviewed_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    reviewed_by_id = table.Column<string>(type: "char(36)", nullable: true),
                    risk_level = table.Column<string>(type: "nvarchar(30)", nullable: false),
                    risk_matrix_id = table.Column<string>(type: "char(36)", nullable: false),
                    risk_score = table.Column<int>(type: "int", nullable: false),
                    severity = table.Column<int>(type: "int", nullable: false),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    source = table.Column<string>(type: "nvarchar(20)", nullable: false, defaultValueSql: "N'WORKER'"),
                    task_hazard_id = table.Column<string>(type: "char(36)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_risk_assessments", x => x.id);
                    table.CheckConstraint("CK_risk_assessments_source", "[source] IN (N'BASELINE', N'WORKER')");
                    table.ForeignKey(
                        name: "FK_risk_assessments_created_by_id_users",
                        column: x => x.created_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_risk_assessments_hazard_id_hazards",
                        column: x => x.hazard_id,
                        principalTable: "hazards",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_risk_assessments_permit_id_permits",
                        column: x => x.permit_id,
                        principalTable: "permits",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_risk_assessments_responsible_person_id_users",
                        column: x => x.responsible_person_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_risk_assessments_reviewed_by_id_users",
                        column: x => x.reviewed_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_risk_assessments_risk_matrix_id_risk_matrices",
                        column: x => x.risk_matrix_id,
                        principalTable: "risk_matrices",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_risk_assessments_task_hazard_id_task_hazards",
                        column: x => x.task_hazard_id,
                        principalTable: "task_hazards",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "permit_completion_reports",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    permit_id = table.Column<string>(type: "char(36)", nullable: false),
                    revision = table.Column<int>(type: "int", nullable: false, defaultValueSql: "1"),
                    status = table.Column<string>(type: "nvarchar(20)", nullable: false, defaultValueSql: "N'SUBMITTED'"),
                    work_completed = table.Column<string>(type: "nvarchar(10)", nullable: false),
                    unplanned_hazard_description = table.Column<string>(type: "nvarchar(1000)", nullable: true),
                    incident_level = table.Column<string>(type: "nvarchar(20)", nullable: false, defaultValueSql: "N'NONE'"),
                    incident_id = table.Column<string>(type: "char(36)", nullable: true),
                    site_left_safe = table.Column<bool>(type: "bit", nullable: false),
                    submitted_by_id = table.Column<string>(type: "char(36)", nullable: false),
                    submitted_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    reviewed_by_id = table.Column<string>(type: "char(36)", nullable: true),
                    review_decision = table.Column<string>(type: "nvarchar(20)", nullable: true),
                    review_comment = table.Column<string>(type: "nvarchar(500)", nullable: true),
                    reviewed_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_permit_completion_reports", x => x.id);
                    table.CheckConstraint("CK_permit_completion_reports_incident_level", "[incident_level] IN (N'NONE', N'NEAR_MISS', N'INCIDENT')");
                    table.CheckConstraint("CK_permit_completion_reports_return_reason", "[review_decision] IS NULL OR [review_decision] = N'ACKNOWLEDGE' OR LEN(ISNULL([review_comment], N'')) >= 5");
                    table.CheckConstraint("CK_permit_completion_reports_review", "([review_decision] IS NULL AND [reviewed_by_id] IS NULL AND [reviewed_at] IS NULL) OR ([review_decision] IS NOT NULL AND [reviewed_by_id] IS NOT NULL AND [reviewed_at] IS NOT NULL)");
                    table.CheckConstraint("CK_permit_completion_reports_review_decision", "[review_decision] IN (N'ACKNOWLEDGE', N'RETURN')");
                    table.CheckConstraint("CK_permit_completion_reports_status", "[status] IN (N'SUBMITTED', N'RETURNED', N'ACKNOWLEDGED')");
                    table.CheckConstraint("CK_permit_completion_reports_work_completed", "[work_completed] IN (N'YES', N'PARTIAL')");
                    table.ForeignKey(
                        name: "FK_permit_completion_reports_incident_id_incidents",
                        column: x => x.incident_id,
                        principalTable: "incidents",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_completion_reports_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_completion_reports_permit_id_permits",
                        column: x => x.permit_id,
                        principalTable: "permits",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_completion_reports_reviewed_by_id_users",
                        column: x => x.reviewed_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_completion_reports_submitted_by_id_users",
                        column: x => x.submitted_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "inspection_findings",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    description = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    inspection_id = table.Column<string>(type: "char(36)", nullable: false),
                    severity = table.Column<string>(type: "nvarchar(30)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_inspection_findings", x => x.id);
                    table.ForeignKey(
                        name: "FK_inspection_findings_inspection_id_inspections",
                        column: x => x.inspection_id,
                        principalTable: "inspections",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "permit_approvals",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    assigned_reviewer_id = table.Column<string>(type: "char(36)", nullable: true),
                    comments = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    decided_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    decided_by_id = table.Column<string>(type: "char(36)", nullable: true),
                    decision = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'PENDING'"),
                    permit_id = table.Column<string>(type: "char(36)", nullable: false),
                    rejection_reason = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    required_role_id = table.Column<string>(type: "char(36)", nullable: false),
                    review_cycle = table.Column<int>(type: "int", nullable: false),
                    review_cycle_record_id = table.Column<string>(type: "char(36)", nullable: true),
                    reviewed_permit_version = table.Column<int>(type: "int", nullable: true),
                    step_name = table.Column<string>(type: "nvarchar(120)", nullable: false),
                    step_order = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_permit_approvals", x => x.id);
                    table.ForeignKey(
                        name: "FK_permit_approvals_assigned_reviewer_id_users",
                        column: x => x.assigned_reviewer_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_approvals_decided_by_id_users",
                        column: x => x.decided_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_approvals_permit_id_permits",
                        column: x => x.permit_id,
                        principalTable: "permits",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_approvals_required_role_id_roles",
                        column: x => x.required_role_id,
                        principalTable: "roles",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_approvals_review_cycle_record_id_permit_review_cycles",
                        column: x => x.review_cycle_record_id,
                        principalTable: "permit_review_cycles",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "permit_resume_requests",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    decided_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    decided_by_id = table.Column<string>(type: "char(36)", nullable: true),
                    decision_evidence = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    permit_id = table.Column<string>(type: "char(36)", nullable: false),
                    reason = table.Column<string>(type: "nvarchar(1000)", nullable: false),
                    requested_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    requested_by_id = table.Column<string>(type: "char(36)", nullable: false),
                    reviewed_permit_version = table.Column<int>(type: "int", nullable: true),
                    status = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'PENDING'"),
                    suspension_id = table.Column<string>(type: "char(36)", nullable: false),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    version = table.Column<int>(type: "int", nullable: false, defaultValueSql: "1")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_permit_resume_requests", x => x.id);
                    table.ForeignKey(
                        name: "FK_permit_resume_requests_decided_by_id_users",
                        column: x => x.decided_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_resume_requests_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_resume_requests_permit_id_permits",
                        column: x => x.permit_id,
                        principalTable: "permits",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_resume_requests_requested_by_id_users",
                        column: x => x.requested_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_resume_requests_suspension_id_permit_suspensions",
                        column: x => x.suspension_id,
                        principalTable: "permit_suspensions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "stop_work_cases",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    closed_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    closed_by_id = table.Column<string>(type: "char(36)", nullable: true),
                    closure_evidence = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    location_reference = table.Column<string>(type: "nvarchar(300)", nullable: true),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    permit_id = table.Column<string>(type: "char(36)", nullable: false),
                    reported_by_id = table.Column<string>(type: "char(36)", nullable: false),
                    resumption_conditions = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    reviewer_id = table.Column<string>(type: "char(36)", nullable: true),
                    status = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'OPEN'"),
                    suspension_id = table.Column<string>(type: "char(36)", nullable: true),
                    title = table.Column<string>(type: "nvarchar(160)", nullable: false),
                    unsafe_condition = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    version = table.Column<int>(type: "int", nullable: false, defaultValueSql: "1")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_stop_work_cases", x => x.id);
                    table.ForeignKey(
                        name: "FK_stop_work_cases_closed_by_id_users",
                        column: x => x.closed_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_stop_work_cases_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_stop_work_cases_permit_id_permits",
                        column: x => x.permit_id,
                        principalTable: "permits",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_stop_work_cases_reported_by_id_users",
                        column: x => x.reported_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_stop_work_cases_reviewer_id_users",
                        column: x => x.reviewer_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_stop_work_cases_suspension_id_permit_suspensions",
                        column: x => x.suspension_id,
                        principalTable: "permit_suspensions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "permit_completion_report_hazards",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    report_id = table.Column<string>(type: "char(36)", nullable: false),
                    risk_assessment_id = table.Column<string>(type: "char(36)", nullable: true),
                    hazard_description = table.Column<string>(type: "nvarchar(500)", nullable: false),
                    controls_worked = table.Column<string>(type: "nvarchar(10)", nullable: false),
                    comment = table.Column<string>(type: "nvarchar(500)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_permit_completion_report_hazards", x => x.id);
                    table.CheckConstraint("CK_permit_completion_report_hazards_comment", "[controls_worked] = N'YES' OR LEN(ISNULL([comment], N'')) >= 5");
                    table.CheckConstraint("CK_permit_completion_report_hazards_controls_worked", "[controls_worked] IN (N'YES', N'PARTLY', N'NO')");
                    table.ForeignKey(
                        name: "FK_permit_completion_report_hazards_report_id_permit_completion_reports",
                        column: x => x.report_id,
                        principalTable: "permit_completion_reports",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_permit_completion_report_hazards_risk_assessment_id_risk_assessments",
                        column: x => x.risk_assessment_id,
                        principalTable: "risk_assessments",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "corrective_actions",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    completed_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    completed_by_id = table.Column<string>(type: "char(36)", nullable: true),
                    completion_notes = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    description = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    due_date = table.Column<DateOnly>(type: "date", nullable: false),
                    due_reminder_sent_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    incident_id = table.Column<string>(type: "char(36)", nullable: true),
                    inspection_finding_id = table.Column<string>(type: "char(36)", nullable: true),
                    mandatory = table.Column<bool>(type: "bit", nullable: false, defaultValueSql: "1"),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    responsible_person_id = table.Column<string>(type: "char(36)", nullable: false),
                    severity = table.Column<string>(type: "nvarchar(30)", nullable: false),
                    site_id = table.Column<string>(type: "char(36)", nullable: true),
                    source_type = table.Column<string>(type: "nvarchar(30)", nullable: true),
                    standard_reference = table.Column<string>(type: "nvarchar(300)", nullable: true),
                    status = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'OPEN'"),
                    title = table.Column<string>(type: "nvarchar(160)", nullable: true),
                    updated_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    verification_cycle = table.Column<int>(type: "int", nullable: false, defaultValueSql: "1"),
                    version = table.Column<int>(type: "int", nullable: false, defaultValueSql: "1")
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_corrective_actions", x => x.id);
                    table.ForeignKey(
                        name: "FK_corrective_actions_completed_by_id_users",
                        column: x => x.completed_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_corrective_actions_incident_id_incidents",
                        column: x => x.incident_id,
                        principalTable: "incidents",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_corrective_actions_inspection_finding_id_inspection_findings",
                        column: x => x.inspection_finding_id,
                        principalTable: "inspection_findings",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_corrective_actions_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_corrective_actions_responsible_person_id_users",
                        column: x => x.responsible_person_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_corrective_actions_site_id_sites",
                        column: x => x.site_id,
                        principalTable: "sites",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "corrective_action_verifications",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    corrective_action_id = table.Column<string>(type: "char(36)", nullable: false),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    decided_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    decision = table.Column<string>(type: "nvarchar(30)", nullable: false),
                    evidence = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    reviewed_action_version = table.Column<int>(type: "int", nullable: false),
                    reviewer_id = table.Column<string>(type: "char(36)", nullable: false),
                    verification_cycle = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_corrective_action_verifications", x => x.id);
                    table.ForeignKey(
                        name: "FK_corrective_action_verifications_corrective_action_id_corrective_actions",
                        column: x => x.corrective_action_id,
                        principalTable: "corrective_actions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_corrective_action_verifications_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_corrective_action_verifications_reviewer_id_users",
                        column: x => x.reviewer_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "notifications",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    corrective_action_id = table.Column<string>(type: "char(36)", nullable: true),
                    created_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    incident_id = table.Column<string>(type: "char(36)", nullable: true),
                    message = table.Column<string>(type: "nvarchar(1000)", nullable: false),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    permit_id = table.Column<string>(type: "char(36)", nullable: true),
                    read_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    recipient_id = table.Column<string>(type: "char(36)", nullable: false),
                    title = table.Column<string>(type: "nvarchar(160)", nullable: false),
                    type = table.Column<string>(type: "nvarchar(30)", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_notifications", x => x.id);
                    table.ForeignKey(
                        name: "FK_notifications_corrective_action_id_corrective_actions",
                        column: x => x.corrective_action_id,
                        principalTable: "corrective_actions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_notifications_incident_id_incidents",
                        column: x => x.incident_id,
                        principalTable: "incidents",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_notifications_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_notifications_permit_id_permits",
                        column: x => x.permit_id,
                        principalTable: "permits",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_notifications_recipient_id_users",
                        column: x => x.recipient_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateTable(
                name: "attachments",
                columns: table => new
                {
                    id = table.Column<string>(type: "char(36)", nullable: false, defaultValueSql: "(CONVERT(char(36), NEWID()))"),
                    action_verification_id = table.Column<string>(type: "char(36)", nullable: true),
                    checklist_response_id = table.Column<string>(type: "char(36)", nullable: true),
                    contractor_id = table.Column<string>(type: "char(36)", nullable: true),
                    corrective_action_id = table.Column<string>(type: "char(36)", nullable: true),
                    deleted_at = table.Column<DateTime>(type: "datetime2(3)", nullable: true),
                    document_type = table.Column<string>(type: "nvarchar(30)", nullable: false),
                    file_size_bytes = table.Column<long>(type: "bigint", nullable: false),
                    incident_id = table.Column<string>(type: "char(36)", nullable: true),
                    inspection_id = table.Column<string>(type: "char(36)", nullable: true),
                    isolation_id = table.Column<string>(type: "char(36)", nullable: true),
                    mime_type = table.Column<string>(type: "nvarchar(100)", nullable: false),
                    organization_id = table.Column<string>(type: "char(36)", nullable: false),
                    original_filename = table.Column<string>(type: "nvarchar(255)", nullable: false),
                    permit_id = table.Column<string>(type: "char(36)", nullable: true),
                    resume_request_id = table.Column<string>(type: "char(36)", nullable: true),
                    risk_assessment_id = table.Column<string>(type: "char(36)", nullable: true),
                    safety_gate_id = table.Column<string>(type: "char(36)", nullable: true),
                    safety_passport_id = table.Column<string>(type: "char(36)", nullable: true),
                    sha256 = table.Column<string>(type: "nchar(64)", nullable: false),
                    stop_work_case_id = table.Column<string>(type: "char(36)", nullable: true),
                    storage_key = table.Column<string>(type: "nvarchar(500)", nullable: false),
                    upload_state = table.Column<string>(type: "nvarchar(30)", nullable: false, defaultValueSql: "N'AVAILABLE'"),
                    uploaded_at = table.Column<DateTime>(type: "datetime2(3)", nullable: false, defaultValueSql: "(SYSUTCDATETIME())"),
                    uploaded_by_id = table.Column<string>(type: "char(36)", nullable: false),
                    user_id = table.Column<string>(type: "char(36)", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_attachments", x => x.id);
                    table.ForeignKey(
                        name: "FK_attachments_action_verification_id_corrective_action_verifications",
                        column: x => x.action_verification_id,
                        principalTable: "corrective_action_verifications",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_attachments_checklist_response_id_permit_checklist_responses",
                        column: x => x.checklist_response_id,
                        principalTable: "permit_checklist_responses",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_attachments_contractor_id_contractors",
                        column: x => x.contractor_id,
                        principalTable: "contractors",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_attachments_corrective_action_id_corrective_actions",
                        column: x => x.corrective_action_id,
                        principalTable: "corrective_actions",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_attachments_incident_id_incidents",
                        column: x => x.incident_id,
                        principalTable: "incidents",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_attachments_inspection_id_inspections",
                        column: x => x.inspection_id,
                        principalTable: "inspections",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_attachments_isolation_id_permit_isolations",
                        column: x => x.isolation_id,
                        principalTable: "permit_isolations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_attachments_organization_id_organizations",
                        column: x => x.organization_id,
                        principalTable: "organizations",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_attachments_permit_id_permits",
                        column: x => x.permit_id,
                        principalTable: "permits",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_attachments_resume_request_id_permit_resume_requests",
                        column: x => x.resume_request_id,
                        principalTable: "permit_resume_requests",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_attachments_risk_assessment_id_risk_assessments",
                        column: x => x.risk_assessment_id,
                        principalTable: "risk_assessments",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_attachments_safety_gate_id_permit_safety_gates",
                        column: x => x.safety_gate_id,
                        principalTable: "permit_safety_gates",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_attachments_safety_passport_id_safety_passports",
                        column: x => x.safety_passport_id,
                        principalTable: "safety_passports",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_attachments_stop_work_case_id_stop_work_cases",
                        column: x => x.stop_work_case_id,
                        principalTable: "stop_work_cases",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_attachments_uploaded_by_id_users",
                        column: x => x.uploaded_by_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                    table.ForeignKey(
                        name: "FK_attachments_user_id_users",
                        column: x => x.user_id,
                        principalTable: "users",
                        principalColumn: "id",
                        onDelete: ReferentialAction.Restrict);
                });

            migrationBuilder.CreateIndex(
                name: "IX_agreements_customer_id_start_date_end_date",
                table: "agreements",
                columns: new[] { "customer_id", "start_date", "end_date" });

            migrationBuilder.CreateIndex(
                name: "UQ_agreements_quotation_id",
                table: "agreements",
                column: "quotation_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_AspNetUserClaims_UserId",
                table: "AspNetUserClaims",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_AspNetUserLogins_UserId",
                table: "AspNetUserLogins",
                column: "UserId");

            migrationBuilder.CreateIndex(
                name: "IX_attachments_action_verification_id",
                table: "attachments",
                column: "action_verification_id");

            migrationBuilder.CreateIndex(
                name: "IX_attachments_checklist_response_id",
                table: "attachments",
                column: "checklist_response_id");

            migrationBuilder.CreateIndex(
                name: "IX_attachments_contractor_id",
                table: "attachments",
                column: "contractor_id");

            migrationBuilder.CreateIndex(
                name: "IX_attachments_corrective_action_id",
                table: "attachments",
                column: "corrective_action_id");

            migrationBuilder.CreateIndex(
                name: "IX_attachments_incident_id",
                table: "attachments",
                column: "incident_id");

            migrationBuilder.CreateIndex(
                name: "IX_attachments_inspection_id",
                table: "attachments",
                column: "inspection_id");

            migrationBuilder.CreateIndex(
                name: "IX_attachments_isolation_id",
                table: "attachments",
                column: "isolation_id");

            migrationBuilder.CreateIndex(
                name: "IX_attachments_organization_id_uploaded_at",
                table: "attachments",
                columns: new[] { "organization_id", "uploaded_at" });

            migrationBuilder.CreateIndex(
                name: "IX_attachments_permit_id",
                table: "attachments",
                column: "permit_id");

            migrationBuilder.CreateIndex(
                name: "IX_attachments_resume_request_id",
                table: "attachments",
                column: "resume_request_id");

            migrationBuilder.CreateIndex(
                name: "IX_attachments_risk_assessment_id",
                table: "attachments",
                column: "risk_assessment_id");

            migrationBuilder.CreateIndex(
                name: "IX_attachments_safety_gate_id",
                table: "attachments",
                column: "safety_gate_id");

            migrationBuilder.CreateIndex(
                name: "IX_attachments_safety_passport_id",
                table: "attachments",
                column: "safety_passport_id");

            migrationBuilder.CreateIndex(
                name: "IX_attachments_stop_work_case_id",
                table: "attachments",
                column: "stop_work_case_id");

            migrationBuilder.CreateIndex(
                name: "IX_attachments_uploaded_by_id",
                table: "attachments",
                column: "uploaded_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_attachments_user_id",
                table: "attachments",
                column: "user_id");

            migrationBuilder.CreateIndex(
                name: "UQ_attachments_storage_key",
                table: "attachments",
                column: "storage_key",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_audit_logs_action_created_at",
                table: "audit_logs",
                columns: new[] { "action", "created_at" });

            migrationBuilder.CreateIndex(
                name: "IX_audit_logs_actor_user_id_created_at",
                table: "audit_logs",
                columns: new[] { "actor_user_id", "created_at" });

            migrationBuilder.CreateIndex(
                name: "IX_audit_logs_entity_type_entity_id_created_at",
                table: "audit_logs",
                columns: new[] { "entity_type", "entity_id", "created_at" });

            migrationBuilder.CreateIndex(
                name: "IX_audit_logs_organization_id",
                table: "audit_logs",
                column: "organization_id");

            migrationBuilder.CreateIndex(
                name: "UQ_checklist_template_items_template_id_code",
                table: "checklist_template_items",
                columns: new[] { "template_id", "code" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "UQ_checklist_template_items_template_id_sort_order",
                table: "checklist_template_items",
                columns: new[] { "template_id", "sort_order" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_checklist_templates_organization_id",
                table: "checklist_templates",
                column: "organization_id");

            migrationBuilder.CreateIndex(
                name: "UQ_checklist_templates_permit_type_id_version",
                table: "checklist_templates",
                columns: new[] { "permit_type_id", "version" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_commercial_audit_events_entity_id_occurred_at",
                table: "commercial_audit_events",
                columns: new[] { "entity_id", "occurred_at" });

            migrationBuilder.CreateIndex(
                name: "UQ_commercial_customers_billing_key",
                table: "commercial_customers",
                column: "billing_key",
                unique: true,
                filter: "[billing_key] IS NOT NULL");

            migrationBuilder.CreateIndex(
                name: "UQ_commercial_customers_request_id",
                table: "commercial_customers",
                column: "request_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_commercial_lead_events_request_id_occurred_at",
                table: "commercial_lead_events",
                columns: new[] { "request_id", "occurred_at" });

            migrationBuilder.CreateIndex(
                name: "IX_contact_messages_organization_id_read_at_created_at",
                table: "contact_messages",
                columns: new[] { "organization_id", "read_at", "created_at" });

            migrationBuilder.CreateIndex(
                name: "IX_contact_messages_read_by_id",
                table: "contact_messages",
                column: "read_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_contact_messages_submitted_by_id",
                table: "contact_messages",
                column: "submitted_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_contractors_approved_by_id",
                table: "contractors",
                column: "approved_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_contractors_organization_id_approval_status",
                table: "contractors",
                columns: new[] { "organization_id", "approval_status" });

            migrationBuilder.CreateIndex(
                name: "IX_contractors_organization_id_insurance_expires_at",
                table: "contractors",
                columns: new[] { "organization_id", "insurance_expires_at" });

            migrationBuilder.CreateIndex(
                name: "UQ_contractors_organization_id_registration_number",
                table: "contractors",
                columns: new[] { "organization_id", "registration_number" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_corrective_action_verifications_organization_id",
                table: "corrective_action_verifications",
                column: "organization_id");

            migrationBuilder.CreateIndex(
                name: "IX_corrective_action_verifications_reviewer_id_decided_at",
                table: "corrective_action_verifications",
                columns: new[] { "reviewer_id", "decided_at" });

            migrationBuilder.CreateIndex(
                name: "UQ_corrective_action_verifications_corrective_action_id_verification_cycle",
                table: "corrective_action_verifications",
                columns: new[] { "corrective_action_id", "verification_cycle" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_corrective_actions_completed_by_id",
                table: "corrective_actions",
                column: "completed_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_corrective_actions_incident_id",
                table: "corrective_actions",
                column: "incident_id");

            migrationBuilder.CreateIndex(
                name: "IX_corrective_actions_inspection_finding_id",
                table: "corrective_actions",
                column: "inspection_finding_id");

            migrationBuilder.CreateIndex(
                name: "IX_corrective_actions_organization_id_site_id_status_due_date",
                table: "corrective_actions",
                columns: new[] { "organization_id", "site_id", "status", "due_date" });

            migrationBuilder.CreateIndex(
                name: "IX_corrective_actions_organization_id_status_due_date",
                table: "corrective_actions",
                columns: new[] { "organization_id", "status", "due_date" });

            migrationBuilder.CreateIndex(
                name: "IX_corrective_actions_responsible_person_id_status",
                table: "corrective_actions",
                columns: new[] { "responsible_person_id", "status" });

            migrationBuilder.CreateIndex(
                name: "IX_corrective_actions_site_id",
                table: "corrective_actions",
                column: "site_id");

            migrationBuilder.CreateIndex(
                name: "IX_email_change_deliveries_status_next_attempt_at_lease_until",
                table: "email_change_deliveries",
                columns: new[] { "status", "next_attempt_at", "lease_until" });

            migrationBuilder.CreateIndex(
                name: "UQ_email_change_deliveries_verification_id",
                table: "email_change_deliveries",
                column: "verification_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_email_change_requests_status_expires_at",
                table: "email_change_requests",
                columns: new[] { "status", "expires_at" });

            migrationBuilder.CreateIndex(
                name: "IX_email_change_requests_user_id_status_created_at",
                table: "email_change_requests",
                columns: new[] { "user_id", "status", "created_at" });

            migrationBuilder.CreateIndex(
                name: "UQ_email_change_verifications_request_id_address_role",
                table: "email_change_verifications",
                columns: new[] { "request_id", "address_role" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "UQ_email_change_verifications_token_hash",
                table: "email_change_verifications",
                column: "token_hash",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "UQ_hazard_categories_organization_id_code",
                table: "hazard_categories",
                columns: new[] { "organization_id", "code" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_hazards_category_id",
                table: "hazards",
                column: "category_id");

            migrationBuilder.CreateIndex(
                name: "UQ_hazards_organization_id_name",
                table: "hazards",
                columns: new[] { "organization_id", "name" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_idempotency_requests_email_change_request_id",
                table: "idempotency_requests",
                column: "email_change_request_id");

            migrationBuilder.CreateIndex(
                name: "UQ_idempotency_requests_actor_user_id_operation_request_key",
                table: "idempotency_requests",
                columns: new[] { "actor_user_id", "operation", "request_key" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_incidents_closed_by_id",
                table: "incidents",
                column: "closed_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_incidents_investigation_lead_id",
                table: "incidents",
                column: "investigation_lead_id");

            migrationBuilder.CreateIndex(
                name: "IX_incidents_organization_id_investigation_status",
                table: "incidents",
                columns: new[] { "organization_id", "investigation_status" });

            migrationBuilder.CreateIndex(
                name: "IX_incidents_organization_id_occurred_at",
                table: "incidents",
                columns: new[] { "organization_id", "occurred_at" });

            migrationBuilder.CreateIndex(
                name: "IX_incidents_permit_id",
                table: "incidents",
                column: "permit_id");

            migrationBuilder.CreateIndex(
                name: "IX_incidents_reported_by_id",
                table: "incidents",
                column: "reported_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_incidents_site_id",
                table: "incidents",
                column: "site_id");

            migrationBuilder.CreateIndex(
                name: "IX_incidents_work_area_id",
                table: "incidents",
                column: "work_area_id");

            migrationBuilder.CreateIndex(
                name: "IX_inspection_findings_inspection_id",
                table: "inspection_findings",
                column: "inspection_id");

            migrationBuilder.CreateIndex(
                name: "IX_inspections_inspector_id",
                table: "inspections",
                column: "inspector_id");

            migrationBuilder.CreateIndex(
                name: "IX_inspections_organization_id_site_id_inspected_at",
                table: "inspections",
                columns: new[] { "organization_id", "site_id", "inspected_at" });

            migrationBuilder.CreateIndex(
                name: "IX_inspections_organization_id_status",
                table: "inspections",
                columns: new[] { "organization_id", "status" });

            migrationBuilder.CreateIndex(
                name: "IX_inspections_permit_id",
                table: "inspections",
                column: "permit_id");

            migrationBuilder.CreateIndex(
                name: "IX_inspections_site_id",
                table: "inspections",
                column: "site_id");

            migrationBuilder.CreateIndex(
                name: "IX_inspections_work_area_id",
                table: "inspections",
                column: "work_area_id");

            migrationBuilder.CreateIndex(
                name: "UQ_invoices_agreement_id",
                table: "invoices",
                column: "agreement_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "UQ_invoices_number",
                table: "invoices",
                column: "number",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_membership_roles_granted_by_id",
                table: "membership_roles",
                column: "granted_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_membership_roles_membership_id",
                table: "membership_roles",
                column: "membership_id");

            migrationBuilder.CreateIndex(
                name: "IX_membership_roles_role_id",
                table: "membership_roles",
                column: "role_id");

            migrationBuilder.CreateIndex(
                name: "IX_membership_roles_site_id",
                table: "membership_roles",
                column: "site_id");

            migrationBuilder.CreateIndex(
                name: "IX_notifications_corrective_action_id",
                table: "notifications",
                column: "corrective_action_id");

            migrationBuilder.CreateIndex(
                name: "IX_notifications_incident_id",
                table: "notifications",
                column: "incident_id");

            migrationBuilder.CreateIndex(
                name: "IX_notifications_organization_id_created_at",
                table: "notifications",
                columns: new[] { "organization_id", "created_at" });

            migrationBuilder.CreateIndex(
                name: "IX_notifications_permit_id",
                table: "notifications",
                column: "permit_id");

            migrationBuilder.CreateIndex(
                name: "IX_notifications_recipient_id_read_at_created_at",
                table: "notifications",
                columns: new[] { "recipient_id", "read_at", "created_at" });

            migrationBuilder.CreateIndex(
                name: "IX_organization_memberships_contractor_id",
                table: "organization_memberships",
                column: "contractor_id");

            migrationBuilder.CreateIndex(
                name: "IX_organization_memberships_user_id",
                table: "organization_memberships",
                column: "user_id");

            migrationBuilder.CreateIndex(
                name: "UQ_organization_memberships_organization_id_user_id",
                table: "organization_memberships",
                columns: new[] { "organization_id", "user_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "UQ_organizations_slug",
                table: "organizations",
                column: "slug",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "UQ_payments_invoice_id",
                table: "payments",
                column: "invoice_id",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "UQ_payments_reference",
                table: "payments",
                column: "reference",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "UQ_permissions_key",
                table: "permissions",
                column: "key",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_permit_approvals_assigned_reviewer_id",
                table: "permit_approvals",
                column: "assigned_reviewer_id");

            migrationBuilder.CreateIndex(
                name: "IX_permit_approvals_decided_by_id",
                table: "permit_approvals",
                column: "decided_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_permit_approvals_required_role_id",
                table: "permit_approvals",
                column: "required_role_id");

            migrationBuilder.CreateIndex(
                name: "IX_permit_approvals_review_cycle_record_id",
                table: "permit_approvals",
                column: "review_cycle_record_id");

            migrationBuilder.CreateIndex(
                name: "UQ_permit_approvals_permit_id_review_cycle_step_order",
                table: "permit_approvals",
                columns: new[] { "permit_id", "review_cycle", "step_order" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_permit_checklist_responses_completed_by_id",
                table: "permit_checklist_responses",
                column: "completed_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_permit_checklist_responses_template_item_id",
                table: "permit_checklist_responses",
                column: "template_item_id");

            migrationBuilder.CreateIndex(
                name: "UQ_permit_checklist_responses_permit_id_template_item_id",
                table: "permit_checklist_responses",
                columns: new[] { "permit_id", "template_item_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_permit_completion_report_hazards_report_id",
                table: "permit_completion_report_hazards",
                column: "report_id");

            migrationBuilder.CreateIndex(
                name: "IX_permit_completion_report_hazards_risk_assessment_id",
                table: "permit_completion_report_hazards",
                column: "risk_assessment_id");

            migrationBuilder.CreateIndex(
                name: "IX_permit_completion_reports_incident_id",
                table: "permit_completion_reports",
                column: "incident_id");

            migrationBuilder.CreateIndex(
                name: "IX_permit_completion_reports_organization_id_status",
                table: "permit_completion_reports",
                columns: new[] { "organization_id", "status" });

            migrationBuilder.CreateIndex(
                name: "IX_permit_completion_reports_reviewed_by_id",
                table: "permit_completion_reports",
                column: "reviewed_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_permit_completion_reports_submitted_by_id",
                table: "permit_completion_reports",
                column: "submitted_by_id");

            migrationBuilder.CreateIndex(
                name: "UQ_permit_completion_reports_permit_id_revision",
                table: "permit_completion_reports",
                columns: new[] { "permit_id", "revision" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_permit_extensions_decided_by_id",
                table: "permit_extensions",
                column: "decided_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_permit_extensions_permit_id_status",
                table: "permit_extensions",
                columns: new[] { "permit_id", "status" });

            migrationBuilder.CreateIndex(
                name: "IX_permit_extensions_requested_by_id",
                table: "permit_extensions",
                column: "requested_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_permit_isolations_organization_id_permit_id_status",
                table: "permit_isolations",
                columns: new[] { "organization_id", "permit_id", "status" });

            migrationBuilder.CreateIndex(
                name: "IX_permit_isolations_permit_id",
                table: "permit_isolations",
                column: "permit_id");

            migrationBuilder.CreateIndex(
                name: "IX_permit_isolations_verified_by_id",
                table: "permit_isolations",
                column: "verified_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_permit_isolations_verifier_id",
                table: "permit_isolations",
                column: "verifier_id");

            migrationBuilder.CreateIndex(
                name: "IX_permit_passports_linked_by_id",
                table: "permit_passports",
                column: "linked_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_permit_passports_organization_id",
                table: "permit_passports",
                column: "organization_id");

            migrationBuilder.CreateIndex(
                name: "IX_permit_passports_passport_id",
                table: "permit_passports",
                column: "passport_id");

            migrationBuilder.CreateIndex(
                name: "IX_permit_passports_site_id",
                table: "permit_passports",
                column: "site_id");

            migrationBuilder.CreateIndex(
                name: "UQ_permit_passports_permit_id_passport_id",
                table: "permit_passports",
                columns: new[] { "permit_id", "passport_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_permit_resume_requests_decided_by_id",
                table: "permit_resume_requests",
                column: "decided_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_permit_resume_requests_organization_id_status_requested_at",
                table: "permit_resume_requests",
                columns: new[] { "organization_id", "status", "requested_at" });

            migrationBuilder.CreateIndex(
                name: "IX_permit_resume_requests_permit_id",
                table: "permit_resume_requests",
                column: "permit_id");

            migrationBuilder.CreateIndex(
                name: "IX_permit_resume_requests_requested_by_id",
                table: "permit_resume_requests",
                column: "requested_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_permit_resume_requests_suspension_id",
                table: "permit_resume_requests",
                column: "suspension_id");

            migrationBuilder.CreateIndex(
                name: "IX_permit_review_cycles_organization_id_permit_id_closed_at",
                table: "permit_review_cycles",
                columns: new[] { "organization_id", "permit_id", "closed_at" });

            migrationBuilder.CreateIndex(
                name: "IX_permit_review_cycles_started_by_id",
                table: "permit_review_cycles",
                column: "started_by_id");

            migrationBuilder.CreateIndex(
                name: "UQ_permit_review_cycles_permit_id_cycle_number",
                table: "permit_review_cycles",
                columns: new[] { "permit_id", "cycle_number" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_permit_revisions_approved_by_id",
                table: "permit_revisions",
                column: "approved_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_permit_revisions_changed_by_id",
                table: "permit_revisions",
                column: "changed_by_id");

            migrationBuilder.CreateIndex(
                name: "UQ_permit_revisions_permit_id_revision_number",
                table: "permit_revisions",
                columns: new[] { "permit_id", "revision_number" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_permit_safety_gates_organization_id_permit_id_status",
                table: "permit_safety_gates",
                columns: new[] { "organization_id", "permit_id", "status" });

            migrationBuilder.CreateIndex(
                name: "IX_permit_safety_gates_permit_id",
                table: "permit_safety_gates",
                column: "permit_id");

            migrationBuilder.CreateIndex(
                name: "IX_permit_safety_gates_reviewer_id",
                table: "permit_safety_gates",
                column: "reviewer_id");

            migrationBuilder.CreateIndex(
                name: "IX_permit_safety_gates_verified_by_id",
                table: "permit_safety_gates",
                column: "verified_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_permit_suspensions_permit_id_suspended_at",
                table: "permit_suspensions",
                columns: new[] { "permit_id", "suspended_at" });

            migrationBuilder.CreateIndex(
                name: "IX_permit_suspensions_resume_requested_by_id",
                table: "permit_suspensions",
                column: "resume_requested_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_permit_suspensions_resumed_by_id",
                table: "permit_suspensions",
                column: "resumed_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_permit_suspensions_suspended_by_id",
                table: "permit_suspensions",
                column: "suspended_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_permit_type_approval_steps_required_role_id",
                table: "permit_type_approval_steps",
                column: "required_role_id");

            migrationBuilder.CreateIndex(
                name: "UQ_permit_type_approval_steps_permit_type_id_step_order",
                table: "permit_type_approval_steps",
                columns: new[] { "permit_type_id", "step_order" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_permit_types_risk_matrix_id",
                table: "permit_types",
                column: "risk_matrix_id");

            migrationBuilder.CreateIndex(
                name: "UQ_permit_types_organization_id_code",
                table: "permit_types",
                columns: new[] { "organization_id", "code" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_permit_workers_worker_id",
                table: "permit_workers",
                column: "worker_id");

            migrationBuilder.CreateIndex(
                name: "UQ_permit_workers_permit_id_worker_id",
                table: "permit_workers",
                columns: new[] { "permit_id", "worker_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_permits_checklist_template_id",
                table: "permits",
                column: "checklist_template_id");

            migrationBuilder.CreateIndex(
                name: "IX_permits_closed_by_id",
                table: "permits",
                column: "closed_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_permits_contractor_id",
                table: "permits",
                column: "contractor_id");

            migrationBuilder.CreateIndex(
                name: "IX_permits_issued_by_id",
                table: "permits",
                column: "issued_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_permits_organization_id_permit_type_id_status",
                table: "permits",
                columns: new[] { "organization_id", "permit_type_id", "status" });

            migrationBuilder.CreateIndex(
                name: "IX_permits_organization_id_planned_end_at",
                table: "permits",
                columns: new[] { "organization_id", "planned_end_at" });

            migrationBuilder.CreateIndex(
                name: "IX_permits_organization_id_site_id_status",
                table: "permits",
                columns: new[] { "organization_id", "site_id", "status" });

            migrationBuilder.CreateIndex(
                name: "IX_permits_permit_type_id",
                table: "permits",
                column: "permit_type_id");

            migrationBuilder.CreateIndex(
                name: "IX_permits_requested_by_id",
                table: "permits",
                column: "requested_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_permits_site_id",
                table: "permits",
                column: "site_id");

            migrationBuilder.CreateIndex(
                name: "IX_permits_supervisor_id",
                table: "permits",
                column: "supervisor_id");

            migrationBuilder.CreateIndex(
                name: "IX_permits_task_id",
                table: "permits",
                column: "task_id");

            migrationBuilder.CreateIndex(
                name: "IX_permits_work_area_id",
                table: "permits",
                column: "work_area_id");

            migrationBuilder.CreateIndex(
                name: "UQ_permits_organization_id_permit_number",
                table: "permits",
                columns: new[] { "organization_id", "permit_number" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_quotations_customer_id_status",
                table: "quotations",
                columns: new[] { "customer_id", "status" });

            migrationBuilder.CreateIndex(
                name: "IX_risk_assessments_created_by_id",
                table: "risk_assessments",
                column: "created_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_risk_assessments_hazard_id",
                table: "risk_assessments",
                column: "hazard_id");

            migrationBuilder.CreateIndex(
                name: "IX_risk_assessments_permit_id",
                table: "risk_assessments",
                column: "permit_id");

            migrationBuilder.CreateIndex(
                name: "IX_risk_assessments_responsible_person_id",
                table: "risk_assessments",
                column: "responsible_person_id");

            migrationBuilder.CreateIndex(
                name: "IX_risk_assessments_reviewed_by_id",
                table: "risk_assessments",
                column: "reviewed_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_risk_assessments_risk_matrix_id",
                table: "risk_assessments",
                column: "risk_matrix_id");

            migrationBuilder.CreateIndex(
                name: "IX_risk_assessments_task_hazard_id",
                table: "risk_assessments",
                column: "task_hazard_id");

            migrationBuilder.CreateIndex(
                name: "IX_risk_indicators_analyst_id",
                table: "risk_indicators",
                column: "analyst_id");

            migrationBuilder.CreateIndex(
                name: "IX_risk_indicators_organization_id_site_id_status_created_at",
                table: "risk_indicators",
                columns: new[] { "organization_id", "site_id", "status", "created_at" });

            migrationBuilder.CreateIndex(
                name: "IX_risk_indicators_site_id",
                table: "risk_indicators",
                column: "site_id");

            migrationBuilder.CreateIndex(
                name: "UQ_risk_matrices_organization_id_name",
                table: "risk_matrices",
                columns: new[] { "organization_id", "name" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "UQ_risk_matrices_organization_id_name_version",
                table: "risk_matrices",
                columns: new[] { "organization_id", "name", "version" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "UQ_risk_matrix_bands_matrix_id_level",
                table: "risk_matrix_bands",
                columns: new[] { "matrix_id", "level" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_risk_register_entries_organization_id_site_id_status",
                table: "risk_register_entries",
                columns: new[] { "organization_id", "site_id", "status" });

            migrationBuilder.CreateIndex(
                name: "IX_risk_register_entries_owner_user_id",
                table: "risk_register_entries",
                column: "owner_user_id");

            migrationBuilder.CreateIndex(
                name: "IX_risk_register_entries_permit_id_status",
                table: "risk_register_entries",
                columns: new[] { "permit_id", "status" });

            migrationBuilder.CreateIndex(
                name: "IX_risk_register_entries_risk_matrix_id",
                table: "risk_register_entries",
                column: "risk_matrix_id");

            migrationBuilder.CreateIndex(
                name: "IX_risk_register_entries_site_id",
                table: "risk_register_entries",
                column: "site_id");

            migrationBuilder.CreateIndex(
                name: "IX_risk_register_entries_work_area_id",
                table: "risk_register_entries",
                column: "work_area_id");

            migrationBuilder.CreateIndex(
                name: "IX_role_permissions_permission_id",
                table: "role_permissions",
                column: "permission_id");

            migrationBuilder.CreateIndex(
                name: "UQ_roles_key",
                table: "roles",
                column: "key",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_safety_passports_organization_id_site_id_valid_until",
                table: "safety_passports",
                columns: new[] { "organization_id", "site_id", "valid_until" });

            migrationBuilder.CreateIndex(
                name: "IX_safety_passports_site_id",
                table: "safety_passports",
                column: "site_id");

            migrationBuilder.CreateIndex(
                name: "IX_safety_passports_subject_user_id",
                table: "safety_passports",
                column: "subject_user_id");

            migrationBuilder.CreateIndex(
                name: "IX_safety_passports_verified_by_id",
                table: "safety_passports",
                column: "verified_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_sessions_user_id_expires_at",
                table: "sessions",
                columns: new[] { "user_id", "expires_at" });

            migrationBuilder.CreateIndex(
                name: "UQ_sessions_token_hash",
                table: "sessions",
                column: "token_hash",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_simops_conflicts_organization_id_site_id_status",
                table: "simops_conflicts",
                columns: new[] { "organization_id", "site_id", "status" });

            migrationBuilder.CreateIndex(
                name: "IX_simops_conflicts_permit_a_id_status",
                table: "simops_conflicts",
                columns: new[] { "permit_a_id", "status" });

            migrationBuilder.CreateIndex(
                name: "IX_simops_conflicts_permit_b_id_status",
                table: "simops_conflicts",
                columns: new[] { "permit_b_id", "status" });

            migrationBuilder.CreateIndex(
                name: "IX_simops_conflicts_reported_by_id",
                table: "simops_conflicts",
                column: "reported_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_simops_conflicts_reviewed_by_id",
                table: "simops_conflicts",
                column: "reviewed_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_simops_conflicts_site_id",
                table: "simops_conflicts",
                column: "site_id");

            migrationBuilder.CreateIndex(
                name: "IX_simops_conflicts_work_area_id",
                table: "simops_conflicts",
                column: "work_area_id");

            migrationBuilder.CreateIndex(
                name: "UQ_simops_conflicts_organization_id_permit_a_id_permit_b_id",
                table: "simops_conflicts",
                columns: new[] { "organization_id", "permit_a_id", "permit_b_id" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_sites_organization_id_status",
                table: "sites",
                columns: new[] { "organization_id", "status" });

            migrationBuilder.CreateIndex(
                name: "UQ_sites_organization_id_code",
                table: "sites",
                columns: new[] { "organization_id", "code" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_stop_work_cases_closed_by_id",
                table: "stop_work_cases",
                column: "closed_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_stop_work_cases_organization_id_permit_id_status",
                table: "stop_work_cases",
                columns: new[] { "organization_id", "permit_id", "status" });

            migrationBuilder.CreateIndex(
                name: "IX_stop_work_cases_permit_id",
                table: "stop_work_cases",
                column: "permit_id");

            migrationBuilder.CreateIndex(
                name: "IX_stop_work_cases_reported_by_id",
                table: "stop_work_cases",
                column: "reported_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_stop_work_cases_reviewer_id",
                table: "stop_work_cases",
                column: "reviewer_id");

            migrationBuilder.CreateIndex(
                name: "IX_stop_work_cases_suspension_id",
                table: "stop_work_cases",
                column: "suspension_id");

            migrationBuilder.CreateIndex(
                name: "UQ_task_hazards_task_id_position",
                table: "task_hazards",
                columns: new[] { "task_id", "position" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_task_recommendations_decided_by_id",
                table: "task_recommendations",
                column: "decided_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_task_recommendations_task_id_created_at",
                table: "task_recommendations",
                columns: new[] { "task_id", "created_at" });

            migrationBuilder.CreateIndex(
                name: "IX_task_workers_worker_id",
                table: "task_workers",
                column: "worker_id");

            migrationBuilder.CreateIndex(
                name: "IX_tasks_organization_id_stage",
                table: "tasks",
                columns: new[] { "organization_id", "stage" });

            migrationBuilder.CreateIndex(
                name: "IX_tasks_permit_type_id",
                table: "tasks",
                column: "permit_type_id");

            migrationBuilder.CreateIndex(
                name: "IX_tasks_site_id",
                table: "tasks",
                column: "site_id");

            migrationBuilder.CreateIndex(
                name: "IX_tasks_supervisor_id_stage",
                table: "tasks",
                columns: new[] { "supervisor_id", "stage" });

            migrationBuilder.CreateIndex(
                name: "IX_tasks_work_area_id",
                table: "tasks",
                column: "work_area_id");

            migrationBuilder.CreateIndex(
                name: "IX_user_roles_granted_by_id",
                table: "user_roles",
                column: "granted_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_user_roles_role_id",
                table: "user_roles",
                column: "role_id");

            migrationBuilder.CreateIndex(
                name: "UQ_users_email",
                table: "users",
                column: "email",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_work_areas_organization_id",
                table: "work_areas",
                column: "organization_id");

            migrationBuilder.CreateIndex(
                name: "IX_work_areas_zone_id",
                table: "work_areas",
                column: "zone_id");

            migrationBuilder.CreateIndex(
                name: "UQ_work_areas_site_id_code",
                table: "work_areas",
                columns: new[] { "site_id", "code" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_zone_risk_observations_organization_id_site_id_zone_id_status",
                table: "zone_risk_observations",
                columns: new[] { "organization_id", "site_id", "zone_id", "status" });

            migrationBuilder.CreateIndex(
                name: "IX_zone_risk_observations_recorded_by_id",
                table: "zone_risk_observations",
                column: "recorded_by_id");

            migrationBuilder.CreateIndex(
                name: "IX_zone_risk_observations_site_id",
                table: "zone_risk_observations",
                column: "site_id");

            migrationBuilder.CreateIndex(
                name: "IX_zone_risk_observations_zone_id",
                table: "zone_risk_observations",
                column: "zone_id");

            migrationBuilder.CreateIndex(
                name: "IX_zones_organization_id",
                table: "zones",
                column: "organization_id");

            migrationBuilder.CreateIndex(
                name: "UQ_zones_site_id_code",
                table: "zones",
                columns: new[] { "site_id", "code" },
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "AspNetUserClaims");

            migrationBuilder.DropTable(
                name: "AspNetUserLogins");

            migrationBuilder.DropTable(
                name: "AspNetUserTokens");

            migrationBuilder.DropTable(
                name: "attachments");

            migrationBuilder.DropTable(
                name: "audit_logs");

            migrationBuilder.DropTable(
                name: "commercial_audit_events");

            migrationBuilder.DropTable(
                name: "commercial_lead_events");

            migrationBuilder.DropTable(
                name: "commercial_operations");

            migrationBuilder.DropTable(
                name: "contact_messages");

            migrationBuilder.DropTable(
                name: "email_change_deliveries");

            migrationBuilder.DropTable(
                name: "idempotency_requests");

            migrationBuilder.DropTable(
                name: "membership_roles");

            migrationBuilder.DropTable(
                name: "notifications");

            migrationBuilder.DropTable(
                name: "organization_settings");

            migrationBuilder.DropTable(
                name: "payments");

            migrationBuilder.DropTable(
                name: "permit_approvals");

            migrationBuilder.DropTable(
                name: "permit_completion_report_hazards");

            migrationBuilder.DropTable(
                name: "permit_extensions");

            migrationBuilder.DropTable(
                name: "permit_number_sequences");

            migrationBuilder.DropTable(
                name: "permit_passports");

            migrationBuilder.DropTable(
                name: "permit_revisions");

            migrationBuilder.DropTable(
                name: "permit_status_transitions");

            migrationBuilder.DropTable(
                name: "permit_type_approval_steps");

            migrationBuilder.DropTable(
                name: "permit_workers");

            migrationBuilder.DropTable(
                name: "risk_indicators");

            migrationBuilder.DropTable(
                name: "risk_matrix_bands");

            migrationBuilder.DropTable(
                name: "risk_register_entries");

            migrationBuilder.DropTable(
                name: "role_permissions");

            migrationBuilder.DropTable(
                name: "sessions");

            migrationBuilder.DropTable(
                name: "simops_conflicts");

            migrationBuilder.DropTable(
                name: "task_recommendations");

            migrationBuilder.DropTable(
                name: "task_workers");

            migrationBuilder.DropTable(
                name: "user_roles");

            migrationBuilder.DropTable(
                name: "zone_risk_observations");

            migrationBuilder.DropTable(
                name: "corrective_action_verifications");

            migrationBuilder.DropTable(
                name: "permit_checklist_responses");

            migrationBuilder.DropTable(
                name: "permit_isolations");

            migrationBuilder.DropTable(
                name: "permit_resume_requests");

            migrationBuilder.DropTable(
                name: "permit_safety_gates");

            migrationBuilder.DropTable(
                name: "stop_work_cases");

            migrationBuilder.DropTable(
                name: "email_change_verifications");

            migrationBuilder.DropTable(
                name: "organization_memberships");

            migrationBuilder.DropTable(
                name: "invoices");

            migrationBuilder.DropTable(
                name: "permit_review_cycles");

            migrationBuilder.DropTable(
                name: "permit_completion_reports");

            migrationBuilder.DropTable(
                name: "risk_assessments");

            migrationBuilder.DropTable(
                name: "safety_passports");

            migrationBuilder.DropTable(
                name: "permissions");

            migrationBuilder.DropTable(
                name: "roles");

            migrationBuilder.DropTable(
                name: "corrective_actions");

            migrationBuilder.DropTable(
                name: "checklist_template_items");

            migrationBuilder.DropTable(
                name: "permit_suspensions");

            migrationBuilder.DropTable(
                name: "email_change_requests");

            migrationBuilder.DropTable(
                name: "agreements");

            migrationBuilder.DropTable(
                name: "hazards");

            migrationBuilder.DropTable(
                name: "task_hazards");

            migrationBuilder.DropTable(
                name: "incidents");

            migrationBuilder.DropTable(
                name: "inspection_findings");

            migrationBuilder.DropTable(
                name: "quotations");

            migrationBuilder.DropTable(
                name: "hazard_categories");

            migrationBuilder.DropTable(
                name: "inspections");

            migrationBuilder.DropTable(
                name: "commercial_customers");

            migrationBuilder.DropTable(
                name: "permits");

            migrationBuilder.DropTable(
                name: "commercial_requests");

            migrationBuilder.DropTable(
                name: "checklist_templates");

            migrationBuilder.DropTable(
                name: "contractors");

            migrationBuilder.DropTable(
                name: "tasks");

            migrationBuilder.DropTable(
                name: "permit_types");

            migrationBuilder.DropTable(
                name: "users");

            migrationBuilder.DropTable(
                name: "work_areas");

            migrationBuilder.DropTable(
                name: "risk_matrices");

            migrationBuilder.DropTable(
                name: "zones");

            migrationBuilder.DropTable(
                name: "sites");

            migrationBuilder.DropTable(
                name: "organizations");
        }
    }
}
