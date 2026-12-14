(function () {
  const STORAGE_KEY = "safePermitTheme";
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let toggling = false;
  const styleUrl = new URL("../css/animated-theme-toggler.css", document.currentScript.src).href;
  if (!document.querySelector('link[data-sp-animated-theme]')) {
    const style = document.createElement("link");
    style.rel = "stylesheet";
    style.href = styleUrl;
    style.setAttribute("data-sp-animated-theme", "");
    document.head.appendChild(style);
  }

  function getTheme() {
    return document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  }

  function saveTheme(theme) {
    try { localStorage.setItem(STORAGE_KEY, theme); } catch (error) {}
  }

  function updateButton(button) {
    if (!button) return;
    const dark = getTheme() === "dark";
    const arabic = document.documentElement.lang === "ar";
    const icon = button.querySelector("[data-sp-theme-icon]");
    const label = button.querySelector("[data-sp-theme-label]");
    button.setAttribute("aria-pressed", String(dark));
    button.setAttribute("data-i18n-ignore", "");
    button.setAttribute("aria-label", arabic ? (dark ? "التبديل إلى المظهر الفاتح" : "التبديل إلى المظهر الداكن") : (dark ? "Switch to light theme" : "Switch to dark theme"));
    button.title = arabic ? (dark ? "المظهر الفاتح" : "المظهر الداكن") : (dark ? "Light theme" : "Dark theme");
    if (icon) {
      const name = dark ? "sun" : "moon";
      const changed = icon.dataset.spThemeSymbol !== name;
      if (changed) {
        icon.dataset.spThemeSymbol = name;
        icon.setAttribute("aria-hidden", "true");
        if (window.SafePermitIcons) icon.replaceChildren(window.SafePermitIcons.create(name));
        else icon.textContent = dark ? "☀" : "☾";
        if (icon.dataset.spThemeReady && !reducedMotion.matches && typeof icon.animate === "function") {
          icon.getAnimations().forEach(function (animation) { animation.cancel(); });
          icon.animate([
            { opacity: 0, transform: "scale(.55) rotate(" + (dark ? 25 : -25) + "deg)" },
            { opacity: 1, transform: "scale(1) rotate(0deg)" }
          ], { duration: 240, easing: "cubic-bezier(.16, 1, .3, 1)" });
        }
        icon.dataset.spThemeReady = "true";
      }
    }
    if (label) label.textContent = arabic ? (dark ? "فاتح" : "داكن") : (dark ? "Light" : "Dark");
  }

  function updateAllButtons(scope) {
    (scope || document).querySelectorAll("[data-sp-theme-toggle]").forEach(updateButton);
  }

  function setTheme(theme) {
    const next = theme === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", next);
    saveTheme(next);
    updateAllButtons(document);
    document.dispatchEvent(new CustomEvent("safepermit:themechange", { detail: { theme: next } }));
  }

  async function setThemeAnimated(theme, button) {
    if (toggling) return;
    const next = theme === "dark" ? "dark" : "light";
    if (next === getTheme()) return;
    if (!button || reducedMotion.matches || typeof document.startViewTransition !== "function" ||
        typeof document.documentElement.animate !== "function" || document.hidden) {
      setTheme(next);
      return;
    }
    toggling = true;
    button.setAttribute("aria-busy", "true");
    const rect = button.getBoundingClientRect();
    const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
    const radius = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
    let committed = false, transition;
    document.documentElement.classList.add("sp-theme-transition");
    try {
      transition = document.startViewTransition(function () { setTheme(next); committed = true; });
      // A skipped/aborted transition must not produce an unhandled rejection.
      transition.finished.catch(function () {});
      await transition.ready;
      if (!reducedMotion.matches) {
        const animation = document.documentElement.animate({ clipPath: [
          "circle(0px at " + x + "px " + y + "px)",
          "circle(" + radius + "px at " + x + "px " + y + "px)"
        ] }, { duration: 1300, easing: "ease-in-out", pseudoElement: "::view-transition-new(root)" });
        const stop = function () { if (reducedMotion.matches) animation.finish(); };
        reducedMotion.addEventListener("change", stop);
        try { await animation.finished; } finally { reducedMotion.removeEventListener("change", stop); }
      }
      await transition.finished;
    } catch (error) {
      if (!committed) setTheme(next);
      if (transition) transition.skipTransition();
    } finally {
      document.documentElement.classList.remove("sp-theme-transition");
      button.removeAttribute("aria-busy");
      toggling = false;
    }
  }

  function toggleTheme(button) {
    return setThemeAnimated(getTheme() === "dark" ? "light" : "dark", button);
  }

  function bind(scope) {
    const host = scope || document;
    host.querySelectorAll("[data-sp-theme-toggle]").forEach(function (button) {
      if (button.dataset.spThemeBound === "true") {
        updateButton(button);
        return;
      }
      button.dataset.spThemeBound = "true";
      updateButton(button);
      button.addEventListener("click", function () {
        toggleTheme(button);
      });
    });
  }

  window.SafePermitTheme = { getTheme, setTheme, setThemeAnimated, toggleTheme, bind, syncControls: bind };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", function () { bind(document); });
  } else {
    bind(document);
  }

  window.addEventListener("storage", function (event) {
    if (event.key === STORAGE_KEY && (event.newValue === "dark" || event.newValue === "light")) {
      document.documentElement.setAttribute("data-theme", event.newValue);
      updateAllButtons(document);
      document.dispatchEvent(new CustomEvent("safepermit:themechange", { detail: { theme: event.newValue } }));
    }
  });
  document.addEventListener("safepermit:languagechange", function () { updateAllButtons(document); });
})();
