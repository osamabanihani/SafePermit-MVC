const assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path');
const shared=file=>fs.readFileSync(path.join(__dirname,'../src/SafePermit.Web/wwwroot/shared/js',file),'utf8');
const future={startDate:'2030-01-01',startTime:'08:00',endDate:'2030-01-01',endTime:'16:00'};
const past={startDate:'2020-01-01',startTime:'08:00',endDate:'2020-01-01',endTime:'16:00'};
const basic=(dates,extra)=>({permitType:'hot-work',workTitle:'Pipe repair',description:'Controlled repair',site:'Plant B',area:'utility-area',supervisor:'s1',workerCount:'1',...dates,...extra});
function engine(files,extra){
  const mem=new Map();
  const root={localStorage:{getItem:k=>mem.get(k)??null,setItem:(k,v)=>mem.set(k,String(v)),removeItem:k=>mem.delete(k)},dispatchEvent(){},
    URL,URLSearchParams,CustomEvent:class{constructor(type,options){this.type=type;this.detail=options?.detail}},console,...extra};
  root.window=root;root.globalThis=root;vm.createContext(root);
  files.forEach(file=>vm.runInContext(shared(file),root));
  return {root,mem};
}
const STORE='safePermitSubmittedPermits';

// Fix 1 + expiry on resume: a permit stopped from Returned for Correction can no longer strand itself.
async function stopAndResume(){
  const {root}=engine(['data-adapter.js','safety-suite-store.js','safety-workflow.js']);
  const repo=root.SafePermitData.repository,workflow=root.SafePermitWorkflow;
  await repo.savePermit({id:'PTW-9001',status:'Returned for Correction',basicInfo:basic(future)});
  await assert.rejects(workflow.recordStopWork({title:'Stop returned',permitId:'PTW-9001'}),/current state/);
  assert.equal((await repo.getPermit('PTW-9001')).status,'Returned for Correction');
  assert.equal((await root.SafePermitSafety.list('stopworks')).length,0);

  // Records already stranded by the old behaviour become resumable back into the correction cycle.
  const request={id:'RES-1',permitId:'PTW-9002',reason:'Controls verified',status:'Pending HSE Review',createdAt:new Date().toISOString()};
  await repo.savePermit({id:'PTW-9002',status:'Stopped',previousStatusBeforeStop:'Returned for Correction',basicInfo:basic(future),resumeRequest:request});
  const resumed=await workflow.decideResume('PTW-9002','approve','HSE Lead','Controls verified on site');
  assert.equal(resumed.status,'Returned for Correction');
  assert.equal((await repo.getPermit('PTW-9002')).status,'Returned for Correction');

  // Work that was Active is re-authorized: the Safety/Admin decisions it ran under are archived, not left as current evidence.
  const decided=(role,newStatus)=>({permitId:'PTW-9004',decision:'approve',role,reviewer:role+' Reviewer',comment:'ok',previousStatus:'x',newStatus,reviewedAt:'2026-10-01T08:00:00.000Z'});
  const decisions={supervisorDecision:decided('Supervisor','Pending Safety Review'),safetyDecision:decided('Safety Officer','Pending Admin Approval'),adminDecision:decided('Admin','Approved')};
  await repo.savePermit({id:'PTW-9004',status:'Stopped',previousStatusBeforeStop:'Active',basicInfo:basic(future,{area:'area-9004'}),resumeRequest:{...request,id:'RES-4',permitId:'PTW-9004'},...decisions});
  const reauthorized=await workflow.decideResume('PTW-9004','approve','HSE Lead','Controls verified on site');
  assert.equal(reauthorized.status,'Pending Safety Review');
  assert.equal(reauthorized.safetyDecision,null);assert.equal(reauthorized.adminDecision,null);
  assert.equal(reauthorized.supervisorDecision.reviewer,'Supervisor Reviewer','Supervisor approval still stands');
  assert.equal(reauthorized.workflowHistory.length,1);
  assert.equal(reauthorized.workflowHistory[0].safetyDecision.reviewer,'Safety Officer Reviewer');
  assert.equal(reauthorized.workflowHistory[0].adminDecision.reviewer,'Admin Reviewer');
  // Work that was merely Approved keeps its evidence; nothing was ever activated on a lapsed authorization.
  await repo.savePermit({id:'PTW-9005',status:'Stopped',previousStatusBeforeStop:'Approved',basicInfo:basic(future,{area:'area-9005'}),resumeRequest:{...request,id:'RES-5',permitId:'PTW-9005'},...decisions});
  const kept=await workflow.decideResume('PTW-9005','approve','HSE Lead','Controls verified on site');
  assert.equal(kept.status,'Approved');assert.equal(kept.adminDecision.reviewer,'Admin Reviewer');
  assert.equal((kept.workflowHistory||[]).length,0);

  // Approving a resume on a schedule that already ended is refused; rejecting still works.
  await repo.savePermit({id:'PTW-9003',status:'Stopped',previousStatusBeforeStop:'Approved',basicInfo:basic(past),resumeRequest:{...request,id:'RES-3',permitId:'PTW-9003'}});
  await assert.rejects(workflow.decideResume('PTW-9003','approve','HSE Lead','Controls verified'),/end time has already passed/);
  assert.equal((await repo.getPermit('PTW-9003')).status,'Stopped');
  const rejected=await workflow.decideResume('PTW-9003','reject','HSE Lead','Schedule over');
  assert.equal(rejected.status,'Stopped');
}

