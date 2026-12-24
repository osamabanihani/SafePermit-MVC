/* The usage assistant: a floating panel on workspace pages, and the whole conversation in place on the assistant's own page
 * (#assistantChat). Loaded only on workspace pages when the installation enables it. Until the button is pressed the
 * only requests are the number of early warnings, on the pages of those who oversee work, and the assistant's status for someone who
 * turned on "answer to my name". The conversation lives in this page's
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

  // On the assistant's own page the conversation is part of the page: no button, no dialog, nothing to close.
  const place = document.getElementById("assistantChat");
  const dialog = el(place ? "div" : "dialog", "sp-assistant" + (place ? " sp-assistant--page" : ""));
  const shown = function () { return !!place || dialog.open; };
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
  head.append(helmet(), who);
  if (!place) head.append(close);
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
  // and the microphone's tooltip and the assistant's page say so.
  const synth = window.speechSynthesis;
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const AUTO_READ = "safepermit:assistant:read-aloud";

  function deviceVoice(language) {
    if (!synth || !window.SpeechSynthesisUtterance) return undefined;
    const own = synth.getVoices().filter(function (v) { return v.localService && v.lang.toLowerCase().startsWith(language); });
    // Saif is a man's name: a man's voice is used where the device has one.
    return own.find(function (v) { return /\b(naayf|hamed|shakir|david|mark|george|ryan|guy)\b/i.test(v.name); }) || own[0];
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
    if (autoBox.checked && shown() && !talking && !silent()) read(button, text, language);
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

  /* The conversation: one press on the microphone starts it, and Saif listens, thinks, answers aloud and listens again until the
   * person presses again, says goodbye, falls silent, closes the panel or leaves the page. A page that Saif himself opens for the
   * person carries it on, beside the page. The microphone is never open while he
   * thinks or speaks: he would hear himself, and could confirm his own question. */
  let listening = null;
  let talking = false;
  let silences = 0;
  let turn = 0;         // Speech that was cut short reports its end late; only the end of the latest words opens the microphone again.
  let wanted = false;   // The conversation was asked for before the panel knew whether there is a microphone.
  let pending = null;   // The one card that "confirm" may press: the last one prepared, complete, and unchanged since it was read out.
  let missing = null;   // The empty field of the pending card that was just asked for; the next words are its value.
  let choices = [];     // The pages of "did you mean …?", from the last answer only.
  let docking = false;  // The panel closes only to come back beside the same page.
  let opener = null;    // What "open it" may press, from the last answer only.

  function deaf() {
    if (!listening) return;
    const old = listening;
    listening = null;
    old.onresult = old.onerror = old.onend = null;
    try { old.abort(); } catch (_) { /* It had already ended. */ }
  }

  function voiceState(state, text) {
    dialog.dataset.voice = state;
    mic.setAttribute("aria-pressed", String(talking));
    mic.setAttribute("aria-label", talking ? t("End the conversation", "إنهاء المحادثة") : t("Talk with Saif", "تحدّث مع سيف"));
    mic.title = mic.getAttribute("aria-label") + ". " + privacy();
    voiceNote.textContent = text || privacy();
    // The colour of the microphone and the helmet show the state; in words it is for screen readers. Only a problem takes room on the screen.
    voiceNote.classList.toggle("is-spoken", !!state || !text);
  }

  function endTalk(text) {
    const was = talking;
    talking = false;
    turn++;
    deaf();
    forget();
    voiceState("", text);
    // Beside a page the person may be writing in it: the focus is theirs.
    if (was && shown() && !busy && (!dialog.classList.contains("is-beside") || dialog.contains(document.activeElement))) input.focus();
  }

  // Compared as whole sentences: spelling differences, punctuation and his name around them do not count.
  function plain(words) {
    return words.toLowerCase().replace(/[\u064B-\u065F\u0670\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
      .replace(/[.,،!?؟]/g, " ").replace(/\s+/g, " ").trim()
      .replace(/^(يا |hey |ok |okay )?(سيف|saif)( |$)/, "").replace(/ (يا )?(سيف|saif)$/, "").trim();
  }
  const CONFIRM = ["اكد", "اكدها", "confirm", "confirm it"];
  const CANCEL = ["الغاء", "الغي", "الغيها", "لا تضيف", "cancel", "cancel it"];
  const OPEN = ["افتح", "افتحها", "افتح النموذج", "افتح الصفحه", "open", "open it", "open the form", "open the page"];
  // "Stop" is not here: it belongs to stopping work.
  const BYE = ["شكرا", "خلص شكرا", "مع السلامه", "باي", "انهاء المحادثه", "thanks", "thank you", "goodbye", "bye", "end the conversation"];

  // Danger and stopping work are never the value of a field, whatever he was asking for.
  const URGENT = /^(please |لو سمحت )?(stop|halt|danger|emergency|اوقف|اوقفوا|وقف|وقفوا|خطر|في خطر|طوارئ)( |$)/;
  const YES = ["نعم", "اه", "ايوه", "yes", "yeah"];
  const NO = ["لا", "no"];
  const ORDER = [["الاول", "الاولي", "اول واحد", "first", "the first", "the first one", "one"], ["الثاني", "الثانيه", "ثاني واحد", "second", "the second", "the second one", "two"], ["الثالث", "الثالثه", "ثالث واحد", "third", "the third", "the third one", "three"]];

  // The words of a name, without "open" before it or the Arabic "the" on it.
  function bare(words) {
    return plain(words).replace(/^(افتحلي|افتح|بدي|قصدي|اقصد|open|i mean) /, "").replace(/^(the|صفحه|الصفحه) /, "").replace(/&/g, "and").split(" ")
      .map(function (w) { return w.length > 4 ? w.replace(/^ال/, "") : w; }).filter(Boolean);
  }

  // One of the pages that were offered, by its place in the list or by words that fit only it.
  function chosen(said) {
    if (choices.length === 1 && YES.includes(said)) return choices[0];
    const place = ORDER.findIndex(function (names) { return names.includes(said); });
    if (place >= 0) return choices[place] || null;
    const words = bare(said);
    const fit = words.length ? choices.filter(function (c) { const name = bare(c.title); return words.every(function (w) { return name.includes(w); }); }) : [];
    return fit.length === 1 ? fit[0] : null;
  }

  // Said aloud when the device has a voice for the language. Goes on in any case: with no voice, on an error, or if the end is never reported.
  function utter(text, language, then) {
    if (synth) synth.cancel();
    const voice = silent() ? undefined : deviceVoice(language);
    let over = false;
    const finish = function (event) {
      if (over) return;
      over = true;
      clearTimeout(guard);
      then(event && event.error);
    };
    // A long answer is on the screen; its beginning is enough to hear.
    let words = text.replace(/•/g, "");
    if (words.length > 420) {
      const end = Math.max(words.lastIndexOf(".", 420), words.lastIndexOf("\n", 420), words.lastIndexOf("؟", 420));
      words = words.slice(0, end > 80 ? end + 1 : 420) + " " + (language === "ar" ? "والباقي على الشاشة." : "The rest is on the screen.");
    }
    const guard = setTimeout(function () { if (synth) synth.cancel(); finish(); }, voice ? 5000 + words.length * 130 : 0);
    if (!voice) return;
    const said = new SpeechSynthesisUtterance(words);
    said.voice = voice;
    said.lang = voice.lang;
    said.onend = finish;
    said.onerror = finish;
    synth.speak(said);
  }

  function answerAloud(text, then) {
    if (!talking) return;
    deaf();
    voiceState("speaking", t("Saif is speaking. Press the microphone to end.", "سيف يتكلم. اضغط المايك لإنهاء المحادثة."));
    const mine = ++turn;
    utter(text, ar() ? "ar" : "en", function () { if (talking && turn === mine) (then || listen)(); });
  }

  function listen() {
    if (!talking || listening || busy) return;
    const recognition = new Recognition();
    let heard = "";
    let failed = "";
    // A code is made of English letters, whatever the language of the conversation.
    recognition.lang = ar() && !(asked() && missing.name === "code") ? "ar-JO" : "en-US";
    recognition.interimResults = true;
    recognition.onresult = function (event) {
      const parts = Array.from(event.results);
      input.value = parts.map(function (r) { return r[0].transcript; }).join("").slice(0, input.maxLength);
      heard = parts.filter(function (r) { return r.isFinal; }).map(function (r) { return r[0].transcript; }).join("").slice(0, input.maxLength);
    };
    recognition.onerror = function (event) { failed = event.error; };
    recognition.onend = function () {
      if (listening !== recognition) return;
      listening = null;
      if (!talking) return;
      if (failed && failed !== "no-speech" && failed !== "aborted") {
        endTalk(failed === "not-allowed" || failed === "service-not-allowed"
          ? t("The browser did not allow the microphone.", "المتصفح لم يسمح باستخدام المايك.")
          : t("Speech could not be turned into text. You can type instead.", "تعذّر تحويل الكلام إلى نص. يمكنك الكتابة."));
        return;
      }
      if (heard.trim()) { silences = 0; hear(heard.trim()); return; }
      if (++silences >= 3) endTalk(t("I heard nothing, so I stopped listening. Press the microphone to talk again.", "لم أسمع شيئًا فأوقفت الاستماع. اضغط المايك لنكمل."));
      else setTimeout(listen, 300);
    };
    listening = recognition;
    voiceState("listening", t("Listening… Press the microphone to end. ", "أسمعك… اضغط المايك لإنهاء المحادثة. ") + privacy());
    try { recognition.start(); } catch (_) { recognition.onend(); }
  }

  async function hear(words) {
    turn++;
    const said = plain(words);
    if (BYE.includes(said)) {
      say("user", words);
      input.value = "";
      const bye = t("Goodbye. I'm here when you need me.", "مع السلامة. أنا هنا متى احتجتني.");
      say("assistant", bye);
      answerAloud(bye, function () { endTalk(); });
      return;
    }
    if (CONFIRM.includes(said) && !asked()) { await confirmed(words); return; }
    if (CANCEL.includes(said) && pending) {
      say("user", words);
      input.value = "";
      forget();
      tell(t("Cancelled. Nothing was added.", "أُلغيت. لم يُضف شيء."));
      return;
    }
    if (OPEN.includes(said) && opener) { input.value = ""; opener(); return; }
    if (choices.length) {
      const one = chosen(said);
      if (one) { say("user", words); input.value = ""; one.go(); return; }
      if (NO.includes(said) || CANCEL.includes(said)) { say("user", words); input.value = ""; choices = []; tell(t("All right. What would you like?", "طيب. شو تريد؟")); return; }
    }
    // Called by name, he is being asked something new; anything else is the value he asked for.
    if (asked() && !URGENT.test(said) && !/^\s*((يا|hey)\s+)?(سيف|saif)([\s،,.!؟?]|$)/i.test(words)) {
      say("user", words);
      input.value = "";
      const kept = !CONFIRM.includes(said) && pending.fill(missing.name, words);
      readOut(kept ? "" : t("I did not get that. ", "لم ألتقط ذلك. "));
      return;
    }
    voiceState("thinking", t("Saif is thinking…", "سيف يفكر…"));
    const answer = await ask(words);
    if (!talking) return;
    if (!answer) { endTalk(refused + t(" The conversation has ended.", " انتهت المحادثة.")); return; }
    follow(answer);
  }

  function tell(text, then) { say("assistant", text); answerAloud(text, then); }

  function forget() {
    if (pending) clearTimeout(pending.timer);
    pending = null;
    missing = null;
  }

  function asked() { return !!(pending && missing); }

  // The card that waits: its next empty field is asked for; a full one is read out, and only then may "confirm" press it.
  function readOut(before) {
    const card = pending;
    card.stay();
    missing = card.missing();
    if (missing) { tell(before + missing.question); return; }
    card.read = true;
    answerAloud(before + card.details() + t(" Say \"confirm\" to add it, or \"cancel\".", " قل «أكّد» للإضافة، أو «إلغاء»."));
  }

  // What to say after an answer, and what the next words may do.
  function follow(answer) {
    const actions = answer.actions || [];
    if (actions.length === 1 && actions[0].kind === "open") { answerAloud(answer.answer, opener); return; }
    if (actions.length === 1 && actions[0].kind === "prefill") { answerAloud(answer.answer, opener); return; }
    if (pending) { readOut(""); return; }
    answerAloud(answer.answer + (opener ? t(" Say \"open it\" to go to the page.", " قل «افتحها» للانتقال إلى الصفحة.") : ""));
  }

  async function confirmed(words) {
    say("user", words);
    input.value = "";
    const card = pending;
    forget();
    if (!card || !card.read) { tell(t("There is nothing to confirm.", "لا يوجد ما أؤكده.")); return; }
    voiceState("thinking", t("Saif is working…", "سيف ينفّذ…"));
    const result = await card.press();
    if (!talking) return;
    // A code that is taken is the one refusal that another word can put right.
    if (card.taken()) { pending = card; card.read = false; card.empty("code"); readOut(result + " "); return; }
    tell(result);
  }

  mic.addEventListener("click", function () {
    if (talking) { quiet(); endTalk(); return; }
    if (busy) return;
    quiet();
    talking = true;
    silences = 0;
    input.value = "";
    listen();
  });

  // A question that was typed or chosen: during a conversation it is a part of it.
  function put(text) {
    if (!talking) { ask(text); return; }
    if (busy || !text.trim()) return;
    deaf();
    quiet();
    hear(text.trim());
  }

  /* "Answer to my name": off until the person turns it on, for their account in this browser. While it is on, the microphone stays open on
   * workspace pages and the browser's provider hears whatever is said near it, so a bar whose microphone button closes it is shown the whole time. Here,
   * words without the name are dropped at once: they are not shown, kept or sent to SafePermit. It is closed while he talks or thinks and
   * while the page is out of sight. Computers only: phones sound a tone each time listening starts again. */
  const EAR = "safepermit:assistant:answer-to-name";
  const phone = /Android|iPhone|iPad|Mobi/i.test(navigator.userAgent);
  const NAME = ["سيف", "ياسيف", "saif", "seif", "sayf", "saife", "saef"];
  const LIKE = ["صيف", "السيف", "safe"];   // What a recognizer may write for the name: taken only when called ("hey …") or said alone.
  const CALL = ["يا", "hey", "hi", "hello", "ok", "okay", "مرحبا", "اهلا", "هلا", "الو"];
  let ear = false;
  let waiting = null;
  let paused = false;   // Another tab took the microphone; this one tries again when the person comes back to it.
  let failures = 0;
  let retry = 0;
  let tending = 0;
  const earBox = el("input");
  earBox.type = "checkbox";
  const earText = el("span");
  const earLabel = el("label", "sp-assistant__auto");
  earLabel.append(earBox, earText);
  const earNote = el("p", "sp-assistant__ear-note");
  earNote.id = "spAssistantEarNote";
  earBox.setAttribute("aria-describedby", earNote.id);
  earLabel.hidden = earNote.hidden = true;
  const sign = el("div", "sp-assistant-ear");
  sign.hidden = true;
  sign.classList.toggle("is-alone", !!place);   // No helmet button on the assistant's own page.
  sign.setAttribute("role", "group");
  let bar = false;   // The bar stays on the page after its microphone is closed, so that it can be opened again there.
  const tool = function (name, path) {
    const button = el("button", "sp-assistant-ear__" + name);
    button.type = "button";
    if (path) button.append(icon(path));
    return button;
  };
  const signWrite = tool("write", "M12 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M18.4 3.6a2 2 0 0 1 2.9 2.9L13 15l-4 1 1-4z");
  const signMic = tool("mic", "M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11a7 7 0 0 0 14 0M12 18v3M8 21h8");
  const signOrb = tool("orb");
  const signVoice = tool("voice", "M4 9v6h4l5 4V5L8 9zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11");
  sign.append(signWrite, signMic, signOrb, signVoice);

  // His voice, turned off from the bar. It holds only where the bar is, so nobody is left without a way to turn it on again.
  const SILENT = "safepermit:assistant:silent";
  let hushed = false;
  try { hushed = localStorage.getItem(SILENT) === "1"; } catch (_) { /* He speaks. */ }
  function silent() { return bar && hushed; }

  function account() { try { return String(window.SafePermitAccountData.account().id || ""); } catch (_) { return ""; } }

  // What was asked of him: "" when only the name was said, null when he was not called.
  function called(words) {
    const said = words.trim().split(/\s+/);
    const keys = said.map(function (w) { return w.toLowerCase().replace(/[\u064B-\u065F\u0670\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/[^\p{L}\p{N}]/gu, ""); });
    const at = CALL.includes(keys[0]) ? 1 : 0;
    const rest = said.slice(at + 1).join(" ");
    if (NAME.includes(keys[at]) && keys[at + 1] !== "الدين") return rest;
    if (LIKE.includes(keys[at]) && (at || !rest)) return rest;
    if (keys.length > 2 && NAME.includes(keys[keys.length - 1]) && keys[keys.length - 2] === "يا") return said.slice(0, -2).join(" ");
    return null;
  }

  function mayWait() {
    return ear && !mic.hidden && !talking && !busy && !paused && !document.hidden && !(synth && (synth.speaking || synth.pending));
  }

  function stopWaiting() {
    if (!waiting) return;
    const old = waiting;
    waiting = null;
    old.onresult = old.onerror = old.onend = null;
    try { old.abort(); } catch (_) { /* It had already ended. */ }
  }

  function signOn() { return t("Microphone on. Say \"Saif\".", "المايك مفتوح. قل «سيف»."); }

  function showEar() {
    const open = mayWait();
    sign.hidden = !bar || mic.hidden || (!place && dialog.open);
    const words = open ? signOn() : ear ? t("Microphone paused.", "المايك متوقف مؤقتًا.") : t("Microphone off.", "المايك مغلق.");
    const about = words + " " + (ear ? t("Press to turn it off. ", "اضغط لإيقافه. ") : t("Press to turn it on. ", "اضغط لتشغيله. ")) + privacy();
    if (signMic.title !== about) { signMic.title = about; sign.setAttribute("aria-label", t("Saif", "سيف") + ". " + words); }
    signMic.setAttribute("aria-pressed", String(ear));
    signVoice.setAttribute("aria-pressed", String(!hushed));
    signVoice.title = hushed ? t("Saif's voice is off. Press to turn it on.", "صوت سيف مكتوم. اضغط لتشغيله.") : t("Mute Saif's voice", "اكتم صوت سيف");
    sign.classList.toggle("is-on", open);
    if (open && voiceNote.textContent !== words) { voiceNote.textContent = words; voiceNote.classList.remove("is-spoken"); }
    if (!open && !talking && voiceNote.textContent === signOn()) voiceState("");
  }

  function setEar(on, why) {
    ear = on;
    if (on) bar = true;
    earBox.checked = on;
    failures = retry = 0;
    paused = false;
    try { if (on) localStorage.setItem(EAR, account()); else localStorage.removeItem(EAR); } catch (_) { /* The choice lasts for this page only. */ }
    if (on && !tending) tending = setInterval(tend, 500);
    if (!on) { if (!bar) { clearInterval(tending); tending = 0; } stopWaiting(); if (!talking) voiceState("", why); }
    tend();
  }

  function tend() {
    showEar();
    if (!mayWait()) { stopWaiting(); return; }
    if (waiting || Date.now() < retry) return;
    const recognition = new Recognition();
    let last = [];
    let failed = "";
    const heard = function (options) {
      for (const words of options) {
        const asked = called(words);
        if (asked !== null) { answerTo(asked); return true; }
      }
      return false;
    };
    recognition.lang = ar() ? "ar-JO" : "en-US";
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 5;   // The name is short: it is often the second or third guess.
    recognition.onresult = function (event) {
      if (waiting !== recognition || !mayWait()) return;
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const options = Array.from(event.results[i], function (r) { return r.transcript; });
        if (!event.results[i].isFinal) { last = options; continue; }
        last = [];
        failures = 0;
        if (heard(options)) return;
      }
    };
    recognition.onerror = function (event) { failed = event.error; };
    recognition.onend = function () {
      if (waiting !== recognition) return;
      waiting = null;
      if (mayWait() && heard(last)) return;
      if (failed === "not-allowed" || failed === "service-not-allowed") { setEar(false, t("The browser did not allow the microphone.", "المتصفح لم يسمح باستخدام المايك.")); return; }
      if (failed === "aborted") paused = true;
      else if (failed && failed !== "no-speech" && ++failures >= 3) {
        setEar(false, t("Listening for the name stopped: the microphone or the browser's speech service is not available.", "توقف انتظار الاسم: المايك أو خدمة الصوت في المتصفح غير متاحة."));
        return;
      }
      retry = Date.now() + (failures ? 3000 * failures : 300);
    };
    waiting = recognition;
    try { recognition.start(); } catch (_) { waiting = null; retry = Date.now() + 1000; }
  }

  // Called by name: the small panel opens beside the page, and the focus stays where the person was working.
  function answerTo(words) {
    stopWaiting();
    if (!shown()) {
      const working = document.activeElement;
      labels();
      dialog.classList.add("is-beside");
      open.style.visibility = "hidden";
      if (document.querySelector("dialog:modal")) dialog.showModal(); else dialog.show();
      if (working && working !== document.body && working !== open && !sign.contains(working)) working.focus({ preventScroll: true }); else mic.focus();
    }
    talking = true;
    silences = 0;
    showEar();
    if (words) hear(words); else tell(t("Yes, go ahead.", "نعم، تفضّل."));
  }

  earBox.addEventListener("change", function () { bar = earBox.checked; setEar(earBox.checked); });
  signWrite.addEventListener("click", function () {
    if (!place) { open.click(); return; }
    place.scrollIntoView({ block: "nearest" });
    input.focus();
  });
  signMic.addEventListener("click", function () { if (ear && talking) { quiet(); endTalk(); } setEar(!ear); });
  // The same as calling him; on his own page it also ends the conversation, as the microphone there does.
  signOrb.addEventListener("click", function () {
    if (talking) { quiet(); endTalk(); return; }
    if (busy) return;
    quiet();
    answerTo("");
  });
  signVoice.addEventListener("click", function () {
    hushed = !hushed;
    try { localStorage.setItem(SILENT, hushed ? "1" : "0"); } catch (_) { /* The choice lasts for this page only. */ }
    if (hushed) quiet();
    showEar();
  });
  // Turned on or off in another tab.
  window.addEventListener("storage", function (event) { if (event.key === EAR && ear && event.newValue !== account()) { bar = false; setEar(false); } });
  window.addEventListener("focus", function () { paused = false; });

  function offerMicrophone(allowed) {
    mic.hidden = voiceNote.hidden = !(allowed && Recognition);
    earLabel.hidden = earNote.hidden = mic.hidden || phone || !account();
    // "Talk with Saif" was pressed on the greeting. Where talking is not possible, the panel is simply open for typing.
    if (wanted && !mic.hidden && !talking && shown()) mic.click();
    wanted = false;
  }

  form.append(input, mic, send);
  const foot = el("div", "sp-assistant__foot");
  foot.append(auto, noVoice, earLabel, earNote, form, voiceNote);
  dialog.append(head, log, welcome, alerts, chips, foot);
  if (synth) synth.getVoices(); // Asks the browser to load its voice list before the first answer.

  function labels() {
    openLabel.textContent = t("Saif, smart assistant", "سيف، المساعد الذكي")
      + (warnings ? t(" — early warnings: ", " — تنبيهات مبكرة: ") + warnings : "");
    badge.textContent = warnings ? String(warnings) : "";   // a hidden "0" would still be part of the button's text
    badge.hidden = !warnings;
    alerts.textContent = t("Show early warnings", "اعرض التنبيهات المبكرة") + " (" + warnings + ")";
    alerts.hidden = !warnings || log.childElementCount > 0;
    title.textContent = t("Saif, SafePermit assistant", "سيف، مساعد SafePermit");
    close.setAttribute("aria-label", t("Close", "إغلاق"));
    note.textContent = t("Saves nothing before you confirm, and never approves or activates a permit. It can be wrong.",
      "لا يحفظ شيئًا قبل تأكيدك، ولا يعتمد تصريحًا ولا يفعّله. قد يخطئ.");
    input.placeholder = t("Write your question", "اكتب سؤالك");
    input.setAttribute("aria-label", input.placeholder);
    send.setAttribute("aria-label", t("Send", "إرسال"));
    send.title = send.getAttribute("aria-label");
    hello.textContent = t("Hello, I'm Saif. How can I help?", "أهلًا، أنا سيف. كيف أقدر أساعدك؟");
    earText.textContent = t("Answer when I say \"Saif\"", "ردّ عندما أقول «سيف»");
    earNote.textContent = t("The microphone stays open on SafePermit pages, and your browser's provider hears what is said near it.",
      "يبقى المايك مفتوحًا في صفحات SafePermit، ويصل ما يُقال قربه إلى مزود متصفحك.");
    earLabel.title = earNote.textContent;
    signWrite.title = t("Write to Saif", "اكتب لسيف");
    signWrite.setAttribute("aria-label", signWrite.title);
    signMic.setAttribute("aria-label", t("Answer when I say \"Saif\"", "ردّ عندما أقول «سيف»"));
    signOrb.title = t("Talk with Saif", "تحدّث مع سيف");
    signOrb.setAttribute("aria-label", signOrb.title);
    signVoice.setAttribute("aria-label", t("Saif's voice", "صوت سيف"));
    sign.dir = ar() ? "rtl" : "ltr";
    hint.textContent = t("Ask how to do something, or where your permits stand.", "اسأل كيف تعمل شيئًا، أو أين وصلت تصاريحك.");
    if (!talking) voiceState("");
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
    let taken = false;
    // For the conversation: what is still empty, and the same button, pressed for the person while the card is as it was read out.
    const area = !!inputs.siteId;
    const mine = {
      missing: function () {
        const name = ["name", "code", "siteId"].find(function (n) { return inputs[n] && !inputs[n].value.trim(); });
        if (!name) return null;
        const sites = name === "siteId" ? Array.from(inputs.siteId.options).slice(1, 5).map(function (o) { return o.textContent; }).join(t(", ", "، ")) : "";
        return { name: name, question: name === "siteId" ? t("Which site is it in? For example: ", "في أي موقع؟ مثلًا: ") + sites + "."
          : name === "code" ? t("What is its code? Say it in letters or numbers.", "شو رمزه؟ قله بالأحرف الإنجليزية أو الأرقام، أو قل cancel للإلغاء.")
          : area ? t("What is the area called?", "شو اسم المنطقة؟") : t("What is the site called?", "شو اسم الموقع؟") };
      },
      // Puts what was said into the field that was asked for. False when it cannot be its value.
      fill: function (name, words) {
        const control = inputs[name];
        if (name === "siteId") {
          const said = bare(words).join(" ");
          const fit = Array.from(control.options).slice(1).filter(function (o) { const own = bare(o.textContent).join(" "); return own === said || (said.length > 2 && (own.includes(said) || said.includes(own))); });
          if (fit.length !== 1) return false;
          control.value = fit[0].value;
        } else if (name === "code") {
          const code = words.toUpperCase().replace(/^\s*(THE |ITS )?CODE( IS)? /, "").replace(/\b(DASH|HYPHEN)\b/g, "-").replace(/[^\p{L}\p{N}_-]/gu, "");
          if (!code || code.length > 30) return false;
          control.value = code;
        } else {
          const own = words.trim().replace(/^(اسمها|اسمه|الاسم|it is called|it's called|the name is|called)\s+/i, "").replace(/[.،,!؟?\s]+$/, "");
          if (own.length < 2 || own.length > 160) return false;
          control.value = own;
        }
        check();
        return true;
      },
      empty: function (name) { inputs[name].value = ""; check(); },
      taken: function () { return taken; },
      // Each answer gives the card another minute.
      stay: function () { clearTimeout(mine.timer); mine.timer = setTimeout(function () { if (pending === mine) forget(); }, 60000); },
      details: function () {
        if (button.disabled) return "";
        return action.title + ". " + Object.keys(inputs).map(function (name) {
          const control = inputs[name];
          return control.parentElement.firstChild.textContent + ": " + (control.tagName === "SELECT" ? control.selectedOptions[0].textContent : control.value.trim());
        }).join(t(", ", "، ")) + ".";
      },
      press: function () {
        return new Promise(function (resolve) {
          if (button.disabled) { resolve(t("Some fields are empty. Complete them, then press the button.", "بعض الحقول فارغة. أكملها ثم اضغط الزر.")); return; }
          card.addEventListener("sp-assistant-done", function () { resolve(status.textContent); }, { once: true });
          card.requestSubmit();
        });
      },
    };
    forget();
    pending = mine;
    mine.stay();
    const changed = function () { if (pending === mine) forget(); };
    card.addEventListener("input", changed);
    card.addEventListener("change", changed);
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
      if (pending === mine) forget();
      const body = {};
      Object.keys(inputs).forEach(function (name) { body[name] = inputs[name].value.trim(); });
      status.textContent = t("Adding…", "جارٍ الإضافة…");
      try {
        await request("POST", action.url.replace("{siteId}", encodeURIComponent(body.siteId || "")), body);
        done = true;
        taken = false;
        Object.keys(inputs).forEach(function (name) { inputs[name].disabled = true; });
        status.textContent = t("Added. Refresh the Sites and Areas page to see it in the list.", "تمت الإضافة. حدّث صفحة المواقع والمناطق لتظهر في القائمة.");
      } catch (error) {
        const known = {
          SITE_CODE_IN_USE: t("Another site already uses this code.", "هذا الرمز مستخدم لموقع آخر."),
          AREA_CODE_IN_USE: t("Another area of this site already uses this code.", "هذا الرمز مستخدم لمنطقة أخرى في الموقع."),
        };
        taken = !!known[error.code];
        status.textContent = known[error.code] || error.detail || t("It could not be added. Check the values and try again.", "تعذّرت الإضافة. راجع القيم وأعد المحاولة.");
        check();
      }
      card.dispatchEvent(new Event("sp-assistant-done"));
    });
    return card;
  }

  // Opens a page, filled with what was said when there is a form to fill. The person saves there.
  function openCard(action) {
    const card = el("div", "sp-assistant__action");
    card.dir = "auto";
    if (action.kind !== "choose") card.append(el("strong", "sp-assistant__action-title", action.title));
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
      const target = new URL(action.url, location.href);
      // Only the part after "#" differs: no new page will read the entry, so it is filled where we are.
      // A review page is the same page whenever it shows the same permit, whatever else its address carries.
      const same = (url) => action.form === "return" ? url.searchParams.get("id") : url.search;
      const stays = target.pathname === location.pathname && same(target) === same(new URL(location.href));
      // A page he opens during a conversation carries it on; a form does not, for it needs the person's hands.
      if (talking && (action.kind === "open" || action.kind === "choose")) {
        try { sessionStorage.setItem(CARRY, JSON.stringify({ at: Date.now(), title: action.title })); docking = stays; } catch (_) { /* The conversation ends here. */ }
      }
      if (!place) dialog.close();   // On the assistant's own page there is no panel to close.
      // The very same address would reload the page, and the entry would be lost with the page that read it.
      if (!stays || target.hash) location.assign(target.href);
      if (stays && action.form) document.dispatchEvent(new CustomEvent("safepermit:assistant-prefill"));
    });
    card.append(button);
    if (action.kind === "choose") choices.push({ title: action.title, go: function () { button.click(); } });
    else opener = opener === null ? function () { button.click(); } : undefined;   // More than one card: the person chooses.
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
      if (action.kind === "setting") return;   // Done already; there is nothing to press.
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

  // The language or theme that was asked for: the same change as the buttons in the header, and only to values this page knows.
  let changing = false;
  function change(action) {
    (action.fields || []).forEach(function (field) {
      if (field.name === "language" && ["ar", "en"].includes(field.value) && window.SafePermitI18n) {
        changing = true;
        try { window.SafePermitI18n.setLanguage(field.value); } finally { changing = false; }
      }
      if (field.name === "theme" && window.SafePermitTheme) {
        const theme = window.SafePermitTheme;
        if (["dark", "light", "toggle"].includes(field.value)) theme.setTheme(field.value === "toggle" ? (theme.getTheme() === "dark" ? "light" : "dark") : field.value);
      }
    });
  }

  let busy = false;
  let refused = "";   // Why the last question was not answered.
  // The examples beside the conversation, on the assistant's own page.
  const examples = place ? Array.from(document.querySelectorAll("[data-assistant-try]")) : [];
  async function ask(question) {
    if (busy || !question.trim()) return null;
    busy = true;
    let given = null;
    // Whatever was waiting for a word belonged to the last answer.
    forget();
    opener = null;
    choices = [];
    examples.forEach(function (b) { b.disabled = true; });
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
      (answer.actions || []).forEach(function (action) { if (action.kind === "setting") change(action); });
      waiting.firstChild.textContent = answer.answer;
      extras(waiting, answer);
      // Arabic asked on an English page may be answered in Arabic: the voice goes by the answer.
      offerReading(waiting, answer.answer, ar() || /^[^A-Za-z]*[\u0621-\u064a]/.test(answer.answer) ? "ar" : "en");
      given = answer;
      // An answer taller than the panel is read from its first line, not its last.
      log.scrollTop = log.scrollHeight;
      const above = waiting.getBoundingClientRect().top - log.getBoundingClientRect().top;
      if (above < 0) log.scrollTop += above - 8;
      if (answer.kind === "OK") history.push({ role: "user", content: question }, { role: "assistant", content: answer.answer.slice(0, 2000) });
      input.value = "";
    } catch (error) {
      waiting.firstChild.textContent = refused = error.status === 429
        ? t("Too many questions. Wait a minute and try again.", "أسئلة كثيرة. انتظر دقيقة ثم أعد المحاولة.")
        : t("The assistant could not answer. Try again.", "تعذّر على المساعد الإجابة. أعد المحاولة.");
      input.value = question;
    } finally {
      busy = false;
      waiting.classList.remove("is-waiting");
      dialog.classList.remove("is-thinking");
      send.disabled = false;
      examples.forEach(function (b) { b.disabled = false; });
    }
    // A page asked for by name. In a conversation Saif says so first, and then goes.
    if (given && !talking && opener && given.actions && given.actions.length === 1 && given.actions[0].kind === "open") opener();
    return given;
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
        chip.addEventListener("click", function () { input.focus(); put(text); });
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
  /* The conversation goes on beside the page that Saif opened: smaller, and the page behind it stays usable. Only his own opening leaves
   * the mark, it is good once and for a few seconds, and the person sees at once that he is listening. */
  const CARRY = "safepermit:assistant:carry";

  function carried() {
    try {
      const mark = JSON.parse(sessionStorage.getItem(CARRY));
      sessionStorage.removeItem(CARRY);
      return mark && Date.now() - mark.at < 15000 ? mark : null;
    } catch (_) { return null; }
  }

  async function resume(mark) {
    if (!mark) return;
    labels();
    dialog.classList.add("is-beside");
    open.style.visibility = "hidden";
    dialog.show();
    try { offerMicrophone((await api("GET", "status?language=" + (ar() ? "ar" : "en"))).voiceInput); } catch (_) { mic.hidden = true; }
    if (!dialog.open || talking) return;
    if (mic.hidden) { dialog.close(); return; }
    mic.focus();
    talking = true;
    silences = 0;
    tell(t("This is " + mark.title + ". What next?", "هذه «" + mark.title + "». شو كمان؟"));
  }

  dialog.addEventListener("keydown", function (event) {
    if (event.key === "Escape" && dialog.classList.contains("is-beside")) { endTalk(); quiet(); dialog.close(); }
  });

  function back() {
    open.classList.toggle("is-quiet", pointer);
    open.focus();
  }

  open.addEventListener("click", function () {
    open.classList.remove("is-new");
    try { sessionStorage.setItem(SEEN, "1"); } catch (_) { /* Only the greeting repeats. */ }
    labels(); dialog.showModal(); input.focus(); suggest();
  });
  close.addEventListener("click", function () { endTalk(); quiet(); dialog.close(); back(); });
  // Back to the button however the dialog was closed (button or Escape).
  dialog.addEventListener("close", function () {
    endTalk();
    quiet();
    dialog.classList.remove("is-beside");
    open.style.visibility = "";
    if (docking) { docking = false; resume(carried()); return; }
    back();
  });
  // Leaving the page must not leave a voice talking or a microphone open.
  window.addEventListener("pagehide", function () { stopWaiting(); endTalk(); quiet(); });
  // Nor may it stay open behind another tab.
  document.addEventListener("visibilitychange", function () { paused = false; if (document.hidden) stopWaiting(); if (document.hidden && talking) { quiet(); endTalk(); } });
  form.addEventListener("submit", function (event) { event.preventDefault(); put(input.value); });
  if (synth && synth.addEventListener) synth.addEventListener("voiceschanged", offerVoices);
  document.addEventListener("safepermit:languagechange", function () {
    // Changed by Saif at the person's word: the conversation goes on, in the new language.
    if (changing) { labels(); return; }
    stopWaiting(); endTalk(); quiet(); labels(); if (shown()) suggest();
  });

  alerts.addEventListener("click", function () { input.focus(); put(t("Show early warnings", "اعرض التنبيهات المبكرة")); });

  examples.forEach(function (button) {
    button.addEventListener("click", function () {
      const text = button.textContent.replace(/\u200e/g, "").trim();   // the mark only keeps "PTW-" in order inside Arabic
      place.scrollIntoView({ block: "nearest" });
      input.focus();
      // One example needs a permit number: it starts the question and leaves the rest to the person.
      if (button.dataset.assistantTry === "fill") input.value = text; else put(text);
    });
  });

  labels();
  if (place) {
    place.append(dialog);
    suggest();
  } else {
    document.body.append(open, dialog);
    document.body.classList.add("sp-has-assistant");
  }
  document.body.append(sign);

  // The choice is the account's: someone else who signs in on this computer is not listened to.
  let chose = "";
  try { chose = localStorage.getItem(EAR) || ""; } catch (_) { /* It stays off. */ }
  if (chose && chose === account() && Recognition && !phone) {
    api("GET", "status?language=" + (ar() ? "ar" : "en")).then(function (status) {
      offerMicrophone(status.voiceInput);
      if (!mic.hidden) setEar(true);
    }).catch(function () { /* It stays off on this page. */ });
  }

  /* Once after each sign-in: the person's name and what waits for them. The sign-in page leaves the mark; the first workspace page takes it.
   * It covers nothing and takes no focus. A browser may refuse sound before the first press on the page; it is then said at that press. */
  const WELCOME = "safepermit:assistant:welcome";
  const MUTE = "safepermit:assistant:welcome-muted";
  const kept = function (store, key) { try { return store.getItem(key) === "1"; } catch (_) { return false; } };

  function voicesReady() {
    return new Promise(function (resolve) {
      if (!synth || synth.getVoices().length) { resolve(); return; }
      setTimeout(resolve, 1500);
      if (synth.addEventListener) synth.addEventListener("voiceschanged", resolve, { once: true });
    });
  }

  async function greet() {
    const language = ar() ? "ar" : "en";
    const words = (await api("GET", "greeting?language=" + language)).text;
    if (shown() && !place) return;   // Already talking to him.
    const card = el("div", "sp-assistant-greet");
    card.dir = ar() ? "rtl" : "ltr";
    const text = el("p");
    text.setAttribute("role", "status");
    const start = el("button", "sp-assistant-greet__start", t("Talk with Saif", "تحدّث مع سيف"));
    const mute = el("button", "sp-assistant-greet__mute");
    const shut = el("button", "sp-assistant-greet__close");
    [start, mute, shut].forEach(function (b) { b.type = "button"; });
    shut.setAttribute("aria-label", t("Close", "إغلاق"));
    shut.append(icon("M6 6l12 12M18 6 6 18"));
    let muted = kept(localStorage, MUTE);
    let over = false;
    const name = function () { mute.textContent = muted ? t("Turn on the voice greeting", "شغّل صوت الترحيب") : t("Mute the greeting", "اكتم صوت الترحيب"); };
    const speak = function () {
      if (over || muted || talking) return;
      utter(words, language, function (error) {
        if (error === "not-allowed") document.addEventListener("pointerup", speak, { once: true });
      });
    };
    const leave = function (silence) { over = true; card.remove(); if (silence) quiet(); };
    mute.addEventListener("click", function () {
      muted = !muted;
      try { localStorage.setItem(MUTE, muted ? "1" : "0"); } catch (_) { /* The choice lasts for this page only. */ }
      name();
      if (muted) quiet(); else speak();
    });
    shut.addEventListener("click", function () { leave(true); });
    start.addEventListener("click", function () { leave(true); wanted = true; open.click(); });
    open.addEventListener("click", function () { if (!over) leave(true); });
    document.addEventListener("safepermit:languagechange", function () { if (!over) leave(true); });
    name();
    const buttons = el("div", "sp-assistant-greet__buttons");
    buttons.append(start);
    await voicesReady();
    if (deviceVoice(language)) buttons.append(mute);
    card.append(helmet(), text, shut, buttons);
    document.body.append(card);
    text.textContent = words;   // After the element is in the page, so that a screen reader is told.
    speak();
  }

  if (!place) resume(carried());

  if (!place && kept(sessionStorage, WELCOME)) {
    sessionStorage.removeItem(WELCOME);
    greet().catch(function () { /* No greeting is shown. */ });
  }

  // Only the pages of those who oversee work ask; the server still decides who is told.
  if (/^\/(supervisor|safety|admin)\//i.test(location.pathname)) {
    api("GET", "warnings").then(function (found) { warnings = found.count; labels(); }).catch(function () { /* No number is shown. */ });
  }
})();
