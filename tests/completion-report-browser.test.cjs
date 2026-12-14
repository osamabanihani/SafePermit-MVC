const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {launch}=require('./helpers/browser.cjs');
test('Final work report: validation, incident hand-off, supervisor decision, resubmission, and the Admin close rule',{timeout:150000},async()=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'));
 async function until(fn,arg){for(let i=0;i<120;i++){try{if(await b.eval(fn,arg))return}catch{}await b.delay(50)}throw Error('Timed out '+fn)}
 async function login(email,page){
  await b.goto('/auth/login/');
  await b.eval(email=>{sessionStorage.clear();document.getElementById('email').value=email;document.getElementById('password').value='AdminDemo42';document.getElementById('loginForm').requestSubmit()},email);
  await until(()=>!/\/auth\/login\//.test(location.pathname)&&!!document.querySelector('.sp-session-account'));
  await b.goto(page);await until(()=>!!window.SafePermitCompletion);
 }
 const call=(expr)=>b.eval(async expr=>{try{return {ok:true,value:await (new Function('return (async()=>{'+expr+'})()'))()}}catch(e){return {ok:false,message:e.message}}},expr);
 try{
  await b.goto('/auth/login/');
  await b.eval(async()=>{localStorage.clear();sessionStorage.clear();const cred=await SafePermitAccounts.createCredential('AdminDemo42');const C='2026-10-28T00:00:00Z';
   const mk=(id,name,role,email)=>({id,name,email,phone:'+962790001122',department:'Ops',site:'Factory A',role,status:'Active',createdAt:C,createdByAdmin:true,mustChangePassword:false,passwordCredential:cred});
   localStorage.setItem('safePermitAdminUsers',JSON.stringify([mk('A1','Adam Admin','Admin','a@example.test'),mk('S1','Sam Supervisor','Supervisor','s@example.test'),mk('S2','Other Supervisor','Supervisor','s2@example.test'),mk('W1','Omar Worker','Worker','w@example.test')]));
   const basic={permitType:'electrical',workTitle:'Panel job',description:'d',site:'factory-a',area:'electrical-room',supervisor:'S1',supervisorAccountId:'S1',supervisorAccountCreatedAt:C,workerCount:'1',assignmentId:'T1',startDate:'2020-01-01',startTime:'08:00',endDate:'2099-01-01',endTime:'16:00'};
   const hazards=[{hazard:'Stored energy',controls:'Lock out and test dead',initialScore:12,residualScore:4},{hazard:'Fall from steps',controls:'Rated platform',initialScore:9,residualScore:3}];
   const own={ownerAccountId:'W1',ownerAccountCreatedAt:C,riskAssessment:{hazards}};
   localStorage.setItem('safePermitSubmittedPermits',JSON.stringify([
    {id:'PTW-CR-1',status:'Active',basicInfo:basic,...own},
    {id:'PTW-CR-2',status:'Active',basicInfo:{...basic,workTitle:'No report job'},...own},
    {id:'PTW-CR-3',status:'Expired',basicInfo:{...basic,workTitle:'Expired job',endDate:'2021-01-01'},...own}]));});
  const good={workCompleted:'yes',hazards:[{controlsWorked:'yes',comment:''},{controlsWorked:'partly',comment:'Platform wobbled, held it with a second person.'}],unplannedHad:'none',unplannedDescription:'',incidentLevel:'near-miss',incidentDescription:'Tool slipped and fell, nobody was below.',siteSafe:true,notes:'Done.'};
  // Worker: validation points at each problem.
  await login('w@example.test','/worker/permit-details/?id=PTW-CR-1');
  const bad=await call("const v=SafePermitCompletion.validate({workCompleted:'yes',hazards:[{controlsWorked:'no',comment:'x'},{controlsWorked:'yes'}],unplannedHad:'yes',unplannedDescription:'',incidentLevel:'incident',incidentDescription:'short',siteSafe:false},await SafePermitData.repository.getPermit('PTW-CR-1'));return Object.keys(v.errors).sort()");
  assert.deepEqual(bad.value,['hazard0','incident','siteSafe','unplanned']);
  // A real submission stores the report, hands the near miss to the safety register and keeps an audit trail.
  const sent=await call("const p=await SafePermitCompletion.submit('PTW-CR-1',"+JSON.stringify(good)+");const inc=await SafePermitSafety.list('incidents');return {status:p.status,state:p.completionReport.status,revision:p.completionReport.revision,by:p.completionReport.submittedById,note:p.closureRequest.note,incidents:inc.filter(i=>i.permitId==='PTW-CR-1').map(i=>i.status),trail:p.auditTrail.map(e=>e.type)}");
  assert.deepEqual(sent.value,{status:'Active',state:'Submitted',revision:1,by:'W1',note:'Done. · Work completed'.replace('Done. · Work completed','Work completed · Done.'),incidents:['Open'],trail:['COMPLETION_REPORT_SUBMITTED']});
  assert.match((await call("await SafePermitCompletion.submit('PTW-CR-1',"+JSON.stringify(good)+")")).message,/already submitted/);
  // Another supervisor cannot review it; the assigned one must explain a return.
  await login('s2@example.test','/supervisor/permit-details/?id=PTW-CR-1');
  assert.match((await call("await SafePermitCompletion.review('PTW-CR-1','acknowledge','')")).message,/not found|another supervisor|assigned/i);
  await login('s@example.test','/supervisor/permit-details/?id=PTW-CR-1');
  await until(()=>!!document.getElementById('reportReviewComment'));
  assert.match((await call("await SafePermitCompletion.review('PTW-CR-1','return','no')")).message,/5 characters/);
  await b.eval(()=>{document.getElementById('reportReviewComment').value='Which platform was used?';[...document.querySelectorAll('#supervisorCompletionReport .sp-btn--secondary')][0].click()});
  await until(async()=>(await SafePermitData.repository.getPermit('PTW-CR-1')).completionReport.status==='Returned');
  assert.equal(await call("return (await SafePermitData.repository.getPermit('PTW-CR-1')).closureRequest").then(r=>r.value),null);
  // The worker sees the question, answers, and the report is filed again as revision 2 without a second incident.
  await login('w@example.test','/worker/permit-details/?id=PTW-CR-1');
  await until(()=>/Which platform was used\?/.test(document.getElementById('workerCompletionReport').textContent)&&!!document.querySelector('#workerCompletionReport form'));
  const again=await call("const p=await SafePermitCompletion.submit('PTW-CR-1',"+JSON.stringify({...good,notes:'Platform B, rated 150 kg.'})+");const inc=await SafePermitSafety.list('incidents');return {revision:p.completionReport.revision,history:p.completionReport.history.length,incidents:inc.filter(i=>i.permitId==='PTW-CR-1').length,trail:p.auditTrail.map(e=>e.type).slice(-1)[0]}");
  assert.deepEqual(again.value,{revision:2,history:1,incidents:1,trail:'COMPLETION_REPORT_RESUBMITTED'});
  await login('s@example.test','/supervisor/permit-details/?id=PTW-CR-1');await until(()=>!!document.getElementById('reportReviewComment'));
  await b.eval(()=>[...document.querySelectorAll('#supervisorCompletionReport .sp-btn--primary')][0].click());
  await until(async()=>(await SafePermitData.repository.getPermit('PTW-CR-1')).completionReport.status==='Acknowledged');
  assert.deepEqual(await call("const p=await SafePermitData.repository.getPermit('PTW-CR-1');return [SafePermitCompletion.canClose(p),p.completionReport.review.reviewerAccountId]").then(r=>r.value),[true,'S1']);
  // No report yet: a named-task permit cannot close plainly, but can with the recorded exception.
  assert.deepEqual(await call("const p=await SafePermitData.repository.getPermit('PTW-CR-2');return [SafePermitCompletion.requiredToClose(p),SafePermitCompletion.canClose(p)]").then(r=>r.value),[true,false]);
  await login('a@example.test','/admin/active-permits/?q=PTW-CR-2');await until(()=>!!document.querySelector('[data-action=close][data-id="PTW-CR-2"]'));
  await b.eval(()=>document.querySelector('[data-action=close][data-id="PTW-CR-2"]').click());await until(()=>!!document.querySelector('.active-cancel input[name=withoutReport]'));
  await b.eval(()=>{const f=document.querySelector('.active-cancel');f.querySelector('textarea').value='Worker unreachable; work verified on site.';f.querySelector('input[name=withoutReport]').click();f.querySelector('[data-action=confirm-close]').click()});
  await until(async()=>(await SafePermitData.repository.getPermit('PTW-CR-2')).status==='Closed');
  assert.deepEqual(await call("const p=await SafePermitData.repository.getPermit('PTW-CR-2');return [p.closedWithoutReport,p.auditTrail.slice(-1)[0].withoutReport]").then(r=>r.value),[true,true]);
  // An expired permit can still be reported on, and the supervisor can acknowledge it.
  await login('w@example.test','/worker/permit-details/?id=PTW-CR-3');
  assert.equal((await call("return (await SafePermitCompletion.submit('PTW-CR-3',"+JSON.stringify({...good,incidentLevel:'none',incidentDescription:''})+")).completionReport.status")).value,'Submitted');
  await login('s@example.test','/supervisor/permit-details/?id=PTW-CR-3');
  assert.equal((await call("return (await SafePermitCompletion.review('PTW-CR-3','acknowledge','')).completionReport.status")).value,'Acknowledged');
  assert.deepEqual(b.errors,[]);
 }finally{await b.close()}
});
