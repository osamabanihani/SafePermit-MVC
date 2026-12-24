(function () {
  const sidebar = document.getElementById("adminSidebar");
  const overlay = document.getElementById("adminOverlay");
  const sidebarOpen = document.getElementById("sidebarOpen");
  const sidebarClose = document.getElementById("sidebarClose");

  const auditSearch = document.getElementById("auditSearch");
  const roleFilter = document.getElementById("roleFilter");
  const decisionFilter = document.getElementById("decisionFilter");
  const statusFilter = document.getElementById("statusFilter");
  const sortFilter = document.getElementById("sortFilter");

  const auditTableBody = document.getElementById("auditTableBody");
  const auditMobileList = document.getElementById("auditMobileList");
  const auditEmpty = document.getElementById("auditEmpty");
  const auditResultCount = document.getElementById("auditResultCount");
  const exportAuditButton = document.getElementById("exportAuditButton");

  const totalEvents = document.getElementById("totalEvents");
  const approvalEvents = document.getElementById("approvalEvents");
  const exceptionEvents = document.getElementById("exceptionEvents");
  const adminEvents = document.getElementById("adminEvents");

  const approvedBar = document.getElementById("approvedBar");
  const returnedBar = document.getElementById("returnedBar");
  const rejectedBar = document.getElementById("rejectedBar");
  const approvedBarValue = document.getElementById("approvedBarValue");
  const returnedBarValue = document.getElementById("returnedBarValue");
  const rejectedBarValue = document.getElementById("rejectedBarValue");
  const roleReport = document.getElementById("roleReport");

  const demoEvents = [];

  let events = [];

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

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function normalizeDecision(value) {
    const decision = String(value || "").toLowerCase();

    if (decision === "approved") return "approve";
    if (decision === "returned") return "return";
    if (decision === "rejected") return "reject";

    return decision;
  }

  function normalizeRecord(record, fallbackRole) {
    if (!record || !record.permitId) return null;

    return {
      permitId: record.permitId,
      reviewer: record.reviewer || "Unknown Reviewer",
      role: record.role || fallbackRole || "Unknown",
      decision: normalizeDecision(record.decision),
      comment: record.comment || "No comment recorded.",
      previousStatus: record.previousStatus || "—",
      newStatus: record.newStatus || "—",
      reviewedAt: record.reviewedAt || new Date().toISOString()
    };
  }

  function readArray(key, fallbackRole) {
    const stored = localStorage.getItem(key);
    if (!stored) return [];

    try {
      const parsed = JSON.parse(stored);

      if (!Array.isArray(parsed)) return [];

      return parsed
        .map(function (record) {
          return normalizeRecord(record, fallbackRole);
        })
        .filter(Boolean);
    } catch (error) {
      return [];
    }
  }

  function readSingle(key, fallbackRole) {
    const stored = localStorage.getItem(key);
    if (!stored) return [];

    try {
      const parsed = JSON.parse(stored);
      const record = normalizeRecord(parsed, fallbackRole);

      return record ? [record] : [];
    } catch (error) {
      return [];
    }
  }

  function eventKey(event) {
    return [
      event.permitId,
      event.role,
      event.decision,
      event.newStatus,
      event.reviewedAt
    ].join("|");
  }

  // Lifecycle actions recorded on the permit itself: activation, closure, cancellation and HSE resume decisions.
  function lifecycleEvents() {
    const out = [];
    let permits = [];
    try { permits = window.SafePermitData ? window.SafePermitData.readPermits() : []; } catch (error) { return out; }
    permits.forEach(function (permit) {
      (Array.isArray(permit.auditTrail) ? permit.auditTrail : []).forEach(function (entry) {
        if (!entry) return;
        const base = { permitId: permit.id, reviewedAt: entry.at, previousStatus: entry.from || "—", newStatus: entry.to || "—" };
        if (entry.type === "PERMIT_ACTIVATED") out.push({ ...base, reviewer: entry.actor || "Unknown Reviewer", role: "Admin", decision: "activate", comment: entry.reason || "Permit activated for the authorized work window." });
        else if (entry.type === "PERMIT_CLOSED") out.push({ ...base, reviewer: entry.actor || "Unknown Reviewer", role: "Admin", decision: "close", comment: entry.reason || "Permit closure recorded by Admin." });
        else if (entry.type === "PERMIT_CANCELLED") out.push({ ...base, reviewer: entry.actor || "Unknown Reviewer", role: "Admin", decision: "cancel", comment: entry.reason || "No reason recorded." });
        else if (entry.type === "RESUME_REVIEW") out.push({ ...base, previousStatus: "Stopped", reviewer: entry.reviewer || "Unknown Reviewer", role: "Safety Officer", decision: entry.action === "approve" ? "approve" : "reject", comment: entry.notes || "No comment recorded." });
      });
    });
    return out.filter(function (event) { return event.reviewedAt && !Number.isNaN(Date.parse(event.reviewedAt)); });
  }

  // Server mode: every event comes from the audit trail the server keeps for each permit, never from this browser. The trail is append-only, so a decision
  // still counts after a resume asks for the review again. The approvals of the permit only add the reviewer's comment, which the trail does not carry.
  const STEP_ROLE = { 1: "Supervisor", 2: "Safety Officer", 3: "Admin" };
  const REVIEW_ACTION = { PERMIT_APPROVE: "approve", PERMIT_RETURN: "return", PERMIT_REJECT: "reject" };
  const RESUME_ACTION = { RESUME_APPROVE: "approve", RESUME_REJECT: "reject" };

  function serverEvents() {
    const out = [];
    const statusText = function (code) { return code ? (window.SafePermitStatusDisplay ? window.SafePermitStatusDisplay.value(code) : code) : "—"; };
    const near = function (a, b) { return Math.abs(Date.parse(a) - Date.parse(b)) < 10000; };
    window.SafePermitData.readPermits().forEach(function (permit) {
      const decisions = [permit].concat(permit.workflowHistory || []).flatMap(function (cycle) {
        return [cycle.supervisorDecision, cycle.safetyDecision, cycle.adminDecision].filter(Boolean);
      });
      (permit.auditTrail || []).forEach(function (entry) {
        const event = { permitId: permit.id, reviewer: entry.actor || "Unknown Reviewer", reviewedAt: entry.at, previousStatus: statusText(entry.from), newStatus: statusText(entry.to) };
        if (REVIEW_ACTION[entry.type]) {
          const role = STEP_ROLE[entry.step] || "Unknown", decision = REVIEW_ACTION[entry.type];
          const kept = decisions.find(function (item) { return item.role === role && item.decision === decision && near(item.reviewedAt, entry.at); });
          out.push({ ...event, role: role, decision: decision, comment: (kept && kept.comment) || "No comment recorded." });
        } else if (RESUME_ACTION[entry.type]) {
          const review = permit.resumeReview;
          out.push({ ...event, role: "Safety Officer", decision: RESUME_ACTION[entry.type], comment: (review && near(review.at, entry.at) && review.notes) || "No comment recorded." });
        } else if (entry.type === "PERMIT_ACTIVATED") {
          out.push({ ...event, role: "Admin", decision: "activate", previousStatus: "Approved", newStatus: "Active", comment: "Permit activated for the authorized work window." });
        } else if (entry.type === "PERMIT_CLOSED" || entry.type === "PERMIT_CLOSED_WITHOUT_REPORT") {
          out.push({ ...event, role: "Admin", decision: "close", newStatus: "Closed", comment: permit.closureNote || "Permit closure recorded by Admin." });
        } else if (entry.type === "PERMIT_CANCELLED") {
          out.push({ ...event, role: "Admin", decision: "cancel", newStatus: "Cancelled", comment: entry.reason || "No reason recorded." });
        }
      });
    });
    return out;
  }

  function loadEvents() {
    if (window.SafePermitServerApi) { events = serverEvents(); return; }
    // Sample audit events are only for the signed-out demo; a signed-in account sees only its recorded history.
    const samples = !window.SafePermitAccountData || window.SafePermitAccountData.samplesAllowed();
    const all = samples ? clone(demoEvents) : [];
    all.push.apply(all, lifecycleEvents());

    all.push.apply(
      all,
      readArray("safePermitSupervisorDecisions", "Supervisor")
    );

    all.push.apply(
      all,
      readArray("safePermitSupervisorDecisionHistory", "Supervisor")
    );

    all.push.apply(
      all,
      readArray("safePermitSafetyDecisionHistory", "Safety Officer")
    );

    all.push.apply(
      all,
      readArray("safePermitAdminDecisionHistory", "Admin")
    );

    all.push.apply(
      all,
      readSingle("safePermitSupervisorDecision", "Supervisor")
    );

    all.push.apply(
      all,
      readSingle("safePermitSafetyDecision", "Safety Officer")
    );

    all.push.apply(
      all,
      readSingle("safePermitAdminDecision", "Admin")
    );

    const unique = new Map();

    all.forEach(function (event) {
      if (!event || !event.permitId) return;
      unique.set(eventKey(event), event);
    });

    events = Array.from(unique.values());
  }

  function decisionLabel(decision) {
    if (decision === "approve") return "Approved";
    if (decision === "return") return "Returned";
    if (decision === "reject") return "Rejected";
    if (decision === "activate") return "Activated";
    if (decision === "close") return "Closed";
    if (decision === "cancel") return "Cancelled";
    return "Updated";
  }

  function roleClass(role) {
    return String(role || "")
      .toLowerCase()
      .replace(/\s+/g, "-");
  }

  function formatDate(value) {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return { date: "Unknown date", time: "—" };
    }

    return {
      date: date.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric"
      }),
      time: date.toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit"
      })
    };
  }

  function searchableText(event) {
    return (
      event.permitId + " " +
      event.reviewer + " " +
      event.role + " " +
      event.decision + " " +
      event.comment + " " +
      event.previousStatus + " " +
      event.newStatus
    ).toLowerCase();
  }

  function getFilteredEvents() {
    const term = auditSearch.value.trim().toLowerCase();
    const role = roleFilter.value;
    const decision = decisionFilter.value;
    const status = statusFilter.value;

    const filtered = events.filter(function (event) {
      const matchesSearch =
        term === "" ||
        searchableText(event).includes(term);

      const matchesRole =
        role === "all" ||
        event.role === role;

      const matchesDecision =
        decision === "all" ||
        event.decision === decision;

      const matchesStatus =
        status === "all" ||
        event.newStatus === status;

      return (
        matchesSearch &&
        matchesRole &&
        matchesDecision &&
        matchesStatus
      );
    });

    return filtered.sort(function (a, b) {
      if (sortFilter.value === "oldest") {
        return new Date(a.reviewedAt).getTime() - new Date(b.reviewedAt).getTime();
      }

      if (sortFilter.value === "permit") {
        return a.permitId.localeCompare(b.permitId);
      }

      return new Date(b.reviewedAt).getTime() - new Date(a.reviewedAt).getTime();
    });
  }

  function appendCell(row, child) {
    const cell = document.createElement("td");

    if (typeof child === "string") {
      cell.textContent = child;
    } else {
      cell.appendChild(child);
    }

    row.appendChild(cell);
  }

  function buildAuditRow(event) {
    const row = document.createElement("tr");
    const time = formatDate(event.reviewedAt);

    const timeWrap = document.createElement("div");
    timeWrap.className = "admin-audit-time";

    const dateStrong = document.createElement("strong");
    dateStrong.textContent = time.date;

    const timeSpan = document.createElement("span");
    timeSpan.textContent = time.time;

    timeWrap.appendChild(dateStrong);
    timeWrap.appendChild(timeSpan);
    appendCell(row, timeWrap);

    appendCell(row, event.permitId);

    const user = document.createElement("div");
    user.className = "admin-audit-user";

    const userStrong = document.createElement("strong");
    userStrong.textContent = event.reviewer;

    const userSpan = document.createElement("span");
    userSpan.textContent = "Human reviewer";

    user.appendChild(userStrong);
    user.appendChild(userSpan);
    appendCell(row, user);

    const role = document.createElement("span");
    role.className =
      "admin-audit-role admin-audit-role--" + roleClass(event.role);
    role.textContent = event.role;
    appendCell(row, role);

    const decision = document.createElement("span");
    decision.className =
      "admin-audit-decision admin-audit-decision--" + event.decision;
    decision.textContent = decisionLabel(event.decision);
    appendCell(row, decision);

    const transition = document.createElement("div");
    transition.className = "admin-audit-transition";

    const from = document.createElement("span");
    from.textContent = event.previousStatus;

    const to = document.createElement("strong");
    to.textContent = "→ " + event.newStatus;

    transition.appendChild(from);
    transition.appendChild(to);
    appendCell(row, transition);

    const comment = document.createElement("div");
    comment.className = "admin-audit-comment";
    comment.textContent = event.comment;
    appendCell(row, comment);

    return row;
  }

  function buildMobileCard(event) {
    const card = document.createElement("article");
    card.className = "admin-audit-mobile-card";

    const time = formatDate(event.reviewedAt);

    const top = document.createElement("div");
    top.className = "admin-audit-mobile-card__top";

    const title = document.createElement("div");
    const strong = document.createElement("strong");
    strong.textContent = event.permitId + " · " + event.reviewer;

    const span = document.createElement("span");
    span.textContent = time.date + " · " + time.time;

    title.appendChild(strong);
    title.appendChild(span);

    const decision = document.createElement("span");
    decision.className =
      "admin-audit-decision admin-audit-decision--" + event.decision;
    decision.textContent = decisionLabel(event.decision);

    top.appendChild(title);
    top.appendChild(decision);

    const meta = document.createElement("div");
    meta.className = "admin-audit-mobile-card__meta";

    const role = document.createElement("span");
    role.className =
      "admin-audit-role admin-audit-role--" + roleClass(event.role);
    role.textContent = event.role;

    meta.appendChild(role);

    const transition = document.createElement("div");
    transition.className = "admin-audit-mobile-card__transition";
    transition.textContent =
      event.previousStatus + " → " + event.newStatus;

    const comment = document.createElement("div");
    comment.className = "admin-audit-mobile-card__comment";
    comment.textContent = event.comment;

    card.appendChild(top);
    card.appendChild(meta);
    card.appendChild(transition);
    card.appendChild(comment);

    return card;
  }

  // One bounded page of events is shown at a time; the filters, the summary figures and Export CSV cover every matching event (client-pager.js).
  const PAGE_SIZE = 50;
  const pager = window.SafePermitPager ? window.SafePermitPager.mount({ host: auditEmpty.parentElement, after: auditEmpty, size: PAGE_SIZE, nounEn: "events", scrollTo: auditTableBody.closest("table") || auditTableBody, onPage: function () { renderAudit(getFilteredEvents()); } }) : null;
  function renderAudit(all) {
    auditTableBody.innerHTML = "";
    auditMobileList.innerHTML = "";
    if (pager) pager.sync([auditSearch.value, roleFilter.value, decisionFilter.value, statusFilter.value, sortFilter.value].join("|"));
    const slice = pager ? pager.update(all.length) : { start: 0, end: all.length };
    const list = all.slice(slice.start, slice.end);

    list.forEach(function (event) {
      auditTableBody.appendChild(buildAuditRow(event));
      auditMobileList.appendChild(buildMobileCard(event));
    });

    auditEmpty.hidden = all.length !== 0;

    auditResultCount.textContent =
      all.length === 1
        ? "1 event"
        : all.length + " events";
  }

  function updateReports() {
    const approvals = events.filter(function (event) {
      return event.decision === "approve";
    }).length;

    const returned = events.filter(function (event) {
      return event.decision === "return";
    }).length;

    const rejected = events.filter(function (event) {
      return event.decision === "reject";
    }).length;

    const exceptions = returned + rejected;

    // "Final-stage decisions": the Admin's own review decisions. Activation, closure and cancellation are listed below but are not approvals or refusals.
    const isReview = function (event) { return ["approve", "return", "reject"].includes(event.decision); };
    const adminCount = events.filter(function (event) {
      return event.role === "Admin" && isReview(event);
    }).length;

    totalEvents.textContent = events.length;
    approvalEvents.textContent = approvals;
    exceptionEvents.textContent = exceptions;
    adminEvents.textContent = adminCount;

    approvedBarValue.textContent = approvals;
    returnedBarValue.textContent = returned;
    rejectedBarValue.textContent = rejected;

    const maxValue = Math.max(approvals, returned, rejected, 1);

    approvedBar.style.width = (approvals / maxValue * 100) + "%";
    returnedBar.style.width = (returned / maxValue * 100) + "%";
    rejectedBar.style.width = (rejected / maxValue * 100) + "%";

    const roles = [
      "Supervisor",
      "Safety Officer",
      "Admin"
    ];

    roleReport.innerHTML = "";

    roles.forEach(function (roleName) {
      const roleEvents = events.filter(function (event) {
        return event.role === roleName;
      });

      const approvalsForRole = roleEvents.filter(function (event) {
        return event.decision === "approve";
      }).length;

      const row = document.createElement("div");
      row.className = "admin-role-report__row";

      const text = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = roleName;

      const detail = document.createElement("span");
      detail.textContent =
        approvalsForRole +
        " approvals · " +
        (roleEvents.filter(isReview).length - approvalsForRole) +
        " exceptions";

      text.appendChild(title);
      text.appendChild(detail);

      const count = document.createElement("span");
      count.className = "admin-role-count";
      count.textContent = roleEvents.length;

      row.appendChild(text);
      row.appendChild(count);
      roleReport.appendChild(row);
    });
  }

  function applyFilters() {
    renderAudit(getFilteredEvents());
  }

  function csvValue(value) {
    // CSV injection: a cell that starts with = + - @ tab or CR (also after spaces) would be run as a formula by a spreadsheet, so it is made text.
    var text = String(value || "");
    if (/^\s*[=+\-@]|^[\t\r]/.test(text)) text = "'" + text;
    return '"' + text.replace(/"/g, '""') + '"';
  }

  function exportCsv() {
    const rows = getFilteredEvents();

    const headers = [
      "Date & Time",
      "Permit ID",
      "Reviewer",
      "Role",
      "Decision",
      "Previous Status",
      "New Status",
      "Comment"
    ];

    const lines = [
      headers.map(csvValue).join(",")
    ];

    rows.forEach(function (event) {
      lines.push(
        [
          event.reviewedAt,
          event.permitId,
          event.reviewer,
          event.role,
          decisionLabel(event.decision),
          event.previousStatus,
          event.newStatus,
          event.comment
        ].map(csvValue).join(",")
      );
    });

    const blob = new Blob(
      [lines.join("\n")],
      { type: "text/csv;charset=utf-8" }
    );

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "safepermit-audit-report.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();

    URL.revokeObjectURL(url);
  }

  auditSearch.addEventListener("input", applyFilters);
  roleFilter.addEventListener("change", applyFilters);
  decisionFilter.addEventListener("change", applyFilters);
  statusFilter.addEventListener("change", applyFilters);
  sortFilter.addEventListener("change", applyFilters);
  exportAuditButton.addEventListener("click", exportCsv);

  function show() {
    loadEvents();
    updateReports();
    applyFilters();
  }

  show();
  // After a failed read, Retry (or a later read) brings the records; the figures follow them.
  if (window.SafePermitServerApi) window.addEventListener("safepermit:permits-updated", show);
})();
