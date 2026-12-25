/* SafePermit password setup (v13.9 "The Worksite") — FRONTEND DEMONSTRATION.
 * Created accounts replace the initial browser-local salted verifier before entering their workspace.
 * Legacy sample setup retains its role-ready flag. Raw passwords are never stored, sent or passed to the
 * worksite scene (reset-scene.js), which receives only validation booleans.
 *
 * Explicit states: idle → editing ⇄ invalid → submitting → success. Navigation happens once, after the scene has
 * opened the gate and completed the route (at once with reduced motion or without WebGL). */
(function () {
  "use strict";
  const params = new URLSearchParams(location.search);
  let role = (params.get("role") || "").toLowerCase();
  let mode = params.get("mode") || "first";
  // Server mode: asking for a reset link, and using one. The token arrives in the URL fragment (never sent to a server or logged) and is removed from the address bar at once.
  const serverMode = /(?:^|;\s*)safepermit_mode=server/.test(document.cookie || "");
  const fragment = new URLSearchParams((location.hash || "").slice(1));
  const resetToken = serverMode ? (fragment.get("token") || "") : "", resetEmail = serverMode ? (fragment.get("email") || "") : "";
  // The platform owner has a sign-in page of their own; "from" only picks between the two fixed pages.
  const fromOwner = serverMode && (fragment.get("from") || params.get("from")) === "owner", signInPage = fromOwner ? "../../platform-owner/login/" : "../login/";
  if (resetToken) { mode = "reset"; try { history.replaceState(null, "", location.pathname + location.search); } catch (_) { /* keep going */ } }
  async function api(method, path, body) {
    const base = new URL("../../api/", location.href);
    const csrf = (await (await fetch(new URL("auth/csrf", base), { credentials: "same-origin" })).json()).token;
    const response = await fetch(new URL(path, base), { method: method, credentials: "same-origin", headers: Object.assign({ Accept: "application/json", "Content-Type": "application/json" }, { "X-CSRF-TOKEN": csrf }), body: JSON.stringify(body) });
    let data = null; try { data = await response.json(); } catch (_) { /* no body */ }
    if (!response.ok) { const error = new Error((data && data.message) || "The request failed."); error.code = data && data.code; throw error; }
    return data;
  }
  let setupAccount = null, contextError = "", workspaceDestination = "";
  if (window.SafePermitAccounts) {
    try {
      const account = window.SafePermitAccounts.sessionAccount();
      if (account?.mustChangePassword === true) { setupAccount = account; role = account.workspaceRole; mode = "first-login"; }
    } catch (_) { contextError = "Your sign-in session is unavailable. Please sign in again."; }
  }
  if (mode === "first-login" && !setupAccount) contextError = "Your sign-in session is unavailable. Please sign in again.";
  const routes = { worker: "../../worker/dashboard/", supervisor: "../../supervisor/dashboard/", safety: "../../safety/dashboard/", admin: "../../admin/dashboard/" };
  const labels = { worker: "Worker", supervisor: "Supervisor", safety: "Safety Officer", admin: "Admin" };

  const form = document.getElementById("resetForm");
  if (!form) return;
  const roleLabel = document.getElementById("resetRoleLabel");
  const title = document.getElementById("resetTitle");
  const description = document.getElementById("resetDescription");
  const pass = document.getElementById("newPassword");
  const confirm = document.getElementById("confirmPassword");
  const message = document.getElementById("resetMessage");
  const live = document.getElementById("resetRulesLive");
  const submitButton = form.querySelector('[type="submit"]');
  const rules = {
    length: document.getElementById("ruleLength"),
    upper: document.getElementById("ruleUpper"),
    number: document.getElementById("ruleNumber"),
    match: document.getElementById("ruleMatch")
  };
  const noop = function () {};
  const scene = Object.assign({ update: noop, setTyping: noop, flag: noop, reset: noop }, window.SafePermitResetScene || {});

  function translate(element) {
    if (window.SafePermitI18n && typeof window.SafePermitI18n.apply === "function") window.SafePermitI18n.apply(element);
  }
  function say(element, text) {
    element.textContent = text;
    translate(element);
  }

  /** Recovery starts signed out: the page names no role and calls itself recovery, not first-time setup. */
  function recoveryPage() {
    const roleBox = document.querySelector(".reset-role"), eyebrow = document.querySelector(".auth-card__eyebrow");
    if (roleBox) roleBox.hidden = true;
    if (eyebrow) say(eyebrow, "Password recovery");
    const back = document.querySelector(".auth-back");
    if (back) back.href = signInPage;
  }
  /** The "send me a link" form, in the field style of the sign-in page. */
  function recoveryRequestForm() {
    const request = document.createElement("form"); request.id = "forgotForm"; request.className = "auth-form spg-form"; request.noValidate = true;
    const field = document.createElement("div"); field.className = "auth-field spg-field";
    const label = document.createElement("label"); label.htmlFor = "forgotEmail"; label.textContent = "Email address";
    const wrap = document.createElement("div"); wrap.className = "auth-input-wrap";
    const icon = document.createElement("span"); icon.className = "auth-input-icon"; icon.setAttribute("aria-hidden", "true");
    icon.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4 6.5h16v11H4z"></path><path d="m4.5 7 7.5 6 7.5-6"></path></svg>';
    const input = document.createElement("input"); input.id = "forgotEmail"; input.type = "email"; input.autocomplete = "email"; input.required = true; input.maxLength = 254; input.dir = "ltr";
    input.setAttribute("aria-describedby", "forgotStatus");
    const send = document.createElement("button"); send.type = "submit"; send.className = "sp-btn sp-btn--primary auth-submit"; send.textContent = "Send reset link";
    const status = document.createElement("p"); status.id = "forgotStatus"; status.setAttribute("role", "status"); status.tabIndex = -1;
    function report(kind, text) { status.className = "auth-message reset-message" + (kind ? " is-" + kind : ""); say(status, text); }
    function refuse(text) {
      input.classList.add("is-invalid"); input.setAttribute("aria-invalid", "true");
      report("error", text);
      input.focus();
    }
    report("", "");
    wrap.append(icon, input); field.append(label, wrap); request.append(field, send, status);
    // Another address can be tried after an answer without reloading the page.
    input.addEventListener("input", function () { input.classList.remove("is-invalid"); input.removeAttribute("aria-invalid"); send.disabled = false; });
    request.addEventListener("submit", async function (event) {
      event.preventDefault();
      if (send.disabled) return;
      if (!input.value.trim()) { refuse("Enter your email address."); return; }
      send.disabled = true;
      try {
        await api("POST", "auth/forgot-password", { email: input.value.trim() });
        report("success", "If an account exists for this address, we have sent a link to choose a new password. It works once and expires soon. Check your spam folder too.");
        status.focus();
      } catch (error) {
        send.disabled = false;
        if (error.code === "INVALID_REQUEST") { refuse("Enter a valid email address."); return; }
        report("error", "The request could not be sent. Try again in a moment.");
        status.focus();
      }
    });
    return request;
  }

  roleLabel.textContent = labels[role] || "SafePermit User";
  if (setupAccount) {
    say(title, "Change your password before continuing");
    say(description, "Your administrator created this account. Set your password once to open your workspace.");
    const email = document.getElementById("resetAccountEmail");
    if (email) { email.textContent = setupAccount.email; email.hidden = false; }
  } else if (serverMode && mode === "reset") {
    recoveryPage();
    say(title, "Choose a new password");
    say(description, "Enter a new password for this account. The link works once.");
    const email = document.getElementById("resetAccountEmail");
    // Beside the fields it belongs to, also on a phone.
    if (email && resetEmail) { email.textContent = resetEmail; email.className = "reset-needed reset-account"; email.hidden = false; description.after(email); }
  } else if (serverMode && mode === "forgot") {
    recoveryPage();
    say(title, "Reset your password");
    form.hidden = true;
    const note = document.querySelector(".spr-note");
    if (note) say(note, "The link goes to the email address of the account, works once and expires soon. A new password does not grant a role or approve a work permit.");
    const request = recoveryRequestForm();
    request.hidden = true;
    form.parentNode.insertBefore(request, form);
    // Without outgoing mail no link can arrive: say so instead of promising one. If the question itself fails, the form stays usable.
    fetch(new URL("../../api/auth/capabilities", location.href), { credentials: "same-origin", headers: { Accept: "application/json" } })
      .then(function (response) { return response.ok ? response.json() : null; })
      .catch(function () { return null; })
      .then(function (can) {
        if (can && can.passwordRecovery === false) {
          description.classList.add("reset-needed");
          say(description, "Password recovery by email is not set up on this server. Ask your company administrator to reset your password.");
          if (note) note.hidden = true;
          return;
        }
        say(description, "Enter the email address of your account. If it exists, we will send you a link to choose a new password.");
        request.hidden = false;
      });
  } else if (mode === "forgot") {
    title.textContent = "Reset your password";
    description.textContent = "Create a new password for your SafePermit account. Backend identity verification will be connected later.";
  }

  /* ---------- state ---------- */
  let state = "idle", navigated = false;
  function setState(next) {
    state = next;
    form.setAttribute("data-state", next);
  }
  const locked = () => state === "submitting" || state === "success";

  /* ---------- the policy (unchanged) and its indicators ---------- */
  function evaluate() {
    const v = pass.value;
    const result = { length: v.length >= 8, upper: /[A-Z]/.test(v), number: /\d/.test(v) };
    result.valid = result.length && result.upper && result.number;
    result.match = result.valid && confirm.value !== "" && confirm.value === v;
    return result;
  }

  let announced = { valid: false, match: false };
  function render() {
    const r = evaluate();
    Object.keys(rules).forEach(function (key) {
      const el = rules[key];
      if (!el) return;
      const met = !!r[key];
      if (el.classList.contains("is-valid") === met) return;
      el.classList.toggle("is-valid", met);
      say(el.querySelector(".spr-rule__state"), met ? "Requirement met" : "Requirement not met");
    });
    scene.update({ length: r.length, upper: r.upper, number: r.number, match: r.match });
    // Announce only when the overall picture changes, not on every keystroke.
    if (r.valid !== announced.valid || r.match !== announced.match) {
      if (r.match && !announced.match) say(live, "Passwords match.");
      else if (r.valid && !announced.valid) say(live, "All password requirements are met.");
      // A state that is lost again leaves nothing stale behind for a screen reader to repeat.
      else live.textContent = "";
      announced = { valid: r.valid, match: r.match };
    }
    return r;
  }

  function clearFieldError(input) {
    input.classList.remove("is-invalid");
    input.removeAttribute("aria-invalid");
    const field = input.closest(".auth-field");
    if (field) field.classList.remove("has-auth-error");
  }
  function flagField(input) {
    input.classList.add("is-invalid");
    input.setAttribute("aria-invalid", "true");
    const field = input.closest(".auth-field");
    if (field) field.classList.add("has-auth-error");
  }

  [pass, confirm].forEach(function (input) {
    const field = input.closest(".auth-field");
    input.addEventListener("focus", function () {
      if (field) field.classList.add("is-auth-focused");
      scene.setTyping(true);
      if (state === "idle") setState("editing");
    });
    input.addEventListener("blur", function () {
      if (field) field.classList.remove("is-auth-focused");
      scene.setTyping(false);
    });
    input.addEventListener("input", function () {
      if (locked()) return;
      const r = render();
      if (pass.classList.contains("is-invalid") && r.valid) clearFieldError(pass);
      if (confirm.classList.contains("is-invalid") && r.match) clearFieldError(confirm);
      if (state === "invalid" && !form.querySelector(".is-invalid")) {
        setState("editing");
        showMessage("", "");
      } else if (state === "idle") {
        setState("editing");
      }
    });
  });

  // Show / hide password, one control per field, with a translatable accessible name.
  Array.from(form.querySelectorAll("[data-spr-toggle]")).forEach(function (toggle) {
    const input = document.getElementById(toggle.getAttribute("data-spr-toggle"));
    toggle.addEventListener("click", function () {
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      toggle.classList.toggle("is-visible", show);
      toggle.setAttribute("aria-pressed", String(show));
      toggle.setAttribute("aria-label", show ? "Hide password" : "Show password");
      toggle.setAttribute("data-i18n-aria-label", show ? "auth.login.hide_password" : "auth.login.show_password");
      translate(toggle);
    });
  });

  function showMessage(kind, text) {
    message.className = "auth-message reset-message" + (kind ? " is-" + kind : "");
    say(message, text);
  }

  function navigate() {
    if (navigated) return;
    navigated = true;
    if (workspaceDestination) location.replace(workspaceDestination);
    else location.href = routes[role] || signInPage;
  }

  form.addEventListener("submit", async function (event) {
    event.preventDefault();
    if (locked()) return;
    if (contextError) { showMessage("error", contextError); return; }
    const r = render();
    if (!r.valid) {
      setState("invalid");
      flagField(pass);
      showMessage("error", "Use at least 8 characters with an uppercase letter and a number.");
      scene.flag();
      pass.focus();
      return;
    }
    if (pass.value !== confirm.value) {
      setState("invalid");
      flagField(confirm);
      showMessage("error", "Passwords do not match.");
      scene.flag();
      confirm.focus();
      return;
    }
    setState("submitting");
    submitButton.disabled = true;
    // Demo only: remember that setup was completed for this role. The password itself is never stored.
    try {
      if (serverMode && mode === "reset") {
        await api("POST", "auth/reset-password", { email: resetEmail, token: resetToken, newPassword: pass.value });
      } else if (setupAccount) {
        workspaceDestination = await window.SafePermitAccounts.completePasswordSetup(setupAccount.id, pass.value);
      } else if (role) {
        localStorage.setItem("safePermitPasswordReady:" + role, "true");
        localStorage.setItem("safePermitCurrentRole", role);
      }
    } catch (error) {
      setState("editing");
      submitButton.disabled = false;
      showMessage("error", error.code === "PASSWORD_REUSED" || error.code === "PASSWORD_REJECTED" ? error.message : error.code === "INVALID_OR_EXPIRED_LINK" ? "This reset link is not valid or has expired. Go back to sign in and ask for a new one." : "Unable to complete password setup. Your entries are still here. Please retry or sign in again.");
      return;
    }
    setState("success");
    showMessage("success", serverMode && mode === "reset" ? "Your password was changed. You can sign in now." : "Password saved for this frontend demo.");
    if (typeof scene.complete === "function") scene.complete(navigate);
    else navigate();
  });

  window.addEventListener("pageshow", function (event) {
    if (!event.persisted) return;
    navigated = false;
    submitButton.disabled = false;
    scene.reset();
    setState("idle");
    render();
  });

  if (serverMode) { const note = document.getElementById("resetDemoNote"); if (note) note.hidden = true; }
  setState("idle");
  render();
  if (contextError) { showMessage("error", contextError); submitButton.disabled = true; }
})();
