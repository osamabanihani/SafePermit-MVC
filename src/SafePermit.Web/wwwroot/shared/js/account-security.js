/* Account security: the signed-in user's own two-step sign-in (authenticator app and recovery codes).
 *
 * Uses only the existing endpoints under /api/auth/mfa. The server decides everything; this panel asks and shows. It never shows the
 * current authenticator secret (the server never returns it): only the new secret of a replacement the user has just started, and only
 * until that flow ends. Typed passwords and codes, the new secret and new recovery codes live in this panel's DOM only, never in the
 * address bar, web storage, cookies, the console or analytics, and are removed when the flow ends.
 *
 * Unknown outcomes. A change whose answer is lost (network failure) or that the server reports as MFA_CHANGE_UNCONFIRMED is never sent
 * again by this page. It reads GET /api/auth/mfa instead and compares factorSetAt / recoveryCodesSetAt with the values read just before
 * the change was sent: they change only when a change is saved. Unchanged is reported as "not confirmed yet" (the request may still be
 * completing), changed as "changed after this request was sent" (another device could have made it). Being signed in (/api/auth/me) is
 * not used as proof of anything here.
 * Recovery codes that could not be shown are gone; the page says so and offers to create a new set, which the user must start.
 *
 * Contract:
 *   SafePermitAccountSecurity.create({ signInUrl }) → { element, destroy() }
 *   Role profile pages (/worker|supervisor|safety|admin/profile/) mount it automatically after the password section.
 *   Nothing is shown when the installation has two-step sign-in switched off (the status endpoint answers 404).
 */
