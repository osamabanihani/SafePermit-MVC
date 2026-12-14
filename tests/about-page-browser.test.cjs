const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {launch}=require('./helpers/browser.cjs');
test('About page: complete content, local assets, responsive themes, scroll words, fallback and no-JS',{timeout:110000},async t=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot')),out=path.resolve(__dirname,'../docs/qa/about');fs.mkdirSync(out,{recursive:true});
 async function until(fn){for(let i=0;i<100;i++){if(await b.eval(fn))return;await b.delay(40)}throw Error('Timed out '+fn)}
 async function shot(name){const s=await b.command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(s.data,'base64'))}
 async function prefs(width,height,lang,theme,motion){await b.command('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:motion}]});await b.goto('/about/');await b.eval(async({lang,theme})=>{await SafePermitI18n.setLanguage(lang);SafePermitTheme.setTheme(theme);await document.fonts.ready},{lang,theme});await b.delay(150)}
 async function progress(value){await b.eval(value=>{const s=document.querySelector('[data-sp-about-scroll]'),stage=s.querySelector('.sp-scroll-stage'),header=parseFloat(getComputedStyle(document.querySelector('.sp-about')).getPropertyValue('--sp-about-header'));scrollTo({top:s.getBoundingClientRect().top+scrollY-header+value*(s.offsetHeight-stage.offsetHeight),behavior:'instant'})},value);await b.delay(450)}
 try{
  await t.test('every requested section is present, sources and shared navigation resolve',async()=>{
   await prefs(1440,1000,'en','light','reduce');const r=await b.eval(()=>({sections:document.querySelectorAll('.sp-about > section').length,h1:document.querySelectorAll('h1').length,services:document.querySelectorAll('.sp-about-service').length,steps:document.querySelectorAll('.sp-about-process>li').length,audiences:document.querySelectorAll('.sp-about-industries>li').length,benefits:document.querySelectorAll('.sp-about-benefits>li').length,words:[...document.querySelectorAll('.sp-scroll-word')].map(n=>n.textContent),links:[...document.querySelectorAll('.sp-about a')].map(n=>n.getAttribute('href')),image:document.querySelector('.sp-about-hero-visual img').naturalWidth,footer:!!document.querySelector('#shared-footer a'),navbar:!!document.querySelector('[data-sp-nav-about]')}));
   assert.equal(r.sections,9);assert.ok(await b.eval(()=>parseFloat(getComputedStyle(document.querySelector('.sp-about-mission blockquote p')).fontSize))>=27);assert.equal(r.h1,1);assert.equal(r.services,6);assert.equal(r.steps,4);assert.equal(r.audiences,8);assert.equal(r.benefits,7);assert.equal(r.words.length,14);assert.equal(r.words[0],'plan.');assert.equal(r.words.at(-1),'Safety first.');assert.ok(r.image>0);assert.ok(r.footer&&r.navbar);assert.equal(await b.eval(()=>getComputedStyle(document.querySelector('.sp-scroll-stage h2')).color),'rgb(237, 241, 239)');assert.deepEqual(r.links,['#services','../contact/','../auth/login/']);
  });
  await t.test('five responsive bilingual/theme variants remain readable and reduced motion shows every word',async()=>{
   for(const [w,h,lang,theme]of[[1440,1000,'en','light'],[1440,1000,'ar','dark'],[768,1024,'en','dark'],[390,850,'en','light'],[320,800,'ar','dark']]){
    await prefs(w,h,lang,theme,'reduce');assert.equal(await b.eval(()=>document.documentElement.scrollWidth>innerWidth),false);assert.equal(await b.eval(()=>SafePermitAbout.story.state().mode),'static');
    assert.equal(await b.eval(()=>[...document.querySelectorAll('.sp-scroll-word')].every(e=>getComputedStyle(e).position!=='absolute'&&getComputedStyle(e).opacity==='1')),true);
    assert.equal(await b.eval(()=>[...document.querySelectorAll('.sp-about [data-sp-about-text]')].some(e=>!e.textContent.trim())),false);
    assert.deepEqual(await b.eval(()=>Object.keys(SafePermitAbout.translations.en).sort()),await b.eval(()=>Object.keys(SafePermitAbout.translations.ar).sort()));
    await shot(`hero-${w}-${lang}`);await b.eval(()=>document.getElementById('services').scrollIntoView({behavior:'instant'}));await b.delay(120);if(w===1440||w===390)await shot(`services-${w}-${lang}`);
   }
  });
  await t.test('native scroll timeline highlights one word, reaches the logo and reverses',async()=>{
   await prefs(1440,1000,'en','dark','no-preference');await progress(0);assert.equal(await b.eval(()=>SafePermitAbout.story.state().mode),'animated');assert.equal(await b.eval(()=>SafePermitAbout.story.state().active),0);
   const firstColor=await b.eval(()=>getComputedStyle(document.querySelector('.sp-scroll-word[aria-current]')).color);
   await progress(.5);assert.equal(await b.eval(()=>document.querySelectorAll('.sp-scroll-word[aria-current]').length),1);assert.ok(await b.eval(()=>SafePermitAbout.story.state().active)>=6);await shot('scroll-middle');
   await progress(1);assert.equal(await b.eval(()=>document.querySelector('.sp-scroll-word[aria-current]').textContent),'Safety first.');assert.notEqual(await b.eval(()=>getComputedStyle(document.querySelector('.sp-scroll-word[aria-current]')).color),firstColor);assert.ok(await b.eval(()=>document.querySelector('.sp-scroll-logo').naturalWidth)>0);await shot('scroll-end');
   await progress(0);assert.equal(await b.eval(()=>SafePermitAbout.story.state().active),0);
   await b.eval(()=>scrollTo({top:0,behavior:'instant'}));await b.delay(200);assert.equal(await b.eval(()=>SafePermitAbout.story.state().pending),false);
   await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await until(()=>SafePermitAbout.story.state().mode==='static');
  });
  await t.test('JavaScript fallback works without native timeline support',async()=>{
   const add=await b.command('Page.addScriptToEvaluateOnNewDocument',{source:'const originalCSSSupports=CSS.supports.bind(CSS);CSS.supports=(...args)=>args[0]==="animation-timeline: view()"?false:originalCSSSupports(...args);'});
   await prefs(390,850,'ar','light','no-preference');assert.equal(await b.eval(()=>SafePermitAbout.story.state().timeline),'javascript');await progress(.6);assert.ok(await b.eval(()=>SafePermitAbout.story.state().active)>=8);await progress(1);assert.equal(await b.eval(()=>SafePermitAbout.story.state().active),13);assert.equal(await b.eval(()=>document.documentElement.scrollWidth>innerWidth),false);await shot('fallback-mobile-end');await b.command('Page.removeScriptToEvaluateOnNewDocument',{identifier:add.identifier});
  });
  await t.test('without JavaScript the full page, all words and CTA links are available',async()=>{
   await b.command('Emulation.setScriptExecutionDisabled',{value:true});await b.goto('/about/');await b.command('Emulation.setScriptExecutionDisabled',{value:false});
   assert.equal(await b.eval(()=>document.querySelector('[data-sp-about-scroll]').hasAttribute('data-mode')),false);assert.equal(await b.eval(()=>getComputedStyle(document.querySelector('.sp-scroll-word')).position),'static');assert.equal(await b.eval(()=>document.querySelectorAll('.sp-scroll-word').length),14);assert.equal(await b.eval(()=>document.querySelector('h1').textContent),'Building Safer Workplaces Through Smarter Permits');
  });
  assert.deepEqual(b.errors,[]);
 }finally{await b.command('Emulation.setScriptExecutionDisabled',{value:false}).catch(()=>{});await b.close()}
});
