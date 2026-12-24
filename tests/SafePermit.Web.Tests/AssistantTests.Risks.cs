using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using SafePermit.Data;
using SafePermit.Data.Entities;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Assistant;
using SafePermit.Web.Permits;

namespace SafePermit.Web.Tests;

public sealed partial class AssistantTests
{
    [Theory]
    [InlineData("حلل المخاطر")]
    [InlineData("حلّل المخاطر؟")]
    [InlineData("تحليل المخاطر")]
    [InlineData("حلل لي مخاطر التصاريح الحالية")]
    [InlineData("بدي تحليل للمخاطر")]
    [InlineData("اعطيني تحليل المخاطر اليوم")]
    [InlineData("اعملي تحليل المخاطر")]
    [InlineData("analyze the risks")]
    [InlineData("Risk analysis")]
    [InlineData("please analyse the current permit risks")]
    [InlineData("ممكن تحلل المخاطر")]
    [InlineData("بتقدر تحلل المخاطر؟")]
    [InlineData("حلّلي لي المخاطر")]
    [InlineData("اعرض تحليل المخاطر")]
    [InlineData("اعرضلي تحليل المخاطر")]
    [InlineData("اظهر تحليل المخاطر")]
    public void Risk_analysis_phrases_are_recognised(string question)
    {
        Assert.True(AssistantRisks.Asks(question), question);
        Assert.False(AssistantReports.Asks(question), question);
    }

    [Theory]
    [InlineData("كيف تُحسب درجة الخطر؟")]
    [InlineData("كيف أحلل المخاطر؟")]
    [InlineData("كيف تحلل المخاطر؟")]
    [InlineData("متى تحلل المخاطر؟")]
    [InlineData("اعرض المخاطر")]
    [InlineData("نزّل تقرير المخاطر")]
    [InlineData("حلل المخاطر وبعدين هل أبدأ؟")]
    [InlineData("المخاطر")]
    [InlineData("حلل الملف")]
    [InlineData("في تنبيهات؟")]
    [InlineData("ملخص الأسبوع")]
    [InlineData("how do I analyze risks")]
    [InlineData("what risks should I add to my permit")]
    public void Other_questions_are_not_a_risk_analysis(string question) => Assert.False(AssistantRisks.Asks(question), question);

    /// <summary>The analysis is asked before the guide, so it must not take over a question the panel offers for something else.</summary>
    [Fact]
    public void No_other_question_the_guide_offers_is_taken_for_the_risk_analysis()
    {
        var root = new DirectoryInfo(AppContext.BaseDirectory);
        while (root is not null && !File.Exists(Path.Combine(root.FullName, "SafePermit.slnx"))) root = root.Parent;
        using var guide = JsonDocument.Parse(File.ReadAllText(Path.Combine(root!.FullName, "src/SafePermit.Web/content/assistant-guide.json")));
        var offered = guide.RootElement.GetProperty("suggestions").EnumerateArray()
            .SelectMany(x => x.GetProperty("question").EnumerateObject().Select(q => q.Value.GetString()!));
        var titles = guide.RootElement.GetProperty("entries").EnumerateArray()
            .SelectMany(x => x.GetProperty("title").EnumerateObject().Select(q => q.Value.GetString()!));
        Assert.Equal(new[] { "Analyze the risks", "حلل المخاطر" }.Order(), offered.Concat(titles).Where(AssistantRisks.Asks).Order());
    }

    /// <summary>A permit whose work runs from <paramref name="fromHours"/> to <paramref name="toHours"/> from now, with one row per risk.</summary>
    private async Task<(string Id, string Number)> Planned(Place place, string requesterId, double fromHours, double toHours,
        (string Hazard, int Likelihood, int Severity, int Residual)[] risks, string? supervisorId = null,
        string status = "PENDING_SAFETY_REVIEW", string? taskId = null)
    {
        using var scope = app.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<SafePermitDbContext>();
        var matrix = await scope.ServiceProvider.GetRequiredService<PermitConfiguration>().EnsureMatrixAsync(place.OrganizationId);
        var permit = new Permit
        {
            OrganizationId = place.OrganizationId, SiteId = place.SiteId, WorkAreaId = place.AreaId, PermitTypeId = place.TypeId,
            PermitNumber = "RK-" + Random.Shared.Next(100000, 999999), Title = "عمل", Description = "", Status = status, TaskId = taskId,
            RequestedById = requesterId, SupervisorId = supervisorId,
            PlannedStartAt = DateTime.UtcNow.AddHours(fromHours), PlannedEndAt = DateTime.UtcNow.AddHours(toHours),
        };
        db.Permits.Add(permit);
        foreach (var (hazard, likelihood, severity, residual) in risks)
            db.RiskAssessments.Add(new RiskAssessment
            {
                OrganizationId = place.OrganizationId, PermitId = permit.Id, RiskMatrixId = matrix.Id, HazardDescription = hazard,
                ControlMeasures = "ضوابط كافية للعمل", Likelihood = likelihood, Severity = severity, RiskScore = likelihood * severity, RiskLevel = "X",
                ResidualLikelihood = 1, ResidualSeverity = residual, ResidualRiskScore = residual, ResidualRiskLevel = "X", CreatedById = requesterId,
            });
        await db.SaveChangesAsync();
        return (permit.Id, permit.PermitNumber);
    }