(function (root) {
  "use strict";
  if (root.SafePermitAccountSecurity) return;
  const doc = root.document;
  const script = doc.currentScript;
  const api = new URL("../../api/auth/", script.src).href;
  const arabic = () => doc.documentElement.lang === "ar";

  const M = {
    title: ["Two-step sign-in", "الدخول بخطوتين"],
    intro: ["After your password, SafePermit asks for a code from an authenticator app on your phone.", "بعد كلمة المرور، يطلب SafePermit رمزًا من تطبيق المصادقة على هاتفك."],
    loading: ["Loading…", "جارٍ التحميل…"],
    statusLabel: ["Status", "الحالة"],
    on: ["On", "مفعّل"],
    off: ["Not set up", "غير مُعدّ"],
    requiredLabel: ["Required for your account", "مطلوب لحسابك"],
    yes: ["Yes", "نعم"],
    no: ["No", "لا"],
    appLabel: ["Authenticator app added", "تاريخ إضافة تطبيق المصادقة"],
    codesLabel: ["Recovery codes left", "رموز الاسترداد المتبقية"],
    codesSetLabel: ["Recovery codes created", "تاريخ إنشاء رموز الاسترداد"],
    notRecorded: ["Not recorded", "غير مسجّل"],
    lowCodes: ["Only a few recovery codes are left. Create a new set and keep it somewhere safe.", "تبقّى عدد قليل من رموز الاسترداد. أنشئ مجموعة جديدة واحفظها في مكان آمن."],
    noCodes: ["No recovery codes are left. If you lose your phone you will not be able to sign in. Create a new set now.", "لم يتبقَّ أي رمز استرداد. إذا فقدت هاتفك فلن تتمكن من الدخول. أنشئ مجموعة جديدة الآن."],
    requiredOff: ["Your account must use two-step sign-in. Add an authenticator app.", "يجب أن يستخدم حسابك الدخول بخطوتين. أضف تطبيق مصادقة."],
    add: ["Add authenticator app", "أضف تطبيق المصادقة"],
    replace: ["Replace authenticator app", "استبدل تطبيق المصادقة"],
    newCodes: ["Create new recovery codes", "أنشئ رموز استرداد جديدة"],
    addWarn: ["When the app is confirmed, your other signed-in devices are signed out and you receive recovery codes to save.", "عند تأكيد التطبيق، يُسجَّل خروج أجهزتك الأخرى وتحصل على رموز استرداد لحفظها."],
    replaceWarn: ["When the new app is confirmed, the current app stops working, your other signed-in devices are signed out, and new recovery codes replace all the old ones.", "عند تأكيد التطبيق الجديد، يتوقف التطبيق الحالي عن العمل، ويُسجَّل خروج أجهزتك الأخرى، وتحلّ رموز استرداد جديدة محل كل الرموز القديمة."],
    codesWarn: ["Creating new recovery codes makes every current recovery code stop working, including any you have saved. Current codes cannot be shown again.", "إنشاء رموز استرداد جديدة يُوقف كل رموز الاسترداد الحالية، بما فيها ما حفظته. لا يمكن عرض الرموز الحالية مرة أخرى."],
    reauth: ["Confirm it is you", "أكّد هويتك"],
    password: ["Current password", "كلمة المرور الحالية"],
    code: ["Code from your current authenticator app", "رمز من تطبيق المصادقة الحالي"],
    continue: ["Continue", "متابعة"],
    cancel: ["Cancel", "إلغاء"],
    working: ["Working…", "جارٍ التنفيذ…"],
    enrolTitle: ["Set up the new authenticator app", "إعداد تطبيق المصادقة الجديد"],
    scan: ["1. Scan this code with your authenticator app, or type the key below.", "1. امسح هذا الرمز بتطبيق المصادقة، أو اكتب المفتاح أدناه."],
    keyLabel: ["Setup key", "مفتاح الإعداد"],
    copyKey: ["Copy key", "انسخ المفتاح"],
    openApp: ["Open in authenticator app", "افتح في تطبيق المصادقة"],
    confirmIntro: ["2. Enter the 6-digit code the new app shows.", "2. أدخل الرمز المكوّن من 6 أرقام الذي يظهر في التطبيق الجديد."],
    newCode: ["Code from the new app", "رمز من التطبيق الجديد"],
    confirm: ["Confirm new app", "أكّد التطبيق الجديد"],
    codesTitle: ["Save your new recovery codes", "احفظ رموز الاسترداد الجديدة"],
    codesIntro: ["Each code lets you sign in once if you lose your phone. They are shown only now and cannot be retrieved later. Your earlier recovery codes no longer work.", "يتيح لك كل رمز الدخول مرة واحدة إذا فقدت هاتفك. تظهر الآن فقط ولا يمكن استرجاعها لاحقًا. رموز الاسترداد السابقة لم تعد تعمل."],
    copyCodes: ["Copy codes", "انسخ الرموز"],
    download: ["Download as text file", "نزّلها كملف نصي"],
    saved: ["I have saved these recovery codes", "حفظت رموز الاسترداد هذه"],
    done: ["Done", "تم"],
    copied: ["Copied.", "تم النسخ."],
    copyFailed: ["Copying is not available here. Select the text and copy it.", "النسخ غير متاح هنا. حدّد النص وانسخه."],
    leave: ["Your recovery codes are shown only once. Leave anyway?", "تظهر رموز الاسترداد مرة واحدة فقط. هل تغادر على أي حال؟"],
    replaced: ["Your new authenticator app is active. Your other signed-in devices were signed out.", "تطبيق المصادقة الجديد مفعّل. تم تسجيل خروج أجهزتك الأخرى."],
    codesReplaced: ["Your new recovery codes are active.", "رموز الاسترداد الجديدة مفعّلة."],
    enterPassword: ["Enter your current password.", "أدخل كلمة المرور الحالية."],
    enterCode: ["Enter the 6-digit code.", "أدخل الرمز المكوّن من 6 أرقام."],
    badPassword: ["The current password is not correct.", "كلمة المرور الحالية غير صحيحة."],
    badCode: ["That code is not correct or was already used. Wait for the next code in the app and try again.", "الرمز غير صحيح أو استُخدم من قبل. انتظر الرمز التالي في التطبيق وحاول مجددًا."],
    badNewCode: ["That code does not match the new app. Check the time on your phone and enter the newest code.", "الرمز لا يطابق التطبيق الجديد. تحقّق من الوقت على هاتفك وأدخل أحدث رمز."],
    locked: ["Too many incorrect attempts. Changes are blocked for a while. Try again later.", "محاولات خاطئة كثيرة. التغييرات متوقفة لفترة. حاول لاحقًا."],
    limited: ["Too many attempts from this connection. Wait a minute and try again.", "محاولات كثيرة من هذا الاتصال. انتظر دقيقة ثم حاول مجددًا."],
    sessionEnded: ["Your session has ended. Sign in again to continue.", "انتهت جلستك. ادخل مجددًا للمتابعة."],
    signIn: ["Sign in again", "ادخل مجددًا"],
    offline: ["Could not reach SafePermit, so nothing was changed. Check your connection and try again.", "تعذّر الوصول إلى SafePermit، لذلك لم يتغير شيء. تحقّق من الاتصال وحاول مجددًا."],
    startUnknown: ["Could not reach SafePermit. Your current authenticator app still works. Check your connection and start again.", "تعذّر الوصول إلى SafePermit. تطبيق المصادقة الحالي ما زال يعمل. تحقّق من الاتصال وابدأ من جديد."],
    failed: ["Something went wrong. Reload the page and try again.", "حدث خطأ. أعد تحميل الصفحة وحاول مجددًا."],
    unavailable: ["Your two-step sign-in settings could not be loaded. Reload the page to try again.", "تعذّر تحميل إعدادات الدخول بخطوتين. أعد تحميل الصفحة للمحاولة مجددًا."],
    checking: ["Checking whether the change was saved…", "جارٍ التحقق مما إذا حُفظ التغيير…"],
    notConfirmed: ["SafePermit has not confirmed this change. It may not have been saved, or it may still be completing. Do not repeat it yet: wait a minute, then select Check again. Until a check shows the change, keep using your current authenticator app and keep your saved recovery codes.", "لم يؤكّد SafePermit هذا التغيير. ربما لم يُحفظ، وربما ما زال قيد الإتمام. لا تكرّره الآن: انتظر دقيقة ثم اختر «تحقّق مجددًا». إلى أن يُظهر التحقق التغيير، استمر في استخدام تطبيق المصادقة الحالي واحتفظ برموز الاسترداد المحفوظة."],
    factorChanged: ["The authenticator app on your account was replaced after this request was sent. Unless you replaced it on another device at the same time, this was your change. Recovery codes made with it could not be shown here and cannot be retrieved, and earlier recovery codes no longer work. Create new recovery codes now.", "استُبدل تطبيق المصادقة في حسابك بعد إرسال هذا الطلب. ما لم تكن قد استبدلته من جهاز آخر في الوقت نفسه، فهذا تغييرك. تعذّر عرض رموز الاسترداد التي أُنشئت معه هنا ولا يمكن استرجاعها، ورموز الاسترداد السابقة لم تعد تعمل. أنشئ رموز استرداد جديدة الآن."],
    codesChanged: ["The recovery codes on your account were replaced after this request was sent. Unless you created new codes on another device at the same time, this was your change. Codes that were not shown here cannot be retrieved, and earlier codes no longer work. Create a new set and save it.", "استُبدلت رموز الاسترداد في حسابك بعد إرسال هذا الطلب. ما لم تكن قد أنشأت رموزًا جديدة من جهاز آخر في الوقت نفسه، فهذا تغييرك. لا يمكن استرجاع الرموز التي لم تُعرض هنا، والرموز السابقة لم تعد تعمل. أنشئ مجموعة جديدة واحفظها."],
    endedAfterReplace: ["Your session ended. This usually means the new authenticator app was saved, because saving it signs out every session, but SafePermit cannot confirm that from here. Sign in again and try a code from the new app first; if it is refused, use the old app or a recovery code. Then come back to this page to check the dates and create new recovery codes.", "انتهت جلستك. يعني ذلك عادةً أن تطبيق المصادقة الجديد قد حُفظ، لأن حفظه يُنهي كل الجلسات، لكن SafePermit لا يستطيع تأكيد ذلك من هنا. ادخل مجددًا وجرّب رمزًا من التطبيق الجديد أولًا؛ وإذا رُفض فاستخدم التطبيق القديم أو رمز استرداد. ثم عُد إلى هذه الصفحة للتحقق من التواريخ وإنشاء رموز استرداد جديدة."],
    endedAfterCodes: ["Your session ended, so SafePermit cannot tell whether new recovery codes were created. Sign in again and check the date shown for your recovery codes on this page. Keep your saved codes until you have saved a new set.", "انتهت جلستك، لذلك لا يستطيع SafePermit معرفة ما إذا أُنشئت رموز استرداد جديدة. ادخل مجددًا وتحقّق من تاريخ رموز الاسترداد في هذه الصفحة. احتفظ برموزك المحفوظة حتى تحفظ مجموعة جديدة."],
    cannotCheck: ["SafePermit could not confirm whether the change was saved and cannot check right now. Do not repeat the change. When your connection works, select Check again to see the current state.", "تعذّر على SafePermit تأكيد ما إذا حُفظ التغيير، ولا يمكنه التحقق الآن. لا تكرّر التغيير. عندما يعمل الاتصال، اختر «تحقّق مجددًا» لرؤية الحالة الحالية."],
    checkAgain: ["Check again", "تحقّق مجددًا"],
  };
  const text = key => M[key][arabic() ? 1 : 0];

  function el(tag, cls, key) {
    const node = doc.createElement(tag);
    if (cls) node.className = cls;
    if (key) { node.dataset.secText = key; node.textContent = text(key); }
    return node;
  }
  function button(key, primary) {
    const b = el("button", "sp-btn " + (primary ? "sp-btn--primary" : "sp-btn--secondary"), key);
    b.type = "button";
    return b;
  }

  async function readStatus() {
    try {
      const response = await root.fetch(api + "mfa", { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } });
      return { status: response.status, data: response.ok ? await response.json() : null };
    } catch (_) { return { status: 0, data: null }; }
  }
  /** POST with the antiforgery header. { sent:false } when nothing reached the server; throws "lost" when the answer was lost after sending. */
  async function post(path, body) {
    let token;
    try {
      const csrf = await root.fetch(api + "csrf", { credentials: "same-origin", cache: "no-store" });
      if (!csrf.ok) return { sent: true, status: csrf.status, data: null };
      token = (await csrf.json()).token;
    } catch (_) { return { sent: false }; }
    let response;
    try {
      response = await root.fetch(api + path, {
        method: "POST", credentials: "same-origin", cache: "no-store",
        headers: { "Content-Type": "application/json", Accept: "application/json", "X-CSRF-TOKEN": token },
        body: JSON.stringify(body || {}),
      });
    } catch (_) { throw new Error("lost"); }
    let data = null;
    try { data = await response.json(); } catch (_) { /* no body */ }
    return { sent: true, status: response.status, data };
  }

  function create(options) {
    const signInUrl = options && options.signInUrl;
    const panel = el("section", "sp-account-security");
    panel.id = "account-security";
    panel.setAttribute("aria-labelledby", "spSecTitle");
    panel.hidden = true;
    const title = el("h2", "sp-account-security__title", "title");
    title.id = "spSecTitle";
    const intro = el("p", "sp-account-security__intro", "intro");
    const body = el("div", "sp-account-security__body");
    const message = el("p", "sp-account-security__message");
    message.id = "spSecMessage";
    message.setAttribute("role", "status");
    message.setAttribute("aria-live", "polite");
    message.tabIndex = -1;
    const actions = el("div", "sp-account-security__after");
    panel.append(title, intro, body, message, actions);

    let busy = false, destroyed = false, guardLeave = false, messageKey = "", state = null;

    function say(key, kind) {
      messageKey = key;
      message.dataset.state = kind || "";
      message.textContent = key ? text(key) : "";
    }
    function formatDate(iso) {
      const at = iso ? new Date(iso) : null;
      if (!at || !Number.isFinite(at.getTime())) return text("notRecorded");
      return new Intl.DateTimeFormat(arabic() ? "ar-JO" : "en-GB", { dateStyle: "medium", timeStyle: "short" }).format(at);
    }
    function relabel() {
      panel.querySelectorAll("[data-sec-text]").forEach(node => { node.textContent = text(node.dataset.secText); });
      panel.querySelectorAll("[data-sec-date]").forEach(node => { node.textContent = formatDate(node.dataset.secDate); });
      panel.querySelectorAll("[data-sec-count]").forEach(node => { node.textContent = (arabic() ? "{n} من 10" : "{n} of 10").replace("{n}", node.dataset.secCount); });
      if (messageKey) message.textContent = text(messageKey);
    }
    function beforeUnload(event) { if (guardLeave) { event.preventDefault(); event.returnValue = text("leave"); } }
    doc.addEventListener("safepermit:languagechange", relabel);
    root.addEventListener("beforeunload", beforeUnload);

    function clearFlow() { guardLeave = false; body.replaceChildren(); actions.replaceChildren(); } // drops typed secrets, the new key and codes
    function destroy() {
      if (destroyed) return;
      destroyed = true;
      clearFlow();
      doc.removeEventListener("safepermit:languagechange", relabel);
      root.removeEventListener("beforeunload", beforeUnload);
      panel.remove();
    }
    function focusMessage() { if (message.textContent) message.focus(); }
    function sessionEnded(key) {
      clearFlow();
      say(key || "sessionEnded", "error");
      if (signInUrl) {
        const link = el("a", "sp-btn sp-btn--primary", "signIn");
        link.href = signInUrl;
        actions.append(link);
      }
      focusMessage();
    }

    // ---------------------------------------------------------------- overview
    function row(list, labelKey, value) {
      const dt = el("dt", "", labelKey);
      list.append(dt, value);
    }
    function overview(s) {
      state = s;
      clearFlow();
      const list = el("dl", "sp-account-security__facts");
      row(list, "statusLabel", el("dd", s.enrolled ? "is-on" : "is-off", s.enrolled ? "on" : "off"));
      row(list, "requiredLabel", el("dd", "", s.required ? "yes" : "no"));
      if (s.enrolled) {
        const added = el("dd"); added.dataset.secDate = s.factorSetAt || ""; added.textContent = formatDate(s.factorSetAt);
        row(list, "appLabel", added);
        const left = el("dd", s.recoveryCodesLeft <= 3 ? "is-low" : ""); left.dataset.secCount = String(s.recoveryCodesLeft);
        row(list, "codesLabel", left);
        const made = el("dd"); made.dataset.secDate = s.recoveryCodesSetAt || ""; made.textContent = formatDate(s.recoveryCodesSetAt);
        row(list, "codesSetLabel", made);
      }
      body.append(list);
      if (s.enrolled && s.recoveryCodesLeft === 0) body.append(el("p", "sp-account-security__warn", "noCodes"));
      else if (s.enrolled && s.recoveryCodesLeft <= 3) body.append(el("p", "sp-account-security__warn", "lowCodes"));
      if (!s.enrolled && s.required) body.append(el("p", "sp-account-security__warn", "requiredOff"));
      const tools = el("div", "sp-account-security__tools");
      const factor = button(s.enrolled ? "replace" : "add", !s.enrolled);
      factor.addEventListener("click", () => { if (!busy) reauth("factor"); });
      tools.append(factor);
      if (s.enrolled) {
        const codes = button("newCodes", false);
        codes.addEventListener("click", () => { if (!busy) reauth("codes"); });
        tools.append(codes);
      }
      body.append(tools);
      relabel();
    }
    async function refresh(focusKey) {
      const result = await readStatus();
      if (destroyed) return;
      if (result.status === 404) { panel.hidden = true; return; } // switched off on this installation
      panel.hidden = false;
      if (result.status === 401) { sessionEnded(); return; }
      if (result.status !== 200 || !result.data) { clearFlow(); say("unavailable", "error"); return; }
      overview(result.data);
      if (focusKey) { say(focusKey, "success"); focusMessage(); }
    }

    // ---------------------------------------------------------------- shared form pieces
    function field(id, labelKey, input) {
      const wrap = el("div", "sp-account-security__field");
      const label = el("label", "", labelKey);
      label.htmlFor = id;
      input.id = id;
      wrap.append(label, input);
      return wrap;
    }
    function codeInput(name) {
      const input = el("input", "sp-account-security__code");
      input.type = "text"; input.name = name; input.inputMode = "numeric"; input.autocomplete = "one-time-code";
      input.maxLength = 7; input.spellcheck = false; input.dir = "ltr";
      input.setAttribute("aria-describedby", "spSecMessage");
      return input;
    }
    /** Runs one request with the panel busy; duplicate submits are ignored while it runs. */
    async function once(submit, work) {
      if (busy) return;
      busy = true;
      panel.setAttribute("aria-busy", "true");
      submit.disabled = true; submit.classList.add("is-busy");
      const label = submit.textContent; submit.textContent = text("working");
      try { await work(); }
      finally {
        busy = false;
        panel.removeAttribute("aria-busy");
        if (submit.isConnected) { submit.disabled = false; submit.classList.remove("is-busy"); submit.textContent = label; }
      }
    }
    /** Maps a refused answer. Returns true when the flow ended. */
    function refuse(result, badCodeKey) {
      const code = result.data && result.data.code;
      if (result.status === 400 && code === "CURRENT_PASSWORD_INCORRECT") { say("badPassword", "error"); return false; }
      if (result.status === 400 && code === "INVALID_REQUEST") { say("enterPassword", "error"); return false; }
      if (result.status === 401 && code === "MFA_CODE_INVALID") { say(badCodeKey, "error"); return false; }
      if (result.status === 401) { sessionEnded(); return true; }
      if (result.status === 423) { say("locked", "error"); return false; }
      if (result.status === 429) { say("limited", "error"); return false; }
      if (result.status === 409) { refresh(); return true; }
      say("failed", "error");
      return false;
    }
    function heading(key) { const h = el("h3", "sp-account-security__step-title", key); h.tabIndex = -1; return h; }

    // ---------------------------------------------------------------- reauthentication
    function reauth(kind) {
      clearFlow(); say("");
      const enrolled = !!(state && state.enrolled);
      const form = el("form", "sp-account-security__form");
      form.noValidate = true;
      const h = heading("reauth");
      const warn = el("p", "sp-account-security__warn", kind === "codes" ? "codesWarn" : enrolled ? "replaceWarn" : "addWarn");
      const password = el("input");
      password.type = "password"; password.name = "currentPassword"; password.autocomplete = "current-password"; password.maxLength = 256;
      password.setAttribute("aria-describedby", "spSecMessage");
      form.append(h, warn, field("spSecPassword", "password", password));
      const code = enrolled ? codeInput("code") : null;
      if (code) form.append(field("spSecCode", "code", code));
      const row = el("div", "sp-account-security__tools");
      const go = el("button", "sp-btn sp-btn--primary", "continue"); go.type = "submit";
      const cancel = button("cancel", false);
      cancel.addEventListener("click", () => { if (!busy) { say(""); overview(state); } });
      row.append(go, cancel);
      form.append(row);
      form.addEventListener("submit", event => {
        event.preventDefault();
        if (busy) return;
        const currentPassword = password.value;
        const clean = code ? code.value.replace(/[\s-]/g, "") : "";
        if (!currentPassword) { say("enterPassword", "error"); password.focus(); return; }
        if (code && !/^\d{6}$/.test(clean)) { say("enterCode", "error"); code.focus(); return; }
        once(go, async () => {
          say("");
          const payload = code ? { currentPassword, code: clean } : { currentPassword };
          if (kind === "codes") await regenerate(payload, password, code);
          else await startReplacement(payload, password, code);
        });
      });
      body.append(form);
      h.focus();
    }
    function clearInputs(...inputs) { inputs.forEach(i => { if (i) i.value = ""; }); }

    // ---------------------------------------------------------------- replacing / adding the authenticator
    async function startReplacement(payload, password, code) {
      let result;
      try { result = await post("mfa/authenticator/start", payload); }
      catch (_) { clearInputs(password, code); say("startUnknown", "error"); return; } // starting changes no factor; nothing to resolve
      if (!result.sent) { say("offline", "error"); return; }
      clearInputs(code);
      if (result.status === 200 && result.data && result.data.sharedKey) { clearInputs(password); enrol(result.data); return; }
      if (!refuse(result, "badCode")) (result.data && result.data.code === "CURRENT_PASSWORD_INCORRECT" ? password : code || password).focus();
    }

    function qrNode(svgText) {
      const qr = el("div", "sp-account-security__qr");
      qr.setAttribute("role", "img");
      qr.setAttribute("aria-label", text("keyLabel"));
      try {
        // Drawn by the server from the otpauth URI; parsed as SVG, never put in a URL.
        const svg = new DOMParser().parseFromString(svgText || "", "image/svg+xml").documentElement;
        if (svg && svg.nodeName.toLowerCase() === "svg") { svg.querySelectorAll("script, foreignObject").forEach(n => n.remove()); svg.setAttribute("aria-hidden", "true"); qr.append(doc.importNode(svg, true)); }
      } catch (_) { /* the key below still works */ }
      return qr;
    }

    function enrol(enrolment) {
      clearFlow(); say("");
      const h = heading("enrolTitle");
      const keyRow = el("div", "sp-account-security__key");
      const key = el("code"); key.textContent = enrolment.sharedKey; key.dir = "ltr";
      const copy = button("copyKey", false);
      copy.addEventListener("click", async () => {
        try { await root.navigator.clipboard.writeText(enrolment.sharedKey.replace(/\s/g, "")); say("copied", "success"); }
        catch (_) { say("copyFailed", "error"); }
      });
      keyRow.append(el("span", "sp-account-security__key-label", "keyLabel"), key, copy);
      const open = el("a", "sp-account-security__open", "openApp");
      open.href = enrolment.authenticatorUri; // otpauth: handed to the authenticator app, never loaded by this page
      open.rel = "noopener noreferrer";
      const form = el("form", "sp-account-security__form");
      form.noValidate = true;
      const code = codeInput("code");
      const row = el("div", "sp-account-security__tools");
      const go = el("button", "sp-btn sp-btn--primary", "confirm"); go.type = "submit";
      const cancel = button("cancel", false);
      cancel.addEventListener("click", () => { if (!busy) { say(""); overview(state); } }); // the unconfirmed secret simply expires on the server
      row.append(go, cancel);
      form.append(el("p", "", "confirmIntro"), field("spSecNewCode", "newCode", code), row);
      form.addEventListener("submit", event => {
        event.preventDefault();
        if (busy) return;
        const clean = code.value.replace(/[\s-]/g, "");
        if (!/^\d{6}$/.test(clean)) { say("enterCode", "error"); code.focus(); return; }
        once(go, () => confirmReplacement(clean, code));
      });
      body.append(h, el("p", "", "scan"), qrNode(enrolment.qrSvg), keyRow, open, form);
      h.focus();
    }

    async function confirmReplacement(clean, input) {
      // The state just before the change: the reference for telling a saved change from an unsaved one if the answer is lost.
      const before = await readStatus();
      if (before.status === 401) { sessionEnded(); return; }
      if (before.status !== 200 || !before.data) { say("offline", "error"); return; } // nothing was sent
      let result;
      try { result = await post("mfa/authenticator/confirm", { code: clean }); }
      catch (_) { await resolve("factor", before.data); return; }
      if (!result.sent) { say("offline", "error"); return; }
      input.value = "";
      if (result.status === 200 && result.data && Array.isArray(result.data.recoveryCodes)) { showCodes(result.data.recoveryCodes, "replaced"); return; }
      if (result.data && result.data.code === "MFA_CHANGE_UNCONFIRMED") { await resolve("factor", before.data); return; }
      if (!refuse(result, "badNewCode")) input.focus();
    }

    // ---------------------------------------------------------------- new recovery codes
    async function regenerate(payload, password, code) {
      const before = await readStatus();
      if (before.status === 401) { sessionEnded(); return; }
      if (before.status !== 200 || !before.data) { say("offline", "error"); return; }
      let result;
      try { result = await post("mfa/recovery-codes", payload); }
      catch (_) { clearInputs(password, code); await resolve("codes", before.data); return; }
      if (!result.sent) { say("offline", "error"); return; }
      clearInputs(code);
      if (result.status === 200 && result.data && Array.isArray(result.data.recoveryCodes)) { clearInputs(password); showCodes(result.data.recoveryCodes, "codesReplaced"); return; }
      if (result.data && result.data.code === "MFA_CHANGE_UNCONFIRMED") { clearInputs(password); await resolve("codes", before.data); return; }
      if (!refuse(result, "badCode")) (result.data && result.data.code === "CURRENT_PASSWORD_INCORRECT" ? password : code || password).focus();
    }

    // ---------------------------------------------------------------- unknown outcomes: read, compare, never repeat
    // A lost answer does not mean the request has finished: it may still reach the database after any read made here. So an unchanged
    // marker is never "not saved", only "not confirmed yet", and the page offers to look again, never to resend. A changed marker proves the
    // account's factor or code set changed after the request was sent; with another signed-in device it might not be this request, so the
    // wording says so. Everything it states (unshown codes are gone, earlier codes stop working) is true whoever made the change.
    function offerCheck(kind, before) {
      const again = button("checkAgain", true);
      again.addEventListener("click", () => { if (!busy) once(again, () => resolve(kind, before)); });
      actions.append(again);
    }
    async function resolve(kind, before) {
      clearFlow();
      say("checking", "progress");
      const after = await readStatus();
      if (destroyed) return;
      if (after.status === 401) { sessionEnded(kind === "factor" ? "endedAfterReplace" : "endedAfterCodes"); return; }
      if (after.status !== 200 || !after.data) { say("cannotCheck", "error"); offerCheck(kind, before); focusMessage(); return; }
      const marker = kind === "factor" ? "factorSetAt" : "recoveryCodesSetAt";
      const changed = (after.data[marker] || null) !== (before[marker] || null);
      overview(after.data);
      if (!changed) { say("notConfirmed", "error"); offerCheck(kind, before); focusMessage(); return; }
      say(kind === "factor" ? "factorChanged" : "codesChanged", "error");
      const again = button("newCodes", true);
      again.addEventListener("click", () => { if (!busy) { actions.replaceChildren(); reauth("codes"); } });
      actions.append(again);
      focusMessage();
    }

    // ---------------------------------------------------------------- one-time display
    function showCodes(codes, doneKey) {
      clearFlow(); say("");
      guardLeave = true;
      const h = heading("codesTitle");
      const list = el("ol", "sp-account-security__codes");
      list.dir = "ltr";
      codes.forEach(code => { const item = el("li"); const value = el("code"); value.textContent = code; item.append(value); list.append(item); });
      const tools = el("div", "sp-account-security__tools");
      const copy = button("copyCodes", false);
      copy.addEventListener("click", async () => {
        try { await root.navigator.clipboard.writeText(codes.join("\n")); say("copied", "success"); }
        catch (_) { say("copyFailed", "error"); }
      });
      const download = button("download", false);
      download.addEventListener("click", () => {
        // A file the user saves; the object URL lives only for this click and never appears in the address bar.
        const blob = new Blob(["SafePermit recovery codes\n\n" + codes.join("\n") + "\n"], { type: "text/plain" });
        const href = URL.createObjectURL(blob);
        const a = doc.createElement("a");
        a.href = href; a.download = "safepermit-recovery-codes.txt"; a.rel = "noopener";
        doc.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(href), 0);
      });
      tools.append(copy, download);
      const ack = el("label", "sp-account-security__ack");
      const box = el("input");
      box.type = "checkbox"; box.id = "spSecSaved";
      ack.append(box, el("span", "", "saved"));
      const finish = button("done", true);
      finish.id = "spSecDone";
      finish.disabled = true;
      box.addEventListener("change", () => { finish.disabled = !box.checked; });
      finish.addEventListener("click", () => {
        if (!box.checked || busy) return;
        clearFlow();
        once(finish, () => refresh(doneKey));
      });
      body.append(h, el("p", "", "codesIntro"), list, tools, ack, finish);
      h.focus();
    }

    say("loading", "progress");
    refresh().then(() => { if (messageKey === "loading") say(""); });
    return { element: panel, destroy };
  }

  root.SafePermitAccountSecurity = Object.freeze({ create });

  // Role profile pages mount the panel after the password section.
  const host = doc.querySelector(".profile-main, .admin-profile-main");
  if (host && /\/(?:worker|supervisor|safety|admin)\/profile\/(?:index\.html)?$/.test(root.location.pathname)) {
    host.append(create({ signInUrl: new URL("../../auth/login/", script.src).href }).element);
  }
})(window);
