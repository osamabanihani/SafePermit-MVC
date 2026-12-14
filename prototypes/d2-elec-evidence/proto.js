/* D2 ELEC evidence prototype. Static, fixture-only, in-memory. No network calls, no storage, no operational code.
 * One derive() function feeds all four role views, so they cannot disagree about a record. */
(function () {
  'use strict';
  const D = window.PX_DATA;
  const ROLES = ['worker', 'supervisor', 'safety', 'admin'];
  const TONE = { missing: 'warn', undecided: 'warn', adverse: 'danger', revision: 'warn', stale: 'warn', unverified: 'info', verified: 'info', rejected: 'danger', more: 'warn', na: 'neutral' };
  const ICON = { missing: '○', undecided: '?', adverse: '!', revision: '↻', stale: '↻', unverified: '…', verified: '●', rejected: '×', more: '+', na: '–' };
  const MAX_REV = 4;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const now = () => new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC';

  const state = { cases: clone(D.cases), log: [], caseId: 'c1', role: 'worker', lang: 'en', theme: 'light', feedback: '', feedbackKind: 'status', focus: '' };
  const t = () => D.COPY[state.lang];
  const cur = () => state.cases.find((c) => c.id === state.caseId);
  const fmt = (s, o) => s.replace(/\{(\w+)\}/g, (_, k) => o[k]);

  /* ---- state derivation (single source of truth for every role view) ---- */
  function derive(p, r) {
    const a = r.applicability.state, e = r.evidence, d = r.decision;
    let decState = 'none', outdated = false;
    if (d) { if (e && d.evV === e.v && d.rev === e.rev) { decState = d.state; if (e.rev !== p.rev || e.changed) outdated = true; } else outdated = true; }
    let status;
    if (a === 'not_applicable') status = 'na';
    else if (a === 'undecided') status = 'undecided';
    else if (!e) status = 'missing';
    else if (e.result === 'adverse') status = 'adverse';
    else if (e.rev !== p.rev) status = 'revision';
    else if (e.changed) status = 'stale';
    else if (decState === 'verified') status = 'verified';
    else if (decState === 'rejected') status = 'rejected';
    else if (decState === 'more') status = 'more';
    else status = 'unverified';
    return { status, decState, outdated, result: e ? e.result : 'none' };
  }
  const typesOf = (p) => [...new Set(p.tasks.flatMap((x) => x.types))];
  const isMixed = (p) => typesOf(p).length > 1;
  function topicsFor(p, r, st) {
    const out = [];
    if (st.status === 'na') out.push('na_authority');
    if (st.status === 'undecided') out.push('undecided_rule');
    if (st.result === 'adverse') out.push('adverse_effect');
    if (r.evidence && r.evidence.changed) out.push('stale_effect');
    if (r.evidence && r.evidence.rev !== p.rev) out.push('revision_carryover');
    if (r.evidence) out.push('freshness_window');
    if (r.decision || (p.blocked || []).includes(r.id)) out.push('verifier_qual');
    return out;
  }
  const pill = (st) => `<span class="px-pill px-pill--${TONE[st]}" data-icon="${ICON[st]}" data-pill="${st}">${esc(t().st[st])}</span>`;
  const unset = () => `<span class="px-unset">${esc(t().unset)}</span>`;
  const ltr = (s) => `<bdi class="px-ltr" dir="ltr">${esc(s)}</bdi>`;

  function logAdd(kind, action, detail, role) {
    state.log.unshift({ kind, action, detail, role, caseId: state.caseId, permit: cur().permit, at: now() });
  }
  function say(msg, kind) { state.feedback = msg; state.feedbackKind = kind || 'status'; }

  /* ---- shared fragments ---- */
  function factsFor(p, r, st) {
    const c = t(), e = r.evidence, a = r.applicability, d = r.decision;
    const applDetail = a.actor ? ` <span class="px-small px-soft">${esc(c.by)} ${esc(a.actor)}, ${ltr(a.at)}</span>` : '';
    const rat = a.rationale ? `<div class="px-small px-soft">${esc(a.rationale)}</div>` : '';
    const resDetail = e ? `<div class="px-small px-soft">${ltr(e.ref)} · ${esc(c.evidenceRev)} ${ltr('R' + e.rev)} · ${esc(c.by)} ${esc(e.actor)}, ${ltr(e.at)}</div>${e.note ? `<div class="px-small">${esc(e.note)}</div>` : ''}` : '';
    const chg = e && e.changed ? `<div class="px-small px-soft">${esc(c.changedBy)}: ${esc(c.events[e.changed.event])}, ${ltr(e.changed.at)}</div>` : '';
    let decDetail = '';
    if (d) decDetail = `<div class="px-small px-soft">${esc(c.by)} ${esc(d.actor)}, ${ltr(d.at)} · ${esc(c.decisionFor)} ${ltr('R' + d.rev)}</div>${d.note ? `<div class="px-small">${esc(d.note)}</div>` : ''}${st.outdated ? `<div class="px-small">${esc(c.outdatedDec)}</div>` : ''}`;
    return `<dl class="px-fact">
      <div><dt>${esc(c.appl)}</dt><dd data-f="appl">${esc(c.applVals[a.state])}${applDetail}${rat}</dd></div>
      <div><dt>${esc(c.result)}</dt><dd data-f="result">${esc(c.resVals[st.result])}${resDetail}${chg}</dd></div>
      <div><dt>${esc(c.verifierDec)}</dt><dd data-f="decision">${esc(c.decVals[st.decState])}${decDetail}</dd></div></dl>`;
  }
  function card(p, r, extra) {
    const st = derive(p, r);
    return `<li class="px-req" data-req="${r.id}" data-status="${st.status}" data-case="${p.id}">
      <header><h3>${esc(t().reqs[r.id])}</h3>${pill(st.status)}</header>
      ${factsFor(p, r, st)}<p class="px-next" data-f="next">${esc(t().next[st.status])}</p>${extra ? extra(p, r, st) : ''}</li>`;
  }
  function counts(p) {
    const n = { missing: 0, attention: 0, waiting: 0, na: 0 };
    p.requirements.forEach((r) => {
      const s = derive(p, r).status;
      if (s === 'missing') n.missing++;
      else if (['adverse', 'revision', 'stale', 'undecided', 'rejected', 'more'].includes(s)) n.attention++;
      else if (s === 'unverified') n.waiting++;
      else if (s === 'na') n.na++;
    });
    return n;
  }
  const countRow = (p) => { const n = counts(p), c = t().count; return `<div class="px-counts" data-f="counts">${['missing', 'attention', 'waiting', 'na'].map((k) => `<span class="px-pill px-pill--${k === 'missing' || k === 'attention' ? 'warn' : k === 'na' ? 'neutral' : 'info'}" data-count="${k}">${esc(c[k])}: ${n[k]}</span>`).join('')}</div>`; };
  const mixedNote = (p) => isMixed(p) ? `<div class="px-notice px-notice--warn" data-f="mixed" role="note"><strong>${esc(t().s.mixedYes)}</strong><br>${esc(fmt(t().s.mixedYesText, { types: typesOf(p).join(' + ') }))}</div>` : '';

  /* ---- role views ---- */
  function workerView(p) {
    const c = t(), w = c.w;
    const need = p.requirements.filter((r) => ['missing', 'stale', 'revision', 'rejected', 'more'].includes(derive(p, r).status));
    const form = (pp, r, st) => {
      if (st.status === 'na') return '';
      return `<details data-det="${r.id}"><summary>${esc(w.record)}</summary><div class="px-form">
        <label>${esc(c.ref)}<input type="text" id="ref-${r.id}" autocomplete="off" maxlength="60"></label>
        <label>${esc(w.resultType)}<select id="res-${r.id}"><option value="recorded">${esc(w.resRecorded)}</option><option value="adverse">${esc(w.resAdverse)}</option></select></label>
        <label>${esc(c.note)}<textarea id="note-${r.id}" maxlength="300"></textarea></label>
        <div><button class="px-btn px-btn--primary" type="button" data-act="rec-evidence" data-req="${r.id}">${esc(c.record)}</button></div></div></details>`;
    };
    return `<section class="px-panel" aria-labelledby="h-w"><h2 id="h-w">${esc(w.head)}</h2><p class="px-soft">${esc(w.sub)}</p>${countRow(p)}
      <h3>${esc(w.missingHead)}</h3>${need.length ? `<ul data-f="needed">${need.map((r) => `<li data-need="${r.id}">${esc(c.reqs[r.id])} · ${esc(c.st[derive(p, r).status])}</li>`).join('')}</ul>` : `<p data-f="needed-none">${esc(w.allClear)}</p>`}</section>
      ${mixedNote(p)}
      <section class="px-panel" aria-labelledby="h-wr"><h2 id="h-wr">${esc(w.report)}</h2><p class="px-soft">${esc(w.reportHelp)}</p>
        <div class="px-row"><label for="chg-event">${esc(w.event)}</label><select id="chg-event"><option value="substituted">${esc(c.events.substituted)}</option><option value="isolation">${esc(c.events.isolation)}</option></select>
        <button class="px-btn" type="button" data-act="report-change">${esc(w.reportBtn)}</button></div></section>
      <ul class="px-reqs">${p.requirements.map((r) => card(p, r, form)).join('')}</ul>`;
  }
  function supervisorView(p) {
    const c = t(), s = c.s;
    const taskRows = p.tasks.map((tk) => `<li class="px-req" data-task="${tk.id}"><h3>${esc(s.taskLabel)} ${tk.id.slice(1)}: ${esc(s.taskDesc[tk.id] || '')}</h3>
      <fieldset class="px-tags"><legend class="px-small px-soft">${esc(s.taskTypes)}</legend>${D.WT.map((w) => `<label><input type="checkbox" data-act="toggle-type" data-task="${tk.id}" data-wt="${w}" ${tk.types.includes(w) ? 'checked' : ''}> ${w}</label>`).join('')}</fieldset></li>`).join('');
    const form = (pp, r) => `<details data-det="${r.id}"><summary>${esc(s.save)}</summary><div class="px-form">
      <label>${esc(c.appl)}<select id="appl-${r.id}">${['applicable', 'not_applicable', 'undecided'].map((v) => `<option value="${v}" ${r.applicability.state === v ? 'selected' : ''}>${esc(c.applVals[v])}</option>`).join('')}</select></label>
      <label>${esc(c.rationale)}<textarea id="rat-${r.id}" maxlength="300"></textarea></label>
      <div><button class="px-btn px-btn--primary" type="button" data-act="save-appl" data-req="${r.id}">${esc(s.save)}</button></div></div></details>`;
    return `<section class="px-panel" aria-labelledby="h-s"><h2 id="h-s">${esc(s.head)}</h2><p class="px-soft">${esc(s.sub)}</p>
      <h3>${esc(s.tasks)}</h3><ul class="px-reqs">${taskRows}</ul>
      ${isMixed(p) ? mixedNote(p) : `<p class="px-notice" data-f="mixed-none">${esc(s.mixedNo)}</p>`}</section>
      <section class="px-panel" aria-labelledby="h-sr"><h2 id="h-sr">${esc(s.revHead)}</h2><p data-f="rev">${esc(fmt(s.revText, { rev: p.rev }))}</p>
        <button class="px-btn" type="button" data-act="new-revision" ${p.rev >= MAX_REV ? 'aria-disabled="true"' : ''}>${esc(s.revBtn)}</button></section>
      <section aria-labelledby="h-sa"><h2 id="h-sa">${esc(s.applHead)}</h2>${countRow(p)}<ul class="px-reqs">${p.requirements.map((r) => card(p, r, form)).join('')}</ul></section>`;
  }
  function safetyView(p) {
    const c = t(), v = c.v;
    const who = `<section class="px-panel" aria-labelledby="h-vw"><h2 id="h-vw">${esc(v.who)}</h2>
      <label class="px-row"><span class="px-soft">${esc(v.who)}</span><select id="verifier" data-act="set-verifier"><option value="S1" ${p.verifier === 'S1' ? 'selected' : ''}>${esc(v.s1)}</option><option value="S2" ${p.verifier === 'S2' ? 'selected' : ''}>${esc(v.s2)}</option></select></label>
      <p class="px-small px-soft">${esc(v.whoNote)} ${unset()}</p></section>`;
    const form = (pp, r, st) => {
      if (st.status === 'na') return `<p class="px-notice">${esc(v.naReview)}</p>`;
      if (!r.evidence) return `<p class="px-soft">${esc(v.noEvidence)}</p>`;
      const warn = r.evidence.rev !== p.rev ? `<p class="px-notice px-notice--warn">${esc(fmt(v.revWarn, { er: r.evidence.rev, pr: p.rev }))}</p>` : '';
      return `${warn}<details data-det="${r.id}"><summary>${esc(v.head)}</summary><div class="px-form">
        <label>${esc(c.note)}<textarea id="dnote-${r.id}" maxlength="300"></textarea></label>
        <div class="px-row"><button class="px-btn px-btn--primary" type="button" data-act="decide" data-dec="verified" data-req="${r.id}">${esc(v.verify)}</button>
        <button class="px-btn px-btn--danger" type="button" data-act="decide" data-dec="rejected" data-req="${r.id}">${esc(v.reject)}</button>
        <button class="px-btn" type="button" data-act="decide" data-dec="more" data-req="${r.id}">${esc(v.more)}</button></div></div></details>`;
    };
    return `<section class="px-panel" aria-labelledby="h-v"><h2 id="h-v">${esc(v.head)}</h2><p class="px-soft">${esc(v.sub)}</p>${countRow(p)}</section>${who}${mixedNote(p)}
      <ul class="px-reqs">${p.requirements.map((r) => card(p, r, form)).join('')}</ul>`;
  }
  function adminView(p) {
    const c = t(), a = c.a;
    const topicRows = D.TOPICS.map((tp) => {
      const hits = [];
      state.cases.forEach((cs) => {
        if (tp === 'composition') { if (isMixed(cs)) hits.push({ cs, reqs: [] }); return; }
        if (tp === 'checkpoint') return;
        const rs = cs.requirements.filter((r) => topicsFor(cs, r, derive(cs, r)).includes(tp)).map((r) => r.id);
        if (rs.length) hits.push({ cs, reqs: rs });
      });
      const aff = tp === 'checkpoint' ? `<span data-topic-all="1">${esc(a.checkpointNote)}</span>` : hits.length ? `<ul class="px-log">${hits.map((h) => `<li data-topic="${tp}" data-case="${h.cs.id}" data-reqs="${h.reqs.join(',')}"><bdi dir="ltr">${esc(h.cs.permit)}</bdi>${h.reqs.length ? ': ' + h.reqs.map((x) => ltr(x)).join(', ') : ''} <button class="px-btn" type="button" data-act="goto" data-case="${h.cs.id}">${esc(a.open)}</button></li>`).join('')}</ul>` : `<span class="px-soft">${esc(a.none)}</span>`;
      return `<tr data-topic-row="${tp}" data-hits="${hits.length}"><th scope="row">${esc(c.topics[tp])}</th><td>${unset()}</td><td>${aff}</td></tr>`;
    }).join('');
    const overview = state.cases.map((cs) => {
      const sts = cs.requirements.map((r) => derive(cs, r).status);
      return `<tr data-overview="${cs.id}"><th scope="row"><bdi dir="ltr">${esc(cs.permit)}</bdi><br><span class="px-small px-soft">${esc(c.cases[cs.id])}</span></th><td>${isMixed(cs) ? esc(typesOf(cs).join(' + ')) : 'ELEC'}</td><td>${ltr('R' + cs.rev)}</td><td>${[...new Set(sts)].map((s) => `${pill(s)} ×${sts.filter((x) => x === s).length}`).join(' ')}</td></tr>`;
    }).join('');
    const selReqs = `<ul class="px-reqs">${p.requirements.map((r) => { const st = derive(p, r); const tps = topicsFor(p, r, st);
      return `<li class="px-req" data-req="${r.id}" data-status="${st.status}" data-case="${p.id}"><header><h3>${esc(c.reqs[r.id])}</h3>${pill(st.status)}</header>
        <p class="px-small px-soft">${tps.length ? tps.map((tp) => esc(c.topics[tp])).join(' · ') : esc(a.none)}</p></li>`; }).join('')}</ul>`;
    return `<section class="px-panel" aria-labelledby="h-a"><h2 id="h-a">${esc(a.head)}</h2><p class="px-soft">${esc(a.sub)}</p>${mixedNote(p)}
      <h3>${esc(a.rows)}: <bdi dir="ltr">${esc(p.permit)}</bdi></h3>${countRow(p)}${selReqs}</section>
      <section class="px-panel" aria-labelledby="h-at"><h2 id="h-at">${esc(a.topic)}</h2><div class="px-tablewrap"><table data-f="topics"><thead><tr><th scope="col">${esc(a.question)}</th><th scope="col">${esc(a.value)}</th><th scope="col">${esc(a.affected)}</th></tr></thead><tbody>${topicRows}</tbody></table></div></section>
      <section class="px-panel" aria-labelledby="h-ao"><h2 id="h-ao">${esc(a.overview)}</h2><div class="px-tablewrap"><table><thead><tr><th scope="col">${esc(a.permits)}</th><th scope="col">Work types</th><th scope="col">${esc(c.revision)}</th><th scope="col">${esc(a.states)}</th></tr></thead><tbody>${overview}</tbody></table></div></section>`;
  }
  function logPanel() {
    const c = t();
    const rows = (state.role === 'admin' ? state.log : state.log.filter((l) => l.caseId === state.caseId));
    return `<section class="px-panel" aria-labelledby="h-log"><h2 id="h-log">${esc(c.log)}</h2><p class="px-small px-soft">${esc(c.logNote)}</p>
      ${rows.length ? `<ol class="px-log" data-f="log">${rows.map((l) => `<li data-kind="${l.kind}"><strong>${esc(l.kind === 'blocked' ? c.logBlocked : c.logRecorded)}</strong>: ${esc(c.actions[l.action])} · ${esc(c.roles[l.role])} · <bdi dir="ltr">${esc(l.permit)}</bdi> · ${ltr(l.at)}${l.detail ? ' · ' + esc(l.detail) : ''} <span class="px-stamp">PROTOTYPE</span></li>`).join('')}</ol>` : `<p data-f="log-empty">${esc(c.logEmpty)}</p>`}</section>`;
  }

  /* ---- shell ---- */
  function render() {
    const c = t(), p = cur();
    const root = document.documentElement;
    root.lang = state.lang; root.dir = state.lang === 'ar' ? 'rtl' : 'ltr'; root.dataset.theme = state.theme;
    document.getElementById('banner').innerHTML = `<strong>${esc(c.banner)}</strong><span>${esc(c.bannerText)}</span>`;
    const view = { worker: workerView, supervisor: supervisorView, safety: safetyView, admin: adminView }[state.role](p);
    document.getElementById('app').innerHTML = `
      <header class="px-head"><div><h1>${esc(c.title)}</h1><p class="px-soft">${esc(c.subtitle)}</p>${state.lang === 'ar' ? `<p class="px-small"><span class="px-stamp" data-f="ar-unreviewed">${esc(c.arUnreviewed)}</span></p>` : ''}</div>
        <div class="px-tools" role="group" aria-label="${esc(c.lang)}">
          <button class="px-btn" type="button" data-act="lang" data-lang="en" aria-pressed="${state.lang === 'en'}" lang="en">English</button>
          <button class="px-btn" type="button" data-act="lang" data-lang="ar" aria-pressed="${state.lang === 'ar'}" lang="ar">العربية</button>
          <button class="px-btn" type="button" data-act="theme" aria-pressed="${state.theme === 'dark'}">${esc(c.theme)}: ${esc(state.theme === 'dark' ? c.themeDark : c.themeLight)}</button>
          <button class="px-btn" type="button" data-act="reset">${esc(c.reset)}</button></div></header>
      <nav class="px-tabs" aria-label="${esc(c.role)}">${ROLES.map((r) => `<button class="px-tab" type="button" data-act="role" data-role="${r}" ${state.role === r ? 'aria-current="page"' : ''}>${esc(c.roles[r])}</button>`).join('')}</nav>
      <section class="px-panel" aria-label="${esc(c.permit)}"><div class="px-row"><label for="case-select"><strong>${esc(c.scenario)}</strong></label>
        <select id="case-select" data-act="case">${state.cases.map((x) => `<option value="${x.id}" ${x.id === p.id ? 'selected' : ''}>${esc(x.permit)} · ${esc(c.cases[x.id])}</option>`).join('')}</select></div>
        <p class="px-soft" data-f="case-note">${esc(c.caseNotes[p.id])}</p>
        <dl class="px-permit"><div><dt>${esc(c.permit)}</dt><dd>${ltr(p.permit)} <span class="px-stamp">${esc(c.notRecord)}</span></dd></div><div><dt>${esc(c.revision)}</dt><dd data-f="permit-rev">${ltr('R' + p.rev)}</dd></div><div><dt>${esc(c.asset)}</dt><dd>${ltr(p.asset)}</dd></div></dl></section>
      <div class="px-live" id="live" role="${state.feedbackKind === 'alert' ? 'alert' : 'status'}" aria-live="polite" data-kind="${state.feedbackKind}">${esc(state.feedback)}</div>
      <main id="view" data-role-view="${state.role}">${view}</main>${logPanel()}
      <footer class="px-small px-soft">${esc(c.footer)}</footer>`;
    if (state.focus) { const el = document.querySelector(state.focus); if (el) el.focus(); state.focus = ''; }
    syncHash();
  }
  function syncHash() { try { history.replaceState(null, '', '#' + new URLSearchParams({ role: state.role, case: state.caseId, lang: state.lang, theme: state.theme }).toString()); } catch (e) { /* hash is optional */ } }
  function readHash() {
    const h = new URLSearchParams(location.hash.slice(1));
    if (ROLES.includes(h.get('role'))) state.role = h.get('role');
    if (state.cases.some((x) => x.id === h.get('case'))) state.caseId = h.get('case');
    if (['en', 'ar'].includes(h.get('lang'))) state.lang = h.get('lang');
    if (['light', 'dark'].includes(h.get('theme'))) state.theme = h.get('theme');
  }
  const val = (id) => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };

  /* ---- actions: every one changes only the in-memory prototype state ---- */
  const A = {
    lang(el) { state.lang = el.dataset.lang; say(''); },
    theme() { state.theme = state.theme === 'dark' ? 'light' : 'dark'; },
    role(el) { state.role = el.dataset.role; say(''); },
    case(el) { state.caseId = el.value; say(''); state.focus = '#case-select'; },
    goto(el) { state.caseId = el.dataset.case; state.role = 'safety'; say(''); },
    reset() { state.cases = clone(D.cases); state.log = []; say(t().resetDone); },
    'set-verifier'(el) { cur().verifier = el.value; say(''); state.focus = '#verifier'; },
    'rec-evidence'(el) {
      const p = cur(), r = p.requirements.find((x) => x.id === el.dataset.req), id = r.id;
      const ref = val('ref-' + id);
      if (!ref) { say(t().w.needRef, 'alert'); state.focus = '#live'; return; }
      const old = r.evidence;
      r.evidence = { v: old ? old.v + 1 : 1, rev: p.rev, ref, result: val('res-' + id), actor: 'Synthetic Worker WRK-1', at: now(), note: val('note-' + id) };
      logAdd('recorded', 'evidence', id + ' ' + (r.evidence.result === 'adverse' ? t().resVals.adverse : t().resVals.recorded), 'worker');
      say(t().w.evidenceDone); state.focus = `[data-req="${id}"] summary`;
    },
    'report-change'() {
      const p = cur(), ev = val('chg-event') || 'substituted'; let n = 0;
      p.requirements.forEach((r) => { if (r.evidence && !r.evidence.changed) { r.evidence.changed = { event: ev, at: now(), actor: 'Synthetic Worker WRK-1' }; n++; } });
      logAdd('recorded', 'change', t().events[ev] + ' (' + n + ')', 'worker'); say(t().w.reportDone);
    },
    'toggle-type'(el) {
      const p = cur(), tk = p.tasks.find((x) => x.id === el.dataset.task), w = el.dataset.wt;
      const next = el.checked ? [...new Set([...tk.types, w])] : tk.types.filter((x) => x !== w);
      const hasElec = p.tasks.some((x) => (x === tk ? next : x.types).includes('ELEC'));
      if (!next.length || !hasElec) { say(t().s.typeNoElec, 'alert'); state.focus = `[data-task="${tk.id}"] [data-wt="${w}"]`; return; }
      tk.types = next; logAdd('recorded', 'tags', tk.id + ': ' + next.join('+'), 'supervisor'); say('');
      state.focus = `[data-task="${tk.id}"] [data-wt="${w}"]`;
    },
    'new-revision'() {
      const p = cur();
      if (p.rev >= MAX_REV) { say(t().s.revMax, 'alert'); return; }
      p.rev += 1; logAdd('recorded', 'revision', 'R' + p.rev, 'supervisor'); say(fmt(t().s.revDone, { rev: p.rev }));
    },
    'save-appl'(el) {
      const p = cur(), r = p.requirements.find((x) => x.id === el.dataset.req), id = r.id, v = val('appl-' + id), rat = val('rat-' + id);
      if (v === 'not_applicable' && !rat) { say(t().s.needRationale, 'alert'); state.focus = '#live'; return; }
      r.applicability = { state: v, actor: v === 'undecided' ? '' : 'Synthetic Supervisor SUP-1', at: v === 'undecided' ? '' : now(), rationale: rat };
      logAdd('recorded', 'applicability', id + ' ' + t().applVals[v], 'supervisor'); say(t().s.applDone);
    },
    decide(el) {
      const p = cur(), r = p.requirements.find((x) => x.id === el.dataset.req), id = r.id, dec = el.dataset.dec, note = val('dnote-' + id);
      if (p.verifier !== 'S1') {
        p.blocked = [...new Set([...(p.blocked || []), id])];
        logAdd('blocked', 'blocked', id + ' ' + t().decVals[dec], 'safety'); say(t().v.blocked, 'alert'); state.focus = '#live'; return;
      }
      if (dec !== 'verified' && !note) { say(t().v.needNote, 'alert'); state.focus = '#live'; return; }
      r.decision = { state: dec, actor: 'Synthetic Safety Officer S-1', at: now(), rev: r.evidence.rev, evV: r.evidence.v, note };
      logAdd('recorded', 'decision', id + ' ' + t().decVals[dec], 'safety'); say(t().v.done);
    }
  };
  document.addEventListener('click', (e) => { const el = e.target.closest('button[data-act]'); if (el && A[el.dataset.act]) { A[el.dataset.act](el); render(); } });
  document.addEventListener('change', (e) => { const el = e.target.closest('select[data-act],input[data-act]'); if (el && A[el.dataset.act]) { A[el.dataset.act](el); render(); } });
  window.addEventListener('hashchange', () => { readHash(); render(); });
  readHash(); render();
  window.PX_TEST = { derive: (cid, rid) => { const p = state.cases.find((x) => x.id === cid); return derive(p, p.requirements.find((r) => r.id === rid)); }, state };
})();
