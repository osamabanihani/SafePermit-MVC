// The three sidebar entries that open the Admin permit page are separate views: their own heading, counters and list.
// (A later stylesheet rule once forced hidden counters visible, leaving a tall column of five cards and a large empty space.)
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {launch}=require('./helpers/browser.cjs');

test('Permit control, Activation checks and Stopped / on hold show their own counters and permits',{timeout:90000},async()=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'));
 try{
  await b.goto('/auth/login/');
  await b.eval(async()=>{localStorage.clear();sessionStorage.clear();const c=await SafePermitAccounts.createCredential('ViewSecret42');
   localStorage.setItem('safePermitAdminUsers',JSON.stringify([{id:'V1',name:'View Admin',email:'view@example.test',role:'Admin',status:'Active',createdByAdmin:true,mustChangePassword:false,createdAt:'2026-10-29T00:00:00Z',passwordCredential:c}]));
   await SafePermitAccounts.signIn('view@example.test','ViewSecret42');
   const mk=(id,status)=>({id,status,revision:1,basicInfo:{permitType:'electrical',workTitle:'View '+status,description:'x',site:'Factory A',area:'electrical-room',supervisor:'s',workerCount:'1',startDate:'2099-10-15',startTime:'08:00',endDate:'2099-10-15',endTime:'10:00'},auditTrail:[]});
   localStorage.setItem('safePermitSubmittedPermits',JSON.stringify([mk('PTW-6001','Approved'),mk('PTW-6002','Stopped'),mk('PTW-6003','Active')]));
  });
  const view=async query=>{await b.goto('/admin/active-permits/'+query);await b.delay(500);return b.eval(()=>({cards:[...document.querySelectorAll('.active-summary article')].filter(e=>e.offsetParent!==null).length,permits:[...document.querySelectorAll('.active-card h3')].map(e=>e.textContent),title:document.querySelector('.admin-active-header h1').textContent,select:document.getElementById('statusFilter').offsetParent!==null}));};
  const all=await view('');assert.equal(all.cards,5);assert.equal(all.select,true);assert.equal(all.permits.length,3);
  const approved=await view('?status=approved');assert.equal(approved.cards,2);assert.deepEqual(approved.permits,['PTW-6001']);assert.notEqual(approved.title,all.title);assert.equal(approved.select,false);
  const stopped=await view('?status=stopped');assert.equal(stopped.cards,1);assert.deepEqual(stopped.permits,['PTW-6002']);assert.notEqual(stopped.title,approved.title);
  assert.deepEqual(b.errors,[]);
 }finally{await b.close()}
});
