/* About-page presentation only. Permit, account and review state remain untouched. */
(function () {
  "use strict";
  const page = document.querySelector(".sp-about");
  if (!page) return;
  const copy = {"en": {"label": "ABOUT SAFETY PERMIT", "title": "Building Safer Workplaces Through Smarter Permits", "intro": "Safety Permit helps teams manage permits, approvals, risk assessments, and safety procedures from one reliable platform.", "servicesLink": "Explore Our Services", "contactLink": "Contact Our Team", "imageAlt": "An orange industrial safety helmet, shown in a three-quarter product view.", "imageCaption": "A clear plan. The right people. A responsible decision.", "aboutTitle": "One permit. A shared understanding.", "aboutBody": "Safety Permit replaces scattered paperwork and manual communication with a clear digital workflow. The work scope, hazards, controls, reviews, and decisions stay connected to the same permit record.", "aboutBody2": "It was created to make responsibility visible: workers prepare the request, supervisors check operational readiness, safety officers review the controls, and an admin makes the final approval decision.", "aboutNote": "People make the decisions. AI can suggest, explain, flag, and summarize; it never approves or authorizes work.", "platform1": "Submit work permit requests", "platform2": "Review and approve permits", "platform3": "Identify workplace hazards", "platform4": "Assign safety responsibilities", "platform5": "Track permit status", "platform6": "Keep records organized", "platform7": "Improve communication between teams", "platform8": "Support compliance and accountability", "servicesTitle": "The work behind safer work.", "servicesIntro": "Connected services for the people preparing, reviewing, and overseeing each job.", "service1": "Work Permit Management", "serviceBody1": "Create, review, approve, and track permits digitally. Keep the job scope and its current stage together.", "service2": "Risk Assessment", "serviceBody2": "Identify hazards and evaluate risks before work begins. Record controls and reassess the risk that remains.", "service3": "Approval Workflows", "serviceBody3": "Send permits to the right responsible people for operational, safety, and final approval reviews.", "service4": "Safety Compliance", "serviceBody4": "Keep procedures, checklists, and safety requirements organized and visible. Support documented compliance checks.", "service5": "Team Coordination", "serviceBody5": "Improve communication between supervisors, workers, contractors, and safety officers through a shared permit record.", "service6": "Reports and Records", "serviceBody6": "Maintain clear permit history, review comments, and safety documentation for follow-up and accountability.", "processTitle": "From a request to responsible work.", "processIntro": "Four connected steps, with clear human responsibility at every handover.", "step1": "Submit a permit request", "stepBody1": "Describe the job, location, team, and work period. Add the hazards, controls, and required checklist.", "step2": "Review hazards and safety requirements", "stepBody2": "The supervisor checks operational readiness; the safety officer reviews risk, controls, PPE, and evidence.", "step3": "Approve and authorize the work", "stepBody3": "Final approval is followed by controlled activation. Work cannot start while required evidence or safety gates remain unresolved.", "step4": "Monitor the job and keep a complete record", "stepBody4": "Track status, changes, Stop-Work cases, and closure. A stopped job requires an authorized safety review before resuming.", "processNote": "Approval and activation are separate. A permit status, AI suggestion, or QR reference never substitutes for work authorization.", "whoTitle": "Built for the site. Used by the team.", "whoIntro": "For organizations coordinating work in environments where a clear handover matters.", "who1": "Construction companies", "who2": "Industrial facilities", "who3": "Maintenance teams", "who4": "Oil and gas companies", "who5": "Manufacturing organizations", "who6": "Contractors", "who7": "Safety officers", "who8": "Site supervisors", "whyTitle": "Less chasing paperwork. More clarity before work.", "whyIntro": "Designed to help teams make informed decisions and keep the reasoning behind them visible.", "why1": "Faster permit processing", "why2": "Fewer paperwork errors", "why3": "Better safety visibility", "why4": "Clear responsibility tracking", "why5": "Easier compliance documentation", "why6": "Centralized safety records", "why7": "Better communication across teams", "missionLabel": "OUR MISSION", "mission": "Our mission is to make every worksite safer by giving teams the tools they need to plan, approve, and monitor work responsibly.", "missionBody": "Transparency makes decisions understandable. Accountability keeps responsibilities clear. Prevention starts before the job, and continuous improvement learns from the record left behind.", "ctaTitle": "Ready to Make Safety Easier?", "ctaBody": "Bring your permit process into one clear and reliable workflow.", "getStarted": "Get Started", "scrollTitle": "Safer work is built one decision at a time.", "scrollIntro": "Scroll through the actions that keep people, permits, and responsibilities connected.", "scrollList": "Actions behind safer work", "word0": "plan.", "word1": "assess.", "word2": "request.", "word3": "review.", "word4": "approve.", "word5": "protect.", "word6": "coordinate.", "word7": "monitor.", "word8": "document.", "word9": "comply.", "word10": "improve.", "word11": "prevent.", "word12": "work safely.", "word13": "Safety first."}, "ar": {"label": "عن سيف بيرميت", "title": "نبني مواقع عمل أكثر أمانًا بتصاريح أكثر وضوحًا", "intro": "تساعد Safety Permit الفرق على إدارة التصاريح والموافقات وتقييم المخاطر وإجراءات السلامة من منصة واحدة موثوقة.", "servicesLink": "استكشف خدماتنا", "contactLink": "تواصل مع فريقنا", "imageAlt": "خوذة أمان صناعية برتقالية، معروضة بزاوية جانبية تُظهر تفاصيلها.", "imageCaption": "خطة واضحة. الأشخاص المناسبون. قرار مسؤول.", "aboutTitle": "تصريح واحد. فهم مشترك.", "aboutBody": "تستبدل Safety Permit الأوراق المتفرقة والتواصل اليدوي بمسار رقمي واضح. يظل نطاق العمل والمخاطر والضوابط والمراجعات والقرارات مرتبطًا بسجل التصريح نفسه.", "aboutBody2": "أُنشئت المنصة لتوضيح المسؤوليات: يُعدّ العامل الطلب، ويتحقق المشرف من الجاهزية التشغيلية، ويراجع مسؤول السلامة الضوابط، ويتخذ الأدمن قرار الموافقة النهائية.", "aboutNote": "القرارات بيد الأشخاص المسؤولين. يقترح الذكاء الاصطناعي ويشرح وينبّه ويلخّص، لكنه لا يوافق على العمل ولا يمنح إذن بدءه.", "platform1": "تقديم طلبات تصاريح العمل", "platform2": "مراجعة التصاريح والموافقة عليها", "platform3": "تحديد مخاطر مكان العمل", "platform4": "تحديد مسؤوليات السلامة", "platform5": "متابعة حالة التصريح", "platform6": "تنظيم السجلات", "platform7": "تحسين التواصل بين الفرق", "platform8": "دعم الامتثال والمساءلة", "servicesTitle": "ما يحتاجه العمل الأكثر أمانًا.", "servicesIntro": "خدمات مترابطة للأشخاص الذين يجهزون كل مهمة ويراجعونها ويشرفون عليها.", "service1": "إدارة تصاريح العمل", "serviceBody1": "أنشئ التصاريح وراجعها ووافق عليها وتابعها رقميًا، مع إبقاء نطاق المهمة ومرحلتها الحالية في سجل واحد.", "service2": "تقييم المخاطر", "serviceBody2": "حدّد المخاطر وقيّمها قبل بدء العمل. وثّق ضوابط التحكم وأعد تقييم المخاطر المتبقية.", "service3": "مسارات الموافقة", "serviceBody3": "وجّه التصاريح إلى المسؤولين المناسبين للمراجعة التشغيلية ومراجعة السلامة والموافقة النهائية.", "service4": "متطلبات السلامة والامتثال", "serviceBody4": "نظّم الإجراءات وقوائم التحقق ومتطلبات السلامة وأبقها واضحة لدعم التحقق الموثق من الامتثال.", "service5": "تنسيق الفريق", "serviceBody5": "حسّن التواصل بين المشرفين والعاملين والمقاولين ومسؤولي السلامة من خلال سجل تصريح مشترك.", "service6": "التقارير والسجلات", "serviceBody6": "احتفظ بتاريخ واضح للتصاريح وتعليقات المراجعة ووثائق السلامة للمتابعة والمساءلة.", "processTitle": "من الطلب إلى العمل المسؤول.", "processIntro": "أربع خطوات مترابطة، مع مسؤولية بشرية واضحة عند كل تسليم.", "step1": "قدّم طلب تصريح العمل", "stepBody1": "صِف المهمة والموقع والفريق وفترة العمل، وأضف المخاطر والضوابط وقائمة التحقق المطلوبة.", "step2": "راجع المخاطر ومتطلبات السلامة", "stepBody2": "يتحقق المشرف من الجاهزية التشغيلية، ويراجع مسؤول السلامة المخاطر والضوابط ومعدات الوقاية والأدلة.", "step3": "وافق وامنح الإذن بالعمل", "stepBody3": "تتبع الموافقة النهائية عملية تفعيل منضبطة. لا يبدأ العمل إذا بقيت أدلة مطلوبة أو بوابات سلامة دون حل.", "step4": "راقب المهمة واحتفظ بسجل كامل", "stepBody4": "تابع الحالة والتغييرات وحالات إيقاف العمل والإغلاق. يتطلب استئناف العمل الموقوف مراجعة سلامة مخوّلة.", "processNote": "الموافقة والتفعيل خطوتان منفصلتان. لا تحل حالة التصريح أو اقتراح الذكاء الاصطناعي أو رمز QR المرجعي محل إذن العمل.", "whoTitle": "للموقع. وللفريق الذي يعمل فيه.", "whoIntro": "للمنظمات التي تنسّق العمل في بيئات تتطلب تسليمًا واضحًا للمسؤولية.", "who1": "شركات الإنشاءات", "who2": "المنشآت الصناعية", "who3": "فرق الصيانة", "who4": "شركات النفط والغاز", "who5": "مؤسسات التصنيع", "who6": "المقاولون", "who7": "مسؤولو السلامة", "who8": "مشرفو المواقع", "whyTitle": "متابعة أقل للأوراق. وضوح أكبر قبل العمل.", "whyIntro": "صُممت المنصة لمساعدة الفرق على اتخاذ قرارات واعية وإبقاء أسبابها واضحة.", "why1": "معالجة أسرع للتصاريح", "why2": "أخطاء ورقية أقل", "why3": "رؤية أوضح للسلامة", "why4": "تتبّع واضح للمسؤوليات", "why5": "توثيق أسهل للامتثال", "why6": "سجلات سلامة مركزية", "why7": "تواصل أفضل بين الفرق", "missionLabel": "رسالتنا", "mission": "رسالتنا أن نجعل كل موقع عمل أكثر أمانًا، بمنح الفرق الأدوات التي تحتاجها لتخطيط العمل والموافقة عليه ومراقبته بمسؤولية.", "missionBody": "تجعل الشفافية القرارات مفهومة، وتُبقي المساءلة المسؤوليات واضحة. تبدأ الوقاية قبل المهمة، ويتعلم التحسين المستمر من السجل الذي تتركه.", "ctaTitle": "مستعد لتبسيط السلامة؟", "ctaBody": "اجمع إجراءات التصاريح في مسار عمل واحد واضح وموثوق.", "getStarted": "ابدأ الآن", "scrollTitle": "العمل الآمن يُبنى قرارًا بعد قرار.", "scrollIntro": "مرّر عبر الإجراءات التي تربط الأشخاص والتصاريح والمسؤوليات.", "scrollList": "خطوات نحو عمل أكثر أمانًا", "word0": "خطّط.", "word1": "قيّم.", "word2": "اطلب.", "word3": "راجع.", "word4": "وافق.", "word5": "احمِ.", "word6": "نسّق.", "word7": "راقب.", "word8": "وثّق.", "word9": "التزم.", "word10": "حسّن.", "word11": "امنع.", "word12": "اعمل بأمان.", "word13": "السلامة أولًا."}};
  const instances = new WeakMap();
  const clamp = number => Math.max(0, Math.min(1, number));
  function initScroll(scene) {
    if (!scene) return null;
    if (instances.has(scene)) return instances.get(scene);
    const stage = scene.querySelector(".sp-scroll-stage");
    const words = Array.from(scene.querySelectorAll(".sp-scroll-word"));
    if (!stage || !words.length) return null;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const short = matchMedia("(max-height: 620px)");
    const nativeTimeline = CSS.supports("animation-timeline: view()") && "registerProperty" in CSS;
    const events = new AbortController();
    const options = { signal: events.signal };
    let observer = null, sizes = null, frame = 0, near = false, opened = false, suspended = false, active = -1, progress = 0, destroyed = false;
    words.forEach((word,index) => word.style.setProperty("--sp-word-index",index));
    function isStatic() { return reduced.matches || short.matches; }
    function mode() {
      scene.dataset.mode = isStatic() ? "static" : "animated";
      scene.dataset.timeline = nativeTimeline ? "native" : "javascript";
      if (isStatic()) {
        words.forEach(word => { word.removeAttribute("aria-current"); word.style.removeProperty("--sp-word-opacity"); word.style.removeProperty("--sp-word-blur"); });
        active = -1;
      }
      schedule();
    }
    function setActive(index) {
      if (active === index) return;
      active = index;
      scene.style.setProperty("--sp-active",index);
      scene.style.setProperty("--sp-end",index === words.length - 1 ? 1 : 0);
      words.forEach((word,i) => {
        const distance = Math.abs(i-index);
        word.style.setProperty("--sp-word-opacity",distance === 0 ? 1 : distance === 1 ? .14 : 0);
        word.style.setProperty("--sp-word-blur",distance === 0 ? "0px" : "1px");
        if (i === index) word.setAttribute("aria-current","step");
        else word.removeAttribute("aria-current");
      });
    }
    function schedule() {
      if (!destroyed && near && !frame && !opened && !suspended && !document.hidden) frame = requestAnimationFrame(render);
    }
    function render() {
      frame = 0;
      if (!near || destroyed || opened || suspended || document.hidden) return;
      const navbar = document.querySelector("#shared-navbar .sp-navbar__inner");
      const header = Math.max(0,Math.min(160,navbar?.getBoundingClientRect().bottom || 88));
      page.style.setProperty("--sp-about-header",header + "px");
      if (isStatic()) return;
      const rect = scene.getBoundingClientRect();
      progress = clamp((header-rect.top)/Math.max(1,scene.offsetHeight-stage.offsetHeight));
      if (!nativeTimeline) stage.style.setProperty("--sp-scroll-progress",progress.toFixed(5));
      setActive(Math.min(words.length-1,Math.floor(progress*words.length)));
    }
    window.addEventListener("scroll",schedule,{passive:true,signal:events.signal});
    window.addEventListener("resize",schedule,options);
    reduced.addEventListener("change",mode,options);
    short.addEventListener("change",mode,options);
    document.addEventListener("visibilitychange",schedule,options);
    document.addEventListener("safepermit:languagechange",schedule,options);
    document.addEventListener("safepermit:navigationchange",event => {
      opened = event.detail?.open === true;
      if (opened && frame) { cancelAnimationFrame(frame); frame = 0; }
      else schedule();
    },options);
    window.addEventListener("pagehide",() => { suspended = true; if (frame) cancelAnimationFrame(frame); frame = 0; },options);
    window.addEventListener("pageshow",() => { suspended = false; schedule(); },options);
    if (window.IntersectionObserver) {
      observer = new IntersectionObserver(entries => {
        near = entries[0].isIntersecting;
        if (!near && frame) { cancelAnimationFrame(frame); frame = 0; }
        if (near) schedule();
      },{rootMargin:"180px 0px"});
      observer.observe(scene);
    } else near = true;
    if (window.ResizeObserver) { sizes = new ResizeObserver(schedule); sizes.observe(page); }
    const api = {
      refresh:schedule,
      state:() => ({mode:scene.dataset.mode,timeline:scene.dataset.timeline,active,progress,near,pending:!!frame}),
      destroy() { destroyed = true; events.abort(); observer?.disconnect(); sizes?.disconnect(); if (frame) cancelAnimationFrame(frame); scene.removeAttribute("data-mode"); scene.removeAttribute("data-timeline"); words.forEach(word=>word.removeAttribute("aria-current")); instances.delete(scene); }
    };
    instances.set(scene,api); mode(); return api;
  }
  function syncText() {
    const lang = document.documentElement.lang === "ar" ? "ar" : "en";
    const current = copy[lang];
    page.querySelectorAll("[data-sp-about-text]").forEach(node => { const value = current[node.dataset.spAboutText]; if (value) node.textContent = value; });
    page.querySelectorAll("[data-sp-about-alt]").forEach(node => { node.alt = current[node.dataset.spAboutAlt] || ""; });
    page.querySelectorAll("[data-sp-about-aria]").forEach(node => node.setAttribute("aria-label",current[node.dataset.spAboutAria] || ""));
    document.title = lang === "ar" ? "عن Safety Permit | SafePermit" : "About Safety Permit | SafePermit";
  }
  syncText(); document.addEventListener("safepermit:languagechange",syncText);
  const story = initScroll(page.querySelector("[data-sp-about-scroll]"));
  document.fonts?.ready.then(() => story?.refresh());
  window.addEventListener("safepermit:navbarready",() => story?.refresh());
  window.SafePermitAbout = { initScroll, story, translations:copy };
})();
