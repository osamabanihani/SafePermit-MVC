const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {basicInfo,safety,decision}=require('./qa-evidence-fixtures.cjs');
function env(){
 const store=new Map(),ctx={console,Date,Promise,Map,Set,JSON,CustomEvent:class{},dispatchEvent(){},document:{documentElement:{lang:'en'}},
  localStorage:{getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)}};
 ctx.window=ctx;vm.createContext(ctx);
 for(const file of ['data-adapter','safety-suite-store','safety-workflow','incident-workflow'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/SafePermit.Web/wwwroot/shared/js',file+'.js'),'utf8'),ctx);
 return{ctx,store,data:ctx.SafePermitData,repo:ctx.SafePermitData.repository,api:ctx.SafePermitSafety,flow:ctx.SafePermitWorkflow,incidents:ctx.SafePermitIncidents};
}
const permit=(extra={})=>({id:'PTW-8808',status:'Pending Supervisor Review',basicInfo:basicInfo(),...safety('PTW-8808'),...extra});
for(const value of [1.5,'1.5',49.9,'2.01'])test('whole worker count is enforced for create, correction, approval and activation: '+value,async()=>{
 const e=env(),p=permit({basicInfo:basicInfo({workerCount:value})});
 assert.match(e.data.validateWorkerCount(value),/workers/i);
 await assert.rejects(e.repo.createPermit(p),/workers/i);assert.equal(e.store.size,0);
 e.data.savePermit({...p,status:'Returned for Correction'});let snapshot=[...e.store];
 await assert.rejects(e.repo.resubmitPermit(p),/workers/i);assert.deepEqual([...e.store],snapshot);
 e.data.savePermit(p);snapshot=[...e.store];
 await assert.rejects(e.repo.applyDecision(decision(p.id,'supervisor'),'supervisor'),/workers/i);assert.deepEqual([...e.store],snapshot);
 e.data.savePermit({...p,status:'Approved'});snapshot=[...e.store];
 await assert.rejects(e.repo.savePermit({...p,status:'Active'}),/workers/i);assert.deepEqual([...e.store],snapshot);
});
for(const raw of ['{broken','{}','null','', '[null]','[42]','[[]]'])test('damaged safety storage cannot be silently read, overwritten or deleted: '+JSON.stringify(raw),async()=>{
 const e=env(),key='safepermit:safety-suite:v1:gates';e.data.savePermit(permit());e.store.set(key,raw);const snapshot=[...e.store];
 await assert.rejects(e.api.list('gates'),/Unverifiable safety records/);
 await assert.rejects(e.api.upsert('gates',{title:'Unrelated gate',permitId:'PTW-OTHER'}),/Unverifiable safety records/);
 await assert.rejects(e.api.remove('gates','missing'),/Unverifiable safety records/);
 const review=await e.flow.getReview('PTW-8808');assert.equal(review.eligibleForDemoApproval,false);assert.match(review.blockers.join(';'),/Unverifiable safety records/);
 await assert.rejects(e.repo.applyDecision(decision('PTW-8808','supervisor'),'supervisor'),/Unverifiable safety records/);
 assert.deepEqual([...e.store],snapshot);
});
test('incident actions reject impossible calendar dates without saving',async()=>{
 const e=env(),incident=await e.api.upsert('incidents',{title:'Synthetic near miss',status:'Open'}),snapshot=[...e.store];
 for(const due of ['2027-02-29','2026-02-30','2026-04-31'])await assert.rejects(e.incidents.addAction(incident.id,{title:'Corrective action',owner:'Synthetic reviewer',due}),/valid due date/);
 assert.deepEqual([...e.store],snapshot);
});
test('competency expiry follows the local calendar used by permit schedules at midnight',async()=>{
 const e=env();
 vm.runInContext(`Date = class extends Date {
  constructor(...args){super(...(args.length?args:['2026-10-27T21:30:00Z']))}
  getFullYear(){return 2026} getMonth(){return 9} getDate(){return 28}
 }`,e.ctx);
 e.data.savePermit(permit({requiresSafetyPassport:true}));
 await e.api.upsert('passports',{title:'Synthetic competency',permitId:'PTW-8808',status:'Verified',due:'2026-10-27'});
 const review=await e.flow.getReview('PTW-8808');assert.equal(review.counts.competencyIssues,1);assert.equal(review.eligibleForDemoApproval,false);
});
test('correction boundary archives the live cycle and clears all prior approvals itself',async()=>{
 const e=env(),old=permit({status:'Returned for Correction',revision:3,submittedAt:'2026-10-13T08:00:00Z',
  supervisorDecision:decision('PTW-8808','supervisor'),safetyDecision:{...decision('PTW-8808','safety'),decision:'return'},
  workflowHistory:[{revision:2}],auditTrail:[{type:'PRESERVE_LIVE_EVIDENCE'}]});
 e.data.savePermit(old);
 const result=await e.repo.resubmitPermit(permit({revision:99,workflowHistory:[],auditTrail:[]}));
 assert.equal(result.status,'Pending Supervisor Review');assert.equal(result.revision,4);
 for(const role of ['supervisor','safety','admin'])assert.equal(result[role+'Decision'],null);
 assert.equal(result.workflowHistory.length,2);assert.equal(result.workflowHistory[1].revision,3);
 assert.equal(result.workflowHistory[1].safetyDecision.decision,'return');assert.equal(result.auditTrail[0].type,'PRESERVE_LIVE_EVIDENCE');
 assert.equal(result.submittedAt,old.submittedAt);assert.ok(Number.isFinite(Date.parse(result.resubmittedAt)));
 await assert.rejects(e.repo.resubmitPermit(permit()),/no longer awaits correction/);
});
for(const [key,raw]of [['safePermitSubmittedPermits','{broken'],['safePermitSubmittedPermits','{}'],['safePermitSubmittedPermits','[null]'],['safePermitSubmittedPermit','[]']])test('canonical updates preserve damaged permit storage: '+key+' '+raw,async()=>{
 const e=env();e.data.savePermit(permit());e.store.set(key,raw);const snapshot=[...e.store];
 await assert.rejects(e.repo.savePermit(permit({status:'Stopped'})),/Unverifiable permit storage/);assert.deepEqual([...e.store],snapshot);
});
for(const role of ['supervisor','safety','admin'])for(const action of ['return','reject'])test(role+' '+action+' is a terminal review result until explicit valid correction',async()=>{
 const e=env(),record=decision('PTW-8808',role),target=action==='return'?'Returned for Correction':'Rejected';
 e.data.savePermit(permit({status:record.previousStatus}));
 const result=await e.repo.applyDecision({...record,decision:action,newStatus:target},role);
 assert.equal(result.status,target);const snapshot=[...e.store];
 await assert.rejects(e.repo.applyDecision(record,role),/Invalid workflow transition/);assert.deepEqual([...e.store],snapshot);
 if(action==='reject')await assert.rejects(e.repo.resubmitPermit(permit()),/no longer awaits correction/);
});
