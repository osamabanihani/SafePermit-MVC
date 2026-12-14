(function () {
  const sidebar = document.getElementById("adminSidebar");
  const overlay = document.getElementById("adminOverlay");
  const sidebarOpen = document.getElementById("sidebarOpen");
  const sidebarClose = document.getElementById("sidebarClose");

  const supportEmail = document.getElementById("supportEmail");

  const defaultPermitValidity = document.getElementById("defaultPermitValidity");
  const maximumPermitDuration = document.getElementById("maximumPermitDuration");
  const autoExpirePermits = document.getElementById("autoExpirePermits");
  const requireDecisionConfirmation = document.getElementById("requireDecisionConfirmation");

  const requireActivationConfirmation = document.getElementById("requireActivationConfirmation");
  const requireClosureComment = document.getElementById("requireClosureComment");
  const notifyReviewAssignment = document.getElementById("notifyReviewAssignment");
  const notifyReturnedRejected = document.getElementById("notifyReturnedRejected");
  const notifyFinalApproval = document.getElementById("notifyFinalApproval");
  const notifyPermitExpiry = document.getElementById("notifyPermitExpiry");
  const expiryAlertMinutes = document.getElementById("expiryAlertMinutes");

  const saveSettingsButton = document.getElementById("saveSettingsButton");
  const resetSettingsButton = document.getElementById("resetSettingsButton");
  const settingsMessage = document.getElementById("settingsMessage");

  const settingsStatusTitle = document.getElementById("settingsStatusTitle");
  const settingsStatusText = document.getElementById("settingsStatusText");

  const resetModal = document.getElementById("resetModal");
  const cancelResetButton = document.getElementById("cancelResetButton");
  const confirmResetButton = document.getElementById("confirmResetButton");

  const storageKey = "safePermitAdminSettings";

  // ---- Server mode (cookie set by the ASP.NET host): the settings live in the database (/api/settings). The browser keeps no copy.
  // Auto-expiry, decision confirmation, activation recheck and the closure note are fixed safety rules the server always reports as on.
  const serverMode = /(?:^|;\s*)safepermit_mode=server/.test(document.cookie || "");
  const apiBase = new URL("../../api/", document.currentScript ? document.currentScript.src : location.href).href;
  let serverVersion = null;
  async function serverCall(method, path, body) {
    const csrf = method === "GET" ? null : (await (await fetch(apiBase + "auth/csrf", { credentials: "same-origin" })).json()).token;
    const response = await fetch(apiBase + path, {
      method, credentials: "same-origin",
      headers: Object.assign({ Accept: "application/json" }, body === undefined ? {} : { "Content-Type": "application/json" }, csrf ? { "X-CSRF-TOKEN": csrf } : {}),
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    let data = null;
    try { data = await response.json(); } catch (_) { /* no body */ }
    if (!response.ok) { const error = new Error((data && data.message) || "The request could not be completed."); error.code = data && data.code; error.status = response.status; throw error; }
    return data;
  }
  function fromServer(view) {
    serverVersion = view.version;
    return { supportEmail: view.supportEmail || "", defaultPermitValidity: view.defaultPermitValidity, maximumPermitDuration: view.maximumPermitDuration,
      requireActivationConfirmation: true, requireClosureComment: true, notifications: view.notifications };
  }
  function paintServerSettings(view) {
    applySettings(fromServer(view));
    supportEmail.value = view.supportEmail || "";
    settingsStatusTitle.textContent = view.isDefault ? "Default settings active" : "Custom settings loaded";
    settingsStatusText.textContent = view.isDefault ? "No custom Admin Settings have been saved yet." : "Saved Admin Settings were loaded from the server.";
  }
  async function loadServerSettings() {
    try { paintServerSettings(await serverCall("GET", "settings")); }
    catch (_) { setMessage("Settings could not be loaded. Reload the page to try again.", "error"); }
  }
  async function saveServerSettings() {
    const form = readForm();
    try {
      const view = await serverCall("PUT", "settings", { supportEmail: form.supportEmail, defaultPermitValidity: form.defaultPermitValidity, maximumPermitDuration: form.maximumPermitDuration,
        notifications: form.notifications, version: serverVersion === 0 ? null : serverVersion });
      paintServerSettings(view);
      settingsStatusTitle.textContent = "Settings saved";
      settingsStatusText.textContent = "Custom Admin Settings are active.";
      setMessage("Settings saved successfully.", "success");
    } catch (error) { setMessage(error.message || "Settings could not be saved.", "error"); }
  }
  async function resetServerSettings() {
    try {
      paintServerSettings(await serverCall("POST", "settings/reset"));
      clearValidation();
      setMessage("Settings reset to defaults.", "success");
    } catch (error) { setMessage(error.message || "Settings could not be reset.", "error"); }
    closeResetModal();
  }

  const defaults = {
    supportEmail: "support@safepermit.com",
    defaultPermitValidity: 8,
    maximumPermitDuration: 24,
    autoExpirePermits: true,
    requireDecisionConfirmation: true,
    requireActivationConfirmation: true,
    requireClosureComment: true,
    notifications: {
      reviewAssignment: true,
      returnedRejected: true,
      finalApproval: true,
      permitExpiry: true,
      expiryAlertMinutes: 30
    },
    riskPolicy: {
      low: "1-4",
      medium: "5-9",
      high: "10-16",
      critical: "17-25"
    },
    workflow: [
      "Worker",
      "Supervisor",
      "Safety Officer",
      "Admin"
    ]
  };

  function openSidebar() {
    sidebar.classList.add("is-open");
    overlay.classList.add("is-open");
    document.body.style.overflow = "hidden";
  }

  function closeSidebar() {
    sidebar.classList.remove("is-open");
    overlay.classList.remove("is-open");
    document.body.style.overflow = "";
  }

  if (sidebarOpen) {
    sidebarOpen.addEventListener("click", openSidebar);
  }

  if (sidebarClose) {
    sidebarClose.addEventListener("click", closeSidebar);
  }

  if (overlay) {
    overlay.addEventListener("click", closeSidebar);
  }

  window.addEventListener("resize", function () {
    if (window.innerWidth > 820) {
      closeSidebar();
    }
  });

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function setMessage(text, type) {
    settingsMessage.textContent = text;
    settingsMessage.className =
      "admin-settings-message" +
      (type ? " is-" + type : "");
  }

  function clearValidation() {
    supportEmail.classList.remove("is-invalid");

    document.getElementById("supportEmailError").textContent = "";
  }

  function validate() {
    clearValidation();

    let valid = true;

    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    // The support email is optional (a fresh installation has none): only an address that was typed has to be valid.
    if (supportEmail.value.trim() !== "" && !emailPattern.test(supportEmail.value.trim())) {
      supportEmail.classList.add("is-invalid");
      document.getElementById("supportEmailError").textContent =
        "Enter a valid support email address.";
      valid = false;
    }

    if (
      Number(defaultPermitValidity.value) >
      Number(maximumPermitDuration.value)
    ) {
      setMessage(
        "Default Permit Validity cannot be longer than Maximum Permit Duration.",
        "error"
      );
      valid = false;
    }

    return valid;
  }

  function readForm() {
    return {
      supportEmail: supportEmail.value.trim(),
      defaultPermitValidity: Number(defaultPermitValidity.value),
      maximumPermitDuration: Number(maximumPermitDuration.value),
      // Always on: these are safety rules, not preferences.
      autoExpirePermits: true,
      requireDecisionConfirmation: true,
      requireActivationConfirmation: requireActivationConfirmation ? requireActivationConfirmation.checked : true,
      requireClosureComment: requireClosureComment ? requireClosureComment.checked : true,
      notifications: {
        reviewAssignment: notifyReviewAssignment.checked,
        returnedRejected: notifyReturnedRejected.checked,
        finalApproval: notifyFinalApproval.checked,
        permitExpiry: notifyPermitExpiry.checked,
        expiryAlertMinutes: Number(expiryAlertMinutes.value)
      },
      riskPolicy: clone(defaults.riskPolicy),
      workflow: clone(defaults.workflow)
    };
  }

  function applySettings(settings) {
    defaultPermitValidity.value =
      String(
        settings.defaultPermitValidity ||
        defaults.defaultPermitValidity
      );

    maximumPermitDuration.value =
      String(
        settings.maximumPermitDuration ||
        defaults.maximumPermitDuration
      );

    if (requireActivationConfirmation) requireActivationConfirmation.checked = settings.requireActivationConfirmation !== false;
    if (requireClosureComment) requireClosureComment.checked = settings.requireClosureComment !== false;

    const notifications =
      settings.notifications || defaults.notifications;

    notifyReviewAssignment.checked =
      notifications.reviewAssignment !== false;

    notifyReturnedRejected.checked =
      notifications.returnedRejected !== false;

    notifyFinalApproval.checked =
      notifications.finalApproval !== false;

    notifyPermitExpiry.checked =
      notifications.permitExpiry !== false;

    expiryAlertMinutes.value =
      String(
        notifications.expiryAlertMinutes ||
        defaults.notifications.expiryAlertMinutes
      );

    syncExpiryAlertState();
  }

  function loadSettings() {
    const stored = localStorage.getItem(storageKey);

    if (!stored) {
      applySettings(defaults);

      settingsStatusTitle.textContent = "Default settings active";
      settingsStatusText.textContent =
        "No custom Admin Settings have been saved yet.";

      return;
    }

    try {
      const parsed = JSON.parse(stored);

      applySettings(parsed);

      settingsStatusTitle.textContent = "Custom settings loaded";
      settingsStatusText.textContent =
        "Saved Admin Settings were loaded from local storage.";
    } catch (error) {
      applySettings(defaults);

      settingsStatusTitle.textContent = "Default settings restored";
      settingsStatusText.textContent =
        "Stored settings could not be read, so defaults were loaded.";
    }
  }

  function saveSettings() {
    setMessage("", "");

    if (!validate()) {
      if (!settingsMessage.textContent) {
        setMessage(
          "Please correct the highlighted settings before saving.",
          "error"
        );
      }

      return;
    }

    if (serverMode) { saveServerSettings(); return; }

    const settings = readForm();

    localStorage.setItem(
      storageKey,
      JSON.stringify(settings)
    );

    settingsStatusTitle.textContent = "Settings saved";
    settingsStatusText.textContent =
      "Custom Admin Settings are active in this frontend demo.";

    setMessage(
      "Settings saved successfully.",
      "success"
    );
  }

  function openResetModal() {
    resetModal.hidden = false;
    document.body.style.overflow = "hidden";
  }

  function closeResetModal() {
    resetModal.hidden = true;
    document.body.style.overflow = "";
  }

  function resetSettings() {
    if (serverMode) { resetServerSettings(); return; }
    localStorage.removeItem(storageKey);
    applySettings(defaults);
    clearValidation();

    settingsStatusTitle.textContent = "Default settings active";
    settingsStatusText.textContent =
      "Custom Admin Settings were reset to the SafePermit defaults.";

    setMessage(
      "Settings reset to defaults.",
      "success"
    );

    closeResetModal();
  }

  function syncExpiryAlertState() {
    expiryAlertMinutes.disabled =
      !notifyPermitExpiry.checked;
  }

  notifyPermitExpiry.addEventListener(
    "change",
    syncExpiryAlertState
  );

  saveSettingsButton.addEventListener(
    "click",
    saveSettings
  );

  resetSettingsButton.addEventListener(
    "click",
    openResetModal
  );

  cancelResetButton.addEventListener(
    "click",
    closeResetModal
  );

  confirmResetButton.addEventListener(
    "click",
    resetSettings
  );

  document
    .querySelector("[data-close-reset]")
    .addEventListener(
      "click",
      closeResetModal
    );

  supportEmail.addEventListener(
    "input",
    function () {
      supportEmail.classList.remove("is-invalid");
      document.getElementById("supportEmailError").textContent = "";
    }
  );

  document.addEventListener(
    "keydown",
    function (event) {
      if (
        event.key === "Escape" &&
        !resetModal.hidden
      ) {
        closeResetModal();
      }
    }
  );

  // The page's own text names no storage place; each mode states where the settings really are (rows in the database, or this browser for the local harness).
  const storageIntro = document.querySelector('[data-i18n-text="admin.settings.configure_safepermit_defaults_notification_behavior_permit_control"]');
  if (!serverMode && storageIntro) storageIntro.textContent = "Saved in this browser only. Permit rules are fixed (approval order, risk limits, automatic expiry, a note on every decision). These settings change: the default and maximum length of new tasks, which Admin notifications you receive and when an expiry alert appears, and the support contact shown in the account menu.";
  if (serverMode) {
    if (storageIntro) storageIntro.textContent = "Saved on the SafePermit server. Permit rules are fixed (approval order, risk limits, automatic expiry, a note on every decision). These settings change: the default and maximum length of new tasks, which Admin notifications you receive and when an expiry alert appears, and the support contact shown in the account menu.";
    loadServerSettings();
  }
  else loadSettings();
})();
