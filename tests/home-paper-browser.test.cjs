const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {launch}=require('./helpers/browser.cjs');

test('Readable journey paper preserves role progression and accessible details in both languages',{timeout:65000},async()=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'));
 try{
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await b.command('Emulation.setDeviceMetricsOverride',{width:1440,height:1100,deviceScaleFactor:1,mobile:false});
  await b.goto('/');
  for(let i=0;i<80&&!await b.eval(()=>!!window.SafePermitJourney);i++)await b.delay(50);
  for(const language of ['en','ar']){
   await b.eval(async language=>{await SafePermitI18n.setLanguage(language);SafePermitJourney.endIntro()},language);
   for(const width of [1440,390]){
    await b.command('Emulation.setDeviceMetricsOverride',{width,height:1100,deviceScaleFactor:1,mobile:false});
    for(let role=0;role<4;role++){
     await b.eval(role=>SafePermitJourney.go(role),role);
     const state=await b.eval(()=>({
      current:document.querySelectorAll('.sc-review-record li.is-current').length,
      done:document.querySelectorAll('.sc-review-record li.is-done').length,
      state:SafePermitJourney.state(),
      labels:[...document.querySelectorAll('.sxj-paper .sc-permit-fields > div > span, .sxj-paper .sc-check-state')].map(n=>parseFloat(getComputedStyle(n).fontSize)),
      overflow:document.documentElement.scrollWidth>innerWidth
     }));
     assert.equal(state.current,1);assert.equal(state.done,role);assert.equal(state.state.stage,role);
     assert.ok(state.labels.every(size=>size>=12));assert.equal(state.overflow,false);
    }
    await b.eval(()=>SafePermitJourney.go(4));
    assert.equal(await b.eval(()=>SafePermitJourney.state().final),true);
    assert.equal(await b.eval(()=>document.querySelectorAll('.sc-review-record li.is-done').length),4);
    assert.equal(await b.eval(()=>{const s=document.querySelector('.sxj-seal').getBoundingClientRect(),r=document.querySelector('.sc-review-record').getBoundingClientRect();return s.top>=r.bottom}),true);
   }
  }
  await b.eval(()=>{SafePermitJourney.go(0);document.querySelector('.sxj-more summary').focus()});
  await b.command('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
  await b.command('Input.dispatchKeyEvent',{type:'char',text:'\r',unmodifiedText:'\r',key:'Enter',windowsVirtualKeyCode:13});
  await b.command('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
  assert.equal(await b.eval(()=>document.querySelector('.sxj-more').open),true);
  await b.eval(()=>SafePermitJourney.go(2));
  assert.equal(await b.eval(()=>document.querySelector('.sxj-more').open),true);
  assert.deepEqual(b.errors,[]);
 }finally{await b.close()}
});
