using Microsoft.EntityFrameworkCore;
using SafePermit.Data.Entities;
namespace SafePermit.Data.Configurations;

internal static class PtwPolicyConfiguration
{
    internal static void Apply(ModelBuilder b)
    {
        b.Entity<PtwPolicyDocument>(e =>
        {
            e.ToTable("ptw_policy_documents", t => { t.UseSqlOutputClause(false); t.HasCheckConstraint("CK_ptw_policy_kind", "[Kind] IN ('REGULATORY_PROFILE','INDUSTRY_PACK','PROCEDURE_SETTINGS')"); t.HasCheckConstraint("CK_ptw_policy_counter", "[Revision] > 0 AND [NextVersion] > 1"); });
            e.HasKey(x => x.Id); e.Property(x => x.Id).HasColumnType("char(36)"); e.Property(x => x.OrganizationId).HasColumnType("char(36)"); e.Property(x => x.SiteId).HasColumnType("char(36)"); e.Property(x => x.CreatedById).HasColumnType("char(36)"); e.Property(x => x.Code).HasMaxLength(60); e.Property(x => x.Kind).HasMaxLength(30); e.Property(x => x.CreatedAt).HasColumnType("datetime2(3)"); e.Property(x => x.Revision).IsConcurrencyToken();
            e.HasIndex(x => new { x.OrganizationId, x.Code }).IsUnique(); e.HasIndex(x => x.SiteId); e.HasIndex(x => x.CreatedById);
            e.HasOne<Organization>().WithMany().HasForeignKey(x => x.OrganizationId).OnDelete(DeleteBehavior.Restrict); e.HasOne<Site>().WithMany().HasForeignKey(x => x.SiteId).OnDelete(DeleteBehavior.Restrict); e.HasOne<User>().WithMany().HasForeignKey(x => x.CreatedById).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<PtwPolicyVersion>(e =>
        {
            e.ToTable("ptw_policy_versions", t => { t.UseSqlOutputClause(false); t.HasCheckConstraint("CK_ptw_policy_status", "[Status] IN ('DRAFT','IN_REVIEW','REVIEWED','APPROVED','REVOKED','SUPERSEDED')"); t.HasCheckConstraint("CK_ptw_policy_version", "[Number] > 0 AND [Revision] > 0 AND ISJSON([ContentJson])=1"); });
            e.HasKey(x => x.Id); e.HasAlternateKey(x => new { x.DocumentId, x.Id }); e.Property(x => x.Id).HasColumnType("char(36)"); e.Property(x => x.DocumentId).HasColumnType("char(36)"); e.Property(x => x.SupersedesVersionId).HasColumnType("char(36)"); e.Property(x => x.CreatedById).HasColumnType("char(36)"); e.Property(x => x.Title).HasMaxLength(160); e.Property(x => x.ContentJson).HasColumnType("nvarchar(max)"); e.Property(x => x.ContentHash).HasColumnType("char(64)"); e.Property(x => x.Status).HasMaxLength(20); e.Property(x => x.CreatedAt).HasColumnType("datetime2(3)"); e.Property(x => x.Revision).IsConcurrencyToken();
            e.HasIndex(x => new { x.DocumentId, x.Number }).IsUnique(); e.HasIndex(x => x.CreatedById); e.HasOne<PtwPolicyDocument>().WithMany().HasForeignKey(x => x.DocumentId).OnDelete(DeleteBehavior.Restrict); e.HasOne<PtwPolicyVersion>().WithMany().HasForeignKey(x => new { x.DocumentId, x.SupersedesVersionId }).HasPrincipalKey(x => new { x.DocumentId, x.Id }).OnDelete(DeleteBehavior.Restrict); e.HasOne<User>().WithMany().HasForeignKey(x => x.CreatedById).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<PtwPolicyAttestation>(e =>
        {
            e.ToTable("ptw_policy_attestations", t => { t.UseSqlOutputClause(false); t.HasCheckConstraint("CK_ptw_policy_action", "[Action] IN ('REVIEW','APPROVE','REVOKE')"); }); e.HasKey(x => x.Id); e.Property(x => x.Id).HasColumnType("char(36)"); e.Property(x => x.VersionId).HasColumnType("char(36)"); e.Property(x => x.ActorUserId).HasColumnType("char(36)"); e.Property(x => x.Action).HasMaxLength(12); e.Property(x => x.KeyId).HasMaxLength(80); e.Property(x => x.Signature).HasMaxLength(200); e.Property(x => x.PublicKey).HasMaxLength(500); e.Property(x => x.AuthorizationReference).HasMaxLength(200); e.Property(x => x.CompetenceReference).HasMaxLength(200); e.Property(x => x.EvidenceSha256).HasColumnType("char(64)"); e.Property(x => x.Reason).HasMaxLength(1000); e.Property(x => x.RecordedAt).HasColumnType("datetime2(3)"); e.HasIndex(x => new { x.VersionId, x.Action }).IsUnique(); e.HasIndex(x => x.ActorUserId);
            e.HasOne<PtwPolicyVersion>().WithMany().HasForeignKey(x => x.VersionId).OnDelete(DeleteBehavior.Restrict); e.HasOne<User>().WithMany().HasForeignKey(x => x.ActorUserId).OnDelete(DeleteBehavior.Restrict);
        });
        b.Entity<PtwPolicyEvent>(e =>
        {
            e.ToTable("ptw_policy_events", t => t.UseSqlOutputClause(false)); e.HasKey(x => x.Id); e.Property(x => x.Id).HasColumnType("char(36)"); e.Property(x => x.VersionId).HasColumnType("char(36)"); e.Property(x => x.ActorUserId).HasColumnType("char(36)"); e.Property(x => x.Action).HasMaxLength(40); e.Property(x => x.ContentHash).HasColumnType("char(64)"); e.Property(x => x.At).HasColumnType("datetime2(3)"); e.HasIndex(x => new { x.VersionId, x.Sequence }).IsUnique(); e.HasIndex(x => x.ActorUserId); e.HasOne<PtwPolicyVersion>().WithMany().HasForeignKey(x => x.VersionId).OnDelete(DeleteBehavior.Restrict); e.HasOne<User>().WithMany().HasForeignKey(x => x.ActorUserId).OnDelete(DeleteBehavior.Restrict);
        });
    }
}
