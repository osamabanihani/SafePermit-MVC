// The states of the Admin permit page are buttons on the page itself, one address each, with one menu entry for all of them.
// (A later stylesheet rule once forced hidden counters visible, leaving a tall column of five cards and a large empty space.)
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {launch}=require('./helpers/browser.cjs');

test('Permit control lists every state as a button whose count is the number of permits its address shows',{timeout:120000},async()=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'));
 try{
  await b.goto('/auth/login/');
  await b.eval(async()=>{localStorage.clear();sessionStorage.clear();const c=await SafePermitAccounts.createCredential('ViewSecret42');
   localStorage.setItem('safePermitAdminUsers',JSON.stringify([{id:'V1',name:'View Admin',email:'view@example.test',role:'Admin',status:'Active',createdByAdmin:true,mustChangePassword:false,createdAt:'2026-10-29T00:00:00Z',passwordCredential:c}]));
   await SafePermitAccounts.signIn('view@example.test','ViewSecret42');
   const mk=(id,status,extra)=>({id,status,revision:1,...extra,basicInfo:{permitType:'electrical',workTitle:'View '+status,description:'x',site:'Factory A',area:'electrical-room',supervisor:'s',workerCount:'1',startDate:'2099-10-15',startTime:'08:00',endDate:'2099-10-15',endTime:'10:00'},auditTrail:[]});
   localStorage.setItem('safePermitSubmittedPermits',JSON.stringify([mk('PTW-6001','Approved'),mk('PTW-6002','Stopped'),mk('PTW-6003','Active'),mk('PTW-6004','Active',{closureRequest:{note:'Work finished',requestedAt:'2026-10-29T10:00:00Z'}}),
        mk('PTW-6005','Expired'),mk('PTW-6006','Closed'),mk('PTW-6007','Cancelled'),mk('PTW-6008','Future state')]));
  });
  const view=async query=>{await b.goto('/admin/active-permits/'+query);
    const ready=()=>document.readyState==='complete'&&document.getElementById('activePermitList')?.dataset.listState==='ready'&&!!document.querySelector('.sp-session-nav a[aria-current=page]');
    for(let i=0;i<150&&!await b.eval(ready).catch(()=>false);i++)await b.delay(40);
    assert.equal(await b.eval(ready),true,'permit list '+query);
    return b.eval(()=>({cards:[...document.querySelectorAll('.active-summary article')].filter(e=>e.offsetParent!==null).length,
      permits:[...document.querySelectorAll('.active-card h3')].map(e=>e.textContent.replace(/\D/g,'').slice(-1)).sort().join(''),title:document.querySelector('.admin-active-header h1').textContent,
      select:document.getElementById('statusFilter').offsetParent!==null,menu:document.querySelector('.sp-session-nav a[aria-current=page]').dataset.spNavId,
      current:[...document.querySelectorAll('.active-views a[aria-current=page]')].map(a=>a.dataset.viewKey).join(),
      buttons:[...document.querySelectorAll('.active-views a')].map(a=>[a.dataset.viewKey,a.querySelector('strong').textContent,a.search])}));};
  const all=await view('');
  assert.deepEqual(all.buttons,[['all','8',''],['approved','1','?status=approved'],['active','2','?status=active'],['closure','1','?view=closure'],
    ['stopped','1','?status=stopped'],['expired','1','?status=expired'],['ended','2','?view=ended']]);
  assert.equal(all.permits,'12345678','a permit whose status is not known stays in the full list');
  assert.equal(all.cards,0,'no second set of counters');assert.equal(all.select,false);assert.equal(all.current,'all');assert.equal(all.menu,'active');
  const expected={approved:'1',active:'34',closure:'4',stopped:'2',expired:'5',ended:'67'},titles={};
  for(const [key,count,search] of all.buttons.slice(1)){
    const one=await view(search);titles[key]=one.title;
    assert.equal(one.permits,expected[key],key);assert.equal(one.permits.length,Number(count),key+': the count is the number of rows');
    assert.equal(one.current,key);assert.equal(one.menu,'active',key+' keeps its place in the menu');assert.equal(one.select,false);assert.equal(one.cards,0);
  }
  assert.equal(new Set([all.title,titles.approved,titles.closure,titles.stopped,titles.ended]).size,5,'each named view has its own heading: '+JSON.stringify(titles));
  // Addresses saved before the states moved here: any letter case, and one exact state of the last button.
  for(const [query,permits,current] of [['?status=APPROVED','1','approved'],['?status=closed','6','ended'],['?status=cancelled','7','ended'],['?status=nothing-like-this','12345678','all']]){
    const old=await view(query);assert.equal(old.permits,permits,query);assert.equal(old.current,current,query);assert.equal(old.menu,'active',query);
  }
  // Expiring soon is an alert about active work: it appears above the list only when there is something to warn about, and only where active permits are listed.
  await b.eval(()=>{const list=JSON.parse(localStorage.getItem('safePermitSubmittedPermits')),two=n=>String(n).padStart(2,'0'),end=new Date(Date.now()+2*3600000),info=list.find(p=>p.id==='PTW-6003').basicInfo;
   info.endDate=[end.getFullYear(),two(end.getMonth()+1),two(end.getDate())].join('-');info.endTime=two(end.getHours())+':'+two(end.getMinutes());localStorage.setItem('safePermitSubmittedPermits',JSON.stringify(list));});
  for(const [query,shown] of [['',1],['?status=active',1],['?status=stopped',0],['?view=closure',0]])assert.equal((await view(query)).cards,shown,'expiring alert in '+(query||'the full list'));
  assert.equal(await b.eval(()=>document.getElementById('expiringCount').textContent),'1');
  assert.deepEqual(b.errors,[]);
 }finally{await b.close()}
});
