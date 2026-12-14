/* Operational reports page for the company Admin: sidebar behaviour of the Admin shell and the report viewer (shared/js/reports.js). */
(function () {
  "use strict";
  var lang = function () { return document.documentElement.lang === "ar"; };
  var sidebar = document.getElementById("adminSidebar"), overlay = document.getElementById("adminOverlay"), open = document.getElementById("sidebarOpen"), close = document.getElementById("sidebarClose");
  function toggle(on) { if (!sidebar) return; sidebar.classList.toggle("is-open", on); if (overlay) overlay.classList.toggle("is-visible", on); if (overlay) overlay.classList.toggle("is-open", on); }
  if (open) open.addEventListener("click", function () { toggle(true); });
  if (close) close.addEventListener("click", function () { toggle(false); });
  if (overlay) overlay.addEventListener("click", function () { toggle(false); });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && sidebar && sidebar.classList.contains("is-open")) { toggle(false); if (open) open.focus(); } });

  function texts() {
    document.title = lang() ? "التقارير التشغيلية | SafePermit" : "Operational reports | SafePermit";
    var set = function (id, en, ar) { var n = document.getElementById(id); if (n) n.textContent = lang() ? ar : en; };
    set("reportsKicker", "Administration", "الإدارة");
    set("reportsMobileLabel", "Admin Workspace", "مساحة الإدارة");
    set("reportsHeading", "Operational reports", "التقارير التشغيلية");
    set("reportsIntro", "Permits, tasks, safety and the audit trail for this company, with filters and CSV export. Exports are recorded in the audit trail.", "التصاريح والمهام والسلامة وسجل التدقيق لهذه الشركة، مع فلاتر وتصدير CSV. تُسجَّل عمليات التصدير في سجل التدقيق.");
  }
  texts();
  document.addEventListener("safepermit:languagechange", texts);
  window.SafePermitReports.mount({ scope: "admin", host: document.getElementById("reportsHost") });
})();