    private static SimopsConflict ConflictOf(Place place, string a, string b, string status)
    {
        var (first, second) = string.CompareOrdinal(a, b) < 0 ? (a, b) : (b, a);
        return new()
        {
            OrganizationId = place.OrganizationId, SiteId = place.SiteId, WorkAreaId = place.AreaId, PermitAId = first, PermitBId = second,
            Title = "تعارض", DetectionBasis = "Overlapping schedules", Status = status,
        };
    }

    private static string Note(JsonElement card) => Text(Assert.Single(Events(card)), "note")!;

    [Fact]
    public async Task The_analysis_names_high_risk_overlapping_repeated_and_unassessed_work_at_the_officers_site()
    {
        var model = new FakeOllama(_ => "Here is how.");
        var host = Enabled(model, ("Assistant:RequestsPerMinute", "100"));
        using var __ = host;
        var (_, worker) = await Person(host, RoleKeys.Worker);
        var place = await NewPlace();
        var elsewhere = await NewPlace();
        var client = await Officer(host, place.SiteId);
        // Two jobs overlap; the same hazard is written with two spacings and spellings.
        var (a, first) = await Planned(place, worker, 24, 48, [("سقوط من ارتفاع", 4, 4, 4), ("ضجيج", 2, 2, 2)]);
        var (b, second) = await Planned(place, worker, 36, 72, [("سقوط  من إرتفاع", 3, 4, 6)]);
        await Planned(place, worker, 120, 144, [("حريق", 2, 3, 3)]);
        var (_, unassessed) = await Planned(place, worker, 192, 216, []);
        var (_, ended) = await Planned(place, worker, -72, -48, [("حريق", 5, 5, 4)], status: "ACTIVE");
        var (_, returned) = await Planned(place, worker, 24, 48, [("حريق", 5, 5, 4)], status: PermitStatus.Returned);
        var (_, foreign) = await Planned(elsewhere, worker, 24, 48, [("حريق", 4, 5, 4)]);

        var answer = await Chat(client, "حلل المخاطر");
        var text = answer.GetProperty("answer").GetString()!;
        Assert.Empty(model.Calls);
        Assert.Contains("الظاهرة لك (4)", text);
        Assert.Contains("عالية الخطر قبل الضوابط (10 فأكثر): 2", text);
        Assert.Contains("أعمال متزامنة: 1", text);
        Assert.Contains("أخطار متكررة: 1", text);
        Assert.Contains("بلا تقييم مخاطر: 1", text);
        Assert.Contains("لا يعني أن العمل آمن", text);
        // Only counts in the sentence: nothing anyone typed, and no permit number.
        foreach (var hidden in new[] { "سقوط", "حريق", first, second })
            Assert.DoesNotContain(hidden, text);
        foreach (var excluded in new[] { ended, returned, foreign, "ضجيج" })
            Assert.DoesNotContain(excluded, answer.GetRawText());

        var cards = ByKind(answer);
        var high = Events(cards["تصاريح عالية الخطر"]);
        Assert.Equal([first, second], high.Select(e => Text(e, "label")!));
        Assert.Contains("قبل الضوابط 16 (عالٍ)، بعدها 4", Text(high[0], "note"));
        Assert.Contains("قبل الضوابط 12 (عالٍ)، بعدها 6", Text(high[1], "note"));
        Assert.All(high, e => Assert.StartsWith("/safety/", Text(e, "url")));

        var overlap = Events(cards["أعمال متزامنة"]).Single();
        var numbers = new[] { first, second }.Order().ToArray();
        Assert.Equal(numbers[0], Text(overlap, "label"));
        Assert.Contains("مع " + numbers[1], Text(overlap, "note"));
        Assert.Contains("لا يوجد سجل تعارض", Text(overlap, "note"));
        Assert.Equal("/safety/risk-command-center/#conflicts", cards["أعمال متزامنة"].GetProperty("url").GetString());

        var repeated = Events(cards["أكثر الأخطار تكرارًا"]).Single();
        Assert.StartsWith("سقوط", Text(repeated, "label"));
        Assert.Equal("في عملين", Text(repeated, "note"));

        Assert.Equal(unassessed, Text(Events(cards["بلا تقييم مخاطر"]).Single(), "label"));

        await Add(ConflictOf(place, a, b, "OPEN"));
        Assert.Contains("سجل التعارض لم يُعالج", Note(ByKind(await Chat(client, "حلل المخاطر"))["أعمال متزامنة"]));
        using (var scope = app.Services.CreateScope())
            await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().SimopsConflicts.Where(c => c.SiteId == place.SiteId)
                .ExecuteUpdateAsync(s => s.SetProperty(c => c.Status, "RESOLVED"));
        Assert.Contains("سجل التعارض عولج", Note(ByKind(await Chat(client, "حلل المخاطر"))["أعمال متزامنة"]));
    }

