/* Password settings for the signed-in account. In server mode the server holds the password and checks it; in the browser-local harness only a created
 * account has a stored credential, so sample profiles cannot change one. */
(function () {
  "use strict";
  if (window.SafePermitProfilePassword) return;
  window.SafePermitProfilePassword = true;
  const host = document.querySelector(".profile-main, .admin-profile-main");
  if (!host || !window.SafePermitAccounts) return;
  const serverMode = /(?:^|;\s*)safepermit_mode=server/.test(document.cookie || "");
  const panel = document.createElement("section");
  panel.id = "password-settings";
  panel.className = "sp-profile-password";
  panel.setAttribute("aria-labelledby", "passwordSettingsTitle");
  panel.innerHTML = '<h2 id="passwordSettingsTitle">Change password</h2>' +
    '<p id="passwordAccountContext"></p><p id="passwordSettingsHint">Use 8–128 characters with an uppercase letter and a number.</p>' +
    '<form id="changePasswordForm" novalidate aria-describedby="passwordSettingsHint">' +
    '<div class="sp-password-field"><label for="currentAccountPassword">Current password</label><input id="currentAccountPassword" type="password" autocomplete="current-password" required maxlength="128"/></div>' +
    '<div class="sp-password-field"><label for="newAccountPassword">New password</label><input id="newAccountPassword" type="password" autocomplete="new-password" required minlength="8" maxlength="128"/></div>' +
    '<div class="sp-password-field"><label for="confirmAccountPassword">Confirm password</label><input id="confirmAccountPassword" type="password" autocomplete="new-password" required minlength="8" maxlength="128"/></div>' +
    '<button type="button" class="sp-btn sp-btn--secondary" id="showAccountPasswords" aria-pressed="false">Show password</button> ' +
    '<button type="submit" class="sp-btn sp-btn--primary">Save password</button>' +
    '<p id="accountPasswordMessage" role="status" aria-live="polite" tabindex="-1"></p></form>' +
    '<p class="sp-password-local-note">' + (serverMode
      ? "Your password is checked and changed on the SafePermit server."
      : "Local demonstration: password verification is limited to this browser. Production access requires a backend.") + '</p>';
  host.appendChild(panel);
  const form = panel.querySelector("form"), message = panel.querySelector("#accountPasswordMessage"), submit = form.querySelector('[type="submit"]');
  const current = panel.querySelector("#currentAccountPassword"), next = panel.querySelector("#newAccountPassword"), confirm = panel.querySelector("#confirmAccountPassword");
  const inputs = [current, next, confirm];
  let pending = false;
  const translate = () => window.SafePermitI18n?.apply(panel);
  function say(text, error) {
    message.textContent = text;
    message.dataset.state = error ? "error" : "success";
    message.setAttribute("role", error ? "alert" : "status");
    translate();
  }
  function validSession() {
    const account = SafePermitAccounts.sessionAccount();
    const role = location.pathname.match(/\/(worker|supervisor|safety|admin)\/profile\//)?.[1];
    if (!account || (!serverMode && !account.passwordCredential) || account.mustChangePassword || account.workspaceRole !== role) throw Error("Sign in to a created account to change its password.");
    return account;
  }
  try {
    const account = validSession();
    panel.querySelector("#passwordAccountContext").textContent = account.email;
    panel.querySelector("#passwordAccountContext").setAttribute("dir", "ltr");
  } catch (_) {
    inputs.forEach(input => input.disabled = true);submit.disabled = true;
    panel.querySelector("#showAccountPasswords").disabled = true;
    say("Sign in to a created account to change its password.", true);
  }
  panel.querySelector("#showAccountPasswords").addEventListener("click", function () {
    const show = current.type === "password";
    inputs.forEach(input => input.type = show ? "text" : "password");
    this.setAttribute("aria-pressed", String(show));this.textContent = show ? "Hide password" : "Show password";translate();
  });
  inputs.forEach(input => input.addEventListener("input", () => {
    input.removeAttribute("aria-invalid");input.removeAttribute("aria-describedby");
    if (!pending) message.textContent = "";
  }));
  function invalid(input, text) {
    input.setAttribute("aria-invalid", "true");input.setAttribute("aria-describedby", message.id);say(text, true);input.focus();
  }
  form.addEventListener("submit", async function (event) {
    event.preventDefault();if (pending) return;
    if (!current.value) return invalid(current, "Enter your current password.");
    if (!SafePermitAccounts.validatePassword(next.value)) return invalid(next, "Use 8–128 characters with an uppercase letter and a number.");
    if (next.value !== confirm.value) return invalid(confirm, "Passwords do not match.");
    pending = true;submit.disabled = true;inputs.forEach(input => input.readOnly = true);
    panel.querySelector("#showAccountPasswords").disabled = true;
    try {
      validSession();
      await SafePermitAccounts.changePassword(current.value, next.value);
      inputs.forEach(input => {input.value = "";input.removeAttribute("aria-invalid");input.removeAttribute("aria-describedby");});
      say("Password changed. Use the new password the next time you sign in.", false);message.focus();
    } catch (error) {
      if (error.code === "CURRENT_PASSWORD") invalid(current, "Current password is incorrect.");
      else if (error.code === "PASSWORD_REUSED") invalid(next, "Choose a different password from your current password.");
      else say("Unable to save password. Your entries are still here. Please retry or sign in again.", true);
    } finally {
      pending = false;submit.disabled = false;inputs.forEach(input => input.readOnly = false);
      panel.querySelector("#showAccountPasswords").disabled = false;
    }
  });
  document.addEventListener('safepermit:accountemailchange', () => {
    try { panel.querySelector('#passwordAccountContext').textContent = validSession().email; } catch (_) {}
  });
  translate();
})();
