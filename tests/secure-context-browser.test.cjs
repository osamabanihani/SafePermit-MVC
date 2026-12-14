const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {launch}=require('./helpers/browser.cjs');
test('Sign-in explains an insecure (plain HTTP) connection instead of failing, and works on localhost',{timeout:60000},async()=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'));
 try{
  await b.goto('/auth/login/');await b.delay(800);
  // The test server is localhost, a secure context: no warning, the form is usable.
  const local=await b.eval(()=>({reason:SafePermitSecureContext.insecureReason(window),disabled:document.querySelector('.auth-submit').disabled}));
  assert.deepEqual(local,{reason:'',disabled:false});
  // A page over plain HTTP has no crypto.subtle or randomUUID: the reason names the fix, in both languages.
  const fake={isSecureContext:false,crypto:{}};
  assert.match(await b.eval(f=>SafePermitSecureContext.insecureReason(f),fake),/HTTPS or from localhost/);
  await b.eval(()=>{document.documentElement.lang='ar'});
  assert.match(await b.eval(f=>SafePermitSecureContext.insecureReason(f),fake),/HTTPS/);
  assert.deepEqual(b.errors,[]);
 }finally{await b.close()}
});
