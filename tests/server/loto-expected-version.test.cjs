/* Isolation verify/release from the manual page are bound to the record version shown when the form opened.
   A page that went stale never decides on a newer record, keeps the user's notes, and needs an explicit review first.
   Real host, real browser, throwaway SQL database. */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

async function openEditor(b, title) {
  await b.until(t => [...document.querySelectorAll('#suite-list *, main *')].some(x => (x.textContent || '').includes(t) && x.children.length === 0), 'isolation listed', title);
  await b.eval(() => { window.__reqs = []; const f = window.fetch; window.fetch = function (u, o) { const url = String(u && u.url || u); if (/isolations\/[^/]+\/(verify|release)$/.test(url)) window.__reqs.push({ url, body: o && o.body }); return f.apply(this, arguments); }; });
  await b.eval(t => { const row = [...document.querySelectorAll('article, li, tr, .record-row')].find(x => x.textContent.includes(t) && x.querySelector('button')); [...row.querySelectorAll('button')].find(x => /edit/i.test(x.textContent)).click(); }, title);
  await b.until(() => !!document.querySelector('#suite-form [name=evidence]'), 'edit form with evidence field');
}

test('stale isolation page: older notes are never decided against a newer record; the user reviews first, then decides with the current version', { timeout: 900000 }, async () => {
  const ui = await serverUi({ port: 5392 });
  const { b, sessions, people } = ui;
  try {
    const made = await ui.permit('APPROVED'); const id = made.permit.id;
    const iso = await sessions.safety.call('POST', '/api/safety/isolations', { permit: id, title: 'EV stale isolation', energyAndControlDetails: 'Locked at panel 11 (synthetic test text)' });
    await b.signIn(people.safety); await b.goto('/safety/risk-command-center/#isolations'); await ui.language('en'); await ui.desktop();
    await openEditor(b, 'EV stale isolation');
    // Another officer verifies while this form is open.
    const verified = await sessions.safety.call('POST', '/api/safety/isolations/' + iso.id + '/verify', { evidence: 'Verified by another officer meanwhile', expectedVersion: iso.version });
    // The user's notes were written for the pending record and ask for the release step.
    await b.eval(() => { const f = document.getElementById('suite-form'); f.elements.status.value = 'Closed'; f.elements.evidence.value = 'Notes written for the pending record, kept after refusal'; f.requestSubmit(); });
    await b.until(() => /changed while this form was open/.test(document.querySelector('.sp-editor-error')?.textContent || ''), 'review message');
    await b.delay(1500);
    const state = await b.eval(() => ({ notes: document.getElementById('suite-form').elements.evidence.value, open: document.querySelector('#suite-form').offsetParent !== null, requests: window.__reqs.length }));
    assert.equal(state.notes, 'Notes written for the pending record, kept after refusal', 'notes are retained');
    assert.equal(state.open, true, 'the form stays open');
    assert.equal(state.requests, 0, 'no verify or release request was sent for the older notes, now or later');
    const current = (await sessions.safety.get('/api/permits/' + id + '/safety-evidence')).sections.find(x => x.key === 'isolations').items[0];
    assert.equal(current.status, 'VERIFIED'); assert.doesNotMatch(current.evidence, /Release:|Notes written for the pending record/);
    assert.equal((await sessions.safety.get('/api/safety/isolations')).find(x => x.id === iso.id).version, verified.version);
    // Resubmitting the same stale form is refused again: only reopening the record counts as review.
    await b.eval(() => document.getElementById('suite-form').requestSubmit());
    await b.delay(1200);
    assert.equal(await b.eval(() => window.__reqs.length), 0, 'a second submit of the stale form still sends nothing');
    // Explicit review: reload, reopen the current record, decide again with the current version.
    await b.goto('/safety/risk-command-center/#isolations'); await ui.language('en');
    await openEditor(b, 'EV stale isolation');
    await b.eval(() => { const f = document.getElementById('suite-form'); f.elements.status.value = 'Closed'; f.elements.evidence.value = 'Released after reviewing the current record'; f.requestSubmit(); });
    await b.until(async () => (await (await fetch('/api/safety/isolations')).json())[0].status === 'CLOSED', 'released after review');
    const sent = await b.eval(() => window.__reqs.map(r => ({ url: r.url, body: JSON.parse(r.body) })));
    assert.equal(sent.length, 1); assert.match(sent[0].url, /\/release$/); assert.equal(sent[0].body.expectedVersion, verified.version);
    await ui.expectNoCspViolation('stale isolation page');
  } finally { await ui.stop(); }
});

test('isolation release from the page carries the version it was opened with and a double submit decides once', { timeout: 900000 }, async () => {
  const ui = await serverUi({ port: 5393 });
  const { b, sessions, people } = ui;
  try {
    const made = await ui.permit('APPROVED'); const id = made.permit.id;
    const iso = await sessions.safety.call('POST', '/api/safety/isolations', { permit: id, title: 'EV double isolation', energyAndControlDetails: 'Locked at panel 12 (synthetic test text)' });
    const verified = await sessions.safety.call('POST', '/api/safety/isolations/' + iso.id + '/verify', { evidence: 'Zero energy confirmed at panel 12', expectedVersion: iso.version });
    await b.signIn(people.safety); await b.goto('/safety/risk-command-center/#isolations'); await ui.language('en'); await ui.desktop();
    await openEditor(b, 'EV double isolation');
    await b.eval(() => { const f = document.getElementById('suite-form'); f.elements.status.value = 'Closed'; f.elements.evidence.value = 'Locks removed and area handed back'; f.requestSubmit(); f.requestSubmit(); });
    await b.until(async () => (await (await fetch('/api/safety/isolations')).json())[0].status === 'CLOSED', 'released once');
    await b.delay(1500);
    const sent = await b.eval(() => window.__reqs.map(r => ({ url: r.url, body: JSON.parse(r.body) })));
    assert.equal(sent.length, 1, 'one release request for a double submit');
    assert.equal(sent[0].body.expectedVersion, verified.version);
    const row = (await sessions.safety.get('/api/safety/isolations')).find(x => x.id === iso.id);
    assert.equal(row.status, 'CLOSED'); assert.equal(row.version, verified.version + 1);
    assert.equal((row.evidence.match(/Release:/g) || []).length, 1, 'the release text was appended once');
  } finally { await ui.stop(); }
});
