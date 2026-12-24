(function () {
  const localStorage = window.SafePermitAccountData?.storage || window.localStorage;
  const form = document.getElementById("riskForm");
  const hazardList = document.getElementById("hazardList");
  const hazardEmpty = document.getElementById("hazardEmpty");
  const hazardTemplate = document.getElementById("hazardTemplate");

  const addHazardButton = document.getElementById("addHazardButton");
  const saveRiskDraft = document.getElementById("saveRiskDraft");
  const formMessage = document.getElementById("formMessage");
  let draftSave, draftReadFailed = false;
  function readStoredDraft(key) {
    try { return localStorage.getItem(key); }
    catch (_) { draftReadFailed = true; return null; }
  }

  function showWorkedExample(){const el=document.getElementById('riskWorkedExample'),guide=document.querySelector('.risk-rating-guide');if(el&&guide&&el.parentElement!==guide)guide.append(el);if(el)el.textContent=document.documentElement.lang==='ar'?'مثال حسابي للتوضيح فقط: قبل الإجراءات، احتمالية 3 × شدة 4 = 12. إذا خفّضت الإجراءات احتمال الحادث إلى 1 وبقيت شدة الضرر 4، فالمتبقي 1 × 4 = 4. هذه ليست درجات مقترحة لعملك؛ استخدم مصفوفة الموقع وراجع المشرف عند الشك.':'Calculation example only: before controls, likelihood 3 × severity 4 = 12. If controls reduce likelihood to 1 while severity stays 4, remaining risk is 1 × 4 = 4. These are not suggested ratings for your task; use the site matrix and ask your supervisor if unsure.';}
  showWorkedExample();document.addEventListener('safepermit:languagechange',showWorkedExample);
  const hazardCount = document.getElementById("hazardCount");
  const highestInitial = document.getElementById("highestInitial");
  const highestResidual = document.getElementById("highestResidual");

  const generateSuggestions = document.getElementById("generateSuggestions");
  const aiSuggestions = document.getElementById("aiSuggestions");
  const aiWorkContext = document.getElementById("aiWorkContext");
  const aiCard = generateSuggestions ? generateSuggestions.closest(".risk-card--ai") : null;

  const sidebar = document.getElementById("workerSidebar");
  const overlay = document.getElementById("workerOverlay");
  const sidebarOpen = document.getElementById("sidebarOpen");
  const sidebarClose = document.getElementById("sidebarClose");

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const motion = window.SafePermitMotion || null;

  function translateValue(value) {
    if (window.SafePermitI18n && typeof window.SafePermitI18n.translateValue === "function") {
      return window.SafePermitI18n.translateValue(value);
    }

    return value;
  }

  function replay(element, className) {
    if (!element) {
      return;
    }

    if (motion && typeof motion.restartClass === "function") {
      motion.restartClass(element, className);
      return;
    }

    element.classList.remove(className);
    void element.offsetWidth;
    element.classList.add(className);
  }

  function openSidebar() {
    sidebar.classList.add("is-open");
    overlay.classList.add("is-open");
    document.body.style.overflow = "hidden";
  }

  function closeSidebar() {
    sidebar.classList.remove("is-open");
    overlay.classList.remove("is-open");
    document.body.style.overflow = "";
  }

  if (sidebarOpen) {
    sidebarOpen.addEventListener("click", openSidebar);
  }

  if (sidebarClose) {
    sidebarClose.addEventListener("click", closeSidebar);
  }

  if (overlay) {
    overlay.addEventListener("click", closeSidebar);
  }

  window.addEventListener("resize", function () {
    if (window.innerWidth > 820) {
      closeSidebar();
    }
  });

  function riskLevel(score) {
    const risk = window.SafePermitRiskEngine.classify(score);
    return risk ? { name: risk.level, className: "is-" + risk.key }
      : { name: "Not calculated", className: "" };
  }

  function clearRiskClasses(element) {
    element.classList.remove(
      "is-low",
      "is-medium",
      "is-high",
      "is-critical",
      "is-improved"
    );
  }

  // A selected rating produces one stable number, not an animated intermediate score.
  function animateScore(element,nextValue){element.dataset.scoreValue=String(nextValue||0);const text=nextValue?String(nextValue):'—';if(element.textContent!==text)element.textContent=text;}

  const ratingHelp={
    likelihood:{
      en:['Choose how likely this harmful event is.','Rare: only expected in exceptional circumstances.','Unlikely: not expected in normal conditions, but still possible.','Possible: there is a realistic chance of the event happening.','Likely: the event is expected in the conditions being assessed.','Almost certain: the event is expected in most relevant circumstances.'],
      ar:['اختر مدى احتمال وقوع هذا الحادث الضار.','نادر: لا يُتوقع الحادث إلا في ظروف استثنائية.','غير مرجح: لا يُتوقع في الظروف المعتادة، لكنه يظل ممكنًا.','ممكن: هناك فرصة فعلية لوقوع الحادث.','مرجح: يُتوقع وقوع الحادث في الظروف التي تقيّمها.','شبه مؤكد: يُتوقع وقوع الحادث في معظم الظروف ذات الصلة.']},
    severity:{
      en:['Choose the possible harm if the event happened, not how likely it is.','Minor: the possible harm is small and limited.','Moderate: the possible harm needs treatment or follow-up.','Serious: the possible harm is significant and could disrupt normal work.','Major: the possible harm is severe and may have lasting effects.','Catastrophic: the possible harm could threaten life or cause multiple severe consequences.'],
      ar:['اختر حجم الضرر إذا وقع الحادث، وليس احتمال وقوعه.','طفيف: الضرر المحتمل بسيط ومحدود.','متوسط: الضرر المحتمل يحتاج معالجة أو متابعة.','جسيم: الضرر المحتمل خطير وقد يعطّل العمل المعتاد.','كبير: الضرر المحتمل بالغ وقد يترك أثرًا دائمًا.','كارثي: الضرر المحتمل قد يهدد الحياة أو يؤدي إلى عواقب جسيمة متعددة.']}
  };
  function explainRatings(card){
    const lang=document.documentElement.lang==='ar'?'ar':'en';
    for(const selector of ['.initial-likelihood','.initial-severity','.residual-likelihood','.residual-severity']){
      const input=card.querySelector(selector),help=input.closest('.risk-field').querySelector('.risk-field-help');
      const kind=selector.includes('likelihood')?'likelihood':'severity',text=ratingHelp[kind][lang][Number(input.value)||0];
      help.removeAttribute('data-i18n-text');help.setAttribute('data-i18n-ignore','');help.classList.add('risk-selection-help');help.setAttribute('aria-live','polite');
      if(help.textContent!==text)help.textContent=text;
    }
    card.querySelectorAll('.risk-assessment-phase').forEach(group=>{
      const inputs=[...group.querySelectorAll('select')],box=group.querySelector('.risk-score-box');
      let formula=box.querySelector('.risk-score-formula');if(!formula){const calculation=document.createElement('span'),score=box.querySelector('strong');calculation.className='risk-score-calculation';calculation.dir='ltr';formula=document.createElement('span');formula.className='risk-score-formula';formula.setAttribute('aria-hidden','true');score.before(calculation);calculation.append(formula,score);}
      formula.textContent=inputs.every(el=>el.value)?inputs.map(el=>el.value).join(' × ')+' =':'';
      const signature=inputs.map(el=>el.value).join(':');
      if(group.dataset.ratingValues!==signature){group.classList.remove('is-invalid','has-risk-policy-error');group.removeAttribute('aria-invalid');group.dataset.ratingValues=signature;}
    });
  }

  function updateScoreVisual(box, score, risk, improved) {
    const progress = score ? Math.min((score / 25) * 100, 100) : 0;

    box.style.setProperty("--risk-progress", progress + "%");
    clearRiskClasses(box);

    if (risk.className) {
      box.classList.add(risk.className);
    }

    if (improved) {
      box.classList.add("is-improved");
    }

    replay(box, "is-risk-morphing");

    window.setTimeout(function () {
      box.classList.remove("is-risk-morphing");
    }, 700);
  }

  function updateImpact(card,initialValue,residualValue){
    const impact=card.querySelector('.risk-control-impact');if(!impact)return;
    const value=impact.querySelector('.risk-control-impact__value'),title=impact.querySelector('.risk-control-impact__top>span'),help=impact.querySelector('.risk-field-help');
    [title,help].forEach(el=>{el.removeAttribute('data-i18n-text');el.setAttribute('data-i18n-ignore','');});
    if(!initialValue||!residualValue){impact.hidden=true;value.textContent='—';return;}
    const ar=document.documentElement.lang==='ar',worse=residualValue>initialValue,equal=residualValue===initialValue;
    impact.hidden=false;impact.classList.toggle('is-worse',worse||equal||residualValue>=10);impact.dataset.comparison=worse?'increased':equal?'unchanged':'decreased';
    title.textContent=ar?(worse?'النتيجة ارتفعت':equal?'النتيجة لم تتغير':'النتيجة انخفضت'):(worse?'Score increased':equal?'Score unchanged':'Score decreased');
    value.dir='ltr';value.textContent=initialValue+' → '+residualValue;
    help.textContent=ar?(worse?'بعد الإجراءات أصبحت الدرجة أعلى. راجع الاحتمالية والشدة والإجراءات؛ لا تخفّض رقمًا فقط لاجتياز النموذج.':equal?'لم تتغير الدرجة. راجع التقييم والإجراءات مع المشرف؛ سياسة النموذج الحالية تتطلب انخفاض الدرجة.':residualValue>=10?'انخفضت الدرجة لكنها ما زالت لا تحقق حد القبول الحالي. راجع التقييم مع المشرف.':'انخفضت الدرجة وتحقق شرط الدرجات عدديًا. هذا لا يثبت تطبيق الإجراءات ولا يسمح ببدء العمل.'):
      (worse?'The after-controls score is higher. Review both ratings and the controls; do not lower a number just to pass.':equal?'The score did not change. Review the assessment and controls with your supervisor; the current model requires a lower score.':residualValue>=10?'The score decreased but remains above the current acceptance threshold. Review it with your supervisor.':'The score decreased and meets the numeric rule. This does not verify controls or authorize work.');
    if(initialValue===1&&residualValue===1){impact.classList.remove('is-worse');title.textContent=ar?'الدرجة في حدها الأدنى (نص عربي غير مراجَع)':'Score already at the minimum';help.textContent=ar?'الدرجة الأولية هي الأدنى أصلًا (1) فلا يمكن خفضها. أبقِ إجراءات التحكم التي تحافظ عليها (نص عربي غير مراجَع).':'The starting score is already the lowest possible (1), so it cannot be reduced. Keep the controls that hold it there.';}
  }

  function calculateCard(card) {
    const initialLikelihood = card.querySelector(".initial-likelihood");
    const initialSeverity = card.querySelector(".initial-severity");
    const residualLikelihood = card.querySelector(".residual-likelihood");
    const residualSeverity = card.querySelector(".residual-severity");

    const initialScore = card.querySelector(".initial-score");
    const initialLevel = card.querySelector(".initial-level");
    const residualScore = card.querySelector(".residual-score");
    const residualLevel = card.querySelector(".residual-level");

    const initialBox = initialScore.closest(".risk-score-box");
    const residualBox = residualScore.closest(".risk-score-box");

    const initialValue =
      Number(initialLikelihood.value) *
      Number(initialSeverity.value);

    const residualValue =
      Number(residualLikelihood.value) *
      Number(residualSeverity.value);

    const initialRisk = riskLevel(initialValue);
    const residualRisk = riskLevel(residualValue);
    const improved = Boolean(initialValue && residualValue && residualValue < initialValue);

    explainRatings(card);
    animateScore(initialScore, initialValue);
    animateScore(residualScore, residualValue);

    initialLevel.textContent = translateValue(initialRisk.name);
    residualLevel.textContent = translateValue(residualRisk.name);

    updateScoreVisual(initialBox, initialValue, initialRisk, false);
    updateScoreVisual(residualBox, residualValue, residualRisk, improved);
    updateImpact(card, initialValue, residualValue);
    updateSummary();
  }

  function updateHazardNumbers() {
    const cards = hazardList.querySelectorAll(".hazard-card");

    cards.forEach(function (card, index) {
      const label = card.querySelector(".hazard-card__number");
      label.textContent = translateValue("Hazard " + (index + 1));
    });

    hazardEmpty.hidden = cards.length !== 0;

    const oldCount = Number(hazardCount.dataset.countValue || 0);
    const newCount = cards.length;
    hazardCount.dataset.countValue = String(newCount);

    if (oldCount !== newCount) {
      hazardCount.textContent = String(newCount);
      replay(hazardCount.parentElement, "is-summary-updated");
      window.setTimeout(function () {
        hazardCount.parentElement.classList.remove("is-summary-updated");
      }, 700);
    } else {
      hazardCount.textContent = String(newCount);
    }
  }

  function highlightScale(score) {
    const chips = document.querySelectorAll(".risk-summary__chips .risk-level");
    chips.forEach(function (chip) {
      chip.classList.remove("is-scale-active");
    });

    if (!score) {
      return;
    }

    const level = riskLevel(score).name.toLowerCase();
    const active = document.querySelector(".risk-level--" + level);

    if (active) {
      active.classList.add("is-scale-active");
    }
  }

  function setSummaryValue(element, value) {
    if (element.textContent === value) {
      return;
    }

    element.textContent = value;
    replay(element.parentElement, "is-summary-updated");

    window.setTimeout(function () {
      element.parentElement.classList.remove("is-summary-updated");
    }, 700);
  }

  function updateSummary() {
    const cards = Array.from(
      hazardList.querySelectorAll(".hazard-card")
    );

    let maxInitial = 0;
    let maxResidual = 0;

    cards.forEach(function (card) {
      const initialValue =
        Number(card.querySelector(".initial-likelihood").value) *
        Number(card.querySelector(".initial-severity").value);

      const residualValue =
        Number(card.querySelector(".residual-likelihood").value) *
        Number(card.querySelector(".residual-severity").value);

      if (initialValue > maxInitial) {
        maxInitial = initialValue;
      }

      if (residualValue > maxResidual) {
        maxResidual = residualValue;
      }
    });

    const initialText =
      maxInitial
        ? maxInitial + " · " + translateValue(riskLevel(maxInitial).name)
        : "—";

    const residualText =
      maxResidual
        ? maxResidual + " · " + translateValue(riskLevel(maxResidual).name)
        : "—";

    setSummaryValue(highestInitial, initialText);
    setSummaryValue(highestResidual, residualText);
    highlightScale(maxResidual);
    updateHazardNumbers();
  }

  function attachFieldValidation(card) {
    card
      .querySelectorAll("input, select, textarea")
      .forEach(function (input) {
        input.addEventListener("input", function () {
          if (input.classList.contains("is-invalid")) {
            validateInput(input);
          }

          if (input.classList.contains("control-measures")) {
            card.classList.toggle("has-controls", input.value.trim().length > 0);
          }
        });

        input.addEventListener("change", function () {
          if (input.classList.contains("is-invalid")) {
            validateInput(input);
          }
        });
      });
  }

  let hazardSequence = 0;
  function addHazard(values, options) {
    const fragment = hazardTemplate.content.cloneNode(true);
    const card = fragment.querySelector(".hazard-card");
    // Keep each before/after calculation together, in the same order as the assessment.
    for(const [help,like,severity,score] of [['.risk-before-help','.initial-likelihood','.initial-severity','.initial-score'],['.risk-after-help','.residual-likelihood','.residual-severity','.residual-score']]){
      const stage=card.querySelector(help)?.closest('.risk-stage');
      if(stage){const group=document.createElement('section');group.className='risk-assessment-phase risk-field--full';stage.before(group);group.append(stage,card.querySelector(like).closest('.risk-field'),card.querySelector(severity).closest('.risk-field'),card.querySelector(score).closest('.risk-score-box'));}
    }
    const config = options || {};
    const hazardSource = config.source || (values && values.source) || "manual";
    card.dataset.source = hazardSource;
    // IDs remain unique when cards are added/removed; visible labels and help
    // describe the actual editable control rather than an unrelated template.
    const prefix = 'risk-hazard-' + (++hazardSequence);
    const stageIds = {};
    for (const [name,selector] of [['before','.risk-before-help'],['after','.risk-after-help']]) {
      const help = card.querySelector(selector);
      if (help) { help.id = prefix + '-' + name; stageIds[name] = help.id; }
    }
    card.querySelectorAll('.risk-field').forEach(function (field) {
      const input = field.querySelector('input,select,textarea');
      if (!input) return;
      input.id = prefix + '-' + input.classList[0];
      const label = field.querySelector('label');
      if (label) label.htmlFor = input.id;
      const help = field.querySelector('.risk-field-help'), error = field.querySelector('.risk-error');
      if (help) help.id = input.id + '-help';
      if (error) error.id = input.id + '-error';
      const stage = input.matches('.initial-likelihood,.initial-severity') ? stageIds.before :
        input.matches('.residual-likelihood,.residual-severity') ? stageIds.after : '';
      input.setAttribute('aria-describedby', [help?.id, stage, error?.id].filter(Boolean).join(' '));
    });

    if (values) {
      card.querySelector(".hazard-name").value = values.hazard || "";
      card.querySelector(".control-measures").value = values.controls || values.control || "";
      card.querySelector(".initial-likelihood").value = values.initialLikelihood ? String(values.initialLikelihood) : "";
      card.querySelector(".initial-severity").value = values.initialSeverity ? String(values.initialSeverity) : "";
      card.querySelector(".residual-likelihood").value = values.residualLikelihood ? String(values.residualLikelihood) : "";
      card.querySelector(".residual-severity").value = values.residualSeverity ? String(values.residualSeverity) : "";
    }

    const removeButton = card.querySelector(".hazard-remove");

    removeButton.addEventListener("click", function () {
      if (draftSave) draftSave.dirty();
      if (reducedMotion.matches) {
        card.remove();
        if (draftSave) draftSave.dirty();
        updateSummary();
        return;
      }

      card.classList.add("is-hazard-leaving");

      window.setTimeout(function () {
        card.remove();
        if (draftSave) draftSave.dirty();
        updateSummary();
      }, 250);
    });

    card
      .querySelectorAll(
        ".initial-likelihood, .initial-severity, .residual-likelihood, .residual-severity"
      )
      .forEach(function (select) {
        select.addEventListener("change", function () {
          calculateCard(card);
        });
      });

    attachFieldValidation(card);

    hazardList.appendChild(card);
    window.SafePermitI18n?.ready().then(()=>window.SafePermitI18n.apply(card));
    if (!config.silent && draftSave) draftSave.dirty();

    calculateCard(card);
    if (values) {
      card.classList.toggle("has-controls", card.querySelector(".control-measures").value.trim().length > 0);
    } else {
      updateSummary();
    }

    if (!config.silent && !reducedMotion.matches) {
      card.classList.add(String(config.source || "").startsWith("ai") ? "is-ai-added" : "is-hazard-entering");

      window.setTimeout(function () {
        card.classList.remove("is-hazard-entering", "is-ai-added");
      }, String(config.source || "").startsWith("ai") ? 1800 : 760);
    }

    if (!config.silent) {
      card.scrollIntoView({
        behavior: reducedMotion.matches ? "auto" : "smooth",
        block: "center"
      });
    }

    return card;
  }

  function validateInput(input) {
    const error = input.parentElement.querySelector(".risk-error");

    if (!input.value.trim()) {
      input.classList.add("is-invalid");
      input.setAttribute('aria-invalid','true');

      if (error) {
        const messages = {
          'hazard-name':'Describe the hazard and the harm it could cause.',
          'initial-likelihood':'Select the likelihood before these controls.',
          'initial-severity':'Select the severity before these controls.',
          'control-measures':'Describe the specific controls for this hazard.',
          'residual-likelihood':'Select the likelihood after these controls.',
          'residual-severity':'Select the severity after these controls.'
        };
        const name = Object.keys(messages).find(name => input.classList.contains(name));
        error.textContent = translateValue(messages[name] || "This field is required.");
      }

      return false;
    }

    input.classList.remove("is-invalid");
    input.removeAttribute('aria-invalid');

    if (error) {
      error.textContent = "";
    }

    return true;
  }

  function validateAll() {
    const cards = hazardList.querySelectorAll(".hazard-card");

    if (cards.length === 0) {
      formMessage.className = "risk-form-message is-error";
      formMessage.textContent =
        translateValue("Add at least one hazard before continuing.");

      return false;
    }

    let valid = true;

    cards.forEach(function (card) {
      card
        .querySelectorAll("input[required], select[required], textarea[required]")
        .forEach(function (input) {
          if (!validateInput(input)) {
            valid = false;
          }
        });
    });

    if (!valid) {
      formMessage.className = 'risk-form-message is-error';
      formMessage.setAttribute('role','alert');
      formMessage.textContent = translateValue('Complete the highlighted fields for each hazard before continuing.');
    }

    // Approval only accepts hazards whose controls lower the risk below 10 (hasAcceptableRisk in
    // shared/js/data-adapter.js). Catch it here rather than letting the Supervisor hit it at review.
    if (valid) {
      cards.forEach(function (card) {
        const initialValue =
          Number(card.querySelector(".initial-likelihood").value) *
          Number(card.querySelector(".initial-severity").value);
        const residualSeverity = card.querySelector(".residual-severity");
        const residualValue =
          Number(card.querySelector(".residual-likelihood").value) *
          Number(residualSeverity.value);

        // G03: a starting score already at the minimum (1) cannot be reduced, so a residual of 1 is accepted.
        if ((residualValue < initialValue || (initialValue === 1 && residualValue === 1)) && residualValue < 10) {
          return;
        }

        valid = false;
        const group=residualSeverity.closest('.risk-assessment-phase');
        group.classList.add('is-invalid','has-risk-policy-error');group.setAttribute('aria-invalid','true');group.tabIndex=-1;
        const comparison=card.querySelector('.risk-control-impact');
        if(comparison){comparison.id=card.querySelector('.hazard-name').id+'-comparison';group.setAttribute('aria-describedby',comparison.id);}
      });

      if (!valid) {
        formMessage.className = "risk-form-message is-error";
        formMessage.textContent = translateValue(
          "Residual risk must be lower than the initial risk and below 10 before this permit can be approved."
        );
      }
    }

    if (!valid) {
      const firstInvalid = document.querySelector(".is-invalid");

      if (firstInvalid) {
        const card = firstInvalid.closest(".hazard-card");

        if (card) {
          replay(card, "is-guided-error");
          window.setTimeout(function () {
            card.classList.remove("is-guided-error");
          }, 760);
        }

        firstInvalid.scrollIntoView({
          behavior: reducedMotion.matches ? "auto" : "smooth",
          block: "center"
        });

        firstInvalid.focus();
      }
    }

    return valid;
  }

  function collectHazards() {
    return Array.from(
      hazardList.querySelectorAll(".hazard-card")
    ).map(function (card) {
      const initialLikelihood = Number(
        card.querySelector(".initial-likelihood").value
      );

      const initialSeverity = Number(
        card.querySelector(".initial-severity").value
      );

      const residualLikelihood = Number(
        card.querySelector(".residual-likelihood").value
      );

      const residualSeverity = Number(
        card.querySelector(".residual-severity").value
      );

      return {
        hazard: card.querySelector(".hazard-name").value.trim(),
        initialLikelihood: initialLikelihood,
        initialSeverity: initialSeverity,
        initialScore: initialLikelihood * initialSeverity,
        controls: card.querySelector(".control-measures").value.trim(),
        residualLikelihood: residualLikelihood,
        residualSeverity: residualSeverity,
        residualScore: residualLikelihood * residualSeverity,
        source: card.dataset.source || "manual"
      };
    });
  }

  addHazardButton.addEventListener("click", function () {
    addHazard();
  });

  // The three cards below are fixed general reminders written into the page. They are revealed at once and are never presented as the result of an analysis.
  generateSuggestions.addEventListener("click", function () {
    aiSuggestions.hidden = false;
    aiSuggestions.querySelectorAll(".risk-ai-suggestion").forEach(function (item, index) {
      item.style.setProperty("--suggestion-delay", (index * 95) + "ms");
    });
    generateSuggestions.setAttribute("aria-expanded", "true");
    generateSuggestions.disabled = true;
  });

  document
    .querySelectorAll("[data-add-suggestion]")
    .forEach(function (button) {
      button.addEventListener("click", function () {
        addHazard(
          {
            hazard: button.dataset.hazard,
            control: button.dataset.control
          },
          { source: "reminder" }
        );

        button.textContent = translateValue("Added");
        button.disabled = true;
        button.classList.add("is-confirmed");
      });
    });

  saveRiskDraft.addEventListener("click", function () {
    if (draftSave.save()) replay(saveRiskDraft, "is-sp-confirmed", 620);
  });

  form.addEventListener("submit", function (event) {
    event.preventDefault();
    draftSave.cancel();
    try{
      if(window.SafePermitAccounts?.sessionAccount()&&!window.SafePermitAssignments.wizardReadiness()[0]){
        formMessage.className='risk-form-message is-error';formMessage.textContent=document.documentElement.lang==='ar'?'ارجع للمعلومات الأساسية واحفظ تفاصيل التكليف الصحيحة قبل المتابعة.':'Return to Basic Info and save valid assignment details before continuing.';return;
      }
    }catch(_){draftSave.fail();return;}

    if (!validateAll()) {
      return;
    }

    if (!draftSave.save()) return;

    form.classList.add("is-completing");
    formMessage.className = "risk-form-message is-success";
    formMessage.textContent =
      translateValue("Risk assessment saved. Opening Safety Checklist...");

    draftSave.navigate("../safety-checklist/", reducedMotion.matches ? 0 : 720);
  });

  // Hazards the supervisor planned (and the safety officer recommended) arrive as locked cards. The worker adds to them, never removes them.
  const plannedHazards = (function () {
    try {
      const basic = JSON.parse(window.SafePermitAccountData.storage.getItem("safePermitDraftBasicInfo") || "null");
      const task = basic && basic.assignmentId && window.SafePermitAssignments ? window.SafePermitAssignments.get(basic.assignmentId) : null;
      return task && task.baseline && Array.isArray(task.baseline.hazards) ? task.baseline.hazards : [];
    } catch (error) { return []; }
  })();
  function lockPlannedHazard(card) {
    card.dataset.baseline = "true";
    card.querySelectorAll(".hazard-name, .control-measures").forEach(function (field) { field.readOnly = true; });
    card.querySelectorAll("select").forEach(function (field) { field.disabled = true; });
    const remove = card.querySelector(".hazard-remove");
    if (remove) { remove.hidden = true; remove.disabled = true; }
    const arabic = (document.documentElement.lang || "").toLowerCase().startsWith("ar");
    const note = document.createElement("p");
    note.className = "risk-baseline-note";
    note.textContent = arabic ? "حدّده المشرف وراجعه موظف السلامة. لا يمكن تعديله أو حذفه." : "Set by your supervisor and reviewed by the safety officer. It cannot be edited or removed.";
    card.insertBefore(note, card.firstChild);
  }
  if (plannedHazards.length) {
    const arabic = (document.documentElement.lang || "").toLowerCase().startsWith("ar");
    const intro = document.createElement("p");
    intro.className = "risk-baseline-intro";
    intro.textContent = arabic
      ? "حدّد المشرف " + plannedHazards.length + " من المخاطر لهذا العمل بتوصية موظف السلامة. راجعها، وأضف أي خطر آخر تراه في الموقع."
      : plannedHazards.length + " hazard" + (plannedHazards.length === 1 ? " was" : "s were") + " set for this work by your supervisor on the safety officer's recommendation. Read them, then add any other hazard you see on site.";
    hazardList.before(intro);
    plannedHazards.forEach(function (hazard) { lockPlannedHazard(addHazard(hazard, { silent: true, source: "baseline" })); });
  }

  const storedRiskDraft = readStoredDraft("safePermitDraftRiskAssessment");

  if (storedRiskDraft) {
    try {
      const parsedRiskDraft = JSON.parse(storedRiskDraft);
      if (parsedRiskDraft && (!window.SafePermitAssignments || window.SafePermitAssignments.evidenceIsCurrent(parsedRiskDraft)) && Array.isArray(parsedRiskDraft.hazards)) {
        parsedRiskDraft.hazards.forEach(function (hazard) {
          // Planned hazards were just added from the task itself; a saved copy must not duplicate or override them.
          if (hazard && hazard.source === "baseline") return;
          addHazard(hazard, { silent: true });
        });
      }
    } catch (error) {
    }
  }

  // After a rejection the replacement permit is new evidence, but the hazards need not be retyped: offer them as editable cards.
  (function offerRejectedHazards() {
    const assignments = window.SafePermitAssignments;
    if (!assignments || hazardList.querySelector(".hazard-card:not([data-baseline])")) return;
    let previous = null, correcting = false;
    try {
      const storage = window.SafePermitAccountData.storage;
      const basic = JSON.parse(storage.getItem("safePermitDraftBasicInfo") || "null");
      const context = JSON.parse(storage.getItem("safePermitCorrectionContext") || "null");
      const task = basic && basic.assignmentId ? assignments.get(basic.assignmentId) : null;
      // A correction whose work changed since: the earlier hazards were not filled in, so say so and offer them.
      correcting = !!(context && context.originalPermit && !assignments.evidenceIsCurrent(JSON.parse(storedRiskDraft || "null")));
      previous = correcting ? context.originalPermit : task ? assignments.rejectedPermit(task) : null;
    } catch (error) { return; }
    const planned = new Set(plannedHazards.map(function (h) { return h.hazard + "|" + h.controls; }));
    const hazards = previous && previous.riskAssessment && Array.isArray(previous.riskAssessment.hazards)
      ? previous.riskAssessment.hazards.filter(function (h) { return !(correcting && h.source === "baseline") && !planned.has(h.hazard + "|" + h.controls); }) : [];
    if (!hazards.length) return;
    const arabic = (document.documentElement.lang || "").toLowerCase().startsWith("ar");
    const button = document.createElement("button");
    button.type = "button"; button.className = "sp-btn sp-btn--secondary"; button.setAttribute("data-i18n-ignore", "");
    button.textContent = correcting ? (arabic ? "إضافة مخاطري السابقة" : "Add my earlier hazards") + " (" + hazards.length + ")" : arabic ? "استخدام المخاطر من التصريح المرفوض " + previous.id : "Reuse hazards from rejected permit " + previous.id;
    button.addEventListener("click", function () {
      hazards.forEach(function (hazard) { addHazard({ ...hazard, source: "reused" }); });
      button.remove();
      formMessage.textContent = arabic ? "أُضيفت المخاطر كبطاقات قابلة للتعديل. راجعها وعدّل ما تغيّر، ثم احفظ. قائمة التحقق تُؤكَّد من جديد." : "Hazards added as editable cards. Review and change anything that differs, then save. The checklist is confirmed again from scratch.";
    });
    // Own row under the section heading: the heading's action slot is too narrow for this label.
    const row = document.createElement("div");
    row.className = "risk-reuse";
    if (correcting) {
      const note = document.createElement("p");
      note.setAttribute("role", "status"); note.setAttribute("data-i18n-ignore", "");
      note.textContent = arabic ? "تغيّرت تفاصيل العمل منذ إرسالك، فلم تُنقل المخاطر التي أضفتها. راجعها وأضف ما زال ينطبق." : "The work details changed since you submitted, so the hazards you added were not filled in. Review them and add the ones that still apply.";
      row.append(note);
    }
    row.append(button);
    (addHazardButton.closest(".risk-card__header") || addHazardButton.parentElement).after(row);
    button.addEventListener("click", function () { row.remove(); });
  })();

  draftSave = window.SafePermitWizardSave({form, message:formMessage, key:'safePermitDraftRiskAssessment',
    read:() => ({hazards:collectHazards(),...window.SafePermitAssignments?.evidenceContext()}), className:'risk-form-message', button:saveRiskDraft});

  const pendingAiSuggestion = readStoredDraft("safePermitAiPendingSuggestion");

  if (pendingAiSuggestion) {
    try {
      const suggestion = JSON.parse(pendingAiSuggestion);

      if (suggestion && suggestion.hazard) {
        addHazard(
          {
            hazard: suggestion.hazard,
            control: suggestion.control || ""
          },
          { source: "reminder" }
        );

        formMessage.className = "risk-form-message";
        formMessage.textContent = translateValue(
          "Suggestion added. Complete likelihood, severity, and residual risk before continuing."
        );
      }
    } catch (error) {
    }

    try { localStorage.removeItem("safePermitAiPendingSuggestion"); } catch (_) { draftReadFailed = true; }
  }

  const basicInfo = readStoredDraft("safePermitDraftBasicInfo");


  // Genuine automated suggestions (server mode only). The control stays hidden unless the server reports that AI is enabled; every result is labelled, nothing is added
  // without a click, and an added item is an ordinary editable hazard that still needs the worker's own scoring and review.
  (function liveSuggestions() {
    const box = document.getElementById("aiLive"), badge = document.getElementById("aiStatusBadge"), off = document.getElementById("aiOffNote");
    const button = document.getElementById("requestAiSuggestions"), message = document.getElementById("aiLiveMessage"), results = document.getElementById("aiLiveResults");
    const api = window.SafePermitServerApi;
    if (!box || !button || !api || typeof api.call !== "function") return;
    const say = function (text) { message.hidden = false; message.textContent = translateValue(text); };
    api.call("GET", "ai/status").then(function (status) {
      if (!status || status.enabled !== true) return;
      box.hidden = false; off.hidden = true;
      badge.setAttribute("data-i18n-text", "worker.create_permit.risk_assessment.suggestions_status_on");
      badge.textContent = translateValue("Available");
    }).catch(function () { /* stays off */ });
    function card(item) {
      const article = document.createElement("article"); article.className = "risk-ai-suggestion";
      const body = document.createElement("div");
      const type = document.createElement("span"); type.className = "risk-ai-suggestion__type";
      type.textContent = translateValue(item.kind === "CONTROL" ? "Control" : "Hazard") + " · " + translateValue(item.source === "LIBRARY" ? "From the approved library" : "Not verified");
      const title = document.createElement("strong"); title.textContent = item.text;
      const why = document.createElement("p"); why.textContent = item.rationale + " (" + translateValue("Confidence") + ": " + item.confidence + ")";
      body.append(type, title, why);
      const add = document.createElement("button"); add.type = "button"; add.textContent = translateValue("Add");
      add.addEventListener("click", function () {
        addHazard(item.kind === "CONTROL" ? { hazard: item.forHazard || "", control: item.text } : { hazard: item.text, control: "" }, { source: item.source === "LIBRARY" ? "ai-library" : "ai-unreviewed" });
        add.textContent = translateValue("Added"); add.disabled = true; add.classList.add("is-confirmed");
      });
      article.append(body, add);
      return article;
    }
    button.addEventListener("click", async function () {
      let basic = {}; try { basic = JSON.parse(readStoredDraft("safePermitDraftBasicInfo") || "{}"); } catch (error) { basic = {}; }
      if (!basic.workTitle) { say("Enter a work title in Basic Information first."); return; }
      const type = typeof basic.permitType === "string" && /^[A-Za-z0-9-]{2,40}$/.test(basic.permitType) ? basic.permitType : null;
      button.disabled = true; button.setAttribute("aria-busy", "true"); results.replaceChildren(); say("Requesting suggestions...");
      try {
        const lang = window.SafePermitI18n && typeof window.SafePermitI18n.getLanguage === "function" && window.SafePermitI18n.getLanguage() === "ar" ? "ar" : "en";
        const answer = await api.call("POST", "ai/suggestions", { workTitle: String(basic.workTitle).slice(0, 120), description: basic.description ? String(basic.description).slice(0, 2000) : null, permitType: type, language: lang,
          existingHazards: collectHazards().map(function (h) { return String(h.hazard || "").slice(0, 200); }).filter(Boolean).slice(0, 20) });
        message.hidden = true;
        if (answer.status === "ABSTAINED") { say("The assistant could not make suggestions:"); message.textContent += " " + (answer.abstainReason || ""); }
        else if (!answer.suggestions.length) say("No automated suggestions were returned.");
        answer.suggestions.forEach(function (item) { results.append(card(item)); });
        if (answer.missingInformation && answer.missingInformation.length) { const p = document.createElement("p"); p.textContent = translateValue("Information that would help:") + " " + answer.missingInformation.join("; "); results.append(p); }
      } catch (error) {
        say(error && error.code === "AI_OUTPUT_REJECTED" ? "The automated answer did not pass the safety checks and was discarded. Continue manually." : "Automated suggestions are unavailable right now. Continue manually.");
      } finally { button.disabled = false; button.removeAttribute("aria-busy"); }
    });
  })();

  document.addEventListener("safepermit:languagechange", function () {
    updateSummary();

    hazardList.querySelectorAll(".hazard-card").forEach(function (card) {
      calculateCard(card);
    });
  });

  if (draftReadFailed) draftSave.fail();

  updateSummary();
})();
