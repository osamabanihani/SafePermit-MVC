const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {launch}=require('./helpers/browser.cjs');
const {assignedFixture}=require('./helpers/assignment-fixture.cjs');
const {basicInfo}=require('./qa-evidence-fixtures.cjs');
test('Worker sidebar keeps every destination once, prioritizes the cycle and preserves other role navigation',{timeout:100000},async()=>{
 const root=path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'),b=await launch(root),out=path.join(root,'../../../docs/qa/worker-sidebar-clarity');fs.mkdirSync(out,{recursive:true});
 async function shot(name){const r=await b.command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(r.data,'base64'));}
 try{
  await b.command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await b.goto('/auth/login/');
  await b.eval(async()=>{const passwordCredential=await SafePermitAccounts.createCredential('SidebarClarity42');localStorage.setItem('safePermitAdminUsers',JSON.stringify([['W','QA Worker','Worker'],['S','QA Supervisor','Supervisor']].map(([id,name,role])=>({id,name,role,email:id+'@checks.invalid',status:'Active',createdAt:'2026-11-02T00:00:00Z',mustChangePassword:false,passwordCredential}))));await SafePermitAccounts.signIn('W@checks.invalid','SidebarClarity42');});
  await b.goto('/worker/tasks/');await b.eval(assignedFixture,{basic:{...basicInfo(),workTitle:'Assigned inspection'},supervisorId:'S'});
  await b.eval(()=>{SafePermitAccountData.storage.setItem('safePermitRecent:worker',JSON.stringify(['permits','create','notifications']));SafePermitAccountData.storage.setItem('safePermitFavorites:worker',JSON.stringify(['permits','notifications']));});
  await b.goto('/worker/tasks/');
  const state=await b.eval(()=>{const links=[...document.querySelectorAll('#workerSidebar .sp-session-nav a')];return {ids:links.map(a=>a.dataset.spNavId).sort(),routes:links.map(a=>a.pathname+a.search+a.hash),sections:document.querySelectorAll('.sp-worker-nav-section').length,memory:document.querySelectorAll('#workerSidebar .sp-session-memory a').length};});
  assert.deepEqual(state.ids,['home',...await b.eval(()=>SafePermitNav.roles.worker.items.map(e=>e.id))].sort());
  assert.equal(new Set(state.routes).size,state.routes.length);assert.equal(state.sections,2);assert.equal(state.memory,0);
  assert.deepEqual(await b.eval(()=>JSON.parse(SafePermitAccountData.storage.getItem('safePermitFavorites:worker'))),['permits','notifications']);
  for(const id of ['dashboard','create','notifications','permits','drafts','returned','rejected','ready','active','stopped'])assert.equal(await b.eval(id=>!!document.querySelector('.sp-worker-navigation [data-sp-nav-id="'+id+'"]'),id),true);
  assert.equal(await b.eval(()=>!!document.querySelector('.sp-worker-navigation [data-sp-nav-id=tracking]')),true);
  // Daily work leads the navigation; the public Home destination remains available in Help & account.
  assert.equal(await b.eval(()=>document.querySelector('.sp-worker-filters').open),false);
  assert.equal(await b.eval(()=>document.querySelectorAll('.sp-worker-filters a').length),4);
  // Awaiting activation must not borrow Approval tracking's icon.
  assert.equal(await b.eval(()=>{const icon=id=>document.querySelector('#workerSidebar [data-sp-nav-id="'+id+'"] svg')?.innerHTML||'';return !!icon('ready')&&icon('ready')!==icon('tracking')}),true);
  assert.deepEqual(await b.eval(()=>{const first=document.querySelector('.sp-worker-navigation .sp-worker-nav-section a');return [first.dataset.spNavId,first.textContent.trim(),!!document.querySelector('.sp-worker-support [data-sp-nav-id=home]')]}),['dashboard','Dashboard',true]);
  assert.equal(await b.eval(()=>document.querySelector('.sp-worker-task__actions .sp-btn').getBoundingClientRect().height>=44),true);
  assert.equal(await b.eval(()=>document.querySelector('.sp-worker-task__actions .sp-btn').textContent),'Prepare my permit');await shot('tasks-desktop');
  for(const[id,status]of [['ready','ready'],['active','active'],['stopped','stopped'],['returned','returned']]){
   await b.goto('/worker/permits/?status='+status);assert.equal(await b.eval(()=>document.querySelector('#workerSidebar a[aria-current=page]').dataset.spNavId),id);
   assert.equal(await b.eval(()=>document.getElementById('workerStatusShortcuts')),null);
  }
  await b.goto('/worker/tasks/');await b.command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});await b.eval(()=>{SafePermitI18n.setLanguage('ar');SafePermitTheme.setTheme('dark');});await b.delay(100);await b.eval(()=>document.getElementById('sidebarOpen').click());await b.delay(100);
  assert.equal(await b.eval(()=>document.getElementById('workerSidebar').inert),false);
  assert.equal(await b.eval(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  assert.equal(await b.eval(()=>document.querySelectorAll('.sp-worker-nav-section .sp-session-nav-heading').length),2);await shot('sidebar-mobile-ar');
  await b.eval(()=>{sessionStorage.removeItem('safePermitAccountSession:v1');});await b.goto('/supervisor/dashboard/');
  assert.equal(await b.eval(()=>document.getElementById('supervisorSidebar').hasAttribute('data-sp-worker-nav')),false);
  assert.equal(await b.eval(()=>!!document.querySelector('.sp-session-priority [data-sp-nav-id=pending]')),true);
  assert.deepEqual(b.errors,[]);
 }finally{await b.close();}
});
