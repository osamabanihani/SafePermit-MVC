const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {launch}=require('./helpers/browser.cjs');
test('Risk choices explain the selected meaning and show an honest before/after comparison without changing ratings',{timeout:65000},async()=>{
 const root=path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'),b=await launch(root),out=path.join(root,'../../../docs/qa/risk-selection-meaning');fs.mkdirSync(out,{recursive:true});
 async function shot(name){const r=await b.command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(r.data,'base64'));}
 try{
  await b.command('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false});await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await b.goto('/worker/create-permit/risk-assessment/');await b.eval(()=>{document.getElementById('addHazardButton').click();const c=document.querySelector('.hazard-card');c.querySelector('.hazard-name').value='Contact with live electrical parts';c.querySelector('.control-measures').value='Verified isolation; responsible technician; test before work';[['.initial-likelihood','1'],['.initial-severity','1'],['.residual-likelihood','3'],['.residual-severity','2']].forEach(([selector,value])=>{const el=c.querySelector(selector);el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}));});});
  assert.match(await b.eval(()=>document.querySelector('.initial-likelihood').parentElement.querySelector('.risk-selection-help').textContent),/exceptional/);
  assert.match(await b.eval(()=>document.querySelector('.initial-severity').parentElement.querySelector('.risk-selection-help').textContent),/small and limited/);
  assert.equal(await b.eval(()=>document.querySelector('.risk-control-impact__value').textContent),'1 → 6');
  assert.equal(await b.eval(()=>document.querySelector('.risk-control-impact').dataset.comparison),'increased');
  assert.equal(await b.eval(()=>document.querySelector('.risk-control-impact').textContent.includes('%')),false);
  assert.equal(await b.eval(()=>document.querySelector('.risk-control-impact__track')),null);
  await b.eval(()=>document.getElementById('riskForm').requestSubmit());
  assert.equal(await b.eval(()=>document.querySelector('.residual-severity').closest('.risk-assessment-phase').getAttribute('aria-invalid')),'true');
  assert.notEqual(await b.eval(()=>document.querySelector('.residual-severity').getAttribute('aria-invalid')),'true');
  assert.match(await b.eval(()=>location.pathname),/risk-assessment/);
  await b.eval(()=>{document.querySelector('.risk-control-impact').scrollIntoView({block:'center'});document.getElementById('saveRiskDraft').click();});
  assert.deepEqual(await b.eval(()=>{const h=JSON.parse(localStorage.getItem('safePermitDraftRiskAssessment')).hazards[0];return[h.initialLikelihood,h.initialSeverity,h.residualLikelihood,h.residualSeverity,h.initialScore,h.residualScore].map(Number);}),[1,1,3,2,1,6]);await shot('increased-desktop');
  await b.eval(()=>{const c=document.querySelector('.hazard-card');[['.initial-likelihood','3'],['.initial-severity','4'],['.residual-likelihood','1'],['.residual-severity','4']].forEach(([selector,value])=>{const el=c.querySelector(selector);el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}));});});
  assert.equal(await b.eval(()=>document.querySelector('.risk-control-impact__value').textContent),'12 → 4');
  assert.equal(await b.eval(()=>document.querySelector('.risk-control-impact').dataset.comparison),'decreased');
  assert.equal(await b.eval(()=>document.querySelector('.residual-severity').value),'4');
  await b.command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});await b.eval(()=>{SafePermitTheme.setTheme('dark');SafePermitI18n.setLanguage('ar');document.querySelector('.initial-likelihood').value='1';document.querySelector('.initial-likelihood').dispatchEvent(new Event('change',{bubbles:true}));document.querySelector('.initial-likelihood').scrollIntoView({block:'center'});});await b.delay(100);
  assert.match(await b.eval(()=>document.querySelector('.initial-likelihood').parentElement.querySelector('.risk-selection-help').textContent),/نادر.*استثنائية/);
  assert.equal(await b.eval(()=>getComputedStyle(document.querySelector('.risk-score-calculation')).direction),'ltr');
  assert.equal(await b.eval(()=>document.documentElement.scrollWidth>innerWidth+1),false);await shot('choices-mobile-ar');
  assert.deepEqual(b.errors,[]);
 }finally{await b.close();}
});
