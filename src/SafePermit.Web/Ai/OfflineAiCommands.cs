namespace SafePermit.Web.Ai;

/// <summary>Command-line switches that run offline AI tooling and never read or write the database.</summary>
public static class OfflineAiCommands
{
    public static bool IsAny(string[] args) =>
        HazardLibraryCommand.IsRun(args) || AiBenchmarkPlanCommand.IsRun(args) || EvalDatasetCommand.IsRun(args) || AiPromptHashCommand.IsRun(args) || AiSmokeCommand.IsRun(args) || AiBenchmarkCommand.IsRun(args) || AiActivationCommand.IsRun(args) || AiActivationSignatures.IsKeygen(args) || AiActivationSignatures.IsSign(args);
}
