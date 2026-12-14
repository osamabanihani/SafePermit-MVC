const assert=require('node:assert/strict'),fs=require('fs'),vm=require('vm'),path=require('path');
const map=new Map();const root={localStorage:{getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)},dispatchEvent(){},CustomEvent:class{constructor(type,options){this.type=type;this.detail=options.detail}},console};root.window=root;root.globalThis=root;vm.createContext(root);
const load=f=>vm.runInContext(fs.readFileSync(path.join(__dirname,'../src/SafePermit.Web/wwwroot/shared/js',f),'utf8'),root);load('data-adapter.js');load('safety-suite-store.js');load('safety-workflow.js');
const {basicInfo,safety}=require('./qa-evidence-fixtures.cjs');
(async()=>{
const a=root.SafePermitData.repository,w=root.SafePermitWorkflow;
// A stopped permit and work that started in the same area while it was stopped must collide at resume review.
await a.savePermit({id:'STOP1',status:'Stopped',previousStatusBeforeStop:'Active',basicInfo:basicInfo(),...safety('STOP1'),area:'Plant A',startTime:'2099-10-15T10:00:00',endTime:'2099-10-15T12:00:00'});
await a.savePermit({id:'LIVE1',status:'Active',basicInfo:basicInfo(),...safety('LIVE1'),area:'plant a',startTime:'2099-10-15T11:00:00',endTime:'2099-10-15T13:00:00'});
assert.equal(w.simopsCandidates(await a.listKnownPermits()).length,0,'stopped permits are not live for the general scan');
const review=await w.getReview('STOP1');
assert.equal(review.counts.simops,1);
assert.ok(review.blockers.includes('SIMOPS conflict review required'));
// A permit that is not under review stays excluded: the other permit's review is not affected by an unrelated stopped one.
await a.savePermit({id:'STOP2',status:'Stopped',previousStatusBeforeStop:'Active',basicInfo:basicInfo(),area:'Plant B',startTime:'2099-10-15T10:00:00',endTime:'2099-10-15T12:00:00'});
await a.savePermit({id:'LIVE2',status:'Active',basicInfo:basicInfo(),area:'Plant B',startTime:'2099-10-15T10:00:00',endTime:'2099-10-15T12:00:00'});
assert.equal((await w.getReview('LIVE2')).counts.simops,0);
// Source-level guards for the page-level fixes.
const read=f=>fs.readFileSync(path.join(__dirname,'../src/SafePermit.Web/wwwroot',f),'utf8');
assert.match(read('safety/risk-overview/risk-overview.js'),/hasCompleteChecklist\(permit\)/,'high-risk page must not show a missing checklist as Ready');
assert.match(read('safety/controlled-resume/resume.js'),/stoppedList/);
assert.doesNotMatch(read('safety/review-queue/index.html')+read('safety/history/index.html')+read('safety/risk-overview/index.html'),/Back to Dashboard/);
console.log('safety cycle fixes PASSED');
})().catch(e=>{console.error(e);process.exitCode=1});
