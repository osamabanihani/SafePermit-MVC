const {test}=require('node:test'),assert=require('node:assert/strict');
const {model,defaultCurrency}=require('../src/SafePermit.Web/wwwroot/platform-owner/owner-dashboard.js');
const empty=()=>({requests:[],quotes:[],payments:[],subscriptions:[],invoices:[],leadEvents:[]});
test('Owner reporting uses UTC payment dates, exact minor units and separate currencies without mutating records',()=>{
 const d=empty();d.payments=[{currency:'JOD',totalMinor:123456,paidDate:'2026-11-04'},{currency:'USD',totalMinor:50000,paidDate:'2026-11-04'},{currency:'JOD',totalMinor:1000,paidDate:'2026-10-06'},{currency:'JOD',totalMinor:2000,paidDate:'2026-10-05'},{currency:'JOD',totalMinor:9999,paidDate:'2026-11-05'}];
 d.requests=[{id:'a',createdAt:'2026-10-06T00:00:00Z'},{id:'b',createdAt:'2026-10-05T23:59:59Z'}];
 const before=JSON.stringify(d),m=model(d,{now:new Date('2026-11-04T23:00:00Z'),days:30,currency:'JOD'});
 assert.equal(m.start,'2026-10-06');assert.equal(m.total,124456);assert.equal(m.prior,2000);assert.equal(m.requestCount,1);assert.equal(m.buckets.reduce((n,b)=>n+b.payments,0),m.total);
 assert.equal(model(d,{now:new Date('2026-11-04'),currency:'USD'}).total,50000);assert.equal(JSON.stringify(d),before);
});
test('Empty reporting has zero counts, no invented comparison or radar values; queues use current status rather than reporting period',()=>{
 const d=empty(),now=new Date('2026-11-04');let m=model(d,{now});assert.equal(m.change,null);assert.deepEqual(m.months,Array(12).fill(0));assert.deepEqual(m.queue,[0,0,0,0,0]);
 d.requests=[{id:'r',createdAt:'2020-01-01T00:00:00Z'}];d.leadEvents=[{requestId:'r',status:'closed',at:'2026-11-02T00:00:00Z'},{requestId:'r',status:'contacted',at:'2026-11-01T00:00:00Z'}];
 d.quotes=[{status:'draft',createdAt:'2020-01-01T00:00:00Z'}];d.invoices=[{status:'issued'}];d.subscriptions=[{status:'active',endDate:'2026-12-04'},{status:'active',endDate:'2026-12-05'},{status:'paid-awaiting-setup',endDate:'2027-01-01'}];
 m=model(d,{now,days:30,year:2026});assert.deepEqual(m.queue,[0,1,1,1,1]);assert.equal(m.quoteCount,0);assert.equal(m.months[11],2);assert.equal(model(d,{now,year:2027}).months[0],1);
});
test('Currency precision comes from Intl, comparison dates are explicit and an empty baseline is never a percentage',()=>{
 const {digits}=require('../src/SafePermit.Web/wwwroot/platform-owner/owner-dashboard.js');
 assert.equal(digits('JOD'),3);assert.equal(digits('USD'),2);
 const d=empty();d.payments=[{currency:'JOD',totalMinor:1,paidDate:'2026-11-04'},{currency:'JOD',totalMinor:3,paidDate:'2026-10-10'}];
 const m=model(d,{now:new Date('2026-11-04T10:00:00Z'),days:30,currency:'JOD'});
 assert.equal(m.minorDigits,3);assert.equal(m.previousStart,'2026-09-06');assert.equal(m.previousEnd,'2026-10-05');assert.equal(m.end,'2026-11-04');assert.equal(m.soon,'2026-12-04');
 assert.equal(m.change,null);assert.equal(m.priorCount,0);
 const usd=model(d,{now:new Date('2026-11-04'),currency:'USD'});assert.equal(usd.total,0);assert.equal(usd.paymentCount,0);
});
test('until a currency is chosen the dashboard follows the money, then the invoices, then JOD',()=>{
 const row=(currency,key,at)=>({currency,[key]:at});
 assert.equal(defaultCurrency({payments:[],invoices:[]}),'JOD');
 assert.equal(defaultCurrency({payments:[],invoices:[row('USD','issuedAt','2026-11-04T08:00:00Z')]}),'USD');
 assert.equal(defaultCurrency({payments:[row('JOD','paidDate','2026-10-01'),row('USD','paidDate','2026-11-04')],invoices:[row('JOD','issuedAt','2026-11-05T08:00:00Z')]}),'USD');
});
