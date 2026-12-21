/* Fills a page form with what the person told the assistant. It never saves, submits, or chooses a role, a password or a safety setting. */
(function () {
  "use strict";
  const KEY = "sp-assistant-prefill";
  const t = (en, arabic) => (document.documentElement.lang === "ar" ? arabic : en);
  const plain = (s) => String(s || "").toLowerCase().replace(/[\u064B-\u065F\u0670\u0640]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/\s+/g, " ").trim();

  function take() {
    let entry = null;
    try { entry = JSON.parse(sessionStorage.getItem(KEY) || "null"); } catch (_) { /* Nothing to fill. */ }
    if (!entry || entry.path !== location.pathname) return null;
    sessionStorage.removeItem(KEY);
    return Date.now() - entry.at < 120000 ? entry : null;
  }

  // Pages build their forms after their data arrives.
  function when(ready, act, gaveUp) {
    let tries = 150;
    (function again() {
      if (ready()) act();
      else if (--tries > 0) setTimeout(again, 100);
      else if (gaveUp) gaveUp();
    })();
  }

  function set(control, value) {
    if (!control || !value) return false;
    if (control.tagName === "SELECT" && !Array.from(control.options).some((o) => o.value === value)) return false;
    control.value = value;
    control.dispatchEvent(new Event("input", { bubbles: true }));
    control.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  }

  function note(form, text) {
    form.querySelector(".sp-assistant-filled")?.remove();
    const line = document.createElement("p");
    line.className = "sp-assistant-filled";
    line.setAttribute("role", "status");
    line.setAttribute("data-i18n-ignore", "");
    line.textContent = text;
    form.prepend(line);
  }

  const localDay = (days) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    const pad = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  };

  function task(values) {
    const form = () => document.getElementById("taskForm");
    when(() => form() && form().elements.siteId && form().elements.siteId.options.length > 1 && form().querySelector("[name=workerIds]"), () => {
      const f = form().elements;
      ["title", "permitType", "siteId", "areaId", "description"].forEach((name) => set(f[name], values[name]));
      const date = values.startDate || (values.startDay ? localDay(Number(values.startDay)) : "");
      set(f.startDate, date);
      set(f.startTime, values.startTime);
      if (date && values.endTime) { set(f.endDate, date); set(f.endTime, values.endTime); }
      // A worker is ticked only when the full name was said and belongs to one person in the list.
      const said = " " + plain(values.mentioned) + " ";
      const names = Array.from(form().querySelectorAll("[name=workerIds]"), (box) => ({ box, name: plain(box.parentElement.textContent) }));
      names.forEach(({ box, name }) => {
        const at = said.indexOf(name);
        if (name.includes(" ") && at >= 0 && names.filter((n) => n.name === name).length === 1 && !box.checked) box.click();
      });
      note(form(), t("The assistant filled these fields from your request. Check them, add the hazards and save the task yourself.",
        "عبّأ المساعد هذه الحقول من طلبك. راجعها وأضف المخاطر ثم احفظ المهمة بنفسك."));
      f.title.focus();
    });
  }

  function modal(opener, formId, values, text) {
    const form = () => document.getElementById(formId);
    const open = () => !!form() && form().offsetParent !== null;
    when(() => {
      if (!open()) document.getElementById(opener)?.click();
      return open();
    }, () => {
      Object.keys(values).forEach((id) => set(document.getElementById(id), values[id]));
      note(form(), text);
    });
  }

  // A drafted reason for returning a permit: "Return" is chosen and the draft written. The reviewer edits it and submits, or not.
  function returnReason(values) {
    const box = () => document.querySelector("textarea#reviewComment, textarea#safetyComment, textarea#adminComment");
    const choice = () => document.querySelector("input[type=radio][value=return]:is([name=decision], [name=safetyDecision], [name=adminDecision])");
    // The page has finished loading this permit: its number is on screen and a decision can be chosen.
    when(() => box() && choice() && !choice().disabled && !box().disabled && document.querySelector("main")?.textContent.includes(values.number), () => {
      const comment = box(), form = comment.parentElement;
      if (comment.value.trim()) {
        note(form, t("You already wrote a comment, so the assistant left it as it is. The draft is in the assistant.",
          "كتبت تعليقًا من قبل، فتركه المساعد كما هو. المسودة موجودة في المساعد."));
        return;
      }
      choice().click();
      const draft = values.comment.slice(0, comment.maxLength > 0 ? comment.maxLength : 500);
      set(comment, draft);
      note(form, t("Draft reason from the assistant. Edit it, then submit the decision yourself.", "مسودة سبب من المساعد. عدّلها ثم أرسل القرار بنفسك."));
      // A reason for returning must not end up recorded as an approval or rejection note.
      document.querySelectorAll("input[type=radio][name=" + choice().name + "]").forEach((radio) => radio.addEventListener("change", () => {
        if (radio.value !== "return" && radio.checked && comment.value === draft) {
          comment.value = "";
          comment.dispatchEvent(new Event("input", { bubbles: true }));
          form.querySelector(".sp-assistant-filled")?.remove();
        }
      }));
      comment.focus();
    }, () => {
      const place = box()?.parentElement || document.querySelector("main");
      if (place) note(place, t("The assistant could not place the draft: this permit may not be waiting for your decision now.", "تعذّر وضع المسودة: قد لا يكون هذا التصريح بانتظار قرارك الآن."));
    });
  }

  function fill() {
    const entry = take();
    if (!entry) return;
    if (entry.form === "return") returnReason(entry.values);
    else if (entry.form === "task") task(entry.values);
    else if (entry.form === "user") modal("addUserButton", "userForm", entry.values,
      t("The assistant filled these fields from your request. Choose the role and site, then save yourself.", "عبّأ المساعد هذه الحقول من طلبك. اختر الدور والموقع ثم احفظ بنفسك."));
    else if (entry.form === "permitType") modal("addPermitTypeButton", "permitTypeForm", entry.values,
      t("The assistant filled the name, code and description. Control level and validity show the form's usual defaults: choose what applies, then save yourself.",
        "عبّأ المساعد الاسم والرمز والوصف. مستوى التحكم ومدة الصلاحية هما افتراضيا النموذج: اختر المناسب ثم احفظ بنفسك."));
  }

  document.addEventListener("safepermit:assistant-prefill", fill);
  fill();
})();
