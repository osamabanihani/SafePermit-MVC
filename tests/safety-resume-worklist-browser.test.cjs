const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {launch}=require('./helpers/browser.cjs');
const {basicInfo}=require('./qa-evidence-fixtures.cjs');
test('Controlled resume lists stopped permits with the next step; command center headings follow the sidebar',{timeout:75000},async()=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'));
 async function until(fn){for(let i=0;i<100;i++){try{if(await b.eval(fn))return}catch{}await b.delay(50)}throw Error('Timed out '+fn)}
 try{
  await b.goto('/auth/login/');
  await b.eval(info=>localStorage.setItem('safePermitSubmittedPermits',JSON.stringify([{id:'PTW-QA-STOP',status:'Active',basicInfo:info}])),basicInfo({workTitle:'QA stopped job'}));
  await b.goto('/safety/controlled-resume/');await until(()=>!!window.SafePermitWorkflow);
  await b.eval(async()=>{await SafePermitWorkflow.recordStopWork({permitId:'PTW-QA-STOP',title:'QA unsafe condition'})});
  await b.goto('/safety/controlled-resume/');
  await until(()=>!!document.querySelector('#stoppedList .resume-queue__row'));
  assert.equal(await b.eval(()=>document.querySelector('#stoppedList .resume-queue__row').dataset.next),'close');
  assert.match(await b.eval(()=>document.querySelector('#stoppedList').textContent),/PTW-QA-STOP · QA stopped job/);
  // Closing the stop-work report moves the permit to the "request" step; the report cannot be reopened afterwards.
  await b.eval(async()=>{const s=(await SafePermitSafety.list('stopworks'))[0];await SafePermitSafety.upsert('stopworks',{...s,status:'Resolved'})});
  await b.goto('/safety/controlled-resume/');
  await until(()=>document.querySelector('#stoppedList .resume-queue__row')?.dataset.next==='request');
  await b.eval(()=>document.querySelector('#stoppedList button').click());
  await until(()=>document.getElementById('permit').value==='PTW-QA-STOP'&&!!document.querySelector('.resume-current-state'));
  await b.goto('/safety/risk-command-center/#stopworks');
  await until(()=>document.querySelector('#suite-title')?.textContent==='Stop-Work Center'&&document.querySelector('#suite-lede').textContent.length>20);
  assert.equal(await b.eval(()=>document.getElementById('workflow-panel').hidden),true);
  assert.deepEqual(b.errors,[]);
 }finally{await b.close()}
});