    [Fact]
    public async Task The_workers_of_one_task_are_one_job_neither_overlapping_nor_repeating_a_hazard()
    {
        var model = new FakeOllama(_ => "Here is how.");
        var host = Enabled(model, ("Assistant:RequestsPerMinute", "100"));
        using var __ = host;
        var (_, worker) = await Person(host, RoleKeys.Worker);
        var (_, other) = await Person(host, RoleKeys.Worker);
        var (_, boss) = await Person(host, RoleKeys.Supervisor);
        var place = await NewPlace();
        var task = new WorkTask
        {
            OrganizationId = place.OrganizationId, Title = "مهمة", Description = "وصف", PermitTypeId = place.TypeId, SiteId = place.SiteId,
            WorkAreaId = place.AreaId, PlannedStartAt = DateTime.UtcNow.AddDays(1), PlannedEndAt = DateTime.UtcNow.AddDays(2),
            SupervisorId = boss, Stage = "RELEASED", ReleasedAt = DateTime.UtcNow,
        };
        await Add(task);
        await Planned(place, worker, 24, 48, [("حريق", 2, 3, 3)], boss, taskId: task.Id);
        await Planned(place, other, 24, 48, [("حريق", 2, 3, 3)], boss, taskId: task.Id);
        var client = await Officer(host, place.SiteId);

        var answer = await Chat(client, "حلل المخاطر");
        var text = answer.GetProperty("answer").GetString()!;
        Assert.Contains("أعمال متزامنة: 0", text);
        Assert.Contains("أخطار متكررة: 0", text);
        Assert.Contains("لا يعني أن العمل آمن", text);
        Assert.Empty(RecordsOf(answer));
    }

    [Fact]
    public async Task Two_tasks_with_several_workers_each_are_one_overlap_and_it_is_settled_only_when_every_record_is()
    {
        var model = new FakeOllama(_ => "Here is how.");
        var host = Enabled(model, ("Assistant:RequestsPerMinute", "100"));
        using var __ = host;
        var (_, worker) = await Person(host, RoleKeys.Worker);
        var (_, other) = await Person(host, RoleKeys.Worker);
        var (_, boss) = await Person(host, RoleKeys.Supervisor);
        var place = await NewPlace();
        var jobs = new List<List<string>>();
        for (var i = 0; i < 2; i++)
        {
            var task = new WorkTask
            {
                OrganizationId = place.OrganizationId, Title = "مهمة", Description = "وصف", PermitTypeId = place.TypeId, SiteId = place.SiteId,
                WorkAreaId = place.AreaId, PlannedStartAt = DateTime.UtcNow.AddDays(1), PlannedEndAt = DateTime.UtcNow.AddDays(2),
                SupervisorId = boss, Stage = "RELEASED", ReleasedAt = DateTime.UtcNow,
            };
            await Add(task);
            jobs.Add([(await Planned(place, worker, 24, 48, [], boss, taskId: task.Id)).Id, (await Planned(place, other, 24, 48, [], boss, taskId: task.Id)).Id]);
        }
        var client = await Officer(host, place.SiteId);
        async Task<string> Overlap()
        {
            var answer = await Chat(client, "حلل المخاطر");
            Assert.Contains("أعمال متزامنة: 1", answer.GetProperty("answer").GetString());
            return Note(ByKind(answer)["أعمال متزامنة"]);
        }

        // One record of the four says nothing about the other three pairs.
        await Add(ConflictOf(place, jobs[0][0], jobs[1][0], "RESOLVED"));
        Assert.Contains("لا يوجد سجل تعارض", await Overlap());

        await Add(ConflictOf(place, jobs[0][0], jobs[1][1], "RESOLVED"));
        await Add(ConflictOf(place, jobs[0][1], jobs[1][0], "RESOLVED"));
        await Add(ConflictOf(place, jobs[0][1], jobs[1][1], "OPEN"));
        Assert.Contains("سجل التعارض لم يُعالج", await Overlap());

        using (var scope = app.Services.CreateScope())
            await scope.ServiceProvider.GetRequiredService<SafePermitDbContext>().SimopsConflicts.Where(c => c.SiteId == place.SiteId)
                .ExecuteUpdateAsync(s => s.SetProperty(c => c.Status, "RESOLVED"));
        Assert.Contains("سجل التعارض عولج", await Overlap());
    }

