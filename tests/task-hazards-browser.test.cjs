const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {launch}=require('./helpers/browser.cjs');
test('Planned hazards: supervisor proposes, safety officer recommends, supervisor releases, worker receives them locked',{timeout:180000},async()=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'));
 async function until(fn,arg){for(let i=0;i<120;i++){try{if(await b.eval(fn,arg))return}catch{}await b.delay(50)}throw Error('Timed out '+fn)}
 async function login(email,page){
  await b.goto('/auth/login/');
  await b.eval(email=>{sessionStorage.clear();document.getElementById('email').value=email;document.getElementById('password').value='AdminDemo42';document.getElementById('loginForm').requestSubmit()},email);
  await until(()=>!/\/auth\/login\//.test(location.pathname)&&!!document.querySelector('.sp-session-account'));
  await b.goto(page);await until(()=>!!window.SafePermitAssignments);
 }
 const call=expr=>b.eval(async expr=>{try{return {ok:true,value:await (new Function('return (async()=>{'+expr+'})()'))()}}catch(e){return {ok:false,message:e.message}}},expr);
 const H=(extra)=>JSON.stringify({hazard:'Stored electrical energy',controls:'Lock out, test dead and use insulated tools',initialLikelihood:4,initialSeverity:3,residualLikelihood:2,residualSeverity:2,...extra});
 const input=(hazards)=>"({hazards:"+hazards+",title:'Panel inspection',permitType:'electrical',siteId:'qa-site',areaId:'qa-area',startDate:'2020-01-01',startTime:'08:00',endDate:'2099-01-01',endTime:'16:00',description:'Inspect panel 3',workerIds:['W1']})";
 try{
  await b.goto('/auth/login/');
  await b.eval(async()=>{localStorage.clear();sessionStorage.clear();const cred=await SafePermitAccounts.createCredential('AdminDemo42');const C='2026-10-28T00:00:00Z';
   const mk=(id,name,role,email)=>({id,name,email,phone:'+962790001122',department:'Ops',site:'Factory A',role,status:'Active',createdAt:C,createdByAdmin:true,mustChangePassword:false,passwordCredential:cred});
   localStorage.setItem('safePermitAdminUsers',JSON.stringify([mk('S1','Sam Supervisor','Supervisor','s@example.test'),mk('S2','Other Supervisor','Supervisor','s2@example.test'),mk('F1','Sara Safety','Safety Officer','f@example.test'),mk('W1','Omar Worker','Worker','w@example.test')]));
   localStorage.setItem('safePermitAdminSitesAreas',JSON.stringify([{id:'qa-site',name:'Factory A',status:'Active',areas:[{id:'qa-area',name:'Electrical Room',status:'Active'},{id:'qa-area2',name:'Roof',status:'Active'}]}]));});
  // Supervisor: the rules for planned hazards, and the task starts with the safety officer.
  await login('s@example.test','/supervisor/assignments/');
  assert.match((await call("SafePermitAssignments.create("+input('[]')+")")).message,/at least one hazard/);
  assert.match((await call("SafePermitAssignments.create("+input('['+H({residualLikelihood:4,residualSeverity:3})+']')+")")).message,/below 10 and below the starting score/);
  assert.match((await call("SafePermitAssignments.create("+input('['+H({controls:'short'})+']')+")")).message,/specific controls/);
  const made=await call("const t=SafePermitAssignments.create("+input('['+H()+']')+");return {id:t.id,stage:t.stage,score:[t.baseline.hazards[0].initialScore,t.baseline.hazards[0].residualScore]}");
  assert.equal(made.value.stage,'awaiting-safety');assert.deepEqual(made.value.score,[12,4]);const id=made.value.id;
  assert.match((await call("SafePermitAssignments.release('"+id+"')")).message,/safety officer must recommend/);
  // The supervisor's card shows the stage, and the task sits in its own group.
  await b.goto('/supervisor/assignments/');await until(()=>document.querySelectorAll('.sp-supervisor-task').length===1);
  assert.deepEqual(await b.eval(()=>[document.querySelector('.sp-task-group').dataset.group,document.querySelector('.sp-supervisor-task .sp-worker-task__status').textContent]),['hazards','With the safety officer']);
  // A task that is not released is invisible to its worker.
  await login('w@example.test','/worker/tasks/');
  assert.equal((await call("return SafePermitAssignments.list().length")).value,0);
  // Only the safety officer recommends; a return needs a reason; the supervisor fixes and sends again.
  await login('s2@example.test','/supervisor/assignments/');
  assert.match((await call("SafePermitAssignments.recommend('"+id+"',{hazards:["+H()+"]})")).message,/Only a safety officer/);
  await login('f@example.test','/safety/review-queue/');
  await until(()=>!!document.querySelector('#taskHazardQueue:not([hidden]) .sp-th__card'));
  assert.equal(await b.eval(()=>document.querySelectorAll('#taskHazardQueue .sp-th__card').length),1);
  // The safety officer's notifications page lists the task too.
  await b.goto('/safety/notifications/');await until(()=>[...document.querySelectorAll('.safety-notification-item h2')].some(h=>/Task hazards awaiting your recommendation/.test(h.textContent)));
  await b.goto('/safety/review-queue/');await until(()=>!!document.querySelector('#taskHazardQueue:not([hidden]) .sp-th__card'));
  assert.match((await call("SafePermitAssignments.sendBack('"+id+"','no')")).message,/5 characters/);
  await b.eval(()=>{document.querySelector('#taskHazardQueue .sp-th__sub textarea').value='Add the working-at-height hazard for the cable tray.';[...document.querySelectorAll('#taskHazardQueue .sp-btn--secondary')].find(x=>/Return/.test(x.textContent)).click()});
  await until(()=>SafePermitAssignments.read()[0].stage==='returned');
  await login('s@example.test','/supervisor/assignments/');
  await until(()=>/Add the working-at-height hazard/.test(document.querySelector('.sp-task-baseline').textContent));
  const fixed=await call("const t=SafePermitAssignments.resend('"+id+"',["+H()+","+H({hazard:'Fall from cable tray',controls:'Rated platform with a spotter present',initialLikelihood:3,initialSeverity:3,residualLikelihood:1,residualSeverity:3})+"]);return [t.stage,t.baseline.hazards.length,t.baseline.history.length,t.baseline.recommendation]");
  assert.deepEqual(fixed.value,['awaiting-safety',2,1,null]);
  // The safety officer adjusts and recommends; only the owning supervisor can release.
  await login('f@example.test','/safety/review-queue/');
  const rec=await call("const t=SafePermitAssignments.recommend('"+id+"',{hazards:[{hazard:'Stored electrical energy',controls:'Lock out, test dead, use insulated tools and a voltage detector',initialLikelihood:4,initialSeverity:3,residualLikelihood:2,residualSeverity:2},{hazard:'Fall from cable tray',controls:'Rated platform with a spotter present',initialLikelihood:3,initialSeverity:3,residualLikelihood:1,residualSeverity:3}],comment:'Added the detector.'});return [t.stage,t.baseline.recommendation.changed,t.baseline.recommendation.by]");
  assert.deepEqual(rec.value,['recommended',true,'Sara Safety']);
  // A scope change after the recommendation sends the hazards back for another review.
  await login('s@example.test','/supervisor/assignments/');
  const moved=await call("const t=SafePermitAssignments.update('"+id+"',{title:'Panel inspection (rev)',permitType:'electrical',siteId:'qa-site',areaId:'qa-area',startDate:'2020-01-01',startTime:'08:00',endDate:'2099-01-01',endTime:'16:00',description:'Inspect panel 3'});return [t.stage,t.baseline.recommendation,t.baseline.history.length]");
  assert.deepEqual(moved.value,['awaiting-safety',null,3]);
  assert.match((await call("SafePermitAssignments.release('"+id+"')")).message,/safety officer must recommend/);
  await login('f@example.test','/safety/review-queue/');
  assert.equal((await call("return SafePermitAssignments.recommend('"+id+"',{hazards:SafePermitAssignments.read()[0].baseline.hazards,comment:''}).stage")).value,'recommended');
  // The supervisor is told, and the safety officer's badge counted the task while it waited.
  await login('s@example.test','/supervisor/notifications/');
  await until(()=>[...document.querySelectorAll('.notification-item h2')].some(h=>/Hazards recommended/.test(h.textContent)));
  await login('s2@example.test','/supervisor/assignments/');
  assert.match((await call("SafePermitAssignments.release('"+id+"')")).message,/Only the supervisor who assigned/);
  await login('s@example.test','/supervisor/assignments/');
  await until(()=>!!document.querySelector('.sp-task-baseline .sp-btn--primary'));
  await b.eval(()=>document.querySelector('.sp-task-baseline .sp-btn--primary').click());
  await until(()=>SafePermitAssignments.read()[0].stage==='released');
  // After release the hazards belong to this work type and place: moving either needs a new task.
  assert.match((await call("SafePermitAssignments.update('"+id+"',{title:'Panel inspection (rev)',permitType:'electrical',siteId:'qa-site',areaId:'qa-area2',startDate:'2020-01-01',startTime:'08:00',endDate:'2099-01-01',endTime:'16:00',description:'Inspect panel 3'})")).message,/cannot change after release/);
  // The worker now sees the task; its planned hazards are missing until the assessment contains them.
  await login('w@example.test','/worker/tasks/');
  assert.equal((await call("return SafePermitAssignments.list().length")).value,1);
  assert.deepEqual((await call("const t=SafePermitAssignments.list()[0];return [SafePermitAssignments.baselineMissing(t,[]).length,SafePermitAssignments.baselineMissing(t,t.baseline.hazards).length]")).value,[2,0]);
  // Risk page: the planned hazards are locked cards; the worker can still add their own.
  await b.eval(async()=>{const C='2026-10-28T00:00:00Z',t=SafePermitAssignments.list()[0];SafePermitAccountData.storage.setItem('safePermitDraftBasicInfo',JSON.stringify({permitType:'electrical',workTitle:t.title,description:t.description,site:'Factory A',area:'electrical-room',supervisor:'S1',workerCount:'1',startDate:t.startDate,startTime:t.startTime,endDate:t.endDate,endTime:t.endTime,assignmentId:t.id,supervisorAccountId:'S1',supervisorAccountCreatedAt:C}))});
  await b.goto('/worker/create-permit/risk-assessment/');await until(()=>document.querySelectorAll('.hazard-card[data-baseline]').length===2);
  const locked=await b.eval(()=>{const c=document.querySelector('.hazard-card[data-baseline]');return {name:c.querySelector('.hazard-name').readOnly,controls:c.querySelector('.control-measures').readOnly,selects:[...c.querySelectorAll('select')].every(s=>s.disabled),remove:c.querySelector('.hazard-remove').hidden,note:!!c.querySelector('.risk-baseline-note')}});
  assert.deepEqual(locked,{name:true,controls:true,selects:true,remove:true,note:true});
  await b.eval(()=>document.getElementById('addHazardButton').click());
  assert.deepEqual(await b.eval(()=>[document.querySelectorAll('.hazard-card').length,document.querySelectorAll('.hazard-card[data-baseline]').length,document.querySelector('.hazard-card:not([data-baseline]) .hazard-remove').hidden]),[3,2,false]);
  assert.deepEqual(b.errors,[]);
 }finally{await b.close()}
});
