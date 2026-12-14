const test=require('node:test'),assert=require('node:assert/strict');const{serverUi}=require('./ui-harness.cjs');
test('S4 policy draft APIs work from the authenticated browser without affecting company operation',{timeout:600000},async()=>{
 const ui=await serverUi({port:5337});const{b,people}=ui;
 try{
  await b.signIn(people.admin);await b.goto('/admin/settings/');
  const result=await b.eval(async()=>{const csrf=(await(await fetch('/api/auth/csrf')).json()).token;const response=await fetch('/api/ptw-policies',{method:'POST',headers:{'Content-Type':'application/json','X-CSRF-TOKEN':csrf},body:JSON.stringify({code:'BROWSER_POLICY',kind:'PROCEDURE_SETTINGS',title:'Synthetic unapproved policy',contentJson:'{"draft":true}'})});return{status:response.status,data:await response.json()};});
  assert.equal(result.status,201);assert.equal(result.data.operational,false);assert.equal(result.data.eligibleForOperationalUse,false);assert.equal(result.data.lifecycleModel,'LEGACY');const id=result.data.document.id;
  for(const language of ['en','ar']){await ui.language(language);await b.goto('/admin/settings/');const row=await b.eval(async id=>(await(await fetch('/api/ptw-policies/'+id+'/versions/1')).json()),id);assert.equal(row.version.status,'DRAFT');assert.equal(row.integrityValid,true);assert.equal(await b.eval(()=>document.documentElement.dir),language==='ar'?'rtl':'ltr');}
  await b.signIn(people.worker);assert.equal(await b.eval(async id=>(await fetch('/api/ptw-policies/'+id+'/versions/1')).status,id),403);await b.goto('/worker/tasks/');assert.ok(await b.eval(()=>document.getElementById('taskList')));assert.deepEqual(b.errors,[]);await ui.expectNoCspViolation();
 }finally{await ui.stop();}
});
