// Extended QA of the static frontend. Disposable browser, no user profile or database access.
const fs=require('node:fs'),path=require('node:path');
const {launch}=require('./browser.cjs');
const root=path.resolve(__dirname,'../..'),out=path.join(root,'docs/qa/site-audit-2026-11-01');fs.mkdirSync(out,{recursive:true});
const skip=new Set(['archive','docs','tests','assets','node_modules','postman','graphify-out']);
function walk(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.name.startsWith('.')||skip.has(e.name)?[]:e.isDirectory()?walk(path.join(dir,e.name)):[path.join(dir,e.name)]);}
const pages=walk(root).filter(f=>f.endsWith('.html')).map(f=>path.relative(root,f).replaceAll('\\','/')).filter(f=>!f.startsWith('shared/')&&!['home-preview.html','admin/resume-permit/index.html'].includes(f));
const variants=[{width:1440,lang:'en',theme:'light'},{width:768,lang:'ar',theme:'light'},{width:320,lang:'ar',theme:'dark'},{width:390,lang:'en',theme:'dark'}];
(async()=>{const b=await launch(root),results=[],httpFailures=[],failedRequests=[],apiRequests=[],links=new Set();let context=null;
 try{
  await b.command('Network.enable');
  b.on('Network.responseReceived',e=>{if(e.params.response.status>=400)httpFailures.push({context,url:e.params.response.url,status:e.params.response.status});});
  b.on('Network.loadingFailed',e=>{if(!e.params.canceled&&!['net::ERR_ABORTED'].includes(e.params.errorText))failedRequests.push({context,error:e.params.errorText});});
  b.on('Network.requestWillBeSent',e=>{if(/\/api(?:\/|$)/.test(new URL(e.params.request.url).pathname))apiRequests.push({context,url:e.params.request.url});});
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await b.goto('/auth/login/');
  for(const variant of variants){
   await b.command('Emulation.setDeviceMetricsOverride',{width:variant.width,height:1000,deviceScaleFactor:1,mobile:false});
   await b.eval(v=>{localStorage.setItem('safePermitLanguage',v.lang);localStorage.setItem('safePermitTheme',v.theme);},variant);
   for(const file of pages){
    const route='/'+file.replace(/index.html$/,'');context={route,...variant};await b.goto(route);await b.eval(()=>document.fonts.ready);await b.delay(40);
    const data=await b.eval(()=>{
     const visible=e=>{const s=getComputedStyle(e),r=e.getBoundingClientRect();return r.width>1&&r.height>1&&s.display!=='none'&&s.visibility!=='hidden'&&!e.closest('[hidden],[inert],[aria-hidden="true"]');};
     const describe=e=>({tag:e.tagName,id:e.id||null,class:e.className?.baseVal??e.className??'',text:(e.innerText||e.value||'').trim().slice(0,65)});
     const name=e=>e.getAttribute('aria-label')||e.getAttribute('aria-labelledby')?.split(/\s+/).map(id=>document.getElementById(id)?.textContent||'').join(' ').trim()||[...e.labels||[]].map(n=>n.textContent).join(' ').trim()||e.getAttribute('title')||(['INPUT'].includes(e.tagName)&&['button','submit','reset'].includes(e.type)?e.value:'')||e.innerText?.trim()||[...e.querySelectorAll('img[alt],svg title')].map(n=>n.getAttribute('alt')||n.textContent).join(' ').trim();
     const controls=[...document.querySelectorAll('button,a[href],input:not([type=hidden]),select,textarea,[role=button]')].filter(visible);
     const emptyControls=controls.filter(e=>!name(e)).map(describe);
     const missingAlt=[...document.querySelectorAll('img:not([alt])')].filter(visible).map(e=>e.getAttribute('src'));
     const badFragments=[];for(const a of document.querySelectorAll('a[href]')){const u=new URL(a.href);if(u.origin===location.origin&&u.pathname===location.pathname&&u.hash.length>1){let id;try{id=decodeURIComponent(u.hash.slice(1));}catch{continue;}if(!document.getElementById(id)&&!document.getElementsByName(id).length)badFragments.push({href:a.getAttribute('href'),text:a.textContent.trim().slice(0,60)});}}
     const smallControls=controls.filter(e=>{const r=e.getBoundingClientRect();return r.width<24||r.height<24;}).map(describe);
     const duplicateIds=[...document.querySelectorAll('[id]')].map(e=>e.id).filter((id,i,a)=>a.indexOf(id)!==i);
     return {actual:location.pathname,lang:document.documentElement.lang,dir:document.documentElement.dir,theme:document.documentElement.dataset.theme,overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),h1:[...document.querySelectorAll('h1')].filter(visible).map(e=>e.textContent.trim()),emptyControls,missingAlt,badFragments,smallControls,duplicateIds,apiBridge:!!window.SafePermitApi,loaderBlocking:document.documentElement.hasAttribute('data-sp-loader'),brokenImages:[...document.images].filter(i=>i.getAttribute('src')&&!i.getAttribute('src').startsWith('data:')&&i.complete&&!i.naturalWidth).map(i=>i.getAttribute('src')),links:[...document.querySelectorAll('a[href]')].map(a=>a.href).filter(h=>new URL(h).origin===location.origin)};
    });
    data.links.forEach(u=>links.add(u));delete data.links;results.push({...context,expectedLang:variant.lang,expectedTheme:variant.theme,...data,errors:[...b.errors]});
    if((variant.width===1440&&route==='/')||(variant.width===320&&['/admin/dashboard/','/worker/create-permit/risk-assessment/','/contact/'].includes(route))){const {data:image}=await b.command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,variant.width+'-'+(route==='/'?'home':route.split('/').filter(Boolean).join('-'))+'.png'),Buffer.from(image,'base64'));}
   }
   fs.writeFileSync(path.join(out,'browser.json'),JSON.stringify(results,null,2));console.log('Audited',pages.length,'pages:',variant.width,variant.lang,variant.theme);
  }
  const linkFailures=[],externalContext=context;context={phase:'local-link-verification'};
  for(const href of links){const u=new URL(href);let file=path.resolve(root,'.'+decodeURIComponent(u.pathname));if(!file.startsWith(root+path.sep)&&file!==root){linkFailures.push({url:href,reason:'outside root'});continue;}if(!fs.existsSync(file)){linkFailures.push({url:href,reason:'missing target'});continue;}if(fs.statSync(file).isDirectory())file=path.join(file,'index.html');if(!fs.existsSync(file)){linkFailures.push({url:href,reason:'missing index'});continue;}if(u.hash&&file.endsWith('.html')){let id;try{id=decodeURIComponent(u.hash.slice(1));}catch{continue;}const source=fs.readFileSync(file,'utf8');if(id&&!new RegExp('\\b(?:id|name)=["\x27]'+id.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'["\x27]').test(source))linkFailures.push({url:href,reason:'fragment requires verification (may be dynamic)'});}}
  const report={generatedAt:new Date().toISOString(),engine:'Installed Chromium through CDP; emulated viewports, no physical device claim',pages:pages.length,variants,visits:results.length,httpFailures,failedRequests,apiRequests,localLinks:links.size,linkFailures,issues:results.filter(r=>r.overflow||r.errors.length||r.brokenImages.length||r.loaderBlocking||r.duplicateIds.length||r.apiBridge||r.lang!==r.expectedLang||r.theme!==r.expectedTheme||r.dir!==(r.lang==='ar'?'rtl':'ltr')),accessibilityCandidates:results.filter(r=>r.emptyControls.length||r.missingAlt.length),smallTargetCandidates:results.filter(r=>r.smallControls.length),resultsFile:'browser.json'};
  fs.writeFileSync(path.join(out,'summary.json'),JSON.stringify(report,null,2));console.log(JSON.stringify({...report,accessibilityCandidates:report.accessibilityCandidates.length,smallTargetCandidates:report.smallTargetCandidates.length},null,2));
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
