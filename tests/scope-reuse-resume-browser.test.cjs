const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {launch}=require('./helpers/browser.cjs');
const read=f=>fs.readFileSync(path.join(__dirname,'../src/SafePermit.Web/wwwroot',f),'utf8');
test('Task scope can be corrected until a permit is in review; rejected hazards can be reused; resume decisions need a safety officer',{timeout:120000},async()=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'));
 async function until(fn,arg){for(let i=0;i<100;i++){try{if(await b.eval(fn,arg))return}catch{}await b.delay(50)}throw Error('Timed out '+fn)}
 async function login(email){
  await b.goto('/auth/login/');
  await b.eval(email=>{sessionStorage.clear();document.getElementById('email').value=email;document.getElementById('password').value='AdminDemo42';document.getElementById('loginForm').requestSubmit()},email);
  await until(()=>!/\/auth\/login\//.test(location.pathname)&&!!document.querySelector('.sp-session-account'));
 }
 try{
  await b.goto('/auth/login/');
  await b.eval(async()=>{localStorage.clear();sessionStorage.clear();const cred=await SafePermitAccounts.createCredential('AdminDemo42');
   const mk=(id,name,role,email)=>({id,name,email,phone:'+962790001122',department:'Ops',site:'Factory A',role,status:'Active',createdAt:'2026-10-28T00:00:00Z',createdByAdmin:true,mustChangePassword:false,passwordCredential:cred});
   localStorage.setItem('safePermitAdminUsers',JSON.stringify([mk('S1','Sam Supervisor','Supervisor','s@example.test'),mk('W1','Omar Worker','Worker','w@example.test')]));
   localStorage.setItem('safePermitAdminSitesAreas',JSON.stringify([{id:'qa-site',name:'Factory A',status:'Active',areas:[{id:'qa-area',name:'Electrical Room',status:'Active'},{id:'qa-area2',name:'Roof',status:'Active'}]}]));});
  // Supervisor: create a task, then correct its scope; the new scope is stored and stamped.
  await login('s@example.test');
  const taskId=await b.eval(()=>{const t=SafePermitAssignments.create({hazards:[{hazard:'Stored energy',controls:'Isolate, lock and test dead',initialLikelihood:4,initialSeverity:3,residualLikelihood:2,residualSeverity:2}],title:'Panel inspection',permitType:'electrical',siteId:'qa-site',areaId:'qa-area',startDate:'2099-10-15',startTime:'08:00',endDate:'2099-10-15',endTime:'16:00',description:'Inspect panel 3',workerIds:['W1']});return t.id});
  // Released by the supervisor after the safety officer's recommendation (covered in the task hazards test).
  await b.eval(()=>{const rows=JSON.parse(localStorage.getItem('safePermitWorkAssignments:v1'));localStorage.setItem('safePermitWorkAssignments:v1',JSON.stringify(rows.map(r=>({...r,stage:'released'}))))});
  const changed=await b.eval(id=>{const t=SafePermitAssignments.update(id,{title:'Panel inspection (panel 4)',permitType:'electrical',siteId:'qa-site',areaId:'qa-area',startDate:'2099-10-16',startTime:'09:00',endDate:'2099-10-16',endTime:'15:00',description:'Inspect panel 4 on the roof'});return [t.title,t.area,t.startDate,!!t.updatedAt,t.workers.length]},taskId);
  assert.deepEqual(changed,['Panel inspection (panel 4)','Electrical Room','2099-10-16',true,1]);
  // While a worker's permit is in review the scope is locked; once it is returned the scope can be corrected again.
  const setStatus=status=>b.eval(({id,status})=>{localStorage.setItem('safePermitSubmittedPermits',JSON.stringify([{id:'PTW-QA-T1',status,basicInfo:{assignmentId:id,workTitle:'x'},ownerAccountId:'W1',ownerAccountCreatedAt:'2026-10-28T00:00:00Z',updatedAt:'2026-11-01T00:00:00Z',riskAssessment:{hazards:[{hazard:'Stored energy',controls:'Isolate',initialLikelihood:4,initialSeverity:3,initialScore:12,residualLikelihood:2,residualSeverity:2,residualScore:4}]}}]))},{id:taskId,status});
  await setStatus('Pending Safety Review');
  assert.match(await b.eval(id=>SafePermitAssignments.scopeLock(SafePermitAssignments.get(id)),taskId),/under review or approved/);
  assert.match(await b.eval(id=>{try{SafePermitAssignments.update(id,{title:'X',permitType:'electrical',siteId:'qa-site',areaId:'qa-area',startDate:'2099-10-16',startTime:'09:00',endDate:'2099-10-16',endTime:'15:00',description:'d'});return 'saved'}catch(e){return e.message}},taskId),/under review or approved/);
  await setStatus('Returned for Correction');
  assert.equal(await b.eval(id=>SafePermitAssignments.scopeLock(SafePermitAssignments.get(id)),taskId),'');
  // The Admin's Maximum Permit Duration limits the schedule of a task.
  await b.eval(()=>localStorage.setItem('safePermitAdminSettings',JSON.stringify({maximumPermitDuration:8})));
  assert.match(await b.eval(()=>{try{SafePermitAssignments.create({hazards:[{hazard:'Stored energy',controls:'Isolate, lock and test dead',initialLikelihood:4,initialSeverity:3,residualLikelihood:2,residualSeverity:2}],title:'Long',permitType:'electrical',siteId:'qa-site',areaId:'qa-area',startDate:'2099-10-15',startTime:'06:00',endDate:'2099-10-15',endTime:'20:00',description:'d',workerIds:['W1']});return 'saved'}catch(e){return e.message}}),/maximum permit duration/);
  // Supervisor page: Edit scope appears for an editable task and fills the form.
  await b.goto('/supervisor/assignments/');await until(()=>!!document.querySelector('.sp-supervisor-task .sp-btn[type=button]'));
  await b.eval(()=>document.querySelector('.sp-supervisor-task .sp-btn[type=button]').click());
  assert.deepEqual(await b.eval(()=>[document.querySelector('#taskForm [name=title]').value,document.querySelector('#taskForm [type=submit]').textContent,document.querySelector('#taskWorkers').closest('fieldset').hidden]),['Panel inspection (panel 4)','Save changes',true]);
  // Worker: after a rejection the hazards can be reused, but the permit is not editable.
  await setStatus('Rejected');
  await login('w@example.test');
  const reuse=await b.eval(id=>{const t=SafePermitAssignments.get(id),p=SafePermitAssignments.rejectedPermit(t);return [p&&p.id,SafePermitAssignments.activePermit(t)]},taskId);
  assert.deepEqual(reuse,['PTW-QA-T1',null]);
  // Resume decisions: only a safety officer, and the reviewer is the signed-in account.
  assert.match(await b.eval(async()=>{try{await SafePermitWorkflow.decideResume('PTW-QA-T1','approve','Someone Else','evidence');return 'saved'}catch(e){return e.message}}),/Only a safety officer/);
  assert.match(read('shared/js/safety-workflow.js'),/reviewer=String\(actor\.name/);
  assert.match(read('worker/create-permit/risk-assessment/risk-assessment.js'),/rejectedPermit/);
  // Safety sidebar: elevated-risk lives under the review queue, not as a separate entry.
  assert.doesNotMatch(read('shared/js/nav-config.js'),/id: "highRisk"/);
  assert.match(read('safety/review-queue/index.html'),/href="\.\.\/risk-overview\/"/);
  assert.deepEqual(b.errors,[]);
 }finally{await b.close()}
});