// Fix 2: approvals are refused once the scheduled end has passed.
async function approvalExpiry(){
  const {root}=engine(['data-adapter.js','safety-suite-store.js','safety-workflow.js']);
  const repo=root.SafePermitData.repository;
  const permit=(id,dates)=>({id,status:'Pending Supervisor Review',basicInfo:basic(dates),
    safetyChecklist:{permitId:id,confirmed:true,answers:[{item:'ppe',required:true,answer:'yes'}]},
    riskAssessment:{hazards:[{hazard:'Fire',controls:'Fire watch and extinguisher',initialScore:12,residualScore:6}]}});
  const decision=id=>({permitId:id,decision:'approve',role:'Supervisor',reviewer:'Sam Supervisor',comment:'Controls reviewed',
    previousStatus:'Pending Supervisor Review',newStatus:'Pending Safety Review',reviewedAt:new Date().toISOString()});
  await repo.savePermit(permit('PTW-9010',past));
  await assert.rejects(repo.applyDecision(decision('PTW-9010'),'supervisor'),/end time has already passed/);
  assert.equal((await repo.getPermit('PTW-9010')).status,'Pending Supervisor Review');
  // The same permit with a current schedule still advances normally.
  await repo.savePermit(permit('PTW-9011',future));
  const advanced=await repo.applyDecision(decision('PTW-9011'),'supervisor');
  assert.equal(advanced.status,'Pending Safety Review');
  assert.equal(root.SafePermitData.endHasPassed({basicInfo:basic(past)}),true);
  assert.equal(root.SafePermitData.endHasPassed({basicInfo:basic(future)}),false);
  assert.equal(root.SafePermitData.endHasPassed({basicInfo:{}}),false);
}

