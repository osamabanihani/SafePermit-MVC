/* One date shape on the permit pages that the QA report found mixed (QA-08): the worker's approval tracking, the Safety
   Officer's permit details (its own dates, the four-layer status and the evidence panel's "Last checked"), the
   Administrator's permit control, and the three review-decision pages, which show those panels beside their own dates.
   Every visible date there reads "27 Dec 2026 · 15:30" in English and "27 ديسمبر 2026 · 15:30" in Arabic (a date alone
   drops the time): no US order, no seconds, no AM/PM, no year-first form and no date without its year. A range may end
   in a time alone ("… · 15:30 – 21:30"). Real server, real browser, throwaway database.
   Run: Configuration=Release node --test tests/server/ui-date-shape.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

// The one shape, wherever it sits in a text (after a label such as "Submitted" or "Approved ·"), optionally a range to a time.
const SHAPE = {
  en: '\\d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sept?|Oct|Nov|Dec) \\d{4}( · \\d{2}:\\d{2}( – \\d{2}:\\d{2})?)?',
  ar: '\\d{1,2} (يناير|فبراير|مارس|أبريل|مايو|يونيو|يوليو|أغسطس|سبتمبر|أكتوبر|نوفمبر|ديسمبر) \\d{4}( · \\d{2}:\\d{2}( – \\d{2}:\\d{2})?)?',
};
// What is left once those dates are taken out may carry no other date: no year, no clock time, no seconds, no AM/PM.
const LEFTOVER = /\b20\d\d\b|\d:\d\d|:\d\d|\b(AM|PM|am|pm)\b|(^|\s)[صم](\s|$)|\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d|\d (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)|(يناير|فبراير|مارس|أبريل|مايو|يونيو|يوليو|أغسطس|سبتمبر|أكتوبر|نوفمبر|ديسمبر)/;

// Every visible text in <main> that carries a date: a year, a month name next to a day, or a clock time with AM/PM.
function datesOnPage() {
  const out = [];
  const dated = /\b20\d\d\b|\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2}\b|\b\d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)|\d{1,2} (يناير|فبراير|مارس|أبريل|مايو|يونيو|يوليو|أغسطس|سبتمبر|أكتوبر|نوفمبر|ديسمبر)|(يناير|فبراير|مارس|أبريل|مايو|يونيو|يوليو|أغسطس|سبتمبر|أكتوبر|نوفمبر|ديسمبر) \d{1,2}|\d (AM|PM)\b|\d [صم](\s|$)/;
  const walk = document.createTreeWalker(document.querySelector('main'), NodeFilter.SHOW_TEXT);
  let n;
  while ((n = walk.nextNode())) {
    const text = n.nodeValue.replace(/\s+/g, ' ').trim();
    if (!dated.test(text) || !n.parentElement || !n.parentElement.getClientRects().length) continue;
    out.push(text);
  }
  return out;
}

test('permit pages write every date in one shape, in Arabic and English', { timeout: 900000 }, async () => {
  const ui = await serverUi({ port: 5515 });
  const { b, people } = ui;
  try {
    const { permit } = await ui.permit('ACTIVE');
    const id = encodeURIComponent(permit.permitNumber || permit.id);
    const at = async stage => encodeURIComponent((await ui.permit(stage)).permit.permitNumber);
    const [forSupervisor, forSafety, forAdmin] = [await at('PENDING_SUPERVISOR_REVIEW'), await at('PENDING_SAFETY_REVIEW'), await at('PENDING_ADMIN_APPROVAL')];
    const reviewReady = () => /20\d\d/.test(document.querySelector('.sp-evidence__feedback')?.textContent || '');
    const pages = [
      { who: people.worker, path: '/worker/approval-tracking/?id=' + id, ready: () => !/—/.test(document.querySelector('#workerTimestamp')?.textContent || '—'), least: 2 },
      { who: people.safety, path: '/safety/permit-details/?id=' + id, ready: () => !!document.querySelector('.sp-pstatus__layers') && /20\d\d/.test(document.querySelector('.sp-evidence__feedback')?.textContent || ''), least: 3 },
      { who: people.admin, path: '/admin/active-permits/', ready: () => !!document.querySelector('.active-card'), least: 1 },
      { who: people.supervisor, path: '/supervisor/review-permit/?id=' + forSupervisor, ready: reviewReady, least: 2 },
      { who: people.safety, path: '/safety/review-permit/?id=' + forSafety, ready: reviewReady, least: 2 },
      { who: people.admin, path: '/admin/review-permit/?id=' + forAdmin, ready: reviewReady, least: 2 },
    ];
    for (const page of pages) {
      await b.signIn(page.who);
      await ui.desktop();
      for (const lang of ['ar', 'en']) {
        const where = `${page.path} ${lang}`;
        await b.goto(page.path);
        await ui.language(lang);
        await b.goto(page.path);
        await b.until(page.ready, where + ': dates shown');
        await ui.delay(1000); // the translation pass runs up to 900 ms after a render
        const found = await b.eval(datesOnPage);
        const shape = new RegExp(SHAPE[lang], 'g');
        const wrong = found.filter(text => !shape.test(text) || LEFTOVER.test(text.replace(shape, ' ')));
        assert.ok(found.length >= page.least, `${where}: at least ${page.least} dates shown (found ${JSON.stringify(found)})`);
        assert.deepEqual(wrong, [], `${where}: every date reads "27 Dec 2026 · 15:30" (found ${JSON.stringify(found)})`);
      }
      await b.signOut();
    }
    await ui.expectNoCspViolation('date shape on permit pages');
  } finally {
    await ui.stop();
  }
});
