/* SafePermit login page (v13.9 "The Worksite").
 * Validation, messages and controls for the sign-in form. Who gets signed in is decided only by the
 * adapter in sign-in.js (window.SafePermitSignIn); the worksite scene
 * (login-scene.js -> ../worksite/worksite-scene.js) is presentation only.
 *
 * Explicit states: idle → editing ⇄ invalid → submitting → success. A submission is ignored while one is
 * pending or after success. After an { ok: true } result the scene opens the gate and completes the route
 * (~0.82 s) and calls back; navigation happens in that callback, exactly once. Without WebGL, or with reduced
 * motion, the callback runs at once. No timers here. */
(function () {
  "use strict";
  const form = document.getElementById("loginForm");
  if (!form) return;
  const emailInput = document.getElementById("email");
  const passwordInput = document.getElementById("password");
  const emailError = document.getElementById("emailError");
  const passwordError = document.getElementById("passwordError");
  const passwordToggle = document.getElementById("passwordToggle");
  const message = document.getElementById("authMessage");
  const forgotPasswordButton = document.getElementById("forgotPasswordButton");
  const submitButton = form.querySelector(".auth-submit");
  const capsLockWarning = document.getElementById("capsLockWarning");
  const rememberMe = document.getElementById("rememberMe");
  const auth = window.SafePermitSignIn;
  const noop = function () {};
  const scene = Object.assign({ focusField: noop, blurField: noop, flagField: noop, setProcessing: noop, setState: noop, reset: noop }, window.SafePermitLoginScene || {});

  /* ---------- state ---------- */
  let state = "idle";
  let navigated = false;
  function setState(next) {
    state = next;
    form.setAttribute("data-state", next);
    scene.setState(next);
  }
  const locked = () => state === "submitting" || state === "success";

  // Messages are written in English and translated through the locale runtime map (shared/js/i18n.js).
  function translate(element) {
    if (window.SafePermitI18n && typeof window.SafePermitI18n.apply === "function") window.SafePermitI18n.apply(element);
  }
  function say(element, text) {
    element.textContent = text;
    translate(element);
  }
  function showMessage(kind, text) {
    message.className = "auth-message" + (kind ? " is-" + kind : "");
    say(message, text);
  }

  // Password hashing (crypto.subtle) and record IDs (crypto.randomUUID) exist only in a secure context: HTTPS or localhost.
  // Over plain HTTP they are missing, sign-in would fail with a cryptic error, so say what to fix instead.
  function insecureReason(win) {
    // Browsers report isSecureContext as a boolean; only an explicit false means plain HTTP.
    if (win.isSecureContext !== false) return "";
    return document.documentElement.lang === "ar"
      ? "هذه الصفحة تعمل عبر اتصال غير آمن (HTTP). افتح SafePermit عبر HTTPS أو من localhost حتى يعمل تسجيل الدخول."
      : "This page is served over an insecure connection (HTTP). Open SafePermit over HTTPS or from localhost so sign-in can work.";
  }
  window.SafePermitSecureContext = Object.freeze({ insecureReason });
  const insecureNow = insecureReason(window);
  // A workspace page opened without a sign-in sends the visitor here; say why instead of showing a bare form.
  let redirectedReason = "";
  try { redirectedReason = new URLSearchParams(window.location.search).get("reason") || ""; } catch (_) { /* no query string available */ }
  if (!insecureReason(window) && redirectedReason === "account-inactive") {
    showMessage("error", document.documentElement.lang === "ar" ? "هذا الحساب لا يمكنه تسجيل الدخول. تواصل مع المسؤول." : "This account cannot sign in. Contact your administrator.");
  }
  if (!insecureReason(window) && redirectedReason === "sign-in-required") {
    showMessage("info", document.documentElement.lang === "ar" ? "سجّل الدخول لفتح هذه الصفحة." : "Sign in to open that page.");
  }
  if (insecureNow) {
    showMessage("error", insecureNow);
    submitButton.disabled = true;
  }

  function fieldFor(input) {
    return input.closest(".auth-field");
  }
  function fieldName(input) {
    const field = fieldFor(input);
    return field ? field.getAttribute("data-spg-field") : "";
  }

  function syncFieldState(input) {
    const field = fieldFor(input);
    if (!field) return;
    field.classList.toggle("has-auth-value", input.value.trim() !== "");
    field.classList.toggle("has-auth-error", input.classList.contains("is-invalid"));
  }

  // Calm, readable errors: colour, an inline-start bar and text on the field itself. No shake.
  function setError(input, errorElement, text) {
    input.classList.add("is-invalid");
    input.setAttribute("aria-invalid", "true");
    say(errorElement, text);
    syncFieldState(input);
  }

  function clearError(input, errorElement) {
    const wasInvalid = input.classList.contains("is-invalid");
    input.classList.remove("is-invalid");
    input.removeAttribute("aria-invalid");
    errorElement.textContent = "";
    syncFieldState(input);
    if (wasInvalid && document.activeElement === input) scene.focusField(fieldName(input));
  }

  function isValidEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

  function validateEmail() {
    const value = emailInput.value.trim();
    if (value === "") {
      setError(emailInput, emailError, "Email address is required.");
      return false;
    }
    if (!isValidEmail(value)) {
      setError(emailInput, emailError, "Enter a valid email address.");
      return false;
    }
    clearError(emailInput, emailError);
    return true;
  }

  function validatePassword() {
    const value = passwordInput.value;
    if (value === "") {
      setError(passwordInput, passwordError, "Password is required.");
      return false;
    }
    if (value.length < 6) {
      setError(passwordInput, passwordError, "Password must be at least 6 characters.");
      return false;
    }
    clearError(passwordInput, passwordError);
    return true;
  }

  // While editing after an error, the state returns to "editing" once no field is flagged.
  function settleEditing() {
    if (locked()) return;
    setState(form.querySelector(".is-invalid") ? "invalid" : "editing");
  }

  [emailInput, passwordInput].forEach(function (input) {
    const field = fieldFor(input);
    input.addEventListener("focus", function () {
      if (field) field.classList.add("is-auth-focused");
      scene.focusField(fieldName(input));
      if (state === "idle") setState("editing");
    });
    input.addEventListener("blur", function () {
      if (field) field.classList.remove("is-auth-focused");
      scene.blurField();
    });
    input.addEventListener("input", function () {
      syncFieldState(input);
    });
    syncFieldState(input);
  });

  emailInput.addEventListener("input", function () {
    if (emailInput.classList.contains("is-invalid")) validateEmail();
    settleEditing();
  });
  passwordInput.addEventListener("input", function () {
    if (passwordInput.classList.contains("is-invalid")) validatePassword();
    settleEditing();
  });

  function setCapsLockWarning(visible) {
    if (capsLockWarning) capsLockWarning.hidden = !visible;
  }
  function syncCapsLock(event) {
    if (event && typeof event.getModifierState === "function") setCapsLockWarning(event.getModifierState("CapsLock"));
  }
  passwordInput.addEventListener("keydown", syncCapsLock);
  passwordInput.addEventListener("keyup", syncCapsLock);
  passwordInput.addEventListener("blur", function () { setCapsLockWarning(false); });

  passwordToggle.addEventListener("click", function () {
    const show = passwordInput.type === "password";
    passwordInput.type = show ? "text" : "password";
    passwordToggle.classList.toggle("is-visible", show);
    passwordToggle.setAttribute("aria-pressed", String(show));
    passwordToggle.setAttribute("aria-label", show ? "Hide password" : "Show password");
    passwordToggle.setAttribute("data-i18n-aria-label", show ? "auth.login.hide_password" : "auth.login.show_password");
    translate(passwordToggle);
  });

  function setBusy(busy) {
    submitButton.disabled = busy;
    submitButton.classList.toggle("is-busy", busy);
    if (busy) submitButton.setAttribute("aria-busy", "true");
    else submitButton.removeAttribute("aria-busy");
    scene.setProcessing(busy);
  }

  function navigate(route) {
    if (navigated) return;
    navigated = true;
    // The first workspace page greets once for each sign-in, where the assistant is switched on.
    try { window.sessionStorage.setItem("safepermit:assistant:welcome", "1"); } catch (_) { /* No greeting. */ }
    window.location.assign(route);
  }

  // Called only after a successful sign-in result. The release is a visual handoff, not a security check, and the
  // wording never says "approved" or "verified".
  function openWorkspace(route, requiresPasswordChange) {
    setState("success");
    submitButton.disabled = true;
    submitButton.classList.remove("is-busy");
    showMessage("progress", requiresPasswordChange ? "First sign-in: change your password to continue."
      : "Signing in: opening your workspace…");
    // One-time cue for the dashboard's entrance (read and removed by shared/js/theme-init.js).
    try { sessionStorage.setItem("safePermitGateArrival", String(Date.now())); } catch (_) {}
    if (typeof scene.release === "function") scene.release(function () { navigate(route); });
    else navigate(route);
  }

  function failed(reason, errorMessage) {
    setBusy(false);
    setState("editing");
    if (errorMessage && reason !== "invalid-credentials") {
      // Preserve a useful explanation from the local sign-in adapter.
      showMessage("error", errorMessage);
    } else if (reason === "invalid-credentials") {
      showMessage("error", "Email or password is incorrect.");
    } else if (reason === "initial-password-missing") {
      showMessage("error", "Ask your administrator to set an initial password for this account.");
    } else if (reason === "account-disabled") {
      showMessage("error", "This account is inactive or blocked. Please contact your administrator.");
    } else if (reason === "rate-limited") {
      showMessage("error", "Too many sign-in attempts. Wait a minute and try again.");
    } else if (reason === "no-workspace") {
      showMessage("error", "This account has no workspace yet. Ask your administrator to assign a role.");
    } else {
      showMessage("error", "Sign-in could not be completed. Please try again.");
    }
  }

  // Second sign-in step (shared/js/mfa-step.js). The password form steps aside; nothing opens until the server accepts the factor.
  let mfaPanel = null;
  function startSecondStep(mfaState) {
    if (!window.SafePermitMfa) { failed("error"); return; }
    setBusy(false);
    setState("second-factor");
    passwordInput.value = ""; // the password is not needed again in this attempt
    form.hidden = true;
    const holder = document.createElement("div");
    holder.className = "sp-mfa-host";
    form.after(holder);
    mfaPanel = window.SafePermitMfa.run({
      container: holder, state: mfaState,
      onDone: function (me) {
        holder.remove(); mfaPanel = null; form.hidden = false;
        const next = auth.routeFor ? auth.routeFor(me) : { ok: false, reason: "error" };
        if (next.ok) { scene.setProcessing(false); openWorkspace(next.route, next.requiresPasswordChange); return; }
        failed(next.reason);
      },
      onRestart: function (reason) {
        holder.remove(); mfaPanel = null; form.hidden = false;
        setBusy(false);
        setState("editing");
        if (reason) {
          // Already bilingual: shown as is, not through the English runtime map.
          message.className = "auth-message is-error";
          message.textContent = document.documentElement.lang === "ar" ? reason.ar : reason.en;
        } else showMessage("", "");
        passwordInput.focus();
      },
    });
  }

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    if (locked() || submitButton.disabled) return;

    const emailIsValid = validateEmail();
    const passwordIsValid = validatePassword();
    showMessage("", "");

    if (!emailIsValid || !passwordIsValid) {
      setState("invalid");
      showMessage("error", "Please correct the fields above.");
      const firstInvalid = form.querySelector(".is-invalid");
      if (firstInvalid) {
        firstInvalid.focus();
        scene.flagField(fieldName(firstInvalid));
      }
      return;
    }

    if (!auth || (document.getElementById("accountOnboardingScript") && !window.SafePermitAccounts)) {
      failed("unavailable");
      return;
    }

    setState("submitting");
    setBusy(true);
    Promise.resolve()
      .then(function () { return auth.signIn(emailInput.value.trim(), passwordInput.value, !!(rememberMe && rememberMe.checked)); })
      .then(function (result) {
        if (result && result.reason === "mfa") { startSecondStep(result.mfa); return; }
        if (result && result.ok && result.route) {
          scene.setProcessing(false);
          openWorkspace(result.route, result.requiresPasswordChange);
          return;
        }
        failed(result && result.reason, result && result.message);
      })
      .catch(function () { failed("error"); });
  });

  // Server mode: offer "Forgot password?" only when the server can actually send the reset email.
  if (forgotPasswordButton && /(?:^|;\s*)safepermit_mode=server/.test(document.cookie || "")) {
    forgotPasswordButton.hidden = true;
    fetch("../../api/auth/capabilities", { credentials: "same-origin", headers: { Accept: "application/json" } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (c) { if (c && c.passwordRecovery) forgotPasswordButton.hidden = false; })
      .catch(function () { /* stays hidden */ });
  }

  if (forgotPasswordButton) {
    forgotPasswordButton.addEventListener("click", function () {
      window.location.href = "../reset-password/?mode=forgot";
    });
  }

  // The device's own fingerprint or face check instead of the password (shared/js/passkeys.js), where the installation and the device have it. The button stands
  // inside the form, so it steps aside with the form during the second sign-in step.
  if (window.SafePermitLoadPasskeys) window.SafePermitLoadPasskeys().then(function (passkeys) {
    return passkeys && passkeys.signInButton({
      after: submitButton,
      rememberMe: function () { return !!(rememberMe && rememberMe.checked); },
      onStart: function () {
        if (locked() || submitButton.disabled) return false;
        showMessage("", "");
        setState("submitting");
        submitButton.disabled = true;
        scene.setProcessing(true);
        return true;
      },
      onDone: function (me) {
        const next = auth.routeFor(me);
        if (!next.ok) { failed(next.reason); return; }
        scene.setProcessing(false);
        openWorkspace(next.route, next.requiresPasswordChange);
      },
      onFail: function (reason) {
        setBusy(false);
        setState("editing");
        // Already bilingual: shown as is, not through the English runtime map.
        message.className = "auth-message is-error";
        message.textContent = document.documentElement.lang === "ar" ? reason.ar : reason.en;
      }
    });
  });

  // Coming back with the browser's Back button may restore this page from the cache mid-handoff.
  window.addEventListener("pageshow", function (event) {
    if (!event.persisted) return;
    if (mfaPanel) { mfaPanel.close(); mfaPanel = null; document.querySelectorAll(".sp-mfa-host").forEach(function (n) { n.remove(); }); form.hidden = false; }
    navigated = false;
    setBusy(false);
    showMessage("", "");
    scene.reset();
    setState("idle");
  });

  setState("idle");
})();
