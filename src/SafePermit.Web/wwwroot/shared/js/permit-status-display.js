/* Display vocabulary only. It grants no permission and adds no lifecycle transition. */
(function (root) {
  'use strict';
  const rows = [
    ['DRAFT', 'Draft', 'مسودة', 'draft'],
    ['PENDING_SUPERVISOR_REVIEW', 'Pending Supervisor Review', 'بانتظار مراجعة المشرف', 'pending'],
    ['PENDING_SAFETY_REVIEW', 'Pending Safety Review', 'بانتظار مراجعة السلامة', 'pending'],
    ['PENDING_ADMIN_APPROVAL', 'Pending Admin Approval', 'بانتظار اعتماد الأدمن', 'pending'],
    ['APPROVED', 'Approved', 'معتمد', 'approved'],
    ['ACTIVE', 'Active', 'نشط', 'approved'],
    ['RETURNED_FOR_CORRECTION', 'Returned for Correction', 'مُعاد للتصحيح', 'returned'],
    ['REJECTED', 'Rejected', 'مرفوض', 'rejected'],
    ['STOPPED', 'Stopped', 'موقوف', 'stopped'],
    ['EXPIRED', 'Expired', 'منتهي الصلاحية', 'cancelled'],
    ['CLOSED', 'Closed', 'مغلق', 'approved'],
    ['CANCELLED', 'Cancelled', 'ملغى', 'cancelled'],
    ['ISSUED', 'Issued — not started', 'صادر — لم يبدأ العمل', 'other'],
    ['PRESTART_VERIFIED', 'Pre-start checks recorded — not started', 'فحوص ما قبل البدء مسجلة — لم يبدأ العمل', 'other'],
    ['READY_TO_START', 'Ready to start — work not started', 'جاهز للبدء — العمل لم يبدأ', 'other'],
    ['COMPLETED', 'Work finished — handback pending', 'انتهى العمل — بانتظار التسليم', 'other'],
  ];
  const entries = new Map();
  rows.forEach(([code, en, ar, group], index) => {
    const entry = Object.freeze({ code, en, ar, group, legacy: index < 12 });
    entries.set(code, entry);
    entries.set(en, entry);
  });
  entries.set('Canceled', entries.get('CANCELLED'));
  const unknown = /^Unknown permit status(?: \(([\s\S]*)\))?$/;
  function describe(value) {
    const found = typeof value === 'string' ? entries.get(value) : null;
    if (found) return found;
    const match = typeof value === 'string' && unknown.exec(value);
    const code = (match ? match[1] || '' : typeof value === 'string' ? value : '').slice(0, 80);
    return { code, en: 'Unknown permit status' + (code ? ' (' + code + ')' : ''), ar: 'حالة تصريح غير معروفة' + (code ? ' (' + code + ')' : ''), group: 'other', legacy: false };
  }
  function label(value, language) {
    const item = describe(value);
    return (language || root.document?.documentElement.lang) === 'ar' ? item.ar : item.en;
  }
  // Colour family of a status mark. Approved never shares the colour of Active, and a status this build does not know stays neutral.
  const tones = { ACTIVE: 'go', APPROVED: 'info', RETURNED_FOR_CORRECTION: 'act', STOPPED: 'stop', REJECTED: 'stop' };
  function tone(value) {
    const item = describe(value);
    if (!item.legacy) return 'quiet';
    return item.group === 'pending' ? 'wait' : tones[item.code] || 'quiet';
  }
  root.SafePermitStatusDisplay = Object.freeze({
    describe, label, tone,
    value: value => describe(value).en,
    group: value => describe(value).group,
    isLegacy: value => describe(value).legacy,
    isKnown: value => typeof value === 'string' && entries.has(value),
    codes: Object.freeze(rows.map(row => row[0])),
    // Only distinct permit display phrases are translated automatically; generic invoice/account states keep their own vocabulary.
    isDisplayPhrase: value => typeof value === 'string' && (unknown.test(value) || rows.slice(12).some(row => row[1] === value)),
  });
})(typeof window !== 'undefined' ? window : globalThis);
