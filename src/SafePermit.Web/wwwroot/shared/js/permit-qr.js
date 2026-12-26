/* Read-only reference QR. Never evidence of approval, validity or authorization. */
(function (root) {
  "use strict";
  if (root.SafePermitPermitQR) return;
  const base = new URL("../../", document.currentScript.src);
  const valid = id => /^PTW-[A-Z0-9-]{1,24}$/.test(id);
  const text = (en, ar) => document.documentElement.lang === "ar" ? ar : en;
  let dismiss = null, pending = false;
  const server = /(?:^|;\s*)safepermit_mode=server/.test(document.cookie || "");
  function node(tag, value, cls) {
    const element = document.createElement(tag);
    if (value) element.textContent = value;
    if (cls) element.className = cls;
    element.setAttribute("data-i18n-ignore", "");
    return element;
  }
  function show(raw, trigger) {
    const id = String(raw || "").trim().toUpperCase();
    if (!valid(id)) return false;
    if (dismiss) dismiss();
    if (Array.from(document.querySelectorAll('[role="dialog"][aria-modal="true"]')).some(dialog => dialog.getClientRects().length)) return false;
    const opener = trigger || document.activeElement;
    const cover = node("div", "", "sp-qr-cover");
    cover.id = "sp-qr-dialog";
    const panel = node("section", "", "sp-qr-panel");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-labelledby", "sp-qr-title");
    panel.setAttribute("aria-describedby", "sp-qr-warning");
    const heading = node("h2", text("Reference QR code", "رمز QR مرجعي"));
    heading.id = "sp-qr-title";
    heading.tabIndex = -1;
    const reference = node("bdi", id);
    reference.dir = "ltr";
    const warning = node("p", server ? text(
      "Scan this code to see the live status held by the server. A QR code alone never authorizes work: the result must say Authorized and match the permit in your hands.",
      "امسح الرمز لعرض الحالة الحية لدى الخادم. لا يمنح رمز QR وحده تفويضًا للعمل: يجب أن تكون النتيجة «مفوّض» وأن تطابق التصريح بين يديك.") : text(
      "DEMO · UNVERIFIED. QR does not authorize work or prove permit validity. Do not begin or resume work based on this reference. Verify live status through an authenticated backend before site use.",
      "تجريبي · غير موثّق. لا يمنح رمز QR تفويضًا للعمل ولا يثبت صلاحية التصريح. لا تبدأ العمل أو تستأنفه بناءً على هذا المرجع. تحقّق من الحالة الحالية عبر خادم موثوق قبل الاستخدام في الموقع."), "sp-qr-warning");
    warning.id = "sp-qr-warning";
    panel.append(heading, reference, warning);
    const figure = node("p", server ? text("Loading the signed QR code…", "جارٍ تحميل رمز QR الموقّع…") : text(
      "No QR image is available yet. Use the reference link; QR codes are issued and verified by the server.",
      "لا تتوفر صورة QR بعد. استخدم الرابط المرجعي؛ تُصدر الخوادم رموز QR وتتحقق منها."));
    figure.setAttribute("role", "status");
    panel.append(figure);
    const link = node("a", server ? text("Open verification page (new tab)", "فتح صفحة التحقق (علامة تبويب جديدة)") : text("Open unverified reference (new tab)", "فتح المرجع غير الموثّق (علامة تبويب جديدة)"));
    link.href = new URL("permit-verify/?id=" + encodeURIComponent(id), base).href;
    if (server) {
      link.hidden = true;
      const record = root.SafePermitData && root.SafePermitData.getPermit ? root.SafePermitData.getPermit(id) : null;
      const serverId = record && record.serverId;
      (async () => {
        try {
          if (!serverId) throw new Error("unknown");
          const response = await fetch(new URL("api/permits/" + encodeURIComponent(serverId) + "/qr", base), { credentials: "same-origin", headers: { Accept: "application/json" } });
          if (!response.ok) throw new Error(String(response.status));
          const data = await response.json();
          if (!dismiss || typeof data.svg !== "string" || !/^<svg/.test(data.svg) || typeof data.url !== "string" || !/^https?:\/\//.test(data.url)) throw new Error("bad");
          const image = document.createElement("img");
          image.alt = text("QR code for permit ", "رمز QR للتصريح ") + id;
          image.width = 220; image.height = 220;
          image.addEventListener('error', () => {
            if (!figure.isConnected) return;
            figure.textContent = text('QR image unavailable. Use the signed verification link to check the current permit standing.', 'صورة QR غير متاحة. استخدم رابط التحقق الموقّع لفحص حالة التصريح الحالية.');
          });
          image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(data.svg);
          image.style.background = "#fff"; image.style.padding = "8px"; image.style.borderRadius = "8px";
          figure.replaceChildren(image);
          link.href = data.url; link.hidden = false;
        } catch (_) {
          figure.textContent = text("The QR code could not be loaded. Nothing was issued. Try again.", "تعذّر تحميل رمز QR. لم يُصدر أي رمز. حاول مجددًا.");
        }
      })();
    }
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    const close = node("button", text("Close", "إغلاق"), "sp-btn sp-btn--secondary");
    close.type = "button";
    panel.append(link, close);
    cover.append(panel);
    const background = Array.from(document.body.children).filter(el => !el.matches("script,style,link"))
      .map(el => [el, el.inert]);
    const overflow = document.body.style.overflow;
    background.forEach(([el]) => { el.inert = true; });
    document.body.append(cover);
    document.body.style.overflow = "hidden";
    function key(event) {
      if (event.key === "Escape") { event.preventDefault(); event.stopImmediatePropagation(); dismiss(); }
      if (event.key === "Tab") {
        if (document.activeElement !== link && document.activeElement !== close) { event.preventDefault(); (event.shiftKey ? close : link).focus(); }
        else if (event.shiftKey && document.activeElement === link) { event.preventDefault(); close.focus(); }
        else if (!event.shiftKey && document.activeElement === close) { event.preventDefault(); link.focus(); }
      }
    }
    function focus(event) { if (!panel.contains(event.target)) heading.focus({ preventScroll: true }); }
    dismiss = function () {
      document.removeEventListener("keydown", key, true);
      document.removeEventListener("focusin", focus);
      cover.remove();
      background.forEach(([el, inert]) => { el.inert = inert; });
      document.body.style.overflow = overflow;
      dismiss = null;
      const replacement = Array.from(document.querySelectorAll('.sp-qr-entry')).find(button => button.dataset.permitId === id && button.getClientRects().length);
      const fallback = document.querySelector('#permitSearch,#queueSearch,#historySearch,#activeSearch,#riskSearch') || document.querySelector('main h1');
      const target = opener && opener.isConnected && opener.getClientRects().length ? opener : replacement || fallback;
      if (target) {
        if (target.matches('h1')) target.tabIndex = -1;
        target.focus({ preventScroll: true });
      }
    };
    close.addEventListener("click", () => dismiss());
    cover.addEventListener("click", event => { if (event.target === cover) dismiss(); });
    document.addEventListener("keydown", key, true);
    document.addEventListener("focusin", focus);
    heading.focus({ preventScroll: true });
    return true;
  }
  function entry(id) {
    const button = node("button", text("QR code (reference)", "رمز QR (مرجعي)"), "sp-qr-entry");
    button.type = "button";
    button.dataset.permitId = id;
    button.setAttribute("aria-label", text("Reference QR code for ", "رمز QR مرجعي للتصريح ") + id);
    button.addEventListener("click", () => show(id, button));
    return button;
  }
  function enhance() {
    pending = false;
    // Existing record links supply identity; no text scraping or default IDs.
    document.querySelectorAll('main a[href]').forEach(link => {
      let url;
      try { url = new URL(link.href, location.href); } catch (_) { return; }
      const id = url.searchParams.get("id") || "";
      if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname) ||
          !/\/(permit-details|review-permit|approval-tracking)\//.test(url.pathname) || !valid(id)) return;
      const row = link.closest("tr,article");
      // A table may keep one button per row; its QR code is then on the record's own page.
      if (!row || row.closest("[data-sp-row-qr=off]") || row.querySelector('.sp-qr-entry')) return;
      // In a table the row's main link and the QR button sit in one tidy block, side by side, sharing one size and shape.
      const cell = link.closest("td") || link.parentElement;
      let box = cell.querySelector(":scope > .sp-row-actions");
      if (!box && cell.tagName === "TD") {
        box = document.createElement("div");
        box.className = "sp-row-actions";
        while (cell.firstChild) box.appendChild(cell.firstChild);
        cell.appendChild(box);
      }
      (box || cell).append(entry(id));
    });
    const id = new URLSearchParams(location.search).get("id") || "";
    if (!valid(id) || !/\/(permit-details|review-permit|approval-tracking)\//.test(location.pathname) ||
        document.documentElement.classList.contains("sp-permit-missing")) return;
    let known = false;
    try { known = !!root.SafePermitData?.getPermit(id); } catch (_) {}
    if (!known && !document.querySelector('.sp-permit-state--demo')) return;
    const title = document.querySelector("main h1");
    if (title && !document.querySelector(".sp-qr-detail-action")) {
      const button = entry(id);
      button.classList.add("sp-qr-detail-action");
      title.parentElement.append(button);
    }
  }
  function schedule() { if (!pending) { pending = true; requestAnimationFrame(enhance); } }
  function init() {
    enhance();
    new MutationObserver(schedule).observe(document.querySelector("main") || document.body, { childList: true, subtree: true });
    document.addEventListener("safepermit:languagechange", () => {
      const activeId = dismiss ? document.querySelector('.sp-qr-panel bdi')?.textContent : "";
      document.querySelectorAll(".sp-qr-entry").forEach(button => {
        const replacement = entry(button.dataset.permitId);
        if (button.classList.contains("sp-qr-detail-action")) replacement.classList.add("sp-qr-detail-action");
        button.replaceWith(replacement);
      });
      if (activeId) {
        const trigger = Array.from(document.querySelectorAll('.sp-qr-entry')).find(button => button.dataset.permitId === activeId && button.getClientRects().length);
        show(activeId, trigger);
      }
    });
  }
  root.SafePermitPermitQR = Object.freeze({ show });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
})(window);
