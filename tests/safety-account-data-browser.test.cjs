const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {launch}=require('./helpers/browser.cjs');
const {safety,basicInfo}=require('./qa-evidence-fixtures.cjs');

test('Created Safety accounts use shared stored permits without sample rows and keep personal activity/read state separate',{timeout:100000},async()=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'));
 async function until(fn){for(let i=0;i<120;i++){try{if(await b.eval(fn))return}catch{}await b.delay(50)}throw Error('Timed out: '+fn)}
 async function login(email){await b.goto('/auth/login/');assert.equal((await b.eval(async email=>SafePermitAccounts.signIn(email,'SafetyScope42'),email)).ok,true)}
 async function queue(){await b.goto('/safety/review-queue/');await until(()=>document.getElementById('summaryWaiting').textContent==='2');assert.deepEqual(await b.eval(()=>[...document.querySelectorAll('#queueTableBody tr')].map(r=>r.dataset.id).sort()),['PTW-1042','PTW-QA-LEGACY']);assert.equal(await b.eval(()=>document.querySelector('#queueTableBody tr[data-id="PTW-1042"]').dataset.worker),'QA Worker');assert.equal(await b.eval(()=>document.querySelector('.safety-priority-banner').hidden),true);assert.equal(await b.eval(()=>getComputedStyle(document.querySelector('.safety-priority-banner')).display),'none')}
 try{
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await b.goto('/auth/login/');await b.eval(async()=>{
   const credential=await SafePermitAccounts.createCredential('SafetyScope42');
   localStorage.setItem('safePermitAdminUsers',JSON.stringify(['A','B'].map(x=>({id:'safety-'+x,name:'QA Safety '+x,email:'safety-'+x.toLowerCase()+'@example.test',role:'Safety Officer',status:'Active',createdAt:'2026-10-28T00:00:00Z',createdByAdmin:true,mustChangePassword:false,passwordCredential:credential}))));
  });await login('safety-a@example.test');
  await b.goto('/safety/review-queue/');await until(()=>document.querySelector('#queueTableBody tr')===null);assert.equal(await b.eval(()=>document.getElementById('summaryWaiting').textContent),'0');
  await b.goto('/safety/risk-overview/');assert.equal(await b.eval(()=>document.querySelectorAll('.risk-card').length),0);
  await b.goto('/safety/history/');assert.equal(await b.eval(()=>document.querySelectorAll('#historyTableBody tr').length),0);
  await b.goto('/safety/notifications/');assert.equal(await b.eval(()=>document.getElementById('allCount').textContent),'0');
  await b.goto('/safety/profile/');assert.deepEqual(await b.eval(()=>[...document.querySelectorAll('.profile-stats strong')].map(n=>n.textContent)),['0','0','0','0']);
  const fixture={id:'PTW-1042',status:'Pending Safety Review',basicInfo:basicInfo({workerName:'QA Worker',workTitle:'Current stored title'}),...safety('PTW-1042'),createdAt:'2026-10-28T10:00:00Z'};
  await b.eval(p=>{
   localStorage.setItem('safePermitSubmittedPermits',JSON.stringify([p]));
   localStorage.setItem('safePermitPermits',JSON.stringify([{...p,id:'PTW-QA-LEGACY',basicInfo:{...p.basicInfo,workTitle:'Legacy shared title'}}]));
   localStorage.setItem('safePermitSafetyDecisionHistory',JSON.stringify([{permitId:p.id,reviewer:'QA Previous Officer',decision:'approve',reviewedAt:'2026-10-27T09:00:00Z',newStatus:'Pending Admin Approval',comment:'Shared earlier review'}]));
   localStorage.setItem('safepermit:safety-suite:v1:stopworks',JSON.stringify([{id:'qa-stop-keep',title:'QA retained safety audit',permitId:p.id,status:'Closed',controls:'QA simulation: persisted record retained for audit.'}]));
  },fixture);
  const raw=await b.eval(()=>Object.fromEntries(['safePermitSubmittedPermits','safePermitPermits','safepermit:safety-suite:v1:stopworks'].map(k=>[k,localStorage.getItem(k)])));
  await queue();assert.equal(await b.eval(()=>document.querySelector('#queueTableBody tr[data-id="PTW-1042"]').dataset.risk),'low');
  await b.goto('/safety/dashboard/');await until(()=>document.querySelector('.spc-meta__count')?.textContent.includes('2'));assert.equal(await b.eval(()=>document.querySelector('[data-sp-nav-review="safety"]').textContent.trim()),'2');
  await b.goto('/safety/notifications/');assert.equal(await b.eval(()=>document.getElementById('allCount').textContent),'2',JSON.stringify(await b.eval(()=>({known:SafePermitData.readKnownPermits().map(p=>[p.id,p.status]),items:[...document.querySelectorAll('.safety-notification-item')].map(n=>n.dataset.id)}))));assert.equal(await b.eval(()=>document.getElementById('unreadCount').textContent),'2');await b.eval(()=>document.getElementById('markAllReadButton').click());assert.equal(await b.eval(()=>document.getElementById('unreadCount').textContent),'0');
  await login('safety-b@example.test');await b.goto('/safety/notifications/');assert.equal(await b.eval(()=>document.getElementById('unreadCount').textContent),'2');
  await b.goto('/safety/profile/');assert.deepEqual(await b.eval(()=>[...document.querySelectorAll('.profile-stats strong')].map(n=>n.textContent)),['2','0','0','0']);
  await b.goto('/safety/history/');assert.equal(await b.eval(()=>document.querySelectorAll('#historyTableBody tr').length),1);
  await b.goto('/safety/risk-command-center/#stopworks');await until(()=>document.getElementById('suite-list').textContent.includes('QA retained safety audit'));assert.ok(await b.eval(()=>document.getElementById('suite-record-scope').textContent.includes('Shared safety records')));
  assert.deepEqual(await b.eval(()=>Object.fromEntries(['safePermitSubmittedPermits','safePermitPermits','safepermit:safety-suite:v1:stopworks'].map(k=>[k,localStorage.getItem(k)]))),raw);
  await login('safety-a@example.test');await b.goto('/safety/notifications/');assert.equal(await b.eval(()=>document.getElementById('unreadCount').textContent),'0');
  // A real UI decision records the current officer, rather than a sample reviewer.
  await b.goto('/safety/review-permit/?id=PTW-1042');
  await b.eval(()=>{document.querySelector('input[name="safetyDecision"][value="return"]').click();document.getElementById('safetyComment').value='QA return for additional documented control evidence';document.querySelectorAll('input[type=checkbox]').forEach(n=>n.checked=true);document.getElementById('submitDecisionButton').click()});
  await until(()=>!document.getElementById('decisionModal').hidden);
  const record=await b.eval(()=>JSON.parse(localStorage.getItem('safePermitSafetyDecisionHistory'))[0]);assert.equal(record.reviewer,'QA Safety A');assert.equal(record.reviewerAccountId,'safety-A');assert.equal(record.reviewerAccountCreatedAt,'2026-10-28T00:00:00Z');
  await b.goto('/safety/profile/');assert.deepEqual(await b.eval(()=>[...document.querySelectorAll('.profile-stats strong')].map(n=>n.textContent)),['1','0','0','1']);
  await b.goto('/safety/notifications/');assert.equal(await b.eval(()=>document.getElementById('allCount').textContent),'1');
  await b.goto('/safety/review-queue/');await until(()=>document.getElementById('summaryWaiting').textContent==='1');assert.equal(await b.eval(()=>!!document.querySelector('#queueTableBody tr[data-id="PTW-1042"]')),false);
  await b.goto('/safety/review-permit/?id=PTW-1039&demo=1');assert.equal(await b.eval(()=>document.documentElement.classList.contains('sp-permit-missing')),true);
  assert.deepEqual(b.errors,[]);
 }finally{await b.close()}
});
