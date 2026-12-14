using Microsoft.EntityFrameworkCore;
using SafePermit.Data.Entities;
namespace SafePermit.Data.Configurations;

internal static class SimopsAdvisoryConfiguration
{
    internal static void Apply(ModelBuilder b)
    {
        b.Entity<SimopsAdvisoryScopeState>(e =>
        {
            e.ToTable("simops_advisory_scope_state", t => t.UseSqlOutputClause(false));
            e.HasKey(x => x.OrganizationId).HasName("PK_simops_advisory_scope_state");
            e.Property(x => x.OrganizationId).HasColumnName("organization_id").HasColumnType("char(36)").ValueGeneratedNever();
            e.Property(x => x.RuleVersion).HasColumnName("rule_version").HasColumnType("nvarchar(40)").IsRequired();
            e.Property(x => x.LastFingerprint).HasColumnName("last_fingerprint").HasColumnType("nvarchar(64)");
            e.Property(x => x.RecipientsDigest).HasColumnName("recipients_digest").HasColumnType("nvarchar(64)");
            e.Property(x => x.EvaluatedAt).HasColumnName("evaluated_at").HasColumnType("datetime2(3)");
            e.Property(x => x.CheckedAt).HasColumnName("checked_at").HasColumnType("datetime2(3)");
            e.Property(x => x.ActivatedAt).HasColumnName("activated_at").HasColumnType("datetime2(3)").IsRequired();
            e.Property(x => x.LeaseOwner).HasColumnName("lease_owner").HasColumnType("nvarchar(64)");
            e.Property(x => x.LeaseUntil).HasColumnName("lease_until").HasColumnType("datetime2(3)");
            e.Property(x => x.Version).HasColumnName("version").HasColumnType("int").IsRequired().HasDefaultValue(0).IsConcurrencyToken();
            e.Property(x => x.ConsecutiveFailures).HasColumnName("consecutive_failures").HasColumnType("int").IsRequired().HasDefaultValue(0);
            e.Property(x => x.LastFailureAt).HasColumnName("last_failure_at").HasColumnType("datetime2(3)");
            e.Property(x => x.LastError).HasColumnName("last_error").HasColumnType("nvarchar(60)");
            e.Property(x => x.Limited).HasColumnName("limited").HasColumnType("bit").IsRequired().HasDefaultValue(false);
            e.HasOne(x => x.Organization).WithMany().HasForeignKey(x => x.OrganizationId).OnDelete(DeleteBehavior.Restrict).HasConstraintName("FK_simops_advisory_scope_state_organizations_organization_id");
        });
        b.Entity<SimopsAdvisoryNotice>(e =>
        {
            e.ToTable("simops_advisory_notices", t =>
            {
                t.UseSqlOutputClause(false);
                t.HasCheckConstraint("CK_simops_advisory_notices_origin", "[origin] IN (N'NEW', N'BASELINE')");
                t.HasCheckConstraint("CK_simops_advisory_notices_reason", "[superseded_reason] IS NULL OR [superseded_reason] IN (N'CHANGED', N'ENDED')");
            });
            e.HasKey(x => x.Id).HasName("PK_simops_advisory_notices");
            e.Property(x => x.Id).HasColumnName("id").HasColumnType("char(36)").ValueGeneratedNever();
            e.Property(x => x.OrganizationId).HasColumnName("organization_id").HasColumnType("char(36)").IsRequired();
            e.Property(x => x.RecipientId).HasColumnName("recipient_id").HasColumnType("char(36)").IsRequired();
            e.Property(x => x.PairKey).HasColumnName("pair_key").HasColumnType("nvarchar(80)").IsRequired();
            e.Property(x => x.PairFingerprint).HasColumnName("pair_fingerprint").HasColumnType("nvarchar(40)").IsRequired();
            e.Property(x => x.RuleVersion).HasColumnName("rule_version").HasColumnType("nvarchar(40)").IsRequired();
            e.Property(x => x.PermitAId).HasColumnName("permit_a_id").HasColumnType("char(36)").IsRequired();
            e.Property(x => x.PermitBId).HasColumnName("permit_b_id").HasColumnType("char(36)").IsRequired();
            e.Property(x => x.SiteId).HasColumnName("site_id").HasColumnType("char(36)").IsRequired();
            e.Property(x => x.OverlapStart).HasColumnName("overlap_start").HasColumnType("datetime2(3)").IsRequired();
            e.Property(x => x.OverlapEnd).HasColumnName("overlap_end").HasColumnType("datetime2(3)").IsRequired();
            e.Property(x => x.Origin).HasColumnName("origin").HasColumnType("nvarchar(10)").IsRequired();
            e.Property(x => x.CreatedAt).HasColumnName("created_at").HasColumnType("datetime2(3)").IsRequired();
            e.Property(x => x.ReadAt).HasColumnName("read_at").HasColumnType("datetime2(3)");
            e.Property(x => x.SupersededAt).HasColumnName("superseded_at").HasColumnType("datetime2(3)");
            e.Property(x => x.SupersededReason).HasColumnName("superseded_reason").HasColumnType("nvarchar(10)");
            e.HasIndex(x => new { x.RecipientId, x.PairFingerprint }).IsUnique().HasDatabaseName("UX_simops_advisory_notices_recipient_pair");
            e.HasIndex(x => new { x.RecipientId, x.SupersededAt, x.ReadAt }).HasDatabaseName("IX_simops_advisory_notices_recipient_state");
            e.HasIndex(x => x.OrganizationId).HasDatabaseName("IX_simops_advisory_notices_organization_id");
            e.HasOne(x => x.Organization).WithMany().HasForeignKey(x => x.OrganizationId).OnDelete(DeleteBehavior.Restrict).HasConstraintName("FK_simops_advisory_notices_organizations_organization_id");
            e.HasOne(x => x.Recipient).WithMany().HasForeignKey(x => x.RecipientId).OnDelete(DeleteBehavior.Restrict).HasConstraintName("FK_simops_advisory_notices_users_recipient_id");
        });
    }
}
