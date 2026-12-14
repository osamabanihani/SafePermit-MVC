const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {launch}=require('./helpers/browser.cjs');

test('Animated SafePermit theme: real transitions, accessibility and resilient fallbacks',{timeout:90000},async t=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'));
 async function seed(lang='en',motion='reduce'){
  await b.goto('/auth/login/');await b.eval(lang=>{localStorage.setItem('safePermitTheme','light');localStorage.setItem('safePermitLanguage',lang)},lang);
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:motion}]});
  await b.goto('/');for(let n=0;n<50&&!await b.eval(()=>!!document.querySelector('[data-sp-theme-toggle][data-sp-theme-bound]'));n++)await b.delay(40);
 }
 try{
  await b.command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await t.test('native circular transition commits once, persists, animates from the clicked control and unlocks',async()=>{
   await seed('en','no-preference');
   assert.equal(await b.eval(()=>typeof document.startViewTransition),'function');
   await b.eval(()=>{window.themeEvents=[];document.addEventListener('safepermit:themechange',e=>themeEvents.push(e.detail.theme));window.themePromise=SafePermitTheme.toggleTheme(document.querySelector('[data-sp-theme-toggle]'));SafePermitTheme.toggleTheme(document.querySelector('[data-sp-theme-toggle]'));});
   await b.eval(()=>window.themePromise);
   const state=await b.eval(()=>({theme:SafePermitTheme.getTheme(),saved:localStorage.getItem('safePermitTheme'),events:themeEvents,transition:document.documentElement.classList.contains('sp-theme-transition'),busy:document.querySelector('[data-sp-theme-toggle]').getAttribute('aria-busy'),icon:document.querySelector('[data-sp-theme-icon]').dataset.spThemeSymbol}));
   assert.deepEqual(state,{theme:'dark',saved:'dark',events:['dark'],transition:false,busy:null,icon:'sun'});
   await b.goto('/');assert.equal(await b.eval(()=>SafePermitTheme.getTheme()),'dark');
  });
  await t.test('reduced motion avoids View Transitions and Arabic labels follow the current action',async()=>{
   await seed('ar');await b.eval(()=>{window.transitionCalls=0;document.startViewTransition=()=>{transitionCalls++;throw Error('Should not animate')};});
   await b.eval(()=>SafePermitTheme.toggleTheme(document.querySelector('[data-sp-theme-toggle]')));await b.delay(160);
   const state=await b.eval(()=>({calls:transitionCalls,theme:SafePermitTheme.getTheme(),label:document.querySelector('[data-sp-theme-toggle]').getAttribute('aria-label'),pressed:document.querySelector('[data-sp-theme-toggle]').getAttribute('aria-pressed')}));
   assert.equal(state.calls,0);assert.equal(state.theme,'dark');assert.match(state.label,/الفاتح/);assert.equal(state.pressed,'true');
   await b.eval(()=>SafePermitI18n.setLanguage('en'));await b.delay(160);
   assert.equal(await b.eval(()=>document.querySelector('[data-sp-theme-toggle]').getAttribute('aria-label')),'Switch to light theme');
  });
  await t.test('missing API and blocked storage still update display',async()=>{
   await seed('en','no-preference');
   await b.eval(()=>{document.startViewTransition=undefined;const write=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='safePermitTheme')throw Error('Blocked');return write.call(this,k,v);};});
   await b.eval(()=>SafePermitTheme.toggleTheme(document.querySelector('[data-sp-theme-toggle]')));
   assert.equal(await b.eval(()=>SafePermitTheme.getTheme()),'dark');
  });
  await t.test('a rejected transition falls back and permits the next toggle',async()=>{
   await seed('en','no-preference');
   await b.eval(()=>{document.startViewTransition=()=>({ready:Promise.reject(Error('Skipped')),finished:Promise.resolve(),skipTransition(){}});});
   await b.eval(()=>SafePermitTheme.toggleTheme(document.querySelector('[data-sp-theme-toggle]')));
   assert.equal(await b.eval(()=>SafePermitTheme.getTheme()),'dark');
   await b.eval(()=>SafePermitTheme.toggleTheme(document.querySelector('[data-sp-theme-toggle]')));
   assert.equal(await b.eval(()=>SafePermitTheme.getTheme()),'light');
   assert.equal(await b.eval(()=>document.documentElement.classList.contains('sp-theme-transition')),false);
  });
  await t.test('storage changes synchronize controls and notify existing theme consumers',async()=>{
   await seed();await b.eval(()=>{window.storageThemeEvents=[];document.addEventListener('safepermit:themechange',e=>storageThemeEvents.push(e.detail.theme));window.dispatchEvent(new StorageEvent('storage',{key:'safePermitTheme',newValue:'dark'}));});
   assert.equal(await b.eval(()=>SafePermitTheme.getTheme()),'dark');assert.deepEqual(await b.eval(()=>storageThemeEvents),['dark']);
   const focus=await b.eval(()=>{const button=document.querySelector('[data-sp-theme-toggle]');button.focus();return getComputedStyle(button).outlineStyle;});
   assert.equal(focus,'solid');assert.deepEqual(b.errors,[]);
  });
 }finally{await b.close();}
});

