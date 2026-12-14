const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {launch}=require('./helpers/browser.cjs');const root=path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'),out=root+'/../../../docs/qa/first-login';
test('Admin create → first sign-in → required password setup → subsequent direct sign-in for every role',{timeout:180000},async t=>{
 const b=await launch(root);fs.mkdirSync(out,{recursive:true});
 async function until(fn){for(let i=0;i<120;i++){try{if(await b.eval(fn))return;}catch{}await b.delay(40);}throw Error('Timed out '+fn);}
 async function fields(values){await b.eval(values=>{for(const[k,v]of Object.entries(values)){const e=document.getElementById(k);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));}},values);}
 async function login(email,password='InitialDemo42'){await b.goto('/auth/login/');await fields({email,password});await b.eval(()=>document.getElementById('loginForm').requestSubmit());}
 async function resetReady(){await until(()=>document.readyState==='complete'&&location.pathname.includes('/reset-password/')&&document.getElementById('resetForm')?.dataset.state==='idle');}
 const users=[['Worker','worker'],['Supervisor','supervisor'],['Safety Officer','safety'],['Admin','admin'],['Worker','worker']].map(([label,role],i)=>({label,role,id:'QA-FIRST-'+i,email:'new.person'+i+'@example.test'}));
 try{
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await b.goto('/auth/login/');await b.eval(()=>{localStorage.clear();sessionStorage.clear()});await b.goto('/admin/users/');
  for(const [i,user]of users.entries()){
   await b.eval(()=>document.getElementById('addUserButton').click());assert.ok(await b.eval(()=>document.getElementById('initialPassword').value.length>=8));await fields({fullName:'QA Created User '+i,employeeId:user.id,userEmail:user.email,userPhone:'+962790001100',userRole:user.label,userDepartment:'Operations',userSite:'All Sites',userStatus:'Active',initialPassword:'InitialDemo42'});
   if(i===0){await b.eval(()=>{window.originalWrite=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='safePermitAdminUsers')throw Error('Quota');return originalWrite.call(this,k,v)}});await b.eval(()=>document.getElementById('userForm').requestSubmit());await until(()=>!document.getElementById('userFormMessage').hidden&&!document.querySelector('#userForm [type=submit]').disabled);assert.equal(await b.eval(()=>document.getElementById('userModal').hidden),false);await b.eval(()=>Storage.prototype.setItem=originalWrite);}
   await b.eval(()=>document.getElementById('userForm').requestSubmit());await until(()=>document.getElementById('userModal').hidden);
   assert.equal(await b.eval(id=>SafePermitAccounts.listUsers().find(u=>u.id===id).mustChangePassword,user.id),true);
  }
  for(const [i,user]of users.slice(0,4).entries())await t.test(user.label+' first setup and second sign-in',async()=>{
   await b.command('Emulation.setDeviceMetricsOverride',{width:i===2?390:1440,height:1000,deviceScaleFactor:1,mobile:i===2});
   await b.eval(i=>{localStorage.setItem('safePermitLanguage',i===2?'ar':'en');localStorage.setItem('safePermitTheme',i===2?'dark':'light')},i);
   await login(user.email);await resetReady();
   assert.equal(await b.eval(()=>document.getElementById('resetAccountEmail').textContent),user.email);
   // Direct role URLs and modified role/mode parameters cannot skip the per-account step.
   await b.goto('/admin/dashboard/');await resetReady();
   await b.goto('/auth/reset-password/?mode=forgot&role=admin');await resetReady();
   assert.equal(await b.eval(()=>document.getElementById('resetRoleLabel').textContent.length>0),true);
   await fields({newPassword:'short',confirmPassword:'short'});await b.eval(()=>document.getElementById('resetForm').requestSubmit());
   assert.equal(await b.eval(id=>SafePermitAccounts.listUsers().find(u=>u.id===id).mustChangePassword,user.id),true);
   await fields({newPassword:'SetupSecret42',confirmPassword:'SetupDifferent42'});await b.eval(()=>document.getElementById('resetForm').requestSubmit());assert.equal(await b.eval(()=>document.getElementById('confirmPassword').getAttribute('aria-invalid')),'true');
   await fields({confirmPassword:'SetupSecret42'});
   if(i===0){await b.eval(()=>{window.originalWrite=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='safePermitAdminUsers')throw Error('Quota');return originalWrite.call(this,k,v)}});await b.eval(()=>document.getElementById('resetForm').requestSubmit());await until(()=>document.getElementById('resetForm').dataset.state==='editing');assert.equal(await b.eval(id=>SafePermitAccounts.listUsers().find(u=>u.id===id).mustChangePassword,user.id),true);assert.equal(await b.eval(()=>document.getElementById('newPassword').value),'SetupSecret42');assert.equal(await b.eval(()=>document.querySelector('#resetForm [type=submit]').disabled),false);await b.eval(()=>Storage.prototype.setItem=originalWrite);}
   const screenshot=await b.command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(out+'/'+user.role+'.png',Buffer.from(screenshot.data,'base64'));
   await b.eval(()=>document.getElementById('resetForm').requestSubmit());await until(()=>document.readyState==='complete'&&/\/(worker|supervisor|safety|admin)\/dashboard\//.test(location.pathname)&&!!window.SafePermitAccounts&&!!document.querySelector('.sp-session-account'));
   assert.equal(await b.eval(()=>location.pathname),'/'+user.role+'/dashboard/');
   assert.equal(await b.eval(id=>SafePermitAccounts.listUsers().find(u=>u.id===id).mustChangePassword,user.id),false);
   await login(user.email,'SetupSecret42');await until(()=>document.readyState==='complete'&&/\/(worker|supervisor|safety|admin)\/dashboard\//.test(location.pathname)&&!!window.SafePermitAccounts&&!!document.querySelector('.sp-session-account'));
   assert.equal(await b.eval(()=>location.pathname),'/'+user.role+'/dashboard/');
   await b.goto('/'+user.role+'/profile/');await until(()=>!!document.getElementById('changePasswordForm'));
   await fields({currentAccountPassword:'WrongPassword42',newAccountPassword:'ProfileSecret42',confirmAccountPassword:'ProfileSecret42'});await b.eval(()=>document.getElementById('changePasswordForm').requestSubmit());await until(()=>document.getElementById('currentAccountPassword').getAttribute('aria-invalid')==='true');
   assert.equal(await b.eval(()=>document.getElementById('newAccountPassword').value),'ProfileSecret42');
   await fields({currentAccountPassword:'SetupSecret42'});await b.eval(()=>document.getElementById('changePasswordForm').requestSubmit());await until(()=>document.getElementById('accountPasswordMessage').dataset.state==='success');
   assert.equal(await b.eval(()=>document.getElementById('newAccountPassword').value),'');
   await b.eval(()=>document.getElementById('password-settings').scrollIntoView({block:'center'}));
   const profileShot=await b.command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(out+'/profile-'+user.role+'.png',Buffer.from(profileShot.data,'base64'));
   await login(user.email,'SetupSecret42');await until(()=>document.getElementById('loginForm')?.dataset.state==='editing');assert.equal(await b.eval(()=>location.pathname),'/auth/login/');
   await login(user.email,'ProfileSecret42');await until(()=>document.readyState==='complete'&&/\/(worker|supervisor|safety|admin)\/dashboard\//.test(location.pathname)&&!!window.SafePermitAccounts&&!!document.querySelector('.sp-session-account'));
   assert.equal(await b.eval(()=>[localStorage,sessionStorage].some(store=>Array.from({length:store.length},(_,n)=>store.getItem(store.key(n))).some(value=>/SetupSecret42|InitialDemo42|ProfileSecret42/.test(value)))),false);
   assert.deepEqual(b.errors,[]);
  });
  await b.goto('/admin/users/');
  assert.equal(await b.eval(id=>SafePermitAccounts.listUsers().find(u=>u.id===id).mustChangePassword,users[4].id),true,'another Worker still needs setup');
  await b.eval(id=>document.querySelector('[data-user-id="'+id+'"] [data-edit-user]').click(),users[0].id);
  await fields({fullName:'Updated completed user'});await b.eval(()=>document.getElementById('userForm').requestSubmit());await until(()=>document.getElementById('userModal').hidden);
  assert.equal(await b.eval(id=>SafePermitAccounts.listUsers().find(u=>u.id===id).mustChangePassword,users[0].id),false,'editing must preserve completed setup');
 }finally{await b.close();}
});
