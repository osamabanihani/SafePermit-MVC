const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'),KEY='safePermitAdminUsers',SESSION='safePermitAccountSession:v1';
const INITIAL='InitialDemo42',NEW='UpdatedDemo42',NEXT='ProfileDemo42',clone=x=>JSON.parse(JSON.stringify(x));
function account(id,role='Worker'){return {id,name:'QA User '+id,email:id.toLowerCase()+'@example.test',role,status:'Active',createdByAdmin:true,mustChangePassword:true,customMetadata:'preserve'};}
function load(users){const local=new Map([[KEY,JSON.stringify(users)]]),session=new Map(),storage=m=>({getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)});
 const ctx={URL,JSON,Object,Array,String,Set,Date,Error,TextEncoder,Uint8Array,crypto:require('node:crypto').webcrypto,localStorage:storage(local),sessionStorage:storage(session),document:{currentScript:{src:'http://qa.test/safepermit/shared/js/account-onboarding.js'},addEventListener(){}},location:{pathname:'/safepermit/auth/login/'},addEventListener(){}};
 ctx.window=ctx;vm.createContext(ctx);vm.runInContext(fs.readFileSync(root+'/shared/js/account-onboarding.js','utf8'),ctx);return {api:ctx.SafePermitAccounts,ctx,local,session};}
async function ready(users){const L=load(users);for(const u of users)u.passwordCredential=clone(await L.api.createCredential(INITIAL));L.local.set(KEY,JSON.stringify(users));return L;}

