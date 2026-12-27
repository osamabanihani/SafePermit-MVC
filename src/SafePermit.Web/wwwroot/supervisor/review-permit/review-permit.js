(function () {
  const sidebar = document.getElementById("supervisorSidebar");
  const overlay = document.getElementById("supervisorOverlay");
  const sidebarOpen = document.getElementById("sidebarOpen");
  const sidebarClose = document.getElementById("sidebarClose");

  const decisionInputs = document.querySelectorAll('input[name="decision"]');
  const comment = document.getElementById("reviewComment");
  const commentCount = document.getElementById("commentCount");
  const commentError = document.getElementById("commentError");
  const commentRequiredLabel = document.getElementById("commentRequiredLabel");
  const submitDecisionButton = document.getElementById("submitDecisionButton");
  const reviewMessage = document.getElementById("reviewMessage");

  const modal = document.getElementById("decisionModal");
  const modalIcon = document.getElementById("decisionModalIcon");
  const modalTitle = document.getElementById("decisionModalTitle");
  const modalText = document.getElementById("decisionModalText");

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

  const demoPermits = {};

  function escapeHTML(value) {
    return String(value == null ? "" : value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  function titleCase(value) {
    if (!value) return "—";
    return String(value)
      .replaceAll("-", " ")
      .replace(/\b\w/g, function (letter) { return letter.toUpperCase(); });
  }

  function formatDateTime(date, time) {
    if (!date && !time) return "—";
    if (!date) return time;
    const value = new Date(date + "T00:00:00");
    const dateText = Number.isNaN(value.getTime()) ? date : value.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }); // "27 Dec 2026", as on the panels beside it
    return time ? dateText + " · " + time : dateText;
  }

  function riskLevel(score) {
    if (score <= 4) return { label: "Low", className: "low" };
    if (score <= 9) return { label: "Medium", className: "medium" };
    if (score <= 16) return { label: "High", className: "high" };
    return { label: "Critical", className: "critical" };
  }

  function readPermitById(id) {
    // A signed-in supervisor sees only permits this account may review (the scope the queue uses); never the raw store.
    if (window.SafePermitAccounts?.sessionAccount() && window.SafePermitData?.readKnownPermits) {
      return window.SafePermitData.readKnownPermits().find(function (permit) { return permit && String(permit.id) === String(id); }) || null;
    }
    let permits = [];
    try {
      permits = JSON.parse(localStorage.getItem("safePermitSubmittedPermits") || "[]");
      if (!Array.isArray(permits)) permits = [];
    } catch (error) {
      permits = [];
    }

    let found = permits.find(function (permit) { return permit && permit.id === id; });
    if (found) return found;

    try {
      const latest = JSON.parse(localStorage.getItem("safePermitSubmittedPermit") || "null");
      if (latest && latest.id === id) return latest;
    } catch (error) {
    }

    // Built-in samples only in the labelled demo mode; never another permit in place of the requested one.
    return window.SafePermitPermitState && window.SafePermitPermitState.demoRequested() ? demoPermits[id] || null : null;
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

  if (sidebarOpen) sidebarOpen.addEventListener("click", openSidebar);
  if (sidebarClose) sidebarClose.addEventListener("click", closeSidebar);
  if (overlay) overlay.addEventListener("click", closeSidebar);

  window.addEventListener("resize", function () {
    if (window.innerWidth > 820) closeSidebar();
  });

  function getDecision() {
    const selected = document.querySelector('input[name="decision"]:checked');
    return selected ? selected.value : "";
  }

  function updateCommentRequirement() {
    const decision = getDecision();
    commentRequiredLabel.textContent = "(required)"; // Approval evidence requires a rationale.
    commentError.textContent = "";
    comment.classList.remove("is-invalid");
  }

  decisionInputs.forEach(function (input) { input.addEventListener("change", updateCommentRequirement); });
  updateCommentRequirement();

  comment.addEventListener("input", function () {
    commentCount.textContent = comment.value.length;
    if (comment.value.trim()) {
      commentError.textContent = "";
      comment.classList.remove("is-invalid");
    }
  });

  function renderPermit(permit) {
    const basic = permit.basicInfo || {};
    const hazards = permit.riskAssessment && Array.isArray(permit.riskAssessment.hazards) ? permit.riskAssessment.hazards : [];
    const answers = permit.safetyChecklist && Array.isArray(permit.safetyChecklist.answers) ? permit.safetyChecklist.answers : [];
    const permitType = permitTypeLabels[basic.permitType] || titleCase(basic.permitType);
    const site = siteLabels[basic.site] || titleCase(basic.site);
    const assignments = window.SafePermitAssignments;
    const area = assignments && assignments.areaName ? assignments.areaName(basic) : titleCase(basic.area);
    const worker = permit.workerName || basic.workerName || "Worker not recorded";
    const supervisor = (assignments && assignments.supervisorName && assignments.supervisorName(basic)) ||
      supervisorLabels[basic.supervisor] || titleCase(basic.supervisor) || "Supervisor not recorded";

    document.getElementById("permitId").textContent = permit.id;
    document.getElementById("permitType").textContent = permitType;
    document.getElementById("workTitle").textContent = basic.workTitle || permitType;
    document.getElementById("workDescription").textContent = basic.description || "No description provided.";
    const workerMeta = document.getElementById("workerMeta");
    workerMeta.removeAttribute("data-i18n-ignore"); // the label is translated, the name is not in the dictionary
    workerMeta.textContent = "Worker: " + worker;
    document.getElementById("locationMeta").textContent = site + " · " + area;
    document.getElementById("scheduleMeta").textContent = formatDateTime(basic.startDate, basic.startTime) + " → " + formatDateTime(basic.endDate, basic.endTime);
    document.getElementById("heroStatus").textContent = permit.status || "Unknown permit status";

    document.getElementById("infoPermitType").textContent = permitType;
    document.getElementById("infoWorker").textContent = worker;
    document.getElementById("infoSite").textContent = site;
    document.getElementById("infoArea").textContent = area;
    document.getElementById("infoStart").textContent = formatDateTime(basic.startDate, basic.startTime);
    document.getElementById("infoEnd").textContent = formatDateTime(basic.endDate, basic.endTime);
    document.getElementById("infoWorkers").textContent = basic.workerCount || "—";
    document.getElementById("infoSupervisor").textContent = supervisor;
    document.getElementById("sideWorker").textContent = worker;
    document.getElementById("sideStart").textContent = formatDateTime(basic.startDate, basic.startTime);

    let maxInitial = 0;
    let maxResidual = 0;
    const hazardList = document.getElementById("hazardList");
    hazardList.innerHTML = "";

    hazards.forEach(function (item, index) {
      const initialScore = Number(item.initialScore) || 0;
      const residualScore = Number(item.residualScore) || 0;
      maxInitial = Math.max(maxInitial, initialScore);
      maxResidual = Math.max(maxResidual, residualScore);
      const initial = riskLevel(initialScore);
      const residual = riskLevel(residualScore);
      const card = document.createElement("article");
      card.className = "review-hazard";
      card.innerHTML =
        '<div class="review-hazard__top"><strong>Hazard ' + (index + 1) + ' · ' + escapeHTML(item.hazard || "Unnamed hazard") + '</strong>' +
        '<div class="review-hazard__chips"><span class="review-risk review-risk--' + initial.className + '">Initial ' + initialScore + ' · ' + initial.label + '</span>' +
        '<span class="review-risk review-risk--' + residual.className + '">Residual ' + residualScore + ' · ' + residual.label + '</span></div></div>' +
        '<div class="review-hazard__control"><span>Control Measures</span><p>' + escapeHTML(item.controls || "—") + '</p></div>';
      hazardList.appendChild(card);
    });

    document.getElementById("hazardCount").textContent = hazards.length === 1 ? "1 hazard" : hazards.length + " hazards";
    const initial = riskLevel(maxInitial || 1);
    const residual = riskLevel(maxResidual || 1);
    document.getElementById("initialRiskSummary").textContent = maxInitial ? maxInitial + " · " + initial.label : "—";
    document.getElementById("residualRiskSummary").textContent = maxResidual ? maxResidual + " · " + residual.label : "—";

    const heroRisk = document.getElementById("heroRisk");
    heroRisk.textContent = initial.label;
    heroRisk.className = "review-risk review-risk--" + initial.className;
    const sideInitial = document.getElementById("sideInitialRisk");
    sideInitial.textContent = initial.label;
    sideInitial.className = "review-risk review-risk--" + initial.className;
    const sideResidual = document.getElementById("sideResidualRisk");
    sideResidual.textContent = residual.label;
    sideResidual.className = "review-risk review-risk--" + residual.className;

    const checklistList = document.getElementById("checklistList");
    checklistList.innerHTML = "";
    let answered = 0;

    answers.forEach(function (answer) {
      if (answer.answer) answered += 1;
      const row = document.createElement("div");
      row.className = "review-checklist-item";
      const value = answer.answer ? answer.answer.toUpperCase() : "—";
      const answerClass = answer.answer === "yes" ? "yes" : answer.answer === "no" ? "no" : "na";
      row.innerHTML = '<strong>' + escapeHTML(checklistLabels[answer.item] || titleCase(answer.item)) + '</strong><span class="review-answer review-answer--' + answerClass + '">' + escapeHTML(value) + '</span>';
      checklistList.appendChild(row);
    });

    document.getElementById("checklistCount").textContent = answered + " / " + answers.length + " answered";
  }

  const params = new URLSearchParams(window.location.search);
  const requestedId = params.get("id") || "";
  const currentPermit = requestedId ? readPermitById(requestedId) : null;
  if (!currentPermit) {
    submitDecisionButton.disabled = true;
    if (window.SafePermitPermitState) window.SafePermitPermitState.showNotFound({ id: requestedId, backHref: "../review-queue/", backLabel: "Back to Review Queue" });
  } else {
    if (currentPermit === demoPermits[requestedId] && window.SafePermitPermitState) window.SafePermitPermitState.showDemoBanner();
    renderPermit(currentPermit);
    if (window.SafePermitRoleAI) { window.SafePermitRoleAI.mount({ containerId: "aiRoleAssistant", role: "supervisor", permit: currentPermit }); }
    document.getElementById("queuePosition").textContent = "Selected from Review Queue";
    if (currentPermit.status !== "Pending Supervisor Review") {
      // The supervisor stage is over (or has not begun) for this permit: show it read-only instead of an enabled form.
      document.querySelectorAll("input[name=decision], #reviewComment").forEach(function (control) { control.disabled = true; });
      submitDecisionButton.disabled = true;
      reviewMessage.className = "review-message";
      reviewMessage.textContent = document.documentElement.lang === "ar"
        ? "هذا التصريح بحالة «" + currentPermit.status + "». لا يلزم قرار منك الآن ولا يمكن تسجيله."
        : "This permit is at “" + currentPermit.status + "”. No supervisor decision is needed or possible now.";
    }
  }

  function updateStoredPermit(decisionRecord) {
    let permits = [];
    try {
      permits = JSON.parse(localStorage.getItem("safePermitSubmittedPermits") || "[]");
      if (!Array.isArray(permits)) permits = [];
    } catch (error) {
      permits = [];
    }

    let matched = false;
    permits = permits.map(function (permit) {
      if (permit && permit.id === decisionRecord.permitId) {
        matched = true;
        permit.status = decisionRecord.newStatus;
        permit.supervisorDecision = decisionRecord;
      }
      return permit;
    });

    if (matched) {
      localStorage.setItem("safePermitSubmittedPermits", JSON.stringify(permits));
    }

    try {
      const latest = JSON.parse(localStorage.getItem("safePermitSubmittedPermit") || "null");
      if (latest && latest.id === decisionRecord.permitId) {
        latest.status = decisionRecord.newStatus;
        latest.supervisorDecision = decisionRecord;
        localStorage.setItem("safePermitSubmittedPermit", JSON.stringify(latest));
      }
    } catch (error) {
    }
  }

  function appendDecisionHistory(decisionRecord) {
    let history = [];
    try {
      history = JSON.parse(localStorage.getItem("safePermitSupervisorDecisions") || "[]");
      if (!Array.isArray(history)) history = [];
    } catch (error) {
      history = [];
    }

    history.unshift(decisionRecord);
    history = history.filter(function (item, index, all) {
      return index === all.findIndex(function (candidate) {
        return candidate.permitId === item.permitId && candidate.reviewedAt === item.reviewedAt;
      });
    });

    localStorage.setItem("safePermitSupervisorDecisions", JSON.stringify(history));
    localStorage.setItem("safePermitSupervisorDecision", JSON.stringify(decisionRecord));
  }

  async function saveDecision(decision) {
    if (decision === 'approve' && !window.SafePermitData?.getPermit(currentPermit.id)) {
      throw new Error('Canonical permit is required before approval.');
    }

    const statusMap = {
      approve: "Pending Safety Review",
      return: "Returned for Correction",
      reject: "Rejected"
    };

    const actor = window.SafePermitAccounts?.sessionAccount();
    const decisionRecord = {
      permitId: currentPermit.id,
      reviewer: actor ? actor.name : "",
      ...(actor ? {
        reviewerAccountId:String(actor.id),
        reviewerAccountCreatedAt:String(actor.createdAt || "legacy")
      } : {}),
      role: "Supervisor",
      decision: decision,
      comment: comment.value.trim(),
      previousStatus:
        currentPermit.status || "Unknown permit status",
      newStatus: statusMap[decision],
      reviewedAt: new Date().toISOString()
    };

    if (decision === "approve" && window.SafePermitWorkflow) {
      const review = await window.SafePermitWorkflow.getReview(decisionRecord.permitId);
      if (!review.eligibleForDemoApproval) throw new Error(review.blockers.join("; "));
    }
    if (window.SafePermitData.getPermit(decisionRecord.permitId)) {
      await window.SafePermitData.repository.applyDecision(decisionRecord, "supervisor");
    } else if (actor) {
      // The raw-storage fallback below skips assignment scope and stage checks; it exists for the account-less demo only.
      throw new Error('This permit is not available to your account. No decision was saved.');
    } else {
      updateStoredPermit(decisionRecord); // Legacy demo-only fallback; backend must reject unknown permits.
    }
    appendDecisionHistory(decisionRecord);
    return statusMap[decision];
  }

  function showSuccess(decision, newStatus) {
    modalIcon.className = "review-modal__icon";
    modalIcon.style.background = "";
    modalIcon.style.color = "";

    if (decision === "approve") {
      modalIcon.textContent = "✓";
      modalTitle.textContent = "Permit moved to Safety Review.";
      modalText.textContent = "Your operational approval was recorded. The permit status is now " + newStatus + ".";
    } else if (decision === "return") {
      modalIcon.textContent = "↩";
      modalIcon.style.background = "var(--sp-warning-bg)";
      modalIcon.style.color = "var(--sp-warning)";
      modalTitle.textContent = "Permit returned for correction.";
      modalText.textContent = "The Worker must address your comment and resubmit the permit.";
    } else {
      modalIcon.textContent = "×";
      modalIcon.style.background = "var(--sp-danger-bg)";
      modalIcon.style.color = "var(--sp-danger)";
      modalTitle.textContent = "Permit rejected.";
      modalText.textContent = "The permit request has been rejected and will not move to Safety Review.";
    }

    window.SafePermitCompletion.open(modal, submitDecisionButton);
  }

  // No answer, an ended session or a permit that moved on: the shared wording in the page language. A rule the server
  // names (schedule passed, risk, checklist, safety blockers, assignment) keeps its own reason, which the language file translates.
  const MOVED_ON = ["CONCURRENT_UPDATE", "NOT_UNDER_REVIEW", "STEP_NOT_OPEN"];
  function decisionError(error) {
    const status = error && error.status;
    const noAnswer = !Number.isInteger(status) && (navigator.onLine === false || (error && error.name === "TypeError" && /fetch|network|load failed/i.test(error.message || "")));
    const shared = noAnswer || status === 401 || status === 404 || status === 503 || (status === 409 && MOVED_ON.includes(error.code));
    return (shared && window.SafePermitJourney?.requestError(error)) || "Decision not saved: " + (error.message || String(error));
  }

  submitDecisionButton.addEventListener("click", async function () {
    reviewMessage.className = "review-message";
    reviewMessage.textContent = "";
    commentError.textContent = "";
    comment.classList.remove("is-invalid");

    const decision = getDecision();
    if (!decision) {
      reviewMessage.className = "review-message is-error";
      reviewMessage.textContent = "Select Approve, Return for Correction, or Reject.";
      return;
    }

    if (comment.value.trim().length < 5) { // Every decision, including approval, needs documented rationale.
      comment.classList.add("is-invalid");
      commentError.textContent = "Add a clear reason before submitting this decision.";
      comment.focus();
      return;
    }

    submitDecisionButton.disabled = true;
    let recorded = false;
    try {
      const newStatus = await saveDecision(decision);
      recorded = true;
      showSuccess(decision, newStatus);
    } catch (error) {
      reviewMessage.className = "review-message is-error";
      reviewMessage.textContent = decisionError(error);
    } finally {
      submitDecisionButton.disabled = recorded;
    }
  });

  /* Signature Decision Motion */
  const signatureDecisionCard = document.querySelector("[data-decision-stage]");
  const signatureDecisionFlow = document.querySelector("[data-decision-flow]");
  const signatureReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const signatureConfirmation = null;

  function signatureSelectedDecision() {
    const selected = document.querySelector('input[name="decision"]:checked');
    return selected ? selected.value : "";
  }

  function signatureReplay(element, className, duration) {
    if (!element) return;
    element.classList.remove(className);
    void element.offsetWidth;
    element.classList.add(className);

    if (duration) {
      window.setTimeout(function () {
        element.classList.remove(className);
      }, duration);
    }
  }

  function signatureUpdateDecisionState() {
    const decision = signatureSelectedDecision();

    if (!signatureDecisionCard) return;

    signatureDecisionCard.classList.remove(
      "has-decision",
      "decision-approve",
      "decision-return",
      "decision-reject"
    );

    document.querySelectorAll(".review-decision-option").forEach(function (item) {
      item.classList.remove("is-selected");
    });

    if (decision) {
      signatureDecisionCard.classList.add("has-decision", "decision-" + decision);

      const selectedInput = document.querySelector(
        'input[name="decision"][value="' + decision + '"]'
      );

      if (selectedInput) {
        const selectedOption = selectedInput.closest(".review-decision-option");
        if (selectedOption) selectedOption.classList.add("is-selected");
      }
    }

    const confirmationReady = signatureConfirmation ? signatureConfirmation.checked : true;

    submitDecisionButton.classList.toggle(
      "is-decision-ready",
      Boolean(decision && confirmationReady)
    );
  }

  function signatureStartFlow(decision) {
    if (!signatureDecisionFlow) return;

    signatureDecisionFlow.classList.remove(
      "decision-flow-approve",
      "decision-flow-return",
      "decision-flow-reject"
    );

    signatureDecisionFlow.classList.add(
      "is-decision-flow-active",
      "decision-flow-" + decision
    );
  }

  function signatureOpenModal(decision) {
    modal.classList.remove(
      "decision-modal-approve",
      "decision-modal-return",
      "decision-modal-reject",
      "is-open"
    );

    modal.classList.add("decision-modal-" + decision);

    if (signatureReducedMotion.matches) {
      modal.classList.add("is-open");
    } else {
      requestAnimationFrame(function () {
        modal.classList.add("is-open");
      });
    }
  }

  decisionInputs.forEach(function (input) {
    input.addEventListener("change", signatureUpdateDecisionState);
  });

  if (signatureConfirmation) {
    signatureConfirmation.addEventListener("change", function () {
      const label = signatureConfirmation.closest("label");
      if (label) {
        label.classList.toggle("is-confirmed", signatureConfirmation.checked);
      }

      signatureUpdateDecisionState();
    });
  }


  signatureUpdateDecisionState();

})();
