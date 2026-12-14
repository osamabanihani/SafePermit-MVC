const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path');
const {launch}=require('./helpers/browser.cjs');
test('Owner dashboard motion is interruptible, exact when settled, focus-safe and instant under reduced motion',{timeout:65000},async()=>{
 const b=await launch(path.resolve(__dirname,'../src/SafePermit.Web/wwwroot'));
 const today=new Date().toISOString().slice(0,10),at=today+'T00:00:00Z',end=(Number(today.slice(0,4))+1)+'-12-01';
 const data={requests:[],companies:[{id:'c1',requestId:'r1',name:'QA',email:'qa@example.test',billingKey:null,createdAt:at}],quotes:[],subscriptions:[],invoices:[],payments:[],leadEvents:[],audit:[]};
 data.requests.push({id:'r1',owner:'public',kind:'demo',createdAt:at,payload:{company:'QA',name:'T',email:'qa@example.test',phone:'',needs:'QA',sites:1,people:2,consent:true}});
 ['JOD','USD'].forEach((currency,i)=>{const id=String(i),totalMinor=i?12345:199000;data.quotes.push({id:'q'+id,companyId:'c1',status:'accepted',evidence:'QA recorded acceptance',totalMinor,currency,sites:1,users:2,validUntil:'2099-01-01',scope:'QA hosting scope',createdAt:at});data.subscriptions.push({id:'s'+id,companyId:'c1',quoteId:'q'+id,startDate:today,endDate:end,status:'paid-awaiting-setup',createdAt:at});data.invoices.push({id:'i'+id,number:'M-'+id,companyId:'c1',quoteId:'q'+id,subscriptionId:'s'+id,totalMinor,currency,status:'paid',dueDate:today,issuedAt:at});data.payments.push({id:'p'+id,companyId:'c1',invoiceId:'i'+id,totalMinor,currency,method:'bank-transfer',reference:'MOTION-'+id,note:'QA transfer evidence',paidDate:today,recordedAt:at});});
 const total=()=>b.eval(()=>document.querySelector('[data-collection-total]').textContent);
 try{
  await b.command('Page.addScriptToEvaluateOnNewDocument',{source:`window.SafePermitOwnerAccess={mode:'fixture',async getSession(){return {scope:'platform-owner'};},async signOut(){}};window.SafePermitOwnerRepository={mode:'fixture',async snapshot(){return ${JSON.stringify(data)};}};`});
  await b.command('Emulation.setDeviceMetricsOverride',{width:1440,height:1000,deviceScaleFactor:1,mobile:false});await b.goto('/platform-owner/dashboard/');
  for(let i=0;i<100&&!(await b.eval(()=>!!document.querySelector('[data-collection-total]')));i++)await b.delay(40);
  await b.delay(1300);
  assert.equal(await b.eval(()=>document.querySelector('.sp-owner-dash').classList.contains('is-entering')),true);
  // hammer the filters while animations run
  await b.eval(async()=>{const c=document.querySelector('[data-focus=currency]');c.focus();for(let i=0;i<12;i++){const s=document.querySelector('[data-focus=currency]'),p=document.querySelector('[data-focus=period]');s.value=i%2?'JOD':'USD';s.dispatchEvent(new Event('change'));await new Promise(r=>setTimeout(r,25));p.value=['30','90','365'][i%3];p.dispatchEvent(new Event('change'));await new Promise(r=>setTimeout(r,25));}const s=document.querySelector('[data-focus=currency]');s.value='JOD';s.dispatchEvent(new Event('change'));});
  assert.equal(await b.eval(()=>document.querySelectorAll('.sp-owner-dash').length),1);assert.equal(await b.eval(()=>document.querySelectorAll('.sp-owner-dash__card').length),4);
  assert.equal(await b.eval(()=>document.activeElement.dataset.focus),'currency');
  await b.delay(1000);
  const exact=await b.eval(()=>{const n=document.querySelector('[data-collection-total]');return [n.dataset.collectionTotal,n.textContent];});
  assert.equal(exact[0],'199000');assert.match(exact[1],/199\.000/);
  assert.equal(await b.eval(()=>document.querySelector('.sp-owner-dash__stats strong').textContent),'1');
  assert.equal(await b.eval(()=>document.getElementById('ownerContent').style.minHeight===''),true);
  // reduced motion: final value immediately, no animation names
  await b.command('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await b.eval(()=>{const s=document.querySelector('[data-focus=currency]');s.value='USD';s.dispatchEvent(new Event('change'));});
  assert.match(await total(),/123\.45/);
  assert.equal(await b.eval(()=>document.querySelector('.sp-owner-dash').classList.contains('is-updating')),false);
  assert.equal(await b.eval(()=>getComputedStyle(document.querySelector('.sp-owner-dash__chart')).animationName),'none');
  assert.deepEqual(b.errors,[]);
 }finally{await b.close();}
});
