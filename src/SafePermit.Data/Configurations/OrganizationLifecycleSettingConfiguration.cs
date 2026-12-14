using Microsoft.EntityFrameworkCore;
using SafePermit.Data.Entities;

namespace SafePermit.Data.Configurations;

internal static class OrganizationLifecycleSettingConfiguration
{
    internal static void Apply(ModelBuilder builder)
    {
        builder.Entity<OrganizationLifecycleSetting>(entity =>
        {
            entity.ToTable("organization_lifecycle_settings", table =>
                table.HasCheckConstraint("CK_organization_lifecycle_legacy", "[lifecycle_model] = N'LEGACY' COLLATE Latin1_General_100_BIN2 AND DATALENGTH([lifecycle_model]) = 12"));
            entity.HasKey(row => row.OrganizationId);
            entity.Property(row => row.OrganizationId).HasColumnName("organization_id").HasColumnType("char(36)");
            entity.Property(row => row.LifecycleModel).HasColumnName("lifecycle_model").HasMaxLength(20).HasDefaultValue(OrganizationLifecycleSetting.Legacy);
            entity.Property(row => row.CreatedAt).HasColumnName("created_at").HasColumnType("datetime2(3)");
            entity.HasOne<Organization>().WithOne().HasForeignKey<OrganizationLifecycleSetting>(row => row.OrganizationId).OnDelete(DeleteBehavior.Restrict);
        });
    }
}