// Each independent role owns its browser and the original 90s budget. The old
// aggregate budget included 16 real 1300ms transitions, 8 reduced-motion changes,
// 24 role-page navigations and all five preceding scenarios.
for(const role of ['worker','supervisor','safety','admin']) test('Animated theme account preferences: '+role+' desktop and Arabic mobile', {timeout:90000}, async()=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'));
 try{
   async function until(fn){for(let n=0;n<100;n++){if(await b.eval(fn))return;await b.delay(30);}throw Error('Timed out '+fn);}
   for(const [width,lang,motion] of [[1440,'en','no-preference'],[390,'ar','no-preference'],[390,'ar','reduce']]){
    await b.goto('/auth/login/');await b.eval(lang=>{localStorage.setItem('safePermitTheme','light');localStorage.setItem('safePermitLanguage',lang)},lang);
    await b.command('Emulation.setDeviceMetricsOverride',{width,height:1000,deviceScaleFactor:1,mobile:width<600});
    await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:motion}]});
    await b.goto('/'+role+'/dashboard/');await until(()=>!!document.querySelector('.sp-session-account'));
    if(width<600){await b.eval(()=>document.getElementById('sidebarOpen').click());await b.delay(80);}
    await b.eval(()=>document.querySelector('.sp-session-account').click());
    await b.eval(()=>{
     window.roleTransitions=0;window.roleReveals=[];
     const start=document.startViewTransition.bind(document);
     document.startViewTransition=callback=>{roleTransitions++;return start(callback)};
     const animate=Element.prototype.animate;
     Element.prototype.animate=function(frames,options){if(options?.pseudoElement==='::view-transition-new(root)')roleReveals.push(frames.clipPath[0]);return animate.call(this,frames,options)};
    });
    for(const theme of ['dark','light']){
     const origin=await b.eval(theme=>{const button=document.querySelector('[data-sp-theme-choice="'+theme+'"]');button.focus();const r=button.getBoundingClientRect();const origin={visible:r.width>0&&r.height>0,x:r.left+r.width/2,y:r.top+r.height/2};button.click();return origin;},theme);
     assert.equal(origin.visible,true,role+' '+width+' choice must actually be visible');
     await until(()=>!document.documentElement.classList.contains('sp-theme-transition'));
     assert.equal(await b.eval(()=>SafePermitTheme.getTheme()),theme);
     assert.equal(await b.eval(()=>localStorage.getItem('safePermitTheme')),theme);
     assert.equal(await b.eval(theme=>document.querySelector('[data-sp-theme-choice="'+theme+'"]').getAttribute('aria-pressed'),theme),'true');
     if(motion==='no-preference')assert.equal(await b.eval(()=>roleReveals.at(-1)),`circle(0px at ${origin.x}px ${origin.y}px)`);
    }
    const expected=motion==='reduce'?0:2;
    assert.equal(await b.eval(()=>roleTransitions),expected);
    await b.eval(()=>document.querySelector('[data-sp-theme-choice="light"]').click());await b.delay(40);
    assert.equal(await b.eval(()=>roleTransitions),expected,'active choice should not animate');
    assert.deepEqual(b.errors,[]);
   }
 }finally{await b.close();}
});
