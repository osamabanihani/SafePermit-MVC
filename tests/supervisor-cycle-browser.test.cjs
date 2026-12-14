const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {launch}=require('./helpers/browser.cjs');

// Synthetic accounts and permits only, in a disposable browser profile.
test('Supervisor cycle: assignment scope, honest figures, no markup injection and accurate history',{timeout:180000},async()=>{
 const root=path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'),b=await launch(root);
 async function until(fn,arg){for(let i=0;i<200;i++){try{if(await b.eval(fn,arg))return;}catch{}await b.delay(50);}throw Error('Timed out: '+fn);}
 const rawStatus=id=>b.eval(id=>JSON.parse(localStorage.getItem('safePermitSubmittedPermits')).find(p=>p.id===id)?.status,id);
 try{
  await b.command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await b.goto('/auth/login/');
  await b.eval(async()=>{
   const cred=await SafePermitAccounts.createCredential('AssignmentScope42'),stamp='2026-11-02T00:00:00Z',now=Date.now(),H=3600000,pad=n=>String(n).padStart(2,'0');
   const mk=(id,name,role)=>({id,name,role,email:id+'@qa.invalid',status:'Active',createdAt:stamp,mustChangePassword:false,passwordCredential:cred});
   localStorage.setItem('safePermitAdminUsers',JSON.stringify([mk('worker-a','Walid Worker','Worker'),mk('supervisor-a','Sami Supervisor','Supervisor'),mk('supervisor-b','Sufyan Supervisor','Supervisor')]));
   localStorage.setItem('safePermitAdminSitesAreas',JSON.stringify([{id:'qa-site',name:'QA Worksite',code:'QA',status:'Active',areas:[{id:'qa-area',name:'QA Electrical Room',code:'ELEC',status:'Active'}]}]));
   const d=ms=>{const x=new Date(now+ms);return x.getFullYear()+'-'+pad(x.getMonth()+1)+'-'+pad(x.getDate())},t=ms=>{const x=new Date(now+ms);return pad(x.getHours())+':'+pad(x.getMinutes())};
   localStorage.setItem('safePermitWorkAssignments:v1',JSON.stringify([{id:'TASK-S1',title:'Main panel inspection',description:'Inspect the panel.',permitType:'electrical',siteId:'qa-site',areaId:'qa-area',site:'QA Worksite',area:'QA Electrical Room',startDate:d(-H),startTime:t(-H),endDate:d(8*H),endTime:t(8*H),supervisorId:'supervisor-a',supervisorName:'Sami Supervisor',supervisorCreatedAt:stamp,createdAt:new Date(now-5*H).toISOString(),workers:[{id:'worker-a',name:'Walid Worker',createdAt:stamp}]}]));
   const basic=(title,s,e,sup='supervisor-a')=>({permitType:'electrical',workTitle:title,description:'Controlled work',site:'QA Worksite',area:'qa-electrical-room',startDate:d(s),startTime:t(s),endDate:d(e),endTime:t(e),supervisor:sup,workerCount:'1',workerName:'Walid Worker',assignmentId:sup==='supervisor-a'?'TASK-S1':undefined,supervisorAccountId:sup,supervisorAccountCreatedAt:stamp});
   const risk=(i,r)=>({hazards:[{hazard:'Stored energy',controls:'LOTO and verification',initialScore:i,residualScore:r}]});
   const dec=(id,decision,prev,next,at)=>({permitId:id,decision,role:'Supervisor',reviewer:'Sami Supervisor',reviewerAccountId:'supervisor-a',reviewerAccountCreatedAt:stamp,comment:'Reviewed',previousStatus:prev,newStatus:next,reviewedAt:new Date(now+at).toISOString()});
   const P=(id,status,b,r,extra={})=>({id,status,basicInfo:b,riskAssessment:r,ownerAccountId:'worker-a',ownerAccountCreatedAt:stamp,revision:1,submittedAt:new Date(now-3*H).toISOString(),workerName:'Walid Worker',...extra});
   const approved=(id,at)=>dec(id,'approve','Pending Supervisor Review','Pending Safety Review',at);
   localStorage.setItem('safePermitSubmittedPermits',JSON.stringify([
    P('PTW-7001','Pending Supervisor Review',basic('Critical energised panel',3*H,9*H),risk(25,18),{submittedAt:new Date(now-150*60000).toISOString()}),
    P('PTW-7002','Pending Supervisor Review',basic('Routine low-risk check',24*H,30*H),risk(4,2),{submittedAt:new Date(now-20*60000).toISOString()}),
    P('PTW-7003','Pending Safety Review',basic('Awaiting safety',2*H,6*H),risk(12,6),{supervisorDecision:approved('PTW-7003',-2*H)}),
    P('PTW-7004','Active',basic('Active ending soon',-3*H,2*H),risk(12,6),{supervisorDecision:approved('PTW-7004',-4*H)}),
    P('PTW-7005','Active',basic('Active already expired',-6*H,-1*H),risk(12,6),{supervisorDecision:approved('PTW-7005',-8*H)}),
    P('PTW-7007','Rejected',basic('Rejected item',3*H,6*H),risk(12,6),{supervisorDecision:dec('PTW-7007','reject','Pending Supervisor Review','Rejected',-90*60000)}),
    P('PTW-7008','Stopped',basic('Stopped item',-2*H,3*H),risk(12,6),{previousStatusBeforeStop:'Active',supervisorDecision:approved('PTW-7008',-5*H)}),
    P('PTW-7010','Pending Supervisor Review',basic('Other supervisor permit',3*H,6*H,'supervisor-b'),risk(12,6)),
    P('PTW-7020','Active',basic('Other supervisor active job',-1*H,3*H,'supervisor-b'),risk(12,6)),
    P('PTW-7021','Active',basic('Probe <img src=x onerror="window.__xss=(window.__xss||0)+1">',-1*H,3*H),risk(12,6),{supervisorDecision:{...approved('PTW-7021',-4*H),permitId:'PTW-7021'}}),
    // No worker name and no assessment anywhere: the history must say so rather than invent either.
    {id:'PTW-7030',status:'Closed',basicInfo:{permitType:'electrical',workTitle:'Unnamed worker',site:'QA Worksite',area:'qa-electrical-room',supervisor:'supervisor-a',supervisorAccountId:'supervisor-a',supervisorAccountCreatedAt:stamp,assignmentId:'TASK-S1'},ownerAccountId:'worker-a',ownerAccountCreatedAt:stamp,revision:1,supervisorDecision:approved('PTW-7030',-12*H)}
   ]));
   if(!(await SafePermitAccounts.signIn('supervisor-a@qa.invalid','AssignmentScope42')).ok)throw Error('sign-in failed');
  });

  // Active supervision: stopped and past-end permits are visible and never counted as work in progress.
  await b.goto('/supervisor/active-supervision/');
  await until(()=>document.querySelectorAll('#activeTableBody tr').length>0);
  const supervision=await b.eval(()=>({
   rows:Object.fromEntries([...document.querySelectorAll('#activeTableBody tr')].map(r=>[r.dataset.id,r.dataset.status])),
   stats:Object.fromEntries([...document.querySelectorAll('.active-stat')].map(s=>[s.querySelector('span').textContent.trim(),s.querySelector('strong').textContent.trim()])),
   area:document.querySelector('#activeTableBody tr .active-location span')?.textContent,
   injected:!!document.querySelector('.active-mobile-card img,#activeTableBody img'),xss:window.__xss||0,
   probeCard:[...document.querySelectorAll('.active-mobile-card')].find(c=>c.textContent.includes('PTW-7021'))?.querySelector('p')?.textContent}));
  assert.equal(supervision.rows['PTW-7005'],'expired');assert.equal(supervision.rows['PTW-7008'],'stopped');
  assert.equal(supervision.rows['PTW-7004'],'ending');assert.equal(supervision.rows['PTW-7020'],undefined,'another supervisor\'s permit is not shown');
  assert.equal(supervision.stats['Active Permits'],'2','active permits exclude the stopped and the expired ones');
  assert.equal(supervision.stats['Needs attention'],'2');
  assert.equal(supervision.area,'QA Electrical Room');
  assert.equal(supervision.injected,false);assert.equal(supervision.xss,0,'a work title must never run as markup');
  assert.match(supervision.probeCard,/Probe <img src=x onerror=/);

  // Review: another supervisor's permit is not even displayed, and a forced click changes nothing.
  await b.goto('/supervisor/review-permit/?id=PTW-7010');
  await until(()=>document.querySelector('.sp-permit-state--missing'));
  assert.equal(await b.eval(()=>document.getElementById('submitDecisionButton').disabled),true);
  await b.eval(()=>{document.getElementById('submitDecisionButton').disabled=false;document.getElementById('submitDecisionButton').click();});await b.delay(400);
  assert.equal(await rawStatus('PTW-7010'),'Pending Supervisor Review');
  await b.goto('/supervisor/permit-details/?id=PTW-7010');
  await until(()=>document.querySelector('.sp-permit-state--missing'));
  // Review: a permit past the supervisor stage is read-only.
  await b.goto('/supervisor/review-permit/?id=PTW-7003');
  await until(()=>document.getElementById('reviewMessage')?.textContent.includes('Pending Safety Review'));
  assert.deepEqual(await b.eval(()=>({button:document.getElementById('submitDecisionButton').disabled,radios:[...document.querySelectorAll('input[name=decision]')].every(r=>r.disabled)})),{button:true,radios:true});

  // Queue: figures come from the queue and use one wording for waiting time.
  await b.goto('/supervisor/review-queue/');
  await until(()=>document.querySelectorAll('tbody tr[data-id]').length===2);
  const queue=await b.eval(()=>({waiting:summaryWaiting.textContent,priority:summaryPriority.textContent,oldest:summaryOldest.textContent,oldestId:summaryOldestId.textContent,
   rowWait:document.querySelector('tbody tr[data-id=PTW-7001] .queue-wait').textContent,banner:priorityBannerText.textContent,ids:[...document.querySelectorAll('tbody tr[data-id]')].map(r=>r.dataset.id)}));
  assert.deepEqual(queue.ids.sort(),['PTW-7001','PTW-7002']);assert.equal(queue.waiting,'2');assert.equal(queue.priority,'1');
  assert.equal(queue.oldestId,'PTW-7001');assert.match(queue.oldest,/^\dh \d+m$/);assert.equal(queue.rowWait,queue.oldest);
  assert.match(queue.banner,/^PTW-7001 is Critical Risk/);

  // Assignments: one structured card per task, one row per named worker with that worker's own permit status.
  await b.goto('/supervisor/assignments/');
  await until(()=>document.querySelector('.sp-supervisor-task'));
  const assignment=await b.eval(()=>{const card=document.querySelector('.sp-supervisor-task');return {
   cards:document.querySelectorAll('.sp-supervisor-task').length,title:card.querySelector('h3').textContent,
   badges:[...card.querySelectorAll('.sp-supervisor-task__badges span')].map(s=>s.textContent),
   details:[...card.querySelectorAll('.sp-worker-task__details dt')].map(d=>d.textContent),
   times:[...card.querySelectorAll('.sp-worker-task__details time')].map(t=>t.dir),
   rows:[...card.querySelectorAll('.sp-assignee')].map(r=>({name:r.querySelector('strong').textContent,permit:r.querySelector('small')?.textContent,
    status:r.querySelector('.sp-assignee__status').textContent,stage:r.querySelector('.sp-assignee__status').dataset.stage,
    action:[...r.querySelectorAll('.sp-assignee__side .sp-btn')].map(a=>a.textContent.trim()+':'+a.getAttribute('href'))}))};});
  assert.equal(assignment.cards,1);assert.equal(assignment.title,'Main panel inspection');
  assert.deepEqual(assignment.badges,['1 of 1 individual permits recorded','1 awaiting your review']);
  assert.deepEqual(assignment.details,['Location','Work schedule']);assert.deepEqual(assignment.times,['ltr','ltr']);
  assert.equal(assignment.rows.length,1);assert.equal(assignment.rows[0].name,'Walid Worker');
  assert.equal(assignment.rows[0].stage,'Pending Supervisor Review');
  assert.match(assignment.rows[0].action[0],/^Review permit:\.\.\/review-permit\/\?id=PTW-7001$/);

  // History: names and labels come from the records; missing facts are stated as missing.
  await b.goto('/supervisor/history/');
  await until(()=>document.querySelectorAll('tbody tr').length>=6);
  const history=await b.eval(()=>Object.fromEntries([...document.querySelectorAll('tbody tr')].map(r=>[r.dataset.id,[...r.querySelectorAll('td')].slice(0,3).map(td=>td.textContent.replace(/\s+/g,' ').trim())])));
  assert.deepEqual(history['PTW-7003'],['PTW-7003Electrical Work','Walid Worker','Medium']);
  assert.equal(history['PTW-7030'][1],'Worker not recorded');assert.equal(history['PTW-7030'][2],'Not assessed');
  assert.ok(!JSON.stringify(history).includes('Omar'),'no invented worker name');
  assert.match(await b.eval(()=>document.body.textContent),/Closed to correction/);

  // Notifications say what each permit needs.
  await b.goto('/supervisor/notifications/');
  await until(()=>document.querySelectorAll('.notification-item').length>0);
  const titles=await b.eval(()=>[...document.querySelectorAll('.notification-item h2')].map(h=>h.textContent.trim()));
  for(const wanted of ['Permit awaiting your review','Work stopped — review required','Permit expired — end time passed'])
   assert.ok(titles.includes(wanted),'missing notification: '+wanted);
  assert.ok(!titles.includes('Pending Supervisor Review')&&!titles.includes('Active'),'raw status words are not titles');
  assert.ok(!titles.includes('Work in progress under your supervision'),'a live permit alone is not news');
 }finally{await b.close();}
});
