const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {launch}=require('./helpers/browser.cjs');
test('Contact desk: responsive preferences, real local saving, associated validation and safe failures',{timeout:90000},async t=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot')),out=path.resolve(__dirname,'../docs/qa/contact');fs.mkdirSync(out,{recursive:true});
 async function prefs(w=1440,h=1000,lang='en',theme='light',motion='reduce'){await b.command('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:false});await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:motion}]});await b.goto('/contact/');await b.eval(async({lang,theme})=>{await SafePermitI18n.setLanguage(lang);SafePermitTheme.setTheme(theme);await document.fonts.ready},{lang,theme});await b.delay(100)}
 async function settled(){for(let i=0;i<100;i++){if(await b.eval(()=>document.getElementById('contactForm').dataset.state!=='sending'))return;await b.delay(20);}throw Error('Contact send did not settle');}
 async function shot(name){const r=await b.command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,name+'.png'),Buffer.from(r.data,'base64'))}
 async function fill(topic='Permit workflow'){await b.eval(topic=>{for(const[id,value]of Object.entries({contactName:'  Test Person  ',contactEmail:'person@example.test',contactMessageInput:'Please explain the permit review handover.'})){const e=document.getElementById(id);e.value=value;e.dispatchEvent(new Event('input',{bubbles:true}))}document.getElementById('contactTopic').value=topic;document.getElementById('contactTopic').dispatchEvent(new Event('change',{bubbles:true}))},topic)}
 try{
  await t.test('five layouts keep the form and genuine topic selection usable',async()=>{
   for(const[w,h,lang,theme]of[[1440,1000,'en','light'],[1440,1000,'ar','dark'],[768,1024,'en','dark'],[390,850,'en','light'],[320,800,'ar','dark']]){
    await prefs(w,h,lang,theme);assert.equal(await b.eval(()=>document.documentElement.scrollWidth>innerWidth),false);
    assert.equal(await b.eval(()=>document.querySelectorAll('h1').length),1);assert.equal(await b.eval(()=>document.querySelector('[data-sp-contact-submit]').disabled),false);
    await b.eval(()=>{const select=document.getElementById('contactTopic');select.value='Safety and risk';select.dispatchEvent(new Event('change',{bubbles:true}))});assert.equal(await b.eval(()=>document.getElementById('contactTopic').value),'Safety and risk');assert.equal(await b.eval(()=>document.querySelectorAll('[data-sp-contact-topic]').length),0);
    assert.equal(await b.eval(()=>document.querySelector('.sp-contact-radio').dataset.motion),'idle');
    assert.ok(await b.eval(()=>document.querySelector('.sp-contact-radio img').naturalWidth)>0);
    if(w===1440||w===390||w===320)await shot(`desk-${w}-${lang}`);
    await b.eval(()=>document.getElementById('contactForm').scrollIntoView({behavior:'instant',block:'start'}));await b.delay(80);if(w<740)await shot(`form-${w}-${lang}`);
   }
  });
  await t.test('invalid inputs never write; field errors are associated and focused',async()=>{
   await prefs();await b.eval(()=>{localStorage.removeItem('safePermitContactMessages');document.getElementById('contactForm').requestSubmit()});await settled();assert.equal(await b.eval(()=>localStorage.getItem('safePermitContactMessages')),null);assert.equal(await b.eval(()=>document.activeElement.id),'contactName');
   assert.equal(await b.eval(()=>document.querySelectorAll('[aria-invalid="true"]').length),3);assert.match(await b.eval(()=>document.getElementById('contactEmail').getAttribute('aria-describedby')),/contactEmailError/);
   await fill();await b.eval(()=>{document.getElementById('contactEmail').value='bad@';document.getElementById('contactForm').requestSubmit()});await settled();assert.equal(await b.eval(()=>localStorage.getItem('safePermitContactMessages')),null);assert.equal(await b.eval(()=>document.activeElement.id),'contactEmail');
  });
  await t.test('a successful save is truthful, keeps canonical topic values and prevents duplicate submission',async()=>{
   await fill();await b.eval(()=>{document.getElementById('contactForm').requestSubmit();document.getElementById('contactForm').requestSubmit()});await settled();
   const result=await b.eval(()=>({records:JSON.parse(localStorage.getItem('safePermitContactMessages')),text:document.getElementById('contactStatus').textContent,disabled:document.querySelector('[data-sp-contact-submit]').disabled,counter:document.getElementById('contactCount').textContent}));
   assert.equal(result.records.length,1);assert.equal(result.records[0].name,'Test Person');assert.equal(result.records[0].topic,'Permit workflow');assert.match(result.text,/admin inbox in this browser/);assert.equal(result.disabled,true);assert.equal(result.counter,'0 / 800');
   await b.eval(()=>SafePermitI18n.setLanguage('ar'));assert.match(await b.eval(()=>document.getElementById('contactStatus').textContent),/صندوق الأدمن/);assert.equal(await b.eval(()=>JSON.parse(localStorage.getItem('safePermitContactMessages')).length),1);
  });
  await t.test('blocked writes retain the draft; corrupt records remain byte-for-byte intact',async()=>{
   await prefs();await fill();await b.eval(()=>{window.realContactSet=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(key==='safePermitContactMessages')throw new DOMException('Synthetic quota','QuotaExceededError');return realContactSet.call(this,key,value)};document.getElementById('contactForm').requestSubmit()});await settled();
   assert.match(await b.eval(()=>document.getElementById('contactStatus').textContent),/Could not save/);assert.equal(await b.eval(()=>document.getElementById('contactName').value),'  Test Person  ');assert.equal(await b.eval(()=>document.querySelector('[data-sp-contact-submit]').disabled),false);
   await b.eval(()=>{Storage.prototype.setItem=realContactSet;localStorage.setItem('safePermitContactMessages','{broken');document.getElementById('contactForm').requestSubmit()});await settled();assert.equal(await b.eval(()=>localStorage.getItem('safePermitContactMessages')),'{broken');assert.ok(await b.eval(()=>document.getElementById('contactMessageInput').value.length)>10);
   await b.eval(()=>{localStorage.removeItem('safePermitContactMessages');document.getElementById('contactForm').requestSubmit()});await settled();assert.equal(await b.eval(()=>JSON.parse(localStorage.getItem('safePermitContactMessages')).length),1);
  });
  await t.test('radio depth responds to field focus and reduces instantly with user preference',async()=>{
   await prefs(1440,1000,'en','dark','no-preference');await b.delay(1000);await b.eval(()=>document.getElementById('contactName').focus());assert.equal(await b.eval(()=>document.querySelector('.sp-contact-radio').dataset.motion),'running');const before=await b.eval(()=>document.querySelector('.sp-contact-radio img').style.getPropertyValue('--sp-radio-x'));await b.delay(250);assert.notEqual(await b.eval(()=>document.querySelector('.sp-contact-radio img').style.getPropertyValue('--sp-radio-x')),before);
   await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await b.delay(100);assert.equal(await b.eval(()=>document.querySelector('.sp-contact-radio').dataset.motion),'idle');
  });
  await t.test('radio vibrates only after a successful save and cancels for reduced motion',async()=>{
   await prefs(1440,1000,'en','dark','no-preference');
   await b.eval(()=>{localStorage.removeItem('safePermitContactMessages');document.getElementById('contactForm').requestSubmit()});await settled();
   const active=()=>b.eval(()=>document.querySelector('.sp-contact-radio-stage').getAnimations().filter(a=>a.playState==='running').length);
   assert.equal(await active(),0);
   await fill();await b.eval(()=>document.getElementById('contactForm').requestSubmit());await settled();assert.equal(await active(),1);
   await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});await b.delay(70);assert.equal(await active(),0);
   await fill();await b.eval(()=>document.getElementById('contactForm').requestSubmit());await settled();assert.equal(await active(),0);
  });
  await t.test('without JavaScript no message is falsely submitted, and guide links remain available',async()=>{
   await b.command('Emulation.setScriptExecutionDisabled',{value:true});await b.goto('/contact/');await b.command('Emulation.setScriptExecutionDisabled',{value:false});assert.equal(await b.eval(()=>document.querySelector('[data-sp-contact-submit]').disabled),true);assert.equal(await b.eval(()=>document.querySelector('.sp-contact-topic-picker')),null);assert.equal(await b.eval(()=>document.querySelectorAll('.sp-contact-help a').length),2);
  });
  assert.deepEqual(b.errors,[]);
 }finally{await b.command('Emulation.setScriptExecutionDisabled',{value:false}).catch(()=>{});await b.close()}
});
