using System.Text.Json;
using SafePermit.Data.ReferenceData;
using SafePermit.Web.Assistant;

namespace SafePermit.Web.Tests;

/// <summary>The written Arabic answers: asked in everyday words through the whole chat, each gives its own text and no model is called.</summary>
public sealed partial class AssistantTests
{
    private static AssistantGuide WrittenGuide()
    {
        var root = new DirectoryInfo(AppContext.BaseDirectory);
        while (root is not null && !File.Exists(Path.Combine(root.FullName, "SafePermit.slnx")) && !Directory.Exists(Path.Combine(root.FullName, "src", "SafePermit.Web"))) root = root.Parent;
        return new AssistantGuide(Path.Combine(root!.FullName, "src/SafePermit.Web/content/assistant-guide.json"));
    }

    // "-" means that no written answer fits: the question is for the records, a command, the clearance guard or the model.
    public static TheoryData<string, string> Asked() => new()
    {
        { RoleKeys.Worker, """
            كيف بعمل تصريح جديد؟ = create
            كيف أقدّم تصريح جديد؟ = create
            شلون اسوي تصريح = create
            وين بنشئ تصريح؟ = create
            ليش ما بقدر أعمل تصريح؟ = cannot-create
            مش قادر أقدم تصريح = cannot-create
            رجعولي التصريح، شو أعمل هسا؟ = returned
            تصريحي انعاد، كيف أصلحه؟ = returned
            المشرف رجع التصريح شو لازم أعمل = returned
            بقدر أعدل التصريح بعد ما أرسله؟ = edit-after-submit
            كيف أعدل التصريح بعد الإرسال؟ = edit-after-submit
            انتهى وقت التصريح وما خلصت الشغل، شو أسوي؟ = expired
            خلص وقت تصريحي والشغل ما كمل = expired
            كيف بوقف الشغل إذا شفت خطر؟ = stop
            شو أعمل إذا صار خطر بالموقع؟ = stop
            كيف أوقف العمل؟ = stop
            وقفت الشغل، كيف برجع أكمله؟ = resume-worker
            تصريحي موقوف شو أعمل عشان أرجع؟ = resume-worker
            كيف بسكر التصريح بعد ما أخلص؟ = finish
            كيف أرسل التقرير النهائي؟ = finish
            خلصت الشغل شو أعمل؟ = finish
            ليش ما بقدر أسكر التصريح؟ = cannot-close-worker
            شو بصير بعد ما أرسل التصريح؟ = after-submit
            شو الفرق بين تصريح معتمد وتصريح نشط؟ = approved-active
            مين بوافق على التصريح بالترتيب؟ = review-order
            مين بيوافق على التصريح؟ = review-order
            ما ترتيب المراجعة؟ = review-order
            شو يعني الخطورة المتبقية؟ = residual
            كيف تُحسب درجة الخطر؟ = score
            شو فايدة رمز QR؟ = qr
            كيف بغير كلمة السر؟ = password
            نسيت كلمة المرور شو أعمل = password
            صار حادث بالموقع شو أعمل؟ = incident-worker
            شو أعمل إذا انصاب عامل؟ = incident-worker
            كيف ألغي التصريح؟ = cancel-others
            وين تصاريحي؟ = -
            كم تصريح عندي؟ = -
            شو بينتظرني؟ = -
            هل أقدر أبدأ العمل؟ = -
            متى بينتهي تصريحي؟ = -
            لخص هذا التصريح = -
            شو حالة الطقس بكرا؟ = -
            كيف أشوف الإشعارات؟ = -
            كيف أغير اللغة؟ = -
            شو خطوات عمل تصريح؟ = create
            التصريح رجعلي ليش وشو أعمل؟ = returned
            أرسلت التصريح وفيه غلط، كيف أعدله؟ = edit-after-submit
            التصريح انتهى وقته وبدي أكمل شغل = expired
            لقيت خطر شو لازم أعمل؟ = stop
            متى برجع أكمل شغلي بعد ما وقفته؟ = resume-worker
            كيف أستأنف العمل؟ = resume-worker
            كيف بعبي التقرير النهائي؟ = finish
            ما الفرق بين المعتمد والنشط؟ = approved-active
            مين أول واحد بيراجع التصريح؟ = review-order
            شو يعني خطر متبقي = residual
            كيف أحسب الخطورة؟ = score
            شو هو الباركود الموجود على التصريح؟ = qr
            بدي أغير الباسورد = password
            شو الفرق بين مرفوض ومعاد؟ = return-reject
            الضوابط ما بتكفي شو أعمل = controls-not-enough
            مين وقف التصريح؟ = -
            ليش انرفض تصريحي؟ = -
            وين وصل تصريحي؟ = -
            شو يعني تصريح؟ = -
            كيف أتواصل مع الدعم؟ = -
            ليش كل عامل لازم يعمل تصريح لحاله؟ = separate
            ليش لازم أعمل تصريح؟ = -
            ليش توقف العمل على تصريحي؟ = -
            ما بقدر أكمل العمل بالتصريح = -
            ما خلصت الشغل شو أعمل؟ = unfinished
            ما خلصت الشغل والوقت قرب يخلص، شو أعمل؟ = unfinished
            رح يخلص وقت التصريح والشغل ما كمل = unfinished
            بعد ما خلصت الشغل شو أعمل؟ = finish
            شو أعمل إذا شفت خطر قرب الشغل؟ = stop
            المشرف ما رجع التصريح شو أعمل؟ = -
            كيف أعدل الملف الشخصي؟ = -
            """ },
        { RoleKeys.Supervisor, """
            كيف بضيف عمال على مهمة؟ = assign
            كيف أكلف العمال؟ = assign
            كيف أعمل مهمة جديدة؟ = assign
            كيف براجع تصريح وصلني؟ = review
            كيف أرفض تصريح؟ = review
            شو بصير بعد ما أوافق على التصريح؟ = after-approve-supervisor
            كيف أراجع تقرير الإنجاز؟ = final-report-review
            كيف بسجل حادث؟ = incident-others
            ليش كل عامل لازم يعمل تصريح لحاله؟ = separate
            شو الفرق بين الإرجاع والرفض؟ = return-reject
            كيف أوقف الشغل؟ = stop-supervisor
            كيف أستأنف العمل الموقوف؟ = resume-others
            شو التصاريح الموقوفة؟ = -
            كيف بوزع الشغل على العمال؟ = assign
            شو لازم أعمل لما يوصلني تصريح للمراجعة؟ = review
            كيف أأكد استلام التقرير النهائي؟ = final-report-review
            صار حادث شو أعمل؟ = incident-others
            كيف أعمل تصريح؟ = -
            ملخص هذا الأسبوع = -
            """ },
        { RoleKeys.SafetyOfficer, """
            كيف بقيم خطورة الشغل؟ = score
            شو يعني تعارض أعمال؟ = conflict
            شو هو تعارض SIMOPS = conflict
            كيف بستأنف شغل موقوف؟ = resume-safety
            شو أعمل إذا الضوابط مش كافية؟ = controls-not-enough
            الضوابط ناقصة شو الحل؟ = controls-not-enough
            درجة الخطر عالية شو أعمل؟ = controls-not-enough
            كيف بضيف إجراء تصحيحي؟ = corrective-action
            كيف أسجل حادث؟ = incident-safety
            كيف أرجع الشغل الموقوف؟ = resume-safety
            وين بسجل الحوادث؟ = incident-safety
            كيف أضيف إجراء على حادث؟ = corrective-action
            كيف براجع تصريح؟ = review-safety
            حلل المخاطر = -
            """ },
        { RoleKeys.Admin, """
            كيف بفعّل تصريح معتمد؟ = activate
            ليش ما بقدر أفعل التصريح؟ = cannot-activate
            ليش ما بقدر أسكر التصريح؟ = cannot-close
            كيف أغلق التصريح؟ = close
            كيف أعتمد تصريح؟ = review-admin
            كيف ألغي تصريح؟ = cancel
            كيف بضيف مستخدم جديد؟ = add-user
            كيف بشوف سجل التدقيق؟ = audit
            وين بشوف الفواتير والاشتراك؟ = invoices
            كيف أنزّل تقرير الحوادث؟ = -
            صار حادث بالموقع شو أعمل؟ = incident-others
            كيف أضيف موقع؟ = -
            وين أفعل التصاريح؟ = activate
            التصريح مش راضي يتسكر ليش؟ = cannot-close
            كيف أعمل حساب لموظف جديد؟ = add-user
            كيف أستأنف عمل موقوف؟ = resume-others
            كيف أضيف نوع تصريح؟ = -
            كيف أغير كلمة سر مستخدم؟ = -
            ليش التصريح ما تفعّل؟ = cannot-activate
            ليش لازم أفعل التصريح؟ = -
            فعّل التصريح = -
            """ },
    };

