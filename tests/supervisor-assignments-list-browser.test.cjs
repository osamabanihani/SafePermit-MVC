const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {launch}=require('./helpers/browser.cjs');
test('Supervisor assignments are grouped by what needs attention, searchable, and long teams collapse',{timeout:120000},async()=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'));
 async function until(fn,arg){for(let i=0;i<120;i++){try{if(await b.eval(fn,arg))return}catch{}await b.delay(50)}throw Error('Timed out '+fn)}
 try{
  await b.goto('/auth/login/');
  await b.eval(async()=>{localStorage.clear();sessionStorage.clear();const cred=await SafePermitAccounts.createCredential('AdminDemo42');const C='2026-10-28T00:00:00Z';
   const mk=(id,name,role,email)=>({id,name,email,phone:'+962790001122',department:'Ops',site:'Factory A',role,status:'Active',createdAt:C,createdByAdmin:true,mustChangePassword:false,passwordCredential:cred});
   const workers=Array.from({length:6},(_,i)=>mk('W'+(i+1),'Worker '+(i+1),'Worker','w'+(i+1)+'@example.test'));
   localStorage.setItem('safePermitAdminUsers',JSON.stringify([mk('S1','Sam Supervisor','Supervisor','s@example.test'),...workers]));
   localStorage.setItem('safePermitAdminSitesAreas',JSON.stringify([{id:'qa-site',name:'Factory A',status:'Active',areas:[{id:'qa-area',name:'Electrical Room',status:'Active'}]}]));
   const task=(id,title,endDate,ws,extra)=>({id,title,description:'Scope of '+title,permitType:'electrical',siteId:'qa-site',areaId:'qa-area',site:'Factory A',area:'Electrical Room',startDate:'2020-01-01',startTime:'08:00',endDate,endTime:'16:00',supervisorId:'S1',supervisorName:'Sam Supervisor',supervisorCreatedAt:C,createdAt:'2026-11-01T00:00:00Z',workers:ws.map(i=>({id:'W'+i,name:'Worker '+i,createdAt:C})),...extra});
   localStorage.setItem('safePermitWorkAssignments:v1',JSON.stringify([
    task('T-OPEN','Pump service','2099-03-01',[1]),
    task('T-REVIEW','Valve repair','2099-05-01',[2,3,4,5,6,1].sort()),
    task('T-DONE','Old inspection','2021-01-01',[2])]));
   const basic=id=>({assignmentId:id,workTitle:'x'});
   localStorage.setItem('safePermitSubmittedPermits',JSON.stringify([
    {id:'PTW-R-1',status:'Pending Supervisor Review',basicInfo:basic('T-REVIEW'),ownerAccountId:'W3',ownerAccountCreatedAt:C}]));
   document.getElementById('email').value='s@example.test';document.getElementById('password').value='AdminDemo42';document.getElementById('loginForm').requestSubmit();});
  await until(()=>!/\/auth\/login\//.test(location.pathname)&&!!document.querySelector('.sp-session-account'));
  await b.goto('/supervisor/assignments/');await until(()=>document.querySelectorAll('.sp-supervisor-task').length===3);
  // Order: needs review, then in progress, then finished.
  assert.deepEqual(await b.eval(()=>[...document.querySelectorAll('.sp-task-group')].map(g=>g.dataset.group+':'+[...g.querySelectorAll('.sp-supervisor-task h3')].map(h=>h.textContent).join(','))),['review:Valve repair','open:Pump service','finished:Old inspection']);
  assert.deepEqual(await b.eval(()=>[...document.querySelectorAll('.sp-task-filter')].map(c=>c.dataset.view+'='+c.textContent.split('·')[1].trim())),['all=3','reports=0','review=1','hazards=0','open=1','finished=1','other=0']);
  // Inside a task, the worker whose permit waits comes first; a team of six shows four and expands on request.
  const team=await b.eval(()=>{const t=[...document.querySelectorAll('.sp-supervisor-task')].find(x=>x.querySelector('h3').textContent==='Valve repair');const rows=[...t.querySelectorAll('.sp-assignee')];return {first:rows[0].querySelector('strong').textContent,visible:rows.filter(r=>!r.hidden).length,total:rows.length,button:t.querySelector('.sp-assignees__more').textContent,expanded:t.querySelector('.sp-assignees__more').getAttribute('aria-expanded')}});
  assert.deepEqual(team,{first:'Worker 3',visible:4,total:6,button:'Show all 6 workers',expanded:'false'});
  await b.eval(()=>[...document.querySelectorAll('.sp-assignees__more')][0].click());
  assert.equal(await b.eval(()=>[...document.querySelectorAll('.sp-supervisor-task')].find(x=>x.querySelector('h3').textContent==='Valve repair').querySelectorAll('.sp-assignee:not([hidden])').length),6);
  // Filter and search narrow the list; an empty result says so.
  await b.eval(()=>document.querySelector('.sp-task-filter[data-view=finished]').click());
  assert.deepEqual(await b.eval(()=>[...document.querySelectorAll('.sp-supervisor-task h3')].map(h=>h.textContent)),['Old inspection']);
  await b.eval(()=>document.querySelector('.sp-task-filter[data-view=all]').click());
  await b.eval(()=>{const i=document.getElementById('taskSearch');i.value='worker 6';i.dispatchEvent(new Event('input',{bubbles:true}))});
  assert.deepEqual(await b.eval(()=>[...document.querySelectorAll('.sp-supervisor-task h3')].map(h=>h.textContent)),['Valve repair']);
  await b.eval(()=>{const i=document.getElementById('taskSearch');i.value='nothing like this';i.dispatchEvent(new Event('input',{bubbles:true}))});
  assert.match(await b.eval(()=>document.getElementById('taskList').textContent),/No assignments match/);
  assert.deepEqual(b.errors,[]);
 }finally{await b.close()}
});
