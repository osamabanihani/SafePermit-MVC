const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {launch}=require('./helpers/browser.cjs');
test('Guidance remains in the worker workspace; public information pages retain every role session and a correct way back',{timeout:130000},async()=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'));const out=path.resolve(__dirname,'../docs/qa/workspace-navigation');fs.mkdirSync(out,{recursive:true});
 async function until(fn,arg){for(let i=0;i<100;i++){try{if(await b.eval(fn,arg))return}catch{}await b.delay(30)}throw Error('Timed out '+fn)}
 async function enter(email,role){await b.goto('/auth/login/');assert.equal((await b.eval(async email=>SafePermitAccounts.signIn(email,'NavigationDemo42'),email)).ok,true);await b.goto('/'+role+'/dashboard/');await until(()=>!!document.querySelector('.sp-session-account'));}
 async function publicReady(role){await until(role=>!!SafePermitWorkspaceNavigation.destination()&&[...document.querySelectorAll('[data-sp-login-link]')].length>=2&&[...document.querySelectorAll('[data-sp-login-link]')].every(a=>a.href.endsWith('/'+role+'/dashboard/')),role)}
 try{
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await b.goto('/auth/login/');await b.eval(async()=>{localStorage.clear();sessionStorage.clear();const credential=await SafePermitAccounts.createCredential('NavigationDemo42');const labels={worker:'Worker',supervisor:'Supervisor',safety:'Safety Officer',admin:'Admin'};localStorage.setItem('safePermitAdminUsers',JSON.stringify(Object.keys(labels).map(role=>({id:'QA-NAV-'+role,name:'QA '+role,email:role+'@nav.example.test',role:labels[role],status:'Active',createdByAdmin:true,mustChangePassword:false,createdAt:'2026-10-28T00:00:00Z',passwordCredential:credential}))))});
  for(const role of ['worker','supervisor','safety','admin']){
   await enter(role+'@nav.example.test',role);const session=await b.eval(()=>sessionStorage.getItem('safePermitAccountSession:v1'));
   if(role==='worker'){
    const guidance=await b.eval(()=>document.querySelector('[data-sp-nav-id="guidance"]').href);assert.match(guidance,/\/worker\/safety-guidance\/$/);
    await b.eval(()=>document.querySelector('[data-sp-nav-id="guidance"]').click());await until(()=>location.pathname.endsWith('/worker/safety-guidance/')&&!!document.querySelector('.sp-session-account'));
    assert.equal(await b.eval(()=>document.querySelector('[data-sp-nav-id="guidance"]').getAttribute('aria-current')),'page');assert.equal(await b.eval(()=>document.querySelector('.sp-session-account strong').textContent),'QA worker');
    assert.equal(await b.eval(()=>sessionStorage.getItem('safePermitAccountSession:v1')),session);
    for(const width of [1440,390]){await b.command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:false});await b.eval(width=>{SafePermitI18n.setLanguage(width===390?'ar':'en');SafePermitTheme.setTheme(width===390?'dark':'light')},width);await b.delay(180);assert.equal(await b.eval(()=>document.documentElement.scrollWidth>innerWidth+1),false);const image=await b.command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,'guidance-'+width+'.png'),Buffer.from(image.data,'base64'));}
    await b.eval(()=>document.querySelector('[data-i18n-text="worker.guidance.back"]').click());await until(()=>location.pathname.endsWith('/worker/dashboard/')&&!!window.SafePermitI18n&&!!document.querySelector('.sp-session-account'));
    await b.command('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});await b.eval(()=>SafePermitI18n.setLanguage('en'));
   }
   for(const route of ['/resources/safety-review/','/resources/risk-assessment/','/resources/approval-tracking/','/about/','/contact/','/']){
    await b.goto(route);await publicReady(role);
    assert.equal(await b.eval(()=>sessionStorage.getItem('safePermitAccountSession:v1')),session);
    assert.equal(await b.eval(()=>[...document.querySelectorAll('a[href]')].some(a=>new URL(a.href).pathname==='/auth/login/')),false,role+' '+route+' no redundant sign-in entry');
   }
   await b.goto('/resources/safety-review/');await publicReady(role);await b.eval(()=>SafePermitI18n.setLanguage('ar'));await b.delay(150);assert.match(await b.eval(()=>document.querySelector('[data-sp-login-link]').textContent),/مساحة العمل/);
   await b.eval(()=>document.querySelector('.public-actions a[data-sp-workspace-entry]').click());await until(role=>location.pathname.endsWith('/'+role+'/dashboard/')&&!!document.querySelector('.sp-session-account'),role);assert.equal(await b.eval(()=>sessionStorage.getItem('safePermitAccountSession:v1')),session);
  }
  // A lingering role preference does not sign in a visitor.
  await b.goto('/auth/login/');await b.eval(()=>SafePermitAccounts.clearSession());
  await b.eval(()=>localStorage.setItem('safePermitCurrentRole','admin'));await b.goto('/resources/safety-review/');await until(()=>!!window.SafePermitWorkspaceNavigation&&document.querySelectorAll('[data-sp-login-link]').length>=2);assert.equal(await b.eval(()=>SafePermitWorkspaceNavigation.destination()),'');assert.equal(await b.eval(()=>document.querySelector('.public-actions a').getAttribute('href')),'../../auth/login/');
  await enter('worker@nav.example.test','worker');await b.goto('/resources/safety-review/');await publicReady('worker');
  await b.eval(()=>{const users=JSON.parse(localStorage.getItem('safePermitAdminUsers'));users.find(u=>u.role==='Worker').mustChangePassword=true;localStorage.setItem('safePermitAdminUsers',JSON.stringify(users));SafePermitWorkspaceNavigation.refresh()});assert.match(await b.eval(()=>document.querySelector('.public-actions a').href),/reset-password\/\?mode=first-login/);
  await b.eval(()=>{const users=JSON.parse(localStorage.getItem('safePermitAdminUsers'));users.find(u=>u.role==='Worker').status='Disabled';localStorage.setItem('safePermitAdminUsers',JSON.stringify(users));SafePermitWorkspaceNavigation.refresh()});assert.equal(await b.eval(()=>SafePermitWorkspaceNavigation.destination()),'');assert.equal(await b.eval(()=>document.querySelector('.public-actions a').getAttribute('href')),'../../auth/login/');
  assert.deepEqual(b.errors,[]);
 }finally{await b.close()}
});
