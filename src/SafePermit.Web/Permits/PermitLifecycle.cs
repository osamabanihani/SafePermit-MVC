namespace SafePermit.Web.Permits;

/// <summary>A permit status change the lifecycle model does not allow. It signals a bug, never a user action: no known path raises it, and nothing is written when it is thrown.</summary>
public sealed class InvalidPermitTransitionException(string from, string to) : InvalidOperationException($"The permit lifecycle does not allow {from} to {to}.")
{
    public string From { get; } = from;
    public string To { get; } = to;
}

/// <summary>
/// The permit lifecycle as DATA: which status leads to which. This describes the LEGACY model exactly as the server behaves today (docs/ptw-audit/C, part 1); it does not decide or change any rule. The only runtime use is the guard in
/// <see cref="PermitService.TransitionAsync"/>, which refuses a status change the model does not list. It also exists so tests can prove that every transition the server performs is a known one and that the sets of statuses used across the code (live, stoppable,
/// finished...) agree with each other, and so that the staged model (docs/ptw-audit/d3) can be added beside it, never silently replacing it.
/// </summary>
public static class PermitLifecycle
{
    /// <summary>Every status the server stores for a permit under the legacy model.</summary>
    public static readonly IReadOnlyList<string> Statuses =
    [
        PermitStatus.Draft, PermitStatus.PendingSupervisor, PermitStatus.PendingSafety, PermitStatus.PendingAdmin, PermitStatus.Approved, PermitStatus.Active,
        PermitStatus.Returned, PermitStatus.Rejected, PermitStatus.Stopped, PermitStatus.Expired, PermitStatus.Closed, PermitStatus.Cancelled,
    ];

    /// <summary>Statuses with no outgoing transition.</summary>
    public static readonly IReadOnlySet<string> Terminal = new HashSet<string> { PermitStatus.Rejected, PermitStatus.Expired, PermitStatus.Closed, PermitStatus.Cancelled };

    /// <summary>The review stages, in order.</summary>
    public static readonly IReadOnlyList<string> ReviewStages = [PermitStatus.PendingSupervisor, PermitStatus.PendingSafety, PermitStatus.PendingAdmin];

    private static readonly HashSet<(string From, string To)> Legacy = Build();

    private static HashSet<(string, string)> Build()
    {
        var t = new HashSet<(string, string)>
        {
            (PermitStatus.Draft, PermitStatus.PendingSupervisor),            // submit
            (PermitStatus.Returned, PermitStatus.PendingSupervisor),         // resubmit after correction
            (PermitStatus.PendingSupervisor, PermitStatus.PendingSafety),    // supervisor approves
            (PermitStatus.PendingSafety, PermitStatus.PendingAdmin),         // safety approves
            (PermitStatus.PendingAdmin, PermitStatus.Approved),              // final approval
            (PermitStatus.Approved, PermitStatus.Active),                    // activation (issue and start in one act)
            (PermitStatus.Active, PermitStatus.Closed),                      // closure
            (PermitStatus.Approved, PermitStatus.Cancelled), (PermitStatus.Stopped, PermitStatus.Cancelled),
            (PermitStatus.Approved, PermitStatus.Expired), (PermitStatus.Active, PermitStatus.Expired), (PermitStatus.Stopped, PermitStatus.Expired),   // system, planned end passed
        };
        foreach (var stage in ReviewStages) { t.Add((stage, PermitStatus.Returned)); t.Add((stage, PermitStatus.Rejected)); }
        foreach (var live in new[] { PermitStatus.PendingSupervisor, PermitStatus.PendingSafety, PermitStatus.PendingAdmin, PermitStatus.Approved, PermitStatus.Active }) t.Add((live, PermitStatus.Stopped));
        // Controlled resume returns to where the permit was; work that was active goes back to the safety review (its authorisation no longer applies).
        foreach (var back in new[] { PermitStatus.PendingSupervisor, PermitStatus.PendingSafety, PermitStatus.PendingAdmin, PermitStatus.Approved }) t.Add((PermitStatus.Stopped, back));
        return t;
    }

    public static bool IsAllowed(string from, string to) => Legacy.Contains((from, to));

    /// <summary>The guard every permit status write passes through (see <see cref="PermitService.TransitionAsync"/>): a move the model does not know is refused before anything is written.</summary>
    public static void Require(string from, string to)
    {
        if (!IsAllowed(from, to)) throw new InvalidPermitTransitionException(from, to);
    }

    public static IReadOnlyCollection<(string From, string To)> LegacyTransitions => Legacy;
}
