const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {launch}=require('./helpers/browser.cjs');const {assignedFixture}=require('./helpers/assignment-fixture.cjs');const {basicInfo,safety}=require('./qa-evidence-fixtures.cjs');

test('Created-account workflow: return by every reviewer, correction cycles, approvals, activation and closure',async t=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'));
 let id;
 // The original 92-navigation chain is nine bounded business cases, not a page-latency SLO.
 const step=async(name,body)=>{let completed=false;await t.test(name,{timeout:100000},async()=>{await body();completed=true;});assert.ok(completed,'Workflow stage did not complete: '+name);};
 async function until(fn){for(let i=0;i<140;i++){try{if(await b.eval(fn))return}catch{}await b.delay(40)}throw Error('Timed out: '+fn)}
 async function login(role){
  await b.goto('/auth/login/');assert.equal(await b.eval(async role=>(await SafePermitAccounts.signIn(role+'@example.test','WorkflowSecret42')).ok,role),true);
  await b.goto('/'+role+'/dashboard/');
 }
 async function submit(){await b.goto('/worker/create-permit/review-submit/');await b.eval(()=>{document.getElementById('submitConfirmation').click();document.getElementById('submitPermitButton').click()});await until(()=>!document.getElementById('successModal').hidden);}
 async function state(id){return b.eval(id=>SafePermitData.getPermit(id),id)}
 async function decide(role,id,action){
  await login(role);if(role==='safety'&&action==='approve')await b.eval(id=>localStorage.setItem('safepermit:safety-suite:v1:isolations',JSON.stringify([{id:'ISO-QA-1',title:'Panel isolation',permitId:id,status:'Verified',controls:'Zero energy tested',owner:'Verifier',area:'Panel 3'}])),id);const queue=role==='admin'?'pending-permits':'review-queue';await b.goto('/'+role+'/'+queue+'/?q='+id);
  const href=await b.eval(id=>[...document.querySelectorAll('main a[href]')].find(a=>a.href.includes('/review-permit/')&&new URL(a.href).searchParams.get('id')===id)?.href,id);
  assert.ok(href,'Permit must appear in '+role+' queue');const url=new URL(href);await b.goto(url.pathname+url.search);
  await b.eval(({role,action})=>{document.querySelector('input[type=radio][value='+action+']').click();document.getElementById({supervisor:'reviewComment',safety:'safetyComment',admin:'adminComment'}[role]).value='Synthetic reviewer checked the current scope, evidence and controls';document.querySelectorAll('input[type=checkbox]').forEach(n=>n.checked=true);document.getElementById('submitDecisionButton').click()},{role,action});
  await until(()=>!document.getElementById('decisionModal').hidden);
  const p=await state(id);assert.equal(p[role+'Decision'].decision,action);assert.equal(p[role+'Decision'].reviewer,'Workflow '+role);assert.equal(p[role+'Decision'].reviewerAccountId,'WORKFLOW-'+role);
 }
 try{
  await step('New accounts, initial submission and notification persistence',async()=>{
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await b.goto('/auth/login/');
  await b.eval(async()=>{localStorage.clear();sessionStorage.clear();const credential=await SafePermitAccounts.createCredential('WorkflowSecret42');const labels={worker:'Worker',supervisor:'Supervisor',safety:'Safety Officer',admin:'Admin'};
   localStorage.setItem('safePermitAdminUsers',JSON.stringify(Object.entries(labels).map(([role,label])=>({id:'WORKFLOW-'+role,name:'Workflow '+role,email:role+'@example.test',role:label,status:'Active',createdByAdmin:true,mustChangePassword:false,createdAt:'2026-10-29T00:00:00Z',passwordCredential:credential}))));
  });
  await login('supervisor');await b.goto('/supervisor/history/');assert.equal(await b.eval(()=>Number(document.getElementById('totalReviews').textContent)),0);
  await b.goto('/supervisor/notifications/');assert.equal(await b.eval(()=>document.querySelectorAll('.notification-item').length),0);
  await login('admin');await b.goto('/admin/notifications/');assert.equal(await b.eval(()=>document.querySelectorAll('.notification-card').length),0);
  await login('worker');await b.goto('/worker/create-permit/basic-info/');
  const initial=await b.eval(assignedFixture,{basic:basicInfo({startDate:'2020-01-01'}),supervisorId:'WORKFLOW-supervisor'});
  await b.eval(data=>{const storage=SafePermitAccountData.storage;storage.setItem('safePermitDraftBasicInfo',JSON.stringify(data.basicInfo));storage.setItem('safePermitDraftRiskAssessment',JSON.stringify(data.riskAssessment));storage.setItem('safePermitDraftSafetyChecklist',JSON.stringify(data.safetyChecklist));},initial);
  await submit();id=await b.eval(()=>SafePermitData.readPermits()[0].id);assert.equal((await state(id)).ownerAccountId,'WORKFLOW-worker');
  await login('supervisor');await b.goto('/supervisor/notifications/');assert.equal(await b.eval(()=>document.querySelectorAll('.notification-item').length),1);
  await b.eval(()=>{window.originalWrite=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key.startsWith('safePermitSupervisorNotificationReadIndexes'))throw Error('Synthetic quota');return originalWrite.call(this,key,value)};document.querySelector('[data-mark-read]').click()});
  assert.equal(await b.eval(()=>Number(document.getElementById('unreadCount').textContent)),1);assert.match(await b.eval(()=>document.getElementById('notificationReadFeedback').textContent),/not saved/);
  await b.eval(()=>Storage.prototype.setItem=originalWrite);
  await b.eval(()=>document.querySelector('[data-mark-read]').click());await b.goto('/supervisor/notifications/');assert.equal(await b.eval(()=>Number(document.getElementById('unreadCount').textContent)),0);
  });
  const roles=['supervisor','safety','admin'];
  for(let index=0;index<roles.length;index++){
   await step(roles[index]+' return and worker correction preserves review history',async()=>{
   for(const role of roles.slice(0,index))await decide(role,id,'approve');
   await decide(roles[index],id,'return');assert.equal((await state(id)).status,'Returned for Correction');
   await login('worker');await b.goto('/worker/permit-details/?id='+id);assert.equal(await b.eval(()=>document.getElementById('correctionAction').hidden),false);
   await b.eval(()=>document.getElementById('correctionAction').click());await until(()=>location.pathname.includes('/basic-info/')&&!!window.SafePermitAccountData);
   await submit();const p=await state(id);assert.equal(p.revision,index+2);assert.equal(p.workflowHistory.length,index+1);
   for(const role of roles)assert.equal(p[role+'Decision'],null);
   });
  }
  await step('Ordered approvals and explicit activation',async()=>{
  for(const role of roles)await decide(role,id,'approve');
  assert.equal((await state(id)).status,'Approved');
  await b.goto('/admin/active-permits/?q='+id);await until(()=>document.querySelector('[data-readiness]')?.dataset.state==='ready');
  await b.eval(id=>document.querySelector('[data-action=activate][data-id="'+id+'"]').click(),id);await until(()=>SafePermitData.readPermits()[0].status==='Active');
  });
  // The worker files the final report, the supervisor acknowledges it, the safety officer releases the isolation; only then can the admin close.
  await step('Worker final report and closure refusal before acknowledgment',async()=>{
  await login('worker');await b.goto('/worker/permit-details/?id='+id);await until(()=>!!document.querySelector('#workerCompletionReport form'));
  await b.eval(()=>{const f=document.querySelector('#workerCompletionReport form');const choose=(n,v)=>f.querySelector('input[name="'+n+'"][value="'+v+'"]').click();choose('workCompleted','yes');choose('hazard0','yes');choose('unplannedHad','none');choose('incidentLevel','none');f.elements.siteSafe.click();f.elements.notes.value='Work finished and the area cleaned.';f.requestSubmit()});
  await until(()=>!!document.querySelector('#workerCompletionReport .sp-cr__summary'));
  await login('admin');await b.goto('/admin/active-permits/?q='+id);await until(()=>!!document.querySelector('.active-report[data-state=submitted]'));
  // Not acknowledged yet: the close form asks for the recorded exception and the saved record refuses a plain close.
  await b.eval(id=>document.querySelector('[data-action=close][data-id="'+id+'"]').click(),id);await until(()=>!!document.querySelector('.active-cancel input[name=withoutReport]'));
  await b.eval(()=>{document.querySelector('.active-cancel textarea').value='Work completed and the area left clean and safe.';document.querySelector('[data-action=confirm-close]').click()});
  await until(()=>/Tick the box to close without one/.test(document.querySelector('.active-cancel').textContent));
  });
  await step('Supervisor acknowledgment does not bypass applied isolation',async()=>{
  await login('supervisor');await b.goto('/supervisor/permit-details/?id='+id);await until(()=>!!document.getElementById('reportReviewComment'));
  await b.eval(()=>[...document.querySelectorAll('#supervisorCompletionReport .sp-btn--primary')][0].click());
  await until(async()=>(await SafePermitData.repository.getPermit(new URLSearchParams(location.search).get('id'))).completionReport.status==='Acknowledged');
  await login('admin');await b.goto('/admin/active-permits/?q='+id);await until(()=>!!document.querySelector('.active-report[data-state=acknowledged]'));
  await b.eval(id=>document.querySelector('[data-action=close][data-id="'+id+'"]').click(),id);await until(()=>!!document.querySelector('.active-cancel textarea'));
  await b.eval(()=>{document.querySelector('.active-cancel textarea').value='Work completed and the area left clean and safe.';document.querySelector('[data-action=confirm-close]').click()});
  await until(()=>/Isolation is still applied/.test(document.getElementById('activationFeedback').textContent));
  });
  await step('Isolation release, Admin closure and role histories',async()=>{
  await login('safety');await b.eval(()=>{const k='safepermit:safety-suite:v1:isolations';localStorage.setItem(k,JSON.stringify(JSON.parse(localStorage.getItem(k)).map(i=>({...i,status:'Closed'}))))});
  await login('admin');await b.goto('/admin/active-permits/?q='+id);await until(()=>!!document.querySelector('[data-action=close]'));
  await b.eval(id=>document.querySelector('[data-action=close][data-id="'+id+'"]').click(),id);await until(()=>!!document.querySelector('.active-cancel textarea'));await b.eval(id=>{document.querySelector('.active-cancel textarea').value='Work completed and the area left clean and safe.';document.querySelector('[data-action=confirm-close][data-id="'+id+'"]').click()},id);await until(()=>SafePermitData.readPermits()[0].status==='Closed');
  assert.equal((await state(id)).workflowHistory.length,3);
  await login('supervisor');await b.goto('/supervisor/history/');assert.equal(await b.eval(()=>Number(document.getElementById('totalReviews').textContent)),4);
  await b.goto('/supervisor/profile/');assert.deepEqual(await b.eval(()=>[...document.querySelectorAll('.profile-stats strong')].map(n=>Number(n.textContent))),[0,0,3,1]);
  await login('worker');await b.goto('/worker/permit-details/?id='+id);assert.equal(await b.eval(()=>document.getElementById('correctionAction').hidden),true);
  });
  await step('Unverifiable safety storage fails closed',async()=>{
  await login('safety');await b.goto('/safety/risk-command-center/#risks');
  await b.eval(async()=>{await SafePermitSafety.upsert('risks',{title:'Visible synthetic record',severity:2,likelihood:2});localStorage.setItem('safepermit:safety-suite:v1:gates','{broken')});
  await until(()=>document.getElementById('suite-list').textContent.includes('Visible synthetic record'));
  await b.eval(()=>{location.hash='gates'});await until(()=>!document.getElementById('suite-error').hidden);
  assert.equal(await b.eval(()=>document.getElementById('suite-list').children.length),0);assert.match(await b.eval(()=>document.getElementById('suite-error').textContent),/Unverifiable safety records/);
  assert.deepEqual(b.errors,[]);
  });
 }finally{await b.close()}
});