test('initial credentials route each created role correctly; initial password is retired after first setup',async()=>{
 for(const [role,target]of [['Worker','worker'],['Supervisor','supervisor'],['Safety Officer','safety'],['Admin','admin']]){
  const u=account('QA-100',role),{api}=await ready([u]);const result=await api.signIn(u.email.toUpperCase(),INITIAL);
  assert.equal(result.role,target);assert.equal(result.requiresPasswordChange,true);assert.equal(result.route,'http://qa.test/safepermit/auth/reset-password/?mode=first-login');
  assert.equal(api.guardWorkspace(),result.route);
  assert.equal(await api.completePasswordSetup(u.id,NEW),'http://qa.test/safepermit/'+target+'/dashboard/');
  assert.equal(api.guardWorkspace(),'');assert.equal((await api.signIn(u.email,INITIAL)).ok,false);assert.equal((await api.signIn(u.email,NEW)).requiresPasswordChange,false);
 }
});
test('password verification rejects wrong passwords and missing initial credentials without creating a session',async()=>{
 const u=account('QA-A'),L=await ready([u]);assert.equal((await L.api.signIn(u.email,'WrongDemo42')).reason,'invalid-credentials');assert.equal(L.session.size,0);
 const legacy=load([account('QA-B')]);assert.equal((await legacy.api.signIn('qa-b@example.test',INITIAL)).reason,'initial-password-missing');
});
test('completion is per account, preserves other evidence and ignores the old role-wide readiness flag',async()=>{
 const a=account('QA-A'),b=account('QA-B'),{api,local}=await ready([a,b]);local.set('safePermitPasswordReady:worker','true');
 await api.signIn(a.email,INITIAL);await api.completePasswordSetup(a.id,NEW);const stored=JSON.parse(local.get(KEY));
 assert.equal(stored[0].mustChangePassword,false);assert.ok(stored[0].passwordSetupCompletedAt);assert.equal(stored[0].customMetadata,'preserve');assert.deepEqual(stored[1],b);
 assert.equal((await api.signIn(b.email,INITIAL)).requiresPasswordChange,true);
});
test('inactive/blocked accounts cannot start or complete onboarding',async()=>{
 for(const status of ['Inactive','Blocked']){const u=account('QA-A'),L=await ready([u]);await L.api.signIn(u.email,INITIAL);u.status=status;L.local.set(KEY,JSON.stringify([u]));
 assert.deepEqual(clone(await L.api.signIn(u.email,INITIAL)),{ok:false,reason:'account-disabled'});await assert.rejects(()=>L.api.completePasswordSetup(u.id,NEW));assert.match(L.api.guardWorkspace(),/auth\/login/);}
});
test('missing, stale, switched and tampered sessions cannot change a different account',async()=>{
 const a=account('QA-A'),b=account('QA-B'),L=await ready([a,b]);await assert.rejects(()=>L.api.completePasswordSetup(a.id,NEW));
 await L.api.signIn(a.email,INITIAL);await assert.rejects(()=>L.api.completePasswordSetup(b.id,NEW));await L.api.signIn(b.email,INITIAL);await assert.rejects(()=>L.api.completePasswordSetup(a.id,NEW));
 L.session.set(SESSION,'{bad');assert.throws(()=>L.api.sessionAccount());assert.equal(JSON.parse(L.local.get(KEY))[0].mustChangePassword,true);
});
test('failed canonical write keeps all bytes and the initial password; retry succeeds',async()=>{
 const u=account('QA-A'),L=await ready([u]);await L.api.signIn(u.email,INITIAL);const before=L.local.get(KEY),write=L.ctx.localStorage.setItem;
 L.ctx.localStorage.setItem=()=>{throw Error('Quota')};await assert.rejects(()=>L.api.completePasswordSetup(u.id,NEW));assert.equal(L.local.get(KEY),before);
 L.ctx.localStorage.setItem=write;await L.api.completePasswordSetup(u.id,NEW);assert.equal(JSON.parse(L.local.get(KEY))[0].mustChangePassword,false);
});
test('profile change checks current password and policy, rejects reuse, rotates credentials and invalidates old sessions',async()=>{
 const u=account('QA-A'),L=await ready([u]);await L.api.signIn(u.email,INITIAL);
 await assert.rejects(()=>L.api.completePasswordSetup(u.id,INITIAL),e=>e.code==='PASSWORD_REUSED');
 await L.api.completePasswordSetup(u.id,NEW);const before=L.local.get(KEY),oldSession=L.session.get(SESSION);
 await assert.rejects(()=>L.api.changePassword('WrongDemo42',NEXT),e=>e.code==='CURRENT_PASSWORD');assert.equal(L.local.get(KEY),before);
 await assert.rejects(()=>L.api.changePassword(NEW,NEW),e=>e.code==='PASSWORD_REUSED');
 await assert.rejects(()=>L.api.changePassword(NEW,'weak'),e=>e.code==='PASSWORD_POLICY');
 await L.api.changePassword(NEW,NEXT);assert.equal(L.api.sessionAccount().mustChangePassword,false);
 L.session.set(SESSION,oldSession);assert.throws(()=>L.api.sessionAccount());
 assert.equal((await L.api.signIn(u.email,NEW)).ok,false);assert.equal((await L.api.signIn(u.email,NEXT)).ok,true);
 assert.ok(![...L.local.values(),...L.session.values()].some(v=>v.includes(INITIAL)||v.includes(NEW)||v.includes(NEXT)));
});
test('session persistence failure restores canonical credential bytes and permits retry',async()=>{
 const u=account('QA-A'),L=await ready([u]);await L.api.signIn(u.email,INITIAL);await L.api.completePasswordSetup(u.id,NEW);
 const before=L.local.get(KEY),session=L.session.get(SESSION),write=L.ctx.sessionStorage.setItem;let once=true;
 L.ctx.sessionStorage.setItem=(k,v)=>{if(once){once=false;throw Error('Quota')}return write(k,v)};
 await assert.rejects(()=>L.api.changePassword(NEW,NEXT));assert.equal(L.local.get(KEY),before);assert.equal(L.session.get(SESSION),session);
 await L.api.changePassword(NEW,NEXT);assert.equal((await L.api.signIn(u.email,NEXT)).ok,true);
});
test('damaged, duplicate and unsupported account records fail closed without mutation',async()=>{
 const u=account('QA-A');for(const raw of ['{bad','{}',JSON.stringify([u,u]),JSON.stringify([{...u,role:'Owner'}]),JSON.stringify([{...u,role:'toString'}]),JSON.stringify([{...u,mustChangePassword:'false'}]),JSON.stringify([{...u,passwordCredential:{hash:'broken'}}])]){
  const L=load([]);L.local.set(KEY,raw);await assert.rejects(()=>L.api.signIn('admin@demo.test',INITIAL));assert.equal(L.local.get(KEY),raw);assert.equal(L.session.size,0);
 }
});
