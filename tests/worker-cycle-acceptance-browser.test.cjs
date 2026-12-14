const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {launch}=require('./helpers/browser.cjs');
const {assignedFixture}=require('./helpers/assignment-fixture.cjs');
const {basicInfo}=require('./qa-evidence-fixtures.cjs');

test('Worker acceptance: independent task drafts, stale evidence, honest checklist readiness and contextual lists',{timeout:120000},async()=>{
 const root=path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'),b=await launch(root),out=path.join(root,'../../../docs/qa/worker-cycle-acceptance');fs.mkdirSync(out,{recursive:true});
 async function shot(name){const image=await b.command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(image.data,'base64'));}
 try{
  await b.command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await b.goto('/auth/login/');
  await b.eval(async()=>{const passwordCredential=await SafePermitAccounts.createCredential('AcceptanceScope42');localStorage.setItem('safePermitAdminUsers',JSON.stringify([['W','QA Worker','Worker'],['S','QA Supervisor','Supervisor']].map(([id,name,role])=>({id,name,role,email:id+'@qa.invalid',status:'Active',createdAt:'2026-11-02T00:00:00Z',mustChangePassword:false,passwordCredential}))));await SafePermitAccounts.signIn('W@qa.invalid','AcceptanceScope42');});
  await b.goto('/worker/tasks/');
  const a=await b.eval(assignedFixture,{basic:{...basicInfo(),workTitle:'Task A isolated inspection'},supervisorId:'S'});
  const c=await b.eval(assignedFixture,{basic:{...basicInfo(),workTitle:'Task B visual inspection'},supervisorId:'S'});
  await b.eval(a=>{const s=SafePermitAccountData.storage;s.setItem('safePermitDraftBasicInfo',JSON.stringify(a.basicInfo));s.setItem('safePermitDraftRiskAssessment',JSON.stringify(a.riskAssessment));s.setItem('safePermitDraftSafetyChecklist',JSON.stringify(a.safetyChecklist));},a);
  await b.goto('/worker/create-permit/basic-info/?task='+c.basicInfo.assignmentId);
  assert.equal(await b.eval(()=>document.getElementById('basicInfoForm').hidden),false);
  assert.equal(await b.eval(()=>document.querySelector('.sp-task-switch')),null);
  await b.goto('/worker/create-permit/basic-info/?task='+c.basicInfo.assignmentId);
  assert.equal(await b.eval(()=>document.getElementById('titleCounter').textContent),'Task B visual inspection'.length+' / 80');
  await b.eval(c=>{const s=SafePermitAccountData.storage;s.setItem('safePermitDraftBasicInfo',JSON.stringify(c.basicInfo));},c);
  await b.goto('/worker/permits/?status=draft');
  assert.equal(await b.eval(()=>document.querySelectorAll('#permitTableBody .permit-item:not(.is-hidden)').length),2);
  await b.goto('/worker/create-permit/basic-info/?task='+a.basicInfo.assignmentId);
  assert.equal(await b.eval(()=>document.querySelector('.sp-task-switch')),null);
  await b.goto('/worker/create-permit/basic-info/?task='+a.basicInfo.assignmentId);
  assert.deepEqual(await b.eval(()=>JSON.parse(SafePermitAccountData.storage.getItem('safePermitDraftRiskAssessment'))),a.riskAssessment);
  await b.eval(()=>document.getElementById('recoverDraft').click());
  assert.equal(await b.eval(()=>document.getElementById('draftState').hidden),false);
  await shot('basic-desktop');
  // A failed switch never discards the source working copy.
  assert.equal(await b.eval(id=>{const store=Storage.prototype.setItem,prior=SafePermitAccountData.storage.getItem('safePermitDraftBasicInfo');Storage.prototype.setItem=function(key,value){if(key.startsWith('safePermitDraftTaskShelf:'))throw Error('Quota');return store.call(this,key,value);};let failed=false;try{SafePermitAssignments.switchDraft(id);}catch(_){failed=true;}finally{Storage.prototype.setItem=store;}return failed&&SafePermitAccountData.storage.getItem('safePermitDraftBasicInfo')===prior;},c.basicInfo.assignmentId),true);
  assert.equal(await b.eval(id=>{const store=Storage.prototype.setItem,s=SafePermitAccountData.storage,basic=JSON.parse(s.getItem('safePermitDraftBasicInfo'));basic.description+=' source update';s.setItem('safePermitDraftBasicInfo',JSON.stringify(basic));const prior=s.getItem('safePermitDraftBasicInfo');Storage.prototype.setItem=function(key,value){if(key.startsWith('safePermitDraftTaskShelf:'))return;return store.call(this,key,value);};let failed=false,unchanged=false;try{SafePermitAssignments.switchDraft(id);}catch(_){failed=true;unchanged=s.getItem('safePermitDraftBasicInfo')===prior;}finally{Storage.prototype.setItem=store;s.setItem('safePermitDraftBasicInfo',JSON.stringify({...basic,description:basic.description.replace(' source update','')}));}return failed&&unchanged;},c.basicInfo.assignmentId),true,'An unconfirmed backup must not permit a task switch');
  await b.goto('/worker/create-permit/safety-checklist/');
  await b.eval(()=>{const items=[...document.querySelectorAll('.checklist-item')];items.forEach(item=>item.querySelector('[value=yes]').click());items[0].querySelector('[value=no]').click();document.getElementById('workerConfirmation').checked=false;});
  assert.equal(await b.eval(()=>document.getElementById('progressPercent').textContent),'100%');
  assert.equal(await b.eval(()=>document.getElementById('progressPercent').parentElement.querySelector('span').textContent),'Answered');
  assert.equal(await b.eval(()=>document.getElementById('checklistReadiness').dataset.ready),'false');
  assert.match(await b.eval(()=>document.getElementById('checklistReadiness').textContent),/unresolved/);
  await shot('checklist-desktop');
  await b.eval(()=>{document.querySelector('.checklist-item [value=yes]').click();const item=document.querySelector('[data-item=lighting]');item.querySelector('[value=no]').click();item.querySelector('textarea').value='Temporary task lighting arranged; reviewer to confirm';item.querySelector('textarea').dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('workerConfirmation').click();});
  assert.equal(await b.eval(()=>document.getElementById('checklistReadiness').dataset.ready),'true');
  // Edited scope cannot show old answers as if assessed against the new Basic Info.
  const checklistBefore=await b.eval(()=>SafePermitAccountData.storage.getItem('safePermitDraftSafetyChecklist'));
  await b.eval(()=>{const s=SafePermitAccountData.storage,v=JSON.parse(s.getItem('safePermitDraftBasicInfo'));v.description+=' changed';s.setItem('safePermitDraftBasicInfo',JSON.stringify(v));document.getElementById('saveChecklistDraft').click();});
  assert.equal(await b.eval(()=>document.getElementById('formMessage').dataset.saveState),'failed','An old tab cannot save answers under a changed work scope');
  assert.equal(await b.eval(()=>SafePermitAccountData.storage.getItem('safePermitDraftSafetyChecklist')),checklistBefore);
  await b.goto('/worker/create-permit/safety-checklist/');assert.equal(await b.eval(()=>document.querySelectorAll('.checklist-item input:checked').length),0);
  await b.eval(()=>{const actor=SafePermitAccounts.sessionAccount();localStorage.setItem('safePermitSubmittedPermits',JSON.stringify([{id:'PTW-QA-UNKNOWN-RISK',status:'Pending Supervisor Review',ownerAccountId:actor.id,ownerAccountCreatedAt:actor.createdAt,basicInfo:{workTitle:'Synthetic incomplete evidence',permitType:'general',site:'QA site',area:'QA area'}}]));});
  await b.goto('/worker/permits/');assert.equal(await b.eval(()=>document.querySelector('#permitTableBody [data-lifecycle="Pending Supervisor Review"]').dataset.risk),'unknown','Missing risk evidence is not Low');
  await b.goto('/worker/permits/?status=active&q=missing');
  assert.equal(await b.eval(()=>document.querySelector('.permits-header h1').textContent),'Active work');
  await b.eval(()=>document.querySelector('.sp-list-feedback button').click());
  assert.equal(await b.eval(()=>new URLSearchParams(location.search).get('status')),'active');
  await b.delay(100);assert.match(await b.eval(()=>document.querySelector('.sp-list-feedback p').textContent),/No active work/);
  await b.command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});
  await b.eval(()=>{SafePermitTheme.setTheme('dark');SafePermitI18n.setLanguage('ar');});await b.delay(200);
  assert.equal(await b.eval(()=>document.documentElement.scrollWidth>innerWidth+1),false);await shot('active-mobile-ar');
  await b.goto('/worker/tasks/');assert.equal(await b.eval(()=>document.documentElement.scrollWidth>innerWidth+1),false);assert.equal(await b.eval(()=>document.querySelector('.active-mobile-top > span').textContent),'مساحة العامل');assert.equal(await b.eval(()=>document.querySelector('.active-mobile-top button').textContent.trim()),'');await shot('tasks-mobile-ar');
  assert.deepEqual(b.errors,[]);
 }finally{await b.close();}
});
