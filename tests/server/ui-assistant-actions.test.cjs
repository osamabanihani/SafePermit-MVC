/* Operations asked for in the assistant panel, on the real host and a real browser. No model is needed: the server prepares them itself.
   Run: Configuration=Release node --test tests/server/ui-assistant-actions.test.cjs */
const test = require('node:test');
const assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');

test('operations prepared in the panel', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5349, env: { Assistant__Enabled: 'true', Assistant__OllamaUrl: 'http://127.0.0.1:1', Assistant__RequestsPerMinute: '100' } });
  const { b } = ui;
  const admin = ui.sessions.admin;
  const ask = async question => {
    await b.until(() => !!document.querySelector('.sp-assistant-open'), 'assistant button');
    await b.eval(q => {
      if (!document.querySelector('.sp-assistant').open) document.querySelector('.sp-assistant-open').click();
      const form = document.querySelector('.sp-assistant__form');
      form.querySelector('input').value = q; form.requestSubmit();
    }, question);
    await b.until(() => !!document.querySelector('.sp-assistant__action'), 'prepared operation for: ' + question);
  };
  const go = () => b.eval(() => document.querySelector('.sp-assistant__action .sp-assistant__go').click());
  const value = id => b.eval(i => document.getElementById(i).value, id);
  try {
    await ui.desktop();
    await b.signIn(ui.people.admin);

    await t.test('a site is added only when pressed, and only once', async () => {
      await b.goto('/admin/dashboard/');
      await ask('add a site called Quay One');
      assert.equal(await b.eval(() => document.querySelector('.sp-assistant__go').disabled), true);   // the code was not said
      assert.equal((await admin.get('/api/sites')).some(s => s.name === 'Quay One'), false);
      await b.eval(() => { const i = document.querySelector('.sp-assistant__action input[name=code]'); i.value = 'QUAY'; i.dispatchEvent(new Event('input', { bubbles: true })); });
      await go(); await go();
      await b.until(() => /Added/.test(document.querySelector('.sp-assistant__action [role=status]').textContent), 'added message');
      assert.equal((await admin.get('/api/sites')).filter(s => s.code === 'QUAY').length, 1);
    });

    await t.test('a refused value is said and can be corrected', async () => {
      await b.goto('/admin/dashboard/');
      await ask('add a site called Second Quay with code QUAY');
      await go();
      await b.until(() => /already uses this code/.test(document.querySelector('.sp-assistant__action [role=status]').textContent), 'code in use');
      assert.equal(await b.eval(() => document.querySelector('.sp-assistant__go').disabled), false);
    });

    await t.test('an area goes under the chosen site', async () => {
      await b.goto('/admin/dashboard/');
      await ask('add an area called Tank Farm in North Plant with code FARM');
      await go();
      await b.until(() => /Added/.test(document.querySelector('.sp-assistant__action [role=status]').textContent), 'area added');
      const site = (await admin.get('/api/sites')).find(s => s.code === 'NORTH');
      assert.equal(site.areas.some(a => a.code === 'FARM'), true);
    });

    await t.test('the new user form opens filled, saves nothing and keeps the address clean', async () => {
      await b.goto('/admin/dashboard/');
      await ask('add an employee named Sara Odeh email sara.odeh@example.test phone 0791234567 department Operations employee id WRK-77');
      await go();
      await b.until(() => !!document.querySelector('#userForm .sp-assistant-filled'), 'filled user form');
      assert.equal(await value('fullName'), 'Sara Odeh');
      assert.equal(await value('userEmail'), 'sara.odeh@example.test');
      assert.equal(await value('userPhone'), '0791234567');
      assert.equal(await value('userDepartment'), 'Operations');
      assert.equal(await value('employeeId'), 'WRK-77');
      assert.equal(await b.eval(() => location.href.includes('@') || location.search !== ''), false);
      assert.equal(await b.eval(() => sessionStorage.getItem('sp-assistant-prefill')), null);
      assert.equal((await admin.get('/api/admin/users')).items?.some(u => u.email === 'sara.odeh@example.test') ?? false, false);
      await ui.expectNoCspViolation('user form');
    });

    await t.test('the permit type form opens filled and nothing is saved', async () => {
      await b.goto('/admin/dashboard/');
      await ask('add a permit type called Roof Work with code ROOF description work on flat and sloped roofs');
      await go();
      await b.until(() => !!document.querySelector('#permitTypeForm .sp-assistant-filled'), 'filled permit type form');
      assert.equal(await value('permitTypeName'), 'Roof Work');
      assert.equal(await value('permitTypeCode'), 'ROOF');
      assert.equal(await value('permitTypeDescription'), 'work on flat and sloped roofs');
      assert.equal((await admin.get('/api/permit-types')).some(x => x.code === 'ROOF'), false);
    });

    await b.signOut();
    await b.signIn(ui.people.supervisor);

    await t.test("a supervisor's task form opens filled, also from the page itself, and no task is created", async () => {
      const before = JSON.stringify(await ui.sessions.supervisor.get('/api/tasks'));
      for (const from of ['/supervisor/dashboard/', '/supervisor/assignments/']) {
        // Leave first: going from the filled page to its own address would race the reload this test waits on.
        await b.goto('/supervisor/dashboard/');
        if (from !== '/supervisor/dashboard/') {
          await b.goto(from);
          await b.until(() => !!document.querySelector('#taskForm [name=workerIds]'), 'assignments page ready');
        }
        await ask('create a task replace the pump seal in North Plant Pump House tomorrow from 8 to 12 for Wael Worker');
        await go();
        await b.until(() => !!document.querySelector('#taskForm .sp-assistant-filled'), 'filled task form from ' + from);
        const form = await b.eval(() => {
          const f = document.getElementById('taskForm').elements;
          const d = new Date(); d.setDate(d.getDate() + 1);
          const pad = n => String(n).padStart(2, '0');
          return { title: f.title.value, site: f.siteId.selectedOptions[0].textContent, area: f.areaId.selectedOptions[0].textContent,
            start: f.startDate.value + ' ' + f.startTime.value, end: f.endDate.value + ' ' + f.endTime.value,
            tomorrow: d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()),
            workers: [...document.querySelectorAll('#taskForm [name=workerIds]:checked')].map(x => x.parentElement.textContent.trim()),
            visible: f.title.offsetParent !== null };
        });
        assert.equal(form.visible, true);
        assert.equal(form.title, 'replace the pump seal');
        assert.equal(form.site, 'North Plant');
        assert.equal(form.area, 'Pump House');
        assert.equal(form.start, form.tomorrow + ' 08:00');
        assert.equal(form.end, form.tomorrow + ' 12:00');
        assert.deepEqual(form.workers, ['Wael Worker']);
      }
      assert.equal(JSON.stringify(await ui.sessions.supervisor.get('/api/tasks')), before);
      await ui.expectNoCspViolation('task form');
    });

    const released = await ui.task({ title: 'Grind the flange' });
    await b.signOut();
    await b.signIn(ui.people.worker);

    await t.test('a worker is taken to the permit of the released task', async () => {
      await b.goto('/worker/dashboard/');
      await ask('prepare my permit');
      await go();
      await b.until(id => location.search === '?task=' + id, 'permit of the task', released.id);
    });
  } finally { await ui.stop(); }
});
