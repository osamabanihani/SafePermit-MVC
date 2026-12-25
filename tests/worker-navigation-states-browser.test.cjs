const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {launch}=require('./helpers/browser.cjs');
test('Worker navigation: signed-out versus account empty states, no invented tasks and exact status filters',{timeout:100000},async()=>{
 const root=path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'),b=await launch(root),out=path.join(root,'../../../docs/qa/worker-navigation-states');fs.mkdirSync(out,{recursive:true});
 async function until(fn){for(let i=0;i<120;i++){try{if(await b.eval(fn))return;}catch{}await b.delay(40);}throw Error('Timed out '+fn);}
 async function shot(name){const image=await b.command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(image.data,'base64'));}
 try{
  await b.command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await b.goto('/auth/login/');await b.eval(()=>{localStorage.setItem('safePermitLanguage','en');});await b.goto('/worker/tasks/');
  assert.equal(await b.eval(()=>document.getElementById('taskFeedback').dataset.state),'sign-in');assert.equal(await b.eval(()=>document.querySelector('#taskList a').pathname),'/auth/login/');
  await b.goto('/auth/login/');await b.eval(async()=>{const passwordCredential=await SafePermitAccounts.createCredential('NavigationScope42');localStorage.setItem('safePermitAdminUsers',JSON.stringify([{id:'NAV-W',name:'Worker without tasks',email:'nav-worker@checks.invalid',role:'Worker',status:'Active',createdAt:'2026-11-02T00:00:00Z',mustChangePassword:false,passwordCredential}]));await SafePermitAccounts.signIn('nav-worker@checks.invalid','NavigationScope42');});
  await b.goto('/worker/tasks/');assert.equal(await b.eval(()=>document.getElementById('taskFeedback').dataset.state),'empty');assert.match(await b.eval(()=>document.getElementById('taskList').textContent),/Worker without tasks/);assert.equal(await b.eval(()=>document.querySelector('#taskList a[href*="login"]')),null);
  // Synthetic historical records test navigation only; never persist fake approvals to real data.
  await b.eval(()=>{const actor=SafePermitAccounts.sessionAccount();localStorage.setItem('safePermitSubmittedPermits',JSON.stringify(['Pending Supervisor Review','Approved','Active','Stopped','Returned for Correction','Rejected','Closed'].map((status,i)=>({id:'PTW-NAV-'+i,status,ownerAccountId:actor.id,ownerAccountCreatedAt:actor.createdAt,submittedAt:'2026-11-02T10:00:00Z',basicInfo:{workTitle:'Navigation '+status,permitType:'general',site:'Factory QA',area:'Area QA'},riskAssessment:{hazards:[{residualScore:4}]}}))));SafePermitAccountData.storage.setItem('safePermitDraftBasicInfo',JSON.stringify({workTitle:'Navigation draft'}));});
  for(const [filter,expected]of [['active',['Active']],['stopped',['Stopped']],['returned',['Returned for Correction']],['draft',['Draft']],['pending',['Pending Supervisor Review']],['ready',['Approved']],['rejected',['Rejected']],['ended',['Closed']]]){
   await b.goto('/worker/permits/?status='+filter);
   assert.deepEqual(await b.eval(()=>[...document.querySelectorAll('#permitTableBody .permit-item:not(.is-hidden)')].map(row=>row.dataset.lifecycle||'Draft')),expected,filter);
   assert.equal(await b.eval(f=>document.querySelector('[data-status-filter='+f+'] strong').textContent,filter),'1',filter);
  }
  await b.goto('/worker/permits/');assert.equal(await b.eval(()=>document.querySelector('[data-lifecycle=Rejected]').dataset.status),'rejected');
  await b.goto('/worker/approval-tracking/');assert.equal(await b.eval(()=>document.querySelector('.sp-permit-state--missing h1').textContent),'Choose a permit to track');
  const before=await b.eval(()=>sessionStorage.getItem('safePermitAccountSession:v1'));await b.goto('/worker/safety-guidance/');assert.equal(await b.eval(()=>sessionStorage.getItem('safePermitAccountSession:v1')),before);
  assert.deepEqual(b.errors,[]);
 }finally{await b.close();}
});