// Fix 3: a rejected or cancelled permit no longer locks the worker out of an assigned task.
function reassignAfterRelease(){
  const worker={id:'w1',createdAt:'t1',role:'Worker',name:'Wael Worker',status:'Active'};
  const supervisor={id:'s1',createdAt:'t0',role:'Supervisor',name:'Sam Supervisor',status:'Active'};
  const {root,mem}=engine(['work-assignments.js'],{
    document:{addEventListener(){},documentElement:{lang:'en'},querySelectorAll:()=>[]},location:{pathname:'/'},
    SafePermitAccounts:{sessionAccount:()=>worker,listUsers:()=>[worker,supervisor]}});
  mem.set('safePermitWorkAssignments:v1',JSON.stringify([{id:'TASK-1',title:'Pipe repair',description:'Controlled repair',permitType:'hot-work',
    siteId:'site1',areaId:'a1',site:'Plant B',area:'Utility Area',...future,supervisorId:'s1',supervisorName:'Sam Supervisor',supervisorCreatedAt:'t0',
    createdAt:new Date().toISOString(),workers:[{id:'w1',name:'Wael Worker',createdAt:'t1'}]}]));
  mem.set('safePermitAdminSitesAreas',JSON.stringify([{id:'site1',name:'Plant B',status:'Active',areas:[{id:'a1',name:'Utility Area',status:'Active'}]}]));
  const api=root.SafePermitAssignments,task=api.get('TASK-1');
  assert.ok(task,'assigned task must be readable for its worker');
  const form=basic(future,{assignmentId:'TASK-1',supervisorAccountId:'s1',supervisorAccountCreatedAt:'t0'});
  const permit=(id,status)=>({id,status,basicInfo:{assignmentId:'TASK-1'},ownerAccountId:'w1',ownerAccountCreatedAt:'t1'});
  const setPermits=list=>mem.set(STORE,JSON.stringify(list));

  setPermits([]);
  assert.doesNotThrow(()=>api.validateBasic(form));
  for(const status of ['Pending Supervisor Review','Returned for Correction','Approved','Active','Stopped','Closed'])
    { setPermits([permit('PTW-9100',status)]); assert.throws(()=>api.validateBasic(form),/already submitted/,status+' still occupies the task'); }
  for(const status of ['Rejected','Cancelled']) {
    setPermits([permit('PTW-9100',status)]);
    assert.doesNotThrow(()=>api.validateBasic(form),status+' must release the task');
    assert.equal(api.activePermit(task),null);
    assert.equal(api.workerPermit(task).status,status);
  }
  // Once the replacement exists it is the permit shown for the task, and it occupies the task again.
  setPermits([permit('PTW-9100','Rejected'),permit('PTW-9101','Pending Supervisor Review')]);
  assert.equal(api.workerPermit(task).id,'PTW-9101');
  assert.equal(api.activePermit(task).id,'PTW-9101');
  assert.throws(()=>api.validateBasic(form),/already submitted/);
  setPermits([permit('PTW-9101','Pending Supervisor Review'),permit('PTW-9100','Rejected')]);
  assert.equal(api.workerPermit(task).id,'PTW-9101');
}