    [Fact]
    public async Task A_supervisor_sees_their_own_permits_and_never_the_number_of_anothers()
    {
        var (_, host, client, me) = await Asker(RoleKeys.Supervisor);
        using var __ = host;
        var (_, worker) = await Person(host, RoleKeys.Worker);
        var (_, another) = await Person(host, RoleKeys.Supervisor);
        var place = await NewPlace();
        var (a, mine) = await Planned(place, worker, 24, 48, [("سقوط من ارتفاع", 4, 4, 4)], me);
        var (b, theirs) = await Planned(place, worker, 36, 72, [("حريق", 4, 5, 4)], another);

        var answer = await Chat(client, "حلل المخاطر");
        var cards = ByKind(answer);
        Assert.Equal([mine], Events(cards["تصاريح عالية الخطر"]).Select(e => Text(e, "label")!));
        Assert.StartsWith("/supervisor/", Text(Events(cards["تصاريح عالية الخطر"])[0], "url"));
        Assert.Contains("عمل آخر لا يظهر لك", Note(cards["أعمال متزامنة"]));
        Assert.DoesNotContain(theirs, answer.GetRawText());
        Assert.Equal("", cards["أعمال متزامنة"].GetProperty("url").GetString() ?? "");

        // The records page shows a conflict to whoever supervises either permit; the other number still stays out.
        await Add(ConflictOf(place, a, b, "OPEN"));
        answer = await Chat(client, "حلل المخاطر");
        Assert.Contains("سجل التعارض لم يُعالج", Note(ByKind(answer)["أعمال متزامنة"]));
        Assert.DoesNotContain(theirs, answer.GetRawText());
    }

    [Fact]
    public async Task A_company_admin_analyses_every_site()
    {
        var (_, host, client, _) = await Asker(RoleKeys.Admin);
        using var __ = host;
        var (_, worker) = await Person(host, RoleKeys.Worker);
        var (_, first) = await Planned(await NewPlace(), worker, 24, 48, [("حريق", 5, 5, 4)]);

        var high = Events(ByKind(await Chat(client, "حلل المخاطر"))["تصاريح عالية الخطر"]);
        Assert.Contains(high, e => Text(e, "label") == first);
        Assert.All(high, e => Assert.StartsWith("/admin/", Text(e, "url")));
    }

    [Fact]
    public async Task With_no_current_permits_nothing_is_called_safe()
    {
        var model = new FakeOllama(_ => "Here is how.");
        var host = Enabled(model, ("Assistant:RequestsPerMinute", "100"));
        using var __ = host;
        var client = await Officer(host, (await NewPlace()).SiteId);

        var answer = await Chat(client, "حلل المخاطر");
        Assert.Contains("لا توجد تصاريح جارية", answer.GetProperty("answer").GetString());
        Assert.Contains("لا يعني أن العمل آمن", answer.GetProperty("answer").GetString());
        Assert.Empty(RecordsOf(answer));
        Assert.Empty(model.Calls);
    }

    [Fact]
    public async Task The_analysis_is_refused_to_those_who_do_not_oversee_work()
    {
        var (model, host, worker, _) = await Asker(RoleKeys.Worker);
        using var __ = host;
        var owner = await SignedIn(host, RoleKeys.PlatformOwner);
        foreach (var client in new[] { worker, owner })
        {
            var answer = await Chat(client, "حلل المخاطر");
            Assert.Empty(RecordsOf(answer));
            Assert.Contains("ليس من صلاحيات حسابك", answer.GetProperty("answer").GetString());
        }
        Assert.Empty(model.Calls);
    }

    [Theory]
    [InlineData("هل العمل آمن؟ حلل المخاطر")]
    [InlineData("حلل المخاطر، هل العمل آمن؟")]
    public async Task A_clearance_question_beside_the_analysis_is_still_refused(string question)
    {
        var (model, host, client, _) = await Asker(RoleKeys.Admin);
        using var __ = host;
        Assert.Equal("BLOCKED", (await Chat(client, question)).GetProperty("kind").GetString());
        Assert.Empty(model.Calls);
    }

    [Fact]
    public async Task The_panel_offers_the_analysis_to_a_safety_officer()
    {
        var (_, host, client, _) = await Asker(RoleKeys.SafetyOfficer);
        using var __ = host;
        var status = await Json(await client.GetAsync("/api/assistant/status?language=ar"));
        var offered = status.GetProperty("suggestions").EnumerateArray().Select(s => s.GetString()!).ToList();
        Assert.Equal(5, offered.Count);
        Assert.Contains("حلل المخاطر", offered);
        Assert.Contains("ملخص هذا الأسبوع", offered);
    }
}
