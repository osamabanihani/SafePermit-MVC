using System.Reflection;
using System.Text.RegularExpressions;
using static SafePermit.Web.Tests.AiAdapterTests;
using SafePermit.Web.Permits;

namespace SafePermit.Web.Tests;

/// <summary>
/// The lifecycle model is data that describes today's (legacy) behaviour. These tests keep that description honest against the sets of statuses used elsewhere in the code, so the staged model of
/// docs/ptw-audit/d3 can be added beside it without anyone misreading what exists.
/// </summary>
public sealed class PermitLifecycleTests
{
    private static IEnumerable<string> Constants() => typeof(PermitStatus).GetFields(BindingFlags.Public | BindingFlags.Static).Where(f => f.IsLiteral && f.FieldType == typeof(string)).Select(f => (string)f.GetRawConstantValue()!);

    [Fact]
    public void The_model_lists_exactly_the_statuses_the_server_defines()
    {
        Assert.Equal(Constants().Order().ToArray(), PermitLifecycle.Statuses.Order().ToArray());
        Assert.Equal(12, PermitLifecycle.Statuses.Count);
    }

    [Fact]
    public void Terminal_states_lead_nowhere_every_other_state_leads_somewhere_and_everything_is_reachable_from_draft()
    {
        var edges = PermitLifecycle.LegacyTransitions;
        foreach (var status in PermitLifecycle.Statuses)
        {
            var outgoing = edges.Count(e => e.From == status);
            if (PermitLifecycle.Terminal.Contains(status)) Assert.True(outgoing == 0, status + " is terminal but has outgoing transitions");
            else Assert.True(outgoing > 0, status + " is a dead end");
        }
        var seen = new HashSet<string> { PermitStatus.Draft }; var queue = new Queue<string>(seen);
        while (queue.Count > 0) { var current = queue.Dequeue(); foreach (var (_, to) in edges.Where(e => e.From == current)) if (seen.Add(to)) queue.Enqueue(to); }
        Assert.Equal(PermitLifecycle.Statuses.Order().ToArray(), seen.Order().ToArray());
        Assert.All(edges, e => { Assert.Contains(e.From, PermitLifecycle.Statuses); Assert.Contains(e.To, PermitLifecycle.Statuses); Assert.NotEqual(e.From, e.To); });
    }

    [Fact]
    public void The_review_chain_follows_the_model_one_stage_at_a_time()
    {
        Assert.Equal(PermitLifecycle.ReviewStages.ToArray(), PermitStatus.Chain.Select(c => c.Status).ToArray());
        foreach (var (status, _, _, _, next) in PermitStatus.Chain)
        {
            Assert.True(PermitLifecycle.IsAllowed(status, next), $"{status} to {next}");
            Assert.True(PermitLifecycle.IsAllowed(status, PermitStatus.Returned)); Assert.True(PermitLifecycle.IsAllowed(status, PermitStatus.Rejected));
            Assert.False(PermitLifecycle.IsAllowed(status, PermitStatus.Active));               // no review stage jumps to active
        }
        Assert.False(PermitLifecycle.IsAllowed(PermitStatus.PendingAdmin, PermitStatus.Active)); // approval is not activation
        Assert.False(PermitLifecycle.IsAllowed(PermitStatus.Draft, PermitStatus.Approved));
        Assert.False(PermitLifecycle.IsAllowed(PermitStatus.Stopped, PermitStatus.Active));      // a stopped permit never goes straight back to active
        Assert.False(PermitLifecycle.IsAllowed(PermitStatus.Closed, PermitStatus.Active));
    }

    [Fact]
    public void The_status_sets_used_across_the_code_agree_with_the_model()
    {
        var toStopped = PermitLifecycle.LegacyTransitions.Where(e => e.To == PermitStatus.Stopped).Select(e => e.From).Order().ToArray();
        Assert.Equal(SafetyStatus.Stoppable.Order().ToArray(), toStopped);                         // where work can be stopped
        Assert.Equal(SafetyService.LiveStatuses.Order().ToArray(), toStopped);                     // live work for SIMOPS is the same set
        Assert.Equal(PermitLifecycle.Terminal.Order().ToArray(), SafetyStatus.Finished.Order().ToArray());
        Assert.All(PermitStatus.Finished, s => Assert.Contains(s, PermitLifecycle.Terminal));      // finished permits free the task
        var resumeTargets = PermitLifecycle.LegacyTransitions.Where(e => e.From == PermitStatus.Stopped && !PermitLifecycle.Terminal.Contains(e.To) && e.To != PermitStatus.Cancelled).Select(e => e.To);
        Assert.All(resumeTargets, t => Assert.Contains(t, SafetyStatus.Resumable));                // everything a resume can reach is resumable
        var expiring = PermitLifecycle.LegacyTransitions.Where(e => e.To == PermitStatus.Expired).Select(e => e.From).Order().ToArray();
        Assert.Equal(new[] { PermitStatus.Approved, PermitStatus.Active, PermitStatus.Stopped }.Order().ToArray(), expiring);   // what the expiry job touches
    }

    [Fact]
    public void Every_permit_status_write_in_the_server_goes_through_the_guarded_path()
    {
        // The only code allowed to write permits.status is PermitService.TransitionAsync (the guard) and the creation of a new draft. A new direct write would bypass the lifecycle model.
        var root = RepoFile("src/SafePermit.Web");
        var offenders = new List<string>();
        foreach (var file in Directory.EnumerateFiles(root, "*.cs", SearchOption.AllDirectories).Where(f => !f.Contains(Path.DirectorySeparatorChar + "bin" + Path.DirectorySeparatorChar) && !f.Contains(Path.DirectorySeparatorChar + "obj" + Path.DirectorySeparatorChar)))
        {
            var name = Path.GetFileName(file); var text = File.ReadAllText(file);
            if (name == "PermitService.cs") continue;
            foreach (Match m in Regex.Matches(text, @"db\.Permits[^;]{0,600}?SetProperty\(\s*\w+\s*=>\s*\w+\.Status\s*,", RegexOptions.Singleline)) offenders.Add($"{name}: direct ExecuteUpdate of permits.status near '{m.Value[..Math.Min(60, m.Value.Length)]}'");
            foreach (Match m in Regex.Matches(text, @"\b(permit|p)\.Status\s*=\s*(?!=)")) offenders.Add($"{name}: assignment '{m.Value}'");
        }
        Assert.True(offenders.Count == 0, "Permit status must only change through PermitService.TransitionAsync:" + Environment.NewLine + string.Join(Environment.NewLine, offenders));
        Assert.Contains("PermitLifecycle.Require(permit.Status, status);", File.ReadAllText(Path.Combine(root, "Permits/PermitService.cs")));
    }

    [Fact]
    public void An_unknown_transition_is_refused_with_a_clear_error()
    {
        var error = Assert.Throws<InvalidPermitTransitionException>(() => PermitLifecycle.Require(PermitStatus.Approved, PermitStatus.Closed));
        Assert.Equal((PermitStatus.Approved, PermitStatus.Closed), (error.From, error.To));
        Assert.Contains("APPROVED to CLOSED", error.Message);
        PermitLifecycle.Require(PermitStatus.Approved, PermitStatus.Active);      // a known one passes silently
    }
}
