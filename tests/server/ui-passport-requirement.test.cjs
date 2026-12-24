/* The Admin chooses which work types need a safety passport (Safety:PassportRequirements:Enabled, off by default).
   Run: Configuration=Release node --test tests/server/ui-passport-requirement.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { serverUi } = require('./ui-harness.cjs');

const openForm = async b => {
  await b.goto('/admin/permit-types/');
  await b.until(() => document.querySelectorAll('.admin-type-card').length >= 1, 'permit types');
  await b.eval(() => document.querySelector('[data-edit-type]').click());
  await b.until(() => !document.getElementById('permitTypeModal').hidden, 'form open');
};
const shot = async (b, name) => {
  const out = path.join(__dirname, '..', '..', 'docs', 'qa', 'passports'); fs.mkdirSync(out, { recursive: true });
  const { data } = await b.command('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(out, name + '.png'), Buffer.from(data, 'base64'));
};

test('the Admin marks a work type as needing a safety passport, in both languages', { timeout: 600000 }, async () => {
  const ui = await serverUi({ port: 5441, env: { Safety__PassportRequirements__Enabled: 'true' } });
  const { b, people, sessions } = ui;
  try {
    await ui.desktop();
    await b.signIn(people.admin);
    await openForm(b);
    assert.equal(await b.eval(() => document.getElementById('permitTypePassportOption').offsetParent !== null), true, 'the option is offered');
    assert.equal(await b.eval(() => document.getElementById('permitTypePassport').checked), false, 'nothing is required until the Admin decides');
    await b.eval(() => document.getElementById('permitTypePassport').click());
    await b.eval(() => document.querySelector('#permitTypeForm [type="submit"]').click());
    await b.until(() => document.getElementById('permitTypeModal').hidden && /Safety Passport Required/.test(document.querySelector('.admin-type-card__requirements').textContent), 'saved and shown on the card');
    assert.equal((await sessions.admin.get('/api/permit-types?includeInactive=true')).filter(t => t.requiresPassport).length, 1, 'stored on the server for that type only');

    await openForm(b);
    assert.equal(await b.eval(() => document.getElementById('permitTypePassport').checked), true, 'the saved choice is shown again');
    await ui.language('ar');
    await b.until(() => /جواز السلامة مطلوب/.test(document.getElementById('permitTypePassportOption').textContent), 'Arabic wording');
    await b.eval(() => document.getElementById('permitTypePassportOption').scrollIntoView({ block: 'center' }));
    await shot(b, 'admin-form-ar');
    await ui.phone();
    assert.equal(await b.eval(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), true, 'no sideways scrolling on a phone');
    await shot(b, 'admin-form-ar-phone');
    await ui.desktop(); await ui.language('en'); await ui.theme('dark');
    await shot(b, 'admin-form-en-dark');

    // The requirement reaches the permit: the Safety stage is blocked until the worker's own passport is linked.
    const { permit } = await ui.permit('PENDING_SAFETY_REVIEW', { title: 'Passport needed' });
    const review = await sessions.safety.get(`/api/safety/review/${permit.id}`);
    assert.ok(review.blockers.includes('Safety Passport competency verification required'), JSON.stringify(review.blockers));
    assert.deepEqual(b.errors, []);
    await ui.expectNoCspViolation('permit types');
  } finally { await ui.stop(); }
});

test('while the feature is off the form does not offer the option', { timeout: 600000 }, async () => {
  const ui = await serverUi({ port: 5442 });
  const { b, people } = ui;
  try {
    await ui.desktop();
    await b.signIn(people.admin);
    await openForm(b);
    assert.equal(await b.eval(() => document.getElementById('permitTypePassportOption').offsetParent === null), true);
    await b.eval(() => document.querySelector('#permitTypeForm [type="submit"]').click());
    await b.until(() => document.getElementById('permitTypeModal').hidden, 'the form still saves');
    assert.deepEqual(b.errors, []);
  } finally { await ui.stop(); }
});
