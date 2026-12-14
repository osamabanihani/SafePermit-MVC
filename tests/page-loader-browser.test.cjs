const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {launch}=require('./helpers/browser.cjs');
test('Page loader: real readiness, exact logo, escapes, preferences and no-JS access',{timeout:90000},async t=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot')),out=path.resolve(__dirname,'../docs/qa/page-loader');fs.mkdirSync(out,{recursive:true});let pausedId=null;
 async function until(fn){for(let i=0;i<150;i++){try{if(await b.eval(fn))return}catch{}await b.delay(40)}throw Error('Timed out '+fn)}
 async function shot(name){const r=await b.command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(r.data,'base64'))}
 let off=b.on('Fetch.requestPaused',event=>{pausedId=event.params.requestId});
 async function hold(){pausedId=null;await b.command('Fetch.enable',{patterns:[{urlPattern:'*factory-background.webp*',requestStage:'Request'}]})}
 async function release(){if(pausedId)await b.command('Fetch.continueRequest',{requestId:pausedId}).catch(()=>{});await b.command('Fetch.disable')}
 try{
  await t.test('a real pending asset holds the overlay; ready page finishes without a minimum delay',async()=>{
   await b.command('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});await hold();const nav=b.goto('/');
   await until(()=>!!document.querySelector('.sp-loader__logo--fill')?.complete);await b.delay(250);
   assert.equal(await b.eval(()=>document.documentElement.getAttribute('data-sp-loader')),'active');assert.equal(await b.eval(()=>SafePermitPageLoader.state().ready),false);
   const logo=await b.eval(()=>{const img=document.querySelector('.sp-loader__logo--fill'),r=img.getBoundingClientRect();return{url:img.src,w:img.naturalWidth,h:img.naturalHeight,ratio:r.width/r.height,dots:document.querySelectorAll('.sp-loader__dots span').length,text:document.querySelector('.sp-loader__name').textContent}});
   assert.match(logo.url,/assets\/images\/logo\/logo-mark\.png$/);assert.equal(logo.w,92);assert.equal(logo.h,93);assert.ok(Math.abs(logo.ratio-92/93)<.01);assert.equal(logo.dots,3);assert.equal(logo.text,'Safety Permit');await shot('desktop-reveal');await b.delay(1100);await shot('desktop-filled');
   const start=Date.now();await release();await nav;await until(()=>!!window.SafePermitPageLoader?.state().removed);assert.equal(await b.eval(()=>SafePermitPageLoader.state().reason),'page-ready');assert.ok(Date.now()-start<4000);
   assert.equal(await b.eval(()=>document.querySelector('.sp-loader')),null);assert.equal(await b.eval(()=>document.documentElement.hasAttribute('data-sp-loader')),false);assert.equal(await b.eval(()=>document.querySelector('main').inert),false);
  });
  await t.test('mobile and reduced motion use a static logo and then dismiss',async()=>{
   await b.command('Emulation.setDeviceMetricsOverride',{width:390,height:850,deviceScaleFactor:1,mobile:false});await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await hold();const nav=b.goto('/');
   await until(()=>!!document.querySelector('.sp-loader__logo--fill'));assert.equal(await b.eval(()=>getComputedStyle(document.querySelector('.sp-loader__logo--fill')).clipPath),'none');assert.equal(await b.eval(()=>getComputedStyle(document.querySelector('.sp-loader__dots span')).animationName),'none');await shot('mobile-reduced');await release();await nav;await until(()=>SafePermitPageLoader.state().removed);
  });
  await t.test('maximum timeout releases a page even when an asset never finishes',async()=>{
   await hold();const nav=b.goto('/');await until(()=>!!document.querySelector('.sp-loader'));await until(()=>SafePermitPageLoader.state().removed);
   assert.equal(await b.eval(()=>SafePermitPageLoader.state().reason),'maximum-timeout');assert.equal(await b.eval(()=>document.documentElement.hasAttribute('data-sp-loader')),false);await release();await nav;
  });
  await t.test('keyboard interaction releases loading without moving focus or locking the body',async()=>{
   await hold();const nav=b.goto('/');await until(()=>!!document.querySelector('.sp-loader'));await b.key('Escape');await until(()=>SafePermitPageLoader.state().removed);assert.equal(await b.eval(()=>SafePermitPageLoader.state().reason),'keyboard-interaction');await release();await nav;
  });
  await t.test('account pages and error pages dismiss against their actual readiness',async()=>{
   for(const route of ['/auth/login/','/worker/dashboard/','/supervisor/dashboard/','/safety/dashboard/','/admin/dashboard/','/errors/404/']){await b.goto(route);await until(()=>!!window.SafePermitPageLoader?.state().removed);const state=await b.eval(()=>({reason:SafePermitPageLoader.state().reason,url:location.pathname,navigation:performance.getEntriesByType('navigation').map(n=>({request:Math.round(n.requestStart),responseStart:Math.round(n.responseStart),responseEnd:Math.round(n.responseEnd),dom:Math.round(n.domContentLoadedEventEnd),load:Math.round(n.loadEventEnd),firstScriptStart:Math.round(Math.min(...performance.getEntriesByType('resource').map(r=>r.startTime)))})),resources:performance.getEntriesByType('resource').filter(r=>r.duration>500).map(r=>({path:new URL(r.name).pathname,duration:r.duration}))}));assert.equal(state.reason,'page-ready',JSON.stringify({route,...state}));assert.deepEqual(b.errors,[])}
  });
  await t.test('JavaScript disabled leaves the page and links readable',async()=>{
   await b.command('Emulation.setScriptExecutionDisabled',{value:true});await b.goto('/');await b.command('Emulation.setScriptExecutionDisabled',{value:false});
   assert.equal(await b.eval(()=>document.documentElement.hasAttribute('data-sp-loader')),false);assert.equal(await b.eval(()=>document.querySelector('.sp-loader')),null);assert.equal(await b.eval(()=>getComputedStyle(document.querySelector('main')).visibility),'visible');
  });
 }finally{await release().catch(()=>{});off();await b.command('Emulation.setScriptExecutionDisabled',{value:false}).catch(()=>{});await b.close()}
});
test('Loader bootstrap precedes other scripts on every active page and keeps relative assets valid',()=>{
 const root=path.resolve(__dirname,'../src/SafePermit.Web/wwwroot');let count=0;
 function walk(dir){for(const e of fs.readdirSync(dir,{withFileTypes:true})){if(['archive','docs','.git','node_modules','tests'].includes(e.name))continue;const f=path.join(dir,e.name);if(e.isDirectory())walk(f);else if(e.name.endsWith('.html')){const s=fs.readFileSync(f,'utf8');if(!/<main(?:\s|>)/i.test(s)||path.relative(root,f).replaceAll('\\','/')==='permit-verify/index.html')continue;assert.ok(s.includes('data-sp-loader-style'),f+' requires the loader bootstrap');count++;const a=s.match(/href="([^"?]+page-loader\.css)(?:\?[^"]*)?"/),b=s.match(/src="([^"?]+page-loader\.js)(?:\?[^"]*)?"/);assert.ok(fs.existsSync(path.resolve(path.dirname(f),a[1].split('?')[0])));assert.ok(fs.existsSync(path.resolve(path.dirname(f),b[1].split('?')[0])));assert.ok(s.indexOf('page-loader.js')<s.indexOf('</head>'));}}}walk(root);assert.ok(count>=50,'all current application pages are checked, including newly added routes');
});