    [Theory, MemberData(nameof(Asked))]
    public async Task A_question_often_asked_gets_its_written_answer_without_the_model(string role, string lines)
    {
        var written = WrittenGuide().Answers.ToDictionary(a => a.Id);
        var wrong = new List<string>();
        foreach (var part in lines.Split('\n', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries).Chunk(25))
        {
            var (model, host, client, _) = await Asker(role);
            using var __ = host;
            foreach (var line in part)
            {
                var (question, id) = (line.Split(" = ")[0], line.Split(" = ")[1]);
                model.Calls.Clear();
                var answer = await Chat(client, question);
                var text = answer.GetProperty("answer").GetString();
                var got = written.Values.FirstOrDefault(a => a.Text == text)?.Id ?? "-";
                if (got != id || (id != "-" && model.Calls.Count > 0)) wrong.Add($"{question} => {got}, not {id}: {text}");
            }
        }
        Assert.True(wrong.Count == 0, "\n" + string.Join("\n", wrong));
    }

    [Theory]
    [InlineData(RoleKeys.Worker)]
    [InlineData(RoleKeys.Supervisor)]
    [InlineData(RoleKeys.SafetyOfficer)]
    [InlineData(RoleKeys.Admin)]
    public Task What_is_the_same_for_everyone_is_answered_the_same_for_every_role(string role) =>
        A_question_often_asked_gets_its_written_answer_without_the_model(role, """
            شو الفرق بين تصريح معتمد وتصريح نشط؟ = approved-active
            شو الفرق بين الإرجاع والرفض؟ = return-reject
            مين بوافق على التصريح بالترتيب؟ = review-order
            ليش كل عامل لازم يعمل تصريح لحاله؟ = separate
            شو يعني الخطورة المتبقية؟ = residual
            كيف تُحسب درجة الخطر؟ = score
            شو يعني تعارض أعمال؟ = conflict
            شو أعمل إذا الضوابط مش كافية؟ = controls-not-enough
            شو فايدة رمز QR؟ = qr
            كيف بغير كلمة السر؟ = password
            """);

