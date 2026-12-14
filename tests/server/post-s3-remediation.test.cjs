const test=require('node:test'),assert=require('node:assert/strict');
const {serverUi}=require('./ui-harness.cjs');
test('post-S3 acceptance remediation preserves bilingual operation', {timeout:600000},async t=>{
 const ui=await serverUi({port:5336});const{b,people}=ui;let off;
 try{
  const made=await ui.permit('ACTIVE');await b.signIn(people.worker);
  await t.test('final report text areas have associated accessible names in EN and AR; Stop Work contrasts in both themes',async()=>{
   for(const lang of ['en','ar'])for(const theme of ['light','dark']){
    await b.goto('/worker/permit-details/?id='+made.permit.permitNumber);await ui.language(lang);await ui.theme(theme);
    const names=await b.eval(()=>[...document.querySelectorAll('.sp-cr textarea')].map(n=>({id:n.id,name:n.getAttribute('aria-labelledby'),text:document.getElementById(n.getAttribute('aria-labelledby'))?.textContent})));assert.equal(names.length,4);names.forEach(n=>assert.ok(n.id&&n.name&&n.text));
    const colors=await b.eval(()=>({fg:getComputedStyle(document.querySelector('.sp-worker-stop p')).color,bg:getComputedStyle(document.querySelector('.sp-worker-stop')).backgroundColor}));
    const lum=c=>{const a=c.match(/[\d.]+/g).slice(0,3).map(v=>{v=Number(v)/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});return a[0]*.2126+a[1]*.7152+a[2]*.0722;};const a=lum(colors.fg),z=lum(colors.bg);assert.ok((Math.max(a,z)+.05)/(Math.min(a,z)+.05)>=4.5,JSON.stringify(colors));
   }
  });
  await t.test('invalid and unavailable signed QR errors redraw on language switch, without reload or authorization',async()=>{
   for(const kind of ['invalid','unavailable']){
    if(kind==='unavailable'){off=b.on('Fetch.requestPaused',async e=>b.command('Fetch.fulfillRequest',{requestId:e.params.requestId,responseCode:503,responseHeaders:[{name:'Content-Type',value:'application/json'}],body:Buffer.from('{}').toString('base64')}));await b.command('Fetch.enable',{patterns:[{urlPattern:'*/api/verify/permit*',requestStage:'Request'}]});}
    await b.goto('/permit-verify/?t=invalid');await ui.language('en');await b.until(()=>['Not verified','Unavailable'].includes(document.getElementById('id').textContent),'QR error');await b.eval(()=>window.__remediationDocument=true);
    await ui.language('ar');assert.equal(await b.eval(()=>document.documentElement.dir),'rtl');assert.match(await b.eval(()=>document.getElementById('demo-details').textContent),kind==='invalid'?/الرمز غير صالح/:/تعذّر التحقق/);
    await ui.language('en');assert.match(await b.eval(()=>document.getElementById('demo-details').textContent),kind==='invalid'?/not a genuine/:/could not be checked/);assert.equal(await b.eval(()=>window.__remediationDocument),true);
    if(off){off();off=null;await b.command('Fetch.disable');}
   }
  });
  await t.test('chart filter scope is explicit, localized and programmatically associated',async()=>{
   for(const lang of ['en','ar']){await b.goto('/worker/dashboard/');await ui.language(lang);await b.eval(()=>document.querySelector('[aria-controls=spc-filter-panel]').click());const r=await b.eval(()=>({id:document.getElementById('spc-filter-panel').getAttribute('aria-describedby'),text:document.getElementById('spc-filter-scope').textContent}));assert.equal(r.id,'spc-filter-scope');assert.match(r.text,lang==='ar'?/الرسم والجدول فقط/:/chart and table only/);}
  });
  assert.deepEqual(b.errors,[]);await ui.expectNoCspViolation();
 }finally{if(off){off();await b.command('Fetch.disable');}await ui.stop();}
});
