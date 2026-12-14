const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {launch}=require('./helpers/browser.cjs');
test('Admin settings only offer what they change: defaults for new tasks, notification choices, expiry alert, support contact',{timeout:150000},async()=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'));
 async function until(fn,arg){for(let i=0;i<120;i++){try{if(await b.eval(fn,arg))return}catch{}await b.delay(50)}throw Error('Timed out '+fn)}
 async function login(email,page){
  await b.goto('/auth/login/');
  await b.eval(email=>{sessionStorage.clear();document.getElementById('email').value=email;document.getElementById('password').value='AdminDemo42';document.getElementById('loginForm').requestSubmit()},email);
  await until(()=>!/\/auth\/login\//.test(location.pathname)&&!!document.querySelector('.sp-session-account'));
  await b.goto(page);
 }
 try{
  await b.goto('/auth/login/');
  const soon=new Date(Date.now()+40*60000),pad=n=>String(n).padStart(2,'0'),endDate=soon.getFullYear()+'-'+pad(soon.getMonth()+1)+'-'+pad(soon.getDate()),endTime=pad(soon.getHours())+':'+pad(soon.getMinutes());
  await b.eval(async(end)=>{localStorage.clear();sessionStorage.clear();const cred=await SafePermitAccounts.createCredential('AdminDemo42');const C='2026-10-28T00:00:00Z';
   const mk=(id,name,role,email)=>({id,name,email,phone:'+962790001122',department:'Ops',site:'Factory A',role,status:'Active',createdAt:C,createdByAdmin:true,mustChangePassword:false,passwordCredential:cred});
   localStorage.setItem('safePermitAdminUsers',JSON.stringify([mk('A1','Adam Admin','Admin','a@example.test'),mk('S1','Sam Supervisor','Supervisor','s@example.test'),mk('W1','Omar Worker','Worker','w@example.test')]));
   localStorage.setItem('safePermitAdminSitesAreas',JSON.stringify([{id:'qa-site',name:'Factory A',status:'Active',areas:[{id:'qa-area',name:'Electrical Room',status:'Active'}]}]));
   const basic=(e,t)=>({permitType:'electrical',workTitle:'Job',description:'d',site:'factory-a',area:'electrical-room',supervisor:'S1',workerCount:'1',startDate:'2020-01-01',startTime:'08:00',endDate:e,endTime:t});
   const own={ownerAccountId:'W1',ownerAccountCreatedAt:C};
   localStorage.setItem('safePermitSubmittedPermits',JSON.stringify([
    {id:'PTW-N-REV',status:'Pending Admin Approval',basicInfo:basic('2099-01-01','16:00'),...own},
    {id:'PTW-N-APP',status:'Approved',basicInfo:basic('2099-01-01','16:00'),...own},
    {id:'PTW-N-RET',status:'Returned for Correction',basicInfo:basic('2099-01-01','16:00'),...own},
    {id:'PTW-N-SOON',status:'Active',basicInfo:basic(end.date,end.time),...own}]));},{date:endDate,time:endTime});
  // The page lists only settings that do something; the two safety rules are shown as always on.
  await login('a@example.test','/admin/settings/');await until(()=>!!document.getElementById('saveSettingsButton'));
  assert.deepEqual(await b.eval(()=>['organizationName','defaultLandingPage','itemsPerPage'].map(id=>!!document.getElementById(id))),[false,false,false]);
  assert.deepEqual(await b.eval(()=>['autoExpirePermits','requireDecisionConfirmation'].map(id=>{const e=document.getElementById(id);return e.disabled&&e.checked})),[true,true]);
  // Saving stores the choices; nothing the page no longer offers is written.
  await b.eval(()=>{const set=(id,v)=>{const e=document.getElementById(id);e.value=v;e.dispatchEvent(new Event('change',{bubbles:true}))};set('supportEmail','help@example.test');set('maximumPermitDuration','24');set('defaultPermitValidity','12');set('expiryAlertMinutes','30');document.getElementById('saveSettingsButton').click()});
  const saved=await b.eval(()=>{const s=JSON.parse(localStorage.getItem('safePermitAdminSettings'));return {email:s.supportEmail,validity:s.defaultPermitValidity,alert:s.notifications.expiryAlertMinutes,expire:s.autoExpirePermits,keys:['organizationName','defaultLandingPage','itemsPerPage'].filter(k=>k in s)}});
  assert.deepEqual(saved,{email:'help@example.test',validity:12,alert:30,expire:true,keys:[]});
  // Support contact: a mailto link in the account menu.
  await b.goto('/admin/dashboard/');await until(()=>!!document.querySelector('.sp-session-support'));
  assert.equal(await b.eval(()=>document.querySelector('.sp-session-support').getAttribute('href')),'mailto:help@example.test');
  // Notifications: all four kinds, but the permit that ends in 40 minutes is outside the 30 minute alert.
  const titles=()=>b.eval(()=>[...document.querySelectorAll('.notification-card h3')].map(h=>h.textContent));
  await b.goto('/admin/notifications/');await until(()=>document.querySelectorAll('.notification-card').length>0);
  const all=await titles();
  assert.ok(all.includes('Ready for final approval')&&all.includes('Approved — ready to activate')&&all.includes('Returned for correction'));
  assert.ok(!all.some(t=>/^Ends in/.test(t)),'outside the lead time');
  // A longer lead time brings the warning in; switching a kind off removes it.
  await b.eval(()=>{const s=JSON.parse(localStorage.getItem('safePermitAdminSettings'));s.notifications={...s.notifications,expiryAlertMinutes:60,finalApproval:false,returnedRejected:false};localStorage.setItem('safePermitAdminSettings',JSON.stringify(s))});
  await b.goto('/admin/notifications/');await until(()=>document.querySelectorAll('.notification-card').length>0);
  const after=await titles();
  assert.ok(after.some(t=>/^Ends in \d+ minutes/.test(t)),'inside the 60 minute alert');
  assert.ok(!after.includes('Approved — ready to activate')&&!after.includes('Returned for correction'),'switched off');
  assert.ok(after.includes('Ready for final approval'));
  // New task form: the end follows the start by the saved default length, until the supervisor types an end.
  await login('s@example.test','/supervisor/assignments/');await until(()=>!!document.getElementById('taskForm'));
  const ends=await b.eval(()=>{const e=document.getElementById('taskForm').elements,fire=el=>el.dispatchEvent(new Event('change',{bubbles:true}));
   e.startDate.value='2099-03-01';e.startTime.value='08:00';fire(e.startDate);const auto=[e.endDate.value,e.endTime.value];
   e.endTime.value='10:30';e.endTime.dispatchEvent(new Event('input',{bubbles:true}));e.startTime.value='09:00';fire(e.startTime);return {auto,afterManual:[e.endDate.value,e.endTime.value]}});
  assert.deepEqual(ends,{auto:['2099-03-01','20:00'],afterManual:['2099-03-01','10:30']});
  assert.deepEqual(b.errors,[]);
 }finally{await b.close()}
});
