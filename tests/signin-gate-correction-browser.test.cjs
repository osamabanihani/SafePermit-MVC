// Found by a full-site simulation: (1) a worker's correction of a returned permit was locked behind "Invalid, incompatible or
// different-workflow draft" because the working copy carried the original submission's draft metadata; (2) once real accounts
// exist, a signed-out visitor could still open every workspace page.
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {launch}=require('./helpers/browser.cjs');const {assignedFixture}=require('./helpers/assignment-fixture.cjs');const {basicInfo}=require('./qa-evidence-fixtures.cjs');

test('Signed-out visitors are sent to sign-in once accounts exist; the account-free demo is unchanged',{timeout:90000},async()=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'));
 try{
  await b.goto('/auth/login/');await b.eval(()=>{localStorage.clear();sessionStorage.clear();});
  // No accounts: demo mode keeps working without a sign-in.
  await b.goto('/worker/dashboard/');assert.equal(await b.eval(()=>location.pathname),'/worker/dashboard/');
  await b.goto('/auth/login/');
  await b.eval(async()=>{const c=await SafePermitAccounts.createCredential('GateSecret42');const person=(id,role,must)=>({id,name:'Gate '+role,email:id+'@example.test',role,status:'Active',createdByAdmin:true,mustChangePassword:must,createdAt:'2026-10-29T00:00:00Z',passwordCredential:c});localStorage.setItem('safePermitAdminUsers',JSON.stringify([person('gate','Worker',false),person('boss','Admin',true)]));});
  // An Admin who has not yet set a password does not close the demo: the demo Admin must still be able to finish setting up accounts.
  await b.goto('/admin/users/');assert.equal(await b.eval(()=>location.pathname),'/admin/users/');await b.goto('/auth/login/');
  await b.eval(()=>{const users=JSON.parse(localStorage.getItem('safePermitAdminUsers'));users[1].mustChangePassword=false;localStorage.setItem('safePermitAdminUsers',JSON.stringify(users));});
  for(const route of ['/worker/dashboard/','/worker/permits/','/supervisor/review-queue/','/safety/risk-command-center/','/admin/users/','/admin/active-permits/']){
   await b.goto(route);assert.equal(await b.eval(()=>location.pathname),'/auth/login/','signed out: '+route);
  }
  assert.match(await b.eval(()=>document.getElementById('authMessage')?.textContent||document.body.innerText),/Sign in to open that page|سجّل الدخول لفتح هذه الصفحة/);
  // Signed in, the same page opens; another role's page still redirects to the account's own workspace.
  assert.equal(await b.eval(async()=>(await SafePermitAccounts.signIn('gate@example.test','GateSecret42')).ok),true);
  await b.goto('/worker/dashboard/');assert.equal(await b.eval(()=>location.pathname),'/worker/dashboard/');
  await b.goto('/admin/users/');assert.equal(await b.eval(()=>location.pathname),'/worker/dashboard/');
  assert.deepEqual(b.errors,[]);
 }finally{await b.close()}
});

test('Correcting a returned task permit opens an editable Basic Info form that continues to resubmission',{timeout:120000},async()=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'));
 async function until(fn){for(let i=0;i<140;i++){try{if(await b.eval(fn))return true}catch{}await b.delay(40)}return false}
 async function login(role){await b.goto('/auth/login/');assert.equal(await b.eval(async role=>(await SafePermitAccounts.signIn(role+'@example.test','CorrectSecret42')).ok,role),true);}
 try{
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await b.goto('/auth/login/');
  await b.eval(async()=>{localStorage.clear();sessionStorage.clear();const credential=await SafePermitAccounts.createCredential('CorrectSecret42');const labels={worker:'Worker',supervisor:'Supervisor'};
   localStorage.setItem('safePermitAdminUsers',JSON.stringify(Object.entries(labels).map(([role,label])=>({id:'COR-'+role,name:'Cor '+role,email:role+'@example.test',role:label,status:'Active',createdByAdmin:true,mustChangePassword:false,createdAt:'2026-10-29T00:00:00Z',passwordCredential:credential}))));});
  await login('worker');await b.goto('/worker/create-permit/basic-info/');
  const data=await b.eval(assignedFixture,{basic:basicInfo({startDate:'2020-01-01'}),supervisorId:'COR-supervisor'});
  await b.eval(d=>{const s=SafePermitAccountData.storage;s.setItem('safePermitDraftBasicInfo',JSON.stringify({...d.basicInfo,_draftMeta:{version:1,context:'new',savedAt:new Date().toISOString()}}));s.setItem('safePermitDraftRiskAssessment',JSON.stringify(d.riskAssessment));s.setItem('safePermitDraftSafetyChecklist',JSON.stringify(d.safetyChecklist));},data);
  const submit=async()=>{await b.goto('/worker/create-permit/review-submit/');await b.eval(()=>{document.getElementById('submitConfirmation').click();document.getElementById('submitPermitButton').click()});return until(()=>!document.getElementById('successModal').hidden)};
  assert.equal(await submit(),true);
  const id=await b.eval(()=>SafePermitData.readPermits()[0].id);
  // The submitted record carries fields a draft never has (workerName, draft metadata of the original submission).
  const stored=await b.eval(id=>SafePermitData.getPermit(id).basicInfo,id);assert.ok(stored.workerName&&stored._draftMeta&&stored._draftMeta.context==='new');
  await b.eval(id=>{const rows=JSON.parse(localStorage.getItem('safePermitSubmittedPermits'));const p=rows.find(x=>x.id===id);p.status='Returned for Correction';p.supervisorDecision={permitId:id,role:'Supervisor',decision:'return',reviewer:'Cor supervisor',reviewerAccountId:'COR-supervisor',comment:'Please correct the isolation point description',previousStatus:'Pending Supervisor Review',newStatus:'Returned for Correction',reviewedAt:new Date().toISOString()};localStorage.setItem('safePermitSubmittedPermits',JSON.stringify(rows));},id);
  await b.goto('/worker/permit-details/?id='+id);assert.equal(await until(()=>!!document.getElementById('correctionAction')&&!document.getElementById('correctionAction').hidden),true);
  await b.eval(()=>document.getElementById('correctionAction').click());
  assert.equal(await until(()=>location.pathname.includes('/basic-info/')&&!!window.SafePermitAccountData&&document.readyState==='complete'),true);await b.delay(400);
  // The draft is this correction's own: never "different-workflow", so recovery is a normal confirmation, not a lock-out.
  assert.equal(await b.eval(()=>/Invalid, incompatible|Recovery is blocked/.test(document.getElementById('draftRecovery')?.innerText||'')),false,'no incompatible-draft lock-out');
  const meta=await b.eval(()=>JSON.parse(SafePermitAccountData.storage.getItem('safePermitDraftBasicInfo'))._draftMeta);assert.equal(meta.context,'correction:'+id);
  assert.equal(await b.eval(()=>JSON.parse(SafePermitAccountData.storage.getItem('safePermitDraftBasicInfo')).workerName),undefined);
  await b.eval(()=>{const r=document.getElementById('recoverDraft');if(r&&!r.hidden)r.click();});await b.delay(300);
  assert.equal(await b.eval(()=>document.getElementById('basicInfoForm').inert),false);
  await b.eval(()=>document.getElementById('basicInfoForm').requestSubmit());
  assert.equal(await until(()=>location.pathname.includes('/risk-assessment/')),true,'Continue works from the correction form');
  assert.deepEqual(b.errors,[]);
 }finally{await b.close()}
});
