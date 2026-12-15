/* MVC usability: preserve every route and review action while making secondary reading optional. */
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {serverUi}=require('./ui-harness.cjs');

test('MVC workspaces remain readable and keyboard accessible in English and Arabic', {timeout:300000},async()=>{
 const ui=await serverUi({port:5389,env:{Demo__Enabled:'false'}}),{b,people}=ui;
 const out=fs.mkdtempSync(path.resolve('docs/qa/mvc-usability-20261215/browser-'));
 const evidence=[],visualIssues=[];
 async function inspect(name){
  await b.until(()=>document.readyState==='complete','loaded page');await ui.delay(450);
  const seen=await b.eval(()=>({lang:document.documentElement.lang,dir:document.documentElement.dir,width:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth+2,brokenImages:[...document.images].filter(i=>i.complete&&i.naturalWidth===0).length}));
  if(seen.overflow)visualIssues.push(name+': horizontal overflow');
  if(seen.brokenImages)visualIssues.push(name+': broken images');
  await ui.expectNoCspViolation(name);
  const contrasts=await b.eval(()=>{
   const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const ctx=canvas.getContext('2d',{willReadFrequently:true});
   const rgba=color=>{ctx.clearRect(0,0,1,1);ctx.fillStyle=color;ctx.fillRect(0,0,1,1);return [...ctx.getImageData(0,0,1,1).data];};
   const luminance=c=>c.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:Math.pow((v+.055)/1.055,2.4);}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
   return [...document.querySelectorAll('.sp-home-details > summary,.sp-plain-help > summary,.sp-fixed-rule,.sp-next-step-copy,.sp-ai-entry__hint,.sp-plain-help > p')].filter(n=>n.getBoundingClientRect().height>0).map(n=>{
    let p=n,bg;while(p){bg=rgba(getComputedStyle(p).backgroundColor);if(bg[3]===255)break;p=p.parentElement;}if(!p)bg=[255,255,255,255];const fg=rgba(getComputedStyle(n).color),a=luminance(fg),b=luminance(bg);return {text:n.textContent.trim(),ratio:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)};
   });
  });
  if(!contrasts.every(c=>c.ratio>=4.5))visualIssues.push(name+': '+JSON.stringify(contrasts));seen.contrasts=contrasts;
  const shot=await b.command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(shot.data,'base64'));evidence.push({name,...seen});
 }
 async function enter(summary){
  await b.eval(selector=>document.querySelector(selector).focus(),summary);
  await b.command('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'});
  await b.command('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
 }
 try{
  for(const role of ['worker','supervisor','safety','admin']){
   await b.signIn(people[role]);
   for(const lang of ['en','ar']){
    if(lang==='ar')await ui.phone();else await ui.desktop();await b.goto('/'+role+'/dashboard/');await ui.language(lang);await ui.theme(lang==='ar'?'dark':'light');
    await b.until(()=>!!document.querySelector('.sp-plain-help'),'optional help');
    assert.equal(await b.eval(()=>document.querySelector('.sp-plain-help').open),false,'help starts collapsed');
    assert.equal(await b.eval(()=>!!document.querySelector('.sp-ai-entry__action a[href]')),true,'primary review action retained');
    assert.equal(await b.eval(()=>!!document.querySelector('.sp-ai-entry__action a.sp-btn--secondary')),true,'optional help does not compete with the main task');
    assert.equal(await b.eval(()=>parseFloat(getComputedStyle(document.querySelector('.sp-next-step-copy')).fontSize)>=16),true,'readable task guidance');
    assert.equal(await b.eval(()=>document.querySelector('.spc-meta__badge').hidden&&document.querySelector('.spc-meta__note').hidden),true,'implementation labels stay out of the task view');
    assert.equal(await b.eval(()=>document.querySelector('.sp-next-step-copy').textContent.includes('clarity.')),false,'translated next action');
    await enter('.sp-plain-help > summary');await b.until(()=>document.querySelector('.sp-plain-help').open,'keyboard opens help');
    await enter('.sp-plain-help > summary');await b.until(()=>!document.querySelector('.sp-plain-help').open,'keyboard closes help');
    await b.eval(()=>document.querySelector('.sp-ai-entry').scrollIntoView({block:'center'}));await inspect(role+'-help-'+lang);
    await b.eval(()=>window.scrollTo(0,0));await inspect(role+'-'+lang);
   }
   if(role==='worker'){
    assert.equal(await b.eval(()=>document.querySelector('.sp-worker-filters').open),false,'duplicate status shortcuts start folded');
    assert.equal(await b.eval(()=>document.querySelectorAll('.sp-worker-filters a').length),4);
    assert.equal(await b.eval(()=>!!document.querySelector('.sp-worker-navigation [data-sp-nav-id=tracking]')),true,'tracking remains in daily work');
    const ids=await b.eval(()=>[...document.querySelectorAll('#workerSidebar .sp-session-nav a')].map(a=>a.dataset.spNavId));
    assert.equal(ids.length,new Set(ids).size);assert.equal(ids.length,15,'all existing destinations retained once');
    await b.goto('/worker/permits/?status=returned');await b.until(()=>document.querySelector('.sp-worker-filters')?.open,'active filter auto expands');
   }
   if(role==='admin')for(const lang of ['en','ar']){
    if(lang==='ar')await ui.phone();else await ui.desktop();await b.goto('/admin/settings/');await ui.language(lang);await ui.theme(lang==='ar'?'dark':'light');
    assert.equal(await b.eval(()=>document.querySelectorAll('.admin-setting-rule').length),5);
    assert.equal(await b.eval(()=>document.querySelector('.admin-settings-header > div > .sp-plain-help').open),false,'configuration detail is optional');
    assert.equal(await b.eval(()=>document.querySelector('.admin-settings-header > div > p').textContent.trim().length<100),true,'settings starts with a short instruction');
    assert.equal(await b.eval(()=>[...document.querySelectorAll('.admin-setting-rule input')].every(i=>i.hidden&&i.disabled&&i.checked)),true,'fixed rules are still enforced');
    assert.equal(await b.eval(()=>[...document.querySelectorAll('.sp-fixed-rule')].every(i=>i.textContent.trim()=== (document.documentElement.lang==='ar'?'قاعدة ثابتة':'Always enforced'))),true);
    await inspect('settings-'+lang);
    await b.eval(()=>document.querySelector('.admin-setting-rule').scrollIntoView({block:'center'}));await inspect('settings-rules-'+lang);
   }
   await b.goto('/'+role+'/dashboard/');await b.signOut();
  }
  for(const lang of ['en','ar']){
   if(lang==='ar')await ui.phone();else await ui.desktop();await b.goto('/');await ui.language(lang);await ui.theme(lang==='ar'?'dark':'light');
   assert.equal(await b.eval(()=>document.querySelectorAll('.sp-home-details:not([open])').length),2);
   const labels=await b.eval(()=>[...document.querySelectorAll('.sp-home-details > summary')].map(s=>({text:s.textContent.trim(),height:s.getBoundingClientRect().height})));
   assert.ok(labels.every(l=>l.height>=44),'optional sections have touch-sized controls');
   assert.ok(labels.every(l=>lang==='ar'?/[\u0600-\u06ff]/.test(l.text):!/clarity\./.test(l.text)),'optional sections follow the page language');
   assert.equal(await b.eval(()=>document.getElementById('spIndustrialFilm')),null,'duplicated film removed from the MVC home');
   await b.eval(()=>document.querySelector('.sp-home-details').scrollIntoView({block:'center'}));await inspect('home-'+lang);
   await b.goto('/#ai-support');await b.until(()=>document.querySelector('#ai-support').closest('details').open,'direct AI example link reveals optional content');
   await ui.delay(500);await b.eval(()=>document.getElementById('ai-support').scrollIntoView({block:'start'}));await inspect('home-ai-'+lang);
   assert.equal(await b.eval(()=>!!document.querySelector('#ai-support [data-sx="aiDisclaimer"]')||/predefined|جاهزة|محاكاة|Simulation/.test(document.querySelector('#ai-support').textContent)),true,'simulation remains identified');
   await ui.expectNoCspViolation('home hash target');
   await b.goto('/#spProtection');await b.until(()=>document.getElementById('spProtection').closest('details').open,'direct safety guidance link reveals optional content');
   await ui.delay(500);await b.eval(()=>document.getElementById('spProtection').scrollIntoView({block:'start'}));await inspect('home-safety-'+lang);
  }
  assert.deepEqual(visualIssues,[]);
  assert.deepEqual(b.errors,[]);
 }finally{fs.writeFileSync(path.join(out,'measurements.json'),JSON.stringify({evidence,visualIssues,scriptErrors:b.errors},null,2));await ui.stop();}
});
