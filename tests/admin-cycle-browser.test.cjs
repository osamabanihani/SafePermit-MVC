const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {launch}=require('./helpers/browser.cjs');
const {basicInfo}=require('./qa-evidence-fixtures.cjs');
test('Admin cycle: no lockout, no sample rows or audit events for a signed-in account, activation is audited',{timeout:90000},async()=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'));
 async function until(fn,arg){for(let i=0;i<100;i++){try{if(await b.eval(fn,arg))return}catch{}await b.delay(50)}throw Error('Timed out '+fn)}
 try{
  await b.goto('/auth/login/');
  await b.eval(async info=>{localStorage.clear();sessionStorage.clear();const cred=await SafePermitAccounts.createCredential('AdminDemo42');
   const mk=(id,name,role,email)=>({id,name,email,phone:'+962790001122',department:'Ops',site:'Factory A',role,status:'Active',createdAt:'2026-10-28T00:00:00Z',createdByAdmin:true,mustChangePassword:false,passwordCredential:cred});
   localStorage.setItem('safePermitAdminUsers',JSON.stringify([mk('A1','Adam Admin','Admin','a@example.test'),mk('A2','Second Admin','Admin','a2@example.test'),mk('W1','Omar Worker','Worker','w@example.test')]));
   localStorage.setItem('safePermitSubmittedPermits',JSON.stringify([{id:'PTW-QA-ADM',status:'Pending Admin Approval',basicInfo:info}]));
   document.getElementById('email').value='a@example.test';document.getElementById('password').value='AdminDemo42';document.getElementById('loginForm').requestSubmit();},basicInfo());
  await until(()=>/\/admin\/dashboard\//.test(location.pathname)&&!!document.querySelector('.sp-session-account'));
  // Users: the signed-in admin cannot deactivate or block themselves; other accounts can still be managed.
  await b.goto('/admin/users/');await until(()=>document.querySelectorAll('[data-user-id]').length>=3);
  assert.equal(await b.eval(()=>{const row=[...document.querySelectorAll('tr[data-user-id]')].find(r=>r.dataset.userId==='A1');return !!row.querySelector('[data-status-action]')}),false);
  assert.equal(await b.eval(()=>{const row=[...document.querySelectorAll('tr[data-user-id]')].find(r=>r.dataset.userId==='W1');return !!row.querySelector('[data-status-action="deactivate"]')}),true);
  // Pending approvals: only real records, with a badge that matches.
  await b.goto('/admin/pending-permits/');await until(()=>!!document.querySelector('tbody tr'));
  assert.deepEqual(await b.eval(()=>[...document.querySelectorAll('tbody tr')].map(r=>r.dataset.id)),['PTW-QA-ADM']);
  // Reports: no bundled sample events for a signed-in account.
  await b.goto('/admin/reports-audit/');await until(()=>document.readyState==='complete'&&!!document.getElementById('auditSearch'));
  assert.equal(await b.eval(()=>/Rana Haddad|PTW-1039/.test(document.body.textContent)),false);
  // Source guards for lifecycle audit and the honest permit-type / settings wiring.
  const fs=require('fs'),read=f=>fs.readFileSync(path.join(__dirname,'../src/SafePermit.Web/wwwroot',f),'utf8');
  assert.match(read('admin/active-permits/active-permits.js'),/PERMIT_ACTIVATED/);
  assert.match(read('admin/reports-audit/reports-audit.js'),/lifecycleEvents/);
  assert.match(read('shared/js/work-assignments.js'),/typeAvailable\(basic\.permitType\)/);
  assert.deepEqual(b.errors,[]);
 }finally{await b.close()}
});
