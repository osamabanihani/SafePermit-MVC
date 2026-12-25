const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {launch}=require('./helpers/browser.cjs');const {assignedFixture}=require('./helpers/assignment-fixture.cjs');
const {safety,basicInfo}=require('./qa-evidence-fixtures.cjs');
test('Account permits: fresh state, ownership, drafts, links, counts, review visibility and preserved browser records',{timeout:100000},async()=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'));
 async function login(email){await b.goto('/auth/login/');const result=await b.eval(async email=>SafePermitAccounts.signIn(email,'AccountScope42'),email);assert.equal(result.ok,true);await b.goto('/worker/permits/');}
 async function summary(){return b.eval(()=>Object.fromEntries([...document.querySelectorAll('[data-status-filter]')].map(n=>[n.dataset.statusFilter,Number(n.querySelector('strong').textContent)]).filter(([,count])=>count)));}
 try{
  await b.goto('/auth/login/');await b.eval(async()=>{
   localStorage.clear();sessionStorage.clear();const credential=await SafePermitAccounts.createCredential('AccountScope42');
   const users=[['scope-A','First Worker','a@example.test','Worker'],['scope-B','Second Worker','b@example.test','Worker'],['scope-S','QA Supervisor','s@example.test','Supervisor']].map(([id,name,email,role])=>({id,name,email,role,status:'Active',createdAt:'2026-10-28T00:00:00Z',createdByAdmin:true,mustChangePassword:false,passwordCredential:credential}));
   localStorage.setItem('safePermitAdminUsers',JSON.stringify(users));
   localStorage.setItem('safePermitSubmittedPermits',JSON.stringify([{id:'PTW-LEGACY',status:'Pending Supervisor Review',basicInfo:{workTitle:'Legacy unattributed record'}}]));
   localStorage.setItem('safePermitDraftBasicInfo',JSON.stringify({workTitle:'Sample account draft'}));
   localStorage.setItem('safePermitSupervisorDecisionHistory',JSON.stringify([{permitId:'PTW-LEGACY',decision:'approve',reviewedAt:'2026-10-01T12:00:00Z'}]));
  });
  await login('a@example.test');assert.deepEqual(await summary(),{});
  assert.equal(await b.eval(()=>document.querySelectorAll('#permitTableBody tr').length),0);
  await b.goto('/worker/profile/');assert.deepEqual(await b.eval(()=>[...document.querySelectorAll('.profile-stats strong')].map(n=>n.textContent)),['0','0','0','0']);
  await b.goto('/worker/notifications/');assert.equal(await b.eval(()=>document.querySelectorAll('.notification-item').length),0);assert.equal(await b.eval(()=>document.getElementById('allCount').textContent),'0');
  await b.goto('/worker/dashboard/');assert.deepEqual(await b.eval(async()=>{const x=await SafePermitDashboard.collect();return{permits:x.permits.length,history:x.history.length,stops:x.stops.length}}),{permits:0,history:0,stops:0});
  const submittedA=await b.eval(assignedFixture,{basic:basicInfo({workTitle:'A private permit'}),supervisorId:'scope-S'});
  const draftA=await b.eval(assignedFixture,{basic:basicInfo({workTitle:'A private draft'}),supervisorId:'scope-S'});
  const created=await b.eval(async data=>{
   SafePermitAccountData.storage.setItem('safePermitDraftBasicInfo',JSON.stringify(data.draft));
   return SafePermitData.repository.createPermit({...data.permit,id:'PTW-SCOPE-A',status:'Pending Supervisor Review',ownerAccountId:'scope-B'});
  },{permit:submittedA,draft:draftA.basicInfo});
  assert.equal(created.ownerAccountId,'scope-A');assert.equal(created.workerName,'First Worker');
  assert.equal(await b.eval(async()=>{try{const p=SafePermitData.getPermit('PTW-SCOPE-A');await SafePermitData.repository.savePermit({...p,ownerAccountId:'scope-B'});return false}catch{return true}}),true);
  assert.equal(await b.eval(()=>SafePermitData.getPermit('PTW-SCOPE-A').ownerAccountId),'scope-A');
  await b.goto('/worker/permits/');assert.deepEqual(await summary(),{all:2,draft:1,pending:1});
  assert.match(await b.eval(()=>document.getElementById('permitTableBody').textContent),/PTW-SCOPE-A/);
  await b.goto('/worker/permits/?status=draft');assert.equal(await b.eval(()=>document.querySelectorAll('#permitTableBody tr:not(.is-hidden)').length),1);
  await b.goto('/worker/create-permit/basic-info/');assert.equal(await b.eval(()=>document.getElementById('draftRecovery').hidden),false);await b.eval(()=>document.getElementById('recoverDraft').click());assert.equal(await b.eval(()=>document.getElementById('workTitle').value),'A private draft');
  await login('b@example.test');assert.deepEqual(await summary(),{});
  assert.equal(await b.eval(()=>SafePermitAccountData.storage.getItem('safePermitDraftBasicInfo')),null);
  await b.goto('/worker/create-permit/basic-info/');assert.equal(await b.eval(()=>document.getElementById('workTitle').value),'');
  await b.goto('/worker/permit-details/?id=PTW-SCOPE-A&demo=1');assert.equal(await b.eval(()=>document.documentElement.classList.contains('sp-permit-missing')),true);
  await b.goto('/worker/approval-tracking/?id=PTW-SCOPE-A&demo=1');assert.equal(await b.eval(()=>document.documentElement.classList.contains('sp-permit-missing')),true);
  await b.goto('/worker/permit-details/?id=PTW-1038&demo=1');assert.equal(await b.eval(()=>document.documentElement.classList.contains('sp-permit-missing')),true);
  await b.goto('/worker/permits/');
  assert.equal(await b.eval(async()=>{try{await SafePermitData.repository.savePermit({id:'PTW-SCOPE-A',status:'Closed'});return false}catch{return true}}),true);
  const submittedB=await b.eval(assignedFixture,{basic:basicInfo({workTitle:'B private permit'}),supervisorId:'scope-S'});
  await b.eval(async data=>{await SafePermitData.repository.createPermit({...data,id:'PTW-SCOPE-B',status:'Pending Supervisor Review'});SafePermitAccountData.storage.setItem('safePermitDraftBasicInfo',JSON.stringify({workTitle:'B private draft'}));},submittedB);
  await b.goto('/worker/permits/');assert.deepEqual(await summary(),{all:2,draft:1,pending:1});
  await login('a@example.test');assert.deepEqual(await summary(),{all:2,draft:1,pending:1});assert.equal(await b.eval(()=>JSON.parse(SafePermitAccountData.storage.getItem('safePermitDraftBasicInfo')).workTitle),'A private draft');
  const raw=await b.eval(()=>JSON.parse(localStorage.getItem('safePermitSubmittedPermits')));
  assert.deepEqual(raw.map(p=>p.id).sort(),['PTW-LEGACY','PTW-SCOPE-A','PTW-SCOPE-B']);
  assert.equal(await b.eval(()=>JSON.parse(localStorage.getItem('safePermitDraftBasicInfo')).workTitle),'Sample account draft');
  await b.goto('/auth/login/');assert.equal((await b.eval(async()=>SafePermitAccounts.signIn('s@example.test','AccountScope42'))).ok,true);await b.goto('/supervisor/review-queue/');
  assert.deepEqual(await b.eval(async()=>(await SafePermitData.repository.listForReview('supervisor')).map(p=>p.id).sort()),['PTW-SCOPE-A','PTW-SCOPE-B']);
  await b.eval(async()=>{await SafePermitData.repository.savePermit({id:'PTW-SCOPE-A',status:'Returned for Correction'})});
  assert.equal(await b.eval(()=>SafePermitData.getPermit('PTW-SCOPE-A').ownerAccountId),'scope-A');
  await login('a@example.test');assert.deepEqual(await summary(),{all:2,draft:1,returned:1});await b.goto('/worker/permit-details/?id=PTW-SCOPE-A');assert.equal(await b.eval(()=>document.documentElement.classList.contains('sp-permit-missing')),false);
  await b.eval(()=>{const users=JSON.parse(localStorage.getItem('safePermitAdminUsers'));users.find(u=>u.id==='scope-A').createdAt='2026-10-29T00:00:00Z';localStorage.setItem('safePermitAdminUsers',JSON.stringify(users))});
  await b.goto('/worker/permits/');assert.deepEqual(await summary(),{});
  assert.equal(await b.eval(()=>SafePermitAccountData.storage.getItem('safePermitDraftBasicInfo')),null,'reused account IDs must not inherit deleted-account drafts');
  const newAccountPermit=await b.eval(assignedFixture,{basic:basicInfo(),supervisorId:'scope-S'});
  await b.eval(data=>{const s=SafePermitAccountData.storage;s.setItem('safePermitDraftBasicInfo',JSON.stringify(data.basicInfo));s.setItem('safePermitDraftRiskAssessment',JSON.stringify(data.riskAssessment));s.setItem('safePermitDraftSafetyChecklist',JSON.stringify(data.safetyChecklist));},newAccountPermit);
  await b.goto('/worker/create-permit/review-submit/');
  await b.eval(()=>{document.getElementById('submitConfirmation').checked=true;document.getElementById('submitPermitButton').click()});
  for(let i=0;i<100;i++){if(await b.eval(()=>!document.getElementById('successModal').hidden))break;await b.delay(30)}
  assert.equal(await b.eval(()=>document.getElementById('successModal').hidden),false,'actual signed-in worker submission completes');
  assert.equal(await b.eval(()=>JSON.parse(localStorage.getItem('safePermitSubmittedPermit')).ownerAccountCreatedAt),'2026-10-29T00:00:00Z');
  await b.eval(()=>document.getElementById('successModal').querySelector('button').click());
  await b.goto('/worker/permits/');assert.deepEqual(await summary(),{all:1,pending:1},'consumed draft does not double-count submitted permit');
  await b.goto('/worker/profile/');assert.equal(await b.eval(()=>document.querySelector('.profile-stats strong').textContent),'1');
  assert.equal(await b.eval(()=>{sessionStorage.setItem('safePermitAccountSession:v1','invalid-json');try{SafePermitData.readPermits();return false}catch{return true}}),true,'invalid sessions fail closed');
  assert.deepEqual(b.errors,[]);
 }finally{await b.close()}
});
