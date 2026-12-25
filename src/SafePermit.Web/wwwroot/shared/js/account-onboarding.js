/* Browser-local account onboarding only. A backend must authenticate users, enforce
 * password-change requirements. This local demo keeps salted verifiers, never plaintext passwords. */
(function (root) {
  "use strict";
  if (root.SafePermitAccounts) return;
  const USERS = "safePermitAdminUsers", SESSION = "safePermitAccountSession:v1";
  const roles = Object.freeze({ Worker:"worker", Supervisor:"supervisor", "Safety Officer":"safety", Admin:"admin" });
  const script = root.document.currentScript;
  const base = new URL("../../", script.src);
  const url = path => new URL(path, base).href;
  const normalize = value => String(value || "").trim().toLowerCase();
  const validateEmail = value => typeof value === "string" && value.trim().length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
  const clone = value => JSON.parse(JSON.stringify(value));

  // ---- Server mode (cookie "safepermit_mode=server", set by the ASP.NET host): the server is the authority. Sign-in, sign-out and password
  // changes go to /api/auth/*; this file only keeps a DISPLAY copy of the identity (readable cookie safepermit_identity). Nothing here grants access:
  // the HttpOnly session cookie and the live database do.
  const serverMode = /(?:^|;\s*)safepermit_mode=server/.test(root.document.cookie || "");
  if (serverMode) root.document.documentElement.classList.add("sp-server-auth");
  const apiUrl = path => new URL("api/auth/" + path, base).href;
  async function csrfToken() {
    const response = await root.fetch(apiUrl("csrf"), { credentials: "same-origin" });
    if (!response.ok) throw Error("Sign-in is unavailable right now. Please try again.");
    return (await response.json()).token;
  }
  async function serverPost(path, body) {
    const token = await csrfToken();
    return root.fetch(apiUrl(path), { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json", "X-CSRF-TOKEN": token }, body: JSON.stringify(body || {}) });
  }
  function readIdentityCookie() {
    const match = /(?:^|;\s*)safepermit_identity=([^;]+)/.exec(root.document.cookie);
    if (!match) return null;
    try {
      const b64 = match[1].replace(/-/g, "+").replace(/_/g, "/");
      const bytes = Uint8Array.from(root.atob(b64 + "=".repeat((4 - b64.length % 4) % 4)), char => char.charCodeAt(0));
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch (_) { return null; }
  }
  function serverAccount() {
    const identity = readIdentityCookie();
    if (!identity || !identity.id) return null;
    const workspace = (identity.workspaces || [])[0] || "";
    const role = Object.keys(roles).find(key => roles[key] === workspace) || "";
    return { id: identity.id, name: identity.fullName, email: identity.email, role, workspaceRole: workspace, status: "Active", createdAt: "server",
      mustChangePassword: identity.mustChangePassword === true, site: "", phone: "" };
  }
  async function errorFrom(response, fallback) {
    let body = null;
    try { body = await response.json(); } catch (_) { /* no JSON body */ }
    return passwordError((body && body.message) || fallback, (body && body.code) || "ERROR");
  }
  async function serverSignIn(email, password, rememberMe) {
    let response;
    try { response = await serverPost("login", { email, password, rememberMe: rememberMe === true }); } catch (_) { return { ok: false, reason: "error" }; }
    if (response.status === 401) return { ok: false, reason: "invalid-credentials" };
    if (response.status === 429) return { ok: false, reason: "rate-limited" };
    if (!response.ok) return { ok: false, reason: "error" };
    const body = await response.json();
    // Password accepted, second factor still owed: no session exists yet (the server set only its short partial cookie).
    if (body && (body.mfa === "CODE_REQUIRED" || body.mfa === "SETUP_REQUIRED")) return { ok: false, reason: "mfa", mfa: body.mfa };
    return routeFor(body);
  }
  /** Where a signed-in account goes, from the /api/auth/me body (also used after the second sign-in step). */
  function routeFor(me) {
    const workspace = ((me && me.workspaces) || [])[0];
    if (!workspace) return { ok: false, reason: "no-workspace" };
    return { ok: true, role: workspace, requiresPasswordChange: me.mustChangePassword === true,
      route: me.mustChangePassword === true ? url("auth/reset-password/?mode=first-login") : url(workspace + "/dashboard/") };
  }
  async function serverSignOut() {
    try { await serverPost("logout"); } catch (_) { /* the server session may already be gone */ }
    try { root.localStorage.removeItem("safePermitCurrentRole"); } catch (_) { /* optional */ }
    root.location.href = url("auth/login/");
  }
  const ITERATIONS = 210000;
  function passwordError(message, code) { const error = Error(message); error.code = code; return error; }
  function validatePassword(password) {
    return typeof password === "string" && password.length >= 8 && password.length <= 128 && /[A-Z]/.test(password) && /\d/.test(password);
  }
  function randomHex(length) {
    if (!root.crypto?.getRandomValues) throw passwordError("Password tools require HTTPS or localhost.", "CRYPTO_UNAVAILABLE");
    return Array.from(root.crypto.getRandomValues(new Uint8Array(length)), value => value.toString(16).padStart(2, "0")).join("");
  }
  function generateInitialPassword() { return "Sp9!" + randomHex(8); }
  function validCredential(value) {
    return value && value.algorithm === "PBKDF2-SHA-256" && value.iterations === ITERATIONS &&
      /^[a-f0-9]{32}$/.test(value.id) && /^[a-f0-9]{32}$/.test(value.salt) && /^[a-f0-9]{64}$/.test(value.hash);
  }
  async function derive(password, salt) {
    if (!root.crypto?.subtle) throw passwordError("Password tools require HTTPS or localhost.", "CRYPTO_UNAVAILABLE");
    const key = await root.crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
    const bits = await root.crypto.subtle.deriveBits({ name:"PBKDF2", hash:"SHA-256", iterations:ITERATIONS,
      salt:Uint8Array.from(salt.match(/../g), value => parseInt(value, 16)) }, key, 256);
    return Array.from(new Uint8Array(bits), value => value.toString(16).padStart(2, "0")).join("");
  }
  async function createCredential(password) {
    if (!validatePassword(password)) throw passwordError("Use 8–128 characters with an uppercase letter and a number.", "PASSWORD_POLICY");
    const salt = randomHex(16);
    return { algorithm:"PBKDF2-SHA-256", iterations:ITERATIONS, id:randomHex(16), salt, hash:await derive(password, salt) };
  }
  async function matchesPassword(password, credential) {
    if (!validCredential(credential) || typeof password !== "string" || password.length > 128) return false;
    const hash = await derive(password, credential.salt);
    let difference = 0;
    for (let i = 0; i < hash.length; i++) difference |= hash.charCodeAt(i) ^ credential.hash.charCodeAt(i);
    return difference === 0;
  }

  function listUsers() {
    if (serverMode) return []; // the directory belongs to the server (/api/admin/users); browser-local accounts are not used in server mode
    const raw = root.localStorage.getItem(USERS);
    if (raw === null) return [];
    let users;
    try { users = JSON.parse(raw); } catch (_) { throw Error("Account records cannot be read. Please contact your administrator."); }
    if (!Array.isArray(users) || users.some(user => !user || typeof user.id !== "string" || !user.id.trim() ||
        typeof user.email !== "string" || !user.email.trim() || !Object.prototype.hasOwnProperty.call(roles, user.role) ||
        (user.retiredLoginEmails !== undefined && (!Array.isArray(user.retiredLoginEmails) || user.retiredLoginEmails.some(value => typeof value !== "string" || !value.trim()))) ||
        (user.mustChangePassword !== undefined && typeof user.mustChangePassword !== "boolean") ||
        (user.passwordCredential !== undefined && !validCredential(user.passwordCredential)))) {
      throw Error("Account records cannot be read. Please contact your administrator.");
    }
    if (new Set(users.map(user => normalize(user.id))).size !== users.length ||
        new Set(users.map(user => normalize(user.email))).size !== users.length) {
      throw Error("Account records cannot be read. Please contact your administrator.");
    }
    return clone(users);
  }

  function sessionAccount() {
    if (serverMode) return serverAccount();
    const raw = root.sessionStorage.getItem(SESSION);
    if (raw === null) return null;
    let session;
    try { session = JSON.parse(raw); } catch (_) { throw Error("Your sign-in session is unavailable. Please sign in again."); }
    const account = listUsers().find(user => user.id === session?.userId && normalize(user.email) === session?.email);
    if (!account || account.status !== "Active" || (account.passwordCredential && session.credentialId !== account.passwordCredential.id)) throw Error("Your sign-in session is unavailable. Please sign in again.");
    return { ...account, workspaceRole: roles[account.role] };
  }

  async function signIn(email, password, rememberMe) {
    if (serverMode) return serverSignIn(email, password, rememberMe);
    const account = listUsers().find(user => normalize(user.email) === normalize(email));
    if (!account) {
      // A retired real-account address must not fall through to role-word sample sign-in.
      if (listUsers().some(user => Array.isArray(user.retiredLoginEmails) && user.retiredLoginEmails.some(value => normalize(value) === normalize(email))))
        return {ok:false, reason:"invalid-credentials"};
      return null;
    }
    if (account.status !== "Active") return { ok:false, reason:"account-disabled" };
    if (account.createdByAdmin && !account.passwordCredential) return { ok:false, reason:"initial-password-missing" };
    if (account.passwordCredential && !await matchesPassword(password, account.passwordCredential)) return { ok:false, reason:"invalid-credentials" };
    const current = listUsers().find(user => user.id === account.id && normalize(user.email) === normalize(account.email));
    if (!current || current.status !== "Active" || current.passwordCredential?.id !== account.passwordCredential?.id) return { ok:false, reason:"invalid-credentials" };
    const session = JSON.stringify({ userId:current.id, email:normalize(current.email), ...(current.passwordCredential ? {credentialId:current.passwordCredential.id} : {}) });
    root.sessionStorage.setItem(SESSION, session);
    if (root.sessionStorage.getItem(SESSION) !== session) throw Error("Your sign-in session is unavailable. Please sign in again.");
    const role = roles[current.role];
    return { ok:true, role, requiresPasswordChange:current.mustChangePassword === true,
      route:current.mustChangePassword === true ? url("auth/reset-password/?mode=first-login") : url(role + "/dashboard/") };
  }

  async function updatePassword(expectedId, newPassword, currentPassword, firstLogin) {
    const account = sessionAccount();
    if (!account || account.id !== expectedId || account.mustChangePassword !== firstLogin || !account.passwordCredential) {
      throw Error("Your sign-in session is unavailable. Please sign in again.");
    }
    if (!firstLogin && !await matchesPassword(currentPassword, account.passwordCredential)) throw passwordError("Current password is incorrect.", "CURRENT_PASSWORD");
    if (await matchesPassword(newPassword, account.passwordCredential)) throw passwordError("Choose a different password from your current password.", "PASSWORD_REUSED");
    const credential = await createCredential(newPassword);
    const live = sessionAccount();
    if (!live || live.id !== account.id || live.passwordCredential.id !== account.passwordCredential.id || live.mustChangePassword !== firstLogin) throw Error("Account changed. Please sign in again.");
    const users = listUsers(), index = users.findIndex(user => user.id === expectedId);
    const now = new Date().toISOString();
    users[index] = { ...users[index], passwordCredential:credential, mustChangePassword:false,
      ...(firstLogin ? {passwordSetupCompletedAt:now} : {}), passwordChangedAt:now };
    const beforeUsers = root.localStorage.getItem(USERS), beforeSession = root.sessionStorage.getItem(SESSION);
    try {
      root.localStorage.setItem(USERS, JSON.stringify(users));
      root.sessionStorage.setItem(SESSION, JSON.stringify({userId:live.id,email:normalize(live.email),credentialId:credential.id}));
    } catch (error) {
      // Cooperating tab writes have no cross-storage transaction; restore this operation's bytes on failure.
      try { root.localStorage.setItem(USERS, beforeUsers); root.sessionStorage.setItem(SESSION, beforeSession); } catch (_) {}
      throw error;
    }
    return url(roles[users[index].role] + "/dashboard/");
  }
  function writeAccount(action) {
    return root.navigator?.locks?.request ? root.navigator.locks.request('safepermit:account-writes', action) : Promise.resolve().then(action);
  }
  async function serverSetInitialPassword(newPassword) {
    const response = await serverPost("set-initial-password", { newPassword });
    if (!response.ok) throw await errorFrom(response, "The password could not be saved. Please try again.");
    const me = await response.json();
    return url((me.workspaces || [])[0] + "/dashboard/");
  }
  function completePasswordSetup(expectedId, newPassword) {
    if (serverMode) return serverSetInitialPassword(newPassword);
    return writeAccount(() => updatePassword(expectedId, newPassword, null, true));
  }
  async function serverChangePassword(currentPassword, newPassword) {
    const response = await serverPost("change-password", { currentPassword, newPassword });
    if (response.ok) return;
    const error = await errorFrom(response, "The password could not be changed. Please try again.");
    if (error.code === "CURRENT_PASSWORD_INCORRECT") error.code = "CURRENT_PASSWORD"; // the API's name for it; callers know one code in both modes
    throw error;
  }
  function changePassword(currentPassword, newPassword) {
    if (serverMode) return serverChangePassword(currentPassword, newPassword);
    const account = sessionAccount();
    if (!account) return Promise.reject(Error("Your sign-in session is unavailable. Please sign in again."));
    return writeAccount(() => updatePassword(account.id, newPassword, currentPassword, false));
  }

  function changeEmail(newEmail, currentPassword) {
    if (serverMode) return Promise.reject(passwordError('Changing the sign-in email is not available yet.', 'NOT_AVAILABLE'));
    return writeAccount(async () => {
      const account = sessionAccount();
      if (!account?.passwordCredential || account.mustChangePassword !== false) throw passwordError('Sign in to a created account to change its email.', 'ACCOUNT_SESSION');
      if (!validateEmail(newEmail)) throw passwordError('Enter a valid email address.', 'EMAIL_INVALID');
      const email = normalize(newEmail);
      if (email === normalize(account.email)) throw passwordError('Enter a different email address.', 'EMAIL_UNCHANGED');
      if (!await matchesPassword(currentPassword, account.passwordCredential)) throw passwordError('Current password is incorrect.', 'CURRENT_PASSWORD');
      // Re-read identity, credential version and uniqueness after the async password check.
      const live = sessionAccount();
      if (!live || live.id !== account.id || live.createdAt !== account.createdAt || normalize(live.email) !== normalize(account.email) || live.passwordCredential?.id !== account.passwordCredential.id)
        throw passwordError('Account changed. Sign in again before retrying.', 'ACCOUNT_CHANGED');
      const users = listUsers(), index = users.findIndex(user => user.id === live.id);
      if (index < 0 || live.mustChangePassword !== false) throw passwordError('Account changed. Sign in again before retrying.', 'ACCOUNT_CHANGED');
      if (users.some(user => user.id !== live.id && normalize(user.email) === email)) throw passwordError('This email address is already in use.', 'EMAIL_IN_USE');
      const beforeUsers = root.localStorage.getItem(USERS), beforeSession = root.sessionStorage.getItem(SESSION);
      const changed = {...users[index], email, emailChangedAt:new Date().toISOString(),
        retiredLoginEmails:Array.from(new Set([...(users[index].retiredLoginEmails || []), normalize(live.email)]))};
      users[index] = changed;
      const nextUsers = JSON.stringify(users), nextSession = JSON.stringify({userId:live.id,email,credentialId:live.passwordCredential.id});
      try {
        if (root.localStorage.getItem(USERS) !== beforeUsers || root.sessionStorage.getItem(SESSION) !== beforeSession) throw Error('Account storage changed. Retry after signing in again.');
        root.localStorage.setItem(USERS,nextUsers);
        if (root.localStorage.getItem(USERS) !== nextUsers) throw Error('Account persistence could not be confirmed.');
        root.sessionStorage.setItem(SESSION,nextSession);
        if (root.sessionStorage.getItem(SESSION) !== nextSession) throw Error('Session persistence could not be confirmed.');
      } catch (error) {
        // Best effort across two browser stores; never replace unrelated newer writes.
        try { if (root.localStorage.getItem(USERS) === nextUsers) root.localStorage.setItem(USERS,beforeUsers); } catch (_) {}
        try { if (root.sessionStorage.getItem(SESSION) === nextSession) root.sessionStorage.setItem(SESSION,beforeSession); } catch (_) {}
        throw error;
      }
      return {id:changed.id,name:changed.name,email:changed.email,role:changed.role,workspaceRole:roles[changed.role]};
    });
  }

  function clearSession() {
    if (serverMode) return; // the session cookie belongs to the server; signing out calls /api/auth/logout
    root.sessionStorage.removeItem(SESSION);
  }
  function guardWorkspace(requestedRole) {
    if (serverMode) {
      // The server already refuses a page to the wrong role; this only keeps a stale tab from showing the wrong identity.
      const known = serverAccount();
      if (!known) return url("auth/login/?reason=sign-in-required");
      if (known.mustChangePassword) return url("auth/reset-password/?mode=first-login");
      if (requestedRole && requestedRole !== known.workspaceRole) return url(known.workspaceRole + "/dashboard/");
      return "";
    }
    try {
      const account = sessionAccount();
      if (account?.mustChangePassword === true) return url("auth/reset-password/?mode=first-login");
      if (account && requestedRole && requestedRole !== account.workspaceRole) return url(account.workspaceRole + "/dashboard/");
      // Once an Admin account created through the Admin page is active and has set its own password the system has been set up (bundled sample accounts do not count): a visitor who is not signed in cannot read a workspace page. Before that,
      // the account-free demo (and the demo Admin that creates the first accounts) is unchanged, as is a demo role picked on the sign-in
      // page. Real authorization is still the backend's job.
      if (!account && requestedRole && !root.localStorage.getItem("safePermitCurrentRole") && listUsers().some(user => user.role === "Admin" && user.status === "Active" && user.createdByAdmin === true && user.passwordCredential && user.mustChangePassword !== true)) return url("auth/login/?reason=sign-in-required");
      return "";
    } catch (_) { return url("auth/login/?reason=account-session"); }
  }
  function profileKey(role) {
    const account = sessionAccount();
    if (account) return "safePermitProfile:v1:" + encodeURIComponent(account.id) + ":" + encodeURIComponent(account.createdAt || "legacy");
    return "safePermit" + role[0].toUpperCase() + role.slice(1) + "Profile";
  }
  function profileData(role) {
    let value;
    try { value = JSON.parse(root.localStorage.getItem(profileKey(role)) || "null"); } catch (_) { return {}; }
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
  }
  function initials(name) { return String(name || "User").trim().split(/\s+/).slice(0, 2).map(word => word[0]).join("").toUpperCase(); }
  function profileInitials(fallback) {
    const account = sessionAccount();
    return account ? initials(profileData(account.workspaceRole).fullName || account.name) : fallback;
  }
  function applyIdentity() {
    let account;
    try { account = sessionAccount(); } catch (_) { return; }
    if (!account || !root.document.querySelector || !root.location.pathname.startsWith(new URL(account.workspaceRole + "/", base).pathname)) return;
    const preferences = profileData(account.workspaceRole);
    const name = account.workspaceRole === "admin" && preferences.fullName ? preferences.fullName : account.name;
    function text(node, value) {
      if (!node) return;
      node.removeAttribute("data-i18n-text");node.setAttribute("data-i18n-ignore", "");node.textContent = String(value || "—");
    }
    const sidebar = root.document.getElementById(account.workspaceRole + "Sidebar");
    const top = sidebar?.firstElementChild;
    const sourceProfile = top && Array.from(top.children).find(node => node.tagName !== "BUTTON" && node.querySelector("strong"));
    text(sourceProfile?.querySelector("strong"), name);
    text(sidebar?.querySelector(".sp-session-account strong"), name);
    root.document.querySelectorAll(".sp-session-dropdown-name").forEach(node => text(node, name));
    root.document.querySelectorAll(".sp-session-dropdown-email").forEach(node => {text(node, account.email);node.hidden=false;});
    sidebar?.querySelectorAll('[class*="avatar"]').forEach(node => {
      // An avatar that already shows the profile photo keeps no initials on top of it.
      if (!node.querySelector("img") && node.children.length === 0 && !node.style.backgroundImage) text(node, initials(name));
    });
    if (!/\/profile\/(?:index\.html)?$/.test(root.location.pathname)) return;
    root.document.querySelectorAll(".profile-hero__identity h2, .profile-identity__details h2, #adminIdentityName, #adminSidebarName").forEach(node => text(node, name));
    const values = {fullName:name, employeeId:account.id, department:account.department, role:account.role, systemRole:account.role,
      accessScope:account.site, accountStatus:account.status, email:account.email, phone:preferences.phone || account.phone,
      emergencyName:account.emergencyName || "", emergencyPhone:account.emergencyPhone || ""};
    for (const [id,value] of Object.entries(values)) {
      const input = root.document.getElementById(id);
      if (input && (input.readOnly || input.disabled || !input.dataset.spAccountInitialized)) {
        input.value = String(value || "");input.dataset.spAccountInitialized = "true";
      }
    }
    text(root.document.getElementById("profileDisplayEmail"), account.email);
    const meta = {employee_id:account.id, department:account.department, role:account.role, primary_site:account.site, account_status:account.status, access_scope:account.site};
    root.document.querySelectorAll(".profile-side-list > div, .admin-profile-side-list > div, .profile-hero__meta > div").forEach(row => {
      const key = row.querySelector("[data-i18n-text]")?.getAttribute("data-i18n-text").split(".").pop();
      if (!Object.prototype.hasOwnProperty.call(meta, key)) return;
      const value = row.querySelector("strong");
      text(value, meta[key]);
      // Role and account status are system words, not personal data: leave them to the language layer.
      if (value && (key === "role" || key === "account_status")) value.removeAttribute("data-i18n-ignore");
    });
    root.document.querySelectorAll(".profile-identity__badges > span:first-child, .admin-profile-identity__badges > span:first-child").forEach(node => { text(node, account.department); node.hidden = !account.department; });
    // The header badge must say what the account record says, not a bundled "All Sites".
    text(root.document.getElementById("profileScopeBadge"), account.site);
    const scope = root.document.getElementById("profileScopeBadge");
    if (scope) scope.hidden = !account.site;
    for (const id of ["profileAvatarText","sidebarAvatarText","picturePreviewText","profileInitials"]) text(root.document.getElementById(id), initials(name));
    root.document.querySelectorAll("#profileImage,#profileAvatarImage,#sidebarAvatarImage,#picturePreviewImage").forEach(image => {image.removeAttribute("data-i18n-alt");image.alt = name;});
  }
  root.SafePermitAccounts = Object.freeze({ listUsers, signIn, routeFor, sessionAccount, completePasswordSetup, changePassword, createCredential,
    generateInitialPassword, validatePassword, validateEmail, changeEmail, clearSession, guardWorkspace, profileKey, profileData, profileInitials, applyIdentity });
  root.document.addEventListener("safepermit:signout", function (event) {
    if (serverMode) { event.preventDefault(); serverSignOut(); return; } // cancelling lets the call finish before leaving the page
    try { clearSession(); } catch (_) {}
  });
  function guardCurrentWorkspace() {
    const relative = root.location.pathname.slice(base.pathname.length);
    if (!/^(worker|supervisor|safety|admin)\//.test(relative)) return;
    const destination = guardWorkspace(relative.split("/")[0]);
    if (destination) root.location.replace(destination);
  }
  function identityKey() {
    try { const account = sessionAccount(); return account ? account.id + ":" + (account.createdAt || "legacy") : "sample"; }
    catch (_) { return "unavailable"; }
  }
  const loadedIdentity = identityKey();
  root.addEventListener("pageshow", function (event) {
    if (event.persisted && identityKey() !== loadedIdentity) { root.location.reload(); return; }
    guardCurrentWorkspace();applyIdentity();
  });
  root.addEventListener("storage", function (event) { if (event.key === USERS) guardCurrentWorkspace(); });
  root.document.addEventListener("safepermit:languagechange", applyIdentity);
  root.document.addEventListener("safepermit:profilechange", applyIdentity);
  root.document.addEventListener("safepermit:i18nready", applyIdentity);
  try { applyIdentity(); } catch (_) { /* The workspace guard handles unavailable sessions. */ }
})(window);
