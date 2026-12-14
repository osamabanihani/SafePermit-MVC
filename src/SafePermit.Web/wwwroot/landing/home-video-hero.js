/* Native scroll/video presentation only. No account or permit state is modified. */
(function () {
  "use strict";
  const instances = new WeakMap();
  const copy = {
    en: {
      eyebrow: "SMARTER WORKPLACE SAFETY", heading: "Safer Work Starts with the Right Permit.",
      description: "Simplify permit requests, track approvals, and keep your team informed before work begins.",
      primary: "Request a Permit", secondary: "Explore the Process", video: "Industrial safety inspection",
      play: "Play video", pause: "Pause video", unavailable: "Safety inspection preview. Video is currently unavailable.",
      blocked: "Video paused. Select Play video to start."
    },
    ar: {
      eyebrow: "سلامة أذكى في مكان العمل", heading: "العمل الآمن يبدأ بالتصريح المناسب.",
      description: "بسّط طلبات التصاريح، وتابع الموافقات، وأبقِ فريقك على اطلاع قبل بدء العمل.",
      primary: "اطلب تصريحًا", secondary: "استكشف الخطوات", video: "تفتيش سلامة داخل مصنع",
      play: "تشغيل الفيديو", pause: "إيقاف الفيديو", unavailable: "معاينة لتفتيش السلامة. الفيديو غير متاح حاليًا.",
      blocked: "الفيديو متوقف. اختر تشغيل الفيديو للبدء."
    }
  };
  const clamp = value => Math.min(1, Math.max(0, value));

  function init(root) {
    if (!root) return null;
    if (instances.has(root)) return instances.get(root);
    const video = root.querySelector(".sp-hero__video");
    const stage = root.querySelector(".sp-hero__sticky");
    const button = root.querySelector("[data-sp-hero-play]");
    const status = root.querySelector("[data-sp-hero-status]");
    if (!video || !stage || !button || !status) return null;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const short = matchMedia("(max-height: 700px)");
    const listeners = new AbortController();
    const options = { signal: listeners.signal };
    let near = false, visible = false, entered = false, menuOpen = false, suspended = false;
    let userPaused = false, manual = false, pending = false, blocked = false, unavailable = false;
    let frame = 0, entranceStart = null, entranceDone = false, request = 0, destroyed = false;
    let observer = null, sizes = null;
    const text = key => (copy[document.documentElement.lang] || copy.en)[key];
    const saveData = () => !!navigator.connection?.saveData;
    const staticLayout = () => reduced.matches || short.matches;
    const eligible = () => visible && !menuOpen && !suspended && !document.hidden && !userPaused && !unavailable
      && (manual || (!reduced.matches && !saveData() && !blocked));

    function syncText() {
      root.querySelectorAll("[data-sp-hero-text]").forEach(node => { node.textContent = text(node.dataset.spHeroText); });
      root.querySelectorAll("[data-sp-hero-aria]").forEach(node => { node.setAttribute("aria-label", text(node.dataset.spHeroAria)); });
      button.querySelector(".sp-hero__play-label").textContent = text(video.paused ? "play" : "pause");
      button.setAttribute("aria-label", text(video.paused ? "play" : "pause"));
      button.setAttribute("aria-pressed", String(!video.paused));
      button.hidden = unavailable;
      status.hidden = !unavailable && !blocked;
      status.textContent = unavailable ? text("unavailable") : blocked ? text("blocked") : "";
    }
    function pause() {
      request++;
      pending = false;
      video.pause();
    }
    function load() {
      if (video.hasAttribute("src")) return;
      const src = video.dataset.spHeroSrc;
      if (!src) { fail(); return; }
      video.src = src;
      video.load();
    }
    async function play() {
      if (pending || !video.paused || !eligible()) return;
      load();
      if (unavailable) return;
      const current = ++request;
      pending = true;
      try {
        await video.play();
        if (current === request && !eligible()) pause();
      } catch (error) {
        if (current === request && error.name !== "AbortError") { blocked = true; manual = false; syncText(); }
      } finally { if (current === request) pending = false; }
    }
    function reconcile() {
      // Never let the autoplay attribute bypass motion/data-saving preferences.
      video.autoplay = visible && !menuOpen && !suspended && !document.hidden && !reduced.matches && !saveData() && !userPaused && !blocked;
      if (eligible()) play();
      else if (!video.paused || pending) pause();
    }
    function fail() {
      unavailable = true;
      pause();
      root.dataset.videoState = "unavailable";
      syncText();
    }
    function schedule() {
      if (!destroyed && near && !frame && !menuOpen && !suspended && !document.hidden) frame = requestAnimationFrame(render);
    }
    function render(now) {
      frame = 0;
      if (!near || destroyed || menuOpen || suspended || document.hidden) return;
      const rect = root.getBoundingClientRect();
      const bar = document.querySelector("#shared-navbar .sp-navbar__inner");
      const header = Math.max(0, Math.min(160, bar?.getBoundingClientRect().bottom || 88));
      root.style.setProperty("--sp-hero-header", header + "px");
      root.dataset.spHeroStatic = String(staticLayout());
      const travel = Math.max(1, root.offsetHeight - stage.offsetHeight);
      const progress = clamp((header - rect.top) / travel);
      const reveal = clamp(progress / .8);
      const eased = reveal * reveal * (3 - 2 * reveal);
      visible = rect.top < innerHeight && rect.bottom > header;
      if (visible && !entered) { entered = true; entranceStart = now; }
      const entrance = entranceDone || reduced.matches ? 1 : entered ? clamp((now - entranceStart) / 650) : 0;
      if (entrance === 1) entranceDone = true;
      const cta = entered ? clamp(entrance * 1.5 - .15) : 0;
      const values = {
        "--sp-hero-progress": progress.toFixed(5), "--sp-hero-inset": (45 * (1 - eased)).toFixed(3) + "%",
        "--sp-hero-round": (1000 + (16 - 1000) * eased).toFixed(2) + "px",
        "--sp-hero-scale": (.7 + .3 * eased).toFixed(5), "--sp-hero-entrance": entrance.toFixed(4),
        "--sp-hero-blur": (5 * (1 - entrance)).toFixed(2) + "px", "--sp-hero-text-y": (-20 * progress).toFixed(2) + "px",
        "--sp-hero-cta-opacity": cta.toFixed(4), "--sp-hero-cta-y": (12 * (1 - cta)).toFixed(2) + "px"
      };
      Object.entries(values).forEach(([name, value]) => root.style.setProperty(name, value));
      reconcile();
      if (entered && !entranceDone && !reduced.matches) schedule();
    }

    video.muted = true;
    video.autoplay = false;
    button.hidden = false;
    root.dataset.spHeroReady = "true";
    root.dataset.spHeroStatic = String(staticLayout());
    root.dataset.videoState = "poster";
    button.addEventListener("click", () => {
      if (!video.paused || pending) { userPaused = true; manual = false; pause(); }
      else { userPaused = false; manual = true; blocked = false; syncText(); reconcile(); }
    }, options);
    video.addEventListener("playing", () => {
      if (!eligible()) { pause(); return; }
      root.dataset.videoState = "playing"; blocked = false; syncText();
    }, options);
    video.addEventListener("pause", () => {
      if (!unavailable && root.dataset.videoState === "playing") root.dataset.videoState = "paused";
      syncText();
    }, options);
    video.addEventListener("error", fail, options);
    window.addEventListener("scroll", schedule, { passive: true, signal: listeners.signal });
    window.addEventListener("resize", schedule, options);
    document.addEventListener("visibilitychange", () => { reconcile(); schedule(); }, options);
    document.addEventListener("safepermit:languagechange", () => { syncText(); schedule(); }, options);
    document.addEventListener("safepermit:navigationchange", event => {
      menuOpen = event.detail?.open === true;
      if (menuOpen && frame) { cancelAnimationFrame(frame); frame = 0; }
      reconcile(); schedule();
    }, options);
    reduced.addEventListener("change", () => {
      if (reduced.matches) { manual = false; pause(); }
      root.dataset.spHeroStatic = String(staticLayout()); reconcile(); schedule();
    }, options);
    short.addEventListener("change", () => { root.dataset.spHeroStatic = String(staticLayout()); schedule(); }, options);
    navigator.connection?.addEventListener("change", () => { reconcile(); schedule(); }, options);
    window.addEventListener("pagehide", () => { suspended = true; pause(); if (frame) cancelAnimationFrame(frame); frame = 0; }, options);
    window.addEventListener("pageshow", () => { suspended = false; schedule(); }, options);
    if (window.IntersectionObserver) {
      observer = new IntersectionObserver(entries => {
        near = entries[0].isIntersecting;
        if (!near) { visible = false; reconcile(); if (frame) cancelAnimationFrame(frame); frame = 0; }
        else schedule();
      }, { rootMargin: "200px 0px" });
      observer.observe(root);
    } else { near = true; schedule(); }
    if (window.ResizeObserver) {
      sizes = new ResizeObserver(schedule);
      sizes.observe(stage);
      const navbar = document.getElementById("shared-navbar");
      if (navbar) sizes.observe(navbar);
    }
    const api = {
      refresh: schedule,
      destroy() { destroyed = true; pause(); listeners.abort(); observer?.disconnect(); sizes?.disconnect(); if (frame) cancelAnimationFrame(frame); root.removeAttribute("data-sp-hero-ready"); instances.delete(root); }
    };
    instances.set(root, api);
    syncText();
    return api;
  }
  window.SafePermitVideoHero = { init };
  document.querySelectorAll("[data-sp-hero]").forEach(init);
})();
