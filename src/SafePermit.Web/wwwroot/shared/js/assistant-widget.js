/* The usage assistant panel. Loaded only on workspace pages when the installation enables it. Nothing is requested until the
 * button is pressed; the conversation lives in this page's memory only. All text from the model or from records is set with textContent. */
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

  const open = el("button", "sp-assistant-open");
  open.type = "button";
  open.setAttribute("aria-haspopup", "dialog");

  const dialog = el("dialog", "sp-assistant");
  dialog.setAttribute("aria-labelledby", "spAssistantTitle");
  const title = el("h2");
  title.id = "spAssistantTitle";
  const close = el("button", "sp-assistant__close", "×");
  close.type = "button";
  const head = el("div", "sp-assistant__head");
  head.append(title, close);
  const note = el("p", "sp-assistant__note");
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
  form.append(input, send);
  dialog.append(head, note, log, chips, form);

  function labels() {
    open.textContent = t("Assistant", "المساعد");
    title.textContent = t("SafePermit assistant", "مساعد SafePermit");
    close.setAttribute("aria-label", t("Close", "إغلاق"));
    note.textContent = t("Explains how to use the system. It can be wrong, and it cannot approve or change anything.",
      "يشرح استخدام النظام. قد يخطئ، ولا يعتمد ولا يغيّر شيئًا.");
    input.placeholder = t("Write your question", "اكتب سؤالك");
    input.setAttribute("aria-label", input.placeholder);
    send.textContent = t("Send", "إرسال");
    dialog.dir = ar() ? "rtl" : "ltr";
  }

  async function api(method, path, body) {
    const headers = { Accept: "application/json" };
    if (method !== "GET") {
      headers["Content-Type"] = "application/json";
      headers["X-CSRF-TOKEN"] = (await (await fetch("/api/auth/csrf", { credentials: "same-origin" })).json()).token;
    }
    const response = await fetch("/api/assistant/" + path, { method, credentials: "same-origin", headers, body: body && JSON.stringify(body) });
    const data = await response.json().catch(() => null);
    if (!response.ok) throw Object.assign(new Error("assistant"), { status: response.status });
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

  function extras(bubble, answer) {
    (answer.records || []).forEach(function (record) {
      const card = el("div", "sp-assistant__record");
      card.dir = "auto";
      card.append(link(record.url, record.number + " — " + record.title), el("span", null, record.status + " · " + record.nextStep));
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
    send.disabled = true;
    chips.replaceChildren();
    say("user", question);
    const waiting = say("assistant", t("Writing…", "يكتب…"));
    try {
      const answer = await api("POST", "chat", { question, language: ar() ? "ar" : "en", page: location.pathname.slice(0, 200), history: history.slice(-6) });
      waiting.firstChild.textContent = answer.answer;
      extras(waiting, answer);
      if (answer.kind === "OK") history.push({ role: "user", content: question }, { role: "assistant", content: answer.answer.slice(0, 2000) });
      input.value = "";
    } catch (error) {
      waiting.firstChild.textContent = error.status === 429
        ? t("Too many questions. Wait a minute and try again.", "أسئلة كثيرة. انتظر دقيقة ثم أعد المحاولة.")
        : t("The assistant could not answer. Try again.", "تعذّر على المساعد الإجابة. أعد المحاولة.");
      input.value = question;
    } finally {
      busy = false;
      send.disabled = false;
    }
  }

  async function suggest() {
    if (history.length || log.childElementCount) return;
    try {
      const status = await api("GET", "status?language=" + (ar() ? "ar" : "en"));
      chips.replaceChildren(...status.suggestions.map(function (text) {
        const chip = el("button", null, text);
        chip.type = "button";
        chip.addEventListener("click", function () { input.focus(); ask(text); });
        return chip;
      }));
    } catch (_) { /* Suggestions are optional; a question can still be typed. */ }
  }

  open.addEventListener("click", function () { labels(); dialog.showModal(); input.focus(); suggest(); });
  close.addEventListener("click", function () { dialog.close(); });
  // Back to the button however the dialog was closed (button or Escape).
  dialog.addEventListener("close", function () { open.focus(); });
  form.addEventListener("submit", function (event) { event.preventDefault(); ask(input.value); });
  document.addEventListener("safepermit:languagechange", function () { labels(); if (dialog.open) suggest(); });

  labels();
  document.body.append(open, dialog);
  document.body.classList.add("sp-has-assistant");
})();
