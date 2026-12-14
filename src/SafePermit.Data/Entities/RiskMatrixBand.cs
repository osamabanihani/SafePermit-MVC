namespace SafePermit.Data.Entities;

/// <summary>Score ranges that map to a risk level (Low, Medium, High, Critical) in a matrix.</summary>
public class RiskMatrixBand
{
    public string Id { get; set; } = Guid.NewGuid().ToString();
    public string Level { get; set; } = string.Empty;
    public string MatrixId { get; set; } = string.Empty;
    public int MaxScore { get; set; }
    public int MinScore { get; set; }
    public RiskMatrix Matrix { get; set; } = null!;
}
