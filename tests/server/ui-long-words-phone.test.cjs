/* A long word without spaces (an equipment tag, a link) wraps inside a phone screen on the worker and Supervisor permit
   details instead of widening the page. The title, the description built from it and the return note are checked at
   390 and 320 px, Arabic and English: no horizontal scroll, and each text stays inside the screen.
   Real server, real browser, throwaway database.
   Run: Configuration=Release node --test tests/server/ui-long-words-phone.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

const TITLE = 'Replace bracket PS07_BRACKET_REPLACEMENT_ASSEMBLY_0042_REV_C_NORTH';
const NOTE = 'See https://example.invalid/docs/permits/maintenance/pump_station_07/bracket_procedure_revision_2026_12_final.pdf first';

test('permit details: long words wrap inside a phone screen', { timeout: 900000 }, async () => {
  const ui = await serverUi({ port: 5489 });
  const { b, people } = ui;
  try {
    const p = (await ui.permit('RETURNED', { title: TITLE, comment: NOTE })).permit;
    const pages = [[people.worker, '/worker/permit-details/'], [people.supervisor, '/supervisor/permit-details/']];
    for (const [who, path] of pages) {
      await b.signIn(who);
      for (const width of [390, 320]) for (const lang of ['ar', 'en']) {
        const where = `${path} ${width}px ${lang}`;
        await b.command('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: true });
        await b.goto(path + '?id=' + encodeURIComponent(p.permitNumber));
        await ui.language(lang);
        await b.until(() => (document.getElementById('workTitle')?.textContent || '').includes('PS07_BRACKET'), where + ': title shown');
        await ui.delay(400);
        const seen = await b.eval(note => {
          const vw = document.documentElement.clientWidth;
          const inside = e => { if (!e) return null; const r = e.getBoundingClientRect(); return r.left >= -1 && r.right <= vw + 1; };
          const noteBox = [...document.querySelectorAll('main blockquote, main p, main div')].filter(e => e.children.length === 0 && e.textContent.includes(note.slice(4, 40))).pop() || null;
          return { vw, sw: document.documentElement.scrollWidth, title: inside(document.getElementById('workTitle')), description: inside(document.getElementById('workDescription')), note: noteBox ? inside(noteBox) : 'not shown' };
        }, NOTE);
        assert.ok(seen.sw <= seen.vw + 1, `${where}: no horizontal scroll (page ${seen.sw}px on a ${seen.vw}px screen)`);
        assert.equal(seen.title, true, where + ': the title stays inside the screen');
        assert.equal(seen.description, true, where + ': the description stays inside the screen');
        if (path.startsWith('/worker/')) assert.equal(seen.note, true, where + ': the return note is shown inside the screen');
        else assert.ok(seen.note === true || seen.note === 'not shown', where + ': the return note, where shown, stays inside the screen');
      }
      await b.signOut();
    }
    await ui.expectNoCspViolation('long words on a phone');
  } finally {
    await ui.stop();
  }
});
