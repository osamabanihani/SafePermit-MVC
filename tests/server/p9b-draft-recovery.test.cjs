/* P9-B: current immutable task scope + account-local working copies, real authenticated SQL/API fixtures only. */
const test = require('node:test'), assert = require('node:assert/strict');
const { serverUi } = require('./ui-harness.cjs');
const BASIC = '/worker/create-permit/basic-info/', RISK = '/worker/create-permit/risk-assessment/';
const keys = ['safePermitDraftBasicInfo','safePermitDraftBasicInfo:recovery:v1','safePermitDraftRiskAssessment','safePermitDraftSafetyChecklist','safePermitCorrectionContext','safePermitCompleteDraft','safePermitSubmittedDraftReceipt','safePermitDraftTaskShelf:v1'];
const fields = ['permitType','workTitle','description','site','area','startDate','startTime','endDate','endTime','supervisor','workerCount'];

test('P9-B authenticated task-bound draft and recovery coverage', { timeout: 900000 }, async t => {
  const ui = await serverUi({ port: 5347 }), { b, sessions, people } = ui;
  const exceptions = [], off = b.on('Runtime.exceptionThrown', e => exceptions.push(e.params.exceptionDetails.text));
  b.on('Page.javascriptDialogOpening', () => b.command('Page.handleJavaScriptDialog', { accept: true }).catch(() => {}));
  const read = name => b.eval(k => SafePermitAccountData.storage.getItem(k), name);
  const write = (name, value) => b.eval(([k,v]) => v === null ? SafePermitAccountData.storage.removeItem(k) : SafePermitAccountData.storage.setItem(k,v), [name,typeof value === 'string' || value === null ? value : JSON.stringify(value)]);
  const reset = () => b.eval(names => names.forEach(k => SafePermitAccountData.storage.removeItem(k)), keys);
  const values = () => b.eval(ids => Object.fromEntries(ids.map(id => [id,document.getElementById(id).value])), fields);
  let task, second, basic;
  async function open(taskId = task.id) {
    await b.goto(BASIC + '?task=' + taskId);
    await b.until(() => !!document.getElementById('draftState'), 'basic controller');
  }
  async function saveBasic() {
    await b.eval(() => document.getElementById('saveDraftButton').click());
    await b.until(() => document.getElementById('draftState').dataset.state === 'saved', 'explicit local save');
    return JSON.parse(await read(keys[0]));
  }
  async function riskEdit(text = 'Falling objects may strike a person below') {
    await b.goto(RISK);
    await b.eval(() => document.getElementById('addHazardButton').click());
    await b.eval(value => {
      const card = document.querySelector('.hazard-card:not([data-baseline])');
      const v = {'.hazard-name':value,'.control-measures':'Supervisor checks exclusion barrier and tool tethering before work.','.initial-likelihood':'3','.initial-severity':'4','.residual-likelihood':'1','.residual-severity':'4'};
      for (const [selector,value] of Object.entries(v)) { const f=card.querySelector(selector); f.value=value; f.dispatchEvent(new Event('input',{bubbles:true})); f.dispatchEvent(new Event('change',{bubbles:true})); }
    },text);
  }
  try {
    task = await ui.task({ title: 'P9-B fixed work scope' }); second = await ui.task({ title: 'P9-B second task' });
    await b.signIn(people.worker); await ui.desktop(); await b.goto('/worker/tasks/'); await reset(); await open();
    basic = await saveBasic();
    await t.test('D07/D08: Basic save quota failure retains every locked assignment field and cannot advance', async () => {
      await reset(); await open(); const before = await values();
      assert.equal(await b.eval(ids => ids.every(id => id === 'description' ? document.getElementById(id).readOnly : document.getElementById(id).disabled), fields), true);
      await b.eval(() => { window.p9bSet=Storage.prototype.setItem; Storage.prototype.setItem=function(k,v){if(k.startsWith('safePermitDraftBasicInfo'))throw new DOMException('Synthetic quota','QuotaExceededError');return window.p9bSet.call(this,k,v);};document.getElementById('basicInfoForm').requestSubmit(); });
      await b.until(() => document.getElementById('draftState').dataset.state==='failed','failed save');
      assert.deepEqual(await values(),before); assert.equal(await read(keys[0]),null);
      assert.equal(await b.eval(()=>location.pathname),BASIC);
      assert.equal(await b.eval(()=>{const e=new Event('beforeunload',{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented;}),true);
      await b.eval(()=>{Storage.prototype.setItem=window.p9bSet;document.getElementById('saveDraftButton').click();});
      await b.until(()=>document.getElementById('draftState').dataset.state==='saved','quota recovered');
      assert.deepEqual(await values(),before); assert.equal((await sessions.worker.get('/api/permits')).length,0);
    });
    await t.test('D07: interrupted additional-risk edits require saving; saved values recover without changing fixed baseline',async()=>{
      await riskEdit(); const before=await read('safePermitDraftRiskAssessment');
      assert.equal(await b.eval(()=>document.getElementById('formMessage').dataset.saveState),'unsaved');
      assert.equal(await b.eval(()=>{const e=new Event('beforeunload',{cancelable:true});window.dispatchEvent(e);return e.defaultPrevented;}),true);
      assert.equal(await read('safePermitDraftRiskAssessment'),before);
      await b.eval(()=>document.getElementById('saveRiskDraft').click());
      await b.until(()=>document.getElementById('formMessage').dataset.saveState==='saved','risk saved');
      const saved=await read('safePermitDraftRiskAssessment'); await b.goto(RISK);
      assert.match(await b.eval(()=>document.querySelector('.hazard-card:not([data-baseline]) .hazard-name').value),/Falling objects/);
      assert.equal(await read('safePermitDraftRiskAssessment'),saved);
      assert.equal(await b.eval(()=>document.querySelector('[data-baseline] .hazard-name').readOnly),true);
    });
    for (const kind of ['malformed','array','incompatible','wrong workflow','invalid option','invalid calendar','invalid number','legacy','stale']) {
      await t.test('D09–D17: '+kind+' scoped Basic envelope is explicit and byte-preserving',async()=>{
        await b.goto('/worker/tasks/');await reset();await open();basic=await saveBasic();
        const data=structuredClone(basic);
        if(kind==='incompatible')data._draftMeta.version=99;
        if(kind==='wrong workflow')data._draftMeta.context='correction:PTW-OTHER';
        if(kind==='invalid option')data.site='unrelated-site';
        if(kind==='invalid calendar')data.startDate='2099-02-30';
        if(kind==='invalid number')data.workerCount='not-a-number';
        if(kind==='legacy')delete data._draftMeta;
        if(kind==='stale')data._draftMeta.savedAt='2020-01-01T00:00:00.000Z';
        const raw=kind==='malformed'?'{broken':kind==='array'?'[]':JSON.stringify(data);
        await write(keys[0],raw);await open();assert.equal(await read(keys[0]),raw);
        const compatible=['legacy','stale'].includes(kind);
        if(compatible){
          assert.equal(await b.eval(()=>basicInfoForm.inert),true);
          assert.equal(await b.eval(()=>draftRecovery.dataset.recoveryKind),kind);
          await b.eval(()=>recoverDraft.focus());await b.key('Tab');assert.equal(await b.eval(()=>document.activeElement.id),'newDraft');
          await b.key('Tab',true);assert.equal(await b.eval(()=>document.activeElement.id),'recoverDraft');
          for(const type of ['keyDown','keyUp'])await b.command('Input.dispatchKeyEvent',{type,key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:type==='keyDown'?'\r':undefined});assert.equal(await b.eval(()=>basicInfoForm.inert),false);
          assert.equal(await b.eval(()=>draftState.dataset.state),'recovered');assert.equal(await b.eval(()=>document.activeElement.id),'saveDraftButton','recovery leaves keyboard focus on an enabled action');
          assert.equal(await b.eval(ids=>ids.every(id=>id==='description'?document.getElementById(id).readOnly:document.getElementById(id).disabled),fields),true,'recovery never unlocks supervisor scope');assert.equal(await read(keys[0]),raw);
        }else{
          assert.equal(await b.eval(()=>basicInfoForm.hidden || basicInfoForm.style.display==='none' || basicInfoForm.inert),true);
          assert.equal(await b.eval(()=>document.getElementById('recoverDraft').hidden || document.getElementById('draftRecovery').hidden),true);
          if(await b.eval(()=>!newDraft.hidden && !draftRecovery.hidden))await b.eval(()=>newDraft.click());
          assert.equal(await read(keys[0]),raw);assert.equal((await sessions.worker.get('/api/permits')).length,0);
        }
      });
    }
    await t.test('D07/D12: task switching shelves the complete old draft; another account never receives it',async()=>{
      await b.goto('/worker/tasks/');await reset();await open();await saveBasic();await riskEdit('Task A only additional risk');await b.eval(()=>saveRiskDraft.click());
      await b.until(()=>formMessage.dataset.saveState==='saved','task A risk saved');
      const bytes=await read('safePermitDraftRiskAssessment'),basicBytes=await read(keys[0]);
      await open(second.id);assert.equal(await read(keys[0]),null);await saveBasic();
      const shelf=JSON.parse(await read('safePermitDraftTaskShelf:v1'));assert.equal(shelf[task.id].values.safePermitDraftRiskAssessment,bytes);
      await open(task.id);await b.until(()=>!draftRecovery.hidden,'explicit task A recovery');assert.equal(await read(keys[0]),basicBytes);
      await b.eval(()=>recoverDraft.click());await b.goto(RISK);assert.match(await b.eval(()=>document.querySelector('.hazard-card:not([data-baseline]) .hazard-name').value),/Task A only/);
      const ownKey=await b.eval(()=>SafePermitAccountData.key('safePermitDraftBasicInfo'));
      await b.signIn(people.other);await b.goto('/worker/tasks/');assert.equal(await read(keys[0]),null);
      assert.notEqual(await b.eval(()=>SafePermitAccountData.key('safePermitDraftBasicInfo')),ownKey);
      assert.equal(await b.eval(k=>localStorage.getItem(k),ownKey),basicBytes);
      assert.equal((await sessions.other.raw('GET','/api/tasks/'+task.id)).status,404);
      await b.signIn(people.worker);await b.goto('/worker/tasks/');assert.equal(await read(keys[0]),basicBytes);
    });
    await t.test('D18: real returned-permit correction cannot overwrite another correction context',async()=>{
      const returned=await ui.permit('RETURNED',{title:'P9-B correction'});
      await b.goto('/worker/permit-details/?id='+returned.permit.permitNumber);await b.until(()=>!!document.getElementById('correctionAction'),'correction action');
      await b.eval(()=>correctionAction.click());await b.until(()=>location.pathname.includes('basic-info') && !!window.SafePermitDraft,'correction wizard');
      const context=await read('safePermitCorrectionContext'),raw=await read(keys[0]);
      await b.goto(BASIC+'?mode=correction&id=PTW-DIFFERENT');
      assert.equal(await b.eval(()=>basicInfoForm.hidden || basicInfoForm.inert),true);
      assert.equal(await read('safePermitCorrectionContext'),context);assert.equal(await read(keys[0]),raw);
      assert.equal((await sessions.worker.get('/api/permits/'+returned.permit.id)).status,'RETURNED_FOR_CORRECTION');
    });
    await t.test('D19/D25: invalid risk recovery cannot continue; edits during continuation invalidate the saved snapshot',async()=>{
      await b.goto('/worker/tasks/');await reset();await open();await saveBasic();await riskEdit('Incomplete recovered risk');
      await b.eval(()=>{document.querySelector('.hazard-card:not([data-baseline]) .residual-severity').value='';saveRiskDraft.click();});
      await b.until(()=>formMessage.dataset.saveState==='saved','incomplete draft allowed to save');await b.goto(RISK);
      await b.eval(()=>document.getElementById('riskForm').requestSubmit());
      assert.equal(await b.eval(()=>location.pathname),RISK);assert.equal(await b.eval(()=>!!document.querySelector('.is-invalid')),true);
      await b.eval(()=>{const card=document.querySelector('.hazard-card:not([data-baseline])');card.querySelector('.residual-severity').value='4';card.querySelector('.residual-severity').dispatchEvent(new Event('change',{bubbles:true}));document.getElementById('riskForm').requestSubmit();const f=card.querySelector('.control-measures');f.value+=' Additional inspection required.';f.dispatchEvent(new Event('input',{bubbles:true}));});
      await b.until(()=>formMessage.dataset.saveState==='unsaved','edit cancels continuation');
      // Wait on an actual later rendering turn, not an arbitrary sleep or action retry.
      await b.eval(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.equal(await b.eval(()=>location.pathname),RISK);assert.equal((await sessions.worker.get('/api/permits')).filter(p=>p.taskId===task.id).length,0);
    });
    await t.test('D25: a recovered invalid Basic count stays invalid at final submission without unlocking assignment scope',async()=>{
      await b.goto('/worker/tasks/');await reset();await open();const data=await saveBasic();data.workerCount='51';await write(keys[0],data);await open();
      await b.eval(()=>recoverDraft.click());assert.equal(await b.eval(()=>workerCount.disabled),true);assert.equal(await b.eval(()=>workerCount.value),'51');
      await b.eval(()=>saveDraftButton.click());
      await b.goto('/worker/create-permit/review-submit/');await b.eval(()=>{submitConfirmation.checked=true;submitPermitButton.click();});
      await b.until(()=>document.querySelector('#reviewMessage a')?.getAttribute('href')==='../basic-info/#workerCount','invalid recovered count');
      assert.equal(await b.eval(()=>document.activeElement.id),'reviewMessage');assert.equal((await sessions.worker.get('/api/permits')).filter(p=>p.taskId===task.id).length,0);
    });
    await t.test('D07: recovery envelope is opt-in, task-bound and preserved across refresh without a server write',async()=>{
      await b.goto('/worker/tasks/');await reset();await open();const data=await saveBasic(),raw=await read(keys[0]);
      const envelope={base:raw,data,meta:{version:1,context:'new',savedAt:new Date().toISOString()}};
      await write(keys[1],envelope);const recoveredRaw=await read(keys[1]);await open();
      assert.equal(await b.eval(()=>basicInfoForm.inert),true);assert.equal(await b.eval(()=>draftRecovery.hidden),false);
      await b.eval(()=>recoverDraft.click());assert.equal(await b.eval(()=>draftState.dataset.state),'recovered');
      assert.equal(await read(keys[1]),recoveredRaw);assert.equal((await sessions.worker.get('/api/permits')).filter(p=>p.taskId===task.id).length,0);
      await open();assert.equal(await b.eval(()=>basicInfoForm.inert),true);
    });
    await t.test('D24: consumed bytes cannot resubmit; newer concurrent recovery and additional-risk data survive actual submission',async()=>{
      await b.goto('/worker/tasks/');await reset();await open();await saveBasic();await b.goto(RISK);
      await b.eval(()=>riskForm.requestSubmit());await b.until(()=>location.pathname.endsWith('/safety-checklist/'),'checklist');
      await b.eval(()=>{for(const name of new Set([...document.querySelectorAll('input[type=radio]')].map(r=>r.name))){const r=document.querySelector('input[name="'+name+'"][value="'+(name==='loto'?'na':'yes')+'"]');r.click();if(name==='loto'){const t=r.closest('.checklist-item')?.querySelector('textarea');if(t){t.value='No stored energy on this task (test reason)';t.dispatchEvent(new Event('input',{bubbles:true}));}}}workerConfirmation.click();document.getElementById('checklistForm').requestSubmit();});
      await b.until(()=>location.pathname.endsWith('/review-submit/'),'review');
      await b.eval(()=>{
        const original=window.fetch;window.p9bCalls=0;
        window.fetch=function(input,options){if(new URL(typeof input==='string'?input:input.url,location.href).pathname==='/api/permits' && options?.method==='POST'){window.p9bCalls++;return new Promise(resolve=>{window.p9bRelease=()=>resolve(original.call(this,input,options));});}return original.call(this,input,options);};
        submitConfirmation.click();submitPermitButton.click();submitPermitButton.dispatchEvent(new MouseEvent('click',{bubbles:true}));
      });
      await b.until(()=>typeof window.p9bRelease==='function','submission held at real create request');
      const latest=await b.eval(()=>{
        const s=SafePermitAccountData.storage,raw=s.getItem('safePermitDraftBasicInfo'),data=JSON.parse(raw);delete data._draftMeta;
        const recovery=JSON.stringify({base:raw,data,meta:{version:1,context:'new',savedAt:new Date().toISOString()}});
        s.setItem('safePermitDraftBasicInfo:recovery:v1',recovery);
        const risk=JSON.parse(s.getItem('safePermitDraftRiskAssessment'));
        risk.hazards.push({hazard:'Newly recorded access obstruction',controls:'Supervisor inspects the clear access route before any work.',initialLikelihood:3,initialSeverity:3,residualLikelihood:1,residualSeverity:3,initialScore:9,residualScore:3,source:'worker'});
        const riskRaw=JSON.stringify(risk);s.setItem('safePermitDraftRiskAssessment',riskRaw);window.p9bRelease();return {recovery,riskRaw};
      });
      await b.until(async id=>(await(await fetch('/api/permits')).json()).some(p=>p.taskId===id&&p.status==='PENDING_SUPERVISOR_REVIEW'),'server submission completed',task.id);
      await b.until(()=>!!SafePermitAccountData.storage.getItem('safePermitSubmittedDraftReceipt'),'receipt');
      assert.equal(await b.eval(()=>window.p9bCalls),1);assert.equal(await read(keys[1]),latest.recovery);assert.equal(await read('safePermitDraftRiskAssessment'),latest.riskRaw);
      // Simulate an actual reload: the receipt blocks the exact consumed submission,
      // but cannot consume another tab's later recovery bytes.
      await b.goto('/worker/create-permit/review-submit/');await b.eval(()=>{submitConfirmation.checked=true;submitPermitButton.click();});
      await b.until(()=>/already submitted/.test(reviewMessage.textContent),'duplicate refusal after reload');
      assert.equal((await sessions.worker.get('/api/permits')).filter(p=>p.taskId===task.id).length,1);
      await write(keys[1],null);await open();assert.equal(await b.eval(()=>draftRecovery.hidden),true,'exact consumed bytes are not offered');
      await write(keys[1],latest.recovery);await open();assert.equal(await b.eval(()=>draftRecovery.hidden),false);await b.eval(()=>recoverDraft.click());
      assert.equal(await read(keys[1]),latest.recovery);await b.goto(RISK);
      assert.match(await b.eval(()=>document.querySelector('.hazard-card:not([data-baseline]) .hazard-name').value),/Newly recorded/);
      assert.equal(await read('safePermitDraftRiskAssessment'),latest.riskRaw);
    });
    assert.deepEqual(exceptions,[]);
  }finally{off();await ui.stop();}
});
