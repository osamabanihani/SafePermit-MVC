const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {launch}=require('./helpers/browser.cjs');
const {assignedFixture}=require('./helpers/assignment-fixture.cjs');
const {basicInfo}=require('./qa-evidence-fixtures.cjs');

test('Nine worker findings: real update feed, independent task context, immutable scope, truthful controls and distinct outcomes',{timeout:120000},async()=>{
 const root=path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'),b=await launch(root),out=path.join(root,'../../../docs/qa/worker-nine-findings');fs.mkdirSync(out,{recursive:true});
 async function shot(name){const r=await b.command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(r.data,'base64'));}
 try{
  await b.command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await b.goto('/auth/login/');
  await b.eval(async()=>{const passwordCredential=await SafePermitAccounts.createCredential('NineFindings42');localStorage.setItem('safePermitAdminUsers',JSON.stringify([['W','QA Worker','Worker'],['S','QA Supervisor','Supervisor'],['OTHER','Other Worker','Worker']].map(([id,name,role])=>({id,name,role,email:id+'@checks.invalid',status:'Active',createdAt:'2026-11-02T00:00:00Z',mustChangePassword:false,passwordCredential}))));await SafePermitAccounts.signIn('W@checks.invalid','NineFindings42');});
  await b.goto('/worker/tasks/');
  const a=await b.eval(assignedFixture,{basic:{...basicInfo(),workTitle:'Assignment A'},supervisorId:'S'});
  const second=await b.eval(assignedFixture,{basic:{...basicInfo(),workTitle:'Assignment B'},supervisorId:'S'});
  await b.goto('/worker/notifications/');
  assert.equal(await b.eval(()=>document.querySelectorAll('[data-event-id]').length),2);
  assert.equal(await b.eval(()=>document.getElementById('unreadCount').textContent),'2');
  const event=await b.eval(()=>document.querySelector('[data-event-id]').dataset.eventId);
  await b.eval(()=>document.querySelector('[data-event-id] .sp-wt__actions a').click());for(let i=0;i<50&&!await b.eval(()=>!!document.querySelector('.sp-wt-card'));i++)await b.delay(40);await b.goto('/worker/notifications/');
  assert.equal(await b.eval(id=>document.querySelector('[data-event-id="'+id+'"]').dataset.read,event),'true');
  assert.equal(await b.eval(()=>document.getElementById('unreadCount').textContent),'1');
  assert.equal(await b.eval(()=>{const before=SafePermitAccountData.storage.getItem('safePermitWorkerNotificationsRead:v2'),set=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key.includes('safePermitWorkerNotificationsRead:v2'))throw Error('Quota');return set.call(this,key,value);};let failed=false;try{SafePermitWorkerUpdates.mark(SafePermitWorkerUpdates.list().map(e=>e.id));}catch(_){failed=true;}finally{Storage.prototype.setItem=set;}return failed&&SafePermitAccountData.storage.getItem('safePermitWorkerNotificationsRead:v2')===before;}),true);
  await b.eval(a=>{const s=SafePermitAccountData.storage;s.setItem('safePermitDraftBasicInfo',JSON.stringify(a.basicInfo));s.setItem('safePermitDraftRiskAssessment',JSON.stringify(a.riskAssessment));s.setItem('safePermitDraftSafetyChecklist',JSON.stringify(a.safetyChecklist));},a);
  await b.goto('/worker/create-permit/basic-info/?task='+second.basicInfo.assignmentId);
  assert.equal(await b.eval(()=>document.querySelector('.sp-task-switch')),null);
  assert.equal(await b.eval(()=>document.getElementById('basicInfoForm').hidden),false);
  assert.equal(await b.eval(()=>document.getElementById('description').readOnly),true);
  assert.equal(await b.eval(b=>{try{SafePermitAssignments.validateBasic({...b,description:'Changed worker scope'});return false;}catch(_){return true;}},second.basicInfo),true);
  await b.goto('/worker/create-permit/basic-info/?task='+a.basicInfo.assignmentId);await b.eval(()=>document.getElementById('recoverDraft').click());
  assert.equal(await b.eval(()=>JSON.parse(SafePermitAccountData.storage.getItem('safePermitDraftRiskAssessment')).assignmentId),a.basicInfo.assignmentId);
  await b.goto('/worker/create-permit/risk-assessment/');
  assert.equal(await b.eval(()=>document.querySelectorAll('.hazard-card .risk-assessment-phase').length),2);
  assert.match(await b.eval(()=>document.getElementById('riskWorkedExample').textContent),/severity stays 4/);
  assert.match(await b.eval(()=>document.querySelector('.hazard-card label').textContent),/^1\./);
  assert.match(await b.eval(()=>document.querySelector('.risk-assessment-phase h4').textContent),/^2\./);
  await b.eval(()=>{const card=document.querySelector('.hazard-card');[['.initial-likelihood','3'],['.initial-severity','4'],['.residual-likelihood','1'],['.residual-severity','4']].forEach(([selector,value])=>{const el=card.querySelector(selector);el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}));});document.getElementById('saveRiskDraft').click();});
  assert.equal(await b.eval(()=>document.querySelector('.initial-score').textContent),'12');
  assert.equal(await b.eval(()=>document.querySelector('.residual-score').textContent),'4');await b.eval(()=>document.querySelector('.hazard-card').scrollIntoView({block:'start'}));await shot('risk-desktop');
  await b.goto('/worker/create-permit/safety-checklist/');
  await b.eval(()=>{const item=document.querySelector('[data-item=ppe]');item.querySelector('[value=no]').click();item.querySelector('textarea').value='Required PPE is not available';item.querySelector('textarea').dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('saveChecklistDraft').click();});
  assert.match(await b.eval(()=>document.querySelector('[data-item=ppe] .checklist-error').textContent),/not a waiver/);
  assert.equal(await b.eval(()=>JSON.parse(SafePermitAccountData.storage.getItem('safePermitDraftSafetyChecklist')).answers.find(e=>e.item==='ppe').answer),'no');
  assert.equal(await b.eval(()=>document.getElementById('checklistReadiness').dataset.ready),'false');
  // Synthetic existing-record outcomes isolate presentation from the separately tested review commands.
  await b.eval(a=>{const u=SafePermitAccounts.sessionAccount();const statuses=['Approved','Active','Returned for Correction','Rejected','Stopped'];const records=statuses.map((status,i)=>({id:'PTW-'+(6700+i),status,ownerAccountId:u.id,ownerAccountCreatedAt:u.createdAt,basicInfo:a.basicInfo,riskAssessment:a.riskAssessment,safetyChecklist:a.safetyChecklist,submittedAt:'2026-11-02T10:00:00Z',updatedAt:'2026-11-02T11:00:00Z',...(status==='Returned for Correction'?{supervisorDecision:{decision:'return',newStatus:status,reviewedAt:'2026-11-02T11:00:00Z',reviewer:'QA Supervisor',comment:'Clarify the isolation verification'}}:{})}));records.push({...records[0],id:'PTW-6799',ownerAccountId:'OTHER'});localStorage.setItem('safePermitSubmittedPermits',JSON.stringify(records));},a);
  for(const [filter,status]of [['ready','Approved'],['active','Active'],['returned','Returned for Correction'],['rejected','Rejected'],['stopped','Stopped']]){
   await b.goto('/worker/permits/?status='+filter);
   assert.deepEqual(await b.eval(()=>[...document.querySelectorAll('#permitTableBody .permit-item:not(.is-hidden)')].map(e=>e.dataset.lifecycle)),[status]);
  }
  await b.goto('/worker/permit-details/?id=PTW-6702');
  assert.match(await b.eval(()=>document.getElementById('workerNextStep').textContent),/Clarify the isolation verification/);
  assert.equal(await b.eval(()=>document.querySelector('#workerNextStep #correctionAction').textContent),'Open correction form');
  await shot('returned-desktop');
  await b.goto('/worker/permit-details/?id=PTW-6700');assert.match(await b.eval(()=>document.getElementById('workerNextStep').textContent),/awaiting activation/);
  await b.goto('/worker/notifications/');assert.equal(await b.eval(()=>[...document.querySelectorAll('[data-event-id]')].some(e=>e.textContent.includes('PTW-6799'))),false);
  assert.match(await b.eval(()=>document.getElementById('notificationsList').textContent),/Final approval|awaiting activation/);
  await b.command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});await b.eval(()=>{SafePermitTheme.setTheme('dark');SafePermitI18n.setLanguage('ar');});await b.delay(150);
  assert.equal(await b.eval(()=>document.documentElement.scrollWidth>innerWidth+1),false);await b.eval(()=>document.querySelector('#notificationsList .notification-item').scrollIntoView({block:'start'}));await shot('notifications-mobile-ar');
  assert.deepEqual(b.errors,[]);
 }finally{await b.close();}
});
