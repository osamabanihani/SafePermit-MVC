/*
 * SafePermit role navigation: the single source for every role sidebar.
 * Visibility is NOT authorization. Every route stays subject to the workflow
 * rules in data-adapter.js / safety-workflow.js and, in production, a backend.
 *
 * Item fields: id, en/ar label, route (relative to the project root),
 * match (extra path prefixes that mark the item active), icon, badge,
 * find (other names Quick Find accepts for the item), views (sections that share
 * the item: buttons at the top of their pages, each with its own route; the first
 * one is where the item leads).
 */
(function (root) {
  "use strict";

  const CC = "safety/risk-command-center/";
  const groups = {
    overview: ["Overview", "نظرة عامة"],
    permits: ["Permit lists", "قوائم التصاريح"],
    work: ["My work", "عملي"],
    review: ["Permit review", "مراجعة التصاريح"],
    team: ["Team & work", "الفريق والعمل"],
    permitSafety: ["Permit safety", "سلامة التصاريح"],
    control: ["Risk & control", "المخاطر والتحكم"],
    incidents: ["Incidents & compliance", "الحوادث والامتثال"],
    management: ["Permit management", "إدارة التصاريح"],
    organization: ["Organization", "المؤسسة"],
    audit: ["Reports & audit", "التقارير والتدقيق"],
    account: ["Account", "الحساب"],
    system: ["System", "النظام"]
  };

  const roles = Object.freeze({
    worker: { en: "Worker workspace", ar: "مساحة العامل", items: [
      { id: "dashboard", group: "overview", en: "Dashboard", ar: "لوحة التحكم", route: "worker/dashboard/", icon: "dashboard" },
      { id: "create", group: "permits", en: "Work assignments", ar: "تكليفات العمل", route: "worker/tasks/", match: ["worker/create-permit/", "worker/tasks/"], icon: "create" },
      // The other permit states are buttons in this page, and tracking opens from a permit there.
      { id: "permits", group: "permits", en: "My permits", ar: "تصاريحي", route: "worker/permits/", match: ["worker/permit-details/", "worker/approval-tracking/"], icon: "permits",
        find: ["All my permits", "Drafts", "Needs correction", "Awaiting activation", "Stopped work", "Rejected", "Approval tracking", "كل تصاريحي", "المسودات", "مطلوب تصحيح", "بانتظار التفعيل", "أعمال تم إيقافها", "المرفوضة", "تتبع الموافقات"] },
      { id: "active", group: "work", en: "Active work", ar: "العمل النشط", route: "worker/permits/?status=active", icon: "active" },
      { id: "guidance", group: "work", en: "Safety guidance", ar: "إرشادات السلامة", route: "worker/safety-guidance/", icon: "helmet" },
      { id: "notifications", group: "account", en: "Notifications", ar: "الإشعارات", route: "worker/notifications/", icon: "notifications", badge: { id: "sidebarUnreadBadge" } },
      { id: "ai", group: "account", en: "Review help", ar: "مساعدة المراجعة", route: "worker/dashboard/#ai-assistant-entry", icon: "ai", ai: true },
      { id: "profile", group: "account", en: "Profile", ar: "الملف الشخصي", route: "worker/profile/", icon: "profile" }
    ] },
    supervisor: { en: "Supervisor workspace", ar: "مساحة المشرف", items: [
      { id: "dashboard", group: "overview", en: "Dashboard", ar: "لوحة التحكم", route: "supervisor/dashboard/", icon: "dashboard" },
      { id: "pending", group: "review", en: "Pending reviews", ar: "مراجعات معلّقة", route: "supervisor/review-queue/", match: ["supervisor/review-permit/"], icon: "review", badge: { id: "queueBadge", review: "supervisor" } },
      { id: "reviewed", group: "review", en: "Reviewed permits", ar: "تصاريح تمت مراجعتها", route: "supervisor/history/", icon: "history" },
      { id: "returned", group: "review", en: "Returned permits", ar: "تصاريح مُعادة", route: "supervisor/history/?status=returned", icon: "returned" },
      { id: "assignments", group: "team", en: "Work assignments", ar: "تكليفات العمل", route: "supervisor/assignments/", icon: "create" },
      { id: "completion", group: "team", en: "Final report review", ar: "مراجعة تقارير الإنجاز", route: "supervisor/assignments/?view=reports", icon: "reports" },
      { id: "supervision", group: "team", en: "Active supervision", ar: "الإشراف النشط", route: "supervisor/active-supervision/", match: ["supervisor/permit-details/"], icon: "active" },
      { id: "notifications", group: "account", en: "Notifications", ar: "الإشعارات", route: "supervisor/notifications/", icon: "notifications", badge: { id: "sidebarUnreadBadge" } },
      { id: "ai", group: "account", en: "Review help", ar: "مساعدة المراجعة", route: "supervisor/dashboard/#ai-assistant-entry", icon: "ai", ai: true },
      { id: "profile", group: "account", en: "Profile", ar: "الملف الشخصي", route: "supervisor/profile/", icon: "profile" }
    ] },
    safety: { en: "Safety workspace", ar: "مساحة السلامة", items: [
      { id: "dashboard", group: "overview", en: "Safety dashboard", ar: "لوحة السلامة", route: "safety/dashboard/", icon: "dashboard" },
      { id: "pending", group: "permitSafety", en: "Pending safety reviews", ar: "مراجعات سلامة معلّقة", route: "safety/review-queue/", match: ["safety/review-permit/", "safety/permit-details/", "safety/risk-overview/"], icon: "review", badge: { id: "queueBadge", review: "safety" } },
      { id: "history", group: "permitSafety", en: "Review history", ar: "سجل المراجعات", route: "safety/history/", icon: "history" },
      { id: "gates", group: "permitSafety", en: "Safety checks", ar: "فحوص السلامة", route: CC + "#gates", icon: "approval", views: [
        { id: "gates", en: "Permit safety gates", ar: "بوابات سلامة التصاريح", route: CC + "#gates", icon: "approval" },
        { id: "isolations", en: "Digital LOTO", ar: "LOTO الرقمي", route: CC + "#isolations", icon: "loto" },
        { id: "passports", en: "Safety passports", ar: "جوازات السلامة", route: CC + "#passports", icon: "users" },
        { id: "conflicts", en: "SIMOPS conflicts", ar: "تعارضات SIMOPS", route: CC + "#conflicts", icon: "inspection" }
      ] },
      { id: "risks", group: "control", en: "Risks", ar: "المخاطر", route: CC + "#risks", icon: "risk", views: [
        { id: "risks", en: "Risk register", ar: "سجل المخاطر", route: CC + "#risks", icon: "risk" },
        { id: "zones", en: "Zone risks", ar: "مخاطر المناطق", route: CC + "#zones", icon: "sites", find: ["Live risk map", "خريطة المخاطر"] },
        { id: "indicators", en: "Risk indicators", ar: "مؤشرات المخاطر", route: CC + "#indicators", icon: "reports", find: ["Risk intelligence", "تحليلات المخاطر"] }
      ] },
      { id: "stopworks", group: "control", en: "Stop & resume", ar: "الإيقاف والاستئناف", route: CC + "#stopworks", match: ["safety/controlled-resume/"], icon: "lock", views: [
        { id: "stopworks", en: "Stop-Work center", ar: "مركز إيقاف العمل", route: CC + "#stopworks", icon: "lock" },
        { id: "resume", en: "Controlled resume", ar: "الاستئناف المنضبط", route: "safety/controlled-resume/", icon: "play" }
      ] },
      { id: "incidents", group: "incidents", en: "Incidents & actions", ar: "الحوادث والإجراءات", route: CC + "#incidents", icon: "info", views: [
        { id: "incidents", en: "Incidents & near misses", ar: "الحوادث وشبه الحوادث", route: CC + "#incidents", icon: "info" },
        { id: "actions", en: "Compliance & actions", ar: "الامتثال والإجراءات", route: CC + "#actions", icon: "approval" }
      ] },
      { id: "notifications", group: "account", en: "Notifications", ar: "الإشعارات", route: "safety/notifications/", icon: "notifications", badge: { id: "sidebarUnreadBadge" } },
      { id: "ai", group: "account", en: "Review help", ar: "مساعدة المراجعة", route: "safety/dashboard/#ai-assistant-entry", icon: "ai", ai: true },
      { id: "profile", group: "account", en: "Profile", ar: "الملف الشخصي", route: "safety/profile/", icon: "profile" }
    ] },
    admin: { en: "Admin workspace", ar: "مساحة الإدارة", items: [
      { id: "dashboard", group: "overview", en: "Admin dashboard", ar: "لوحة الإدارة", route: "admin/dashboard/", icon: "dashboard" },
      { id: "pending", group: "management", en: "Pending final approvals", ar: "موافقات نهائية معلّقة", route: "admin/pending-permits/", match: ["admin/review-permit/"], icon: "review", badge: { id: "pendingBadge", review: "admin" } },
      { id: "active", group: "management", en: "Permit control", ar: "التحكم بالتصاريح", route: "admin/active-permits/", icon: "active",
        find: ["Activation checks", "Awaiting activation", "Active permits", "Final reports & closure", "Stopped / on hold", "Expired", "Closed", "Cancelled", "فحوص التفعيل", "بانتظار التفعيل", "التصاريح النشطة", "التقارير النهائية والإغلاق", "موقوفة / معلّقة", "منتهية", "مغلقة", "ملغاة"] },
      { id: "messages", group: "organization", en: "Messages", ar: "الرسائل", route: "admin/messages/", icon: "mail" },
      { id: "users", group: "organization", en: "Users & roles", ar: "المستخدمون والأدوار", route: "admin/users/", icon: "users" },
      { id: "sites", group: "organization", en: "Sites & areas", ar: "المواقع والمناطق", route: "admin/sites-areas/", icon: "sites" },
      { id: "types", group: "organization", en: "Permit types", ar: "أنواع التصاريح", route: "admin/permit-types/", icon: "types" },
      { id: "reports", group: "audit", en: "Reports & audit", ar: "التقارير والتدقيق", route: "admin/reports-audit/", icon: "reports" },
      { id: "operational-reports", group: "audit", en: "Operational reports", ar: "التقارير التشغيلية", route: "admin/reports/", icon: "reports" },
      { id: "notifications", group: "system", en: "Notifications", ar: "الإشعارات", route: "admin/notifications/", icon: "notifications" },
      { id: "subscription", group: "system", en: "Subscription & invoices", ar: "الاشتراك والفواتير", route: "admin/subscription/", icon: "reports" },
      { id: "settings", group: "system", en: "Settings", ar: "الإعدادات", route: "admin/settings/", icon: "settings" },
      { id: "ptw-readiness", group: "system", en: "PTW readiness", ar: "جاهزية دورة التصاريح", route: "admin/ptw-readiness/", icon: "settings", unlisted: true },
      { id: "ai", group: "system", en: "Review help", ar: "مساعدة المراجعة", route: "admin/dashboard/#ai-assistant-entry", icon: "ai", ai: true },
      { id: "profile", group: "system", en: "Profile", ar: "الملف الشخصي", route: "admin/profile/", icon: "profile" }
    ] }
  });

  const arabic = () => root.document.documentElement.lang === "ar";
  const clean = path => String(path || "").replace(/index\.html$/, "").replace(/\/$/, "/");
  const address = url => clean(url.pathname) + url.hash;

  // Rebuild a role nav from the config, reusing the page's own link/badge classes.
  function render(nav, role, projectRoot) {
    const config = roles[role];
    if (!nav || !config || nav.hasAttribute("data-sp-nav-rendered")) return;
    const sample = nav.querySelector("a");
    const linkClass = sample ? sample.className.split(/\s+/).filter(c => c && c !== "is-active" && c !== "sp-ai-nav-link").join(" ") : "";
    const badgeSample = nav.querySelector("[class*='badge']");
    const badgeClass = badgeSample ? badgeSample.className.split(/\s+/).filter(c => !/--/.test(c)).join(" ") : "";
    // Page scripts hold references to their own badges (queueBadge, pendingBadge, sidebarUnreadBadge); keep those nodes.
    const owned = {};
    nav.querySelectorAll("[id]").forEach(node => { owned[node.id] = node; });
    nav.textContent = "";
    let lastGroup = "";
    // The server adds the assistant's stylesheet to workspace pages only where the installation has it switched on.
    const assistant = !!root.document.querySelector('link[href="/shared/css/assistant-widget.css"]');
    config.items.forEach(listed => {
      const item = listed.ai && assistant ? { ...listed, en: "Smart assistant", ar: "المساعد الذكي", route: role + "/assistant/" } : listed;
      // An unlisted page is reached by its address; its link appears only while it is the open page.
      if (item.unlisted && !root.location.pathname.includes("/" + item.route)) return;
      if (item.group !== lastGroup) {
        lastGroup = item.group;
        const heading = root.document.createElement("span");
        heading.className = "sp-nav-group";
        heading.setAttribute("role", "presentation");
        heading.setAttribute("data-i18n-ignore", "");
        heading.dataset.spSessionEn = groups[item.group][0];
        heading.dataset.spSessionAr = groups[item.group][1];
        heading.textContent = arabic() ? groups[item.group][1] : groups[item.group][0];
        nav.appendChild(heading);
      }
      const link = root.document.createElement("a");
      link.className = linkClass + (item.ai ? " sp-ai-nav-link" : "");
      link.href = new URL(item.route, projectRoot).href;
      link.dataset.spNavId = item.id;
      link.dataset.spNavGroup = item.group;
      link.dataset.spNavEn = item.en;
      link.dataset.spNavAr = item.ar;
      link.dataset.spNavIcon = item.icon;
      if (item.find) link.dataset.spNavFind = item.find.join("|");
      if (item.views) link.dataset.spNavViews = item.views.map(v => address(new URL(v.route, projectRoot))).join(" ");
      if (item.match) link.dataset.spNavMatch = item.match.map(m => new URL(m, projectRoot).pathname).join(" ");
      link.setAttribute("data-i18n-ignore", "");
      link.appendChild(root.document.createTextNode(arabic() ? item.ar : item.en));
      if (item.badge) {
        // Badges start empty and only ever show a computed count (never a fixed number).
        const badge = owned[item.badge.id] || root.document.createElement("span");
        if (!owned[item.badge.id]) {
          badge.className = badgeClass || "sp-nav-badge";
          badge.id = item.badge.id;
        }
        if (item.badge.review) badge.dataset.spNavReview = item.badge.review;
        link.appendChild(badge);
      }
      nav.appendChild(link);
    });
    nav.setAttribute("data-sp-nav-rendered", "");
    refreshBadges(nav);
  }

  function refreshBadges(scope) {
    const repo = root.SafePermitData && root.SafePermitData.repository;
    if (!repo || typeof repo.listForReview !== "function") return;
    scope.querySelectorAll("[data-sp-nav-review]").forEach(badge => {
      repo.listForReview(badge.dataset.spNavReview).then(items => {
        // A page script may own this badge and set a count first; never overwrite it.
        if (badge.textContent.trim()) return;
        // The safety officer also owes a recommendation on every task whose planned hazards are waiting.
        let waiting = 0;
        if (badge.dataset.spNavReview === "safety" && root.SafePermitAssignments && root.SafePermitAssignments.safetyQueue) {
          try { waiting = root.SafePermitAssignments.safetyQueue().length; } catch (_) { waiting = 0; }
        }
        const total = items.length + waiting;
        badge.textContent = total ? String(total) : "";
      }).catch(() => { badge.textContent = ""; });
    });
  }

  // Match destination filters/hash; extra search or permit context must not lose orientation.
  function activeItem(links, location) {
    const path = clean(location.pathname);
    const linkPath = link => clean(link.pathname);
    const parameters = new URLSearchParams(location.search);
    const matches = link => Array.from(new URLSearchParams(link.search)).every(([key,value]) =>
      key === "status" ? (parameters.get(key) || "").toLowerCase() === value.toLowerCase() : parameters.get(key) === value);
    return links.find(l => (l.dataset.spNavViews || "").split(" ").includes(path + location.hash)) ||
      links.find(l => linkPath(l) === path && matches(l) && l.hash && l.hash === location.hash) ||
      links.find(l => linkPath(l) === path && l.search && matches(l) && !l.hash) ||
      links.find(l => linkPath(l) === path && !l.search && !l.hash) ||
      links.find(l => (l.dataset.spNavMatch || "").split(" ").some(prefix => prefix && location.pathname.indexOf(prefix) === 0)) ||
      null;
  }

  // The open menu item and which of its views is on screen.
  function openView(role, projectRoot, active) {
    const item = active && roles[role] && roles[role].items.find(i => i.id === active.dataset.spNavId);
    const here = address(root.location);
    if (!item || !item.views) return null;
    const at = part => item.views.find(v => address(new URL(v.route, projectRoot)) === part);
    return { item, view: at(here) || at(clean(root.location.pathname)) };
  }

  function pageContent(sidebar) {
    const shell = sidebar.parentElement;
    return shell && Array.from(shell.children).find(node => node !== sidebar && !/overlay/i.test(node.className) && node.tagName !== "SCRIPT");
  }

  // The views of the open item, under the page heading. The links stay the same elements while the
  // section changes, so the keyboard keeps its place, and the permit in the address goes along.
  function renderViews(sidebar, role, projectRoot, active) {
    const content = pageContent(sidebar), heading = content && content.querySelector(".sp-page-head");
    if (!heading) return;
    const open = openView(role, projectRoot, active);
    let strip = content.querySelector(".sp-page-views");
    if (strip && (!open || strip.dataset.spViewsOf !== open.item.id)) { strip.remove(); strip = null; }
    if (!open) return;
    if (!strip) {
      strip = root.document.createElement("nav");
      strip.className = "sp-page-views";
      strip.dataset.spViewsOf = open.item.id;
      strip.setAttribute("data-i18n-ignore", "");
      open.item.views.forEach(() => strip.appendChild(root.document.createElement("a")));
      // The open section is not opened again: on a page with a form that would drop what is typed.
      strip.addEventListener("click", event => {
        const link = event.target.closest("a");
        if (link && link.hasAttribute("aria-current") && !event.ctrlKey && !event.metaKey && !event.shiftKey) event.preventDefault();
      });
      heading.after(strip);
    }
    const ar = arabic(), asked = new URLSearchParams(root.location.search);
    strip.setAttribute("aria-label", ar ? "أقسام " + open.item.ar : open.item.en + " sections");
    open.item.views.forEach((view, index) => {
      const link = strip.children[index];
      let url = new URL(view.route, projectRoot);
      if (clean(url.pathname) === clean(root.location.pathname)) { const hash = url.hash; url = new URL(root.location.href); url.hash = hash; }
      else ["id", "returnTo"].forEach(key => { if (asked.has(key)) url.searchParams.set(key, asked.get(key)); });
      link.href = url.href;
      link.textContent = ar ? view.ar : view.en;
      if (view === open.view) link.setAttribute("aria-current", "page"); else link.removeAttribute("aria-current");
    });
  }

  // Views have no menu item of their own, but Quick Find and saved favorites still open them directly.
  function viewLinks(role, projectRoot) {
    return ((roles[role] || {}).items || []).flatMap(item => item.views || []).map(view => {
      const link = root.document.createElement("a");
      link.href = new URL(view.route, projectRoot).href;
      Object.assign(link.dataset, { spNavId: view.id, spNavEn: view.en, spNavAr: view.ar, spNavIcon: view.icon, spNavFind: (view.find || []).join("|") });
      return link;
    });
  }

  // Breadcrumb: Workspace (dashboard link) › Group › Page. Rendered at the top of the content area.
  function renderBreadcrumb(sidebar, role, projectRoot, active) {
    const config = roles[role], content = pageContent(sidebar);
    if (!config || !content) return;
    let crumb = content.querySelector(":scope > .sp-breadcrumb");
    if (!crumb) {
      crumb = root.document.createElement("nav");
      crumb.className = "sp-breadcrumb";
      crumb.setAttribute("data-i18n-ignore", "");
      content.prepend(crumb);
    }
    const ar = arabic();
    crumb.setAttribute("aria-label", ar ? "مسار التنقل" : "Breadcrumb");
    crumb.textContent = "";
    const list = root.document.createElement("ol");
    const add = (text, href) => {
      const li = root.document.createElement("li");
      if (href) { const a = root.document.createElement("a"); a.href = href; a.textContent = text; li.appendChild(a); }
      else { li.textContent = text; li.setAttribute("aria-current", "page"); }
      list.appendChild(li);
    };
    const dashboard = config.items[0];
    add(ar ? config.ar : config.en, new URL(dashboard.route, projectRoot).href);
    if (active && active.dataset.spNavId !== dashboard.id) {
      const groupLabel = groups[active.dataset.spNavGroup][ar ? 1 : 0];
      const itemLabel = ar ? active.dataset.spNavAr : active.dataset.spNavEn;
      const open = openView(role, projectRoot, active), view = open && open.view;
      if (groupLabel !== itemLabel && !view) { add(groupLabel); list.lastChild.removeAttribute("aria-current"); }
      const exact = clean(active.pathname) === clean(root.location.pathname);
      add(itemLabel, view ? (view === open.item.views[0] ? null : active.href) : exact ? null : active.href);
      if (view) { list.lastChild.removeAttribute("aria-current"); add(ar ? view.ar : view.en); }
      else if (!exact) {
        const title = root.document.querySelector("h1");
        if (title && title.textContent.trim()) add(title.textContent.trim());
      }
    }
    crumb.appendChild(list);
  }

  function localize(scope) {
    const ar = arabic();
    scope.querySelectorAll("[data-sp-nav-en]").forEach(link => {
      const label = link.querySelector(".sp-session-label");
      const target = label || Array.from(link.childNodes).find(n => n.nodeType === 3);
      if (target) target.textContent = ar ? link.dataset.spNavAr : link.dataset.spNavEn;
    });
    scope.querySelectorAll(".sp-nav-group").forEach(h => { h.textContent = ar ? h.dataset.spSessionAr : h.dataset.spSessionEn; });
  }

  // Where a permit record opens for each role (same routes as the role dashboards).
  // Opening a route is not authorization: every page applies its own workflow checks.
  const PERMIT_ROUTE = {
    worker: id => "worker/permit-details/?id=" + id,
    supervisor: (id, status) => (status === "Pending Supervisor Review" ? "supervisor/review-permit/?id=" : "supervisor/permit-details/?id=") + id,
    safety: (id, status) => status === "Pending Safety Review" ? "safety/review-permit/?id=" + id :
      status === "Stopped" ? "safety/controlled-resume/?id=" + id : "safety/permit-details/?id=" + id,
    admin: (id, status) => status === "Pending Admin Approval" ? "admin/review-permit/?id=" + id :
      status === "Approved" ? "admin/active-permits/?status=approved&q=" + id : "admin/review-permit/?id=" + id
  };
  function permitRoute(role, id, status) { return PERMIT_ROUTE[role] ? PERMIT_ROUTE[role](encodeURIComponent(String(id)), String(status || "")) : ""; }
  // Distinct icons for the secondary groups (v13.6).
  const groupIcons = { overview: "dashboard", permits: "permits", work: "helmet", review: "review", team: "users", permitSafety: "approval",
    control: "loto", incidents: "info", management: "tracking", organization: "sites", audit: "history", account: "profile", system: "settings" };

  root.SafePermitNav = Object.freeze({ roles, groups, groupIcons, render, refreshBadges, activeItem, renderBreadcrumb, renderViews, viewLinks, localize, permitRoute });
})(typeof window !== "undefined" ? window : globalThis);
