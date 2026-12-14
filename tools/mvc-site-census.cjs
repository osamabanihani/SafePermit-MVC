// Complete MVC route/role/asset inventory plus a real-browser pass over every page.
// Only the owner's independently approved local demo host is accepted. No business records are changed.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {session}=require('./demo-lib/api.cjs');
const {launch,executable}=require('../tests/helpers/browser.cjs');
const {browserWaits}=require('./e2e-browser-waits.cjs');
const repo=path.resolve(__dirname,'..'),origin='http://127.0.0.1:5285';
const out=path.resolve(repo,process.argv[2]||'docs/qa/mvc-site-census');
if(!out.startsWith(path.join(repo,'docs','qa')+path.sep))throw Error('Evidence must remain in docs/qa.');
const pages=JSON.parse(fs.readFileSync(path.join(repo,'docs/mvc/pages.json'),'utf8'));
const roles=['worker','supervisor','safety','admin','owner'];
const rootRoles={'worker':'worker','supervisor':'supervisor','safety':'safety','admin':'admin','platform-owner':'owner'};
function owner(page){if(page.route.startsWith('/platform-owner/login/'))return null;return rootRoles[page.route.split('/')[1]]||null;}
function validContext(page){
  if(page.route.includes('review-permit'))return page.route+'?id='+({supervisor:'PTW-1201',safety:'PTW-1202',admin:'PTW-1203'}[owner(page)]||'PTW-1209');
  if(page.route.includes('permit-details')||page.route.includes('approval-tracking'))return page.route+'?id=PTW-1209';
  return page.route;
}
async function main(){
 fs.mkdirSync(out);assert.equal(pages.length,74);assert.ok(executable(),'A real Chrome or Edge installation is required.');
 const creds=JSON.parse(fs.readFileSync(path.join(process.env.LOCALAPPDATA,'SafePermit','demo','SafePermit_Demo_MVC20261213','credentials.json'),'utf8'));
 const state={startedAt:new Date().toISOString(),origin,database:'SafePermit_Demo_MVC20261213',expectedPages:pages.length,routeChecks:[],assetChecks:[],browserChecks:[],businessWrites:0,notes:[]};
 const save=()=>fs.writeFileSync(path.join(out,'results.json'),JSON.stringify(state,null,2));
 const markup=new Map();
 const recordingFetch=role=>async(url,options)=>{const r=await fetch(url,{...options,redirect:'manual'});if(r.status===200&&(r.headers.get('content-type')||'').includes('text/html'))markup.set(role+' '+new URL(url).pathname,await r.clone().text());return r;};
 const clients={anonymous:{raw:async(method,url)=>{const r=await recordingFetch('anonymous')(origin+url,{method});return {status:r.status};}}};
 const health=await(await fetch(origin+'/healthz/db')).json();assert.equal(health.status,'ok');
 for(const role of roles){
  const client=clients[role]=session(origin,recordingFetch(role));
  await client.call('POST','/api/auth/login',{email:creds.accounts[role].email,password:creds.accounts[role].password});
 }
 const assets=new Map();
 // Use independent cookie jars so the user's open browser session is not modified.
 for(const page of pages){
  for(const [role,client] of Object.entries(clients))for(const url of [...new Set([page.route,page.alias])]){
   const response=await client.raw('GET',url);
   const allowed=!owner(page)||owner(page)===role;
   const passed=allowed?response.status===200:[302,303,307,308,401,403].includes(response.status);
   state.routeChecks.push({page:page.key,url,role,expected:allowed?'render':'deny',status:response.status,passed});
  }
  const role=owner(page)||'anonymous';
  const html=markup.get(role+' '+page.route)||'';
  if(html)for(const tag of html.matchAll(/<(?:script|link|img|source)\b[^>]*>/gi)){
   const attribute=tag[0].match(/\b(?:src|href)\s*=\s*["']([^"']+)["']/i);if(!attribute)continue;
   try{const url=new URL(attribute[1].replaceAll('&amp;','&'),origin+page.route);if(url.origin===origin&&!assets.has(url.pathname))assets.set(url.pathname,{page:page.key,url:url.pathname,role});}catch{}
  }
  save();
 }
 for(const asset of assets.values()){
  const r=await clients[asset.role].raw('HEAD',asset.url);
  state.assetChecks.push({...asset,status:r.status,passed:r.status>=200&&r.status<400});
 }
 save();process.stdout.write('Route matrix complete: '+state.routeChecks.length+' checks; assets '+state.assetChecks.length+'\n');
 const b=await launch(repo,{origin});const {until}=browserWaits(b,origin);
 await b.command('Network.enable');
 await b.goto('/');
 let activeRecord=null;
 b.on('Network.responseReceived',event=>{const response=(event.params||event).response;if(activeRecord&&response?.status>=400){try{const u=new URL(response.url);if(u.origin===origin)activeRecord.httpErrors.push({url:u.pathname,status:response.status});}catch{}}});
 await b.command('Page.addScriptToEvaluateOnNewDocument',{source:"window.__mvcCsp=[];document.addEventListener('securitypolicyviolation',e=>window.__mvcCsp.push(e.violatedDirective+' '+e.blockedURI));"});
 try{
  for(const role of ['anonymous',...roles]){
   if(role!=='anonymous'){
    await b.goto('/auth/login/');
    await b.eval(a=>{document.getElementById('email').value=a.email;document.getElementById('password').value=a.password;document.getElementById('loginForm').requestSubmit();},{email:creds.accounts[role].email,password:creds.accounts[role].password});
    await until(()=>location.pathname.includes('/dashboard/'),'role dashboard after login');
   }
   for(const page of pages.filter(p=>(owner(p)||'anonymous')===role))for(const variant of [{language:'en',theme:'light',width:1440},{language:'ar',theme:'dark',width:390}]){
    const record={page:page.key,role,...variant,route:validContext(page),httpErrors:[]};activeRecord=record;
    try{
     await b.command('Emulation.setDeviceMetricsOverride',{width:variant.width,height:1000,deviceScaleFactor:1,mobile:false});
     await b.eval(v=>{localStorage.setItem('safePermitLanguage',v.language);localStorage.setItem('safePermitTheme',v.theme);},variant);
     await b.goto(record.route);
     const measurement=await b.eval(()=>({path:location.pathname,title:document.title,lang:document.documentElement.lang,dir:document.documentElement.dir,
      theme:document.documentElement.getAttribute('data-theme'),headings:[...document.querySelectorAll('h1')].map(e=>e.textContent.trim()),
      bodyWidth:document.body.scrollWidth,viewport:innerWidth,brokenImages:[...document.images].filter(i=>i.getAttribute('src')&&i.complete&&i.naturalWidth===0).map(i=>i.getAttribute('src')),csp:window.__mvcCsp||[]}));
     Object.assign(record,measurement,{scriptErrors:[...b.errors]});
     record.redirected=measurement.path!==page.route;
     record.overflow=measurement.bodyWidth>measurement.viewport+2;
     record.passed=!record.scriptErrors.length&&!record.csp.length&&!record.brokenImages.length&&!record.httpErrors.some(e=>e.status>=500);
     if(!record.passed||record.overflow){const shot=await b.command('Page.captureScreenshot',{format:'png'});const name=page.key.replaceAll('/','-')+'-'+variant.language+'.png';fs.writeFileSync(path.join(out,name),Buffer.from(shot.data,'base64'));record.screenshot=name;}
    }catch(error){record.passed=false;record.error=error.message;}
    state.browserChecks.push(record);activeRecord=null;save();
    process.stdout.write('Browser '+state.browserChecks.length+'/148 '+page.key+' '+variant.language+': '+(record.passed?'pass':'review')+'\n');
   }
   if(role!=='anonymous')await b.eval(async()=>{const r=await fetch('/api/auth/csrf');const t=await r.json();await fetch('/api/auth/logout',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-TOKEN':t.token},body:'{}'});});
  }
 }finally{await b.close();for(const role of roles)await clients[role].call('POST','/api/auth/logout',{});}
 state.finishedAt=new Date().toISOString();state.allPagesVisited=new Set(state.browserChecks.map(r=>r.page)).size===74;
 state.summary={routeChecks:state.routeChecks.length,routeFailures:state.routeChecks.filter(r=>!r.passed).length,assets:state.assetChecks.length,assetFailures:state.assetChecks.filter(r=>!r.passed).length,
  browserChecks:state.browserChecks.length,browserFailures:state.browserChecks.filter(r=>!r.passed).length,overflowObservations:state.browserChecks.filter(r=>r.overflow).length};save();
 console.log(JSON.stringify(state.summary));process.exitCode=state.summary.routeFailures||state.summary.assetFailures||state.summary.browserFailures||!state.allPagesVisited?1:0;
}
main().catch(error=>{process.stderr.write(error.stack+'\n');process.exitCode=1;});
