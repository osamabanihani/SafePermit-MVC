/* Local-only contact desk. No request is sent to an external service. */
(function () {
  "use strict";
  const page = document.querySelector(".sp-contact");
  const form = document.getElementById("contactForm");
  const status = document.getElementById("contactStatus");
  if (!page || !form || !status) return;
  const name = document.getElementById("contactName"), email = document.getElementById("contactEmail");
  const topic = document.getElementById("contactTopic"), message = document.getElementById("contactMessageInput");
  const button = form.querySelector("[data-sp-contact-submit]");
  const controls = [name,email,topic,message];
  const topicKeys = { "General question":"general", "Permit workflow":"workflow", "Safety and risk":"risk", "Technical support":"technical" };
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const copy = {
    en: {
      title1:"LET’S TALK",title2:"SAFETY.",intro:"A question about a permit, a safety review, or your next step? Let’s make it clearer.",
      topicPrompt:"Where should we start?",chooseTopic:"Choose your message topic",general:"General question",workflow:"Permit workflow",risk:"Safety & risk",technical:"Technical support",
      radioAlt:"A rugged orange and charcoal worksite radio, displayed as a product illustration.",radioCaption:"Clear communication. Safer work.",helpTitle:"Looking for a quick explanation?",helpWorkflow:"Follow the permit workflow",helpSafety:"Read the safety review guide",
      formTitle:"Write your message.",formIntro:"A little context helps: include your role, the page, or the permit stage.",name:"Name",email:"Work email",topic:"Topic",message:"Your message",
      namePlaceholder:"Your name",messagePlaceholder:"What would you like to make clearer?",messageHelp:"At least 10 characters. Please leave out passwords or sensitive worksite details.",
      sending:"Adding to admin inbox…",save:"Send to admin",savedButton:"Added to inbox",required:"Name, email and message are required.",disclosure:"Your message is sent to the company administrators.",
      nameError:"Enter your name (up to 80 characters).",emailError:"Enter a valid email address (up to 100 characters).",topicError:"Choose one of the available topics.",messageError:"Write a message between 10 and 800 characters.",
      invalid:"Please check the highlighted fields. Your message has not been saved.",saved:"Added to the admin inbox in this browser. Cross-device delivery is not connected.",savedServer:"Sent to the company administrators.",storageError:"Could not save on this device. Your message is still here. Check browser storage access and try again."
    },
    ar: {
      title1:"خلّينا نحكي",title2:"عن السلامة.",intro:"عندك سؤال عن تصريح، أو مراجعة سلامة، أو الخطوة التالية؟ خلّينا نوضحها.",
      topicPrompt:"من وين نبدأ؟",chooseTopic:"اختر موضوع رسالتك",general:"سؤال عام",workflow:"مسار التصريح",risk:"السلامة والمخاطر",technical:"الدعم التقني",
      radioAlt:"جهاز اتصال ميداني متين بالبرتقالي واللون الفحمي، معروض كصورة توضيحية للمنتج.",radioCaption:"تواصل واضح. عمل أكثر أمانًا.",helpTitle:"تبحث عن توضيح سريع؟",helpWorkflow:"تعرّف على مسار التصريح",helpSafety:"اقرأ دليل مراجعة السلامة",
      formTitle:"اكتب رسالتك.",formIntro:"السياق يساعدنا نفهمك: اذكر دورك أو الصفحة أو مرحلة التصريح.",name:"الاسم",email:"بريد العمل الإلكتروني",topic:"الموضوع",message:"رسالتك",
      namePlaceholder:"اسمك",messagePlaceholder:"شو حابب نوضّح لك؟",messageHelp:"10 أحرف على الأقل. لا تكتب كلمات مرور أو تفاصيل حساسة عن موقع العمل.",
      sending:"جارٍ إضافتها لصندوق الأدمن…",save:"أرسل إلى الأدمن",savedButton:"أُضيفت لصندوق الرسائل",required:"الاسم والبريد والرسالة حقول مطلوبة.",disclosure:"تُرسل رسالتك إلى مسؤولي الشركة.",
      nameError:"أدخل اسمك بما لا يزيد عن 80 حرفًا.",emailError:"أدخل بريدًا إلكترونيًا صحيحًا بما لا يزيد عن 100 حرف.",topicError:"اختر أحد المواضيع المتاحة.",messageError:"اكتب رسالة بين 10 و800 حرف.",
      invalid:"راجع الحقول الموضّحة. لم يتم حفظ رسالتك.",saved:"أُضيفت الرسالة لصندوق الأدمن داخل هذا المتصفح. الإرسال بين الأجهزة غير مربوط بعد.",savedServer:"أُرسلت رسالتك إلى مسؤولي الشركة.",storageError:"تعذّر الحفظ على هذا الجهاز. رسالتك ما زالت موجودة. تحقق من سماح المتصفح بالتخزين وحاول مجددًا."
    }
  };
  const errors = new Map();
  let saving = false, saved = false, statusKey = "", statusKind = "", signal = null;
  const motions = [];
  const t = key => (copy[document.documentElement.lang] || copy.en)[key] || "";
  function syncCount() {
    const language = document.documentElement.lang === "ar" ? "ar" : "en";
    const n = new Intl.NumberFormat(language,{useGrouping:false});
    document.getElementById("contactCount").textContent = n.format(message.value.length) + " / " + n.format(800);
  }
  function showStatus(key,kind) {
    statusKey = key; statusKind = kind;
    status.className = "sp-contact-status" + (kind ? " is-" + kind : "");
    status.setAttribute("role",kind === "error" ? "alert" : "status");
    status.textContent = t(key);
  }
  function syncText() {
    page.querySelectorAll("[data-sp-contact-text]").forEach(node => { node.textContent = t(node.dataset.spContactText); });
    page.querySelectorAll("[data-sp-contact-alt]").forEach(node => { node.alt = t(node.dataset.spContactAlt); });
    page.querySelectorAll("[data-sp-contact-placeholder]").forEach(node => { node.placeholder = t(node.dataset.spContactPlaceholder); });
    page.querySelectorAll("[data-sp-contact-aria]").forEach(node => node.setAttribute("aria-label",t(node.dataset.spContactAria)));
    errors.forEach((key,control) => { document.getElementById(control.id + "Error").textContent = t(key); });
    form.querySelector("[data-sp-contact-submit-label]").textContent = t(saving ? "sending" : saved ? "savedButton" : "save");
    showStatus(statusKey,statusKind); syncCount();
    document.title = document.documentElement.lang === "ar" ? "تواصل معنا | SafePermit" : "Contact Us | SafePermit";
  }
  function clearField(control) {
    errors.delete(control); control.removeAttribute("aria-invalid");
    document.getElementById(control.id + "Error").textContent = "";
  }
  function edit(control) {
    clearField(control); saved = false; button.disabled = false;
    form.dataset.state = "editing";
    form.querySelector("[data-sp-contact-submit-label]").textContent = t("save");
    showStatus("",""); syncCount();
  }
  const radio = page.querySelector(".sp-contact-radio");
  const art = radio.querySelector("img");
  const finePointer = matchMedia("(pointer: fine)");
  let currentX = 0, currentY = 0, targetX = 0, targetY = 0, radioTarget = .5, motionFrame = 0, lastTime = 0;
  function stopRadio() { if (motionFrame) cancelAnimationFrame(motionFrame); motionFrame = 0; lastTime = 0; radio.dataset.motion = "idle"; }
  signal = { cancel:stopRadio };
  function pose(x,y) {
    targetX = x; targetY = y;
    if (reduced.matches || document.hidden) { stopRadio(); currentX = currentY = targetX = targetY = 0; art.style.setProperty("--sp-radio-x",0); art.style.setProperty("--sp-radio-y",0); return; }
    if (!motionFrame) { radio.dataset.motion = "running"; motionFrame = requestAnimationFrame(tickRadio); }
  }
  function tickRadio(now) {
    const elapsed = lastTime ? Math.min(64,now-lastTime) : 16.7; lastTime = now;
    const follow = 1 - Math.exp(-elapsed/90);
    currentX += (targetX-currentX)*follow; currentY += (targetY-currentY)*follow;
    art.style.setProperty("--sp-radio-x",currentX.toFixed(4)); art.style.setProperty("--sp-radio-y",currentY.toFixed(4));
    if (Math.abs(targetX-currentX)+Math.abs(targetY-currentY)>.001) motionFrame = requestAnimationFrame(tickRadio);
    else stopRadio();
  }
  function moveRadio(target = .5) { radioTarget = target; pose((target-.5)*.9,-.1); }
  radio.addEventListener("pointermove",event => {
    if (!finePointer.matches || reduced.matches || event.pointerType === "touch") return;
    const box = radio.getBoundingClientRect();pose((event.clientX-box.left)/box.width*2-1,(event.clientY-box.top)/box.height*2-1);
  });
  radio.addEventListener("pointerleave",() => pose(0,0));
  art.addEventListener("error",() => { stopRadio();radio.hidden = true; });
  let radioShake = null;
  function stopShake() { radioShake?.cancel(); radioShake = null; }
  function shakeRadio() {
    stopShake();
    if (reduced.matches || document.hidden || radio.hidden || !art.animate) return;
    // A short, damped vibration acknowledges the successful local save.
    const stage = radio.querySelector(".sp-contact-radio-stage");
    radioShake = stage.animate([
      {transform:"translateX(0) rotate(0deg)"},
      {transform:"translateX(-4px) rotate(-1.4deg)"},
      {transform:"translateX(4px) rotate(1.4deg)"},
      {transform:"translateX(-3px) rotate(-1deg)"},
      {transform:"translateX(3px) rotate(1deg)"},
      {transform:"translateX(-1.5px) rotate(-.5deg)"},
      {transform:"translateX(1.5px) rotate(.5deg)"},
      {transform:"translateX(0) rotate(0deg)"}
    ],{duration:480,easing:"ease-in-out",iterations:1});
  }
  controls.forEach(control => {
    control.addEventListener("input",() => edit(control));
    control.addEventListener("focus",() => moveRadio(({contactName:.25,contactEmail:.45,contactTopic:.68,contactMessageInput:.9})[control.id]));
    control.addEventListener("change",() => { edit(control); if (control === topic) { moveRadio(.68); } });
  });
  function invalid(control,key) { errors.set(control,key); control.setAttribute("aria-invalid","true"); document.getElementById(control.id+"Error").textContent = t(key); }
  form.addEventListener("submit",async event => {
    event.preventDefault();
    if (saving || saved) return;
    controls.forEach(clearField); showStatus("","");
    if (!name.value.trim() || name.value.trim().length>80) invalid(name,"nameError");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim()) || email.value.trim().length>100 || email.validity.typeMismatch) invalid(email,"emailError");
    if (!Object.hasOwn(topicKeys,topic.value)) invalid(topic,"topicError");
    if (message.value.trim().length<10 || message.value.trim().length>800) invalid(message,"messageError");
    if (errors.size) { form.dataset.state = "error"; showStatus("invalid","error"); errors.keys().next().value.focus(); return; }
    saving = true; form.dataset.state = "sending"; form.setAttribute("aria-busy","true"); showStatus("sending",""); button.disabled = true; form.querySelector("[data-sp-contact-submit-label]").textContent=t("sending"); controls.forEach(control => control.disabled = true);
    try {
      await window.SafePermitMessages.submit({name:name.value,email:email.value,topic:topic.value,message:message.value});
      form.reset(); saved = true; form.dataset.state = "saved";
      showStatus(window.SafePermitMessages.mode === "server" ? "savedServer" : "saved","success"); syncCount();
      form.querySelector("[data-sp-contact-submit-label]").textContent = t("savedButton");
      moveRadio(1); shakeRadio();
      if (!reduced.matches && status.animate) motions.push(status.animate([{opacity:0,transform:"translateY(6px)"},{opacity:1,transform:"none"}],{duration:220,easing:"ease-out"}));
    } catch (error) {
      form.dataset.state = "error"; showStatus("storageError","error"); form.querySelector("[data-sp-contact-submit-label]").textContent=t("save");
    } finally { saving = false; form.removeAttribute("aria-busy"); button.disabled = saved; controls.forEach(control => control.disabled = false); }
  });
  document.addEventListener("safepermit:languagechange",syncText);
  reduced.addEventListener("change",() => { if (reduced.matches) { signal?.cancel(); stopShake(); motions.forEach(animation => animation.cancel()); moveRadio(radioTarget); } });
  document.addEventListener("visibilitychange",() => { if (document.hidden) { signal?.cancel(); stopShake(); } });
  window.addEventListener("pagehide",() => { signal?.cancel(); stopShake(); motions.forEach(animation => animation.cancel()); });
  button.disabled = false; form.dataset.state = "editing"; syncText();
  Promise.resolve(window.SafePermitPageLoader?.done).then(() => {
    if (reduced.matches || !Element.prototype.animate || form.contains(document.activeElement) || document.hidden) return;
    page.querySelectorAll("h1 > span").forEach((node,index) => motions.push(node.animate([{opacity:0,clipPath:"inset(100% 0 0 0)",transform:"translateY(12px)"},{opacity:1,clipPath:"inset(0)",transform:"none"}],{duration:520,delay:index*70,easing:"cubic-bezier(.16,1,.3,1)",fill:"backwards"})));
    motions.push(page.querySelector(".sp-contact-form-panel").animate([{opacity:0,transform:"translateY(10px)"},{opacity:1,transform:"none"}],{duration:440,delay:60,easing:"cubic-bezier(.16,1,.3,1)",fill:"backwards"}));
    moveRadio();
  });
})();
