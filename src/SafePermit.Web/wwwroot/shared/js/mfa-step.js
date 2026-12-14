/* Second sign-in step: authenticator app (TOTP). Used by the company sign-in page and the platform-owner sign-in page after the server
 * answered the password step with { mfa: "CODE_REQUIRED" | "SETUP_REQUIRED" }. The server decides everything: this panel only asks.
 * Until the server accepts a code there is no session cookie, so no workspace or API opens.
 *
 * Secrets (the setup key and QR, typed codes, recovery codes) exist only in this panel's DOM while it is open. They are never put in the
 * address bar, history, localStorage/sessionStorage, the console or any analytics, and the panel removes them when it closes.
 *
 * Contract:
 *   SafePermitMfa.run({ container, state, onDone(me), onRestart({ en, ar }) }) → { close() }
 *     onDone(me)         the server started the session; me is the /api/auth/me body
 *     onRestart(message) the sign-in must start again from the password (expired step, locked account, unknown outcome, or the user asked)
 */
(function (root) {
  "use strict";
  if (root.SafePermitMfa) return;
  const doc = root.document;
  const api = new URL("../../api/auth/", doc.currentScript.src).href;
  const arabic = () => doc.documentElement.lang === "ar";

  const M = {
    codeTitle: ["Enter your authenticator code", "أدخل رمز تطبيق المصادقة"],
    codeIntro: ["Open your authenticator app and enter the 6-digit code shown for SafePermit.", "افتح تطبيق المصادقة وأدخل الرمز المكوّن من 6 أرقام الظاهر لـ SafePermit."],
    codeLabel: ["Authenticator code", "رمز المصادقة"],
    recoveryLabel: ["Recovery code", "رمز الاسترداد"],
    recoveryIntro: ["Enter one of the recovery codes you saved when you set up the app. Each code works once.", "أدخل أحد رموز الاسترداد التي حفظتها عند إعداد التطبيق. كل رمز يعمل مرة واحدة."],
    useRecovery: ["Use a recovery code instead", "استخدم رمز استرداد بدلًا من ذلك"],
    useApp: ["Use the authenticator app instead", "استخدم تطبيق المصادقة بدلًا من ذلك"],
    verify: ["Verify and sign in", "تحقّق وادخل"],
    checking: ["Checking…", "جارٍ التحقق…"],
    restart: ["Start again with your password", "ابدأ من جديد بكلمة المرور"],
    setupTitle: ["Set up two-step sign-in", "إعداد الدخول بخطوتين"],
    setupIntro: ["Your account needs an authenticator app (for example Microsoft Authenticator or Google Authenticator) before it can open.", "يحتاج حسابك إلى تطبيق مصادقة (مثل Microsoft Authenticator أو Google Authenticator) قبل أن يُفتح."],
    setupStart: ["Show my setup code", "اعرض رمز الإعداد"],
    scan: ["1. Scan this code with your authenticator app, or type the key below.", "1. امسح هذا الرمز بتطبيق المصادقة، أو اكتب المفتاح أدناه."],
    keyLabel: ["Setup key", "مفتاح الإعداد"],
    copyKey: ["Copy key", "انسخ المفتاح"],
    openApp: ["Open in authenticator app", "افتح في تطبيق المصادقة"],
    confirmIntro: ["2. Enter the 6-digit code the app now shows.", "2. أدخل الرمز المكوّن من 6 أرقام الذي يظهر الآن في التطبيق."],
    confirm: ["Confirm and continue", "أكّد وتابع"],
    codesTitle: ["Save your recovery codes", "احفظ رموز الاسترداد"],
    codesIntro: ["If you lose your phone, each of these codes lets you sign in once. They are shown only now. Keep them somewhere safe, away from this device.", "إذا فقدت هاتفك، يتيح لك كل رمز من هذه الرموز الدخول مرة واحدة. تظهر الآن فقط. احفظها في مكان آمن بعيدًا عن هذا الجهاز."],
    copyCodes: ["Copy codes", "انسخ الرموز"],
    download: ["Download as text file", "نزّلها كملف نصي"],
    saved: ["I have saved these recovery codes", "حفظت رموز الاسترداد هذه"],
    continue: ["Continue to SafePermit", "تابع إلى SafePermit"],
    copied: ["Copied.", "تم النسخ."],
    copyFailed: ["Copying is not available here. Select the text and copy it.", "النسخ غير متاح هنا. حدّد النص وانسخه."],
    signingIn: ["Signing in…", "جارٍ تسجيل الدخول…"],
    enterCode: ["Enter the 6-digit code.", "أدخل الرمز المكوّن من 6 أرقام."],
    enterRecovery: ["Enter a recovery code (16 letters and digits).", "أدخل رمز استرداد (16 حرفًا ورقمًا)."],
    badCode: ["That code is not correct or was already used. Wait for the next code in the app and try again.", "الرمز غير صحيح أو استُخدم من قبل. انتظر الرمز التالي في التطبيق وحاول مجددًا."],
    badRecovery: ["That recovery code is not correct or was already used.", "رمز الاسترداد غير صحيح أو استُخدم من قبل."],
    badSetupCode: ["That code does not match the setup code. Check the time on your phone and enter the newest code.", "الرمز لا يطابق رمز الإعداد. تحقّق من الوقت على هاتفك وأدخل أحدث رمز."],
    expired: ["This sign-in step has expired. Enter your password again.", "انتهت مهلة خطوة الدخول هذه. أدخل كلمة المرور مجددًا."],
    locked: ["Too many incorrect codes. This account is locked for a while. Try again later or contact your administrator.", "رموز خاطئة كثيرة. هذا الحساب مقفل لفترة. حاول لاحقًا أو تواصل مع المسؤول."],
    limited: ["Too many attempts from this connection. Wait a minute and try again.", "محاولات كثيرة من هذا الاتصال. انتظر دقيقة ثم حاول مجددًا."],
    unconfirmed: ["Setup could not be confirmed. Sign in again: if SafePermit then asks for a code, setup was saved; if it asks you to set up again, it was not.", "تعذّر تأكيد الإعداد. ادخل مجددًا: إذا طلب SafePermit رمزًا فقد حُفظ الإعداد، وإذا طلب الإعداد من جديد فلم يُحفظ."],
    offline: ["Could not reach SafePermit. Check your connection and try again.", "تعذّر الوصول إلى SafePermit. تحقّق من الاتصال وحاول مجددًا."],
    savedNoCodes: ["Two-step sign-in is set up, but the recovery codes could not be shown and cannot be retrieved. Create new recovery codes now under Two-step sign-in on your profile page; until then your authenticator app is the only way to sign in.", "تم إعداد الدخول بخطوتين، لكن تعذّر عرض رموز الاسترداد ولا يمكن استرجاعها. أنشئ رموز استرداد جديدة الآن من قسم «الدخول بخطوتين» في صفحة ملفك الشخصي؛ وإلى ذلك الحين يبقى تطبيق المصادقة الطريقة الوحيدة للدخول."],
    failed: ["Something went wrong. Try again.", "حدث خطأ. حاول مجددًا."],
    leave: ["Your recovery codes are shown only once. Leave anyway?", "تظهر رموز الاسترداد مرة واحدة فقط. هل تغادر على أي حال؟"],
  };
  const text = key => M[key][arabic() ? 1 : 0];
  const pair = key => ({ en: M[key][0], ar: M[key][1] });

  function el(tag, cls, key) {
    const node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (key) { node.dataset.mfaText = key; node.textContent = text(key); }
    return node;
  }

  async function post(path, body) {
    const csrf = await root.fetch(api + "csrf", { credentials: "same-origin", cache: "no-store" });
    if (!csrf.ok) return { status: csrf.status, data: null };
    const token = (await csrf.json()).token;
    const response = await root.fetch(api + path, {
      method: "POST", credentials: "same-origin", cache: "no-store",
      headers: { "Content-Type": "application/json", Accept: "application/json", "X-CSRF-TOKEN": token },
      body: JSON.stringify(body || {}),
    });
    let data = null;
    try { data = await response.json(); } catch (_) { /* no body */ }
    return { status: response.status, data };
  }
  /** True only when the server reports an enrolled factor for the signed-in account; false when it says otherwise or cannot be read. */
  async function enrolledNow() {
    try {
      const response = await root.fetch(api + "mfa", { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
      return response.ok && (await response.json()).enrolled === true;
    } catch (_) { return false; }
  }
  async function signedInAs() {
    try {
      const response = await root.fetch(api + "me", { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
      return response.ok ? await response.json() : null;
    } catch (_) { return null; }
  }

  function run(options) {
    const host = options.container;
    const panel = el("section", "sp-mfa");
    panel.setAttribute("aria-labelledby", "spMfaTitle");
    const title = el("h2", "sp-mfa__title");
    title.id = "spMfaTitle";
    title.tabIndex = -1;
    const intro = el("p", "sp-mfa__intro");
    const body = el("div", "sp-mfa__body");
    const message = el("p", "auth-message sp-mfa__message");
    message.id = "spMfaMessage";
    message.setAttribute("role", "status");
    message.setAttribute("aria-live", "polite");
    const restart = el("button", "auth-link auth-link--button sp-mfa__restart", "restart");
    restart.type = "button";
    panel.append(title, intro, body, message, restart);
    host.append(panel);

    let busy = false, closed = false, messageKey = "", messageKind = "", guardLeave = false;
    function setTitle(titleKey, introKey) {
      title.dataset.mfaText = titleKey; title.textContent = text(titleKey);
      intro.dataset.mfaText = introKey; intro.textContent = text(introKey);
    }
    function say(key, kind) {
      messageKey = key; messageKind = kind || "";
      message.className = "auth-message sp-mfa__message" + (kind ? " is-" + kind : "");
      message.textContent = key ? text(key) : "";
    }
    function relabel() {
      panel.querySelectorAll("[data-mfa-text]").forEach(node => { node.textContent = text(node.dataset.mfaText); });
      panel.querySelectorAll("[data-mfa-label]").forEach(node => { node.setAttribute("aria-label", text(node.dataset.mfaLabel)); });
      if (messageKey) message.textContent = text(messageKey);
    }
    doc.addEventListener("safepermit:languagechange", relabel);
    function beforeUnload(event) { if (guardLeave) { event.preventDefault(); event.returnValue = text("leave"); } }
    root.addEventListener("beforeunload", beforeUnload);

    function close() {
      if (closed) return;
      closed = true;
      guardLeave = false;
      doc.removeEventListener("safepermit:languagechange", relabel);
      root.removeEventListener("beforeunload", beforeUnload);
      body.replaceChildren(); // drops the setup key, QR, typed codes and recovery codes
      panel.remove();
    }
    function restartWith(key) { close(); options.onRestart(key ? pair(key) : null); }
    function done(me) { close(); options.onDone(me); }
    restart.addEventListener("click", () => { if (!busy) restartWith(null); });

    /** One code field. Returns { form, input, button, setMode } */
    function codeForm(submitKey, onSubmit, allowRecovery) {
      const form = el("form", "auth-form spg-form sp-mfa__form");
      form.noValidate = true;
      const field = el("div", "auth-field spg-field");
      const label = el("label", "", "codeLabel");
      label.htmlFor = "spMfaCode";
      const wrap = el("div", "auth-input-wrap");
      const input = el("input", "sp-mfa__code");
      input.id = "spMfaCode";
      input.name = "code";
      input.spellcheck = false;
      input.setAttribute("autocapitalize", "off");
      input.setAttribute("aria-describedby", "spMfaMessage");
      wrap.append(input);
      field.append(label, wrap);
      const button = el("button", "sp-btn sp-btn--primary auth-submit");
      button.type = "submit";
      const buttonLabel = el("span", "auth-submit__label", submitKey);
      const buttonBusy = el("span", "auth-submit__busy", "checking");
      button.append(buttonLabel, buttonBusy);
      form.append(field);
      let recovery = false, toggle = null;
      function setMode(useRecovery) {
        recovery = useRecovery;
        input.value = "";
        label.dataset.mfaText = recovery ? "recoveryLabel" : "codeLabel";
        label.textContent = text(label.dataset.mfaText);
        input.type = "text";
        input.inputMode = recovery ? "text" : "numeric";
        input.autocomplete = recovery ? "off" : "one-time-code";
        input.maxLength = recovery ? 24 : 7;
        if (toggle) { toggle.dataset.mfaText = recovery ? "useApp" : "useRecovery"; toggle.textContent = text(toggle.dataset.mfaText); }
        if (allowRecovery) setTitle("codeTitle", recovery ? "recoveryIntro" : "codeIntro");
      }
      if (allowRecovery) {
        toggle = el("button", "auth-link auth-link--button sp-mfa__toggle", "useRecovery");
        toggle.type = "button";
        toggle.addEventListener("click", () => { if (busy) return; setMode(!recovery); say(""); input.focus(); });
        form.append(toggle);
      }
      form.append(button);
      setMode(false);
      form.addEventListener("submit", async event => {
        event.preventDefault();
        if (busy || closed) return; // duplicate submissions while one is pending are ignored
        const value = input.value.trim();
        const clean = value.replace(/[\s-]/g, "");
        if (!recovery && !/^\d{6}$/.test(clean)) { say("enterCode", "error"); input.focus(); return; }
        if (recovery && !/^[A-Za-z0-9]{16}$/.test(clean)) { say("enterRecovery", "error"); input.focus(); return; }
        busy = true;
        button.disabled = true; button.classList.add("is-busy"); button.setAttribute("aria-busy", "true");
        say("");
        try { await onSubmit(recovery ? { recoveryCode: value } : { code: clean }, recovery); }
        finally {
          busy = false;
          if (!closed) { button.disabled = false; button.classList.remove("is-busy"); button.removeAttribute("aria-busy"); }
        }
      });
      return { form, input, button, setMode, isRecovery: () => recovery };
    }

    // Maps a server answer that is not a success. Returns true when the panel has closed.
    function refuse(result, badKey) {
      const code = result.data && result.data.code;
      if (result.status === 401 && code === "MFA_CODE_INVALID") { say(badKey, "error"); return false; }
      if (result.status === 401) { restartWith("expired"); return true; }
      if (result.status === 423) { restartWith("locked"); return true; }
      if (result.status === 429) { say("limited", "error"); return false; }
      if (code === "MFA_CHANGE_UNCONFIRMED") { restartWith("unconfirmed"); return true; }
      say("failed", "error");
      return false;
    }

    function showCodeEntry() {
      setTitle("codeTitle", "codeIntro");
      const entry = codeForm("verify", async (payload, recovery) => {
        let result;
        try { result = await post("mfa/challenge", payload); }
        catch (_) {
          // The answer was lost: if the server accepted the code the session already exists, and sending the code again would be refused.
          const me = await signedInAs();
          if (me) { say("signingIn", "progress"); done(me); return; }
          say("offline", "error");
          return;
        }
        if (result.status === 200 && result.data) { entry.input.value = ""; say("signingIn", "progress"); done(result.data); return; }
        if (!refuse(result, recovery ? "badRecovery" : "badCode")) { entry.input.value = ""; entry.input.focus(); }
      }, true);
      body.replaceChildren(entry.form);
      entry.input.focus();
    }

    function showRecoveryCodes(codes, me) {
      setTitle("codesTitle", "codesIntro");
      guardLeave = true;
      const list = el("ol", "sp-mfa__codes");
      codes.forEach(code => { const item = el("li"); const value = el("code"); value.textContent = code; item.append(value); list.append(item); });
      const tools = el("div", "sp-mfa__tools");
      const copy = el("button", "sp-btn sp-btn--secondary", "copyCodes");
      copy.type = "button";
      copy.addEventListener("click", async () => {
        try { await root.navigator.clipboard.writeText(codes.join("\n")); say("copied", "progress"); }
        catch (_) { say("copyFailed", "error"); }
      });
      const download = el("button", "sp-btn sp-btn--secondary", "download");
      download.type = "button";
      download.addEventListener("click", () => {
        // A file the user saves; the object URL lives only for this click and is never shown in the address bar.
        const blob = new Blob(["SafePermit recovery codes\n\n" + codes.join("\n") + "\n"], { type: "text/plain" });
        const href = URL.createObjectURL(blob);
        const a = doc.createElement("a");
        a.href = href; a.download = "safepermit-recovery-codes.txt"; a.rel = "noopener";
        doc.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(href), 0);
      });
      tools.append(copy, download);
      const ack = el("label", "auth-checkbox sp-mfa__ack");
      const box = el("input");
      box.type = "checkbox"; box.id = "spMfaSaved";
      ack.append(box, el("span", "auth-checkbox__box"), el("span", "", "saved"));
      ack.children[1].setAttribute("aria-hidden", "true");
      const go = el("button", "sp-btn sp-btn--primary auth-submit", "continue");
      go.type = "button";
      go.disabled = true;
      box.addEventListener("change", () => { go.disabled = !box.checked; });
      go.addEventListener("click", () => { if (!box.checked) return; say("signingIn", "progress"); done(me); });
      body.replaceChildren(list, tools, ack, go);
      restart.hidden = true; // the session exists now; starting again would only hide the codes
      title.focus();
    }

    function showSetup() {
      setTitle("setupTitle", "setupIntro");
      const start = el("button", "sp-btn sp-btn--primary auth-submit", "setupStart");
      start.type = "button";
      start.addEventListener("click", async () => {
        if (busy) return;
        busy = true; start.disabled = true; say("");
        let result;
        try { result = await post("mfa/setup/start"); }
        catch (_) { say("offline", "error"); return; }
        finally { busy = false; if (!closed) start.disabled = false; }
        if (result.status !== 200 || !result.data) { refuse(result, "failed"); return; }
        showEnrolment(result.data);
      });
      body.replaceChildren(start);
      start.focus();
    }

    function showEnrolment(enrolment) {
      const scan = el("p", "sp-mfa__step", "scan");
      const qr = el("div", "sp-mfa__qr");
      qr.setAttribute("role", "img");
      qr.dataset.mfaLabel = "keyLabel";
      qr.setAttribute("aria-label", text("keyLabel"));
      try {
        // The SVG is made by the server from the otpauth URI; it is parsed as SVG and never placed in a URL.
        const svg = new DOMParser().parseFromString(enrolment.qrSvg, "image/svg+xml").documentElement;
        if (svg && svg.nodeName.toLowerCase() === "svg") { svg.querySelectorAll("script, foreignObject").forEach(n => n.remove()); svg.setAttribute("aria-hidden", "true"); qr.append(doc.importNode(svg, true)); }
      } catch (_) { /* the key below still works */ }
      const keyRow = el("div", "sp-mfa__key");
      const keyLabel = el("span", "sp-mfa__key-label", "keyLabel");
      const key = el("code", "sp-mfa__key-value");
      key.textContent = enrolment.sharedKey;
      key.dir = "ltr";
      const copy = el("button", "auth-link auth-link--button", "copyKey");
      copy.type = "button";
      copy.addEventListener("click", async () => {
        try { await root.navigator.clipboard.writeText(enrolment.sharedKey.replace(/\s/g, "")); say("copied", "progress"); }
        catch (_) { say("copyFailed", "error"); }
      });
      keyRow.append(keyLabel, key, copy);
      const open = el("a", "auth-link sp-mfa__open", "openApp");
      open.href = enrolment.authenticatorUri; // an otpauth: link handed to the phone's authenticator app, never loaded by this page
      open.rel = "noopener noreferrer";
      const step2 = el("p", "sp-mfa__step", "confirmIntro");
      const entry = codeForm("confirm", async payload => {
        let result;
        try { result = await post("mfa/setup/confirm", payload); }
        catch (_) {
          // Unknown outcome: never send the change again blindly. The session starts only after the enrolment was stored, and the factor
          // state must say so too; anything less is reported as unconfirmed and the user signs in again.
          const me = await signedInAs();
          if (me && await enrolledNow()) { body.replaceChildren(); say("savedNoCodes", "error"); guardLeave = false; const go = el("button", "sp-btn sp-btn--primary auth-submit", "continue"); go.type = "button"; go.addEventListener("click", () => done(me)); body.append(go); restart.hidden = true; return; }
          restartWith("unconfirmed");
          return;
        }
        if (result.status === 200 && result.data && Array.isArray(result.data.recoveryCodes)) { showRecoveryCodes(result.data.recoveryCodes, result.data.me); return; }
        if (!refuse(result, "badSetupCode")) { entry.input.value = ""; entry.input.focus(); }
      }, false);
      body.replaceChildren(scan, qr, keyRow, open, step2, entry.form);
      entry.input.focus();
    }

    if (options.state === "SETUP_REQUIRED") showSetup(); else showCodeEntry();
    return { close };
  }

  root.SafePermitMfa = Object.freeze({ run });
})(window);
