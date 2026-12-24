(function () {
  const localStorage = window.SafePermitAccountData?.storage || window.localStorage;
  const sidebar = document.getElementById("workerSidebar");
  const overlay = document.getElementById("workerOverlay");
  const sidebarOpen = document.getElementById("sidebarOpen");
  const sidebarClose = document.getElementById("sidebarClose");

  const permitTypeLabels = {
    electrical: "Electrical Work",
    "hot-work": "Hot Work",
    height: "Work at Height",
    confined: "Confined Space Entry",
    excavation: "Excavation",
    general: "General Maintenance"
  };

  const siteLabels = {
  };

  const supervisorLabels = {
  };

  const checklistLabels = {
    ppe: "Required PPE is available and suitable",
    isolation: "Energy sources are isolated where required",
    loto: "LOTO requirements are confirmed",
    barricade: "Work area is barricaded and identified",
    tools: "Tools and equipment are fit for use",
    access: "Safe access and escape routes are available",
    lighting: "Lighting is adequate for the work",
    emergency: "Emergency arrangements are understood",
    housekeeping: "Housekeeping is acceptable",
    toolbox: "Toolbox talk will be completed before work"
  };

  let currentPermit = null;

  function startCorrection(permit) {
    if (!permit || permit.status !== "Returned for Correction") {
      return;
    }

    const context = {
      id: permit.id,
      startedAt: new Date().toISOString(),
      originalPermit: permit
    };

    const keys=['safePermitDraftBasicInfo','safePermitDraftBasicInfo:recovery:v1','safePermitDraftRiskAssessment','safePermitDraftSafetyChecklist','safePermitCorrectionContext'];
    let before;
    try {
      before=Object.fromEntries(keys.map(key=>[key,localStorage.getItem(key)]));
      const workingContext=JSON.parse(before.safePermitCorrectionContext||'null');
      if(workingContext?.id===permit.id){window.location.href='../create-permit/basic-info/?mode=correction&id='+encodeURIComponent(permit.id);return;}
      const saved=window.SafePermitAssignments?.correctionDraft(permit);
      if(window.SafePermitAssignments?.preserveDraft)window.SafePermitAssignments.preserveDraft();
      localStorage.removeItem('safePermitDraftBasicInfo:recovery:v1');
      // The working copy is a draft of THIS correction, not the submitted record. The submitted record carries fields the draft never has
      // (workerName, the original submission's draft metadata with context "new"); the Basic Info page rejects such a draft as a
      // different workflow and locks the form behind a "Start fresh" prompt. Keep only the draft fields and stamp this correction's context.
      const draftFields = ["permitType", "workTitle", "description", "site", "area", "startDate", "startTime", "endDate", "endTime", "supervisor", "workerCount", "assignmentId", "supervisorAccountId", "supervisorAccountCreatedAt"];
      const draft = Object.fromEntries(Object.entries(permit.basicInfo || {}).filter(([key, value]) => draftFields.includes(key) && typeof value === "string"));
      // Server permits show names; the wizard form works with the ids and slugs of its options.
      if (permit.basicInfo && permit.basicInfo.permitTypeId) {
        draft.permitType = String(permit.basicInfo.permitTypeId);
        draft.area = String(permit.basicInfo.area || '').toLowerCase().replaceAll(' ', '-');
        if (permit.basicInfo.supervisorId) draft.supervisor = String(permit.basicInfo.supervisorId);
        draft.workerCount = String(permit.basicInfo.workerCount || 1);
      }
      localStorage.setItem("safePermitDraftBasicInfo", JSON.stringify({...draft, _draftMeta: {version: 1, context: "correction:" + permit.id, savedAt: new Date().toISOString(), prepared: true}}));
      // The hazards and answers belong to this task and these work details; without the stamp the next steps would drop them. When the
      // supervisor changed the work since, they stay unstamped and the worker is told to review them. A server permit asks for the confirmation again.
      const task = window.SafePermitAssignments?.get(draft.assignmentId);
      const sameWork = !task || [[task.title, draft.workTitle], [task.description, draft.description], [task.startDate, draft.startDate], [task.startTime, draft.startTime], [task.endDate, draft.endDate], [task.endTime, draft.endTime]]
        .every(([now, then]) => String(now || "").trim() === String(then || "").trim());
      const stamp = sameWork ? window.SafePermitAssignments?.evidenceContext() : { assignmentId: draft.assignmentId };
      localStorage.setItem("safePermitDraftRiskAssessment", JSON.stringify({ ...(permit.riskAssessment || { hazards: [] }), ...stamp }));
      localStorage.setItem("safePermitDraftSafetyChecklist", JSON.stringify({ ...(permit.safetyChecklist || { answers: [], confirmed: false }), ...(permit.basicInfo?.permitTypeId ? { confirmed: false } : {}), ...stamp }));
      localStorage.setItem("safePermitCorrectionContext", JSON.stringify(context));
      if(saved)keys.forEach(key=>saved[key]===null?localStorage.removeItem(key):localStorage.setItem(key,saved[key]));
    } catch (error) {
      if(before)keys.forEach(key=>{try{before[key]===null?localStorage.removeItem(key):localStorage.setItem(key,before[key]);}catch(_){}});
      let message=document.getElementById('correctionSaveError');
      if(!message){message=document.createElement('p');message.id='correctionSaveError';message.setAttribute('role','alert');document.getElementById('correctionAction')?.after(message);}
      message.textContent=document.documentElement.lang==='ar'?'تعذر فتح التصحيح. تم الاحتفاظ بنسخة المسودة؛ تحقق من التخزين وأعد المحاولة.':'Could not open correction. Your draft backup was preserved; check storage and retry.';
      return;
    }

    window.location.href = "../create-permit/basic-info/?mode=correction&id=" + encodeURIComponent(permit.id || "");
  }

  const correctionAction = document.getElementById("correctionAction");
  if (correctionAction) {
    correctionAction.addEventListener("click", function (event) {
      event.preventDefault();
      startCorrection(currentPermit);
    });
  }

  function openSidebar() {
    sidebar.classList.add("is-open");
    overlay.classList.add("is-open");
    document.body.style.overflow = "hidden";
  }

  function closeSidebar() {
    sidebar.classList.remove("is-open");
    overlay.classList.remove("is-open");
    document.body.style.overflow = "";
  }

  if (sidebarOpen) {
    sidebarOpen.addEventListener("click", openSidebar);
  }

  if (sidebarClose) {
    sidebarClose.addEventListener("click", closeSidebar);
  }

  if (overlay) {
    overlay.addEventListener("click", closeSidebar);
  }

  window.addEventListener("resize", function () {
    if (window.innerWidth > 820) {
      closeSidebar();
    }
  });

  function parseStorage(key) {
    const value = localStorage.getItem(key);

    if (!value) {
      return null;
    }

    try {
      return JSON.parse(value);
    } catch (error) {
      return null;
    }
  }

  function escapeHTML(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function titleCase(value) {
    if (!value) {
      return "—";
    }

    return String(value)
      .replaceAll("-", " ")
      .replace(/\b\w/g, function (letter) {
        return letter.toUpperCase();
      });
  }

  function formatDateTime(date, time) {
    if (!date && !time) {
      return "—";
    }

    if (!date) {
      return time;
    }

    const value = new Date(date + "T00:00:00");

    const dateText = value.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric"
    });

    return time ? dateText + " · " + time : dateText;
  }

  function formatTimestamp(value) {
    if (!value) {
      return "—";
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return "—";
    }

    return date.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    });
  }

  function riskLevel(score) {
    if (!score) {
      return {
        label: "—",
        className: ""
      };
    }

    if (score <= 4) {
      return {
        label: "Low",
        className: "details-risk-chip--low"
      };
    }

    if (score <= 9) {
      return {
        label: "Medium",
        className: "details-risk-chip--medium"
      };
    }

    if (score <= 16) {
      return {
        label: "High",
        className: "details-risk-chip--high"
      };
    }

    return {
      label: "Critical",
      className: "details-risk-chip--critical"
    };
  }

  const demoPermits = {};

  function findSubmittedPermit(id) {
    let permits = [];

    try {
      permits = JSON.parse(localStorage.getItem("safePermitSubmittedPermits") || "[]");
      if (!Array.isArray(permits)) permits = [];
    } catch (error) {
      permits = [];
    }

    let permit = permits.find(function (item) {
      return item && item.id === id;
    });

    if (permit) return permit;

    try {
      const latest = JSON.parse(localStorage.getItem("safePermitSubmittedPermit") || "null");
      if (latest && (!id || latest.id === id)) return latest;
    } catch (error) {
    }

    return null;
  }

  function renderApprovalFlow(submitted) {
    const steps = Array.from(
      document.querySelectorAll(".details-approval-step")
    );
    const lines = Array.from(
      document.querySelectorAll(".details-approval-line")
    );

    const stageNames = ["Worker", "Supervisor Review", "Safety Review", "Admin Approval"];
    const defaultNotes = ["Permit submitted", "Waiting", "Waiting", "Waiting"];

    steps.forEach(function (step, index) {
      step.classList.remove("is-complete", "is-current");

      const marker = step.querySelector(":scope > span");
      const note = step.querySelector("small");

      if (marker) marker.textContent = String(index + 1);
      if (note) note.textContent = defaultNotes[index];
    });

    lines.forEach(function (line) {
      line.classList.remove("is-complete");
    });

    function complete(index, noteText) {
      const step = steps[index];
      if (!step) return;
      step.classList.add("is-complete");
      const marker = step.querySelector(":scope > span");
      const note = step.querySelector("small");
      if (marker) marker.textContent = "✓";
      if (note) note.textContent = noteText || "Completed";
      if (index > 0 && lines[index - 1]) lines[index - 1].classList.add("is-complete");
    }

    function current(index, noteText) {
      const step = steps[index];
      if (!step) return;
      step.classList.add("is-current");
      const note = step.querySelector("small");
      if (note) note.textContent = noteText || "Current stage";
    }

    const status = submitted.status || "Unknown permit status";
    const supervisorDecision = submitted.supervisorDecision || null;
    const safetyDecision = submitted.safetyDecision || null;
    const adminDecision = submitted.adminDecision || null;

    // A stage is shown as approved only with a documented, permit-linked decision.
    function approvedStep(index, role, noteText) {
      if (window.SafePermitData && typeof window.SafePermitData.hasApprovalEvidence === "function" &&
          window.SafePermitData.hasApprovalEvidence(submitted, role)) {
        complete(index, noteText);
        return;
      }
      const step = steps[index];
      const note = step && step.querySelector("small");
      if (note) note.textContent = "Evidence missing";
    }

    complete(0, "Permit submitted");

    if (status === "Stopped") {
      current(3, "Stopped — authorized resume required");
      return;
    }

    if (status === "Cancelled") {
      current(3, "Cancelled — not authorized for work");
      return;
    }

    if (status === "Expired") {
      current(3, "Expired — end time passed");
      return;
    }

    if (status === "Pending Supervisor Review") {
      current(1, "Current stage");
      return;
    }

    if (status === "Returned for Correction" || status === "Rejected") {
      if (adminDecision && adminDecision.newStatus === status) {
        approvedStep(1, "supervisor", "Supervisor approved");
        approvedStep(2, "safety", "Safety approved");
        current(3, status === "Rejected" ? "Rejected here" : "Returned here");
      } else if (safetyDecision && safetyDecision.newStatus === status) {
        approvedStep(1, "supervisor", "Supervisor approved");
        current(2, status === "Rejected" ? "Rejected here" : "Returned here");
      } else {
        current(1, status === "Rejected" ? "Rejected here" : "Returned here");
      }
      return;
    }

    approvedStep(1, "supervisor", "Supervisor approved");

    if (status === "Pending Safety Review") {
      current(2, "Current stage");
      return;
    }

    approvedStep(2, "safety", "Safety approved");

    if (status === "Pending Admin Approval") {
      current(3, "Current stage");
      return;
    }

    if (["Approved", "Active", "Completed", "Closed"].includes(status)) {
      approvedStep(3, "admin", status === "Approved" ? "Approved" : status);
      return;
    }

    current(3, "Current stage");
  }

  // The worker cannot close a permit; they file the final report (what actually happened) and the supervisor acknowledges it.
  function renderCompletion(permit) {
    const completion = window.SafePermitCompletion;
    let host = document.getElementById("workerCompletionReport");
    if (!completion || (!completion.REPORTABLE.includes(permit.status) && !permit.completionReport)) { if (host) host.hidden = true; return; }
    if (!host) {
      host = document.createElement("section"); host.id = "workerCompletionReport"; host.className = "sp-worker-next-step sp-cr";
      (document.getElementById("workerNextStep") || document.querySelector(".details-hero")).after(host);
    }
    completion.mountWorker(host, permit, function () { renderPermit(); });
  }

  function renderPermit() {
    const params = new URLSearchParams(window.location.search);
    const requestedId = params.get("id");

    // A stored permit, or a built-in sample only in the labelled demo mode; never drafts dressed up as a permit.
    const permitState = window.SafePermitPermitState;
    const stored = requestedId ? findSubmittedPermit(requestedId) : parseStorage("safePermitSubmittedPermit");
    const sample = !stored && requestedId && permitState && permitState.demoRequested() ? demoPermits[requestedId] || null : null;
    const submitted = stored || sample;

    if (!submitted) {
      if (permitState) permitState.showNotFound({ id: requestedId || "", backHref: "../permits/", backLabel: "Back to My Permits" });
      return;
    }

    if (sample && permitState) permitState.showDemoBanner();

    currentPermit = submitted;

    const basic = submitted.basicInfo || {};
    const risk = submitted.riskAssessment || {};
    const checklist = submitted.safetyChecklist || {};

    const permitType =
      permitTypeLabels[basic.permitType] ||
      titleCase(basic.permitType);

    const site =
      siteLabels[basic.site] ||
      titleCase(basic.site);

    const area = titleCase(basic.area);

    const supervisor =
      supervisorLabels[basic.supervisor] ||
      titleCase(basic.supervisor);

    const status =
      submitted.status || "Unknown permit status";

    document.getElementById("permitId").textContent =
      submitted.id || "PTW-0000";

    document.getElementById("permitType").textContent =
      permitType;

    document.getElementById("workTitle").textContent =
      basic.workTitle || "Permit Details";

    document.getElementById("workDescription").textContent =
      basic.description || "No work description available.";

    document.getElementById("locationText").textContent =
      site !== "—" && area !== "—"
        ? site + " · " + area
        : site;

    document.getElementById("scheduleText").textContent =
      formatDateTime(basic.startDate, basic.startTime) +
      " → " +
      formatDateTime(basic.endDate, basic.endTime);

    document.getElementById("permitStatus").textContent =
      status;

    document.getElementById("recordStatus").textContent =
      status;

    document.getElementById("infoPermitType").textContent =
      permitType;

    document.getElementById("infoSupervisor").textContent =
      supervisor;

    document.getElementById("infoSite").textContent =
      site;

    document.getElementById("infoArea").textContent =
      area;

    document.getElementById("infoStart").textContent =
      formatDateTime(basic.startDate, basic.startTime);

    document.getElementById("infoEnd").textContent =
      formatDateTime(basic.endDate, basic.endTime);

    document.getElementById("infoWorkers").textContent =
      basic.workerCount || "—";

    if (correctionAction) {
      correctionAction.hidden = status !== "Returned for Correction";
      correctionAction.setAttribute("aria-disabled", status === "Returned for Correction" ? "false" : "true");
    }

    let nextPanel=document.getElementById('workerNextStep');
    if(!nextPanel){nextPanel=document.createElement('section');nextPanel.id='workerNextStep';nextPanel.className='sp-worker-next-step';document.querySelector('.details-hero')?.after(nextPanel);}
    nextPanel.replaceChildren();
    const pick=(en,ar)=>document.documentElement.lang==='ar'?ar:en;
    const messages={
      'Returned for Correction':[pick('Changes requested — your action is needed','مطلوب تصحيح — يلزم إجراء منك'),pick('Read the reviewer’s comments, open the correction form, review the affected steps and resubmit the same permit. Work is not authorized.','اقرأ ملاحظات المراجع، ثم افتح نموذج التصحيح وراجع الخطوات المتأثرة وأعد إرسال التصريح نفسه. لا يسمح ببدء العمل.')],
      Approved:[pick('Final approval complete — awaiting activation','اكتمل الاعتماد النهائي — بانتظار التفعيل'),pick('Admin must activate this permit separately after checking current conditions. It will appear in Active work after activation. Do not start yet.','يلزم أن يفعّل الأدمن هذا التصريح بشكل مستقل بعد التحقق من الظروف الحالية. سيظهر في العمل النشط بعد التفعيل. لا تبدأ الآن.')],
      Rejected:[pick('Permit rejected','تم رفض التصريح'),pick('This request is closed to correction. Read the reason and contact your supervisor about the next task. It is not a stopped active permit.','هذا الطلب ليس معادًا للتصحيح. اقرأ السبب وراجع المشرف بشأن الخطوة التالية. لا يُصنّف كعمل نشط تم إيقافه.')],
      Stopped:[pick('Work stopped','تم إيقاف العمل'),pick('Do not resume until the controlled review and activation requirements are complete.','لا تستأنف العمل قبل اكتمال المراجعة وإجراءات التفعيل المطلوبة.')],
      Expired:[pick('Permit expired','انتهى التصريح'),pick('The scheduled end time passed, so this permit can no longer be used for work. If the work is not finished, ask your supervisor for a new task or permit.','انتهى الوقت المحدد، فلا يمكن استخدام هذا التصريح للعمل. إذا لم ينته العمل فاطلب من المشرف مهمة أو تصريحًا جديدًا.')],
      Cancelled:[pick('Permit cancelled','تم إلغاء التصريح'),pick('Admin cancelled this permit. It cannot be activated or used for work. Contact your supervisor if the work is still needed.','ألغى الأدمن هذا التصريح. لا يمكن تفعيله ولا استعماله للعمل. راجع المشرف إذا كان العمل ما زال مطلوبًا.')]
    };
    if (window.SafePermitStatusDisplay && !window.SafePermitStatusDisplay.isLegacy(status)) messages[status] = [window.SafePermitStatusDisplay.label(status), pick('Read-only record. This interface has no lifecycle action for this status.', 'سجل للقراءة فقط. لا يوجد إجراء لدورة العمل لهذه الحالة في هذه الواجهة.')];
    nextPanel.hidden=!messages[status];
    if(messages[status]){
      const title=document.createElement('h2'),description=document.createElement('p');title.textContent=messages[status][0];description.textContent=messages[status][1];nextPanel.append(title,description);
      const decision=['admin','safety','supervisor'].map(role=>submitted[role+'Decision']).find(d=>d?.newStatus===status);
      if(decision){const author=document.createElement('p'),comment=document.createElement('blockquote');author.textContent=pick('Reviewer: ','المراجع: ')+(decision.reviewer||decision.reviewerName||'—');comment.textContent=decision.comment||pick('No comment recorded.','لم تُسجّل ملاحظة.');nextPanel.append(author,comment);}
      if(status==='Cancelled'&&submitted.cancelReason){const why=document.createElement('p');why.textContent=pick('Reason: ','السبب: ')+submitted.cancelReason;nextPanel.append(why);}
      if(status==='Returned for Correction'&&correctionAction){correctionAction.removeAttribute('data-i18n-text');correctionAction.textContent=pick('Open correction form','فتح نموذج التصحيح');correctionAction.classList.add('sp-btn','sp-btn--primary');nextPanel.append(correctionAction);}
    }
    if(stored)renderCompletion(submitted);
    const submittedText = formatTimestamp(submitted.resubmittedAt || submitted.submittedAt);

    document.getElementById("infoSubmitted").textContent =
      submittedText;

    document.getElementById("recordSubmitted").textContent =
      submittedText;

    document.querySelectorAll(
      ".details-track-link, .details-full-trail"
    ).forEach(function (link) {
      link.href = "../approval-tracking/?id=" + encodeURIComponent(submitted.id);
    });

    renderApprovalFlow(submitted);
    renderRisk(risk);
    renderChecklist(checklist);
    window.SafePermitI18n?.apply(document);
  }

  function renderRisk(risk) {
    const hazards =
      risk && Array.isArray(risk.hazards)
        ? risk.hazards
        : [];

    const container = document.getElementById("hazardList");
    const empty = document.getElementById("hazardEmpty");

    document.getElementById("hazardCount").textContent =
      hazards.length === 1
        ? "1 hazard"
        : hazards.length + " hazards";

    if (hazards.length === 0) {
      empty.hidden = false;
      return;
    }

    empty.hidden = true;

    let maxInitial = 0;
    let maxResidual = 0;

    hazards.forEach(function (hazard, index) {
      const initialScore =
        Number(hazard.initialScore) || 0;

      const residualScore =
        Number(hazard.residualScore) || 0;

      maxInitial = Math.max(maxInitial, initialScore);
      maxResidual = Math.max(maxResidual, residualScore);

      const initial = riskLevel(initialScore);
      const residual = riskLevel(residualScore);

      const card = document.createElement("article");
      card.className = "details-hazard";

      card.innerHTML =
        '<div class="details-hazard__top">' +
          '<strong>Hazard ' + (index + 1) + ' · ' +
            escapeHTML(hazard.hazard || "Unnamed hazard") +
          '</strong>' +
          '<div class="details-hazard__chips">' +
            '<span class="details-risk-chip ' + initial.className + '">' +
              'Initial ' + (initialScore || "—") + ' · ' + initial.label +
            '</span>' +
            '<span class="details-risk-chip ' + residual.className + '">' +
              'Residual ' + (residualScore || "—") + ' · ' + residual.label +
            '</span>' +
          '</div>' +
        '</div>' +
        '<div class="details-hazard__control">' +
          '<span>Control Measures</span>' +
          '<p>' + escapeHTML(hazard.controls || "—") + '</p>' +
        '</div>';

      container.appendChild(card);
    });

    const initialLevel = riskLevel(maxInitial);
    const residualLevel = riskLevel(maxResidual);

    document.getElementById("highestInitialRisk").textContent =
      maxInitial
        ? maxInitial + " · " + initialLevel.label
        : "—";

    document.getElementById("highestResidualRisk").textContent =
      maxResidual
        ? maxResidual + " · " + residualLevel.label
        : "—";

    document.getElementById("residualRisk").textContent =
      maxResidual
        ? residualLevel.label + " · " + maxResidual
        : "—";
  }

  function renderChecklist(checklist) {
    const answers =
      checklist && Array.isArray(checklist.answers)
        ? checklist.answers
        : [];

    const container =
      document.getElementById("checklistList");

    const empty =
      document.getElementById("checklistEmpty");

    if (answers.length === 0) {
      empty.hidden = false;
      return;
    }

    empty.hidden = true;

    let complete = 0;

    answers.forEach(function (answer) {
      if (answer.answer) {
        complete += 1;
      }

      const row = document.createElement("div");
      row.className = "details-checklist-item";

      let className = "details-checklist-answer--na";

      if (answer.answer === "yes") {
        className = "details-checklist-answer--yes";
      }

      if (answer.answer === "no") {
        className = "details-checklist-answer--no";
      }

      const text =
        answer.answer
          ? answer.answer.toUpperCase()
          : "—";

      row.innerHTML =
        "<strong>" +
          escapeHTML(
            checklistLabels[answer.item] ||
            titleCase(answer.item)
          ) +
        "</strong>" +
        '<span class="details-checklist-answer ' +
          className +
        '">' +
          escapeHTML(text) +
        "</span>";

      container.appendChild(row);
    });

    document.getElementById("checklistCount").textContent =
      complete + " / " + answers.length + " complete";
  }

  // The repository emits this only after refreshing its confirmed records.
  // Ignore unchanged status so a background refresh cannot discard report input
  // or move focus. In particular, Stop Work must hide the Active report form.
  window.addEventListener("safepermit:permits-updated", function () {
    const id = new URLSearchParams(window.location.search).get("id");
    const latest = id ? findSubmittedPermit(id) : parseStorage("safePermitSubmittedPermit");
    if (latest && latest.status !== currentPermit?.status) {
      renderPermit();
      window.SafePermitI18n?.apply(document);
    }
  });

  renderPermit();
})();
