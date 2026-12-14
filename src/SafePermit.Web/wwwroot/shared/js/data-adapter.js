/* SafePermit demo repository. Never use localStorage to authorize real work. */
(function (root) {
  "use strict";
  const LIST = "safePermitSubmittedPermits";
  const LATEST = "safePermitSubmittedPermit";
  const LEGACY = "safePermitPermits";
  const clone = (x) => JSON.parse(JSON.stringify(x));
  // Same required fields, 1..50 range and schedule order as Basic Info Continue.
  // Drafts deliberately do not call this gate. A server must repeat it in production.
  function validateWorkerCount(value) {
    if (value == null || String(value).trim() === '') return 'Number of workers is required.';
    return ['string','number'].includes(typeof value) && Number.isInteger(Number(value)) && Number(value) >= 1 && Number(value) <= 50
      ? '' : 'Number of workers must be a whole number between 1 and 50.';
  }
  function validateBasicInfo(info) {
    const value = info && typeof info === 'object' && !Array.isArray(info) ? info : {};
    const errors = {};
    for (const [key, label] of Object.entries({permitType:'Permit type',workTitle:'Work title',
      description:'Job description',site:'Site',area:'Area',startDate:'Start date',startTime:'Start time',
      endDate:'End date',endTime:'End time',supervisor:'Supervisor'})) {
      if (typeof value[key] !== 'string' || !value[key].trim()) errors[key] = label + ' is required.';
    }
    const countError = validateWorkerCount(value.workerCount);
    if (countError) errors.workerCount = countError;
    if (!['startDate','startTime','endDate','endTime'].some(key => errors[key])) {
      const validDate = text => {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
        const date = new Date(text + 'T00:00:00Z');
        return Number.isFinite(+date) && date.toISOString().slice(0,10) === text;
      };
      for (const key of ['startDate','endDate']) if (!validDate(value[key])) errors[key] = 'Enter a valid date.';
      for (const key of ['startTime','endTime']) if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value[key])) errors[key] = 'Enter a valid time.';
      if (!Object.keys(errors).some(key => ['startDate','startTime','endDate','endTime'].includes(key)) &&
          new Date(value.endDate+'T'+value.endTime) <= new Date(value.startDate+'T'+value.startTime)) {
        errors.endDate = errors.endTime = 'End date and time must be after the start.';
      }
    }
    return errors;
  }
  function requireBasicInfo(info) {
    const errors = validateBasicInfo(info);
    if (Object.keys(errors).length) {
      const translate = message => root.SafePermitI18n?.translateValue(message) || message;
      const prefix = root.document?.documentElement?.lang === 'ar' ? 'المعلومات الأساسية: ' : 'Basic Info: ';
      const error = Error(prefix + Object.values(errors).map(translate).join(' '));
      error.validationErrors = errors;
      throw error;
    }
  }
  function parse(value, fallback) {
    try { return value == null ? fallback : JSON.parse(value); } catch (_) { return fallback; }
  }
  // No bundled records exist. Never invent
  // metadata for real permits. Backend records must be complete and authoritative.
  const DEMO_FIXTURES = Object.freeze({});
  const missing = v => v == null || String(v).trim() === "" ||
    ["Worker","General Work","Site","Area"].includes(String(v).trim());
  function hydrateDemoPermit(record) {
    if (!record || !Object.prototype.hasOwnProperty.call(DEMO_FIXTURES, String(record.id))) return record;
    const fixture = DEMO_FIXTURES[String(record.id)];
    const merged = clone(record), basic = {...(merged.basicInfo || {})};
    // Archived skeletal records have no trustworthy details. Preserve all
    // meaningful user-supplied fields and only backfill missing demo metadata.
    for (const [key,value] of Object.entries(fixture)) {
      if (key === "basicInfo") continue;
      if (missing(merged[key])) merged[key] = value;
    }
    for (const [key,value] of Object.entries(fixture.basicInfo)) {
      if (missing(basic[key])) basic[key] = value;
    }
    merged.basicInfo = basic;
    // Restore an archived demo assessment only if none exists. Never overwrite
    // submitted assessments or treat a missing score as a valid low risk.
    if (!Array.isArray(merged.riskAssessment?.hazards) || !merged.riskAssessment.hazards.length) {
      merged.riskAssessment = clone(fixture.riskAssessment);
    }
    return merged;
  }
  function readAllPermits(strict = false) {
    const listRaw = root.localStorage.getItem(LIST), latestRaw = root.localStorage.getItem(LATEST);
    const saved = parse(listRaw, []), latest = parse(latestRaw, null);
    if (strict) {
      const validRecord = item => item && typeof item === 'object' && !Array.isArray(item) && item.id != null && String(item.id).trim();
      // Read-only legacy screens may tolerate missing records. Mutations must
      // never turn unreadable canonical bytes into a new, apparently valid list.
      let checkedList, checkedLatest;
      try { checkedList = listRaw === null ? [] : JSON.parse(listRaw); checkedLatest = latestRaw === null ? null : JSON.parse(latestRaw); }
      catch (_) { throw Error('Unverifiable permit storage'); }
      if (!Array.isArray(checkedList) || !checkedList.every(validRecord) || (checkedLatest !== null && !validRecord(checkedLatest)))
        throw Error('Unverifiable permit storage');
    }
    // Keep only one record per permit ID; the submitted collection is canonical.
    const ids = new Set();
    const list = Array.isArray(saved) ? saved.filter(x => {
      if (!x || x.id == null || String(x.id).trim() === "") return false;
      const id = String(x.id);
      if (ids.has(id)) return false;
      ids.add(id);
      return true;
    }) : [];
    if (latest && latest.id != null && String(latest.id).trim() && !ids.has(String(latest.id))) list.unshift(latest);
    return list.map(hydrateDemoPermit).map(clone);
  }
  function readPermits() {
    const items = readAllPermits();
    return root.SafePermitAccountData ? root.SafePermitAccountData.filterPermits(items) : items;
  }
  function getPermit(id) {
    return readPermits().find(x => String(x.id) === String(id)) || null;
  }
  function persist(list, latest) {
    // The previous value is retained if the second write fails.
    const previousList = root.localStorage.getItem(LIST);
    const previousLatest = root.localStorage.getItem(LATEST);
    try {
      root.localStorage.setItem(LIST, JSON.stringify(list));
      if (latest) root.localStorage.setItem(LATEST, JSON.stringify(latest));
    } catch (error) {
      try {
        if (previousList === null) root.localStorage.removeItem(LIST);
        else root.localStorage.setItem(LIST, previousList);
        if (previousLatest === null) root.localStorage.removeItem(LATEST);
        else root.localStorage.setItem(LATEST, previousLatest);
      } catch (_) { /* Storage can become unavailable. */ }
      throw error;
    }
    root.dispatchEvent && root.dispatchEvent(new CustomEvent("safepermit:permits-updated", { detail: { permitId: latest && latest.id } }));
  }
  function savePermit(permit) {
    if (!permit || typeof permit !== "object" || permit.id == null || !String(permit.id).trim()) throw new TypeError("Permit id is required");
    const all = readAllPermits(true);
    const existing = all.find(x => String(x.id) === String(permit.id));
    root.SafePermitAccountData?.assertMutation(existing, permit);
    const list = all.filter(x => String(x.id) !== String(permit.id));
    if (existing && permit.status === 'Active' && existing.status !== 'Active') {
      requireBasicInfo(existing.basicInfo);
      requireBasicInfo({...existing.basicInfo, ...permit.basicInfo});
      const merged = {...existing.basicInfo, ...permit.basicInfo};
      const startsAt = merged.startDate && merged.startTime ? Date.parse(merged.startDate + 'T' + merged.startTime) : NaN;
      if (Number.isFinite(startsAt) && startsAt > Date.now())
        throw new Error('Work is scheduled to start on ' + new Date(startsAt).toLocaleString() + '. Activation is not allowed before then.');
    }
    const saved = clone(hydrateDemoPermit(existing ? {
      ...existing, ...permit,
      basicInfo:{...(existing.basicInfo||{}),...(permit.basicInfo||{})},
      riskAssessment:permit.riskAssessment == null ? existing.riskAssessment : permit.riskAssessment
    } : permit));
    list.unshift(saved);
    persist(list, saved);
    return clone(saved);
  }
  // Creation is deliberately not an upsert. These readers fail closed instead of
  // treating damaged/imported storage as an empty namespace.
  function creationSnapshot() {
    const keys = [LIST, LATEST, LEGACY, 'safePermitAdminLifecycle',
      ...['gates','stopworks','risks','isolations','passports','incidents','actions','conflicts']
        .map(type => 'safepermit:safety-suite:v1:' + type)];
    const raw = new Map(keys.map(key => [key, root.localStorage.getItem(key)]));
    const values = new Map();
    for (const [key, value] of raw) {
      if (value === null) { values.set(key, key === LATEST ? null : key === 'safePermitAdminLifecycle' ? {} : []); continue; }
      let parsed;
      try { parsed = JSON.parse(value); } catch (_) { throw Error('Unverifiable permit storage: ' + key); }
      const object = parsed && typeof parsed === 'object' && !Array.isArray(parsed);
      if (key === LATEST ? parsed !== null && !object : key === 'safePermitAdminLifecycle' ? !object : !Array.isArray(parsed))
        throw Error('Invalid permit storage: ' + key);
      values.set(key, parsed);
    }
    const ids = new Set();
    const identity = value => String(value).trim().toUpperCase();
    // This range belongs to bundled offline/demo references, not new work.
    for (let n = 1000; n <= 1200; n++) ids.add('PTW-' + n);
    for (const record of [...values.get(LIST), ...values.get(LEGACY), values.get(LATEST)].filter(x => x !== null)) {
      if (!record || typeof record !== 'object' || Array.isArray(record) || record.id == null || !String(record.id).trim())
        throw Error('Invalid permit storage record');
      ids.add(identity(record.id));
    }
    Object.keys(values.get('safePermitAdminLifecycle')).forEach(id => ids.add(identity(id)));
    for (const key of keys.slice(4)) for (const record of values.get(key)) {
      if (!record || typeof record !== 'object' || Array.isArray(record)) throw Error('Invalid safety storage record');
      for (const field of ['permitId','otherPermitId']) if (record[field]) ids.add(identity(record[field]));
    }
    const list = values.get(LIST).slice(), seen = new Set();
    for (const record of list) {
      const id = identity(record.id);
      if (seen.has(id)) throw Error('Unverifiable duplicate permit storage');
      seen.add(id);
    }
    const latest = values.get(LATEST);
    if (latest && !seen.has(identity(latest.id))) list.unshift(latest);
    return {raw, ids, list};
  }
  function createPermit(input) {
    if (!input || input.status !== 'Pending Supervisor Review' ||
        ['supervisorDecision','safetyDecision','adminDecision','previousStatusBeforeStop','resumeRequest','resumeReview','stopWorkCaseId'].some(key => input[key] != null) ||
        ['auditTrail','workflowHistory'].some(key => input[key] != null && (!Array.isArray(input[key]) || input[key].length)) ||
        (input.revision != null && input.revision !== 1)) throw Error('New permit requires initial state without inherited evidence');
    input = root.SafePermitAccountData ? root.SafePermitAccountData.preparePermit(input) : input;
    validateSubmission(input);
    const snapshot = creationSnapshot();
    let id = input.id == null ? '' : String(input.id).trim().toUpperCase();
    if (id && !/^PTW-[A-Z0-9-]{1,24}$/.test(id)) throw Error('Invalid new permit ID');
    if (id && snapshot.ids.has(id)) throw Error('Permit ID already exists or is reserved: ' + id);
    if (!id) {
      for (let attempt = 0; attempt < 32; attempt++) {
        const candidate = 'PTW-' + Math.floor(1000 + Math.random() * 9000);
        if (!snapshot.ids.has(candidate)) { id = candidate; break; }
      }
      // Bounded, verified fallback even if randomness repeats a fixture/collision.
      for (let n = 1201; !id && n <= 9999; n++) if (!snapshot.ids.has('PTW-' + n)) id = 'PTW-' + n;
      if (!id) throw Error('No unused permit ID available; creation not saved');
    }
    const saved = clone({...input, id});
    if (saved.safetyChecklist) saved.safetyChecklist.permitId = id;
    // Best-effort stale snapshot check; localStorage has no compare-and-swap.
    for (const [key, raw] of snapshot.raw) if (root.localStorage.getItem(key) !== raw)
      throw Error('Permit storage changed; retry creation after reviewing current records');
    persist([saved, ...snapshot.list], saved);
    return clone(saved);
  }
  function writeOperation(action) {
    // Cooperative same-origin tabs use one lock for repository writes. Legacy
    // synchronous compatibility callers cannot provide an atomic cross-tab guarantee.
    return root.navigator?.locks?.request
      ? root.navigator.locks.request('safepermit:permit-writes', action)
      : Promise.resolve().then(action);
  }
  const actions = Object.freeze({
    supervisor: Object.freeze({approve:"Pending Safety Review", return:"Returned for Correction", reject:"Rejected"}),
    safety: Object.freeze({approve:"Pending Admin Approval", return:"Returned for Correction", reject:"Rejected"}),
    admin: Object.freeze({approve:"Approved", return:"Returned for Correction", reject:"Rejected"})
  });
  const prerequisites = Object.freeze({ supervisor:"Pending Supervisor Review", safety:"Pending Safety Review", admin:"Pending Admin Approval" });
  const fields = Object.freeze({ supervisor:"supervisorDecision", safety:"safetyDecision", admin:"adminDecision" });
  function validateSubmission(input,existing=null) {
    requireBasicInfo(input?.basicInfo);
    // A schedule that is already over can never be approved or activated; refuse it at the door.
    if (endHasPassed({basicInfo: input.basicInfo})) {
      throw Error(root.document?.documentElement?.lang === 'ar'
        ? 'انتهى موعد العمل المحدد. لا يمكن إرسال تصريح لجدول منتهٍ؛ اطلب من المشرف جدولًا حاليًا.'
        : 'The scheduled end time has already passed. A permit cannot be submitted for a schedule that is over; ask your supervisor for a current schedule.');
    }
    root.SafePermitAssignments?.validateBasic(input.basicInfo,{existing});
    const hazards=input.riskAssessment?.hazards;
    if(!Array.isArray(hazards)||!hazards.length||hazards.some(h=>!h||typeof h.hazard!=='string'||!h.hazard.trim()||typeof h.controls!=='string'||!h.controls.trim()||
        !Number.isInteger(Number(h.initialScore))||Number(h.initialScore)<1||Number(h.initialScore)>25||!Number.isInteger(Number(h.residualScore))||Number(h.residualScore)<1||Number(h.residualScore)>25))
      throw Error('Complete the hazard descriptions, controls and initial/residual scores before submitting.');
    for(const h of hazards)for(const prefix of ['initial','residual']) {
      if(h[prefix+'Likelihood']!==undefined||h[prefix+'Severity']!==undefined) {
        const l=Number(h[prefix+'Likelihood']),s=Number(h[prefix+'Severity']);
        if(!Number.isInteger(l)||l<1||l>5||!Number.isInteger(s)||s<1||s>5||l*s!==Number(h[prefix+'Score']))throw Error('Risk scores do not match likelihood and severity. Review Risk Assessment.');
      }
    }
    const checklist=input.safetyChecklist,answers=checklist?.answers;
    if(!checklist||checklist.confirmed!==true||!Array.isArray(answers)||!answers.length||new Set(answers.map(a=>a?.item)).size!==answers.length||
        answers.some(a=>!a||typeof a.item!=='string'||!a.item.trim()||typeof a.required!=='boolean'||
          !(a.required?['yes','na']:['yes','no','na']).includes(String(a.answer||'').toLowerCase())||
          (String(a.answer).toLowerCase()==='no'&&!String(a.comment||'').trim())||
          (a.required&&String(a.answer).toLowerCase()==='na'&&!String(a.comment||'').trim())))
      throw Error('Complete and confirm the Safety Checklist before submitting.');
    if(input.basicInfo.assignmentId) {
      const mandatory=['ppe','isolation','loto','barricade','tools','access','emergency','toolbox'];
      if(answers.length!==10||!['lighting','housekeeping',...mandatory].every(key=>answers.some(a=>a.item===key&&a.required===mandatory.includes(key))))
        throw Error('Review all ten Safety Checklist items for this assignment.');
      if(!root.SafePermitAssignments.evidenceMatches(input.basicInfo,input.riskAssessment,checklist))throw Error('Task details changed or these checks belong to another task. Review and save Risk Assessment and Safety Checklist again.');
    }
    return true;
  }
  function validateTransition(status, role, action) {
    if (!actions[role] || !Object.prototype.hasOwnProperty.call(actions[role], action)) throw new Error("Unsupported workflow action");
    if (status !== prerequisites[role]) throw new Error("Invalid workflow transition: " + status + " for " + role);
    return actions[role][action];
  }
  // Documented DEMO evidence only; a server must authenticate the reviewer.
  function hasApprovalEvidence(permit, role) {
    const stage = {supervisor:['Supervisor','Pending Supervisor Review','Pending Safety Review'],
      safety:['Safety Officer','Pending Safety Review','Pending Admin Approval'],
      admin:['Admin','Pending Admin Approval','Approved']}[role];
    if (!stage || !permit || !permit.id) return false;
    const record = permit[role+'Decision'];
    return !!(record && record.decision === 'approve' && record.permitId === permit.id &&
      record.role === stage[0] && record.previousStatus === stage[1] && record.newStatus === stage[2] &&
      typeof record.reviewer === 'string' && record.reviewer.trim() &&
      typeof record.comment === 'string' && record.comment.trim() &&
      typeof record.reviewedAt === 'string' &&
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(record.reviewedAt) &&
      Number.isFinite(Date.parse(record.reviewedAt)) &&
      // A decision recorded in the future is contradictory evidence (5-minute clock-skew allowance).
      Date.parse(record.reviewedAt) <= Date.now() + 300000 &&
      // Round-trip check rejects impossible dates; pad milliseconds so real timestamps (e.g. .123Z) match.
      new Date(record.reviewedAt).toISOString() ===
        (/\.\d{1,3}Z$/.test(record.reviewedAt)
          ? record.reviewedAt.replace(/\.(\d{1,3})Z$/, (_, ms) => '.' + ms.padEnd(3, '0') + 'Z')
          : record.reviewedAt.replace(/Z$/, '.000Z')));
  }
  // Decisions must follow the workflow order and belong to the current submission cycle.
  function hasCoherentApprovalTrail(permit, roles) {
    if (!permit) return false;
    const order = ['supervisor','safety','admin'].filter(role => roles.includes(role));
    let floor = permit.resubmittedAt == null ? -Infinity : Date.parse(permit.resubmittedAt);
    if (!Number.isFinite(floor) && floor !== -Infinity) return false;
    for (const role of order) {
      if (!hasApprovalEvidence(permit, role)) return false;
      const at = Date.parse(permit[role+'Decision'].reviewedAt);
      if (at < floor) return false;
      floor = at;
    }
    return true;
  }
  function hasCompleteChecklist(permit) {
    const checklist = permit && permit.safetyChecklist;
    return !!(checklist && checklist.permitId === permit.id && checklist.confirmed === true &&
      Array.isArray(checklist.answers) && checklist.answers.length &&
      checklist.answers.every(item => item && typeof item.item === 'string' && item.item.trim() &&
        typeof item.required === 'boolean' &&
        ['yes','no','na'].includes(String(item.answer || '').trim().toLowerCase()) &&
        (!item.required || ['yes','na'].includes(String(item.answer).trim().toLowerCase())) &&
        (String(item.answer).trim().toLowerCase()!=='no' || String(item.comment||'').trim()) &&
        (!item.required || String(item.answer).trim().toLowerCase()!=='na' || String(item.comment||'').trim())));
  }
  // True only when a complete scheduled end exists and is already in the past. Unreadable schedules are
  // rejected separately by validateBasicInfo, so this never treats missing data as "not expired".
  function endHasPassed(permit, now = Date.now()) {
    const basic = permit && permit.basicInfo;
    if (!basic || !basic.endDate || !basic.endTime) return false;
    const end = Date.parse(basic.endDate + 'T' + basic.endTime);
    return Number.isFinite(end) && end <= now;
  }
  function hasAcceptableRisk(permit) {
    const hazards=permit?.riskAssessment?.hazards;
    return !!(Array.isArray(hazards) && hazards.length && hazards.every(h=>
      h && typeof h.hazard==='string' && h.hazard.trim() &&
      typeof h.controls==='string' && h.controls.trim() &&
      Number.isInteger(Number(h.initialScore)) && Number(h.initialScore)>=1 && Number(h.initialScore)<=25 &&
      Number.isInteger(Number(h.residualScore)) && Number(h.residualScore)>=1 &&
      Number(h.residualScore)<10 && (Number(h.residualScore)<Number(h.initialScore) || (Number(h.initialScore)===1 && Number(h.residualScore)===1))));
  }
  function applyDecision(record, role) {
    if (!record || record.permitId == null || !String(record.permitId).trim()) throw new TypeError("Decision permitId is required");
    const current = getPermit(record.permitId);
    if (!current) throw new Error("Permit not found in demo repository");
    const actor=root.SafePermitAccounts?.sessionAccount();
    if(actor&&({Supervisor:'supervisor','Safety Officer':'safety',Admin:'admin'})[actor.role]!==role)throw Error('This account cannot make that review decision.');
    if(actor&&role==='supervisor'&&root.SafePermitAssignments&&!root.SafePermitAssignments.canReview(current,actor))throw Error('This permit is assigned to another supervisor.');
    if(actor&&(record.reviewerAccountId!==String(actor.id)||record.reviewerAccountCreatedAt!==String(actor.createdAt||'legacy')))throw Error('Reviewer identity must match the signed-in account.');
    if (record.decision === 'approve') requireBasicInfo(current.basicInfo);
    const next = validateTransition(current.status, role, record.decision);
    if (record.newStatus && record.newStatus !== next) throw new Error("Decision status does not match workflow");
    const decision = Object.assign({}, record, {previousStatus:current.status, newStatus:next});
    const updated = Object.assign({}, current, {status:next, [fields[role]]:decision});
    savePermit(updated);
    // Backward-compatibility with existing demo readers.
    const legacy = parse(root.localStorage.getItem(LEGACY), null);
    if (Array.isArray(legacy)) {
      const entries = legacy.map(x => x && String(x.id) === String(updated.id) ? updated : x);
      // Legacy sync is best-effort. Canonical workflow updates must not appear to
      // fail after they have been successfully saved.
      try { root.localStorage.setItem(LEGACY, JSON.stringify(entries)); }
      catch (error) { root.console && root.console.warn("Legacy demo cache could not be synchronized", error); }
    }
    return clone(updated);
  }

  // Merge archived demo records with current submitted records. The submitted
  // collection wins whenever an ID exists in more than one legacy key.
  function readKnownPermits() {
    const current = readPermits();
    const archived = parse(root.localStorage.getItem(LEGACY), []);
    const byId = new Map();
    if (Array.isArray(archived)) archived.forEach(item => {
      if (item && item.id != null && String(item.id).trim()) byId.set(String(item.id), hydrateDemoPermit(item));
    });
    current.forEach(item => byId.set(String(item.id), hydrateDemoPermit(item)));
    const items = Array.from(byId.values()).map(clone);
    return root.SafePermitAccountData ? root.SafePermitAccountData.filterPermits(items) : items;
  }
  function listForReview(role) {
    const required = prerequisites[role];
    if (!required) return Promise.reject(new Error("Unknown review role"));
    return repository.listKnownPermits().then(items => items.filter(item => item.status === required));
  }
  const repository = Object.freeze({
    listPermits: () => Promise.resolve().then(() => clone(readPermits())),
    listKnownPermits: () => Promise.resolve().then(readKnownPermits),
    listForReview: role => listForReview(role),
    getPermit: id => Promise.resolve().then(() => { const item=getPermit(id); return item ? clone(item) : null; }),
    createPermit: item => writeOperation(() => createPermit(item)),
    resubmitPermit: item => writeOperation(() => {
      const live = getPermit(item.id);
      if (!live || live.status !== 'Returned for Correction') throw Error('Permit no longer awaits correction');
      validateSubmission(item,live);
      const now = new Date().toISOString();
      // The repository owns the new cycle. Do not trust a stale page snapshot
      // to preserve current audit/history or to discard prior approvals.
      return savePermit({...item, status:'Pending Supervisor Review',
        revision:(Number(live.revision) || 1) + 1,
        submittedAt:live.submittedAt || now, resubmittedAt:now,
        supervisorDecision:null, safetyDecision:null, adminDecision:null,
        auditTrail:Array.isArray(live.auditTrail) ? live.auditTrail : [],
        workflowHistory:[...(Array.isArray(live.workflowHistory) ? live.workflowHistory : []), {
          revision:Number(live.revision) || 1, status:live.status,
          supervisorDecision:live.supervisorDecision || null,
          safetyDecision:live.safetyDecision || null, adminDecision:live.adminDecision || null, archivedAt:now
        }]
      });
    }),
    savePermit: item => writeOperation(() => savePermit(item)),
    applyDecision: (record, role) => writeOperation(async () => {
      if (record?.decision === "approve") {
        const permit=getPermit(record.permitId);
        if (!permit) throw new Error('Canonical permit record is unavailable');
        // The canonical state and the proposed record must agree before a decision is saved.
        const next=validateTransition(permit.status,role,record.decision);
        if (record.previousStatus!==permit.status || record.newStatus!==next ||
            !hasApprovalEvidence({...permit,[fields[role]]:record},role)) {
          throw new Error('Documented, permit-linked reviewer decision evidence is required');
        }
        if (role!=='supervisor' && !hasApprovalEvidence(permit,'supervisor'))
          throw new Error('Documented Supervisor approval is required');
        if (role==='admin' && !hasApprovalEvidence(permit,'safety'))
          throw new Error('Documented Safety approval is required');
        const chain = {supervisor:['supervisor'],safety:['supervisor','safety'],admin:['supervisor','safety','admin']}[role];
        if (!hasCoherentApprovalTrail({...permit,[fields[role]]:record}, chain))
          throw new Error('Approval decisions are out of order or predate the current submission');
        if (!hasCompleteChecklist(permit)) throw new Error('Complete permit-linked checklist is required');
        if (!hasAcceptableRisk(permit)) throw new Error('Complete, acceptable risk assessment is required');
        requireBasicInfo(permit.basicInfo);
        // A review chain on a schedule that already ended is wasted effort and can never reach activation.
        if (endHasPassed(permit)) throw new Error('The permit end time has already passed. Return or reject it instead of approving.');
        if (!root.SafePermitWorkflow || typeof root.SafePermitWorkflow.getReview !== 'function')
          throw new Error('Integrated safety review unavailable; approval blocked');
        const review = await root.SafePermitWorkflow.getReview(record.permitId);
        if (!review || !Array.isArray(review.blockers) || review.blockers.length || review.eligibleForDemoApproval!==true)
          throw new Error('Safety review blocked: ' + (review?.blockers?.join('; ')||'Unverifiable clearance'));
      }
      return applyDecision(record, role);
    })
  });
  // A permit whose scheduled end has passed stops being usable on its own: Approved, Active and Stopped records become Expired.
  // Only stored records are touched (never bundled samples), each re-read inside the write lock so a stale snapshot cannot overwrite a newer state.
  const EXPIRING = ['Approved', 'Active', 'Stopped'];
  async function expireOverdue(now = Date.now()) {
    let changed = 0;
    let ids = [];
    // Diagnostic switch (set 'safepermit:expiry-sweep' to 'off'): lets a test or an investigation hold an overdue permit in its old state.
    try { if (root.localStorage.getItem('safepermit:expiry-sweep') === 'off') return 0; } catch (_) { /* storage unreadable: sweep below fails closed */ }
    try {
      const rows = readAllPermits(true);
      ids = (root.SafePermitAccountData ? root.SafePermitAccountData.filterPermits(rows) : rows)
        .filter(p => p && EXPIRING.includes(p.status) && endHasPassed(p, now)).map(p => String(p.id));
    } catch (_) { return 0; }
    for (const id of ids) {
      try {
        await writeOperation(() => {
          const live = readAllPermits(true).find(p => String(p.id) === id);
          if (!live || !EXPIRING.includes(live.status) || !endHasPassed(live, now)) return;
          const at = new Date(now).toISOString();
          const entry = { type: 'PERMIT_EXPIRED', from: live.status, to: 'Expired', at, system: true,
            endedAt: live.basicInfo.endDate + 'T' + live.basicInfo.endTime };
          savePermit({ ...live, status: 'Expired', previousStatusBeforeExpiry: live.status, expiredAt: at, updatedAt: at,
            auditTrail: [...(Array.isArray(live.auditTrail) ? live.auditTrail : []), entry] });
          changed++;
        });
      } catch (_) { /* Not allowed for this account, or storage busy: the next sweep retries. */ }
    }
    return changed;
  }

  // ---- Server mode (cookie set by the ASP.NET host): permits live in the database (/api/permits). The pages keep the repository API and permit
  // shape they already use; this block translates between that shape and the API. The server owns numbers, scores, review order, who may decide and
  // every status change; nothing here approves or activates anything. Reads come from an in-memory copy of what the server returned (never localStorage).
  function serverBindings() {
    const script = root.document && root.document.currentScript;
    // A page that never uses the signed-in permit list (public QR verification) marks this script data-permit-list="off": the list is then not requested,
    // no read error is raised for it, and it reports as unavailable instead of as an empty list. Everything else about the page is unchanged.
    const listOff = !!script && typeof script.getAttribute === 'function' && script.getAttribute('data-permit-list') === 'off';
    const apiBase = new URL('../../api/', script ? script.src : root.location.href).href;
    const STATUS = {DRAFT:'Draft',PENDING_SUPERVISOR_REVIEW:'Pending Supervisor Review',PENDING_SAFETY_REVIEW:'Pending Safety Review',PENDING_ADMIN_APPROVAL:'Pending Admin Approval',
      APPROVED:'Approved',ACTIVE:'Active',RETURNED_FOR_CORRECTION:'Returned for Correction',REJECTED:'Rejected',STOPPED:'Stopped',EXPIRED:'Expired',CLOSED:'Closed',CANCELLED:'Cancelled'};
    const ROLE = {1:'Supervisor',2:'Safety Officer',3:'Admin'};
    const NEXT = {1:'Pending Safety Review',2:'Pending Admin Approval',3:'Approved'};
    const FIELD = {1:'supervisorDecision',2:'safetyDecision',3:'adminDecision'};
    const PREVIOUS = {1:'Pending Supervisor Review',2:'Pending Safety Review',3:'Pending Admin Approval'};
    const pad = n => String(n).padStart(2, '0');
    const utc = iso => iso ? (/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso + 'Z') : null;
    const parts = iso => { const d = new Date(utc(iso)); return {date:d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate()), time:pad(d.getHours())+':'+pad(d.getMinutes())}; };
    let permits = [], readError = null;
    const byAnyId = new Map();

    function showReadError() {
      const doc = root.document, host = doc.querySelector('main');
      if (!host) return;
      let banner = doc.getElementById('permitReadError');
      if (!readError) { banner?.remove(); return; }
      if (!banner) { banner = doc.createElement('section'); banner.id = 'permitReadError'; banner.className = 'sp-notice'; banner.setAttribute('role', 'alert'); banner.setAttribute('data-i18n-ignore', ''); host.prepend(banner); }
      const ar = doc.documentElement.lang === 'ar', message = doc.createElement('p'), retry = doc.createElement('button');
      message.textContent = ar ? 'تعذّر تحميل حالات التصاريح من الخادم. أعد المحاولة قبل اتخاذ أي إجراء.' : 'Permit statuses could not be loaded from the server. Retry before taking action.';
      retry.type = 'button'; retry.className = 'sp-btn sp-btn--secondary'; retry.textContent = ar ? 'إعادة المحاولة' : 'Retry';
      retry.addEventListener('click', () => refresh(true)); banner.replaceChildren(message, retry);
    }
    if (!listOff) {
      root.document.addEventListener('DOMContentLoaded', showReadError);
      root.document.addEventListener('safepermit:languagechange', showReadError);
    }

    function toLegacy(view) {
      const start = parts(view.plannedStartAt), end = parts(view.plannedEndAt), id = view.permitNumber, account = root.SafePermitAccounts && root.SafePermitAccounts.sessionAccount && root.SafePermitAccounts.sessionAccount();
      const basicInfo = {permitType:view.permitTypeName, permitTypeId:view.permitTypeId, permitTypeName:view.permitTypeName, workTitle:view.title, description:view.description, workerName:view.requestedByName, workerId:view.requestedById,
        site:view.siteName, siteId:view.siteId, area:view.areaName, areaId:view.areaId, startDate:start.date, startTime:start.time, endDate:end.date, endTime:end.time, workerCount:view.plannedWorkerCount,
        supervisor:view.supervisorName || '', supervisorId:view.supervisorId || '', supervisorAccountId:view.supervisorId || '', ...(view.taskId ? {assignmentId:view.taskId} : {})};
      const riskAssessment = {hazards:view.hazards.map(h => ({hazard:h.hazard, controls:h.controls, initialLikelihood:h.initialLikelihood, initialSeverity:h.initialSeverity, initialScore:h.initialScore,
        residualLikelihood:h.residualLikelihood, residualSeverity:h.residualSeverity, residualScore:h.residualScore, source:String(h.source).toLowerCase()}))};
      const answered = view.checklist.filter(c => c.answer);
      const safetyChecklist = {permitId:id, confirmed:view.checklistConfirmed === true, answers:answered.map(c => ({item:c.item, label:c.prompt, required:c.required, answer:String(c.answer).toLowerCase(), comment:c.comment || ''}))};
      const record = {id, serverId:view.id, version:view.version, status:root.SafePermitStatusDisplay ? root.SafePermitStatusDisplay.value(view.status) : (Object.prototype.hasOwnProperty.call(STATUS, view.status) ? STATUS[view.status] : "Unknown permit status"), serverStatus:view.status, workTitle:view.title, workerName:view.requestedByName, workerId:view.requestedById, location:view.siteName + ' - ' + view.areaName,
        permitType:view.permitTypeName, permitTypeId:view.permitTypeId, permitTypeName:view.permitTypeName, basicInfo, riskAssessment, safetyChecklist, revision:view.revision + 1, submittedAt:utc(view.submittedAt), createdAt:utc(view.createdAt),
        resubmittedAt:view.revision > 0 ? utc(view.submittedAt) : null, activatedAt:utc(view.activatedAt), closedAt:utc(view.closedAt), closureNote:view.closureNotes || undefined, closedWithoutReport:view.closedWithoutReport || undefined,
        cancelReason:view.cancellationReason || undefined, expiredAt:utc(view.expiredAt), approvedAt:utc(view.approvedAt), auditTrail:[], workflowHistory:[], supervisorDecision:null, safetyDecision:null, adminDecision:null,
        ownerAccountId:view.requestedById, ownerAccountCreatedAt:account && String(account.id) === String(view.requestedById) ? String(account.createdAt || 'legacy') : undefined};
      for (const a of view.approvals) {
        if (a.decision === 'PENDING') continue;
        const decision = {decision:a.decision === 'APPROVED' ? 'approve' : a.decision === 'RETURNED' ? 'return' : 'reject', permitId:id, role:ROLE[a.step], previousStatus:PREVIOUS[a.step],
          newStatus:a.decision === 'APPROVED' ? NEXT[a.step] : a.decision === 'RETURNED' ? 'Returned for Correction' : 'Rejected', reviewer:a.decidedBy || '', reviewerAccountId:a.decidedById ? String(a.decidedById) : '', reviewerAccountCreatedAt:'server', comment:a.comments || (a.decision === 'APPROVED' ? 'Approved.' : ''),
          reviewedAt:new Date(utc(a.decidedAt)).toISOString()};
        if (a.cycle === view.reviewCycle) record[FIELD[a.step]] = decision;
        else {
          let entry = record.workflowHistory.find(h => h.cycle === a.cycle);
          if (!entry) record.workflowHistory.push(entry = {cycle:a.cycle, revision:a.cycle, status:'Returned for Correction', supervisorDecision:null, safetyDecision:null, adminDecision:null});
          entry[FIELD[a.step]] = decision;
        }
      }
      const lc = value => String(value || '').toLowerCase();
      const convertReport = r => ({id:r.id, workCompleted:lc(r.workCompleted), hazards:r.hazards.map((h, i) => ({hazard:h.hazard, controls:(riskAssessment.hazards[i] || {}).controls || '', controlsWorked:lc(h.controlsWorked), comment:h.comment || ''})),
        unplanned:{had:r.unplannedHad, description:r.unplannedDescription || ''}, incident:{level:{NONE:'none', NEAR_MISS:'near-miss', INCIDENT:'incident'}[r.incidentLevel] || 'none', description:r.incidentDescription || ''},
        siteSafe:r.siteSafe, notes:r.notes || '', status:{SUBMITTED:'Submitted', RETURNED:'Returned', ACKNOWLEDGED:'Acknowledged'}[r.status] || r.status, submittedAt:utc(r.submittedAt), submittedBy:r.submittedByName, submittedById:r.submittedById,
        revision:r.revision, review:r.review ? {decision:r.review.decision === 'ACKNOWLEDGE' ? 'acknowledge' : 'return', comment:r.review.comment || '', reviewer:r.review.reviewer, reviewerAccountId:r.review.reviewerId, at:utc(r.review.at)} : null});
      if (view.report) {
        record.completionReport = {...convertReport(view.report), history:view.report.history.map(convertReport)};
        if (['SUBMITTED', 'ACKNOWLEDGED'].includes(view.report.status)) {
          const done = view.report.workCompleted === 'YES' ? 'Work completed' : 'Work partly completed';
          record.closureRequest = {requestedAt:utc(view.report.submittedAt), requestedBy:view.report.submittedByName, note:view.report.notes ? done + ' · ' + view.report.notes : done};
        }
      }
      record.auditTrail = (view.auditTrail || []).map(e => { let extra = {}; try { extra = e.detail ? JSON.parse(e.detail) : {}; } catch (_) { /* free text */ } return {...extra, type:e.type, at:utc(e.at), actor:e.actor || ''}; });
      const safetyInfo = view.safety;
      if (safetyInfo) {
        if (safetyInfo.previousStatusBeforeStop) record.previousStatusBeforeStop = STATUS[safetyInfo.previousStatusBeforeStop];
        if (safetyInfo.stopWorkCaseId) record.stopWorkCaseId = safetyInfo.stopWorkCaseId;
        const resume = safetyInfo.resumeRequest;
        if (resume) {
          record.resumeRequest = {id:resume.id, reason:resume.reason, status:{PENDING:'Pending HSE Review', APPROVED:'Approved', REJECTED:'Rejected'}[resume.status] || resume.status, createdAt:utc(resume.requestedAt)};
          if (resume.status !== 'PENDING') record.resumeReview = {action:resume.status === 'APPROVED' ? 'approve' : 'reject', reviewer:resume.decidedByName || '', notes:resume.evidence || '', at:utc(resume.decidedAt)};
        }
      }
      return record;
    }
    function adopt(views) {
      permits = views.map(toLegacy);
      byAnyId.clear();
      permits.forEach(p => { byAnyId.set(p.id, p); byAnyId.set(p.serverId, p); });
    }
    function syncLoad() {
      try {
        const request = new XMLHttpRequest();
        request.open('GET', apiBase + 'permits', false);
        request.setRequestHeader('Accept', 'application/json');
        request.withCredentials = true;
        request.send();
        if (request.status !== 200) throw Error('Permit read failed');
        adopt(JSON.parse(request.responseText)); readError = null;
      } catch (error) { adopt([]); readError = error; }
      showReadError();
    }
    // options.background: a poll the user did not ask for. The server then never extends the session for it (when server-side sessions are on).
    async function call(method, path, body, options) {
      const csrf = method === 'GET' ? null : (await (await root.fetch(apiBase + 'auth/csrf', {credentials:'same-origin'})).json()).token;
      const response = await root.fetch(apiBase + path, {method, credentials:'same-origin', headers:Object.assign({Accept:'application/json'}, body === undefined ? {} : {'Content-Type':'application/json'}, csrf ? {'X-CSRF-TOKEN':csrf} : {}, options && options.background ? {'X-SafePermit-Background':'1'} : {}), body:body === undefined ? undefined : JSON.stringify(body)});
      let data = null; try { data = await response.json(); } catch (_) { /* no body */ }
      if (!response.ok) { const error = Error((data && data.message) || 'The request could not be completed.'); error.code = data && data.code; error.status = response.status; throw error; }
      return data;
    }
    root.SafePermitServerApi = Object.freeze({call});
    // Only the newest read may change what the pages see. An older response that arrives late (slow network, overlapping calls) is dropped,
    // its caller is handed the newest result instead, and a request to re-announce the update is carried to the read that actually applies.
    let refreshSeq = 0, newestRead = Promise.resolve(), announcePending = false;
    async function refresh(announce) {
      const mine = ++refreshSeq;
      if (announce) announcePending = true;
      const read = (async () => {
        let data = null, failure = null;
        try { data = await call('GET', 'permits'); } catch (error) { failure = error; }
        if (mine !== refreshSeq) return; // a newer read has started; it decides what is shown
        if (failure) { adopt([]); readError = failure; } else { adopt(data); readError = null; }
        showReadError();
        if (announcePending) { announcePending = false; root.dispatchEvent && root.dispatchEvent(new CustomEvent('safepermit:permits-updated')); }
      })();
      newestRead = read;
      await read;
      if (mine !== refreshSeq) await newestRead;
    }
    // Read ONE permit the page already knows from the detail endpoint instead of downloading the whole list, then put that record into the shared copy in place.
    // An unknown id, any failure, or a full read that starts meanwhile falls back to / defers to the full read, so errors and ordering behave as before.
    const latestDetail = new Map();
    async function refreshOne(id) {
      const known = byAnyId.get(String(id));
      if (!known) return refresh(false);
      const key = known.serverId, startedAt = refreshSeq;
      const read = (async () => {
        let view = null;
        try { view = await call('GET', 'permits/' + encodeURIComponent(key)); } catch (_) { return 'fallback'; } // any failure, including 404, is decided by the full read
        if (startedAt !== refreshSeq || latestDetail.get(key) !== read) return 'stale';
        const index = permits.findIndex(p => p.serverId === key);
        const record = toLegacy(view);
        if (index >= 0) permits[index] = record; else permits.push(record);
        byAnyId.set(record.id, record); byAnyId.set(record.serverId, record);
        return 'done';
      })();
      latestDetail.set(key, read);
      const outcome = await read;
      if (outcome === 'fallback') return refresh(false);
      if (outcome === 'stale') { if (startedAt !== refreshSeq) await newestRead; else if (latestDetail.get(key)) await latestDetail.get(key); }
    }
    const get = id => { const p = byAnyId.get(String(id)); return p ? clone(p) : null; };
    const findOrThrow = id => { const p = byAnyId.get(String(id)); if (!p) throw Error('Permit not found.'); return p; };
    const hazardBody = h => ({hazard:h.hazard, controls:h.controls, initialLikelihood:Number(h.initialLikelihood), initialSeverity:Number(h.initialSeverity), residualLikelihood:Number(h.residualLikelihood), residualSeverity:Number(h.residualSeverity)});
    // Writes every part the server stores, then submits. The server repeats each rule and answers with the first one that fails.
    async function prepareAndSubmit(serverId, input) {
      await call('PUT', 'permits/' + serverId + '/details', {plannedWorkerCount:Number(input.basicInfo && input.basicInfo.workerCount)});
      await call('PUT', 'permits/' + serverId + '/risk', {hazards:(input.riskAssessment.hazards || []).filter(h => h.source !== 'baseline').map(hazardBody)});
      await call('PUT', 'permits/' + serverId + '/checklist', {answers:input.safetyChecklist.answers.map(a => ({item:a.item, answer:a.answer, comment:a.comment || null}))});
      return call('POST', 'permits/' + serverId + '/submit');
    }
    async function submitNew(input) {
      const taskId = input && input.basicInfo && input.basicInfo.assignmentId;
      if (!taskId) throw Error('Choose a task assigned to you before preparing a permit.');
      validateSubmission(input);
      await refresh(false);
      const draft = permits.find(p => p.basicInfo.assignmentId === taskId && p.status === 'Draft' && String(p.workerId) === String(root.SafePermitAccounts && root.SafePermitAccounts.sessionAccount().id));
      const serverId = draft ? draft.serverId : (await call('POST', 'permits', {taskId})).id;
      const view = await prepareAndSubmit(serverId, input);
      await refresh(true);
      return clone(byAnyId.get(view.permitNumber));
    }
    const repository = Object.freeze({
      listPermits: async () => { await refresh(false); return clone(permits); },
      listKnownPermits: async () => { await refresh(false); return clone(permits); },
      listForReview: async role => { const required = prerequisites[role]; if (!required) throw Error('Unknown review role'); await refresh(false); return clone(permits.filter(p => p.status === required)); },
      getPermit: async id => { await refreshOne(id); return get(id); },
      createPermit: submitNew,
      resubmitPermit: async item => {
        const live = findOrThrow(item.id);
        if (live.status !== 'Returned for Correction') throw Error('Permit no longer awaits correction');
        validateSubmission(item, live);
        await prepareAndSubmit(live.serverId, item);
        await refresh(true);
        return get(item.id);
      },
      // Only the status changes an Admin can make exist on the server so far: activate, close, cancel. Stop-work and resume are not on the server yet.
      savePermit: async item => {
        const live = findOrThrow(item.id), next = item.status;
        if (next === live.status) return get(item.id);
        let path, body;
        if (next === 'Active') path = 'activate';
        else if (next === 'Closed') { path = 'close'; body = {note:item.closureNote, withoutReport:item.closedWithoutReport === true}; }
        else if (next === 'Cancelled') { path = 'cancel'; body = {reason:item.cancelReason}; }
        else throw Error('This change is not available on the server yet.');
        await call('POST', 'permits/' + live.serverId + '/' + path, body === undefined ? {version:live.version} : Object.assign({version:live.version}, body));
        await refresh(true);
        return get(item.id);
      },
      applyDecision: async (record, role) => {
        const live = findOrThrow(record.permitId);
        await call('POST', 'permits/' + live.serverId + '/decision', {decision:record.decision, comment:record.comment || null, version:live.version});
        await refresh(true);
        return get(record.permitId);
      }
    });
    if (!listOff) syncLoad();
    // Many pages still read the permit list straight from localStorage. In server mode those keys answer from the server's copy, and writes to them are
    // ignored (the server already holds the real record), so no page can show or keep a permit the server does not have.
    (function bridgeStorage() {
      const proto = root.Storage && root.Storage.prototype; if (!proto) return;
      const list = ['safePermitSubmittedPermits', 'safePermitPermits'], latest = 'safePermitSubmittedPermit';
      const nativeGet = proto.getItem, nativeSet = proto.setItem, nativeRemove = proto.removeItem;
      proto.getItem = function (key) { if (this === root.localStorage) { if (list.includes(key)) return JSON.stringify(permits); if (key === latest) return null; } return nativeGet.call(this, key); };
      proto.setItem = function (key, value) { if (this === root.localStorage && (list.includes(key) || key === latest)) return; return nativeSet.call(this, key, value); };
      proto.removeItem = function (key) { if (this === root.localStorage && (list.includes(key) || key === latest)) return; return nativeRemove.call(this, key); };
    })();
    const readAll = () => clone(permits);
    return {repository, readPermits:readAll, readKnownPermits:readAll, getPermit:get, savePermit:repository.savePermit, applyDecision:repository.applyDecision, expireOverdue:async () => 0, permitsAvailable:() => !listOff && !readError};
  }
  const serverBound = /(?:^|;\s*)safepermit_mode=server/.test((root.document && root.document.cookie) || '') ? serverBindings() : null;
  root.SafePermitData = Object.freeze({ get permitsAvailable() { return !serverBound || serverBound.permitsAvailable(); }, expireOverdue:serverBound ? serverBound.expireOverdue : expireOverdue, mode:serverBound ? "server" : "demo", validateWorkerCount, validateBasicInfo, validateSubmission,
    readPermits:serverBound ? serverBound.readPermits : readPermits, readKnownPermits:serverBound ? serverBound.readKnownPermits : readKnownPermits, getPermit:serverBound ? serverBound.getPermit : getPermit,
    savePermit:serverBound ? serverBound.savePermit : savePermit, applyDecision:serverBound ? serverBound.applyDecision : repository.applyDecision, validateTransition, hasApprovalEvidence, hasCoherentApprovalTrail,
    hasCompleteChecklist, hasAcceptableRisk, endHasPassed, repository:serverBound ? serverBound.repository : repository });
  // Sweep when a page opens, when it regains focus, and once a minute while it stays open.
  if (!serverBound && typeof document !== 'undefined' && typeof root.addEventListener === 'function' && typeof root.setInterval === 'function') {
    const sweep = () => { try { root.SafePermitData.expireOverdue(); } catch (_) { /* never block a page on the sweep */ } };
    document.addEventListener('DOMContentLoaded', () => root.setTimeout(sweep, 400));
    root.addEventListener('focus', sweep);
    root.setInterval(sweep, 60000);
  }
})(typeof window !== "undefined" ? window : globalThis);
