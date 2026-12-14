const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {launch}=require('./helpers/browser.cjs');
const {basicInfo}=require('./qa-evidence-fixtures.cjs');
test('Safety dashboard explains hazard counts and compares before/after without overlapping arrows or changing records',{timeout:75000},async()=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot')),out=path.resolve(__dirname,'../docs/qa/safety-dashboard-clarity');fs.mkdirSync(out,{recursive:true});
 async function until(fn){for(let i=0;i<100;i++){try{if(await b.eval(fn))return}catch{}await b.delay(50)}throw Error('Timed out '+fn)}
 async function shot(name){const s=await b.command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(s.data,'base64'))}
 try{
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await b.goto('/auth/login/');await b.eval(p=>localStorage.setItem('safePermitSubmittedPermits',JSON.stringify([p])),{
   id:'PTW-QA-CLARITY',status:'Pending Safety Review',basicInfo:basicInfo({workerName:'QA Worker'}),riskAssessment:{hazards:[
    {hazard:'QA recorded energy hazard',controls:'QA documented isolation evidence',initialLikelihood:3,initialSeverity:4,initialScore:12,residualLikelihood:2,residualSeverity:2,residualScore:4},
    {hazard:'QA score-only assessment',controls:'QA controls need reassessment',initialScore:6,residualScore:6}
   ]}
  });const raw=await b.eval(()=>localStorage.getItem('safePermitSubmittedPermits'));
  await b.command('Emulation.setDeviceMetricsOverride',{width:1440,height:1050,deviceScaleFactor:1,mobile:false});
  await b.goto('/safety/dashboard/');await until(()=>!!document.querySelector('.spr-cell .spr-cell__n'));
  await b.eval(()=>SafePermitTheme.setTheme('light'));
  assert.match(await b.eval(()=>document.querySelector('.spr-view-help').textContent),/count hazards, not risk scores/);
  assert.equal(await b.eval(()=>[...document.querySelectorAll('.spr-cell__n')].reduce((n,e)=>n+Number(e.textContent),0)),1);
  assert.equal(await b.eval(()=>document.querySelector('.spr-flag--quiet .spc-num').textContent),'1');
  assert.match(await b.eval(()=>document.querySelector('.spr-flag:not(.spr-flag--quiet)').textContent),/do not meet the risk approval rules/);
  await b.eval(()=>document.querySelector('.spr-help summary').click());assert.match(await b.eval(()=>document.querySelector('.spr-help').textContent),/below 10 and lower than its initial score/);
  await b.eval(()=>{document.querySelector('.spr-help summary').click();document.querySelector('.spc-deck--safety').scrollIntoView({block:'start'})});await shot('desktop-light-matrix');
  await b.eval(()=>[...document.querySelectorAll('.spr-controls button')].find(b=>b.textContent==='Compare before / after').click());
  assert.equal(await b.eval(()=>document.querySelectorAll('.spr-moves').length),0);
  assert.equal(await b.eval(()=>document.querySelectorAll('.spr-compare-table tbody tr').length),2);
  assert.deepEqual(await b.eval(()=>[...document.querySelectorAll('.spr-compare-table tbody tr:first-child td .spc-num')].map(n=>n.textContent)),['12','4']);
  assert.deepEqual(await b.eval(()=>[...document.querySelectorAll('.spr-compare-table tbody tr:nth-child(2) td .spc-num')].map(n=>n.textContent)),['6','6']);
  await b.eval(()=>document.querySelector('.spr-compare-inspect').focus());await b.command('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'});await b.command('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});assert.match(await b.eval(()=>document.querySelector('.spc-panel').textContent),/QA recorded energy hazard/);
  await shot('desktop-light-comparison');
  await b.command('Emulation.setDeviceMetricsOverride',{width:390,height:1000,deviceScaleFactor:1,mobile:false});await b.eval(async()=>{SafePermitTheme.setTheme('dark');await SafePermitI18n.setLanguage('ar')});
  assert.equal(await b.eval(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.match(await b.eval(()=>document.querySelector('.spr-view-help').textContent),/قارن كل خطر/);
  await b.eval(()=>document.querySelector('.spr-comparison').scrollIntoView({block:'center'}));await shot('mobile-dark-ar-comparison');
  assert.equal(await b.eval(()=>localStorage.getItem('safePermitSubmittedPermits')),raw);
  assert.deepEqual(b.errors,[]);
 }finally{await b.close()}
});
