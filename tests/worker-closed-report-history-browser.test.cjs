const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {launch}=require('./helpers/browser.cjs');
// R1: a worker opening a CLOSED permit must still see the final work report and its earlier revisions, read only.
test('Worker permit details show the stored report and its earlier revisions for a closed permit (EN/AR)',{timeout:150000},async()=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'));
 async function until(fn,arg){for(let i=0;i<120;i++){try{if(await b.eval(fn,arg))return}catch{}await b.delay(50)}throw Error('Timed out '+fn)}
 try{
  await b.goto('/auth/login/');
  await b.eval(async()=>{localStorage.clear();sessionStorage.clear();const cred=await SafePermitAccounts.createCredential('AdminDemo42');const C='2026-10-28T00:00:00Z';
   const mk=(id,name,role,email)=>({id,name,email,phone:'+962790001122',department:'Ops',site:'Factory A',role,status:'Active',createdAt:C,createdByAdmin:true,mustChangePassword:false,passwordCredential:cred});
   localStorage.setItem('safePermitAdminUsers',JSON.stringify([mk('S1','Sam Supervisor','Supervisor','s@example.test'),mk('W1','Omar Worker','Worker','w@example.test')]));
   const basic={permitType:'electrical',workTitle:'Closed job',description:'d',site:'factory-a',area:'electrical-room',supervisor:'S1',supervisorAccountId:'S1',supervisorAccountCreatedAt:C,workerCount:'1',assignmentId:'T1',startDate:'2020-01-01',startTime:'08:00',endDate:'2021-01-01',endTime:'16:00'};
   const rep=(rev,notes,extra)=>({id:'R'+rev,status:'Acknowledged',workCompleted:'yes',siteSafe:true,hazards:[],unplanned:{had:false},incident:{level:'none'},notes,submittedAt:'2026-10-2'+rev+'T08:00:00Z',submittedBy:'Omar Worker',revision:rev,...extra});
   const first=rep(1,'FIRST-VERSION-NOTE',{status:'Returned',review:{decision:'return',comment:'Add detail',reviewer:'Sam Supervisor',at:'2026-10-21T08:00:00Z'}});
   localStorage.setItem('safePermitSubmittedPermits',JSON.stringify([{id:'PTW-R1',status:'Closed',basicInfo:basic,ownerAccountId:'W1',ownerAccountCreatedAt:C,riskAssessment:{hazards:[]},completionReport:{...rep(2,'SECOND-VERSION-NOTE'),history:[first]}}]));});
  await b.eval(()=>{document.getElementById('email').value='w@example.test';document.getElementById('password').value='AdminDemo42';document.getElementById('loginForm').requestSubmit()});
  await until(()=>!/\/auth\/login\//.test(location.pathname)&&!!document.querySelector('.sp-session-account'));
  await b.goto('/worker/permit-details/?id=PTW-R1');
  await until(()=>!!window.SafePermitCompletion);
  for(const lang of ['en','ar']){
   await b.eval(l=>window.SafePermitI18n.setLanguage(l),lang);await b.delay(200);
   const state=await until(()=>{const h=document.getElementById('workerCompletionReport');return !!h&&!h.hidden&&h.textContent.includes('SECOND-VERSION-NOTE')});
   const r=await b.eval(()=>{const h=document.getElementById('workerCompletionReport');return {text:h.textContent,actions:h.querySelectorAll('button:not([data-history-toggle]),input,textarea,select,form').length,hist:h.querySelectorAll('[data-report-history] li').length}});
   assert.match(r.text,/SECOND-VERSION-NOTE/,lang);
   assert.match(r.text,/FIRST-VERSION-NOTE/,lang+': earlier revision visible');
   assert.equal(r.hist,1,lang+': one earlier revision listed');
   assert.equal(r.actions,0,lang+': read only');
   assert.match(r.text,lang==='en'?/Earlier versions/:/النسخ السابقة/,lang);
  }
  assert.deepEqual(b.errors,[]);
 }finally{await b.close()}
});
