/* Client pager: shows one bounded page of a list that is already loaded in the page. Counts, search and filters stay computed over the WHOLE list by the caller;
   this module only keeps the current page number (in the address as ?page=N so refresh and back/forward work), draws Previous / Next with a status line,
   and tells the caller which page to show. It is hidden while the list fits on one page. It changes and authorizes nothing. */
(function (root) {
  "use strict";
  var doc = root.document;
  var script = doc.currentScript;
  if (script && script.src) {
    var css = doc.createElement("link");
    css.rel = "stylesheet"; css.href = new URL("../css/client-pager.css", script.src).href;
    doc.head.appendChild(css);
  }
  var isArabic = function () { return /^ar/i.test(doc.documentElement.lang || ""); };
  function readPage() {
    var value = Number(new URLSearchParams(root.location.search).get("page"));
    return Number.isInteger(value) && value >= 1 ? value : 1;
  }
  function writePage(page, push) {
    var url = new URL(root.location.href);
    if (page > 1) url.searchParams.set("page", String(page)); else url.searchParams.delete("page");
    if (url.href === root.location.href) return;
    root.history[push ? "pushState" : "replaceState"](null, "", url.href);
  }
  function mount(options) {
    var useUrl = options.url !== false, size = options.size || 50, page = useUrl ? readPage() : Math.max(1, options.page || 1), total = 0, lastPages = 1, lastKey = null;
    var nav = doc.createElement("nav");
    nav.className = "sp-pager"; nav.hidden = true; nav.setAttribute("data-i18n-ignore", "");
    var prev = doc.createElement("button"), next = doc.createElement("button"), status = doc.createElement("p");
    [prev, next].forEach(function (b) { b.type = "button"; b.className = "sp-btn sp-btn--secondary sp-pager__button"; });
    prev.dataset.pager = "prev"; next.dataset.pager = "next";
    status.className = "sp-pager__status"; status.setAttribute("role", "status"); status.setAttribute("aria-live", "polite");
    nav.append(prev, status, next);
    if (options.after) options.after.after(nav); else options.host.append(nav);
    // A pager with url:false keeps its page in memory (several lists on one page, such as the dashboard panels, cannot share one ?page=).
    function write(p, push) { if (useUrl) writePage(p, push); }
    function labels() {
      var ar = isArabic();
      return { prev: ar ? "السابق" : "Previous", next: ar ? "التالي" : "Next", nav: ar ? "التنقل بين الصفحات" : "Page navigation",
        page: function (p, n) { return ar ? "الصفحة " + p + " من " + n : "Page " + p + " of " + n; },
        range: function (a, b, t) { return ar ? "عرض " + a + "–" + b + " من " + t : "Showing " + a + "–" + b + " of " + t + " " + (options.nounEn || ""); } };
    }
    function draw() {
      var l = labels(), pages = Math.max(1, Math.ceil(total / size));
      lastPages = pages;
      var shown = Math.min(page, pages);
      nav.hidden = total <= size;
      nav.setAttribute("aria-label", l.nav);
      prev.textContent = l.prev; next.textContent = l.next;
      prev.setAttribute("aria-disabled", String(shown <= 1)); next.setAttribute("aria-disabled", String(shown >= pages));
      var from = total === 0 ? 0 : (shown - 1) * size + 1, to = Math.min(total, shown * size);
      status.textContent = l.page(shown, pages) + " · " + l.range(from, to, total);
    }
    function go(target, push) {
      var pages = Math.max(1, Math.ceil(total / size));
      target = Math.min(Math.max(1, target), pages);
      if (target === page) return;
      page = target; write(page, push); draw();
      if (options.onPage) options.onPage(page);
      if (push && options.scrollTo && options.scrollTo.scrollIntoView) options.scrollTo.scrollIntoView({ block: "start" });
    }
    prev.addEventListener("click", function () { if (prev.getAttribute("aria-disabled") !== "true") go(page - 1, true); });
    next.addEventListener("click", function () { if (next.getAttribute("aria-disabled") !== "true") go(page + 1, true); });
    if (useUrl) root.addEventListener("popstate", function () {
      var wanted = readPage(), pages = Math.max(1, Math.ceil(total / size)), clamped = Math.min(wanted, pages);
      if (clamped !== page) { page = clamped; draw(); if (options.onPage) options.onPage(page); }
    });
    doc.addEventListener("safepermit:languagechange", draw);
    return {
      element: nav,
      page: function () { return page; },
      /** The caller's list now has `count` items (after search and filters). Returns the slice to show. */
      update: function (count) {
        total = count; var pages = Math.max(1, Math.ceil(total / size));
        // An empty list means the data has not arrived yet (or nothing matches): keep the requested page so a refresh on ?page=2 survives the first draw.
        if (total > 0 && page > pages) { page = pages; write(page, false); }
        draw();
        var shown = Math.min(page, pages);
        return { page: shown, start: (shown - 1) * size, end: Math.min(total, shown * size), size: size, total: total, pages: pages };
      },
      /** The list cannot be shown right now (error, loading, nothing to show): hide the pager but keep the page number. */
      hide: function () { nav.hidden = true; },
      /** A search or filter changed: start again from page 1. */
      reset: function () { if (page !== 1) { page = 1; write(1, false); } },
      /** Call before update() with a string that names the current search, filters and sort: a real change starts again from page 1, while the same key (a restore on back/forward, a refresh) keeps the page. */
      sync: function (key) { if (lastKey !== null && key !== lastKey && page !== 1) { page = 1; write(1, false); } lastKey = key; }
    };
  }
  root.SafePermitPager = Object.freeze({ mount: mount, pageFromUrl: readPage });
})(window);
