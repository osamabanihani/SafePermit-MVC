// Resolve dynamic-link candidates using the actual browser router/DOM, not source heuristics.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {launch}=require('./browser.cjs');const root=path.resolve(__dirname,'../..'),out=path.join(root,'docs/qa/site-audit-2026-11-01');
(async()=>{const b=await launch(root),results=[];try{
 await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
 await b.goto('/auth/login/');await b.eval(()=>{localStorage.setItem('safePermitLanguage','en');localStorage.setItem('safePermitTheme','dark');});
 const sections={risks:'Risk Register',zones:'Live Risk Map',gates:'Permit Safety Gates',conflicts:'SIMOPS',indicators:'Risk Intelligence',isolations:'Digital LOTO',passports:'Safety Passports',incidents:'Incident & Near Miss',actions:'Compliance & Actions',stopworks:'Stop-Work'};
 for(const [section,title]of Object.entries(sections)){
  await b.goto('/safety/risk-command-center/#'+section);assert.equal(await b.eval(()=>document.getElementById('suite-title').textContent),title);assert.equal(await b.eval(()=>document.getElementById('suite-error').hidden),true);assert.deepEqual(b.errors,[]);results.push({route:'/safety/risk-command-center/#'+section,title,passed:true});
 }
 for(const role of ['worker','supervisor','safety','admin']){
  await b.goto('/'+role+'/profile/#email-settings');for(let i=0;i<80;i++){if(await b.eval(()=>!!document.getElementById('email-settings')))break;await b.delay(30);}
  assert.equal(await b.eval(()=>!!document.getElementById('email-settings')),true,role);assert.deepEqual(b.errors,[]);results.push({route:'/'+role+'/profile/#email-settings',passed:true});
 }
 fs.writeFileSync(path.join(out,'dynamic-links.json'),JSON.stringify({checked:results.length,passed:true,results},null,2));console.log(JSON.stringify({dynamicRoutes:results.length,passed:true}));
}finally{await b.close();}})().catch(e=>{console.error(e);process.exitCode=1;});
