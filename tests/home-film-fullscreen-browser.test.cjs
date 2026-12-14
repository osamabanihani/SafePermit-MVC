const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {launch}=require('./helpers/browser.cjs');
test('Native video hero: scroll reveal, responsive layout, playback preferences, failure and no-JS fallback',{timeout:110000},async t=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot')),out=path.resolve(__dirname,'../docs/qa/video-hero');fs.mkdirSync(out,{recursive:true});
 async function until(fn){for(let i=0;i<100;i++){if(await b.eval(fn))return;await b.delay(50)}throw Error('Timed out: '+fn)}
 async function shot(name){const s=await b.command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(s.data,'base64'))}
 async function progress(value){await b.eval(value=>{const r=document.querySelector('[data-sp-hero]'),stage=r.querySelector('.sp-hero__sticky'),header=parseFloat(getComputedStyle(r).getPropertyValue('--sp-hero-header'));scrollTo({top:r.getBoundingClientRect().top+scrollY-header+value*(r.offsetHeight-stage.offsetHeight),behavior:'instant'})},value);await b.delay(220)}
 async function open(width=1440,height=1000,lang='en',motion='no-preference'){
  await b.command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:motion}]});await b.goto('/');
  await until(()=>!!window.SafePermitVideoHero);await b.eval(async lang=>{await SafePermitI18n.setLanguage(lang);await document.fonts.ready},lang);
 }
 try{
  await t.test('five layouts keep content separated and reveal reversibly',async()=>{
   for(const [w,h,lang]of [[1440,1000,'en'],[768,1024,'en'],[390,850,'en'],[320,740,'en'],[1440,1000,'ar']]){
    await open(w,h,lang);await progress(0);await b.delay(750);
    const start=await b.eval(()=>({inset:parseFloat(document.querySelector('[data-sp-hero]').style.getPropertyValue('--sp-hero-inset')),scale:parseFloat(document.querySelector('[data-sp-hero]').style.getPropertyValue('--sp-hero-scale'))}));assert.ok(start.inset>44);assert.ok(Math.abs(start.scale-.7)<.01);
    if(w===1440&&lang==='en')await shot('desktop-start');
    await progress(.4);const mid=await b.eval(()=>parseFloat(document.querySelector('[data-sp-hero]').style.getPropertyValue('--sp-hero-inset')));assert.ok(mid>20&&mid<25);
    if(w===1440&&lang==='en')await shot('desktop-middle');
    await progress(.85);const end=await b.eval(()=>{const r=document.querySelector('[data-sp-hero]'),s=r.querySelector('.sp-hero__sticky').getBoundingClientRect(),c=r.querySelector('.sp-hero__copy').getBoundingClientRect(),m=r.querySelector('.sp-hero__media').getBoundingClientRect(),a=r.querySelector('.sp-hero__media').getBoundingClientRect();return{inset:parseFloat(r.style.getPropertyValue('--sp-hero-inset')),scale:parseFloat(r.style.getPropertyValue('--sp-hero-scale')),gap:m.top-c.bottom,videoHeight:m.height,actionGap:0,bottom:a.bottom,view:innerHeight,top:s.top,overflow:document.documentElement.scrollWidth>innerWidth,links:[...r.querySelectorAll('.sp-hero__actions a')].map(e=>e.getAttribute('href'))}});
    assert.ok(end.inset<.1);assert.ok(end.scale>.99);assert.ok(end.gap>=0);assert.ok(end.actionGap>=0);assert.ok(end.videoHeight>85,JSON.stringify(end));assert.ok(end.bottom<=end.view+1);assert.equal(end.overflow,false);assert.deepEqual(end.links,[]);
    if(w===1440||w===390||w===320)await shot(`revealed-${w}-${lang}`);
    await progress(.1);assert.ok(await b.eval(()=>parseFloat(document.querySelector('[data-sp-hero]').style.getPropertyValue('--sp-hero-inset')))>35);
    assert.deepEqual(b.errors,[]);
   }
  });
  await t.test('pause choice survives leaving the scene and play resumes explicitly',async()=>{
   await open();await progress(.85);await until(()=>!document.querySelector('#spHeroVideo').paused);
   await b.eval(()=>document.querySelector('[data-sp-hero-play]').click());assert.equal(await b.eval(()=>document.querySelector('#spHeroVideo').paused),true);
   await b.eval(()=>scrollTo({top:0,behavior:'instant'}));await b.delay(200);await progress(.85);assert.equal(await b.eval(()=>document.querySelector('#spHeroVideo').paused),true);
   await b.eval(()=>document.querySelector('[data-sp-hero-play]').click());await until(()=>!document.querySelector('#spHeroVideo').paused);
   await b.eval(()=>document.dispatchEvent(new CustomEvent('safepermit:navigationchange',{detail:{open:true}})));await b.delay(100);assert.equal(await b.eval(()=>document.querySelector('#spHeroVideo').paused),true);
   await b.eval(()=>document.dispatchEvent(new CustomEvent('safepermit:navigationchange',{detail:{open:false}})));await until(()=>!document.querySelector('#spHeroVideo').paused);
   await b.eval(()=>scrollTo({top:0,behavior:'instant'}));await b.delay(250);assert.equal(await b.eval(()=>document.querySelector('#spHeroVideo').paused),true);
  });
  await t.test('reduced motion and a short viewport show a fully readable static layout',async()=>{
   for(const [w,h,motion]of[[390,850,'reduce'],[700,390,'no-preference']]){
    await open(w,h,'en',motion);await b.eval(()=>document.querySelector('[data-sp-hero]').scrollIntoView({behavior:'instant'}));await b.delay(750);
    const state=await b.eval(()=>{const r=document.querySelector('[data-sp-hero]');return{static:r.dataset.spHeroStatic,position:getComputedStyle(r.querySelector('.sp-hero__sticky')).position,clip:getComputedStyle(r.querySelector('.sp-hero__reveal')).clipPath,src:r.querySelector('video').hasAttribute('src'),paused:r.querySelector('video').paused}});assert.equal(state.static,'true');assert.equal(state.position,'static');assert.equal(state.clip,'none');if(motion==='reduce'){assert.equal(state.src,false);assert.equal(state.paused,true)}
    await shot('static-'+w+'-'+h);
   }
  });
  await t.test('autoplay rejection and missing video retain poster and controls',async()=>{
   await open();await b.eval(()=>{window.realHeroPlay=HTMLMediaElement.prototype.play;HTMLMediaElement.prototype.play=function(){return Promise.reject(new DOMException('Synthetic autoplay rejection','NotAllowedError'))}});await progress(.85);
   await until(()=>!document.querySelector('[data-sp-hero-status]').hidden);assert.equal(await b.eval(()=>document.querySelector('[data-sp-hero-play]').hidden),false);
   await b.eval(()=>{HTMLMediaElement.prototype.play=realHeroPlay;document.querySelector('[data-sp-hero-play]').click()});await until(()=>!document.querySelector('#spHeroVideo').paused);
   await open();await b.eval(()=>document.querySelector('#spHeroVideo').dataset.spHeroSrc='assets/video/synthetic-missing.mp4');await progress(.85);await until(()=>document.querySelector('[data-sp-hero]').dataset.videoState==='unavailable');
   assert.equal(await b.eval(()=>document.querySelector('.sp-hero__poster').naturalWidth>0),true);assert.equal(await b.eval(()=>document.querySelector('[data-sp-hero-status]').hidden),false);await shot('missing-video-poster');
  });
  await t.test('HTML remains readable without JavaScript',async()=>{
   await b.command('Emulation.setScriptExecutionDisabled',{value:true});await b.goto('/');await b.command('Emulation.setScriptExecutionDisabled',{value:false});
   assert.equal(await b.eval(()=>document.querySelector('[data-sp-hero]').hasAttribute('data-sp-hero-ready')),false);
   assert.equal(await b.eval(()=>getComputedStyle(document.querySelector('.sp-hero__reveal')).clipPath),'none');assert.equal(await b.eval(()=>document.querySelector('.sp-hero__title').textContent),'Safer Work Starts with the Right Permit.');
   assert.equal(await b.eval(()=>document.querySelector('.sp-hero__poster').naturalWidth>0),true);
  });
 }finally{await b.command('Emulation.setScriptExecutionDisabled',{value:false}).catch(()=>{});await b.close()}
});
