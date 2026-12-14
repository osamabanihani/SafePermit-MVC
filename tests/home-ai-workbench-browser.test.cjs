const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');const{launch}=require('./helpers/browser.cjs');
test('AI scenario reel keeps simulation, decisions, localization and responsive controls',{timeout:35000},async()=>{const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot')),out=path.resolve(__dirname,'../docs/qa/ai-workbench');fs.mkdirSync(out,{recursive:true});async function shot(name){const clip=await b.eval(()=>{const r=document.getElementById('ai-support').getBoundingClientRect();return{x:r.x+scrollX,y:r.y+scrollY,width:r.width,height:r.height,scale:1}});const r=await b.command('Page.captureScreenshot',{format:'png',clip,captureBeyondViewport:true});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(r.data,'base64'));}try{
 await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 for(const[w,lang,theme]of[[1440,'en','dark'],[768,'en','light'],[390,'ar','dark']]){
  await b.command('Emulation.setDeviceMetricsOverride',{width:w,height:1000,deviceScaleFactor:1,mobile:false});await b.goto('/');await b.eval(async({lang,theme})=>{await SafePermitI18n.setLanguage(lang);SafePermitTheme.setTheme(theme);await document.fonts.ready;document.getElementById('ai-support').scrollIntoView({behavior:'instant'});window.aiStorageSnapshot=JSON.stringify({...localStorage});},{lang,theme});await b.delay(80);
  assert.equal(await b.eval(()=>document.documentElement.scrollWidth>innerWidth),false);assert.equal(await b.eval(()=>document.querySelectorAll('[data-sx-scenario]').length),3);assert.equal(await b.eval(()=>getComputedStyle(document.querySelector('.sx-console__empty')).display==='none'),false);
  if(w===1440)await shot('desktop-idle');
  for(let scenario=0;scenario<3;scenario++){
   await b.eval(i=>{document.querySelector('[data-sx-scenario="'+i+'"]').click();document.querySelector('[data-sx-run]').click()},scenario);
   assert.equal(await b.eval(()=>document.querySelectorAll('.sx-finding').length),5);assert.equal(await b.eval(()=>document.getElementById('ai-support').dataset.state),'done');assert.equal(await b.eval(()=>getComputedStyle(document.querySelector('.sx-console__empty')).display),'none');
  }
  assert.equal(await b.eval(()=>document.querySelectorAll('.sx-finding:not([hidden])').length),1);
  await b.eval(()=>document.querySelector('[data-sx-note-next]').click());assert.equal(await b.eval(()=>document.querySelector('.sx-review-stop[aria-pressed=true]').dataset.kind),'control');
  await b.eval(()=>document.querySelectorAll('.sx-review-stop')[3].click());assert.equal(await b.eval(()=>document.querySelector('.sx-finding:not([hidden])').dataset.kind),'missing');
  if(w===1440){await b.eval(()=>document.querySelectorAll('.sx-review-stop')[1].click());await shot('desktop-preview');}
  await b.eval(()=>document.querySelectorAll('.sx-review-stop')[0].click());
  await b.eval(()=>document.querySelector('.sx-finding__btn--accept').click());assert.equal(await b.eval(()=>document.activeElement.getAttribute('aria-pressed')),'true');await b.eval(()=>document.querySelector('.sx-finding__btn--dismiss').click());assert.equal(await b.eval(()=>document.querySelector('.sx-finding').dataset.decision),'dismiss');
  assert.equal(await b.eval(()=>JSON.stringify({...localStorage})===window.aiStorageSnapshot),true);
  assert.ok(await b.eval(()=>Math.min(...Array.from(document.querySelectorAll('#ai-support button')).filter(b=>b.getBoundingClientRect().height>0).map(b=>b.getBoundingClientRect().height)))>=44);
  if(lang==='ar')assert.match(await b.eval(()=>document.querySelector('.sx-console__empty h4').textContent),/بشري/);
  assert.equal(await b.eval(()=>document.documentElement.scrollWidth>innerWidth),false);await shot(w===1440?'desktop-results':w+'-'+lang);
 }
 await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});await b.eval(()=>{document.querySelector('[data-sx-scenario="0"]').click();document.querySelector('[data-sx-run]').click()});assert.equal(await b.eval(()=>document.querySelector('[data-sx-run]').disabled),true);for(let attempt=0;attempt<50;attempt++){if(await b.eval(()=>document.getElementById('ai-support').dataset.state==='done'))break;await b.delay(200);}assert.equal(await b.eval(()=>document.getElementById('ai-support').dataset.state),'done');assert.deepEqual(b.errors,[]);
}finally{await b.close();}});