// Fix 2 + 4: Admin cancel with a reason, and a closure gate with a recorded closer.
async function adminCancelAndClose(){
  const code=fs.readFileSync(path.join(__dirname,'../src/SafePermit.Web/wwwroot/admin/active-permits/active-permits.js'),'utf8');
  const nodes=new Map();
  const node=id=>{if(!nodes.has(id))nodes.set(id,{value:'',textContent:'',innerHTML:'',dataset:{},listeners:{},addEventListener(type,cb){this.listeners[type]=cb},
    setAttribute(){},focus(){},classList:{add(){},remove(){}}});return nodes.get(id)};
  const info={workerName:'QA Worker',site:'Plant B',area:'Utility Area',endDate:'2030-01-01',endTime:'16:00'};
  const records=[{id:'PTW-9200',status:'Active',basicInfo:info},{id:'PTW-9201',status:'Approved',basicInfo:info},{id:'PTW-9202',status:'Stopped',previousStatusBeforeStop:'Active',basicInfo:info}];
  const saves=[];
  let stops=[{id:'SW-1',permitId:'ptw-9200',status:'Stopped'}];
  const window={SafePermitData:{repository:{listKnownPermits:async()=>records.map(r=>({...r})),getPermit:async id=>{const r=records.find(p=>p.id===id);return r&&{...r}},
      savePermit:async p=>{saves.push(p);const i=records.findIndex(r=>r.id===p.id);records[i]=p;return p}}},
    SafePermitSafety:{list:async()=>stops},SafePermitAccounts:{sessionAccount:()=>({id:'a1',name:'Ada Admin'})},addEventListener(){}};
  const ctx={window,document:require('./helpers/admin-view-dom.cjs').adminViewDom(node),URLSearchParams,location:{search:''},CSS:{escape:String},localStorage:{getItem:()=>null,setItem(){}},console};
  vm.runInNewContext(shared("permit-status-display.js"),ctx);
  vm.runInNewContext(code,ctx);
  await new Promise(resolve=>setImmediate(resolve));
  const html=()=>node('activePermitList').innerHTML;
  assert.match(html(),/data-action="cancel"[^>]*data-id="PTW-9201"/);
  assert.match(html(),/data-action="cancel"[^>]*data-id="PTW-9202"/);
  assert.doesNotMatch(html(),/data-action="cancel"[^>]*data-id="PTW-9200"/,'an Active permit is closed or stopped, not cancelled');
  const click=(action,id,reason)=>node('activePermitList').listeners.click({target:{closest:()=>({dataset:{action,id},disabled:false,
    closest:selector=>selector==='.active-cancel'?{querySelector:()=>({value:reason??'',focus(){}})}:null})}});
  const feedback=()=>node('activationFeedback');
  // Records come from another vm realm, so compare plain JSON rather than cross-realm arrays.
  const trail=permit=>JSON.parse(JSON.stringify(permit.auditTrail.map(e=>[e.type,e.from,e.to])));

  // Cancellation needs a reason and records who/when/why plus the prior state.
  await click('confirm-cancel','PTW-9201','');
  assert.equal(feedback().dataset.state,'error');assert.equal(saves.length,0);
  await click('confirm-cancel','PTW-9201','Work package withdrawn');
  assert.equal(saves.length,1);
  const cancelled=records.find(r=>r.id==='PTW-9201');
  assert.equal(cancelled.status,'Cancelled');assert.equal(cancelled.cancelReason,'Work package withdrawn');
  assert.equal(cancelled.previousStatusBeforeCancel,'Approved');assert.equal(cancelled.cancelledBy,'Ada Admin');
  assert.ok(Date.parse(cancelled.cancelledAt));
  assert.deepEqual(trail(cancelled),[['PERMIT_CANCELLED','Approved','Cancelled']]);
  await click('confirm-cancel','PTW-9202','Site closed');
  assert.equal(records.find(r=>r.id==='PTW-9202').status,'Cancelled');
  assert.equal(records.find(r=>r.id==='PTW-9202').previousStatusBeforeCancel,'Stopped');
  assert.match(html(),/Cancelled/);

  // Closing is blocked while a stop-work case for the permit is open, then records the closer.
  const before=saves.length;
  await click('confirm-close','PTW-9200','Work completed and the site was left clean.');
  assert.equal(feedback().dataset.state,'error');assert.match(feedback().textContent,/stop-work/i);
  assert.equal(saves.length,before);assert.equal(records.find(r=>r.id==='PTW-9200').status,'Active');
  stops=[{id:'SW-1',permitId:'PTW-9200',status:'Resolved'}];
  await node('header').children.find(child=>child.tagName==='BUTTON').onclick();
  await new Promise(resolve=>setImmediate(resolve));
  await click('confirm-close','PTW-9200','Work completed and the site was left clean.');
  const closed=records.find(r=>r.id==='PTW-9200');
  assert.equal(closed.status,'Closed');assert.equal(closed.closedBy,'Ada Admin');assert.equal(closed.closedById,'a1');
  assert.ok(Date.parse(closed.closedAt));
  assert.deepEqual(trail(closed),[['PERMIT_CLOSED','Active','Closed']]);
}

// A supervisor cannot assign a task whose schedule is already over.
function assignmentExpiry(){
  const worker={id:'w1',createdAt:'t1',role:'Worker',name:'Wael Worker',status:'Active'};
  const supervisor={id:'s1',createdAt:'t0',role:'Supervisor',name:'Sam Supervisor',status:'Active'};
  const {root,mem}=engine(['data-adapter.js','work-assignments.js'],{
    document:{addEventListener(){},documentElement:{lang:'en'},querySelectorAll:()=>[]},location:{pathname:'/'},
    crypto:{randomUUID:()=>'fixed-id'},SafePermitAccounts:{sessionAccount:()=>supervisor,listUsers:()=>[worker,supervisor]}});
  mem.set('safePermitAdminSitesAreas',JSON.stringify([{id:'site1',name:'Plant B',status:'Active',areas:[{id:'a1',name:'Utility Area',status:'Active'}]}]));
  const hazard={hazard:'Pipe heat',controls:'Fire watch and blanket in place',initialLikelihood:4,initialSeverity:3,residualLikelihood:2,residualSeverity:2};
  const input=dates=>({siteId:'site1',areaId:'a1',workerIds:['w1'],permitType:'hot-work',title:'Pipe repair',description:'Controlled repair',hazards:[hazard],...dates});
  assert.throws(()=>root.SafePermitAssignments.create(input(past)),/end time has already passed/);
  assert.equal(JSON.parse(mem.get('safePermitWorkAssignments:v1')||'[]').length,0,'a refused task must not be stored');
  const task=root.SafePermitAssignments.create(input(future));
  assert.equal(task.id,'TASK-fixed-id');
  assert.equal(JSON.parse(mem.get('safePermitWorkAssignments:v1')).length,1);
}

