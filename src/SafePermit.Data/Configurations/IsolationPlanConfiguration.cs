using Microsoft.EntityFrameworkCore;
using SafePermit.Data.Entities;
namespace SafePermit.Data.Configurations;

/// <summary>Plan 62 / M3-b1 structured isolation plan: two additive tables. No existing table, column or constraint is touched.</summary>
internal static class IsolationPlanConfiguration
{
    internal static void Apply(ModelBuilder b)
    {
        b.Entity<IsolationPlanRevision>(e =>
        {
            e.ToTable("isolation_plan_revisions", t =>
            {
                t.UseSqlOutputClause(false);
                t.HasCheckConstraint("CK_isolation_plan_revisions_status", "[status] IN (N'DRAFT', N'RECORDED', N'DISCARDED')");
                t.HasCheckConstraint("CK_isolation_plan_revisions_recorded", "[status] <> N'RECORDED' OR ([revision_number] IS NOT NULL AND [recorded_by_id] IS NOT NULL AND [recorded_at] IS NOT NULL AND [content_hash] IS NOT NULL)");
                t.HasCheckConstraint("CK_isolation_plan_revisions_number", "[revision_number] IS NULL OR [revision_number] >= 1");
            });
            e.HasKey(x => x.Id).HasName("PK_isolation_plan_revisions");
            e.Property(x => x.Id).HasColumnName("id").HasColumnType("char(36)").ValueGeneratedNever();
            e.Property(x => x.OrganizationId).HasColumnName("organization_id").HasColumnType("char(36)").IsRequired();
            e.Property(x => x.SiteId).HasColumnName("site_id").HasColumnType("char(36)").IsRequired();
            e.Property(x => x.PermitId).HasColumnName("permit_id").HasColumnType("char(36)").IsRequired();
            e.Property(x => x.IsolationId).HasColumnName("isolation_id").HasColumnType("char(36)").IsRequired();
            e.Property(x => x.RevisionNumber).HasColumnName("revision_number").HasColumnType("int");
            e.Property(x => x.Status).HasColumnName("status").HasColumnType("nvarchar(20)").IsRequired();
            e.Property(x => x.Version).HasColumnName("version").HasColumnType("int").IsRequired().HasDefaultValue(1);
            e.Property(x => x.CreatedById).HasColumnName("created_by_id").HasColumnType("char(36)").IsRequired();
            e.Property(x => x.CreatedAt).HasColumnName("created_at").HasColumnType("datetime2(3)").IsRequired();
            e.Property(x => x.UpdatedAt).HasColumnName("updated_at").HasColumnType("datetime2(3)").IsRequired();
            e.Property(x => x.RecordedById).HasColumnName("recorded_by_id").HasColumnType("char(36)");
            e.Property(x => x.RecordedAt).HasColumnName("recorded_at").HasColumnType("datetime2(3)");
            e.Property(x => x.RecordNote).HasColumnName("record_note").HasColumnType("nvarchar(1000)");
            e.Property(x => x.SupersedesRevisionId).HasColumnName("supersedes_revision_id").HasColumnType("char(36)");
            e.Property(x => x.ContentHash).HasColumnName("content_hash").HasColumnType("char(64)");
            e.HasIndex(x => new { x.IsolationId, x.RevisionNumber }).IsUnique().HasFilter("[revision_number] IS NOT NULL").HasDatabaseName("UX_isolation_plan_revisions_number");
            e.HasIndex(x => x.IsolationId).IsUnique().HasFilter("[status] = N'DRAFT'").HasDatabaseName("UX_isolation_plan_revisions_one_draft");
            e.HasIndex(x => new { x.OrganizationId, x.PermitId }).HasDatabaseName("IX_isolation_plan_revisions_permit");
            e.HasOne(x => x.Organization).WithMany().HasForeignKey(x => x.OrganizationId).OnDelete(DeleteBehavior.Restrict).HasConstraintName("FK_isolation_plan_revisions_organizations_organization_id");
            e.HasOne(x => x.Permit).WithMany().HasForeignKey(x => x.PermitId).OnDelete(DeleteBehavior.Restrict).HasConstraintName("FK_isolation_plan_revisions_permits_permit_id");
            e.HasOne(x => x.Isolation).WithMany().HasForeignKey(x => x.IsolationId).OnDelete(DeleteBehavior.Restrict).HasConstraintName("FK_isolation_plan_revisions_permit_isolations_isolation_id");
            e.HasOne(x => x.CreatedBy).WithMany().HasForeignKey(x => x.CreatedById).OnDelete(DeleteBehavior.Restrict).HasConstraintName("FK_isolation_plan_revisions_users_created_by_id");
            e.HasOne(x => x.RecordedBy).WithMany().HasForeignKey(x => x.RecordedById).OnDelete(DeleteBehavior.Restrict).HasConstraintName("FK_isolation_plan_revisions_users_recorded_by_id");
        });
        b.Entity<IsolationPlanPoint>(e =>
        {
            e.ToTable("isolation_plan_points", t =>
            {
                t.UseSqlOutputClause(false);
                t.HasCheckConstraint("CK_isolation_plan_points_sequence", "[sequence] >= 1");
            });
            e.HasKey(x => x.Id).HasName("PK_isolation_plan_points");
            e.Property(x => x.Id).HasColumnName("id").HasColumnType("char(36)").ValueGeneratedNever();
            e.Property(x => x.RevisionId).HasColumnName("revision_id").HasColumnType("char(36)").IsRequired();
            e.Property(x => x.OrganizationId).HasColumnName("organization_id").HasColumnType("char(36)").IsRequired();
            e.Property(x => x.Sequence).HasColumnName("sequence").HasColumnType("int").IsRequired();
            e.Property(x => x.Label).HasColumnName("label").HasColumnType("nvarchar(160)").IsRequired();
            e.Property(x => x.EquipmentReference).HasColumnName("equipment_reference").HasColumnType("nvarchar(200)");
            e.Property(x => x.LocationText).HasColumnName("location_text").HasColumnType("nvarchar(300)");
            e.Property(x => x.EnergyType).HasColumnName("energy_type").HasColumnType("nvarchar(40)");
            e.Property(x => x.EnergyDescription).HasColumnName("energy_description").HasColumnType("nvarchar(1000)").IsRequired();
            e.Property(x => x.IsolationMethod).HasColumnName("isolation_method").HasColumnType("nvarchar(300)");
            e.Property(x => x.RequiredState).HasColumnName("required_state").HasColumnType("nvarchar(200)");
            e.Property(x => x.LockTagReference).HasColumnName("lock_tag_reference").HasColumnType("nvarchar(100)");
            e.HasIndex(x => new { x.RevisionId, x.Sequence }).IsUnique().HasDatabaseName("UX_isolation_plan_points_sequence");
            e.HasOne(x => x.Revision).WithMany(x => x.Points).HasForeignKey(x => x.RevisionId).OnDelete(DeleteBehavior.Restrict).HasConstraintName("FK_isolation_plan_points_isolation_plan_revisions_revision_id");
        });
    }
}
