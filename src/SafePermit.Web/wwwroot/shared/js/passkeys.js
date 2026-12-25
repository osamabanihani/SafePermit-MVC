/* Sign-in with the device's own fingerprint or face check (passkeys, WebAuthn), and the person's list of such devices.
 *
 * The device checks the person and signs a one-time challenge; the server checks the signature (/api/auth/passkeys). No fingerprint or face data reaches this
 * page or the server. The window that asks for the finger or the face belongs to the device, not to this page.
 *
 * Loaded by shared.js (window.SafePermitLoadPasskeys) and by platform-owner/owner.js on the sign-in and profile pages.
 *
 * Contract:
 *   ready() → Promise<module|null>      this module with its styles in place, or null where the installation has the feature switched off; ask this first
 *   supported() → Promise<boolean>      this browser, device and address can do it
 *   signInButton({ after, rememberMe, onStart, onDone(me), onFail({ en, ar }) })   adds "or" and the button after an element, only where supported
 *   panel({ signInUrl }) → { element }  the devices list for a profile page
 */
(function (root) {
  "use strict";
  if (root.SafePermitPasskeys) return;
  const doc = root.document, script = doc.currentScript;
  const api = new URL("../../api/auth/", script.src).href, styles = new URL("../css/passkeys.css", script.src).href;
  const arabic = () => doc.documentElement.lang === "ar";

  const M = {
    or: ["or", "أو"],
    signIn: ["Sign in with fingerprint or face", "الدخول ببصمة الجهاز أو الوجه"],
    waiting: ["Waiting for your device…", "بانتظار جهازك…"],
    waitingNote: ["Use your finger or look at the camera in your device's window.", "ضع إصبعك أو انظر إلى الكاميرا في نافذة جهازك."],
    title: ["Fingerprint or face sign-in devices", "أجهزة الدخول بالبصمة أو الوجه"],
    intro: ["Sign in without a password from the devices you add here. Your fingerprint and face stay on your device and never reach SafePermit.", "ادخل بدون كلمة مرور من الأجهزة التي تضيفها هنا. بصمتك وصورة وجهك تبقى على جهازك ولا تصل إلى SafePermit."],
    empty: ["No devices added yet.", "لم تضف أي جهاز بعد."],
    addedOn: ["Added on {date}", "أُضيف في {date}"],
    remove: ["Remove", "حذف"],
    confirmRemove: ["Confirm removal", "تأكيد الحذف"],
    pressAgain: ["Press again to remove “{name}”.", "اضغط مرة ثانية لحذف «{name}»."],
    add: ["Add this device", "إضافة هذا الجهاز"],
    deviceName: ["Device name", "اسم الجهاز"],
    currentPassword: ["Current password", "كلمة المرور الحالية"],
    code: ["6-digit code from your authenticator app", "الرمز المكوّن من 6 أرقام من تطبيق المصادقة"],
    next: ["Continue", "متابعة"],
    cancel: ["Cancel", "إلغاء"],
    added: ["“{name}” added. You can sign in from it with your fingerprint or face.", "أُضيف «{name}». يمكنك الدخول منه بالبصمة أو الوجه."],
    removed: ["“{name}” removed. It can no longer sign in with a fingerprint or face.", "حُذف «{name}». لن يدخل بالبصمة بعد الآن."],
    unsupported: ["This device or browser cannot add a fingerprint or face here. You can still remove a device from the list.", "لا يمكن إضافة بصمة أو وجه من هذا الجهاز أو المتصفح. ما زال بإمكانك حذف جهاز من القائمة."],
    numericAddress: ["Browsers do not allow this on a numeric address. To add this device, open SafePermit from:", "المتصفح لا يسمح بهذه الميزة على عنوان رقمي. لإضافة هذا الجهاز افتح SafePermit من:"],
    enterName: ["Enter a device name of up to 60 characters.", "أدخل اسمًا للجهاز لا يزيد على 60 حرفًا."],
    enterPassword: ["Enter your current password.", "أدخل كلمة المرور الحالية."],
    badPassword: ["The current password is not correct.", "كلمة المرور الحالية غير صحيحة."],
    badCode: ["That code is not correct or was already used.", "الرمز غير صحيح أو استُخدم من قبل."],
    locked: ["Too many incorrect attempts. Try again later.", "محاولات خاطئة كثيرة. حاول لاحقًا."],
    limited: ["Too many attempts. Wait a minute and try again.", "محاولات كثيرة. انتظر دقيقة ثم حاول مجددًا."],
    full: ["You already have 10 devices. Remove one first.", "لديك 10 أجهزة. احذف واحدًا أولًا."],
    already: ["This device is already in your list.", "هذا الجهاز موجود في قائمتك."],
    notAdded: ["This device was not added. Try again.", "لم يُضف هذا الجهاز. حاول مجددًا."],
    notFinishedAdding: ["The check on your device was not completed, so nothing was added.", "لم يكتمل التحقق على جهازك، لذلك لم يُضف شيء."],
    notFinished: ["The check on your device was not completed. Try again or use your password. If you have not added this device yet, add it from your profile.", "لم يكتمل التحقق على جهازك. حاول مجددًا أو ادخل بكلمة المرور. إذا لم تضف هذا الجهاز بعد، فأضفه من ملفك الشخصي."],
    refused: ["This device could not sign you in. Use your email and password.", "لم يُقبل الدخول من هذا الجهاز. ادخل بالبريد وكلمة المرور."],
    gone: ["This device is no longer in your list.", "هذا الجهاز لم يعد في قائمتك."],
    sessionEnded: ["Your session has ended. Sign in again to continue.", "انتهت جلستك. ادخل مجددًا للمتابعة."],
    signInAgain: ["Sign in again", "ادخل مجددًا"],
    failed: ["Could not reach SafePermit. Check your connection and try again.", "تعذّر الوصول إلى SafePermit. تحقّق من الاتصال وحاول مجددًا."],
    unavailable: ["Your devices could not be loaded. Reload the page to try again.", "تعذّر تحميل أجهزتك. أعد تحميل الصفحة للمحاولة مجددًا."],
  };
  const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, key) => values[key]);
  const both = key => ({ en: M[key][0], ar: M[key][1] });
  const text = key => M[key][arabic() ? 1 : 0];
  const problem = (key, status) => Object.assign(Error(key), { key, status });

  // ---------------------------------------------------------------- the device
  const loopbackNumber = /^(?:127(?:\.\d+){3}|\[::1\])$/.test(root.location.hostname);
  const numericHost = /^[\d.]+$|^\[/.test(root.location.hostname);
  async function supported() {
    // Browsers refuse this on a numeric address, although they report the device as ready there.
    if (numericHost || !root.isSecureContext || !root.navigator.credentials || !root.PublicKeyCredential) return false;
    try { return await root.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch (_) { return false; }
  }
  const toBytes = value => Uint8Array.from(root.atob(value.replace(/-/g, "+").replace(/_/g, "/")), char => char.charCodeAt(0));
  const toText = buffer => root.btoa(Array.from(new Uint8Array(buffer), byte => String.fromCharCode(byte)).join("")).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const known = list => (list || []).map(item => ({ ...item, id: toBytes(item.id) }));
  function answer(credential, response) {
    return { id: credential.id, rawId: toText(credential.rawId), type: credential.type, authenticatorAttachment: credential.authenticatorAttachment, clientExtensionResults: {}, response };
  }
  async function create(options) {
    const credential = await root.navigator.credentials.create({ publicKey: { ...options, hints: ["client-device"], challenge: toBytes(options.challenge),
      user: { ...options.user, id: toBytes(options.user.id) }, excludeCredentials: known(options.excludeCredentials) } });
    const r = credential.response;
    return answer(credential, { clientDataJSON: toText(r.clientDataJSON), attestationObject: toText(r.attestationObject), transports: r.getTransports ? r.getTransports() : [] });
  }
  async function get(options) {
    const credential = await root.navigator.credentials.get({ publicKey: { ...options, hints: ["client-device"], challenge: toBytes(options.challenge), allowCredentials: known(options.allowCredentials) } });
    const r = credential.response;
    return answer(credential, { clientDataJSON: toText(r.clientDataJSON), authenticatorData: toText(r.authenticatorData), signature: toText(r.signature), userHandle: r.userHandle ? toText(r.userHandle) : null });
  }

  // ---------------------------------------------------------------- the server
  /** The body of a successful answer; throws an error carrying the server's code and status, or "failed" when there was no answer. */
  async function call(method, path, body) {
    let response, data = null;
    try {
      const headers = { Accept: "application/json" };
      if (method !== "GET") {
        headers["X-CSRF-TOKEN"] = (await (await root.fetch(api + "csrf", { credentials: "same-origin", cache: "no-store" })).json()).token;
        headers["Content-Type"] = "application/json";
      }
      response = await root.fetch(api + "passkeys" + path, { method, credentials: "same-origin", cache: "no-store", headers, body: method === "POST" ? JSON.stringify(body || {}) : undefined });
    } catch (_) { throw problem("failed", 0); }
    try { data = await response.json(); } catch (_) { /* no body */ }
    if (response.ok) return data;
    const code = data && data.code;
    throw problem(response.status === 429 ? "limited" : { CURRENT_PASSWORD_INCORRECT: "badPassword", MFA_CODE_INVALID: "badCode", ACCOUNT_LOCKED: "locked", PASSKEY_LIMIT: "full",
      PASSKEY_NOT_ADDED: "notAdded", INVALID_DEVICE_NAME: "enterName", PASSKEY_REFUSED: "refused", PASSKEY_NOT_FOUND: "gone" }[code] || (response.status === 401 ? "sessionEnded" : "failed"), response.status);
  }

  function el(tag, cls, key) {
    const node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (key) { node.dataset.pkText = key; node.textContent = text(key); }
    return node;
  }
  function relabel(scope) {
    scope.querySelectorAll("[data-pk-text]").forEach(node => { node.textContent = text(node.dataset.pkText); });
  }

  // ---------------------------------------------------------------- sign-in pages
  const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M5 8.5a8 8 0 0 1 14 0M3.8 13a8.2 8.2 0 0 1 .3-2.3M20.2 13c0 2-.2 3.6-.6 5M8 19.6c.5-1.6.8-3.8.8-6.6a3.2 3.2 0 0 1 6.4 0c0 3-.3 5.6-1 7.8M12 13c0 3.2-.4 5.9-1.2 8.2M5.2 17.5c.3-1.3.4-2.8.4-4.5a6.4 6.4 0 0 1 12.8 0c0 1.2 0 2.3-.1 3.4"/></svg>';
  async function signInButton(options) {
    if (!await supported()) return null;
    const box = el("div", "sp-passkey");
    const button = el("button", "sp-passkey__button");
    button.type = "button";
    button.id = "passkeySignIn";
    button.innerHTML = ICON; // a constant drawing
    const label = el("span", "", "signIn"), note = el("p", "sp-passkey__note");
    note.setAttribute("role", "status");
    button.append(label);
    box.append(el("p", "sp-passkey__or", "or"), button, note);
    options.after.after(box);
    doc.addEventListener("safepermit:languagechange", () => relabel(box));
    const show = busy => {
      button.disabled = busy;
      label.dataset.pkText = busy ? "waiting" : "signIn";
      if (busy) { button.setAttribute("aria-busy", "true"); note.dataset.pkText = "waitingNote"; } else { button.removeAttribute("aria-busy"); delete note.dataset.pkText; note.textContent = ""; }
      relabel(box);
    };
    button.addEventListener("click", async () => {
      // The page says no while its own sign-in is running.
      if (button.disabled || options.onStart() === false) return;
      show(true);
      try {
        const challenge = await call("POST", "/sign-in/options");
        let signed;
        try { signed = await get(challenge); } catch (_) { throw problem("notFinished"); }
        const me = await call("POST", "/sign-in", { credential: signed, rememberMe: options.rememberMe ? options.rememberMe() === true : false });
        await options.onDone(me);
      } catch (error) { options.onFail(both(error.key || "failed")); }
      show(false);
    });
    return button;
  }

  // ---------------------------------------------------------------- profile pages
  function guessName() {
    const agent = root.navigator.userAgent;
    const kind = [[/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Android"], [/Windows/, "Windows"], [/Macintosh/, "Mac"]].find(([pattern]) => pattern.test(agent));
    return kind ? kind[1] : "";
  }

  function panel(options) {
    const signInUrl = options && options.signInUrl;
    const section = el("section", "sp-passkeys");
    section.id = "device-sign-in";
    section.setAttribute("aria-labelledby", "spDevicesTitle");
    section.hidden = true;
    const title = el("h2", "sp-passkeys__title", "title");
    title.id = "spDevicesTitle";
    const list = el("ul", "sp-passkeys__list"), empty = el("p", "sp-passkeys__empty", "empty"), actions = el("div", "sp-passkeys__actions");
    const message = el("p", "sp-passkeys__message");
    message.id = "spDevicesMessage";
    message.setAttribute("role", "status");
    message.tabIndex = -1;
    section.append(title, el("p", "sp-passkeys__intro", "intro"), list, empty, actions, message);

    let busy = false, codeRequired = false, canAdd = false, said = null;
    const formatDate = iso => new Intl.DateTimeFormat("en-GB").format(new Date(iso));
    function say(key, kind, values) {
      said = key ? { key, values: values || {} } : null;
      message.dataset.state = kind || "";
      message.textContent = said ? fill(text(key), said.values) : "";
    }
    function setBusy(on) {
      busy = on;
      section.setAttribute("aria-busy", String(on));
      section.querySelectorAll("button, input").forEach(control => { control.disabled = on; });
    }
    function label() {
      relabel(section);
      section.querySelectorAll("[data-pk-date]").forEach(node => { node.textContent = fill(text("addedOn"), { date: formatDate(node.dataset.pkDate) }); });
      section.querySelectorAll("[data-pk-remove]").forEach(node => { node.setAttribute("aria-label", node.textContent + ": " + node.dataset.pkRemove); });
      if (said) message.textContent = fill(text(said.key), said.values);
    }
    doc.addEventListener("safepermit:languagechange", label);

    function failed(error) {
      say(error.key || "failed", "error");
      if (error.key === "sessionEnded") {
        const link = el("a", "sp-btn sp-btn--primary", "signInAgain");
        if (signInUrl) { link.href = signInUrl; actions.replaceChildren(link); }
      }
      message.focus();
    }

    function row(device) {
      const item = el("li", "sp-passkeys__device"), about = el("div"), name = el("strong"), typed = el("bdi"), added = el("small"), remove = el("button", "sp-passkeys__remove", "remove");
      typed.textContent = device.name; name.append(typed); // the name keeps its own direction and stands on the page's side
      added.dataset.pkDate = device.addedAt;
      remove.type = "button"; remove.dataset.pkRemove = device.name;
      const arm = on => { remove.dataset.pkText = on ? "confirmRemove" : "remove"; remove.classList.toggle("is-armed", on); label(); };
      remove.addEventListener("click", async () => {
        if (busy) return;
        if (!remove.classList.contains("is-armed")) { arm(true); say("pressAgain", "", { name: device.name }); return; }
        setBusy(true);
        try { await call("DELETE", "/" + device.id); await refresh(); say("removed", "success", { name: device.name }); }
        catch (error) { if (error.key === "gone") await refresh().catch(() => {}); setBusy(false); failed(error); return; }
        setBusy(false);
        message.focus();
      });
      // Looking elsewhere takes the question back. A press that is being carried out (busy) also moves the focus, and is left alone.
      remove.addEventListener("blur", () => { if (!busy && remove.classList.contains("is-armed")) { arm(false); if (said && said.key === "pressAgain") say(""); } });
      about.append(name, added);
      item.append(about, remove);
      return item;
    }

    function field(id, key, type, attributes) {
      const wrap = el("div", "sp-passkeys__field"), tag = el("label", "", key), input = el("input");
      tag.htmlFor = id; input.id = id; input.type = type;
      Object.entries(attributes).forEach(([name, value]) => input.setAttribute(name, value));
      input.setAttribute("aria-describedby", message.id);
      wrap.append(tag, input);
      return { wrap, input };
    }
    function openForm() {
      say("");
      const form = el("form", "sp-passkeys__form");
      form.noValidate = true;
      const name = field("spDeviceName", "deviceName", "text", { maxlength: "60", autocomplete: "off", required: "" });
      name.input.value = guessName();
      const password = field("spDevicePassword", "currentPassword", "password", { maxlength: "128", autocomplete: "current-password", required: "" });
      const code = codeRequired ? field("spDeviceCode", "code", "text", { maxlength: "10", inputmode: "numeric", autocomplete: "one-time-code", dir: "ltr", required: "" }) : null;
      const next = el("button", "sp-btn sp-btn--primary", "next"), cancel = el("button", "sp-btn sp-btn--secondary", "cancel"), buttons = el("div", "sp-passkeys__buttons");
      next.type = "submit"; cancel.type = "button";
      cancel.addEventListener("click", () => { if (busy) return; say(""); offer(); actions.querySelector("button").focus(); });
      buttons.append(next, cancel);
      form.append(name.wrap, password.wrap, ...(code ? [code.wrap] : []), buttons);
      const wrong = (target, key) => { target.input.setAttribute("aria-invalid", "true"); say(key, "error"); target.input.focus(); };
      form.addEventListener("submit", async event => {
        event.preventDefault();
        if (busy) return;
        [name, password, code].forEach(f => f && f.input.removeAttribute("aria-invalid"));
        const deviceName = name.input.value.trim();
        if (!deviceName) return wrong(name, "enterName");
        if (!password.input.value) return wrong(password, "enterPassword");
        if (code && !code.input.value.trim()) return wrong(code, "badCode");
        setBusy(true);
        say("waitingNote");
        try {
          const challenge = await call("POST", "/register/options", { currentPassword: password.input.value, code: code ? code.input.value.trim() : null });
          let made;
          try { made = await create(challenge); } catch (error) { throw problem(error && error.name === "InvalidStateError" ? "already" : "notFinishedAdding"); }
          await call("POST", "/register", { name: deviceName, credential: made });
          await refresh();
          say("added", "success", { name: deviceName });
          offer();
          setBusy(false);
          message.focus();
        } catch (error) {
          setBusy(false);
          password.input.value = "";
          if (error.key === "badPassword") wrong(password, "badPassword");
          else if (error.key === "badCode" && code) wrong(code, "badCode");
          else failed(error);
        }
      });
      actions.replaceChildren(form);
      name.input.focus();
    }
    /** What stands under the list: the add button, or why this browser cannot add. */
    function offer() {
      if (canAdd) {
        const add = el("button", "sp-btn sp-btn--primary", "add");
        add.type = "button"; add.id = "spDeviceAdd";
        add.addEventListener("click", () => { if (!busy) openForm(); });
        actions.replaceChildren(add);
        return;
      }
      const note = el("p", "sp-passkeys__note", loopbackNumber ? "numericAddress" : "unsupported");
      actions.replaceChildren(note);
      if (loopbackNumber) {
        const link = el("a"), address = new URL(root.location.href);
        address.hostname = "safepermit.localhost"; // every *.localhost name is this computer
        link.href = address.href; link.textContent = address.origin; link.dir = "ltr";
        actions.append(link);
      }
    }
    async function refresh() {
      const state = await call("GET", "");
      codeRequired = state.codeRequired === true;
      list.replaceChildren(...state.devices.map(row));
      list.hidden = !state.devices.length;
      empty.hidden = !!state.devices.length;
      label();
    }
    (async () => {
      canAdd = await supported();
      try { await refresh(); offer(); }
      catch (error) { empty.hidden = list.hidden = true; if (error.key === "sessionEnded") failed(error); else say("unavailable", "error"); }
      section.hidden = false;
    })();
    return { element: section };
  }

  // ---------------------------------------------------------------- the installation's switch
  let asked;
  function ready() {
    asked = asked || (async () => {
      try {
        const response = await root.fetch(api + "capabilities", { credentials: "same-origin", headers: { Accept: "application/json" } });
        if (!response.ok || (await response.json()).passkeys !== true) return null;
        await new Promise((resolve, reject) => {
          const link = el("link");
          link.rel = "stylesheet"; link.href = styles; link.onload = resolve; link.onerror = reject;
          doc.head.append(link);
        });
        return root.SafePermitPasskeys;
      } catch (error) { console.error("Fingerprint or face sign-in unavailable", error); return null; }
    })();
    return asked;
  }

  root.SafePermitPasskeys = Object.freeze({ ready, supported, signInButton, panel });
})(window);
