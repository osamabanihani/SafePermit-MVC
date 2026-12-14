namespace SafePermit.Data.Entities;

/// <summary>The questions of a checklist template, with answer type and limits.</summary>
public class ChecklistTemplateItem
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public bool AllowNotApplicable { get; set; } = false;
    public string Code { get; set; } = string.Empty;
    public string? Guidance { get; set; }
    public bool IsRequired { get; set; } = true;
    public decimal? NumericMax { get; set; }
    public decimal? NumericMin { get; set; }
    public string Prompt { get; set; } = string.Empty;
    public bool RequiresEvidence { get; set; } = false;
    public string ResponseType { get; set; } = string.Empty;
    public int SortOrder { get; set; }
    public string TemplateId { get; set; } = string.Empty;
    public string? Unit { get; set; }
    public ChecklistTemplate Template { get; set; } = null!;
}
