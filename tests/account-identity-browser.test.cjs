const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {launch}=require('./helpers/browser.cjs');
test('created account identity replaces sample names and keeps profile preferences isolated across all roles',{timeout:120000},async t=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'));
 async function until(fn,arg){for(let i=0;i<100;i++){try{if(await b.eval(fn,arg))return;}catch{}await b.delay(30);}throw Error('Timed out '+fn);}
 async function login(email){await b.goto('/auth/login/');await b.eval(email=>{document.getElementById('email').value=email;document.getElementById('password').value='IdentityDemo42';document.getElementById('loginForm').requestSubmit()},email);await until(()=>/\/(worker|supervisor|safety|admin)\/dashboard\//.test(location.pathname)&&!!document.querySelector('.sp-session-account'));}
 try{
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await b.goto('/auth/login/');
  const users=[];
  for(const[role,label]of [['worker','Worker'],['supervisor','Supervisor'],['safety','Safety Officer'],['admin','Admin']])for(const suffix of ['A','B'])users.push({id:role+'-'+suffix,name:suffix==='A'?'Faries QA '+role:'Second QA '+role,email:role+'.'+suffix.toLowerCase()+'@example.test',phone:'+962790001122',role:label,status:'Active',department:'QA Department',site:'QA Site',createdAt:'2026-10-28T00:00:00Z',createdByAdmin:true,mustChangePassword:false});
  await b.eval(async users=>{localStorage.clear();sessionStorage.clear();for(const u of users)u.passwordCredential=await SafePermitAccounts.createCredential('IdentityDemo42');localStorage.setItem('safePermitAdminUsers',JSON.stringify(users));for(const role of ['Worker','Supervisor','Safety','Admin'])localStorage.setItem('safePermit'+role+'Profile',JSON.stringify({email:'sample-only@example.test',phone:'+962799999999',fullName:'Legacy sample identity',photo:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg=='}));},users);
  for(const role of ['worker','supervisor','safety','admin'])await t.test(role+' actual name, metadata, locale and isolated saved contact',async()=>{
   const a=users.find(u=>u.id===role+'-A'),other=users.find(u=>u.id===role+'-B');
   await login(a.email);assert.equal(await b.eval(()=>document.querySelector('.sp-session-account strong').textContent),a.name);
   if(role==='worker'){await b.goto('/admin/dashboard/');await until(()=>location.pathname==='/worker/dashboard/'&&!!document.querySelector('.sp-session-account'));assert.equal(await b.eval(()=>document.querySelector('.sp-session-account strong').textContent),a.name);}
   await b.eval(()=>document.querySelector('.sp-session-account').click());assert.equal(await b.eval(()=>document.querySelector('.sp-session-dropdown-email').textContent),a.email);
   await b.goto('/'+role+'/profile/');await until(()=>!!document.querySelector('.sp-session-account'));
   const profile=await b.eval(()=>({name:document.getElementById('fullName').value,email:document.getElementById('email').value,phone:document.getElementById('phone').value,id:document.getElementById('employeeId').value,department:document.getElementById('department').value,key:SafePermitAccounts.profileKey(location.pathname.split('/')[1]),pictureVisible:[...document.querySelectorAll('#profileImage,#profileAvatarImage')].some(image=>!image.hidden)}));
   assert.equal(profile.name,a.name);assert.equal(profile.email,a.email);assert.equal(profile.phone,a.phone);assert.equal(profile.id,a.id);assert.equal(profile.department,a.department);assert.match(profile.key,/^safePermitProfile:v1:/);assert.equal(profile.pictureVisible,false,'do not inherit the sample picture');
   await b.eval(()=>SafePermitI18n.setLanguage('ar'));await b.delay(160);assert.equal(await b.eval(()=>document.querySelector('.sp-session-account strong').textContent),a.name);assert.equal(await b.eval(()=>document.getElementById('fullName').value),a.name);
   await b.eval(()=>{document.getElementById('editProfileButton').click();document.getElementById('email').value='personal-contact@example.test';document.getElementById('phone').value='+962790004444';document.getElementById('profileForm').requestSubmit()});
   assert.equal(await b.eval(role=>SafePermitAccounts.profileData(role).phone,role),'+962790004444');
   await login(other.email);assert.equal(await b.eval(()=>document.querySelector('.sp-session-account strong').textContent),other.name);
   await b.goto('/'+role+'/profile/');assert.equal(await b.eval(()=>document.getElementById('email').value),other.email);assert.equal(await b.eval(()=>document.getElementById('phone').value),other.phone);assert.notEqual(await b.eval(role=>SafePermitAccounts.profileKey(role),role),profile.key);
   await login(a.email);await b.goto('/'+role+'/profile/');assert.equal(await b.eval(()=>document.getElementById('phone').value),'+962790004444');assert.equal(await b.eval(()=>document.getElementById('email').value),a.email);assert.equal(await b.eval(()=>document.getElementById('email').readOnly),true);
   assert.equal(await b.eval(role=>JSON.parse(localStorage.getItem('safePermit'+role[0].toUpperCase()+role.slice(1)+'Profile')).email,role),'sample-only@example.test');
   assert.deepEqual(b.errors,[]);
  });
 }finally{await b.close();}
});
