/* Skip link: the first Tab stop of every page that has a main landmark. It is visible only while focused, speaks the page language, moves focus to
   <main> without changing the address (several pages use the hash for their own views), and is not added where a page already has its own
   (.sc-skip) or has no main landmark. It authorizes and changes nothing. */
(function (root) {
  "use strict";
  var doc = root.document;
  if (!doc || root.__spSkipLink) return;
  root.__spSkipLink = true;
  var script = doc.currentScript, src = script && script.src;
  if (src) {
    var link = doc.createElement("link");
    link.rel = "stylesheet"; link.href = new URL("../css/skip-link.css", src).href;
    doc.head.appendChild(link);
  }
  function text() { return /^ar/i.test(doc.documentElement.lang || "") ? "تخطَّ إلى المحتوى الرئيسي" : "Skip to main content"; }
  function install() {
    if (doc.querySelector(".sc-skip, .sp-skip-link")) return;
    var main = doc.querySelector("main, [role=\"main\"]");
    if (!main || !doc.body) return;
    if (!main.id) main.id = "sp-main-content";
    if (!main.hasAttribute("tabindex")) main.setAttribute("tabindex", "-1");
    var a = doc.createElement("a");
    a.className = "sp-skip-link"; a.href = "#" + main.id; a.setAttribute("data-i18n-ignore", ""); a.textContent = text();
    a.addEventListener("click", function (event) {
      event.preventDefault();
      main.focus();
      if (main.scrollIntoView) main.scrollIntoView({ block: "start" });
    });
    doc.body.insertBefore(a, doc.body.firstChild);
    var refresh = function () { var t = text(); if (a.textContent !== t) a.textContent = t; };
    doc.addEventListener("safepermit:languagechange", refresh);
    if (root.MutationObserver) new MutationObserver(refresh).observe(doc.documentElement, { attributes: true, attributeFilter: ["lang"] });
  }
  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", install); else install();
})(window);
