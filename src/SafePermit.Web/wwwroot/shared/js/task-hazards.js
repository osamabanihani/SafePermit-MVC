/* Planned hazards on a task: the editor the supervisor and the safety officer share, a read-only summary, and the safety officer's
   recommendation queue. The worker later receives these hazards locked and may only add to them. Browser-local, like the rest. */
(function (root) {
  'use strict';
  const pick = (en, ar) => document.documentElement.lang === 'ar' ? ar : en;
  const text = v => String(v == null ? '' : v).trim();
  const node = (tag, value, cls) => { const el = document.createElement(tag); if (value !== undefined) el.textContent = value; if (cls) el.className = cls; return el; };
  const api = () => root.SafePermitAssignments;
  const actor = () => { try { return root.SafePermitAccounts?.sessionAccount?.() || null; } catch (_) { return null; } };

  const LEVELS = {
    // Match the existing permit wizard's LEGACY labels; never remap stored ratings.
    likelihood: [['1', 'Rare', 'نادر', '1_rare'], ['2', 'Unlikely', 'غير محتمل', '2_unlikely'], ['3', 'Possible', 'ممكن', '3_possible'], ['4', 'Likely', 'مرجح', '4_likely'], ['5', 'Almost Certain', 'شبه مؤكد', '5_almost_certain']],
    severity: [['1', 'Minor', 'طفيف', '1_minor'], ['2', 'Moderate', 'متوسط', '2_moderate'], ['3', 'Serious', 'خطير', '3_serious'], ['4', 'Major', 'كبير', '4_major'], ['5', 'Catastrophic', 'كارثي', '5_catastrophic']]
  };

  function select(kind, current) {
    const el = node('select');
    const prefix = 'worker.create_permit.risk_assessment.';
    const placeholder = Object.assign(node('option', pick('Select', 'اختر')), { value: '' });
    placeholder.dataset.i18nText = prefix + 'select'; el.append(placeholder);
    LEVELS[kind].forEach(([value, en, ar, key]) => {
      const option = Object.assign(node('option', value + ' - ' + pick(en, ar)), { value });
      option.dataset.i18nText = prefix + key; el.append(option);
    });
    root.SafePermitI18n?.apply(el);
    el.value = current ? String(current) : '';
    return el;
  }
  // Translate only our copy in place: never replace controls or translate user evidence.
  function copy(tag, en, ar, cls) {
    const el = node(tag, pick(en, ar), cls);
    el.dataset.thEn = en; el.dataset.thAr = ar; el.dataset.i18nIgnore = '';
    return el;
  }
  function paintCopy(el, suffix = el.dataset.thSuffix || '') {
    el.dataset.thSuffix = String(suffix); el.textContent = pick(el.dataset.thEn, el.dataset.thAr) + suffix;
  }
  document.addEventListener('safepermit:languagechange', () => document.querySelectorAll('[data-th-en]').forEach(el => paintCopy(el)));
  function labelled(en, ar, control) { const wrap = node('label', undefined, 'sp-th__field'); wrap.append(copy('span', en, ar), control); return wrap; }

  // Editable list of hazards. read() returns the raw rows; the shared rules (api().cleanHazards) check them.
  function editor(host, hazards) {
    host.replaceChildren();
    const rows = node('div', undefined, 'sp-th__rows');
    const add = copy('button', 'Add a hazard', 'إضافة خطر'); add.type = 'button'; add.className = 'sp-btn sp-btn--secondary';
    host.append(rows, add);
    function renumber() { [...rows.children].forEach((row, i) => { paintCopy(row.querySelector('legend'), i + 1); row.querySelector('.sp-th__remove').hidden = rows.children.length < 2; }); }
    function addRow(h) {
      const row = node('fieldset', undefined, 'sp-th__row'); row.append(copy('legend', 'Hazard ', 'الخطر '));
      const name = node('input'); name.type = 'text'; name.maxLength = 200; name.value = h?.hazard || ''; name.dataset.k = 'hazard';
      const controls = node('textarea'); controls.rows = 2; controls.maxLength = 500; controls.value = h?.controls || ''; controls.dataset.k = 'controls';
      const grid = node('div', undefined, 'sp-th__grid');
      const il = select('likelihood', h?.initialLikelihood), is = select('severity', h?.initialSeverity), rl = select('likelihood', h?.residualLikelihood), rs = select('severity', h?.residualSeverity);
      [[il, 'initialLikelihood'], [is, 'initialSeverity'], [rl, 'residualLikelihood'], [rs, 'residualSeverity']].forEach(([el, k]) => { el.dataset.k = k; });
      const before = copy('span', 'Before controls: ', 'قبل الإجراءات: ', 'sp-th__score'), after = copy('span', 'With controls: ', 'مع الإجراءات: ', 'sp-th__score');
      const paint = () => {
        const b = Number(il.value) * Number(is.value), a = Number(rl.value) * Number(rs.value);
        paintCopy(before, b || '—'); paintCopy(after, a || '—');
        after.classList.toggle('is-bad', !!a && (a >= 10 || (!!b && a >= b)));
      };
      [il, is, rl, rs].forEach(el => el.addEventListener('change', paint)); paint();
      grid.append(labelled('Likelihood before controls', 'الاحتمالية قبل الإجراءات', il), labelled('Severity before controls', 'الشدة قبل الإجراءات', is), before,
        labelled('Likelihood with controls', 'الاحتمالية مع الإجراءات', rl), labelled('Severity with controls', 'الشدة مع الإجراءات', rs), after);
      const remove = copy('button', 'Remove', 'إزالة'); remove.type = 'button'; remove.className = 'sp-btn sp-btn--secondary sp-th__remove';
      remove.addEventListener('click', () => { row.remove(); renumber(); });
      row.append(labelled('Hazard and possible harm', 'الخطر والضرر المحتمل', name), labelled('Specific controls: action, who, how it is checked', 'إجراءات التحكم المحددة: الإجراء والمسؤول وطريقة التحقق', controls), grid, remove);
      rows.append(row); renumber();
    }
    add.addEventListener('click', () => addRow());
    (hazards && hazards.length ? hazards : [null]).forEach(addRow);
    return {
      read: () => [...rows.children].map(row => Object.fromEntries([...row.querySelectorAll('[data-k]')].map(el => [el.dataset.k, el.value]))),
      clean: () => api().cleanHazards([...rows.children].map(row => Object.fromEntries([...row.querySelectorAll('[data-k]')].map(el => [el.dataset.k, el.value]))))
    };
  }

  function summaryNode(hazards) {
    const list = node('ul', undefined, 'sp-th__summary');
    (hazards || []).forEach(h => {
      const item = node('li'); item.append(node('strong', h.hazard), node('span', pick('Controls: ', 'الإجراءات: ') + h.controls), node('small', pick('Risk ', 'الخطر ') + h.initialScore + ' → ' + h.residualScore));
      list.append(item);
    });
    return list;
  }

  // Existing task recommendations, separate from individual permit decisions.
  const taskDrafts = new Map();
  let queueWrites = 0, queueReadBusy = false, queueNotice = null;
  function remember(host) {
    host.querySelectorAll('[data-task-id]').forEach(card => { if (card.readDraft) taskDrafts.set(card.dataset.taskId, card.readDraft()); });
  }
  const queueError = error => root.SafePermitJourney?.requestError(error) || error.message;
  async function refreshSafetyQueue(host) {
    if (queueReadBusy || queueWrites) return;
    remember(host); queueReadBusy = true; mountSafetyQueue(host);
    try { await api().refresh(); queueNotice = null; }
    catch (error) { queueNotice = [queueError(error), queueError(error), true]; }
    finally { queueReadBusy = false; mountSafetyQueue(host); }
  }
  function retryButton(host) {
    const retry = node('button', pick('Refresh task recommendations', 'تحديث توصيات المهام')); retry.type = 'button'; retry.className = 'sp-btn sp-btn--secondary';
    retry.disabled = queueReadBusy || !!queueWrites; retry.onclick = () => refreshSafetyQueue(host); return retry;
  }
  function mountSafetyQueue(host) {
    if (queueWrites) return;
    remember(host); host.replaceChildren();
    const user = actor();
    if (!api() || user?.role !== 'Safety Officer') { host.hidden = true; return; }
    host.hidden = false; host.setAttribute('aria-busy', String(queueReadBusy));
    host.append(node('h2', pick('Task safety recommendations', 'توصيات سلامة المهام')));
    if (queueReadBusy) { host.append(node('p', pick('Loading current task recommendations…', 'جارٍ تحميل توصيات المهام الحالية…'))); return; }
    if (api().readError) {
      const error = node('p', pick('Task recommendations are unavailable. Refresh before making a decision; this is not an empty queue.', 'توصيات المهام غير متاحة. حدّث الحالة قبل القرار؛ هذه ليست قائمة فارغة.')); error.setAttribute('role', 'alert');
      host.append(error, retryButton(host)); return;
    }
    let tasks; try { tasks = api().safetyQueue(); } catch (error) { host.append(node('p', queueError(error)), retryButton(host)); return; }
    if (queueNotice) { const feedback = node('p', pick(queueNotice[0], queueNotice[1])); feedback.setAttribute('role', queueNotice[2] ? 'alert' : 'status'); host.append(feedback); }
    if (!tasks.length) { host.append(node('p', pick('No task is awaiting your recommendation. Returned tasks stay with the supervisor until resubmitted. Individual permit reviews are listed below.', 'لا توجد مهمة بانتظار توصيتك. تبقى المهام المعادة عند المشرف حتى يعيد إرسالها. مراجعات التصاريح الفردية مدرجة أدناه.'))); return; }
    host.append(node('p', pick('Review the proposed hazards and controls, then recommend or return to the supervisor. The supervisor releases the task afterwards. A recommendation does not authorize work.', 'راجع المخاطر والضوابط المقترحة، ثم أوصِ بها أو أعدها للمشرف. يطلق المشرف المهمة بعد ذلك. التوصية لا تسمح ببدء العمل.'), 'sp-th__lede'));
    tasks.forEach(task => {
      const draft = taskDrafts.get(task.id);
      const card = node('article', undefined, 'sp-th__card'); card.dataset.taskId = task.id;
      card.append(node('h3', task.title), node('p', [task.site + ' · ' + task.area, pick('Supervisor: ', 'المشرف: ') + task.supervisorName, task.startDate + ' → ' + task.endDate].join(' · '), 'sp-th__meta'), node('p', task.description, 'sp-th__desc'));
      const editHost = node('div'), ed = editor(editHost, draft?.hazards || task.baseline.hazards); card.append(editHost);
      const label = node('label', pick('Comment (required when returning)', 'تعليق (مطلوب عند الإعادة)'), 'sp-th__sub'), comment = node('textarea'); comment.rows = 2; comment.maxLength = 500; comment.value = draft?.comment || ''; label.append(comment);
      card.readDraft = () => ({ hazards: ed.read(), comment: comment.value });
      const feedback = node('p', undefined, 'sp-th__feedback'); feedback.setAttribute('role', 'status'); feedback.tabIndex = -1;
      const actions = node('div', undefined, 'sp-th__actions');
      const ok = node('button', pick('Recommend to supervisor', 'التوصية للمشرف')), back = node('button', pick('Return to supervisor', 'إعادتها للمشرف'));
      ok.type = back.type = 'button'; ok.className = 'sp-btn sp-btn--primary'; back.className = 'sp-btn sp-btn--secondary';
      let pending = false, completed = false;
      comment.addEventListener('input', () => { if (comment.value.trim() && comment.hasAttribute('aria-invalid')) { comment.removeAttribute('aria-invalid'); feedback.textContent = ''; delete feedback.dataset.state; } });
      const run = (button, work, notice) => async () => {
        if (pending || completed || button.disabled || queueReadBusy || api().readError) return;
        pending = true; queueWrites++; card.setAttribute('aria-busy', 'true');
        card.querySelectorAll('button,input,textarea,select').forEach(control => { control.disabled = true; });
        let saved = false, refused = false;
        try { await work(); saved = completed = true; taskDrafts.delete(task.id); card.readDraft = null; queueNotice = notice; feedback.textContent = pick(notice[0], notice[1]); feedback.dataset.state = 'success'; }
        catch (error) {
          feedback.textContent = queueError(error); feedback.dataset.state = 'error'; feedback.setAttribute('role', 'alert'); feedback.focus();
          refused = error.status === 400; // the server refused the input and changed nothing, so the person can correct it here
          if (refused) return;
          const retry = retryButton(host); retry.disabled = false; feedback.append(document.createTextNode(' '), retry);
        } finally {
          pending = false; queueWrites--; card.setAttribute('aria-busy', 'false');
          card.querySelectorAll('button,input,textarea,select').forEach(control => { control.disabled = completed; });
          if (completed || api().readError || feedback.dataset.state === 'error' && !refused) { ok.disabled = back.disabled = true; }
          if (saved && !queueWrites) { card.readDraft = null; mountSafetyQueue(host); }
        }
      };
      ok.addEventListener('click', run(ok, () => api().recommend(task.id, { hazards: ed.read(), comment: comment.value }), ['Recommended: '+task.title+'. The supervisor must release this task to its workers.','تمت التوصية: '+task.title+'. على المشرف إطلاق هذه المهمة لعمالها.']));
      back.addEventListener('click', event => {
        if (pending || completed || back.disabled || comment.value.trim()) return;
        // Nothing was sent: say what is missing and leave both decisions open.
        event.stopImmediatePropagation(); comment.setAttribute('aria-invalid', 'true');
        feedback.textContent = pick('Write a comment first, so the supervisor knows what to correct. The task was not returned.', 'اكتب تعليقًا أولًا ليعرف المشرف ما يجب تصحيحه. لم تُعَد المهمة.');
        feedback.dataset.state = 'error'; feedback.setAttribute('role', 'alert'); comment.focus();
      });
      back.addEventListener('click', run(back, () => api().sendBack(task.id, comment.value), ['Returned to the assigned supervisor for correction. It returns to this queue only after resubmission.', 'أُعيدت للمشرف المعيّن للتصحيح. تعود إلى هذه القائمة بعد إعادة إرسالها فقط.']));
      actions.append(ok, back); card.append(label, actions, feedback); host.append(card);
    });
  }
  function autoMount() {
    if (!/\/safety\/review-queue\//.test(location.pathname)) return;
    const panel = document.querySelector('.safety-queue-panel'); if (!panel || !api()) return;
    panel.id = 'permitReviewQueue'; panel.tabIndex = -1;
    let host = document.getElementById('taskHazardQueue');
    if (!host) { host = node('section', undefined, 'sp-th sp-th--queue'); host.id = 'taskHazardQueue'; host.tabIndex = -1; panel.before(host); }
    const nav = node('nav', undefined, 'sp-task-page-actions'); nav.setAttribute('aria-label', pick('Safety review page actions', 'إجراءات صفحة مراجعات السلامة'));
    const links = [['#taskHazardQueue', 'Task recommendations', 'توصيات المهام'], ['#permitReviewQueue', 'Permit reviews', 'مراجعات التصاريح']];
    links.forEach(([href, en, ar]) => { const a = node('a', pick(en, ar), 'sp-btn sp-btn--secondary'); a.href = href; a.dataset.en = en; a.dataset.ar = ar; nav.append(a); });
    const refresh = node('button', pick('Refresh reviews', 'تحديث المراجعات'), 'sp-btn sp-btn--secondary'); refresh.type = 'button';
    refresh.onclick = async () => { if (queueWrites || queueReadBusy) return; refresh.disabled = true; try { root.dispatchEvent(new Event('safepermit:queue-refresh')); await refreshSafetyQueue(host); } finally { refresh.disabled = false; paintBadge(); } }; nav.append(refresh);
    document.querySelector('.safety-queue-header').append(nav);
    const paintBadge = () => {
      const badge = document.getElementById('queueBadge'); if (!badge) return;
      if (api().readError || root.SafePermitData?.permitsAvailable === false) { badge.textContent = ''; return; }
      const permits = root.SafePermitData?.readPermits?.().filter(p => p.status === 'Pending Safety Review').length || 0;
      const total = permits + api().safetyQueue().length; badge.textContent = total ? String(total) : '';
    };
    const show = () => { mountSafetyQueue(host); paintBadge(); };
    document.addEventListener('safepermit:languagechange', () => { if (!queueWrites) show(); nav.querySelectorAll('a').forEach(a => { a.textContent = pick(a.dataset.en, a.dataset.ar); }); refresh.textContent = pick('Refresh reviews', 'تحديث المراجعات'); });
    show(); if (api().ready) api().ready.then(show); root.addEventListener('safepermit:assignments-updated', show); root.addEventListener('safepermit:queue-loaded', paintBadge); root.addEventListener('storage', show);
  }
  document.addEventListener('DOMContentLoaded', autoMount);

  root.SafePermitTaskHazards = Object.freeze({ editor, summaryNode, mountSafetyQueue, copyNode: copy });
})(window);
