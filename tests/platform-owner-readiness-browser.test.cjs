const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const {launch}=require('./helpers/browser.cjs');
test('Owner UI handles unavailable/malformed backend DTOs, retry, field errors, unsaved edits and original sidebar controls',{timeout:60000},async()=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot')),out=path.resolve(__dirname,'../docs/qa/platform-owner');
 async function until(fn){for(let i=0;i<120;i++){try{if(await b.eval(fn))return;}catch(_){}await b.delay(40);}throw Error('Timed out: '+fn);}
 const shot=async n=>{fs.mkdirSync(out,{recursive:true});const r=await b.command('Page.captureScreenshot',{format:'png'});fs.writeFileSync(path.join(out,n+'.png'),Buffer.from(r.data,'base64'));};
 try{
  await b.command('Page.addScriptToEvaluateOnNewDocument',{source:`
   window.__ownerMode='down';window.__reads=0;
   const session={scope:'platform-owner',displayName:'QA Owner',email:'owner@example.test',emailVerified:true,expiresAt:'2099-01-01T12:00:00Z'};
   window.__passwordCalls=0;
   window.SafePermitOwnerAccess={
    mode:'fixture',
    async getSession(){return {...session};},
    async updateProfile({displayName}){session.displayName=displayName;return {...session};},
    async changePassword({currentPassword,newPassword}){
     window.__passwordCalls++;
     if(currentPassword!=='QaCurrent123')throw Object.assign(Error('Invalid credential'),{code:'CURRENT_PASSWORD'});
     if(newPassword!=='QaNewPassword123')throw Error('Wrong payload');
     return {...session};
    },
    async signOut(){}
   };
   window.SafePermitOwnerRepository={mode:'fixture',async snapshot(){window.__reads++;if(window.__ownerMode==='down')throw Object.assign(Error('offline'),{code:'UNAVAILABLE'});return {requests:[{id:'request-1',owner:'demo:admin',kind:'quotation',createdAt:'2026-11-04T00:00:00Z',payload:{profile:{legalName:'QA Company',billingEmail:'qa@example.test',address:''}}}],companies:[{id:'company-1',requestId:'request-1',name:'QA Company',email:'qa@example.test',billingKey:'demo:admin',createdAt:'2026-11-04T00:00:00Z'}],quotes:[{id:'quote-1',companyId:'company-1',status:'draft',totalMinor:window.__ownerMode==='bad'?'199000':199000,currency:'JOD',sites:1,users:20,validUntil:'2099-01-01',scope:'QA hosting and annual support',createdAt:'2026-11-04T00:00:00Z'}],subscriptions:[],invoices:[],payments:[],leadEvents:[],audit:[],permits:[{id:'MUST-NOT-BE-DISPLAYED'}]};},async createQuote(){throw Object.assign(Error('validation'),{code:'INVALID_INPUT',fieldErrors:{total:'Check the quoted final total.'}});}};
  `});
  await b.command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});
  await b.goto('/platform-owner/quotes/');await until(()=>!document.getElementById('ownerRetry').hidden);
  assert.equal(await b.eval(()=>document.getElementById('ownerContent').hidden),true);
  await b.eval(()=>{window.__ownerMode='good';document.getElementById('ownerRetry').click();});await until(()=>!document.getElementById('ownerContent').hidden);
  assert.equal(await b.eval(()=>document.body.textContent.includes('MUST-NOT-BE-DISPLAYED')),false);
  await b.eval(()=>document.getElementById('ownerPin').click());
  assert.equal(await b.eval(()=>document.getElementById('ownerSidebar').getBoundingClientRect().width < 100),true);
  assert.equal(await b.eval(()=>{
   const rail=document.getElementById('ownerSidebar').getBoundingClientRect();
   return ['#ownerPin','#ownerAccount > summary'].every(selector=>{
    const control=document.querySelector(selector);
    const bounds=control.getBoundingClientRect();
    const icon=control.firstElementChild.getBoundingClientRect();
    return bounds.left>=rail.left && bounds.right<=rail.right
      && Math.abs(icon.left+icon.width/2-rail.left-rail.width/2)<1;
   });
  }),true,'collapsed footer controls fit and their icons stay centered');
  await b.command('Input.dispatchMouseEvent',{type:'mouseMoved',x:45,y:220});
  const labelsVisible=()=>[...document.querySelectorAll('#ownerSidebar .sp-session-label')].every(label=>Number(getComputedStyle(label).opacity)===1 && label.getBoundingClientRect().width>0);
  await until(labelsVisible);
  await b.command('Input.dispatchMouseEvent',{type:'mouseMoved',x:900,y:100});
  await b.eval(()=>document.querySelector('#ownerSidebar .sp-owner__nav a').focus());
  await until(labelsVisible);
  await b.eval(()=>{document.querySelector('#ownerAccount>summary').focus();document.getElementById('ownerAccount').open=true;});
  const preferencesFit=()=>{
   const sidebar=document.getElementById('ownerSidebar').getBoundingClientRect();
   const panel=document.querySelector('.sp-owner__account-panel').getBoundingClientRect();
   return panel.width>0 && panel.left>=sidebar.left && panel.right<=sidebar.right && panel.top>=0 && panel.bottom<=innerHeight;
  };
  assert.equal(await b.eval(preferencesFit),true);
  await b.key('Escape');
  assert.equal(await b.eval(()=>document.getElementById('ownerAccount').open),false);
  await b.eval(()=>document.getElementById('ownerPin').click());
  await b.eval(()=>{document.querySelector('#ownerFinder>summary').click();document.getElementById('ownerFinderInput').value='invoice';document.getElementById('ownerFinderInput').dispatchEvent(new Event('input',{bubbles:true}));});
  assert.equal(await b.eval(()=>document.querySelectorAll('#ownerFinderResults>a').length),1);await b.key('Escape');
  await b.eval(()=>{const f=document.getElementById('owner-form-createQuote');f.elements.total.value='123.000';f.elements.total.dispatchEvent(new Event('input',{bubbles:true}));document.querySelector('#ownerAccount>summary').click();document.querySelector('[data-sp-language-choice="ar"]').click();});await b.delay(100);
  assert.equal(await b.eval(()=>document.getElementById('owner-form-createQuote').elements.total.value),'123.000');
  assert.equal(await b.eval(()=>document.querySelector('[data-sp-language-choice="ar"]').getAttribute('aria-pressed')),'true');
  const preferencesClosedAndFocused=()=>!document.getElementById('ownerAccount').open
    && document.activeElement===document.querySelector('#ownerAccount > summary');
  assert.equal(await b.eval(preferencesClosedAndFocused),true);
  const reads=await b.eval(()=>window.__reads);await b.eval(()=>document.getElementById('ownerRefresh').click());await b.delay(80);assert.equal(await b.eval(()=>window.__reads),reads);
  await b.eval(()=>document.getElementById('owner-form-createQuote').querySelector('[type=reset]').click());
  await b.eval(()=>{window.__ownerMode='bad';document.getElementById('ownerRefresh').click();});await until(()=>!document.getElementById('ownerRetry').hidden);
  assert.equal(await b.eval(()=>document.getElementById('ownerContent').hidden),true);
  await b.eval(()=>{window.__ownerMode='good';document.getElementById('ownerRetry').click();});await until(()=>!document.getElementById('ownerContent').hidden);
  await b.eval(()=>{SafePermitI18n.setLanguage('en');const f=document.getElementById('owner-form-createQuote');Object.entries({companyId:'company-1',currency:'JOD',total:'123.000',sites:'1',users:'20',validUntil:'2099-01-01',scope:'QA agreed hosting and support scope'}).forEach(([k,v])=>f.elements[k].value=v);f.requestSubmit();});await b.delay(100);
  assert.equal(await b.eval(()=>document.getElementById('owner-form-createQuote').elements.total.getAttribute('aria-invalid')),'true');
  assert.equal(await b.eval(()=>document.getElementById('owner-form-createQuote').elements.total.value),'123.000');
  assert.equal(await b.eval(()=>document.getElementById('owner-form-createQuote').elements.total.disabled),false);
  await b.eval(()=>document.getElementById('owner-form-createQuote').reset());await b.eval(()=>{document.querySelector('#ownerAccount>summary').click();SafePermitTheme.setTheme('light');document.querySelector('[data-sp-theme-choice="dark"]').click();});
  assert.equal(await b.eval(preferencesClosedAndFocused),true);
  await until(()=>document.querySelector('[data-sp-theme-choice="dark"]').getAttribute('aria-pressed')==='true');await b.delay(400);await shot('complete-owner-quotes-desktop');
  await b.command('Emulation.setDeviceMetricsOverride',{width:390,height:844,deviceScaleFactor:1,mobile:false});await until(()=>document.getElementById('ownerSidebar').hidden);await b.eval(()=>{SafePermitI18n.setLanguage('ar');document.getElementById('ownerMenuOpen').click();});await b.delay(80);await shot('complete-owner-sidebar-mobile');
  assert.equal(await b.eval(()=>document.getElementById('ownerMain').inert),true);
  await b.eval(()=>{document.querySelector('#ownerAccount>summary').focus();document.getElementById('ownerAccount').open=true;});
  assert.equal(await b.eval(preferencesFit),true);
  await shot('complete-owner-preferences-mobile-ar');
  await b.key('Escape');
  await b.key('Escape');
  assert.equal(await b.eval(()=>document.getElementById('ownerMain').inert),false);
  assert.equal(await b.eval(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  await b.goto('/platform-owner/profile/');
  await until(()=>!document.getElementById('ownerContent').hidden);
  assert.match(await b.eval(()=>document.getElementById('ownerContent').textContent),/QA Owner/);
  assert.match(await b.eval(()=>document.getElementById('ownerContent').textContent),/owner@example\.test/);
  assert.equal(await b.eval(()=>window.__reads),0,'profile uses the session without loading commercial records');
  assert.equal(await b.eval(()=>document.querySelector('#ownerAccount a[aria-current=page]').href.endsWith('/profile/')),true);
  assert.equal(await b.eval(()=>document.documentElement.scrollWidth>innerWidth+1),false);
  await shot('complete-owner-profile-mobile-ar');
  await b.eval(()=>{
   const form=document.getElementById('owner-profile-displayName');
   form.elements.displayName.value='  Updated Owner  ';
   form.requestSubmit();
  });
  await until(()=>document.getElementById('ownerContent').textContent.includes('Updated Owner'));
  assert.equal(await b.eval(async()=> (await SafePermitOwnerAccess.getSession()).displayName),'Updated Owner');
  await b.eval(()=>{
   const form=document.getElementById('owner-profile-password');
   form.elements.currentPassword.value='QaWrong123';
   form.elements.newPassword.value='QaNewPassword123';
   form.elements.confirmPassword.value='QaMismatch123';
   form.requestSubmit();
  });
  assert.equal(await b.eval(()=>window.__passwordCalls),0);
  await b.eval(()=>{
   const form=document.getElementById('owner-profile-password');
   form.elements.confirmPassword.value='QaNewPassword123';
   form.elements.confirmPassword.dispatchEvent(new Event('input',{bubbles:true}));
   form.requestSubmit();
  });
  await until(()=>document.querySelector('#owner-profile-password-currentPassword').getAttribute('aria-invalid')==='true');
  await b.eval(()=>{
   const form=document.getElementById('owner-profile-password');
   form.elements.currentPassword.value='QaCurrent123';
   form.elements.currentPassword.dispatchEvent(new Event('input',{bubbles:true}));
   form.requestSubmit();
  });
  await until(()=>window.__passwordCalls===2 && [...document.querySelectorAll('#owner-profile-password input')].every(input=>!input.value));
  assert.equal(await b.eval(()=>JSON.stringify({...localStorage,...sessionStorage}).includes('QaNewPassword123')),false);
  assert.deepEqual(b.errors,[]);
 }finally{await b.close();}
});
