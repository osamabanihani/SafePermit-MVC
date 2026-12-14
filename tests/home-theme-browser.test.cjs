const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {launch}=require('./helpers/browser.cjs');
const rgb=s=>s.match(/[\d.]+/g).slice(0,3).map(Number);
function ratio(a,b){function L(c){return c.map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4}).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0)}const x=[L(a),L(b)].sort((a,b)=>a-b);return(x[1]+.05)/(x[0]+.05)}
test('Home journey stays dark while Guardian and video follow live theme changes',{timeout:65000},async()=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot')),out=path.resolve(__dirname,'../docs/qa/home-themes');fs.mkdirSync(out,{recursive:true});
 try{
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await b.goto('/');
  await b.eval(()=>{window.savedHelmet=document.querySelector('[data-sp-guardian-product]')||document.querySelector('.sp-guardian__product');window.savedVideo=document.getElementById('spHeroVideo');SafePermitGuardian.finishReveal()});
  for(const [w,lang]of[[1440,'en'],[390,'ar']]){
   await b.command('Emulation.setDeviceMetricsOverride',{width:w,height:1000,deviceScaleFactor:1,mobile:false});await b.eval(async lang=>{await SafePermitI18n.setLanguage(lang)},lang);
   let previous=null;
   for(const theme of ['dark','light','dark']){
    await b.eval(theme=>SafePermitTheme.setTheme(theme),theme);await b.delay(350);
    const state=await b.eval(()=>{const get=s=>getComputedStyle(document.querySelector(s));return{journey:get('.sxj').backgroundImage,guardian:get('.sp-guardian').backgroundImage,video:get('.sp-hero__sticky').backgroundImage,heading:get('.sp-hero__title').color,body:get('.sp-hero__description').color,accent:get('.sp-hero__eyebrow').color,videoBg:get('.sp-hero').backgroundColor,paper:get('.sxj-paper').backgroundImage,overflow:document.documentElement.scrollWidth>innerWidth,videoSame:savedVideo===document.getElementById('spHeroVideo'),helmetSame:savedHelmet===(document.querySelector('[data-sp-guardian-product]')||document.querySelector('.sp-guardian__product'))}});
    assert.equal(state.overflow,false);assert.equal(state.videoSame,true);assert.equal(state.helmetSame,true);
    if(previous){for(const key of ['guardian','video','heading'])assert.notEqual(state[key],previous[key],key);assert.equal(state.paper,previous.paper);assert.equal(state.journey,previous.journey)}
    assert.ok(ratio(rgb(state.heading),rgb(state.videoBg))>=4.5);assert.ok(ratio(rgb(state.body),rgb(state.videoBg))>=4.5);assert.ok(ratio(rgb(state.accent),rgb(state.videoBg))>=4.5);
    previous=state;
    if(theme==='light')for(const [selector,name]of[['#workflow','journey'],['#spProtection','guardian'],['#spIndustrialFilm','video']]){
     await b.eval(selector=>document.querySelector(selector).scrollIntoView({behavior:'instant',block:'start'}),selector);await b.delay(120);
     const shot=await b.command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,`${name}-${w}-${lang}.png`),Buffer.from(shot.data,'base64'));
    }
   }
   await b.eval(()=>SafePermitTheme.setTheme('light'));for(let i=0;i<3;i++){
    await b.eval(i=>SafePermitGuardian.select(i),i);await b.delay(500);
    const pairs=await b.eval(()=>{const p=document.querySelector('.sp-guardian__detail'),s=getComputedStyle(p);return[...p.querySelectorAll('h3,p,strong')].filter(e=>e.getBoundingClientRect().height).map(e=>[getComputedStyle(e).color,s.backgroundColor])});
    for(const pair of pairs)assert.ok(ratio(...pair.map(rgb))>=4.5,JSON.stringify(pair));
   }
  }
  await b.eval(()=>document.querySelector('[data-sp-theme-toggle]').click());assert.equal(await b.eval(()=>document.documentElement.dataset.theme),'dark');assert.deepEqual(b.errors,[]);
 }finally{await b.close()}
});
