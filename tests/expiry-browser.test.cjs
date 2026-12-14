const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {launch}=require('./helpers/browser.cjs');
test('A permit expires on its own once its scheduled end has passed',{timeout:120000},async()=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'));
 async function until(fn,arg){for(let i=0;i<120;i++){try{if(await b.eval(fn,arg))return}catch{}await b.delay(50)}throw Error('Timed out '+fn)}
 try{
  await b.goto('/auth/login/');
  await b.eval(async()=>{localStorage.clear();sessionStorage.clear();const cred=await SafePermitAccounts.createCredential('AdminDemo42');
   const mk=(id,name,role,email)=>({id,name,email,phone:'+962790001122',department:'Ops',site:'Factory A',role,status:'Active',createdAt:'2026-10-28T00:00:00Z',createdByAdmin:true,mustChangePassword:false,passwordCredential:cred});
   localStorage.setItem('safePermitAdminUsers',JSON.stringify([mk('A1','Adam Admin','Admin','a@example.test'),mk('W1','Omar Worker','Worker','w@example.test')]));
   const basic=(endDate,extra)=>({permitType:'electrical',workTitle:'Job',description:'d',site:'Factory A',area:'electrical-room',supervisor:'sup-001',workerCount:'1',startDate:'2020-01-01',startTime:'08:00',endDate,endTime:'16:00',...extra});
   const own={ownerAccountId:'W1',ownerAccountCreatedAt:'2026-10-28T00:00:00Z'};
   localStorage.setItem('safePermitSubmittedPermits',JSON.stringify([
    {id:'PTW-EXP-ACT',status:'Active',basicInfo:basic('2021-01-01'),...own},
    {id:'PTW-EXP-APP',status:'Approved',basicInfo:basic('2021-01-01'),...own},
    {id:'PTW-EXP-STP',status:'Stopped',previousStatusBeforeStop:'Active',basicInfo:basic('2021-01-01'),...own},
    {id:'PTW-EXP-REV',status:'Pending Supervisor Review',basicInfo:basic('2021-01-01'),...own},
    {id:'PTW-EXP-LIVE',status:'Active',basicInfo:basic('2099-01-01'),...own}]));
   document.getElementById('email').value='a@example.test';document.getElementById('password').value='AdminDemo42';document.getElementById('loginForm').requestSubmit();});
  await until(()=>!/\/auth\/login\//.test(location.pathname)&&!!document.querySelector('.sp-session-account'));
  await b.goto('/admin/active-permits/');
  await until(async()=>(await SafePermitData.repository.getPermit('PTW-EXP-ACT')).status==='Expired');
  const states=await b.eval(async()=>Object.fromEntries(await Promise.all(['PTW-EXP-ACT','PTW-EXP-APP','PTW-EXP-STP','PTW-EXP-REV','PTW-EXP-LIVE'].map(async id=>[id,(await SafePermitData.repository.getPermit(id)).status]))));
  // Approved, Active and Stopped work expires; a permit still in review and live work do not.
  assert.deepEqual(states,{'PTW-EXP-ACT':'Expired','PTW-EXP-APP':'Expired','PTW-EXP-STP':'Expired','PTW-EXP-REV':'Pending Supervisor Review','PTW-EXP-LIVE':'Active'});
  const record=await b.eval(async()=>{const p=await SafePermitData.repository.getPermit('PTW-EXP-ACT');return {before:p.previousStatusBeforeExpiry,at:!!p.expiredAt,trail:p.auditTrail.map(e=>e.type+':'+e.from+'>'+e.to+':'+e.system)}});
  assert.deepEqual(record,{before:'Active',at:true,trail:['PERMIT_EXPIRED:Active>Expired:true']});
  // The admin sees them as Expired with nothing to activate or close; live work keeps its Close button.
  await until(()=>!!document.querySelector('.active-card [data-status=Expired]'));
  assert.equal(await b.eval(()=>!!document.querySelector('[data-action=close][data-id="PTW-EXP-LIVE"]')),true);
  assert.equal(await b.eval(()=>['PTW-EXP-ACT','PTW-EXP-APP','PTW-EXP-STP'].some(id=>!!document.querySelector('[data-id="'+id+'"][data-action]'))),false);
  // The worker sees it on their own page and the task is free for a new permit.
  await b.goto('/auth/login/');
  await b.eval(()=>{sessionStorage.clear();document.getElementById('email').value='w@example.test';document.getElementById('password').value='AdminDemo42';document.getElementById('loginForm').requestSubmit()});
  await until(()=>!/\/auth\/login\//.test(location.pathname)&&!!document.querySelector('.sp-session-account'));
  await b.goto('/worker/permit-details/?id=PTW-EXP-ACT');await until(()=>/Permit expired/.test(document.getElementById('workerNextStep').textContent));
  assert.equal(await b.eval(()=>!!document.getElementById('closureRequestNote')),false);
  assert.deepEqual(b.errors,[]);
 }finally{await b.close()}
});
