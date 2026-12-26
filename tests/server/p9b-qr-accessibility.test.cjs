/* P9-B: signed QR service + responsive native dialog, never a second verifier. */
const test = require('node:test'), assert = require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const { serverUi }=require('./ui-harness.cjs');
test('P9-B signed QR responsive and failure acceptance', {timeout:900000},async t=>{
  const ui=await serverUi({port:5348}),{b,sessions,people}=ui;
  const folder=path.resolve('docs/qa/p9-b');fs.mkdirSync(folder,{recursive:true});const out=fs.mkdtempSync(path.join(folder,'qr-'));
  const shot=async name=>{const r=await b.command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(r.data,'base64'));};
  let interception;
  async function fault(pattern,code,body){
    const pending=new Set(),errors=[];
    const off=b.on('Fetch.requestPaused',e=>{const p=b.command('Fetch.fulfillRequest',{requestId:e.params.requestId,responseCode:code,responseHeaders:[{name:'Content-Type',value:'application/json'}],body:Buffer.from(JSON.stringify(body)).toString('base64')}).catch(e=>errors.push(e.message)).finally(()=>pending.delete(p));pending.add(p);});
    await b.command('Fetch.enable',{patterns:[{urlPattern:pattern,requestStage:'Request'}]});
    return async()=>{off();await Promise.all([...pending]);await b.command('Fetch.disable');assert.deepEqual(errors,[]);};
  }
  try{
    const made=await ui.permit('ACTIVE',{title:'P9-B signed live standing'}),p=made.permit;
    await b.signIn(people.worker);
    for(const lang of ['en','ar'])for(const theme of ['light','dark'])for(const width of [320,390,768])for(const motion of ['reduce','no-preference'])await t.test(`Q06: signed QR ${lang}/${theme}/${width}/${motion}: focus, containment and current link`,async()=>{
      await b.command('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<600});
      await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:motion}]});
      await b.goto('/worker/permit-details/?id='+p.permitNumber);
      await ui.language(lang);await ui.theme(theme);
      await b.until(()=>!!document.querySelector('.sp-qr-entry'),'QR opener');
      await b.eval(()=>{const button=document.querySelector('.sp-qr-entry');button.focus();button.click();});
      await b.until(()=>document.querySelector('.sp-qr-panel img')?.complete && document.querySelector('.sp-qr-panel img')?.naturalWidth>0,'signed image rendered');
      assert.equal(await b.eval(()=>document.documentElement.dir),lang==='ar'?'rtl':'ltr');
      assert.equal(await b.eval(()=>document.querySelector('.sp-qr-panel bdi').textContent),p.permitNumber);
      assert.equal(await b.eval(()=>document.documentElement.scrollWidth>innerWidth),false);
      assert.equal(await b.eval(()=>{const r=document.querySelector('.sp-qr-panel').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;}),true);
      assert.equal(await b.eval(()=>!!document.activeElement.closest('.sp-qr-panel')),true);
      for(let n=0;n<6;n++)await b.key('Tab',n%2===1);
      assert.equal(await b.eval(()=>!!document.activeElement.closest('.sp-qr-panel')),true);
      assert.equal(await b.eval(()=>document.querySelector('main').inert),true);
      if(motion==='reduce')assert.equal(await b.eval(()=>getComputedStyle(document.querySelector('.sp-qr-panel')).animationName),'none');
      const url=await b.eval(()=>document.querySelector('.sp-qr-panel a').href);
      assert.equal(new URL(url).origin,ui.host.origin);assert.ok(new URL(url).searchParams.get('t'));
      if(width===320&&motion==='reduce')await shot(`qr-${lang}-${theme}-320`);
      await b.key('Escape');await b.until(id=>document.activeElement.dataset.permitId===id,'restored identity',p.permitNumber);
      assert.equal(await b.eval(()=>document.querySelector('main').inert),false);
      await ui.expectNoCspViolation('QR '+lang+theme+width+motion);
    });
    await t.test('Q04: real signature verifies authoritative current state; tamper, unknown and id-only references fail closed',async()=>{
      await ui.desktop();await ui.language('en');await ui.theme('light');
      const qr=await sessions.worker.get('/api/permits/'+p.id+'/qr');const url=new URL(qr.url);
      await b.goto(url.pathname+url.search);await b.until(()=>document.getElementById('demo-details').textContent.includes('AUTHORIZED'),'active signed standing');
      assert.match(await b.eval(()=>document.getElementById('demo-details').textContent),/Verified by the server/);
      assert.doesNotMatch(await b.eval(()=>document.getElementById('demo-details').textContent),new RegExp(people.worker.name));
      await sessions.safety.call('POST','/api/safety/stop-work',{permit:p.permitNumber,title:'Synthetic unsafe condition',unsafeCondition:'Unsafe condition observed during the synthetic inspection.'});
      await b.goto(url.pathname+url.search);await b.until(()=>document.getElementById('demo-details').textContent.includes('NOT AUTHORIZED'),'same code current stopped standing');
      assert.match(await b.eval(()=>document.getElementById('demo-details').textContent),/Stopped/i);
      const token=url.searchParams.get('t');
      for(const route of ['/permit-verify/?t='+encodeURIComponent(token.replace(/.$/,c=>c==='A'?'B':'A')),'/permit-verify/?t=00000000-0000-0000-0000-000000000001.invalid','/permit-verify/?id='+p.permitNumber]){
        await b.goto(route);await b.until(()=>document.getElementById('id').textContent==='Not verified','invalid reference');
        assert.doesNotMatch(await b.eval(()=>document.getElementById('demo-details').textContent),/AUTHORIZED|Verified by the server/);
      }
      assert.equal((await sessions.other.raw('GET','/api/permits/'+p.id+'/qr')).status,404);
    });
    await t.test('Q04/Q05: unavailable issuance and verification have no signed success or keyboard escape trap',async()=>{
      await b.goto('/worker/permit-details/?id='+p.permitNumber);
      interception=await fault('*/api/permits/*/qr',503,{code:'TEST_UNAVAILABLE'});
      await b.eval(()=>{document.querySelector('.sp-qr-entry').focus();document.querySelector('.sp-qr-entry').click();});
      await b.until(()=>document.querySelector('.sp-qr-panel [role=status]').textContent.includes('could not be loaded'),'issuance unavailable');
      assert.equal(await b.eval(()=>document.querySelector('.sp-qr-panel a').hidden),true);
      assert.equal(await b.eval(()=>document.querySelector('.sp-qr-panel img')===null),true);
      for(let n=0;n<4;n++){await b.key('Tab');assert.equal(await b.eval(()=>!!document.activeElement.closest('.sp-qr-panel')),true);}
      await b.key('Escape');await interception();interception=null;
      const qr=await sessions.worker.get('/api/permits/'+p.id+'/qr'),url=new URL(qr.url);
      interception=await fault('*/api/verify/permit*',503,{code:'TEST_UNAVAILABLE'});
      await b.goto(url.pathname+url.search);await b.until(()=>document.getElementById('id').textContent==='Unavailable','verification unavailable');
      assert.match(await b.eval(()=>document.getElementById('demo-details').textContent),/Do not start/);await interception();interception=null;
    });
    await t.test('Q04: expired and future verification response labels stay non-authorizing in both languages',async()=>{
      const qr=await sessions.worker.get('/api/permits/'+p.id+'/qr'),url=new URL(qr.url);
      const current=await(await fetch(ui.host.origin+'/api/verify/permit?t='+encodeURIComponent(url.searchParams.get('t')))).json();
      // Display-fault boundary only. Real expired-window/status SQL predicates
      // are independently exercised by PermitQrTests; this does not age a DB row.
      for(const status of ['EXPIRED','FUTURE_REVIEW'])for(const lang of ['en','ar']){
        interception=await fault('*/api/verify/permit*',200,{...current,status,authorized:false});
        await b.goto(url.pathname+url.search);await ui.language(lang);
        await b.until(()=>document.getElementById('demo-details').textContent.includes(document.documentElement.lang==='ar'?'غير مصرّح':'NOT AUTHORIZED'),'non-authorizing response');
        if(status==='FUTURE_REVIEW')assert.match(await b.eval(()=>document.getElementById('demo-details').textContent),/FUTURE_REVIEW/);
        await interception();interception=null;
      }
      await ui.language('en');
    });
    await t.test('Q05: image decoding failure reports presentation failure while keeping the genuine signed link',async()=>{
      await b.goto('/worker/permit-details/?id='+p.permitNumber);await b.eval(()=>document.querySelector('.sp-qr-entry').click());
      await b.until(()=>!!document.querySelector('.sp-qr-panel img'),'signed QR');
      const link=await b.eval(()=>document.querySelector('.sp-qr-panel a').href);
      await b.eval(()=>{document.querySelector('.sp-qr-panel img').src='data:image/svg+xml,%3Cinvalid';});
      await b.until(()=>!document.querySelector('.sp-qr-panel img'),'image removed on decoding failure');
      assert.match(await b.eval(()=>document.querySelector('.sp-qr-panel [role=status]').textContent),/image.*unavailable/i);
      assert.equal(await b.eval(()=>document.querySelector('.sp-qr-panel a').href),link);await b.key('Escape');
    });
    console.log('P9-B QR screenshots: '+out);
  }finally{if(interception)await interception();await ui.stop();}
});
