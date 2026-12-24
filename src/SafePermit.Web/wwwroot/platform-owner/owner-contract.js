/* Validated, whitelisted view models shared by local and future server repositories. */
(function(root){
 'use strict';
 const invalid=()=>{throw Object.assign(Error('INVALID_RESPONSE'),{code:'INVALID_RESPONSE'});};
 const object=v=>v&&typeof v==='object'&&!Array.isArray(v)?v:invalid();
 const str=(v,max=500,min=1)=>typeof v==='string'&&v.length>=min&&v.length<=max?v:invalid();
 const integer=(v,max=1000000000000)=>Number.isSafeInteger(v)&&v>0&&v<=max?v:invalid();
 const choice=(v,values)=>values.includes(v)?v:invalid();
 function date(v){str(v,10,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v+'T00:00:00Z'))||new Date(v+'T00:00:00Z').toISOString().slice(0,10)!==v)invalid();return v;}
 const time=v=>{str(v,50);if(!Number.isFinite(Date.parse(v)))invalid();return v;};
 const id=v=>str(v,100),currency=v=>choice(v,['JOD','USD']);
 function rows(d,name,map){if(!Array.isArray(d[name]))invalid();const list=d[name].map(v=>map(object(v)));if(new Set(list.map(r=>r.id)).size!==list.length)invalid();return list;}
 function normalize(input){const d=object(input),out={};
  out.requests=rows(d,'requests',r=>{const p=object(r.payload),kind=choice(r.kind,['demo','quotation','renewal']);let payload;
   if(kind==='demo')payload={company:str(p.company,120),name:str(p.name,80),email:str(p.email,100),phone:str(p.phone||'',30,0),needs:str(p.needs||'',1200,0),sites:integer(p.sites,10000),people:integer(p.people,100000),consent:p.consent===true?true:invalid()};
   else {const q=object(p.profile);payload={profile:{legalName:str(q.legalName,120),billingEmail:str(q.billingEmail,100),address:str(q.address||'',300,0)},plan:choice(p.plan||'',['','essential','business','enterprise'])};}
   return {id:id(r.id),owner:str(r.owner,300),kind,payload,createdAt:time(r.createdAt)};
  });
  out.companies=rows(d,'companies',r=>({id:id(r.id),requestId:id(r.requestId),name:str(r.name,120),email:str(r.email,100),billingKey:r.billingKey===null?null:str(r.billingKey,300),createdAt:time(r.createdAt)}));
  out.quotes=rows(d,'quotes',r=>({id:id(r.id),companyId:id(r.companyId),status:choice(r.status,['draft','sent','accepted','declined']),totalMinor:integer(r.totalMinor),currency:currency(r.currency),sites:integer(r.sites,10000),users:integer(r.users,100000),validUntil:date(r.validUntil),scope:str(r.scope,1200,10),createdAt:time(r.createdAt),...(r.evidence!==undefined?{evidence:str(r.evidence,500,10)}:{}),...(r.updatedAt?{updatedAt:time(r.updatedAt)}:{})}));
  out.subscriptions=rows(d,'subscriptions',r=>({id:id(r.id),companyId:id(r.companyId),quoteId:id(r.quoteId),startDate:date(r.startDate),endDate:date(r.endDate),status:choice(r.status,['pending-payment','paid-awaiting-setup','active']),createdAt:time(r.createdAt),...(r.setupEvidence?{setupEvidence:str(r.setupEvidence,500,10)}:{}),...(r.setupRecordedAt?{setupRecordedAt:time(r.setupRecordedAt)}:{})}));
  out.invoices=rows(d,'invoices',r=>({id:id(r.id),number:str(r.number,100),companyId:id(r.companyId),quoteId:id(r.quoteId),subscriptionId:id(r.subscriptionId),totalMinor:integer(r.totalMinor),currency:currency(r.currency),status:choice(r.status,['issued','paid']),dueDate:date(r.dueDate),issuedAt:time(r.issuedAt)}));
  out.payments=rows(d,'payments',r=>({id:id(r.id),invoiceId:id(r.invoiceId),companyId:id(r.companyId),totalMinor:integer(r.totalMinor),currency:currency(r.currency),method:choice(r.method,['bank-transfer','online-card','online-paypal']),reference:str(r.reference,100,5),note:str(r.note,500,10),paidDate:date(r.paidDate),recordedAt:time(r.recordedAt)}));
  out.leadEvents=rows(d,'leadEvents',r=>({id:id(r.id),requestId:id(r.requestId),status:choice(r.status,['contacted','demo-done','closed']),note:str(r.note,500,10),at:time(r.at)}));
  out.audit=rows(d,'audit',r=>({id:id(r.id),type:str(r.type,100),entityId:id(r.entityId),note:str(r.note,1200,0),actor:str(r.actor,200),at:time(r.at)}));
  const company=id=>out.companies.find(c=>c.id===id),quote=id=>out.quotes.find(q=>q.id===id),sub=id=>out.subscriptions.find(s=>s.id===id);
  if(out.companies.some(c=>!out.requests.some(r=>r.id===c.requestId))||out.leadEvents.some(e=>!out.requests.some(r=>r.id===e.requestId)))invalid();
  const bound=out.companies.map(c=>c.billingKey).filter(Boolean);if(new Set(bound).size!==bound.length)invalid();
  if(out.quotes.some(q=>!company(q.companyId)||(q.status!=='draft'&&!q.evidence)))invalid();
  if(out.subscriptions.some(s=>!company(s.companyId)||quote(s.quoteId)?.companyId!==s.companyId||quote(s.quoteId)?.status!=='accepted'||s.endDate<=s.startDate||(s.status==='active'&&!s.setupEvidence)))invalid();
  if(out.invoices.some(i=>sub(i.subscriptionId)?.companyId!==i.companyId||sub(i.subscriptionId)?.quoteId!==i.quoteId||quote(i.quoteId)?.companyId!==i.companyId||quote(i.quoteId)?.totalMinor!==i.totalMinor||quote(i.quoteId)?.currency!==i.currency))invalid();
  if(out.payments.some(p=>!out.invoices.some(i=>i.id===p.invoiceId&&i.companyId===p.companyId&&i.totalMinor===p.totalMinor&&i.currency===p.currency)))invalid();
  if(out.invoices.some(i=>(i.status==='paid')!==out.payments.some(p=>p.invoiceId===i.id)))invalid();
  if(out.subscriptions.some(s=>s.status!=='pending-payment'&&!out.invoices.some(i=>i.subscriptionId===s.id&&i.status==='paid')))invalid();
  for(const [group,key]of [['subscriptions','quoteId'],['invoices','subscriptionId'],['invoices','number'],['payments','invoiceId']])if(new Set(out[group].map(r=>r[key])).size!==out[group].length)invalid();
  if(new Set(out.payments.map(p=>p.reference.toLowerCase())).size!==out.payments.length)invalid();
  return out;
 }
 root.SafePermitOwnerContract=Object.freeze({normalize});
})(window);