// Submitting (new or corrected) is refused once the scheduled end has passed.
async function submissionExpiry(){
  const {root}=engine(['data-adapter.js']);
  const repo=root.SafePermitData.repository;
  const evidence=id=>({riskAssessment:{hazards:[{hazard:'Fire',controls:'Fire watch and extinguisher',initialScore:12,residualScore:6}]},
    safetyChecklist:{permitId:id,confirmed:true,answers:[{item:'ppe',required:true,answer:'yes'}]}});
  const submission=(id,dates)=>({id,status:'Pending Supervisor Review',basicInfo:basic(dates),...evidence(id)});

  await assert.rejects(async()=>repo.createPermit(submission('PTW-9400',past)),/scheduled end time has already passed/);
  assert.equal(await repo.getPermit('PTW-9400'),null,'a refused submission must not be stored');
  const created=await repo.createPermit(submission('PTW-9401',future));
  assert.equal(created.status,'Pending Supervisor Review');

  // A permit returned for correction cannot be resubmitted on an expired schedule either.
  await repo.savePermit({id:'PTW-9402',status:'Returned for Correction',basicInfo:basic(past),...evidence('PTW-9402')});
  await assert.rejects(repo.resubmitPermit({id:'PTW-9402',basicInfo:basic(past),...evidence('PTW-9402')}),/scheduled end time has already passed/);
  assert.equal((await repo.getPermit('PTW-9402')).status,'Returned for Correction');
  const resubmitted=await repo.resubmitPermit({id:'PTW-9402',basicInfo:basic(future),...evidence('PTW-9402')});
  assert.equal(resubmitted.status,'Pending Supervisor Review');assert.equal(resubmitted.revision,2);
}

// A cancelled permit must read as cancelled to the worker, never as "under review".
async function workerSeesCancelled(){
  const worker={id:'w1',createdAt:'t1',role:'Worker',name:'Wael Worker'};
  const {root}=engine(['data-adapter.js','permit-status-display.js','worker-updates.js'],{
    addEventListener(){},document:{addEventListener(){},documentElement:{lang:'en'},querySelector:()=>null},
    SafePermitAccounts:{sessionAccount:()=>worker},SafePermitAssignments:{list:()=>[],workerPermit:()=>null}});
  await root.SafePermitData.repository.savePermit({id:'PTW-9300',status:'Cancelled',cancelReason:'Work package withdrawn',
    updatedAt:new Date().toISOString(),basicInfo:basic(future)});
  const rows=root.SafePermitWorkerUpdates.list().filter(row=>/PTW-9300/.test(row.body));
  assert.equal(rows.length,1);assert.equal(rows[0].title,'Permit cancelled');assert.match(rows[0].body,/Work package withdrawn/);
  const source=fs.readFileSync(path.join(__dirname,'../src/SafePermit.Web/wwwroot/worker/permits/permits.js'),'utf8');
  const statusGroup=vm.runInNewContext('('+/function statusGroup\(status\)\{[^\n]*\}/.exec(source)[0].replace('function statusGroup','function')+')',{window:root});
  assert.equal(statusGroup('Cancelled'),'cancelled');
  assert.equal(statusGroup('Rejected'),'rejected');assert.equal(statusGroup('Pending Safety Review'),'pending');
}

(async()=>{
  await stopAndResume();
  assignmentExpiry();
  await submissionExpiry();
  await workerSeesCancelled();
  await approvalExpiry();
  reassignAfterRelease();
  await adminCancelAndClose();
  console.log('Workflow dead-end fixes: stop/resume, approval expiry, task re-permit, cancel and closure gate PASSED');
})().catch(error=>{console.error(error);process.exitCode=1});
