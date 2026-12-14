const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {launch}=require('./helpers/browser.cjs');
const {basicInfo}=require('./qa-evidence-fixtures.cjs');
test('Activation waits for the start time; closing needs a note and released isolation; the worker can request and withdraw closure',{timeout:120000},async()=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'));
 async function until(fn,arg){for(let i=0;i<100;i++){try{if(await b.eval(fn,arg))return}catch{}await b.delay(50)}throw Error('Timed out '+fn)}
 async function login(email){
  await b.goto('/auth/login/');
  await b.eval(email=>{sessionStorage.clear();document.getElementById('email').value=email;document.getElementById('password').value='AdminDemo42';document.getElementById('loginForm').requestSubmit()},email);
  await until(()=>!/\/auth\/login\//.test(location.pathname)&&!!document.querySelector('.sp-session-account'));
 }
 try{
  await b.goto('/auth/login/');
  await b.eval(async info=>{localStorage.clear();sessionStorage.clear();const cred=await SafePermitAccounts.createCredential('AdminDemo42');
   const mk=(id,name,role,email)=>({id,name,email,phone:'+962790001122',department:'Ops',site:'Factory A',role,status:'Active',createdAt:'2026-10-28T00:00:00Z',createdByAdmin:true,mustChangePassword:false,passwordCredential:cred});
   localStorage.setItem('safePermitAdminUsers',JSON.stringify([mk('A1','Adam Admin','Admin','a@example.test'),mk('W1','Omar Worker','Worker','w@example.test')]));
   const own={ownerAccountId:'W1',ownerAccountCreatedAt:'2026-10-28T00:00:00Z'};
   const live={...info,startDate:'2020-01-01'};
   localStorage.setItem('safePermitSubmittedPermits',JSON.stringify([
    {id:'PTW-QA-FUT',status:'Approved',basicInfo:info,...own},
    {id:'PTW-QA-ACT',status:'Active',basicInfo:live,...own},
    ...[['PTW-QA-L1','Pending Safety Review','yes'],['PTW-QA-L2','Pending Supervisor Review','yes'],['PTW-QA-L3','Pending Safety Review','na']].map(([id,status,loto])=>({id,status,basicInfo:{...live,workTitle:'LOTO '+id},...own,safetyChecklist:{permitId:id,confirmed:true,answers:[{item:'loto',required:true,answer:loto}]}}))]));
   localStorage.setItem('safepermit:safety-suite:v1:isolations',JSON.stringify([{id:'ISO-QA-1',title:'Panel isolation',permitId:'PTW-QA-ACT',status:'Verified',controls:'Zero energy tested',owner:'Verifier',area:'Panel 3'}]));
  },basicInfo());
  // Worker: an Active permit shows the final report form; the report is saved, can be withdrawn and filed again.
  const fill=note=>b.eval(note=>{const f=document.querySelector('#workerCompletionReport form');const choose=(n,v)=>f.querySelector('input[name="'+n+'"][value="'+v+'"]').click();choose('workCompleted','yes');choose('unplannedHad','none');choose('incidentLevel','none');f.elements.siteSafe.click();f.elements.notes.value=note;f.requestSubmit()},note);
  await login('w@example.test');
  await b.goto('/worker/permit-details/?id=PTW-QA-ACT');await until(()=>!!document.querySelector('#workerCompletionReport form'));
  await b.eval(()=>document.querySelector('#workerCompletionReport form').requestSubmit());
  assert.match(await b.eval(()=>document.querySelector('.sp-cr__feedback').textContent),/need your attention/);
  await fill('Panel work finished, area cleaned and tools removed.');
  await until(()=>!!document.querySelector('#workerCompletionReport .sp-cr__summary'));
  const saved=await b.eval(async()=>{const p=await SafePermitData.repository.getPermit('PTW-QA-ACT');return {status:p.status,report:p.completionReport?.status,note:p.closureRequest?.note,trail:p.auditTrail.map(e=>e.type)}});
  assert.equal(saved.status,'Active');assert.equal(saved.report,'Submitted');assert.match(saved.note,/Panel work finished/);assert.deepEqual(saved.trail,['COMPLETION_REPORT_SUBMITTED']);
  await b.eval(()=>document.querySelector('#workerCompletionReport .sp-btn--secondary').click());
  await until(()=>!!document.querySelector('#workerCompletionReport form'));
  assert.deepEqual(await b.eval(async()=>{const p=await SafePermitData.repository.getPermit('PTW-QA-ACT');return [p.completionReport,p.closureRequest]}),[null,null]);
  await fill('Panel work finished, area cleaned and tools removed.');
  await until(()=>!!document.querySelector('#workerCompletionReport .sp-cr__summary'));
  // Admin: activation is blocked until the scheduled start, in the UI and in the data layer.
  await login('a@example.test');
  await b.goto('/admin/active-permits/');await until(()=>document.querySelectorAll('.active-card').length>=2);
  assert.equal(await b.eval(()=>{const btn=document.querySelector('[data-action=activate][data-id="PTW-QA-FUT"]');return btn.disabled&&/scheduled to start/.test(btn.title)}),true);
  const blocked=await b.eval(async()=>{try{const p=await SafePermitData.repository.getPermit('PTW-QA-FUT');await SafePermitData.repository.savePermit({...p,status:'Active'});return 'saved'}catch(e){return e.message}});
  assert.match(blocked,/scheduled to start.*not allowed before then/);
  // The worker's request is visible on the card.
  assert.match(await b.eval(()=>document.querySelector('.active-report').textContent),/Final report submitted/);
  // Closing: a note is required, and isolation must be released first.
  const close=note=>b.eval(async note=>{
   if(!document.querySelector('.active-cancel textarea'))document.querySelector('[data-action=close][data-id="PTW-QA-ACT"]').click();
   document.querySelector('.active-cancel textarea').value=note;document.querySelector('[data-action=confirm-close]').click();},note);
  await close('too short');
  await until(()=>document.getElementById('activationFeedback').dataset.state==='error'||/closure note/.test(document.getElementById('activationFeedback').textContent));
  assert.match(await b.eval(()=>document.getElementById('activationFeedback').textContent),/closure note/i);
  await close('Work completed and the panel area left clean and safe.');
  await until(()=>/Isolation is still applied/.test(document.getElementById('activationFeedback').textContent));
  assert.equal(await b.eval(async()=>(await SafePermitData.repository.getPermit('PTW-QA-ACT')).status),'Active');
  await b.eval(async()=>{const [iso]=await SafePermitSafety.list('isolations');await SafePermitSafety.upsert('isolations',{...iso,status:'Closed'})});
  // A refused/uncertain mutation is followed by a current read before retry.
  await b.eval(()=>[...document.querySelectorAll('.admin-active-header button')].find(button=>/Refresh permits/.test(button.textContent)).click());
  await until(()=>!!document.querySelector('[data-action=confirm-close]:not(:disabled)'));
  await close('Work completed and the panel area left clean and safe.');
  await until(async()=>(await SafePermitData.repository.getPermit('PTW-QA-ACT')).status==='Closed');
  const closed=await b.eval(async()=>{const p=await SafePermitData.repository.getPermit('PTW-QA-ACT');return {note:p.closureNote,trail:p.auditTrail.map(e=>e.type)}});
  assert.match(closed.note,/panel area left clean/);assert.ok(closed.trail.includes('PERMIT_CLOSED'));
  // LOTO confirmed in the checklist needs a recorded isolation from the safety stage on, but never blocks the supervisor stage.
  const lotoBlocked=await b.eval(async()=>Object.fromEntries(await Promise.all(['PTW-QA-L1','PTW-QA-L2','PTW-QA-L3'].map(async id=>[id,(await SafePermitWorkflow.getReview(id)).blockers.some(x=>/LOTO/.test(x))]))));
  assert.deepEqual(lotoBlocked,{'PTW-QA-L1':true,'PTW-QA-L2':false,'PTW-QA-L3':false});
  assert.deepEqual(b.errors,[]);
 }finally{await b.close()}
});
