/* Final work report: the worker's account of what actually happened, the supervisor's acknowledgment, and the rule the Admin closes by.
   Browser-local like the rest of the prototype; the server must enforce the same rules. */
(function (root) {
  'use strict';
  const pick = (en, ar) => document.documentElement.lang === 'ar' ? ar : en;
  const text = v => String(v == null ? '' : v).trim();
  const node = (tag, value, cls) => { const el = document.createElement(tag); if (value !== undefined) el.textContent = value; if (cls) el.className = cls; return el; };
  const panels = new Map(), messages = new WeakMap();
  const failureMessage = error => error.code === 'CONCURRENT_UPDATE'
    ? pick('Permit state changed; reload before updating.', 'تغيّرت حالة التصريح؛ أعد التحميل قبل التحديث.') : error.message;
  function showMessage(element, value) { messages.set(element, value); element.textContent = value(); }

  // Project translated copy onto the existing DOM. Inputs, focus, selection,
  // disabled/pending state, handlers and the captured report identity stay intact.
  function syncCopy(current, translated) {
    if (current.nodeType !== translated.nodeType) return;
    if (current.nodeType === 3) { if (current.data !== translated.data) current.data = translated.data; return; }
    if (current.nodeType !== 1 || current.tagName !== translated.tagName || /^(INPUT|TEXTAREA|SELECT)$/.test(current.tagName)) return;
    if (current.childNodes.length !== translated.childNodes.length) return;
    Array.from(current.childNodes).forEach((child, index) => syncCopy(child, translated.childNodes[index]));
  }
  document.addEventListener('safepermit:languagechange', () => {
    panels.forEach((render, host) => {
      if (!host.isConnected) { panels.delete(host); return; }
      const translated = document.createElement('section');
      render(translated);
      syncCopy(host, translated);
      host.querySelectorAll('.sp-cr__feedback,.sp-cr__error').forEach(element => {
        const value = messages.get(element); if (value) element.textContent = value();
      });
    });
  });
  const actor = () => { try { return root.SafePermitAccounts?.sessionAccount?.() || null; } catch (_) { return null; } };
  const repo = () => root.SafePermitData?.repository;
  // The report can still be written after the scheduled end has passed (Expired): finishing the paperwork is not "using" the permit.
  const REPORTABLE = ['Active', 'Expired'];

  function reportOf(permit) { return permit && permit.completionReport && typeof permit.completionReport === 'object' ? permit.completionReport : null; }
  function stateOf(permit) { const r = reportOf(permit); return r ? text(r.status).toLowerCase() : 'none'; }
  // Work that came from a named task must carry an acknowledged report before the Admin closes it; older permits keep the old path.
  const requiredToClose = permit => !!(permit && permit.basicInfo && permit.basicInfo.assignmentId);
  const canClose = permit => !requiredToClose(permit) || stateOf(permit) === 'acknowledged';

  const WORK = { yes: ['Work completed', 'اكتمل العمل'], partial: ['Partly completed — stopped before finishing', 'اكتمل جزئيًا — توقف قبل الانتهاء'] };
  const WORKED = { yes: ['Worked as planned', 'عملت كما هو مخطط'], partly: ['Partly worked', 'عملت جزئيًا'], no: ['Did not work', 'لم تعمل'] };
  const INCIDENT = { none: ['No incident or near miss', 'لا حادث ولا شبه حادث'], 'near-miss': ['Near miss', 'شبه حادث'], incident: ['Incident (someone or something was harmed)', 'حادث (تضرر شخص أو شيء)'] };

  function plannedHazards(permit) { const h = permit?.riskAssessment?.hazards; return Array.isArray(h) ? h.filter(x => x && text(x.hazard)) : []; }

  // Returns {errors, clean}; errors is keyed by field so the form can point at each problem.
  function validate(input, permit) {
    const errors = {};
    const value = input || {};
    if (!['yes', 'partial'].includes(value.workCompleted)) errors.workCompleted = pick('Say whether the work was completed.', 'حدد هل اكتمل العمل.');
    const planned = plannedHazards(permit);
    const hazards = planned.map((h, i) => {
      const given = (value.hazards || [])[i] || {};
      const row = { hazard: text(h.hazard), controls: text(h.controls), controlsWorked: given.controlsWorked, comment: text(given.comment) };
      if (!['yes', 'partly', 'no'].includes(row.controlsWorked)) errors['hazard' + i] = pick('Say whether the controls worked.', 'حدد هل نجحت الإجراءات.');
      else if (row.controlsWorked !== 'yes' && row.comment.length < 5) errors['hazard' + i] = pick('Explain what happened (5 characters or more).', 'اشرح ما حدث (5 أحرف أو أكثر).');
      return row;
    });
    const unplanned = { had: value.unplannedHad === 'yes', description: text(value.unplannedDescription) };
    if (!['yes', 'none'].includes(value.unplannedHad)) errors.unplanned = pick('Say whether any hazard appeared that was not planned for.', 'حدد هل ظهر خطر غير مخطط له.');
    else if (unplanned.had && unplanned.description.length < 5) errors.unplanned = pick('Describe the new hazard (5 characters or more).', 'صف الخطر الجديد (5 أحرف أو أكثر).');
    const incident = { level: ['none', 'near-miss', 'incident'].includes(value.incidentLevel) ? value.incidentLevel : '', description: text(value.incidentDescription) };
    if (!incident.level) errors.incident = pick('Say whether there was an incident or a near miss.', 'حدد هل وقع حادث أو شبه حادث.');
    else if (incident.level !== 'none' && incident.description.length < 10) errors.incident = pick('Describe what happened (10 characters or more).', 'صف ما حدث (10 أحرف أو أكثر).');
    if (value.siteSafe !== true) errors.siteSafe = pick('Confirm the site was left safe before you submit.', 'أكّد أن الموقع تُرك آمنًا قبل الإرسال.');
    const notes = text(value.notes);
    if (notes.length > 500) errors.notes = pick('Keep notes under 500 characters.', 'اجعل الملاحظات أقل من 500 حرف.');
    return { errors, clean: { workCompleted: value.workCompleted, hazards, unplanned, incident, siteSafe: true, notes } };
  }

  async function mutate(permitId, allowed, build) {
    const repository = repo();
    if (!repository) throw new Error(pick('Permit storage is unavailable.', 'مخزن التصاريح غير متاح.'));
    const live = await repository.getPermit(permitId);
    if (!live) throw new Error(pick('Permit not found.', 'التصريح غير موجود.'));
    if (!allowed.includes(live.status)) throw new Error(pick('The permit is no longer in a state that allows this. Reload the page.', 'لم يعد التصريح بحالة تسمح بهذا. أعد تحميل الصفحة.'));
    const at = new Date().toISOString(), who = actor();
    const { change, entry } = build(live, at, who);
    const trail = [...(Array.isArray(live.auditTrail) ? live.auditTrail : []), { ...entry, at, ...(who ? { actorId: String(who.id), actor: String(who.name || '') } : {}) }];
    await repository.savePermit({ ...live, ...change, auditTrail: trail, updatedAt: at });
    return repository.getPermit(permitId);
  }

  function summaryLine(clean) {
    const done = pick(clean.workCompleted === 'yes' ? 'Work completed' : 'Work partly completed', clean.workCompleted === 'yes' ? 'اكتمل العمل' : 'اكتمل العمل جزئيًا');
    return clean.notes ? done + ' · ' + clean.notes : done;
  }

  // Server mode: the report is stored by the server (/api/permits/{id}/report); the server repeats every rule and opens the incident itself.
  const SERVER = /(?:^|;\s*)safepermit_mode=server/.test((root.document && root.document.cookie) || '');
  async function viaServer(permitId, path, body) {
    const live = await repo().getPermit(permitId);
    if (!live) throw new Error(pick('Permit not found.', 'التصريح غير موجود.'));
    await root.SafePermitServerApi.call('POST', 'permits/' + live.serverId + '/report' + path, body);
    await repo().listKnownPermits();
    root.dispatchEvent(new CustomEvent('safepermit:permits-updated'));
    return repo().getPermit(permitId);
  }

  async function submit(permitId, input) {
    if (SERVER) {
      const live = await repo().getPermit(permitId);
      const { errors } = validate(input, live || {});
      if (Object.keys(errors).length) { const error = new Error(Object.values(errors)[0]); error.fields = errors; throw error; }
      return viaServer(permitId, '', input);
    }
    const who = actor();
    // A returned report that is filed again must not open a second incident for the same event.
    const before = repo() ? await repo().getPermit(permitId) : null;
    const alreadyLogged = !!(reportOf(before) && reportOf(before).incident && reportOf(before).incident.level !== 'none');
    const updated = await mutate(permitId, REPORTABLE, (live, at) => {
      if (who && who.role === 'Worker' && live.ownerAccountId && String(live.ownerAccountId) !== String(who.id)) throw new Error(pick('Only the worker who owns this permit can report on it.', 'العامل صاحب التصريح وحده يقدّم تقريره.'));
      const current = reportOf(live);
      if (current && ['submitted', 'acknowledged'].includes(stateOf(live))) throw new Error(pick('A report is already submitted for this permit.', 'تم تقديم تقرير لهذا التصريح مسبقًا.'));
      const { errors, clean } = validate(input, live);
      if (Object.keys(errors).length) { const error = new Error(Object.values(errors)[0]); error.fields = errors; throw error; }
      const history = current ? [...(Array.isArray(current.history) ? current.history : []), { ...current, history: undefined }] : [];
      const report = { ...clean, status: 'Submitted', submittedAt: at, submittedBy: who ? text(who.name) : '', submittedById: who ? String(who.id) : '', revision: (current ? Number(current.revision) || 1 : 0) + 1, review: null, history };
      return { change: { completionReport: report, closureRequest: { requestedAt: at, requestedBy: report.submittedBy, note: summaryLine(clean) } },
        entry: { type: current ? 'COMPLETION_REPORT_RESUBMITTED' : 'COMPLETION_REPORT_SUBMITTED', ...(clean.incident.level !== 'none' ? { reason: clean.incident.level } : {}) } };
    });
    const report = reportOf(updated);
    // An incident or near miss goes straight to the safety officer's register; the permit keeps only the pointer in its report.
    if (report && report.incident.level !== 'none' && !alreadyLogged && root.SafePermitSafety?.upsert) {
      try {
        const basic = updated.basicInfo || {};
        await root.SafePermitSafety.upsert('incidents', {
          title: (report.incident.level === 'incident' ? 'Incident' : 'Near miss') + ' reported at completion — ' + updated.id,
          permitId: String(updated.id), area: [basic.site, basic.area].filter(Boolean).join(' · '), owner: report.submittedBy,
          controls: report.incident.description, status: 'Open' });
      } catch (_) { /* the report stays; the safety officer also sees it on the permit */ }
    }
    return updated;
  }

  function withdraw(permitId, reportId) {
    if (SERVER) return viaServer(permitId, '/withdraw', { reportId });
    return mutate(permitId, REPORTABLE, (live) => {
      if (stateOf(live) !== 'submitted') throw new Error(pick('Only a submitted report can be withdrawn.', 'يمكن سحب التقرير المقدَّم فقط.'));
      return { change: { completionReport: null, closureRequest: null }, entry: { type: 'COMPLETION_REPORT_WITHDRAWN' } };
    });
  }

  function review(permitId, decision, comment, reportId) {
    const note = text(comment);
    if (SERVER) {
      if (!['acknowledge', 'return'].includes(decision)) return Promise.reject(new Error('Invalid decision'));
      if (decision === 'return' && note.length < 5) return Promise.reject(new Error(pick('Say what the worker should clarify (5 characters or more).', 'اكتب ما على العامل توضيحه (5 أحرف أو أكثر).')));
      return viaServer(permitId, '/review', { decision, comment: note, reportId });
    }
    return mutate(permitId, REPORTABLE, (live, at, who) => {
      if (stateOf(live) !== 'submitted') throw new Error(pick('There is no submitted report to review.', 'لا يوجد تقرير مقدَّم للمراجعة.'));
      if (who && root.SafePermitAssignments && !root.SafePermitAssignments.canReview(live, who)) throw new Error(pick('This permit is assigned to another supervisor.', 'هذا التصريح مسند لمشرف آخر.'));
      if (!['acknowledge', 'return'].includes(decision)) throw new Error('Invalid decision');
      if (decision === 'return' && note.length < 5) throw new Error(pick('Say what the worker should clarify (5 characters or more).', 'اكتب ما على العامل توضيحه (5 أحرف أو أكثر).'));
      const record = { decision, comment: note, reviewer: who ? text(who.name) : '', reviewerAccountId: who ? String(who.id) : '', at };
      const report = { ...reportOf(live), status: decision === 'acknowledge' ? 'Acknowledged' : 'Returned', review: record };
      return { change: { completionReport: report, ...(decision === 'return' ? { closureRequest: null } : {}) },
        entry: { type: decision === 'acknowledge' ? 'COMPLETION_REPORT_ACKNOWLEDGED' : 'COMPLETION_REPORT_RETURNED', ...(note ? { reason: note } : {}) } };
    });
  }

  // ---- Views -------------------------------------------------------------------------------------------------
  function labelled(label, value) { const row = node('div', undefined, 'sp-cr__row'); row.append(node('dt', label), node('dd', value)); return row; }
  // One date shape across the permit pages ("26 Dec 2026 · 19:45" / "26 ديسمبر 2026 · 19:45").
  function stamp(at) {
    if (!Number.isFinite(Date.parse(at))) return '';
    const d = new Date(at);
    return d.toLocaleDateString(document.documentElement.lang === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) + ' · ' + d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  }
  // A Latin name next to an Arabic date would otherwise borrow its digits; each piece reads on its own.
  function isolated(parts) {
    const out = document.createDocumentFragment();
    parts.filter(Boolean).forEach((part, i) => { if (i) out.append(' · '); out.append(node('bdi', part)); });
    return out;
  }

  function summaryNode(report) {
    const box = node('div', undefined, 'sp-cr__summary');
    const list = node('dl', undefined, 'sp-cr__list');
    list.append(labelled(pick('Work', 'العمل'), pick(...WORK[report.workCompleted] || ['—', '—'])));
    (report.hazards || []).forEach(h => list.append(labelled(h.hazard, pick(...WORKED[h.controlsWorked] || ['—', '—']) + (h.comment ? ' — ' + h.comment : ''))));
    list.append(labelled(pick('Hazards not planned for', 'مخاطر لم تكن مخططة'), report.unplanned?.had ? report.unplanned.description : pick('None', 'لا شيء')));
    const incident = report.incident || { level: 'none' };
    const incidentRow = labelled(pick('Incident or near miss', 'حادث أو شبه حادث'), incident.level === 'none' ? pick(...INCIDENT.none) : pick(...INCIDENT[incident.level]) + ' — ' + incident.description);
    if (incident.level !== 'none') incidentRow.classList.add('sp-cr__row--alert');
    list.append(incidentRow);
    list.append(labelled(pick('Site left safe', 'الموقع تُرك آمنًا'), pick('Confirmed by the worker', 'أكّد العامل')));
    if (report.notes) list.append(labelled(pick('Notes', 'ملاحظات'), report.notes));
    const sent = labelled(pick('Submitted', 'أُرسل'));
    sent.lastChild.append(isolated([report.submittedBy, stamp(report.submittedAt)]));
    list.append(sent);
    box.append(list);
    if (report.review) {
      const verdict = node('p', (report.review.decision === 'acknowledge' ? pick('Acknowledged', 'تم تأكيد الاستلام') : pick('Returned for clarification', 'أُعيد للتوضيح')) + ' — ', 'sp-cr__verdict');
      verdict.append(isolated([report.review.reviewer, stamp(report.review.at)]));
      box.append(verdict);
      if (report.review.comment) box.append(node('blockquote', report.review.comment));
    }
    const earlier = Array.isArray(report.history) ? report.history.filter(Boolean) : [];
    if (earlier.length) {
      // Earlier revisions of the same report (each resubmission keeps the one it replaced), newest first, read only.
      const wrap = node('div', undefined, 'sp-cr__history'); wrap.setAttribute('data-report-history', '');
      wrap.append(node('h3', pick('Earlier versions', 'النسخ السابقة')));
      const items = node('ul');
      earlier.slice().reverse().forEach(old => {
        const li = node('li');
        li.append(node('strong', pick('Version ', 'النسخة ') + (old.revision || '')), document.createTextNode(' — '), isolated([stamp(old.submittedAt), old.submittedBy]));
        if (old.notes) li.append(node('p', old.notes));
        if (old.review) li.append(node('p', (old.review.decision === 'acknowledge' ? pick('Acknowledged', 'تم تأكيد الاستلام') : pick('Returned for clarification', 'أُعيد للتوضيح')) + (old.review.comment ? ' — ' + old.review.comment : ''), 'sp-cr__hint'));
        items.append(li);
      });
      wrap.append(items); box.append(wrap);
    }
    return box;
  }

  function choice(name, options, current) {
    const group = node('div', undefined, 'sp-cr__choices');
    options.forEach(([val, label]) => {
      const wrap = node('label', undefined, 'sp-cr__choice'), input = node('input'); input.type = 'radio'; input.name = name; input.value = val; input.checked = current === val;
      wrap.append(input, node('span', label)); group.append(wrap);
    });
    return group;
  }
  function field(legend, body, hint) {
    const set = node('fieldset', undefined, 'sp-cr__field'); set.append(node('legend', legend));
    if (hint) set.append(node('p', hint, 'sp-cr__hint'));
    set.append(body);
    const legendNode=set.querySelector('legend');
    if(legendNode){legendNode.id='report-field-'+(body.name||body.querySelector('textarea')?.name||body.querySelector('input')?.name||'group');body.querySelectorAll?.('textarea').forEach(t=>t.setAttribute('aria-labelledby',legendNode.id));if(body.tagName==='TEXTAREA')body.setAttribute('aria-labelledby',legendNode.id);}
    const error = node('p', undefined, 'sp-cr__error'); error.setAttribute('role', 'alert'); set.append(error);
    return set;
  }
  function area(name, current, rows) { const t = node('textarea'); t.name = name; t.id = 'report-'+name; t.rows = rows || 2; t.maxLength = 500; t.value = current || ''; return t; }

  // After a report is sent or reviewed the panel is drawn again, sometimes twice: keep the line that confirms it on the screen.
  let confirmed = { id: '', until: 0 };
  const confirmNext = permit => { confirmed = { id: permit.id, until: Date.now() + 4000 }; };
  function showConfirmation(permit, line) {
    if (confirmed.id !== permit.id || Date.now() > confirmed.until) return;
    line.setAttribute('role', 'status'); line.tabIndex = -1; line.classList.add('sp-cr__confirmed');
    root.setTimeout(() => { if (line.isConnected) { line.focus({ preventScroll: true }); line.scrollIntoView({ block: 'center' }); } }, 0);
  }

  // The worker's form (also used to rewrite a returned report).
  function mountWorker(host, permit, done) {
    renderWorker(host, permit, done);
    panels.set(host, target => renderWorker(target, permit, done));
  }
  function renderWorker(host, permit, done) {
    host.replaceChildren();
    const state = stateOf(permit), report = reportOf(permit);
    if (!REPORTABLE.includes(permit.status)) {
      if (!report) { host.hidden = true; return; }
      host.append(node('h2', pick('Final work report', 'التقرير النهائي للعمل')), summaryNode(report),
        node('p', pick('Stored report — read only. The current permit state does not allow report changes.', 'تقرير محفوظ — للقراءة فقط. حالة التصريح الحالية لا تسمح بتعديل التقرير.'), 'sp-cr__hint'));
      host.hidden = false; return;
    }
    host.append(node('h2', pick('Final work report', 'التقرير النهائي للعمل')));
    const feedback = node('p', undefined, 'sp-cr__feedback'); feedback.setAttribute('role', 'status');
    const run = async (button, work) => { button.disabled = true; try { await work(); confirmNext(permit); done(); } catch (error) { showMessage(feedback, () => failureMessage(error)); feedback.dataset.state = 'error'; if (form && error.fields) showErrors(form, error.fields); button.disabled = false; } };
    let form = null;
    const showErrors = (scope, errors, refresh) => { scope.querySelectorAll('.sp-cr__error').forEach(el => { showMessage(el, () => (refresh ? refresh() : errors)[el.dataset.key] || ''); }); };
    if (state === 'submitted' || state === 'acknowledged') {
      const line = node('p', state === 'acknowledged'
        ? permit.status === 'Expired'
          ? pick('Your supervisor acknowledged this report. The permit remains expired and does not authorize work. Normal closure is unavailable for an expired permit.', 'أكّد المشرف استلام التقرير. يبقى التصريح منتهيًا ولا يجيز العمل. الإغلاق المعتاد غير متاح للتصريح المنتهي.')
          : pick('Your supervisor acknowledged this report. Admin reviews the remaining closure checks.', 'أكّد المشرف استلام التقرير. يراجع الأدمن فحوص الإغلاق المتبقية.')
        : pick('Sent to your supervisor. You can withdraw it until it is acknowledged.', 'أُرسل إلى المشرف. يمكنك سحبه قبل تأكيد استلامه.'));
      host.append(line); showConfirmation(permit, line);
      host.append(summaryNode(report));
      if (state === 'submitted') { const undo = node('button', pick('Withdraw report', 'سحب التقرير')); undo.type = 'button'; undo.className = 'sp-btn sp-btn--secondary'; undo.addEventListener('click', () => run(undo, () => withdraw(permit.id, report.id))); host.append(undo); }
      host.append(feedback); host.hidden = false; return;
    }
    host.append(node('p', pick('When your work is finished, tell your supervisor what actually happened. Your supervisor acknowledges the report; Admin then reviews closure using the current checks.', 'عند انتهاء عملك، أخبر المشرف بما حدث فعلاً. يؤكد المشرف استلام التقرير، ثم يراجع الأدمن الإغلاق وفق الفحوص الحالية.')));
    if (state === 'returned' && report?.review) {
      host.append(node('h3', pick('Your supervisor asked for clarification', 'طلب المشرف توضيحًا')), node('blockquote', report.review.comment));
    }
    const prev = state === 'returned' ? report : null;
    form = node('form', undefined, 'sp-cr__form'); form.noValidate = true;
    const keyed = (set, key) => { set.querySelector('.sp-cr__error').dataset.key = key; return set; };
    form.append(keyed(field(pick('1. Was the work completed?', '1. هل اكتمل العمل؟'), choice('workCompleted', Object.entries(WORK).map(([k, v]) => [k, pick(...v)]), prev?.workCompleted)), 'workCompleted'));
    const planned = plannedHazards(permit);
    planned.forEach((h, i) => {
      const body = node('div'); const was = prev?.hazards?.[i];
      body.append(node('p', pick('Planned controls: ', 'الإجراءات المخططة: ') + (text(h.controls) || '—'), 'sp-cr__hint'), choice('hazard' + i, Object.entries(WORKED).map(([k, v]) => [k, pick(...v)]), was?.controlsWorked),
        Object.assign(node('label', pick('If they did not fully work, what happened?', 'إن لم تعمل كليًا، ماذا حدث؟'), 'sp-cr__sub'),{htmlFor:'report-hazardComment'+i}), area('hazardComment' + i, was?.comment, 2));
      form.append(keyed(field('2.' + (i + 1) + ' ' + pick('Hazard: ', 'الخطر: ') + text(h.hazard), body), 'hazard' + i));
    });
    const unplannedBody = node('div'); unplannedBody.append(choice('unplannedHad', [['none', pick('No', 'لا')], ['yes', pick('Yes', 'نعم')]], prev ? (prev.unplanned.had ? 'yes' : 'none') : ''), area('unplannedDescription', prev?.unplanned?.description, 2));
    form.append(keyed(field(pick('3. Did a hazard appear that was not planned for?', '3. هل ظهر خطر لم يكن مخططًا له؟'), unplannedBody), 'unplanned'));
    const incidentBody = node('div'); incidentBody.append(choice('incidentLevel', Object.entries(INCIDENT).map(([k, v]) => [k, pick(...v)]), prev?.incident?.level), area('incidentDescription', prev?.incident?.description, 3));
    form.append(keyed(field(pick('4. Any incident or near miss?', '4. هل وقع حادث أو شبه حادث؟'), incidentBody, pick('An incident or near miss is sent to the safety officer automatically.', 'يُرسل الحادث أو شبه الحادث إلى موظف السلامة تلقائيًا.')), 'incident'));
    const safeWrap = node('label', undefined, 'sp-cr__choice'), safe = node('input'); safe.type = 'checkbox'; safe.name = 'siteSafe'; safe.checked = !!prev;
    safeWrap.append(safe, node('span', pick('The site is safe: tools removed, my locks removed, area handed back.', 'الموقع آمن: أُزيلت الأدوات وأقفالي وسُلّمت المنطقة.')));
    form.append(keyed(field(pick('5. Site left safe', '5. الموقع تُرك آمنًا'), safeWrap), 'siteSafe'));
    form.append(keyed(field(pick('6. Anything else your supervisor should know (optional)', '6. أي شيء آخر يجب أن يعرفه المشرف (اختياري)'), area('notes', prev?.notes, 3)), 'notes'));
    const send = node('button', state === 'returned' ? pick('Resubmit report', 'إعادة إرسال التقرير') : pick('Submit final report', 'إرسال التقرير النهائي')); send.type = 'submit'; send.className = 'sp-btn sp-btn--primary';
    form.append(send, feedback);
    form.addEventListener('submit', event => {
      event.preventDefault();
      const data = new FormData(form);
      const input = { workCompleted: data.get('workCompleted') || '', unplannedHad: data.get('unplannedHad') || '', unplannedDescription: data.get('unplannedDescription'), incidentLevel: data.get('incidentLevel') || '',
        incidentDescription: data.get('incidentDescription'), siteSafe: form.elements.siteSafe.checked, notes: data.get('notes'), hazards: planned.map((_, i) => ({ controlsWorked: data.get('hazard' + i) || '', comment: data.get('hazardComment' + i) })) };
      const { errors } = validate(input, permit);
      showErrors(form, errors, () => validate(input, permit).errors);
      if (Object.keys(errors).length) { showMessage(feedback, () => pick('Some answers need your attention.', 'بعض الإجابات تحتاج إلى انتباهك.')); feedback.dataset.state = 'error'; form.querySelector('.sp-cr__error:not(:empty)')?.closest('fieldset')?.querySelector('input,textarea')?.focus(); return; }
      run(send, () => submit(permit.id, input));
    });
    host.append(form); host.hidden = false;
  }

  // The supervisor's panel: read the report, then acknowledge it or send it back.
  function mountSupervisor(host, permit, done) {
    renderSupervisor(host, permit, done);
    panels.set(host, target => renderSupervisor(target, permit, done));
  }
  function renderSupervisor(host, permit, done) {
    host.replaceChildren();
    const state = stateOf(permit), report = reportOf(permit);
    if (!report && !REPORTABLE.includes(permit.status)) { host.hidden = true; return; }
    host.append(node('h2', pick('Final work report', 'التقرير النهائي للعمل')));
    if (!report) { host.append(node('p', pick('The worker has not submitted the final report yet. Once submitted, review and acknowledge it or return it with comments. Admin handles closure separately.', 'لم يقدّم العامل التقرير النهائي بعد. عند تقديمه، راجعه وأكد استلامه أو أعده بملاحظات. يتولى الأدمن الإغلاق بشكل منفصل.'))); host.hidden = false; return; }
    host.append(summaryNode(report));
    if (!REPORTABLE.includes(permit.status)) {
      host.append(node('p', pick('Stored report — read only. The current permit state does not allow report review.', 'تقرير محفوظ — للقراءة فقط. حالة التصريح الحالية لا تسمح بمراجعة التقرير.'), 'sp-cr__hint'));
      host.hidden = false; return;
    }
    const feedback = node('p', undefined, 'sp-cr__feedback'); feedback.setAttribute('role', 'status');
    if (state === 'submitted') {
      const label = node('label', pick('Comment (required if you send it back)', 'تعليق (مطلوب إذا أعدته)'), 'sp-cr__sub'), comment = area('reviewComment', '', 3); comment.id = 'reportReviewComment'; label.htmlFor = comment.id;
      const actions = node('div', undefined, 'sp-cr__actions');
      const ack = node('button', pick('Acknowledge report', 'تأكيد استلام التقرير')), back = node('button', pick('Return for clarification', 'إعادته للتوضيح'));
      ack.type = back.type = 'button'; ack.className = 'sp-btn sp-btn--primary'; back.className = 'sp-btn sp-btn--secondary';
      const act = (button, decision) => async () => { button.disabled = true; try { await review(permit.id, decision, comment.value, report.id); confirmNext(permit); done(); } catch (error) { showMessage(feedback, () => failureMessage(error)); feedback.dataset.state = 'error'; button.disabled = false; } };
      ack.addEventListener('click', act(ack, 'acknowledge')); back.addEventListener('click', act(back, 'return'));
      actions.append(ack, back); host.append(label, comment, actions);
    } else {
      const line = node('p', state === 'acknowledged'
        ? permit.status === 'Expired'
          ? pick('You acknowledged this report. The permit remains expired; acknowledgment does not authorize work or enable normal closure.', 'أكدت استلام هذا التقرير. يبقى التصريح منتهيًا؛ الإقرار لا يجيز العمل ولا يتيح الإغلاق المعتاد.')
          : pick('You acknowledged this report. Admin reviews the remaining closure checks.', 'أكدت استلام هذا التقرير. يراجع الأدمن فحوص الإغلاق المتبقية.')
        : pick('Waiting for the worker to answer your request.', 'بانتظار رد العامل على طلبك.'), 'sp-cr__hint');
      host.append(line); showConfirmation(permit, line);
    }
    host.append(feedback); host.hidden = false;
  }

  root.SafePermitCompletion = Object.freeze({ reportOf, stateOf, requiredToClose, canClose, plannedHazards, validate, submit, withdraw, review, summaryNode, mountWorker, mountSupervisor, REPORTABLE });
})(window);