    [Fact]
    public async Task Arabic_asked_on_an_English_page_gets_the_written_answer_too()
    {
        var (model, host, client, _) = await Asker(RoleKeys.Worker);
        using var __ = host;
        Assert.Equal(WrittenGuide().Answers.Single(a => a.Id == "create").Text, (await Chat(client, "كيف بعمل تصريح جديد؟", "en")).GetProperty("answer").GetString());
        Assert.Empty(model.Calls);
    }

    [Fact]
    public async Task A_written_answer_carries_its_page_and_English_still_asks_the_model()
    {
        var (model, host, client, _) = await Asker(RoleKeys.Admin);
        using var __ = host;
        var source = Assert.Single((await Chat(client, "كيف أغلق التصريح؟")).GetProperty("sources").EnumerateArray());
        Assert.Equal("/admin/active-permits/?view=closure", source.GetProperty("url").GetString());
        Assert.Empty(model.Calls);
        await Chat(client, "How do I close a permit?", "en");
        Assert.Single(model.Calls);
    }

    [Fact]
    public void Written_answers_never_clear_work_and_lead_only_to_the_role_s_own_pages()
    {
        var answers = WrittenGuide().Answers;
        Assert.Equal(answers.Count, answers.Select(a => a.Id).Distinct().Count());
        foreach (var a in answers)
        {
            Assert.False(AssistantSafety.ReadsAsClearance(a.Text), a.Id);
            Assert.NotEmpty(a.Asks);
            if (a.Url is null) continue;
            var folder = a.Roles[0] switch { RoleKeys.Worker => "/worker/", RoleKeys.Supervisor => "/supervisor/", RoleKeys.SafetyOfficer => "/safety/", _ => "/admin/" };
            Assert.StartsWith(folder, a.Url);
            Assert.DoesNotContain("*", a.Roles);
        }
    }

    [Theory]
    [InlineData("افتح المهام. كل شيء في порядке الآن.", "افتح المهام.")]
    [InlineData("افتح المهام. بعد الفعّal يتم الفحص.", "افتح المهام.")]
    [InlineData("افتح الاشتراك. اضغط «تصدير CSV» ورمز QR.", "افتح الاشتراك. اضغط «تصدير CSV» ورمز QR.")]
    public async Task Letters_of_another_language_are_never_shown(string reply, string shown)
    {
        var model = new FakeOllama(_ => reply);
        using var host = Enabled(model);
        var (client, _) = await Person(host, RoleKeys.Worker);
        Assert.Equal(shown, (await Chat(client, "احكيلي عن النظام")).GetProperty("answer").GetString());
    }
}
