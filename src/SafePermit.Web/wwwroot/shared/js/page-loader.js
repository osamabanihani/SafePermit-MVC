/* Runs as a classic head script directly after page-loader.css. */
(function () {
  "use strict";
  if (window.SafePermitPageLoader) return;
  const root = document.documentElement;
  const script = document.currentScript;
  const css = document.querySelector("link[data-sp-loader-style]");
  // A failed stylesheet must never leave an unstyled loading message in the page.
  if (!script || !css?.sheet) return;
  const logoURL = new URL("../../assets/images/logo/logo-mark.png", script.src).href;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const events = new AbortController();
  const options = { signal: events.signal };
  let overlay = null, observer = null, reveal = null, shine = null, nameMotion = null;
  let ready = false, leaving = false, removed = false, mounted = false, shellReady = false;
  let loadReady = document.readyState === "complete", fontsReady = false, reason = "loading";
  let timer = 0, exitTimer = 0;
  let resolveDone;
  const done = new Promise(resolve => { resolveDone = resolve; });
  window.SafePermitPageLoader = { done, state: () => ({ ready, leaving, removed, reason }) };

  function remove() {
    if (removed) return;
    removed = true;
    clearTimeout(timer); clearTimeout(exitTimer);
    observer?.disconnect(); events.abort();
    [reveal, shine, nameMotion].forEach(animation => animation?.cancel());
    overlay?.remove(); root.removeAttribute("data-sp-loader");
    resolveDone(reason);
  }
  function fade() {
    if (leaving || removed) return;
    leaving = true;
    root.setAttribute("data-sp-loader", "exiting");
    overlay?.setAttribute("data-sp-loader-exiting", "");
    overlay?.setAttribute("aria-hidden", "true");
    // A timer backs up transitionend when the tab is hidden or transitions are disabled.
    exitTimer = setTimeout(remove, reduced.matches ? 120 : 250);
  }
  function finish(why) {
    if (ready || removed) return;
    ready = true; reason = why;
    if (!mounted || reduced.matches || !reveal || reveal.playState === "finished") { fade(); return; }
    // Complete the current fill within 140ms, rather than enforcing a minimum wait.
    const remaining = Math.max(0, 1100 - Number(reveal.currentTime || 0));
    reveal.playbackRate = Math.max(1, remaining / 140);
    reveal.finished.then(fade, fade);
    exitTimer = setTimeout(fade, 170);
  }
  function check() { if (loadReady && fontsReady && shellReady) finish("page-ready"); }
  function reflect() {
    if (!overlay || removed || reduced.matches || !Element.prototype.animate) return;
    shine = overlay.querySelector(".sp-loader__shine-light").animate(
      [{ transform: "translateX(-85%)" }, { transform: "translateX(85%)" }],
      { duration: ready ? 180 : 480, easing: "ease-in-out", fill: "forwards" }
    );
  }
  function mount() {
    if (mounted || removed || !document.body) return;
    mounted = true; observer?.disconnect();
    overlay = document.createElement("div");
    overlay.className = "sp-loader";
    overlay.setAttribute("data-i18n-ignore", "");
    overlay.setAttribute("role", "status");
    overlay.setAttribute("aria-live", "polite");
    overlay.setAttribute("aria-label", root.lang === "ar" ? "جارٍ تحميل Safety Permit" : "Loading Safety Permit");
    const content = document.createElement("div"); content.className = "sp-loader__content";
    const mark = document.createElement("div"); mark.className = "sp-loader__mark"; mark.setAttribute("aria-hidden", "true");
    mark.style.setProperty("--sp-loader-logo", 'url("' + logoURL + '")');
    const base = new Image(); base.className = "sp-loader__logo sp-loader__logo--base"; base.alt = ""; base.src = logoURL;
    const gold = new Image(); gold.className = "sp-loader__logo sp-loader__logo--fill"; gold.alt = ""; gold.src = logoURL;
    gold.addEventListener("error", () => { reason = "logo-error"; remove(); }, options);
    const reflection = document.createElement("span"); reflection.className = "sp-loader__shine";
    const light = document.createElement("span"); light.className = "sp-loader__shine-light"; reflection.append(light);
    mark.append(base, gold, reflection);
    const name = document.createElement("p"); name.className = "sp-loader__name"; name.textContent = "Safety Permit";
    const dots = document.createElement("div"); dots.className = "sp-loader__dots"; dots.setAttribute("aria-hidden", "true");
    for (let i = 0; i < 3; i++) dots.append(document.createElement("span"));
    content.append(mark, name, dots); overlay.append(content); document.body.append(overlay);
    overlay.addEventListener("transitionend", event => { if (leaving && event.target === overlay && event.propertyName === "opacity") remove(); }, options);
    if (!reduced.matches && Element.prototype.animate) {
      reveal = gold.animate([{ clipPath: "inset(100% 0 0 0)" }, { clipPath: "inset(0% 0 0 0)" }], { duration: 1100, easing: "cubic-bezier(.25,.8,.3,1)", fill: "forwards" });
      reveal.finished.then(reflect, () => {});
      nameMotion = name.animate([{ opacity: 0, transform: "translateY(6px)" }, { opacity: 1, transform: "none" }], { duration: 500, delay: 100, fill: "backwards", easing: "ease-out" });
    } else { gold.style.clipPath = "none"; }
    if (ready) fade();
  }
  // Arm every escape before covering anything. No body scroll/focus/inert state is changed.
  timer = setTimeout(() => finish("maximum-timeout"), 5000);
  try {
    root.setAttribute("data-sp-loader", "active");
    if (document.body) mount();
    else { observer = new MutationObserver(mount); observer.observe(root, { childList: true }); }
    document.addEventListener("DOMContentLoaded", () => {
      mount();
      Promise.resolve(document.fonts?.ready).then(() => { fontsReady = true; check(); }, () => { fontsReady = true; check(); });
      // Role workspaces use their sidebar and never dispatch navbarready.
      // Only pages with a public navbar host need to await that shell event.
      if (!document.getElementById("shared-navbar") || ![...document.scripts].some(item => /\/shared\/js\/shared\.js(?:[?#]|$)/.test(item.src))) shellReady = true;
      check();
    }, { once: true, signal: events.signal });
    window.addEventListener("load", () => { loadReady = true; check(); }, { once: true, signal: events.signal });
    window.addEventListener("safepermit:navbarready", () => { shellReady = true; check(); }, options);
    window.addEventListener("pagehide", () => { reason = "pagehide"; remove(); }, options);
    document.addEventListener("focusin", event => { if (overlay && !overlay.contains(event.target)) finish("keyboard-interaction"); }, options);
    document.addEventListener("keydown", event => { if (event.key === "Escape") finish("keyboard-interaction"); }, options);
    reduced.addEventListener("change", () => {
      if (!reduced.matches) return;
      [reveal, shine, nameMotion].forEach(animation => animation?.finish());
      if (ready) fade();
    }, options);
  } catch (error) { reason = "boot-error"; remove(); }
})();
