/* Reports and CSV export for the company Admin (/api/admin/reports) and the platform owner (/api/owner/reports).
 * The server decides who may read what and applies every filter; this page only asks and shows. Text is always written with textContent. English LTR and Arabic RTL. */
(function (root) {
  'use strict';
  if (root.SafePermitReports) return;
  const doc = root.document;
  const server = /(?:^|;\s*)safepermit_mode=server/.test(doc.cookie || '');
  const arabic = () => doc.documentElement.lang === 'ar';
  const pick = (en, ar) => (arabic() ? ar : en);
  const E = (tag, text, cls) => { const n = doc.createElement(tag); if (text !== undefined) n.textContent = text; if (cls) n.className = cls; return n; };

  const TITLES = {
    permits: ['Permit status and lifecycle', 'حالة التصاريح ودورة حياتها', 'Every permit with its status and key times.', 'كل تصريح مع حالته وأوقاته الرئيسية.'],
    approvals: ['Approval and rejection trends', 'اتجاهات الموافقة والرفض', 'Decisions per month and review step.', 'القرارات حسب الشهر ومرحلة المراجعة.'],
    tasks: ['Task completion and overdue tasks', 'إنجاز المهام والمهام المتأخرة', 'Tasks with their permits and whether they are completed, open or overdue.', 'المهام وتصاريحها وهل هي مكتملة أو مفتوحة أو متأخرة.'],
    incidents: ['Safety incidents', 'حوادث السلامة', 'Incidents with the count of their corrective actions.', 'الحوادث مع عدد الإجراءات التصحيحية لكل حادث.'],
    'corrective-actions': ['Corrective actions', 'الإجراءات التصحيحية', 'Actions with due dates and whether they are overdue.', 'الإجراءات مع مواعيد الاستحقاق وهل تأخرت.'],
    risks: ['Risk assessments and hazards', 'تقييمات المخاطر والأخطار', 'Hazards of permits with initial and residual risk.', 'أخطار التصاريح مع المخاطر الأولية والمتبقية.'],
    'stop-work': ['Stop-work events', 'أحداث إيقاف العمل', 'Work stoppages and how they were closed.', 'حالات إيقاف العمل وكيف أُغلقت.'],
    sites: ['Site statistics', 'إحصاءات المواقع', 'Operational counts per site.', 'أعداد تشغيلية لكل موقع.'],
    audit: ['Audit trail', 'سجل التدقيق', 'Who did what and when (no stored values, no addresses).', 'من فعل ماذا ومتى (بلا قيم مخزنة وبلا عناوين).'],
    agreements: ['Customer agreements', 'اتفاقات العملاء', 'Agreements with customer, period, size and value.', 'الاتفاقات مع العميل والمدة والحجم والقيمة.'],
    invoices: ['Invoices', 'الفواتير', 'Invoice records with status and due dates. These are records, not tax invoices.', 'سجلات الفواتير مع الحالة والاستحقاق. هي سجلات وليست فواتير ضريبية.'],
    payments: ['Payment records', 'سجلات الدفع', 'Payments recorded or confirmed online.', 'المدفوعات الموثّقة أو المؤكدة إلكترونيًا.'],
    outstanding: ['Outstanding invoices', 'الفواتير المستحقة', 'Issued, unpaid invoices and how late they are.', 'فواتير صادرة غير مدفوعة ومدى تأخرها.'],
    activity: ['Commercial activity', 'النشاط التجاري', 'The commercial audit trail.', 'سجل التدقيق التجاري.'],
  };
  const COLUMNS = {
    number: ['Number', 'الرقم'], title: ['Title', 'العنوان'], type: ['Type', 'النوع'], site: ['Site', 'الموقع'], area: ['Area', 'المنطقة'], status: ['Status', 'الحالة'],
    requestedBy: ['Requested by', 'مقدّم الطلب'], supervisor: ['Supervisor', 'المشرف'], plannedStart: ['Planned start', 'البدء المخطط'], plannedEnd: ['Planned end', 'الانتهاء المخطط'],
    submittedAt: ['Submitted', 'وقت التقديم'], approvedAt: ['Approved', 'وقت الاعتماد'], activatedAt: ['Activated', 'وقت التفعيل'], closedAt: ['Closed', 'وقت الإغلاق'], reviewCycle: ['Review cycle', 'دورة المراجعة'],
    period: ['Period', 'الفترة'], step: ['Step', 'المرحلة'], approved: ['Approved', 'معتمد'], returned: ['Returned', 'مُعاد'], rejected: ['Rejected', 'مرفوض'],
    stage: ['Stage', 'المرحلة'], workers: ['Workers', 'العمال'], permits: ['Permits', 'التصاريح'], closedPermits: ['Closed permits', 'تصاريح مغلقة'], state: ['State', 'الوضع'],
    severity: ['Severity', 'الخطورة'], investigationStatus: ['Investigation', 'التحقيق'], occurredAt: ['Occurred', 'وقت الحدوث'], reportedBy: ['Reported by', 'أبلغ عنه'],
    correctiveActions: ['Corrective actions', 'الإجراءات التصحيحية'], openActions: ['Open actions', 'إجراءات مفتوحة'], summary: ['Action', 'الإجراء'], incident: ['Incident', 'الحادث'],
    dueDate: ['Due date', 'تاريخ الاستحقاق'], responsiblePerson: ['Responsible', 'المسؤول'], completedAt: ['Completed', 'وقت الإنجاز'], overdue: ['Overdue', 'متأخر'],
    permit: ['Permit', 'التصريح'], hazard: ['Hazard', 'الخطر'], likelihood: ['Likelihood', 'الاحتمال'], riskScore: ['Risk score', 'درجة الخطورة'], riskLevel: ['Risk level', 'مستوى الخطورة'],
    residualScore: ['Residual score', 'الدرجة المتبقية'], residualLevel: ['Residual level', 'المستوى المتبقي'], reviewStatus: ['Review', 'المراجعة'], source: ['Source', 'المصدر'], controls: ['Controls', 'الضوابط'],
    reportedAt: ['Reported', 'وقت الإبلاغ'], unsafeCondition: ['Unsafe condition', 'الحالة غير الآمنة'], activePermits: ['Active', 'نشطة'], pendingReview: ['Awaiting review', 'بانتظار المراجعة'],
    stoppedPermits: ['Stopped', 'موقوفة'], tasks: ['Tasks', 'المهام'], overdueTasks: ['Overdue tasks', 'مهام متأخرة'], incidents: ['Incidents', 'الحوادث'], openCorrectiveActions: ['Open corrective actions', 'إجراءات تصحيحية مفتوحة'],
    at: ['Time', 'الوقت'], action: ['Action', 'الإجراء'], actor: ['By', 'بواسطة'], entityType: ['Record type', 'نوع السجل'], entityId: ['Record', 'السجل'],
    customer: ['Customer', 'العميل'], startDate: ['Start', 'البدء'], endDate: ['End', 'الانتهاء'], sites: ['Sites', 'المواقع'], users: ['Users', 'المستخدمون'], currency: ['Currency', 'العملة'], amount: ['Amount', 'المبلغ'],
    issuedAt: ['Issued', 'تاريخ الإصدار'], daysOverdue: ['Days overdue', 'أيام التأخير'], invoice: ['Invoice', 'الفاتورة'], method: ['Method', 'الطريقة'], paidDate: ['Paid on', 'تاريخ الدفع'], reference: ['Reference', 'المرجع'],
    note: ['Note', 'ملاحظة'], entityIdActivity: ['Record', 'السجل'],
  };
  const FILTER_LABELS = { status: ['Status', 'الحالة'], siteId: ['Site', 'الموقع'], from: ['From date', 'من تاريخ'], to: ['To date', 'إلى تاريخ'], userId: ['Person', 'الشخص'], action: ['Action code', 'رمز الإجراء'] };
  const STATUS_OPTIONS = {
    permits: root.SafePermitStatusDisplay.codes,
    tasks: ['open', 'completed', 'overdue'], risks: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'], agreements: ['pending-payment', 'paid-awaiting-setup', 'active'], invoices: ['issued', 'paid'],
  };
  const STATES = {
    loading: ['Loading the report…', 'جارٍ تحميل التقرير…'], empty: ['No records match these filters.', 'لا توجد سجلات تطابق هذه الفلاتر.'],
    error: ['The report could not be loaded. Nothing was changed. Check the connection and try again.', 'تعذّر تحميل التقرير. لم يتغير أي شيء. تحقّق من الاتصال وحاول مجددًا.'],
    denied: ['Your account cannot open these reports.', 'لا يستطيع حسابك فتح هذه التقارير.'], offline: ['Reports are available when the server is connected. This browser-only preview has no report data.', 'التقارير متاحة عند الاتصال بالخادم. هذه المعاينة المحلية لا تحتوي بيانات تقارير.'],
    tooLarge: ['This export is too large. Narrow the filters (dates, site, status) and try again.', 'هذا التصدير كبير جدًا. ضيّق الفلاتر (التاريخ أو الموقع أو الحالة) وحاول مجددًا.'],
    badFilter: ['A filter is not valid. Check the dates and the site.', 'أحد الفلاتر غير صالح. تحقّق من التواريخ والموقع.'],
    exported: ['The CSV file was downloaded. The export is recorded in the audit trail.', 'تم تنزيل ملف CSV. تم تسجيل التصدير في سجل التدقيق.'],
  };
  const say = key => pick(STATES[key][0], STATES[key][1]);

  function mount(options) {
    const host = options.host, scope = options.scope;
    const base = new URL('../../api/' + (scope === 'owner' ? 'owner' : 'admin') + '/reports', options.apiBase || root.location.href).href;
    host.replaceChildren();
    if (!server) { const p = E('p', say('offline'), 'sp-report__state'); p.setAttribute('role', 'status'); host.append(p); return; }
    const params = new URL(root.location.href).searchParams;
    const state = { catalog: [], id: params.get('report') || '', filters: { status: params.get('status') || '', siteId: params.get('siteId') || '', from: params.get('from') || '', to: params.get('to') || '', userId: params.get('userId') || '', action: params.get('action') || '' }, page: Math.max(1, Number(params.get('page')) || 1), pageSize: [25, 50, 100].includes(Number(params.get('pageSize'))) ? Number(params.get('pageSize')) : 25, sites: [], users: [], report: null, busy: false };
    const layout = E('div', undefined, 'sp-report'), nav = E('nav', undefined, 'sp-report__nav'), main = E('section', undefined, 'sp-report__main');
    nav.setAttribute('aria-label', pick('Reports', 'التقارير'));
    layout.append(nav, main); host.append(layout);

    const query = (extra = {}) => {
      const q = new URLSearchParams();
      for (const [k, v] of Object.entries(state.filters)) if (v) q.set(k, v);
      for (const [k, v] of Object.entries(extra)) q.set(k, String(v));
      return q.toString();
    };
    const info = () => state.catalog.find(r => r.id === state.id);
    const titleOf = id => (TITLES[id] ? pick(TITLES[id][0], TITLES[id][1]) : id);
    const descOf = id => (TITLES[id] ? pick(TITLES[id][2], TITLES[id][3]) : '');
    const labelOf = c => (COLUMNS[c.key] ? pick(COLUMNS[c.key][0], COLUMNS[c.key][1]) : c.label);

    async function get(path) {
      const response = await root.fetch(base + path, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
      if (response.status === 401 || response.status === 403) { const e = new Error('denied'); e.denied = true; throw e; }
      let data = null; try { data = await response.json(); } catch (_) { /* none */ }
      if (!response.ok) { const e = new Error((data && data.code) || 'ERROR'); e.code = data && data.code; throw e; }
      return data;
    }

    function cell(value, type) {
      if (value === null || value === undefined || value === '') return '—';
      if (type === 'bool') return value ? pick('Yes', 'نعم') : pick('No', 'لا');
      if (type === 'datetime') { const d = new Date(value); return Number.isNaN(d.getTime()) ? String(value) : new Intl.DateTimeFormat(arabic() ? 'ar-JO' : 'en', { dateStyle: 'medium', timeStyle: 'short' }).format(d); }
      if (type === 'date') { const d = new Date(value + 'T00:00:00Z'); return Number.isNaN(d.getTime()) ? String(value) : new Intl.DateTimeFormat(arabic() ? 'ar-JO' : 'en', { dateStyle: 'medium', timeZone: 'UTC' }).format(d); }
      if (type === 'number') return new Intl.NumberFormat(arabic() ? 'ar-JO' : 'en', { maximumFractionDigits: 3 }).format(value);
      return String(value);
    }

    function field(key) {
      const wrap = E('div', undefined, 'sp-report__field'), id = 'rf-' + key;
      const label = E('label', pick(FILTER_LABELS[key][0], FILTER_LABELS[key][1])); label.htmlFor = id;
      let input;
      if (key === 'from' || key === 'to') { input = E('input'); input.type = 'date'; }
      else if (key === 'status' && STATUS_OPTIONS[state.id]) {
        input = E('select'); input.append(new Option(pick('All', 'الكل'), ''));
        const values = [...STATUS_OPTIONS[state.id]];
        if (state.filters.status && !values.includes(state.filters.status)) values.push(state.filters.status);
        for (const v of values) input.append(new Option(state.id === 'permits' ? root.SafePermitStatusDisplay.label(v) : v.replace(/_/g, ' ').toLowerCase(), v));
      }
      else if (key === 'siteId') { input = E('select'); input.append(new Option(pick('All sites', 'كل المواقع'), '')); for (const s of state.sites) input.append(new Option(s.name, s.id)); }
      else if (key === 'userId' && state.users.length) { input = E('select'); input.append(new Option(pick('Anyone', 'أي شخص'), '')); for (const u of state.users) input.append(new Option(u.fullName || u.name, u.id)); }
      else { input = E('input'); input.type = 'text'; input.maxLength = 80; input.autocomplete = 'off'; }
      input.id = id; input.name = key; input.value = state.filters[key] || '';
      wrap.append(label, input); return wrap;
    }

    function renderNav() {
      nav.replaceChildren(); const list = E('ul');
      for (const r of state.catalog) {
        const li = E('li'), b = E('button', titleOf(r.id)); b.type = 'button'; b.dataset.report = r.id; if (r.id === state.id) b.setAttribute('aria-current', 'page');
        b.addEventListener('click', () => { if (r.id === state.id || state.busy) return; state.id = r.id; state.page = 1; state.filters = { status: '', siteId: state.filters.siteId, from: state.filters.from, to: state.filters.to, userId: '', action: '' }; sync(); renderAll(); load(); });
        li.append(b); list.append(li);
      }
      nav.append(list);
    }

    function sync() {
      const q = new URLSearchParams(query({ report: state.id, page: state.page, pageSize: state.pageSize }));
      try { root.history.replaceState(null, '', root.location.pathname + '?' + q.toString()); } catch (_) { /* address bar not updatable */ }
    }

    let feedback;
    function renderMain() {
      main.replaceChildren(); const r = info(); if (!r) return;
      const head = E('header', undefined, 'sp-report__head'); const h = E('h2', titleOf(r.id)); h.tabIndex = -1; h.id = 'reportTitle'; head.append(h, E('p', descOf(r.id), 'sp-report__desc'));
      const form = E('form', undefined, 'sp-report__filters'); form.noValidate = true; form.setAttribute('aria-label', pick('Report filters', 'فلاتر التقرير'));
      for (const k of r.filters) form.append(field(k));
      const actions = E('div', undefined, 'sp-report__actions');
      const apply = E('button', pick('Apply filters', 'تطبيق الفلاتر'), 'sp-btn sp-btn--primary'); apply.type = 'submit';
      const clear = E('button', pick('Clear', 'مسح'), 'sp-btn sp-btn--secondary'); clear.type = 'button';
      const exportButton = E('button', pick('Export CSV', 'تصدير CSV'), 'sp-btn sp-btn--secondary'); exportButton.type = 'button'; exportButton.id = 'reportExport';
      actions.append(apply, clear, exportButton); form.append(actions);
      form.addEventListener('submit', e => { e.preventDefault(); for (const k of r.filters) state.filters[k] = form.elements[k].value.trim(); state.page = 1; sync(); load(); });
      clear.addEventListener('click', () => { for (const k of r.filters) { state.filters[k] = ''; form.elements[k].value = ''; } state.page = 1; sync(); load(); });
      exportButton.addEventListener('click', () => exportCsv(exportButton));
      feedback = E('p', undefined, 'sp-report__state'); feedback.id = 'reportFeedback'; feedback.setAttribute('role', 'status'); feedback.tabIndex = -1;
      const body = E('div'); body.id = 'reportBody';
      main.append(head, form, feedback, body);
    }
    function renderAll() { renderNav(); renderMain(); }

    function show(kind, text, retry) {
      feedback.dataset.state = kind; feedback.textContent = text; feedback.setAttribute('role', kind === 'error' ? 'alert' : 'status');
      if (retry) { const b = E('button', pick('Try again', 'حاول مجددًا'), 'sp-btn sp-btn--secondary'); b.type = 'button'; b.addEventListener('click', () => load()); feedback.append(' ', b); }
    }

    function table(report) {
      const wrap = E('div', undefined, 'sp-report__table-wrap'); wrap.tabIndex = 0; wrap.setAttribute('role', 'region'); wrap.setAttribute('aria-label', titleOf(report.id) + ' — ' + pick('table', 'جدول'));
      const t = E('table', undefined, 'sp-report__table'), cap = E('caption', titleOf(report.id)); cap.className = 'sp-sr-only';
      const thead = E('thead'), hr = E('tr');
      for (const c of report.columns) { const th = E('th', labelOf(c)); th.scope = 'col'; if (c.type === 'number') th.className = 'is-number'; hr.append(th); }
      thead.append(hr);
      const tbody = E('tbody');
      for (const row of report.rows) { const tr = E('tr'); row.forEach((v, i) => { const c = report.columns[i], value = report.id === 'permits' && c.key === 'status' ? root.SafePermitStatusDisplay.label(v) : cell(v, c.type), td = E('td', value); if (report.id === 'permits' && c.key === 'status') td.className = 'sp-report__permit-status'; if (c.type === 'number') td.className = 'is-number'; if (c.type === 'datetime' || c.type === 'date') td.className = 'is-date'; tr.append(td); }); tbody.append(tr); }
      t.append(cap, thead, tbody); wrap.append(t); return wrap;
    }

    function pager(report) {
      const pages = Math.max(1, Math.ceil(report.total / report.pageSize));
      const bar = E('div', undefined, 'sp-report__pager');
      const count = E('span', pick(`${new Intl.NumberFormat('en').format(report.total)} records · page ${report.page} of ${pages}`, `${new Intl.NumberFormat('ar-JO').format(report.total)} سجل · الصفحة ${new Intl.NumberFormat('ar-JO').format(report.page)} من ${new Intl.NumberFormat('ar-JO').format(pages)}`));
      const size = E('select'); size.setAttribute('aria-label', pick('Rows per page', 'عدد الصفوف في الصفحة')); for (const n of [25, 50, 100]) size.append(new Option(String(n), String(n))); size.value = String(report.pageSize);
      size.addEventListener('change', () => { state.pageSize = Number(size.value); state.page = 1; sync(); load(); });
      const prev = E('button', pick('Previous', 'السابق'), 'sp-btn sp-btn--secondary'), next = E('button', pick('Next', 'التالي'), 'sp-btn sp-btn--secondary');
      prev.type = next.type = 'button'; prev.disabled = report.page <= 1; next.disabled = report.page >= pages;
      prev.addEventListener('click', () => { state.page = report.page - 1; sync(); load(); }); next.addEventListener('click', () => { state.page = report.page + 1; sync(); load(); });
      bar.append(count, size, prev, next); return bar;
    }

    let sequence = 0;
    async function load() {
      const body = doc.getElementById('reportBody'); if (!body) return; const mine = ++sequence;
      state.busy = true; body.setAttribute('aria-busy', 'true'); body.replaceChildren(); show('loading', say('loading'));
      try {
        const report = await get('/' + encodeURIComponent(state.id) + '?' + query({ page: state.page, pageSize: state.pageSize }));
        if (mine !== sequence) return;
        state.report = report; body.replaceChildren();
        if (!report.rows.length) { show('empty', say('empty')); if (report.total > 0 && state.page > 1) { state.page = 1; sync(); load(); } return; }
        show('ready', ''); body.append(table(report), pager(report));
      } catch (e) {
        if (mine !== sequence) return;
        if (e.denied) show('error', say('denied')); else if (e.code === 'SITE_NOT_FOUND' || e.code === 'INVALID_DATE_RANGE' || e.code === 'INVALID_FILTER' || e.code === 'DATE_RANGE_TOO_LARGE') show('error', say('badFilter')); else show('error', say('error'), true);
      } finally { if (mine === sequence) { state.busy = false; body.removeAttribute('aria-busy'); } }
    }

    async function exportCsv(button) {
      button.disabled = true; show('loading', say('loading'));
      try {
        const response = await root.fetch(base + '/' + encodeURIComponent(state.id) + '/export?' + query(), { credentials: 'same-origin' });
        if (response.status === 413) { show('error', say('tooLarge')); return; }
        if (response.status === 401 || response.status === 403) { show('error', say('denied')); return; }
        if (!response.ok) { show('error', response.status === 400 || response.status === 404 ? say('badFilter') : say('error'), true); return; }
        const blob = await response.blob(), name = /filename="?([^";]+)/.exec(response.headers.get('Content-Disposition') || '');
        const url = root.URL.createObjectURL(blob), a = E('a'); a.href = url; a.download = name ? name[1] : 'report.csv'; doc.body.append(a); a.click(); a.remove(); root.setTimeout(() => root.URL.revokeObjectURL(url), 4000);
        show('ready', say('exported'));
      } catch (_) { show('error', say('error'), true); } finally { button.disabled = false; }
    }

    async function start() {
      feedback = E('p', say('loading'), 'sp-report__state'); feedback.setAttribute('role', 'status'); main.append(feedback);
      try {
        state.catalog = await get('');
        if (!state.catalog.some(r => r.id === state.id)) state.id = state.catalog[0].id;
        if (scope === 'admin') {
          try { const response = await root.fetch(new URL('../../api/sites', base).href, { credentials: 'same-origin', headers: { Accept: 'application/json' } }); if (response.ok) state.sites = (await response.json()).map(s => ({ id: s.id, name: s.name })); } catch (_) { /* site filter stays text-less */ }
          try {
            // The users API answers one page at a time (50 by default). Read every page so the person filter never offers only the first accounts.
            const byId = new Map();
            for (let page = 1; page <= 20; page++) {
              const response = await root.fetch(new URL('../../api/admin/users?pageSize=500&page=' + page, base).href, { credentials: 'same-origin', headers: { Accept: 'application/json' } });
              if (!response.ok) { byId.clear(); break; }
              const list = await response.json(), items = Array.isArray(list) ? list : list.items || [];
              items.forEach(u => { if (!byId.has(u.id)) byId.set(u.id, { id: u.id, fullName: u.fullName }); });
              if (Array.isArray(list) || items.length === 0 || byId.size >= list.total) break;
            }
            state.users = [...byId.values()];
          } catch (_) { /* person filter becomes a text box */ }
        }
        renderAll(); load();
      } catch (e) { main.replaceChildren(); const p = E('p', e.denied ? say('denied') : say('error'), 'sp-report__state'); p.setAttribute('role', 'alert'); main.append(p); }
    }
    doc.addEventListener('safepermit:languagechange', () => { if (state.catalog.length) { const keep = { ...state.filters }; renderAll(); state.filters = keep; load(); } });
    if (options.refreshButton) options.refreshButton.addEventListener('click', () => { if (state.catalog.length) load(); });
    start();
  }

  root.SafePermitReports = Object.freeze({ mount });
})(window);
