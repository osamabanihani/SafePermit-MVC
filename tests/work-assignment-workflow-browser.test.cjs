const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {launch}=require('./helpers/browser.cjs');
test('Named team assignment: separate worker permits, scoped reviews, complete evidence and worker stop',{timeout:150000},async()=>{
 const root=path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'),b=await launch(root),out=path.join(root,'../../../docs/qa/work-assignments');fs.mkdirSync(out,{recursive:true});
 async function until(fn){for(let i=0;i<160;i++){try{if(await b.eval(fn))return;}catch{}await b.delay(50);}throw Error('Timed out: '+fn);}
 async function login(id){await b.goto('/auth/login/');assert.equal(await b.eval(async id=>(await SafePermitAccounts.signIn(id+'@qa.invalid','AssignmentScope42')).ok,id),true);}
 async function shot(name){const r=await b.command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(r.data,'base64'));}
 try{
  await b.command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await b.goto('/auth/login/');
  await b.eval(async()=>{const passwordCredential=await SafePermitAccounts.createCredential('AssignmentScope42');const people=[['worker-a','Named Worker A','Worker'],['worker-b','Named Worker B','Worker'],['supervisor-a','Named Supervisor A','Supervisor'],['supervisor-b','Named Supervisor B','Supervisor'],['safety','QA Safety','Safety Officer'],['admin','QA Admin','Admin']];
   localStorage.setItem('safePermitAdminUsers',JSON.stringify(people.map(([id,name,role])=>({id,name,role,email:id+'@qa.invalid',status:'Active',createdAt:'2026-11-02T00:00:00Z',mustChangePassword:false,passwordCredential}))));
   localStorage.setItem('safePermitAdminSitesAreas',JSON.stringify([{id:'qa-site',name:'QA Worksite',code:'QA',status:'Active',areas:[{id:'qa-area',name:'QA Electrical Room',code:'ELEC',status:'Active'}]}]));
  });
  await login('supervisor-a');await b.goto('/supervisor/assignments/');
  await b.eval(()=>{const f=document.getElementById('taskForm');f.elements.title.value='Coordinated panel inspection';f.elements.permitType.value='electrical';f.elements.siteId.value='qa-site';f.elements.siteId.dispatchEvent(new Event('change'));f.elements.areaId.value='qa-area';f.elements.description.value='Inspect isolated panel under a coordinated named team assignment';const hz=document.querySelector('#taskForm .sp-th__row');hz.querySelector('[data-k=hazard]').value='Stored electrical energy';hz.querySelector('[data-k=controls]').value='Isolate, lock and independently verify dead before inspection';[['initialLikelihood','3'],['initialSeverity','4'],['residualLikelihood','1'],['residualSeverity','4']].forEach(([k,v])=>{hz.querySelector('[data-k='+k+']').value=v;});const now=new Date(),start=new Date(+now-1800000),end=new Date(+now+7200000),date=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-'),time=d=>String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');f.elements.startDate.value=date(start);f.elements.startTime.value=time(start);f.elements.endDate.value=date(end);f.elements.endTime.value=time(end);f.querySelectorAll('[name=workerIds]').forEach(e=>e.checked=true);f.requestSubmit();});
  const task=await b.eval(()=>SafePermitAssignments.list()[0]);assert.equal(task.workers.length,2);assert.equal(await b.eval(()=>document.querySelectorAll('.sp-task-record').length),1);
  await shot('supervisor-assignment-desktop');
  // The safety officer recommends the planned hazards, then the supervisor releases the task to its workers.
  await login('worker-a');await b.goto('/worker/tasks/');assert.equal(await b.eval(()=>document.querySelectorAll('.sp-task-record').length),0,'a task that is not released is invisible to workers');
  await login('safety');await b.goto('/safety/review-queue/');await until(()=>!!document.querySelector('#taskHazardQueue:not([hidden]) .sp-th__card'));
  await b.eval(()=>document.querySelector('#taskHazardQueue .sp-btn--primary').click());await until(()=>SafePermitAssignments.read()[0].stage==='recommended');
  await login('supervisor-a');await b.goto('/supervisor/assignments/');await until(()=>!!document.querySelector('.sp-task-baseline .sp-btn--primary'));
  await b.eval(()=>document.querySelector('.sp-task-baseline .sp-btn--primary').click());await until(()=>SafePermitAssignments.read()[0].stage==='released');
  await login('supervisor-b');await b.goto('/supervisor/assignments/');assert.equal(await b.eval(()=>SafePermitAssignments.list().length),0);
  await b.goto('/supervisor/active-supervision/');assert.equal(await b.eval(()=>document.querySelectorAll('#activeTableBody tr').length),0);
  await login('worker-a');await b.goto('/worker/tasks/');assert.equal(await b.eval(()=>document.querySelectorAll('.sp-task-record').length),1);
  await b.goto('/worker/create-permit/basic-info/?task='+task.id);
  assert.equal(await b.eval(()=>document.getElementById('supervisor').value),'supervisor-a');assert.equal(await b.eval(()=>document.getElementById('workerCount').value),'1');
  await b.eval(()=>document.getElementById('basicInfoForm').requestSubmit());await until(()=>location.pathname.includes('/risk-assessment/'));
  await b.goto('/worker/create-permit/risk-assessment/');
  // Missing evidence cannot be sent even by direct navigation to the final step.
  await b.eval(()=>{SafePermitAccountData.storage.setItem('safePermitDraftRiskAssessment',JSON.stringify({hazards:[]}));SafePermitAccountData.storage.setItem('safePermitDraftSafetyChecklist',JSON.stringify({answers:[],confirmed:false}));});
  await b.goto('/worker/create-permit/review-submit/');await b.eval(()=>{document.getElementById('submitConfirmation').click();document.getElementById('submitPermitButton').click();});await b.delay(150);
  assert.equal(await b.eval(()=>SafePermitData.readPermits().length),0);assert.match(await b.eval(()=>document.getElementById('reviewMessage').textContent),/hazard|Checklist/);
  await b.goto('/worker/create-permit/risk-assessment/');await b.eval(()=>{const card=document.querySelector('.hazard-card');for(const[key,value]of Object.entries({'.hazard-name':'Stored electrical energy','.control-measures':'Isolate, lock and independently verify dead before inspection','.initial-likelihood':'3','.initial-severity':'4','.residual-likelihood':'1','.residual-severity':'4'})){const e=card.querySelector(key);e.value=value;e.dispatchEvent(new Event('change',{bubbles:true}));}document.getElementById('riskForm').requestSubmit();});await until(()=>location.pathname.includes('/safety-checklist/'));
  await b.goto('/worker/create-permit/safety-checklist/');await b.eval(()=>{document.querySelectorAll('input[type=radio][value=yes]').forEach(e=>e.click());document.getElementById('workerConfirmation').click();document.getElementById('checklistForm').requestSubmit();});await until(()=>location.pathname.includes('/review-submit/'));
  await b.goto('/worker/create-permit/review-submit/');await b.eval(()=>{document.getElementById('submitConfirmation').click();document.getElementById('submitPermitButton').click();});
  await until(()=>SafePermitData.readPermits().length===1);const permit=await b.eval(()=>SafePermitData.readPermits()[0]);assert.equal(permit.basicInfo.assignmentId,task.id);assert.equal(permit.ownerAccountId,'worker-a');
  await login('worker-b');await b.goto('/worker/tasks/');assert.equal(await b.eval(()=>SafePermitData.readPermits().length),0);assert.equal(await b.eval(()=>document.querySelector('.sp-task-record a').textContent),'Prepare my permit');
  await b.goto('/worker/create-permit/basic-info/?task='+task.id);assert.equal(await b.eval(()=>document.getElementById('basicInfoForm').hidden),false);
  await b.eval(()=>document.getElementById('basicInfoForm').requestSubmit());await until(()=>location.pathname.includes('/risk-assessment/'));await b.goto('/worker/create-permit/risk-assessment/');
  await b.eval(()=>{const card=document.querySelector('.hazard-card');for(const[key,value]of Object.entries({'.hazard-name':'Stored electrical energy','.control-measures':'Isolate, lock and independently verify dead before inspection','.initial-likelihood':'3','.initial-severity':'4','.residual-likelihood':'1','.residual-severity':'4'})){const e=card.querySelector(key);e.value=value;e.dispatchEvent(new Event('change',{bubbles:true}));}document.getElementById('riskForm').requestSubmit();});await until(()=>location.pathname.includes('/safety-checklist/'));
  await b.goto('/worker/create-permit/safety-checklist/');await b.eval(()=>{document.querySelectorAll('input[type=radio][value=yes]').forEach(e=>e.click());document.getElementById('workerConfirmation').click();document.getElementById('checklistForm').requestSubmit();});await until(()=>location.pathname.includes('/review-submit/'));
  await b.goto('/worker/create-permit/review-submit/');await b.eval(()=>{document.getElementById('submitConfirmation').click();document.getElementById('submitPermitButton').click();});await until(()=>SafePermitData.readPermits().length===1);
  const second=await b.eval(()=>SafePermitData.readPermits()[0]);assert.notEqual(second.id,permit.id);assert.equal(second.ownerAccountId,'worker-b');assert.equal(second.basicInfo.assignmentId,task.id);
  assert.equal(await b.eval(async()=>{try{const p=SafePermitData.readPermits()[0];await SafePermitData.repository.createPermit({...p,id:undefined});return false;}catch(error){return /already submitted/.test(error.message);}}),true);
  await login('supervisor-b');await b.goto('/supervisor/review-queue/');assert.equal(await b.eval(()=>document.querySelectorAll('#queueTableBody tr').length),0);
  await b.goto('/supervisor/notifications/');assert.equal(await b.eval(()=>document.querySelectorAll('.notification-item').length),0);
  await b.goto('/supervisor/review-permit/?id='+permit.id);assert.equal(await b.eval(()=>SafePermitData.getPermit(new URLSearchParams(location.search).get('id'))),null);
  await login('supervisor-a');await b.goto('/supervisor/review-queue/');assert.equal(await b.eval(id=>[...document.querySelectorAll('#queueTableBody tr')].find(row=>row.dataset.id===id).cells[1].textContent,permit.id),'Named Worker A');
  for(const[role,comment]of [['supervisor','reviewComment'],['safety','safetyComment'],['admin','adminComment']]){
   if(role!=='supervisor')await login(role);if(role==='safety')await b.eval(id=>localStorage.setItem('safepermit:safety-suite:v1:isolations',JSON.stringify([{id:'ISO-QA-1',title:'Panel isolation',permitId:id,status:'Verified',controls:'Zero energy tested',owner:'Verifier',area:'Panel 3'}])),permit.id);await b.goto('/'+role+'/review-permit/?id='+permit.id);
   await b.eval(comment=>{document.querySelector('[type=radio][value=approve]').click();document.getElementById(comment).value='Verified assigned task and current complete evidence';document.querySelectorAll('[type=checkbox]').forEach(e=>e.checked=true);document.getElementById('submitDecisionButton').click();},comment);
   await until(()=>!document.getElementById('decisionModal').hidden);
  }
  await b.goto('/admin/active-permits/?q='+permit.id);await until(()=>document.querySelector('[data-readiness]')?.dataset.state==='ready');await b.eval(id=>document.querySelector('[data-action=activate][data-id="'+id+'"]').click(),permit.id);await until(()=>SafePermitData.getPermit(new URLSearchParams(location.search).get('q'))?.status==='Active');
  await login('supervisor-a');await b.goto('/supervisor/active-supervision/');assert.equal(await b.eval(()=>document.querySelectorAll('#activeTableBody tr').length),1);
  await login('worker-a');await b.goto('/worker/permit-details/?id='+permit.id);assert.equal(await b.eval(()=>document.querySelector('.sp-task-editor button')?.textContent),'Stop work and report');
  await b.eval(()=>{document.querySelector('.sp-task-editor textarea').value='Unexpected unsafe energy condition. Stop and recheck isolation.';document.querySelector('.sp-task-editor form').requestSubmit();});await until(()=>SafePermitData.readPermits()[0].status==='Stopped');
  assert.equal(await b.eval(()=>SafePermitData.readPermits()[0].previousStatusBeforeStop),'Active');
  await b.command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});await b.eval(()=>localStorage.setItem('safePermitTheme','dark'));await b.goto('/worker/tasks/');assert.equal(await b.eval(()=>Math.max(0,document.documentElement.scrollWidth-innerWidth)),0);await shot('worker-tasks-mobile');
  assert.deepEqual(b.errors,[]);
 }finally{await b.close();}
});
