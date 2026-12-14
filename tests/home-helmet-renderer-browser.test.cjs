const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {launch}=require('./helpers/browser.cjs');
test('Restored original home keeps six sections and an exclusive, interactive 3D helmet renderer',{timeout:65000},async()=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'));
 async function until(fn){for(let i=0;i<120;i++){if(await b.eval(fn))return;await b.delay(50)}throw Error('Timed out '+fn)}
 try{
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await b.goto('/');await until(()=>!!window.SafePermitGuardian&&!!window.SafePermitJourney);
  assert.deepEqual(await b.eval(()=>[...document.querySelectorAll('main > section')].map(n=>n.id)),['hero','purpose','workflow','spProtection','ai-support','spIndustrialFilm']);
  assert.equal(await b.eval(()=>document.querySelectorAll('#platform-features,#before-you-start,#get-started').length),0);
  await b.eval(()=>document.getElementById('spProtection').scrollIntoView({behavior:'instant'}));
  await until(()=>document.querySelector('.sp-guardian__product').classList.contains('is-helmet-3d'));
  assert.equal(await b.eval(()=>SafePermitGuardian.state().renderer),'three');
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
  const states=await b.eval(()=>{
   const product=document.querySelector('.sp-guardian__product'),image=product.querySelector('img'),canvas=product.querySelector('canvas');
   const state=()=>({image:getComputedStyle(image).visibility!=='hidden'&&Number(getComputedStyle(image).opacity)>0,canvas:getComputedStyle(canvas).visibility!=='hidden'&&Number(getComputedStyle(canvas).opacity)>0});
   const ready=state();product.classList.remove('is-helmet-3d');const fallback=state();product.classList.add('is-helmet-3d');return{ready,fallback,restored:state()};
  });
  assert.deepEqual(states,{ready:{image:false,canvas:true},fallback:{image:true,canvas:false},restored:{image:false,canvas:true}});
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  const before=await b.eval(()=>document.querySelector('.sp-guardian__pin').style.transform);
  await b.eval(()=>document.querySelector('[data-sp-guardian-viewport]').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true})));
  for(let i=0;i<50&&await b.eval(()=>document.querySelector('.sp-guardian__pin').style.transform)===before;i++)await b.delay(30);
  assert.notEqual(await b.eval(()=>document.querySelector('.sp-guardian__pin').style.transform),before);
  await b.eval(()=>document.getElementById('spSafetyModule2').click());assert.equal(await b.eval(()=>SafePermitGuardian.state().checkpoint),'isolation');
  await b.eval(()=>document.querySelector('[data-sx-run]').click());assert.equal(await b.eval(()=>document.querySelectorAll('[data-sx-findings] > li').length),5);
  assert.equal(await b.eval(()=>document.getElementById('permit-record')),null);
  assert.equal(await b.eval(()=>!!document.querySelector('#spIndustrialFilm video')),true);
  await b.command('Emulation.setDeviceMetricsOverride',{width:390,height:1000,deviceScaleFactor:1,mobile:false});
  await b.eval(async()=>{await SafePermitI18n.setLanguage('ar');SafePermitTheme.setTheme('dark')});
  assert.equal(await b.eval(()=>document.documentElement.scrollWidth>innerWidth),false);
  assert.match(await b.eval(()=>document.getElementById('spProtectionTitle').textContent),/[\u0600-\u06ff]/);
  assert.deepEqual(b.errors,[]);
 }finally{await b.close()}
});
