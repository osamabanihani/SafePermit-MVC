/* The usage assistant panel. Loaded only on workspace pages when the installation enables it. Until the button is pressed the
 * only request is the number of early warnings, on the pages of those who oversee work. The conversation lives in this page's
 * memory only. All text from the model or from records is set with textContent. */
(function () {
  "use strict";
  const history = [];
  const ar = () => document.documentElement.lang === "ar";
  const t = (en, arabic) => (ar() ? arabic : en);

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // Drawn here so that no image or font has to be loaded for an icon.
  function icon(d) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", d);
    svg.append(path);
    return svg;
  }

  // The site's own 3D safety helmet: sixteen views of it in one small picture, shown one at a time so that it turns.
  // Decoration only: the words beside it name the button.
  function helmet() {
    const node = el("span", "sp-helmet");
    node.setAttribute("aria-hidden", "true");
    return node;
  }

  const open = el("button", "sp-assistant-open");
  open.type = "button";
  open.setAttribute("aria-haspopup", "dialog");

  const dialog = el("dialog", "sp-assistant");
  dialog.setAttribute("aria-labelledby", "spAssistantTitle");
  const title = el("h2");
  title.id = "spAssistantTitle";
  const close = el("button", "sp-assistant__close");
  close.type = "button";
  close.append(icon("M6 6l12 12M18 6 6 18"));
  const head = el("div", "sp-assistant__head");
  const openLabel = el("span", "sp-assistant__hint");
  // How many early warnings there are. The number is for the eye; the button's name says it in words.
  const badge = el("span", "sp-assistant-open__count");
  badge.setAttribute("aria-hidden", "true");
  badge.hidden = true;
  open.append(helmet(), badge, openLabel);
  const alerts = el("button", "sp-assistant__warnings");
  alerts.type = "button";
  alerts.hidden = true;
  let warnings = 0;
  const note = el("p", "sp-assistant__note");
  const who = el("div", "sp-assistant__who");
  who.append(title, note);
  head.append(helmet(), who, close);
  // Shown while nothing has been asked yet.
  const welcome = el("div", "sp-assistant__welcome");
  const hello = el("p", "sp-assistant__hello");
  const hint = el("p", "sp-assistant__welcome-hint");
  welcome.append(helmet(), hello, hint);
  const log = el("div", "sp-assistant__log");
  log.setAttribute("role", "log");
  log.setAttribute("aria-live", "polite");
  const chips = el("div", "sp-assistant__chips");
  const form = el("form", "sp-assistant__form");
  const input = el("input");
  input.type = "text";
  input.maxLength = 500;
  input.autocomplete = "off";
  const send = el("button", "sp-assistant__send");
  send.type = "submit";
  send.append(icon("M21 3 10 14M21 3l-7 18-4-7-7-4 18-7Z"));
  // Voice. Reading aloud uses only the voices installed on the device (an online voice would send the answer away). Listening uses the
  // browser's own recognition, which does send the sound to the browser's provider, so it is there only when the installation allows it
  // and the panel says so next to the button.
  const synth = window.speechSynthesis;
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const AUTO_READ = "safepermit:assistant:read-aloud";

  function deviceVoice(language) {
    if (!synth || !window.SpeechSynthesisUtterance) return undefined;
    return synth.getVoices().find(function (v) { return v.localService && v.lang.toLowerCase().startsWith(language); });
  }

  let reading = null; // The button of the answer being read.
  function quiet() {
    if (synth) synth.cancel();
    if (reading) reading.textContent = t("Read aloud", "اقرأ بصوت");
    reading = null;
  }
  function read(button, text, language) {
    const same = reading === button;
    quiet();
    const voice = deviceVoice(language);
    if (same || !voice) return;
    const words = new SpeechSynthesisUtterance(text.replace(/•/g, ""));
    words.voice = voice;
    words.lang = voice.lang;
    words.onend = words.onerror = function () { if (reading === button) { button.textContent = t("Read aloud", "اقرأ بصوت"); reading = null; } };
    reading = button;
    button.textContent = t("Stop", "إيقاف القراءة");
    synth.speak(words);
  }

  const autoBox = el("input");
  autoBox.type = "checkbox";
  try { autoBox.checked = localStorage.getItem(AUTO_READ) === "1"; } catch (_) { /* The choice lasts for this page only. */ }
  autoBox.addEventListener("change", function () {
    try { localStorage.setItem(AUTO_READ, autoBox.checked ? "1" : "0"); } catch (_) { /* As above. */ }
    if (!autoBox.checked) quiet();
  });
  const autoText = el("span");
  const auto = el("label", "sp-assistant__auto");
  auto.append(autoBox, autoText);
  // With no voice on the device for the language there is nothing to press; the panel says why instead of just lacking the button.
  const noVoice = el("p", "sp-assistant__no-voice");

  function offerVoices() {
    const speaks = !!deviceVoice(ar() ? "ar" : "en");
    auto.hidden = !speaks;
    noVoice.hidden = speaks || !synth || synth.getVoices().length === 0;
  }

  function offerReading(bubble, text, language) {
    if (!deviceVoice(language)) return;
    const button = el("button", "sp-assistant__read", t("Read aloud", "اقرأ بصوت"));
    button.type = "button";
    button.addEventListener("click", function () { read(button, text, language); });
    bubble.append(button);
    if (autoBox.checked && dialog.open) read(button, text, language);
  }

  const mic = el("button", "sp-assistant__mic");
  mic.type = "button";
  mic.hidden = true;
  mic.setAttribute("aria-pressed", "false");
  const voiceNote = el("p", "sp-assistant__voice-note");
  voiceNote.hidden = true;
  voiceNote.setAttribute("role", "status");
  mic.append(icon("M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11a7 7 0 0 0 14 0M12 18v3M8 21h8"));

  function privacy() {
    return t("The microphone sends your voice to your browser's provider (Google or Microsoft) to turn it into text.",
      "المايك يرسل صوتك إلى مزود متصفحك (Google أو Microsoft) لتحويله إلى نص.");
  }

  let listening = null;
  function deaf() { if (listening) listening.abort(); }
  mic.addEventListener("click", function () {
    if (listening) { listening.stop(); return; }
    quiet();
    const recognition = new Recognition();
    const before = input.value.trim();
    recognition.lang = ar() ? "ar-JO" : "en-US";
    recognition.interimResults = true;
    recognition.onresult = function (event) {
      const heard = Array.from(event.results).map(function (r) { return r[0].transcript; }).join("");
      input.value = ((before ? before + " " : "") + heard).slice(0, input.maxLength);
    };
    recognition.onerror = function (event) {
      if (event.error === "aborted") return;
      voiceNote.textContent = event.error === "not-allowed" || event.error === "service-not-allowed"
        ? t("The browser did not allow the microphone.", "المتصفح لم يسمح باستخدام المايك.")
        : event.error === "no-speech" ? t("I heard nothing. Try again.", "لم أسمع شيئًا. أعد المحاولة.")
          : t("Speech could not be turned into text. You can type instead.", "تعذّر تحويل الكلام إلى نص. يمكنك الكتابة.");
    };
    recognition.onend = function () {
      listening = null;
      mic.setAttribute("aria-pressed", "false");
      if (dialog.open) input.focus();
    };
    voiceNote.textContent = privacy();
    listening = recognition;
    mic.setAttribute("aria-pressed", "true");
    try { recognition.start(); } catch (_) { recognition.onend(); }
  });

  function offerMicrophone(allowed) {
    mic.hidden = voiceNote.hidden = !(allowed && Recognition);
  }

  form.append(input, mic, send);
  const foot = el("div", "sp-assistant__foot");
  foot.append(auto, noVoice, form, voiceNote);
  dialog.append(head, log, welcome, alerts, chips, foot);
  if (synth) synth.getVoices(); // Asks the browser to load its voice list before the first answer.

  function labels() {
    openLabel.textContent = t("Smart assistant", "المساعد الذكي")
      + (warnings ? t(" — early warnings: ", " — تنبيهات مبكرة: ") + warnings : "");
    badge.textContent = warnings ? String(warnings) : "";   // a hidden "0" would still be part of the button's text
    badge.hidden = !warnings;
    alerts.textContent = t("Show early warnings", "اعرض التنبيهات المبكرة") + " (" + warnings + ")";
    alerts.hidden = !warnings || log.childElementCount > 0;
    title.textContent = t("SafePermit assistant", "مساعد SafePermit");
    close.setAttribute("aria-label", t("Close", "إغلاق"));
    note.textContent = t("Explains how to use the system. It can be wrong, and it cannot approve or change anything.",
      "يشرح استخدام النظام. قد يخطئ، ولا يعتمد ولا يغيّر شيئًا.");
    input.placeholder = t("Write your question", "اكتب سؤالك");
    input.setAttribute("aria-label", input.placeholder);
    send.setAttribute("aria-label", t("Send", "إرسال"));
    send.title = send.getAttribute("aria-label");
    hello.textContent = t("Hello! How can I help?", "أهلًا! كيف أقدر أساعدك؟");
    hint.textContent = t("Ask how to do something, or where your permits stand.", "اسأل كيف تعمل شيئًا، أو أين وصلت تصاريحك.");
    mic.setAttribute("aria-label", t("Speak your question", "تحدّث بسؤالك"));
    mic.title = mic.getAttribute("aria-label");
    voiceNote.textContent = privacy();
    autoText.textContent = t("Read answers aloud automatically", "اقرأ الردود بصوت تلقائيًا");
    noVoice.textContent = t("Reading aloud needs an English voice installed on this device (Windows settings, Time & language, Speech).",
      "القراءة بصوت تحتاج صوتًا عربيًا مثبتًا على هذا الجهاز (إعدادات Windows، الوقت واللغة، الكلام).");
    offerVoices();
    dialog.dir = ar() ? "rtl" : "ltr";
  }

  async function api(method, path, body) { return request(method, "/api/assistant/" + path, body); }

  async function request(method, url, body) {
    const headers = { Accept: "application/json" };
    if (method !== "GET") {
      headers["Content-Type"] = "application/json";
      headers["X-CSRF-TOKEN"] = (await (await fetch("/api/auth/csrf", { credentials: "same-origin" })).json()).token;
    }
    const response = await fetch(url, { method, credentials: "same-origin", headers, body: body && JSON.stringify(body) });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw Object.assign(new Error("assistant"), { status: response.status, code: data && data.code, detail: data && data.message });
    return data;
  }

  function say(who, text) {
    const bubble = el("div", "sp-assistant__msg sp-assistant__msg--" + who);
    const body = el("p", null, text);
    body.dir = "auto";
    bubble.append(body);
    log.append(bubble);
    log.scrollTop = log.scrollHeight;
    return bubble;
  }

  function link(url, text) {
    // Only addresses inside this site are followed.
    if (!url || url.charAt(0) !== "/" || url.charAt(1) === "/") return el("span", null, text);
    const a = el("a", null, text);
    a.href = url;
    return a;
  }

  // The same export the reports page uses. Nothing is fetched until the button is pressed, and each export is audited by the server.
  async function fetchReport(url, button, status) {
    button.disabled = true;
    status.textContent = t("Preparing the file…", "جارٍ تجهيز الملف…");
    try {
      const response = await fetch(url, { credentials: "same-origin" });
      if (!response.ok) {
        status.textContent = response.status === 413 ? t("This export is too large. Narrow the filters on the reports page.", "هذا التصدير كبير جدًا. ضيّق الفلاتر من صفحة التقارير.")
          : response.status === 401 || response.status === 403 ? t("Your account cannot open these reports.", "لا يستطيع حسابك فتح هذه التقارير.")
          : t("The file could not be downloaded. Try again.", "تعذّر تنزيل الملف. أعد المحاولة.");
        return;
      }
      const name = /filename="?([^";]+)/.exec(response.headers.get("Content-Disposition") || "");
      const address = URL.createObjectURL(await response.blob());
      const a = el("a");
      a.href = address;
      a.download = name ? name[1] : "report.csv";
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(address); }, 4000);
      status.textContent = t("The CSV file was downloaded. The export is recorded in the audit trail.", "تم تنزيل ملف CSV. تم تسجيل التصدير في سجل التدقيق.");
    } catch (_) {
      status.textContent = t("The file could not be downloaded. Try again.", "تعذّر تنزيل الملف. أعد المحاولة.");
    } finally {
      button.disabled = false;
    }
  }

  function downloadCard(file) {
    const card = el("div", "sp-assistant__download");
    card.dir = "auto";
    const name = el("span", "sp-assistant__file", file.title);
    if (file.note) name.append(el("small", null, file.note));
    const button = el("button", null, t("Download CSV", "تنزيل CSV"));
    button.type = "button";
    button.setAttribute("aria-label", button.textContent + " — " + file.title);
    const status = el("span", "sp-assistant__file-state");
    status.setAttribute("role", "status");
    button.addEventListener("click", function () { fetchReport(file.url, button, status); });
    card.append(name, button, status);
    return card;
  }

  // A new site or work area. Nothing is sent until the person presses, and the ordinary endpoint checks the account and the values.
  function confirmCard(action) {
    const card = el("form", "sp-assistant__action");
    card.noValidate = true;
    card.append(el("strong", "sp-assistant__action-title", action.title));
    const inputs = {};
    (action.fields || []).forEach(function (field) {
      const label = el("label", null, field.label);
      const control = el(field.input === "select" ? "select" : "input");
      if (field.input === "select") {
        control.append(new Option(t("Choose…", "اختر…"), ""));
        (field.options || []).forEach(function (o) { control.append(new Option(o.label, o.value)); });
      } else control.dir = "auto";
      control.name = field.name;
      control.value = field.value;
      control.required = true;
      inputs[field.name] = control;
      label.append(control);
      card.append(label);
    });
    const button = el("button", "sp-assistant__go", action.button);
    button.type = "submit";
    const status = el("span", "sp-assistant__file-state");
    status.setAttribute("role", "status");
    card.append(button, status);
    let done = false;
    const check = function () {
      button.disabled = done || Object.keys(inputs).some(function (name) { return !inputs[name].value.trim(); });
    };
    card.addEventListener("input", check);
    card.addEventListener("change", check);
    check();
    card.addEventListener("submit", async function (event) {
      event.preventDefault();
      if (button.disabled) return;
      button.disabled = true;
      const body = {};
      Object.keys(inputs).forEach(function (name) { body[name] = inputs[name].value.trim(); });
      status.textContent = t("Adding…", "جارٍ الإضافة…");
      try {
        await request("POST", action.url.replace("{siteId}", encodeURIComponent(body.siteId || "")), body);
        done = true;
        Object.keys(inputs).forEach(function (name) { inputs[name].disabled = true; });
        status.textContent = t("Added. Refresh the Sites and Areas page to see it in the list.", "تمت الإضافة. حدّث صفحة المواقع والمناطق لتظهر في القائمة.");
      } catch (error) {
        const known = {
          SITE_CODE_IN_USE: t("Another site already uses this code.", "هذا الرمز مستخدم لموقع آخر."),
          AREA_CODE_IN_USE: t("Another area of this site already uses this code.", "هذا الرمز مستخدم لمنطقة أخرى في الموقع."),
        };
        status.textContent = known[error.code] || error.detail || t("It could not be added. Check the values and try again.", "تعذّرت الإضافة. راجع القيم وأعد المحاولة.");
        check();
      }
    });
    return card;
  }

  // Opens a page, filled with what was said when there is a form to fill. The person saves there.
  function openCard(action) {
    const card = el("div", "sp-assistant__action");
    card.dir = "auto";
    card.append(el("strong", "sp-assistant__action-title", action.title));
    const values = {};
    (action.fields || []).forEach(function (field) {
      values[field.name] = field.value;
      if (field.label && field.value) card.append(el("span", "sp-assistant__action-value", field.label + ": " + (field.shown || field.value)));
    });
    const button = el("button", "sp-assistant__go", action.button);
    button.type = "button";
    button.addEventListener("click", function () {
      if (action.url.charAt(0) !== "/" || action.url.charAt(1) === "/") return;
      if (action.form) {
        const entry = { form: action.form, path: action.url.split(/[?#]/)[0], values: values, at: Date.now() };
        // Kept in this tab only, never in the address, and read once by the page it is for.
        try { sessionStorage.setItem("sp-assistant-prefill", JSON.stringify(entry)); } catch (_) { /* The page opens empty. */ }
      }
      dialog.close();
      const target = new URL(action.url, location.href);
      // Only the part after "#" differs: no new page will read the entry, so it is filled where we are.
      // A review page is the same page whenever it shows the same permit, whatever else its address carries.
      const same = (url) => action.form === "return" ? url.searchParams.get("id") : url.search;
      const stays = target.pathname === location.pathname && same(target) === same(new URL(location.href));
      // The very same address would reload the page, and the entry would be lost with the page that read it.
      if (!stays || target.hash) location.assign(target.href);
      if (stays && action.form) document.dispatchEvent(new CustomEvent("safepermit:assistant-prefill"));
    });
    card.append(button);
    return card;
  }

  /* One dated step of a permit's record: what happened, who and when (in the reader's own time zone), and the reason as written. */
  function recordEvent(event) {
    const line = el("div", "sp-assistant__event");
    const name = el("strong");
    name.append(event.url ? link(event.url, event.label) : event.label);
    line.append(name);
    if (event.by) { const who = el("span", "sp-assistant__who", event.by); who.dir = "auto"; line.append(who); }
    if (event.at) {
      const when = el("time", null, new Date(event.at).toLocaleString(document.documentElement.lang === "ar" ? "ar-JO-u-nu-latn" : "en-US",
        { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" }));
      when.dateTime = event.at;
      line.append(when);
    }
    if (event.note) { const note = el("span", "sp-assistant__reason", event.note); note.dir = "auto"; line.append(note); }
    return line;
  }

  function extras(bubble, answer) {
    (answer.actions || []).forEach(function (action) {
      bubble.append(action.kind === "confirm" ? confirmCard(action) : openCard(action));
    });
    (answer.downloads || []).forEach(function (file) {
      if (file.url.indexOf("/api/") === 0) bubble.append(downloadCard(file));
    });
    (answer.records || []).forEach(function (record) {
      const card = el("div", "sp-assistant__record");
      // The page's direction, not "auto": a permit number first would turn an Arabic card, and the dates on it, left to right.
      card.dir = document.documentElement.lang === "ar" ? "rtl" : "ltr";
      card.append(link(record.url, record.number + " — " + record.title), el("span", null, record.status + " · " + record.nextStep));
      if (record.reason) card.append(el("span", "sp-assistant__reason", t("Reviewer's reason: ", "سبب المراجع: ") + record.reason));
      (record.events || []).forEach(function (event) { card.append(recordEvent(event)); });
      bubble.append(card);
    });
    (answer.sources || []).forEach(function (source) {
      const line = el("div", "sp-assistant__source");
      line.append(link(source.url, source.title));
      bubble.append(line);
    });
    log.scrollTop = log.scrollHeight;
  }

  let busy = false;
  async function ask(question) {
    if (busy || !question.trim()) return;
    busy = true;
    dialog.classList.add("is-thinking");
    send.disabled = true;
    chips.replaceChildren();
    alerts.hidden = true;
    deaf();
    quiet();
    say("user", question);
    const waiting = say("assistant", t("Writing…", "يكتب…"));
    waiting.classList.add("is-waiting");
    try {
      const language = ar() ? "ar" : "en";
      const answer = await api("POST", "chat", { question, language, page: location.pathname.slice(0, 200), history: history.slice(-6), permitId: reviewed || undefined });
      waiting.firstChild.textContent = answer.answer;
      extras(waiting, answer);
      offerReading(waiting, answer.answer, language);
      // An answer taller than the panel is read from its first line, not its last.
      log.scrollTop = log.scrollHeight;
      const above = waiting.getBoundingClientRect().top - log.getBoundingClientRect().top;
      if (above < 0) log.scrollTop += above - 8;
      if (answer.kind === "OK") history.push({ role: "user", content: question }, { role: "assistant", content: answer.answer.slice(0, 2000) });
      input.value = "";
    } catch (error) {
      waiting.firstChild.textContent = error.status === 429
        ? t("Too many questions. Wait a minute and try again.", "أسئلة كثيرة. انتظر دقيقة ثم أعد المحاولة.")
        : t("The assistant could not answer. Try again.", "تعذّر على المساعد الإجابة. أعد المحاولة.");
      input.value = question;
    } finally {
      busy = false;
      waiting.classList.remove("is-waiting");
      dialog.classList.remove("is-thinking");
      send.disabled = false;
    }
  }

  async function suggest() {
    if (history.length || log.childElementCount) return;
    try {
      const status = await api("GET", "status?language=" + (ar() ? "ar" : "en"));
      offerMicrophone(status.voiceInput);
      // A question asked while these were on their way keeps the room for its answer.
      if (history.length || log.childElementCount) return;
      chips.replaceChildren(...status.suggestions.map(function (text) {
        const chip = el("button", null, text);
        chip.type = "button";
        chip.addEventListener("click", function () { input.focus(); ask(text); });
        return chip;
      }));
    } catch (_) { /* Suggestions are optional; a question can still be typed. */ }
  }

  // On a review page, one press asks for the permit on screen to be checked. It decides nothing and submits nothing.
  const review = /^\/(supervisor|safety|admin)\/review-permit\/?$/i.test(location.pathname);
  const reviewed = review ? (new URLSearchParams(location.search).get("id") || "").slice(0, 64) : "";
  const field = reviewed ? document.querySelector("textarea#reviewComment, textarea#safetyComment, textarea#adminComment") : null;
  if (field) {
    const check = el("button", "sp-assistant-check");
    check.type = "button";
    check.setAttribute("data-i18n-ignore", "");
    const name = function () { check.textContent = t("Check this permit with the assistant", "افحص هذا التصريح بالمساعد"); };
    name();
    new MutationObserver(name).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
    check.addEventListener("click", function () { open.click(); ask(t("Check this permit", "افحص هذا التصريح")); });
    field.parentElement.before(check);
  }

  // It calls for attention only until it has been opened once in this tab; after that it just floats.
  const SEEN = "safepermit:assistant:opened";
  try { if (!sessionStorage.getItem(SEEN)) open.classList.add("is-new"); } catch (_) { open.classList.add("is-new"); }

  // The focus square is for people who use the keyboard. After a click or a tap the button still gets focus back, without
  // the square, even if a key is pressed later (a screenshot shortcut, for one). Tabbing to it shows the square again.
  let pointer = false;
  document.addEventListener("pointerdown", function () { pointer = true; }, true);
  document.addEventListener("keydown", function () { pointer = false; }, true);
  open.addEventListener("pointerdown", function () { open.classList.add("is-quiet"); });
  open.addEventListener("blur", function () { open.classList.remove("is-quiet"); });
  function back() {
    open.classList.toggle("is-quiet", pointer);
    open.focus();
  }

  open.addEventListener("click", function () {
    open.classList.remove("is-new");
    try { sessionStorage.setItem(SEEN, "1"); } catch (_) { /* Only the greeting repeats. */ }
    labels(); dialog.showModal(); input.focus(); suggest();
  });
  close.addEventListener("click", function () { dialog.close(); back(); });
  // Back to the button however the dialog was closed (button or Escape).
  dialog.addEventListener("close", function () { deaf(); quiet(); back(); });
  // Leaving the page must not leave a voice talking or a microphone open.
  window.addEventListener("pagehide", function () { deaf(); quiet(); });
  form.addEventListener("submit", function (event) { event.preventDefault(); ask(input.value); });
  if (synth && synth.addEventListener) synth.addEventListener("voiceschanged", offerVoices);
  document.addEventListener("safepermit:languagechange", function () { deaf(); quiet(); labels(); if (dialog.open) suggest(); });

  alerts.addEventListener("click", function () { input.focus(); ask(t("Show early warnings", "اعرض التنبيهات المبكرة")); });

  labels();
  document.body.append(open, dialog);
  document.body.classList.add("sp-has-assistant");

  // Only the pages of those who oversee work ask; the server still decides who is told.
  if (/^\/(supervisor|safety|admin)\//i.test(location.pathname)) {
    api("GET", "warnings").then(function (found) { warnings = found.count; labels(); }).catch(function () { /* No number is shown. */ });
  }
})();
