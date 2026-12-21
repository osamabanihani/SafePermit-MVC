(function(root){
 'use strict';const host=document.querySelector('[data-commercial-page]');if(!host)return;
 const repo=root.SafePermitCommercialRepository,ar=()=>document.documentElement.lang==='ar',say=(en,arabic)=>ar()?arabic:en;
 let billing=null,busy=false,lastFeedback=null,review=null;const keys={demo:crypto.randomUUID(),quotation:crypto.randomUUID(),renewal:crypto.randomUUID()};
 function translate(){const serverCopy=/(?:^|;\s*)safepermit_mode=server/.test(document.cookie || "");host.querySelectorAll('[data-commercial-en]').forEach(n=>n.textContent=ar()?(serverCopy&&n.dataset.commercialServerAr||n.dataset.commercialAr):(serverCopy&&n.dataset.commercialServerEn||n.dataset.commercialEn));summaries();if(billing)renderBilling();if(lastFeedback){const n=document.getElementById("commercialFeedback");n.textContent=say(lastFeedback[0],lastFeedback[1]);}}
 function feedback(en,arabic,error=false){const n=document.getElementById('commercialFeedback');if(!n)return;lastFeedback=[en,arabic];n.textContent=say(en,arabic);n.dataset.error=String(error);n.focus();}
 function error(e){const codes={PAYMENTS_NOT_CONFIGURED:['Online payment is not available right now. Pay by bank transfer and contact us.','الدفع الإلكتروني غير متاح حاليًا. ادفع بالحوالة البنكية وتواصل معنا.'],INVOICE_NOT_PAYABLE:['This invoice can no longer be paid online.','لم تعد هذه الفاتورة قابلة للدفع الإلكتروني.'],CURRENCY_NOT_SUPPORTED_ONLINE:['This invoice currency cannot be paid online. Pay by bank transfer.','عملة هذه الفاتورة لا تُدفع إلكترونيًا. ادفع بالحوالة البنكية.'],PAYMENT_PROVIDER_TIMEOUT:['The payment service took too long. Nothing was charged. Try again in a moment.','استغرقت خدمة الدفع وقتًا طويلًا. لم يُخصم أي مبلغ. حاول بعد قليل.'],PAYMENT_PROVIDER_ERROR:['The payment page could not be opened. Nothing was charged. Try again later.','تعذّر فتح صفحة الدفع. لم يُخصم أي مبلغ. حاول لاحقًا.'],ADMIN_REQUIRED:['Sign in as your company Admin to manage billing.','سجّل الدخول بحساب أدمن الشركة لإدارة الفوترة.'],BILLING_DETAILS_REQUIRED:['Save your company billing details first, then request a quotation.','احفظ بيانات فوترة شركتك أولًا، ثم اطلب عرض السعر.'],SUBSCRIPTION_REQUIRED:['No active agreement is available to renew. Request a quotation instead.','لا يوجد اتفاق فعّال للتجديد. اطلب عرض سعر أولًا.'],IDEMPOTENCY_CONFLICT:['This request was already sent with different details. Reload the page and try again.','أُرسل هذا الطلب سابقًا بتفاصيل مختلفة. أعد تحميل الصفحة وحاول مجددًا.']};const m=codes[e.code]||['Could not save. Your inputs are still here. Check browser storage or your connection and retry.','تعذّر الحفظ. مدخلاتك ما زالت موجودة. تحقّق من تخزين المتصفح أو الاتصال وحاول مجددًا.'];feedback(...m,true);}
 async function run(button,work){if(busy)return;busy=true;button.disabled=true;button.setAttribute('aria-busy','true');try{await work();}catch(e){error(e);}finally{busy=false;button.disabled=false;button.removeAttribute('aria-busy');}}
 function saved(result){if(!result||!['browser-only','server'].includes(result.delivery)||typeof result.id!=='string')throw Error('INVALID_RESPONSE');if(result.delivery==='browser-only')feedback('Saved in this browser only. It has not been sent and no payment was taken. Reference: '+result.id,'تم الحفظ في هذا المتصفح فقط. لم يُرسل الطلب ولم يُخصم مبلغ. المرجع: '+result.id);else feedback('Request received. Reference: '+result.id,'تم استلام الطلب. المرجع: '+result.id);}
 function formData(form){return Object.fromEntries(new FormData(form));}
 function formatMoney(minor,currency){if(!Number.isSafeInteger(minor)||minor<0)throw Error('INVALID_AMOUNT');const format=new Intl.NumberFormat(ar()?'ar-JO-u-nu-latn':'en',{style:'currency',currency,currencyDisplay:ar()?'code':'symbol'});return format.format(minor/(10**format.resolvedOptions().maximumFractionDigits)).replace(/[\u200e\u200f]/g,'');}
 const PLANS={'':['Not sure yet','لم نحدد بعد'],essential:['Essential','أساسية'],business:['Business','أعمال'],enterprise:['Enterprise','مؤسسات']};
 const planName=key=>say(...(PLANS[key]||PLANS['']));
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const byId=id=>document.getElementById(id),today=()=>new Date().toISOString().slice(0,10);
 const day=v=>new Intl.DateTimeFormat(ar()?'ar-JO-u-nu-latn':'en',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(v.length===10?v+'T00:00:00Z':v));
 const action=(text,label,cls,click)=>{const b=el('button',text,'sp-btn '+cls);b.type='button';if(label)b.setAttribute('aria-label',label);b.addEventListener('click',()=>click(b));return b;};
 // What the form is about to ask for, in words, before it is sent.
 function summaries(){
  const plan=byId('requestPlan');
  if(plan)byId('requestSummary').textContent=say('You are asking for a written quotation. Plan: '+planName(plan.value)+'. Annual agreement. Amount, currency, setup and training fees are set in the quotation. Nothing is charged now.','تطلبون عرض سعر مكتوبًا. الباقة: '+planName(plan.value)+'. اتفاق سنوي. يُحدَّد المبلغ والعملة ورسوم الإعداد والتدريب في عرض السعر. لا يُخصم أي مبلغ الآن.');
  const form=byId('demoRequestForm');
  if(form&&byId('summaryPlan')){byId('summaryPlan').textContent=planName(form.elements.plan.value);const sites=form.elements.sites.value,people=form.elements.people.value;byId('summaryScope').textContent=sites&&people?say('Sites: '+sites+' · Users: '+people,'المواقع: '+sites+' · المستخدمون: '+people):'—';}
 }
 function requestedPlan(select){const wanted=new URL(root.location.href).searchParams.get('plan');if(select&&wanted&&Object.hasOwn(PLANS,wanted))select.value=wanted;}
 // The order the company follows, with links to where each step happens. A tick means the server holds that record.
 function billingSteps(){
  const intro=host.querySelector('h1+p');if(!intro)return;
  let list=host.querySelector('.sp-commercial__flow');if(!list){list=document.createElement('ol');list.className='sp-commercial__flow';intro.after(list);}
  const sub=billing.subscription;
  const steps=[[!!(sub||(billing.requests||[]).length),'#requestPlan','Choose a plan','اختر الباقة'],[!!billing.profile,'#billingProfileForm','Company details','بيانات الشركة'],[!!(billing.invoices.length||(billing.quotes||[]).length),'#quoteList','Quotation and invoice','عرض السعر والفاتورة'],[billing.invoices.some(i=>i.status==='paid'),'#invoiceList','Payment','الدفع'],[sub?.status==='active','#agreementTitle','Confirmation and setup','التأكيد والتجهيز']];
  list.setAttribute('aria-label',say('How subscribing works','خطوات الاشتراك'));
  list.replaceChildren(...steps.map(([done,target,en,arText])=>{const li=el('li');li.dataset.done=String(done);const go=el('a',say(en,arText));go.href=target;li.append(go,el('span',done?say('Recorded','مسجَّل'):say('Not yet','لم يتم بعد')));return li;}));
 }
 // Each payment state is what the server has recorded; none of them is inferred from the browser coming back from a payment page.
 const PAYMENT={awaiting:['Issued · awaiting payment','صادرة · بانتظار الدفع'],'awaiting-confirmation':['Issued · waiting for the provider to confirm','صادرة · بانتظار تأكيد مزوّد الدفع'],'transfer-requested':['Issued · transfer requested, not yet recorded','صادرة · طُلبت الحوالة ولم تُسجَّل بعد'],'not-completed':['Issued · last online payment not completed','صادرة · لم تكتمل آخر محاولة دفع'],'under-review':['Issued · a payment needs review','صادرة · توجد دفعة تحتاج مراجعة'],paid:['Paid','مدفوعة']};
 function paymentText(row){const state=PAYMENT[row.paymentState]||(row.status==='paid'?PAYMENT.paid:PAYMENT.awaiting);return say(...state)+(row.overdue?say(' · overdue',' · متأخرة'):'')+(row.review&&row.status==='paid'?say(' · an extra payment is under review',' · توجد دفعة إضافية قيد المراجعة'):'');}
 const AGREEMENT={'pending-payment':['Awaiting payment record','بانتظار توثيق التحصيل'],'paid-awaiting-setup':['Paid · awaiting setup record','التحصيل موثّق · بانتظار توثيق التجهيز'],active:['Active agreement','اتفاق فعّال']};
 const SETUP={'pending-payment':['Starts after payment is confirmed','يبدأ بعد تأكيد الدفع'],'paid-awaiting-setup':['Waiting for company setup','بانتظار تجهيز الشركة'],active:['Company set up and recorded','تم تجهيز الشركة وتوثيقه']};
 function limit(included,used){if(included===undefined)return say('Set in your quotation','يُحدَّد في عرض السعر');if(used===undefined)return String(included);return say(included+' · '+used+' registered now'+(used>included?' (above the agreement)':''),included+' · المسجَّل الآن '+used+(used>included?' (أعلى من الاتفاق)':''));}
 function renderAgreement(){
  const sub=billing.subscription,ended=!!sub&&sub.renewalDate<=today(),set=(id,value)=>{byId(id).textContent=value;};
  const invoice=sub&&billing.invoices.find(i=>i.startDate===sub.startDate&&i.endDate===sub.renewalDate);
  set('subscriptionStatus',sub?(ended?say('Agreement period ended','انتهت مدة الاتفاق'):say(...(AGREEMENT[sub.status]||['Agreement available','يوجد اتفاق']))):say('No connected agreement','لا يوجد اتفاق مربوط'));
  set('subscriptionPayment',invoice?paymentText(invoice):say('No invoice yet','لا توجد فاتورة بعد'));
  set('subscriptionSetup',sub?say(...(SETUP[sub.status]||SETUP['pending-payment'])):say('Not started','لم يبدأ'));
  set('subscriptionSites',limit(sub?.includedSites,sub?billing.usage?.sites:undefined));
  set('subscriptionUsers',limit(sub?.includedUsers,sub?billing.usage?.users:undefined));
  set('subscriptionAmount',sub&&sub.totalMinor!==undefined?formatMoney(sub.totalMinor,sub.currency):say('Set in your quotation','يُحدَّد في عرض السعر'));
  set('subscriptionStart',sub?.startDate?day(sub.startDate):say('Not scheduled','غير محدد'));
  set('subscriptionRenewal',sub?day(sub.renewalDate):say('Not scheduled','غير محدد'));
  const scope=byId('subscriptionScope');scope.hidden=!sub?.scope;if(sub?.scope){const text=el('span',sub.scope,'sp-commercial__free');text.dir='auto';scope.replaceChildren(el('strong',say('Agreed scope','النطاق المتفق عليه')),text);}else scope.replaceChildren();
  set('subscriptionNote',sub?say('Limits come from your agreement. Exceeding one blocks nothing in the system; ask for a plan change.','الحدود من اتفاقك. تجاوزها لا يوقف أي شيء في النظام؛ اطلبوا تغيير الباقة.'):say('There is no subscription yet. Choose a plan, save your billing details and request a quotation. A request does not activate a subscription.','لا يوجد اشتراك بعد. اختاروا الباقة واحفظوا بيانات الفوترة ثم اطلبوا عرض سعر. الطلب لا يفعّل اشتراكًا.'));
  const notes=[];
  if(sub){const left=Math.round((Date.parse(sub.renewalDate)-Date.parse(today()))/86400000);
   if(billing.upcoming)notes.push(say('A next agreement starting '+day(billing.upcoming.startDate)+' is recorded.','اتفاق تالٍ يبدأ '+day(billing.upcoming.startDate)+' مسجَّل.'));
   else if(ended)notes.push(say('The agreement ended on '+day(sub.renewalDate)+'. No grace period is defined. Request a renewal; safety actions on existing work stay available.','انتهى الاتفاق في '+day(sub.renewalDate)+'. لا توجد فترة سماح معتمدة. اطلبوا التجديد؛ إجراءات السلامة للأعمال القائمة تبقى متاحة.'));
   else if(left<=30)notes.push(say('The agreement ends in '+left+' days. Nothing renews or is charged automatically.','ينتهي الاتفاق خلال '+left+' يومًا. لا يوجد تجديد أو خصم تلقائي.'));}
  const late=billing.invoices.filter(i=>i.overdue).map(i=>i.number);if(late.length)notes.push(say('Overdue invoice: '+late.join(', '),'فاتورة متأخرة: '+late.join('، ')));
  const alert=byId('renewalAlert');alert.hidden=!notes.length;alert.textContent=notes.join(' ');
  byId('requestRenewal').hidden=!sub||sub.status!=='active';
 }
 function dataTable(box,caption,heads,rows,empty){
  box.replaceChildren();if(!rows.length){box.append(el('p',empty,'sp-commercial__empty'));return;}
  const wrap=el('div',undefined,'sp-commercial__table'),table=el('table'),thead=el('thead'),tr=el('tr'),tbody=el('tbody');
  table.append(el('caption',caption));heads.forEach(label=>{const th=el('th',label);th.scope='col';tr.append(th);});thead.append(tr);
  rows.forEach(cells=>{const row=el('tr');cells.forEach((value,i)=>{const td=el('td');td.dataset.label=heads[i];if(value instanceof Node)td.append(value);else td.textContent=value;row.append(td);});tbody.append(row);});
  table.append(thead,tbody);wrap.append(table);box.append(wrap);
 }
 function scoped(head,scope){const box=el('div');box.append(el('span',head));if(scope){const more=el('details');const text=el('p',scope);text.dir='auto';more.append(el('summary',say('Scope','النطاق')),text);box.append(more);}return box;}
 function renderQuotes(){
  const quotes=billing.quotes||[];
  const states={sent:['Awaiting your written answer','بانتظار ردكم المكتوب'],accepted:['Accepted','مقبول'],declined:['Declined','مرفوض']};
  dataTable(byId('quoteList'),say('Quotations sent to your company','عروض الأسعار المرسلة لشركتكم'),[say('Date','التاريخ'),say('Sites and users','المواقع والمستخدمون'),say('Total','الإجمالي'),say('Valid until','صالح حتى'),say('Status','الحالة')],
   quotes.map(q=>[day(q.createdAt),scoped(say('Sites: '+q.sites+' · Users: '+q.users,'المواقع: '+q.sites+' · المستخدمون: '+q.users),q.scope),formatMoney(q.totalMinor,q.currency),day(q.validUntil),q.status==='sent'&&q.validUntil<today()?say('Expired','انتهت صلاحيته'):say(...(states[q.status]||['Unknown','غير معروفة']))]),
   say('No quotation yet. It appears here once SafePermit sends it.','لا يوجد عرض سعر بعد. يظهر هنا بعد إرساله من SafePermit.'));
 }
 async function reload(){const fresh=await repo.getBilling();if(!fresh||!Array.isArray(fresh.invoices))throw Error('INVALID_RESPONSE');billing=fresh;renderBilling();}
 async function checkPayment(row){await repo.refreshInvoice(row.id);await reload();const now=billing.invoices.find(i=>i.id===row.id);if(now)feedback('Invoice '+row.number+': '+PAYMENT[now.paymentState||'awaiting'][0],'الفاتورة '+row.number+': '+PAYMENT[now.paymentState||'awaiting'][1]);}
 function invoiceActions(row){
  const box=el('div',undefined,'sp-commercial__rowactions');
  if(row.canPayOnline){const pay=action(say('Pay online','ادفع إلكترونيًا'),say('Pay invoice '+row.number+' online','ادفع الفاتورة '+row.number+' إلكترونيًا'),'sp-btn--primary',()=>openReview(row));pay.dataset.payInvoice=row.id;box.append(pay);}
  if(row.paymentState==='awaiting-confirmation'){const check=action(say('Check status','تحقق من الحالة'),say('Check the payment status of invoice '+row.number,'تحقق من حالة دفع الفاتورة '+row.number),'sp-btn--secondary',b=>run(b,()=>checkPayment(row)));check.dataset.checkInvoice=row.id;box.append(check);}
  if(row.canPayCliq){const cq=action(say('Pay with CliQ (test)','ادفع عبر CliQ (تجريبي)'),say('Request a CliQ payment for invoice '+row.number,'اطلب دفع CliQ للفاتورة '+row.number),'sp-btn--secondary',b=>run(b,()=>startCliq(row)));cq.dataset.cliqInvoice=row.id;box.append(cq);}
  if(!box.childElementCount)box.textContent='—';
  return box;
 }
 function renderInvoices(){
  const rows=billing.invoices;
  dataTable(byId('invoiceList'),say('Issued company invoices','فواتير الشركة الصادرة'),[say('Invoice','الفاتورة'),say('Due date','الاستحقاق'),say('Amount','المبلغ'),say('Status','الحالة'),say('Payment','الدفع')],
   rows.map(row=>[row.number,day(row.dueDate),formatMoney(row.totalMinor,row.currency),paymentText(row),invoiceActions(row)]),
   say('No invoices yet. An invoice appears here once it is issued.','لا توجد فواتير بعد. ستظهر الفاتورة هنا عند إصدارها.'));
  byId('paymentHow').textContent=(billing.onlinePayments||rows.some(r=>r.canPayOnline)?say('Pay an issued invoice online with its button, or by bank transfer. ','ادفع الفاتورة الصادرة إلكترونيًا من زرها، أو بحوالة بنكية. '):say('Online card payment is not set up, so pay by bank transfer using the details SafePermit gives you. ','الدفع الإلكتروني بالبطاقة غير مهيأ، فادفع بحوالة بنكية حسب البيانات التي تزوّدكم بها SafePermit. '))+say('A transfer counts only after SafePermit checks and records it; a receipt alone does not mark an invoice paid.','تُحتسب الحوالة بعد أن تتحقق SafePermit منها وتسجلها فقط؛ الإيصال وحده لا يجعل الفاتورة مدفوعة.');
  dataTable(byId('paymentList'),say('Recorded payments','الدفعات المسجَّلة'),[say('Invoice','الفاتورة'),say('Payment date','تاريخ الدفع'),say('Amount','المبلغ'),say('Method','الطريقة'),say('Reference','المرجع')],
   rows.filter(r=>r.payment).map(r=>{const ref=el('bdi',r.payment.reference);return [r.number,day(r.payment.paidDate),formatMoney(r.totalMinor,r.currency),r.payment.method==='online-card'?say('Online card, confirmed by the provider','بطاقة إلكترونيًا بتأكيد المزوّد'):say('Bank transfer, recorded by SafePermit','حوالة بنكية سجلتها SafePermit'),ref];}),
   say('No payments recorded yet.','لا توجد دفعات مسجَّلة بعد.'));
 }
 function renderRequests(){
  byId('requestList').replaceChildren(...(billing.requests||[]).map(r=>el('li',(r.kind==='renewal'?say('Renewal request','طلب تجديد'):say('Quotation request','طلب عرض سعر'))+(r.plan?' · '+planName(r.plan):'')+' · '+day(r.createdAt)+say(' · received, reference ',' · تم استلامه، المرجع ')+r.id)));
 }
 /* The amount, term and scope are shown once more before any payment page is opened. */
 function closeReview(focus){const panel=byId('paymentReview');if(!panel)return;const id=review?.id;panel.remove();review=null;if(focus&&id)host.querySelector('[data-pay-invoice="'+CSS.escape(id)+'"]')?.focus();}
 function openReview(row){
  closeReview(false);review=row;
  const panel=el('section',undefined,'sp-commercial__embedded');panel.id='paymentReview';panel.setAttribute('aria-labelledby','paymentReviewTitle');
  const title=el('h2',say('Check before you pay','تأكد قبل الدفع'));title.id='paymentReviewTitle';title.tabIndex=-1;
  const list=el('dl',undefined,'sp-commercial__summary');
  [[say('Invoice','الفاتورة'),row.number],[say('Amount due now','المبلغ المستحق الآن'),formatMoney(row.totalMinor,row.currency)],[say('Agreement term','مدة الاتفاق'),row.startDate?day(row.startDate)+' – '+day(row.endDate):'—'],[say('Sites and users','المواقع والمستخدمون'),row.sites?say('Sites: '+row.sites+' · Users: '+row.users,'المواقع: '+row.sites+' · المستخدمون: '+row.users):'—'],[say('Fees and scope','الرسوم والنطاق'),row.scope||'—']].forEach(([k,v])=>{const cell=el('div'),value=el('dd'),text=el('bdi',v);value.append(text);cell.append(el('dt',k),value);list.append(cell);});
  const note=el('p',say('You will enter card details on the payment provider’s page, never here. The invoice becomes paid only when the provider confirms it. Paying does not set up or activate your company or any permit.','تُدخل بيانات البطاقة في صفحة مزوّد الدفع وليس هنا. تصبح الفاتورة مدفوعة فقط عند تأكيد المزوّد. الدفع لا يجهّز شركتكم ولا يفعّلها ولا يفعّل أي تصريح.'));
  panel.append(title,list,note);
  if(row.paymentState==='awaiting-confirmation')panel.append(el('p',say('A payment page was opened for this invoice recently. Check its status first so you do not pay twice.','فُتحت صفحة دفع لهذه الفاتورة مؤخرًا. تحقق من حالتها أولًا حتى لا تدفع مرتين.'),'sp-commercial__alert'));
  const actions=el('div',undefined,'sp-commercial__actions');
  const go=action(say('Continue to secure payment','تابع إلى الدفع الآمن'),null,'sp-btn--primary',b=>run(b,()=>startPayment(row)));go.id='confirmPayment';
  const back=action(say('Back','رجوع'),null,'sp-btn--secondary',()=>closeReview(true));back.id='cancelPayment';
  actions.append(go,back);panel.append(actions);
  panel.addEventListener('keydown',e=>{if(e.key==='Escape')closeReview(true);});
  byId('invoiceList').closest('section').after(panel);panel.scrollIntoView({block:'start'});title.focus({preventScroll:true});
 }
 async function startPayment(row){
  const started=await repo.startCheckout(row.id);
  if(started&&typeof started.clientSecret==='string'){closeReview(false);await openEmbeddedPayment(started,row);return;}
  if(!started||typeof started.url!=='string'||!/^(https:\/\/|http:\/\/(127\.0\.0\.1|localhost)[:\/])/.test(started.url))throw Error('INVALID_RESPONSE');
  feedback('Opening the secure payment page. Your card details are entered there, never on this site.','جارٍ فتح صفحة الدفع الآمنة. تُدخل بيانات البطاقة هناك وليس في هذا الموقع.');root.location.assign(started.url);
 }
 function renderBilling(){
  billingSteps();renderAgreement();renderRequests();renderQuotes();renderInvoices();
  if(review){const row=billing.invoices.find(i=>i.id===review.id);if(row?.canPayOnline)openReview(row);else closeReview(false);}
 }
  /* The card form is the payment provider's own iframe mounted in this page: card numbers are typed there and never reach this site. */
 let embeddedCheckout=null;
 function loadPaymentScript(){
  if(root.Stripe)return Promise.resolve(root.Stripe);
  return new Promise((resolve,reject)=>{const tag=document.createElement('script');tag.src='https://js.stripe.com/v3/';tag.async=true;tag.onload=()=>root.Stripe?resolve(root.Stripe):reject(Error('PAYMENT_SCRIPT'));tag.onerror=()=>reject(Error('PAYMENT_SCRIPT'));document.head.append(tag);});
 }
 async function closeEmbeddedPayment(){
  const panel=document.getElementById('embeddedPayment');
  if(embeddedCheckout){try{await embeddedCheckout.destroy();}catch(_){}embeddedCheckout=null;}
  if(panel)panel.hidden=true;
 }
 async function openEmbeddedPayment(started,row){
  if(!/^pk_(test|live)_[A-Za-z0-9]+$/.test(started.publishableKey||'')||!/^cs_(test|live)_[A-Za-z0-9_]+$/.test(started.clientSecret))throw Error('INVALID_RESPONSE');
  await closeEmbeddedPayment();
  let panel=document.getElementById('embeddedPayment');
  if(!panel){
   panel=document.createElement('section');panel.id='embeddedPayment';panel.className='sp-commercial__embedded';panel.setAttribute('aria-labelledby','embeddedPaymentTitle');
   const title=document.createElement('h2');title.id='embeddedPaymentTitle';title.tabIndex=-1;
   const note=document.createElement('p');note.id='embeddedPaymentNote';
   const form=document.createElement('div');form.id='embeddedPaymentForm';
   const cancel=document.createElement('button');cancel.type='button';cancel.id='embeddedPaymentCancel';cancel.className='sp-btn sp-btn--secondary';
   cancel.addEventListener('click',async()=>{await closeEmbeddedPayment();feedback('Payment cancelled. Nothing was charged.','أُلغيت عملية الدفع. لم يُخصم أي مبلغ.');});
   panel.append(title,note,form,cancel);
   document.getElementById('invoiceList').closest('section').after(panel);
  }
  panel.querySelector('h2').textContent=say('Pay invoice ','ادفع الفاتورة ')+row.number;
  panel.querySelector('#embeddedPaymentNote').textContent=say('Enter your card below. The card form belongs to the payment provider, so your card number never reaches SafePermit. The invoice is marked paid only after the provider confirms it.','أدخل بيانات بطاقتك أدناه. نموذج البطاقة تابع لمزوّد الدفع، فلا يصل رقم بطاقتك إلى SafePermit. تُعلَّم الفاتورة مدفوعة بعد تأكيد المزوّد فقط.');
  panel.querySelector('#embeddedPaymentCancel').textContent=say('Cancel payment','إلغاء الدفع');
  panel.hidden=false;panel.scrollIntoView({block:'start'});panel.querySelector('h2').focus({preventScroll:true});
  const Stripe=await loadPaymentScript();
  embeddedCheckout=await Stripe(started.publishableKey).initEmbeddedCheckout({fetchClientSecret:async()=>started.clientSecret});
  embeddedCheckout.mount('#embeddedPaymentForm');
 }
  /* CliQ (JoPACC sandbox): sending the request pays nothing. The invoice becomes Paid only when the platform owner records the transfer. */
 async function startCliq(row){
  const started=await repo.startCliq(row.id);
  if(!started||typeof started.messageId!=='string'||typeof started.reference!=='string')throw Error('INVALID_RESPONSE');
  let panel=document.getElementById('cliqResult');
  if(!panel){panel=document.createElement('section');panel.id='cliqResult';panel.className='sp-commercial__embedded';panel.setAttribute('aria-labelledby','cliqResultTitle');
   const title=document.createElement('h2');title.id='cliqResultTitle';title.tabIndex=-1;const info=document.createElement('p');info.id='cliqResultInfo';const state=document.createElement('p');state.id='cliqResultState';state.setAttribute('role','status');
   const check=document.createElement('button');check.type='button';check.id='cliqCheck';check.className='sp-btn sp-btn--secondary';
   panel.append(title,info,state,check);document.getElementById('invoiceList').closest('section').after(panel);}
  panel.querySelector('h2').textContent=say('CliQ payment request sent (test)','أُرسل طلب دفع CliQ (تجريبي)');
  panel.querySelector('#cliqResultInfo').textContent=say('Invoice '+row.number+' · '+started.amount+' '+started.currency+' · Reference '+started.reference+'. Sending this request does not pay the invoice. It is marked Paid only after the platform owner records that the transfer arrived.','الفاتورة '+row.number+' · '+started.amount+' '+started.currency+' · المرجع '+started.reference+'. إرسال هذا الطلب لا يدفع الفاتورة. تُعلَّم مدفوعة فقط بعد أن يسجّل مالك المنصة وصول التحويل.');
  panel.querySelector('#cliqResultState').textContent=say('Request status: ','حالة الطلب: ')+started.status;
  const check=panel.querySelector('#cliqCheck');check.textContent=say('Check request status','تحديث حالة الطلب');
  check.onclick=()=>run(check,async()=>{const s=await repo.cliqStatus(row.id,started.messageId);if(!s||typeof s.status!=='string')throw Error('INVALID_RESPONSE');panel.querySelector('#cliqResultState').textContent=say('Request status: ','حالة الطلب: ')+s.status+say(' (this is not a confirmation that money arrived)',' (هذا لا يعني أن المبلغ وصل)');});
  panel.hidden=false;panel.scrollIntoView({block:'start'});panel.querySelector('h2').focus({preventScroll:true});
  feedback('CliQ request sent. Nothing is paid until the transfer is recorded.','أُرسل طلب CliQ. لا يُعتبر شيء مدفوعًا حتى يُسجَّل التحويل.');
 }
 async function init(){
  if(!repo)return;
  translate();document.addEventListener('safepermit:languagechange',translate);
  
  const form=document.getElementById('demoRequestForm');
  if(form){requestedPlan(form.elements.plan);summaries();form.addEventListener('input',summaries);form.addEventListener('change',summaries);
   form.addEventListener('submit',e=>{e.preventDefault();if(!form.reportValidity())return;run(form.querySelector('[type=submit]'),async()=>{const data=formData(form);data.consent=form.elements.consent.checked;const result=await repo.submitDemo(data,keys.demo);saved(result);form.hidden=true;document.getElementById('newRequest').hidden=false;});});document.getElementById('newRequest').addEventListener('click',e=>{form.reset();form.hidden=false;e.currentTarget.hidden=true;keys.demo=crypto.randomUUID();document.getElementById('commercialFeedback').textContent='';lastFeedback=null;summaries();form.elements.company.focus();});}
  const profile=document.getElementById('billingProfileForm');if(profile){
   const plan=byId('requestPlan'),broken=byId('billingLoadError');requestedPlan(plan);summaries();
   // A different plan is a different request: it must not replay the earlier one.
   plan.addEventListener('change',()=>{keys.quotation=crypto.randomUUID();keys.renewal=crypto.randomUUID();summaries();});
   const controls=()=>[...host.querySelectorAll('button,input,select')].filter(n=>n.id!=='billingRetry');
   const load=async()=>{
    controls().forEach(n=>n.disabled=true);const records=show=>host.querySelectorAll('section,.sp-commercial__flow').forEach(n=>{if(n.id!=='billingLoadError')n.hidden=!show;});
    try{
     billing=await repo.getBilling();if(!billing||!Array.isArray(billing.invoices))throw Error('INVALID_RESPONSE');
     const back=new URL(root.location.href).searchParams.get('payment');
     if(back==='return'&&repo.refreshInvoice){const waiting=billing.invoices.filter(i=>i.status==='issued'&&i.canPayOnline);if(waiting.length){await Promise.all(waiting.map(i=>repo.refreshInvoice(i.id).catch(()=>null)));const fresh=await repo.getBilling();if(fresh&&Array.isArray(fresh.invoices))billing=fresh;}}
     broken.hidden=true;records(true);controls().forEach(n=>n.disabled=false);
     if(billing.profile)for(const [name,value]of Object.entries(billing.profile))if(profile.elements[name])profile.elements[name].value=value;
     renderBilling();
     if(back==='return')feedback('Thank you. The invoice shows as paid only after the payment provider confirms the payment. Refresh in a moment.','شكرًا لك. تظهر الفاتورة مدفوعة بعد أن يؤكد مزود الدفع العملية فقط. حدّث الصفحة بعد لحظات.');else if(back==='cancelled')feedback('Payment cancelled. Nothing was charged.','أُلغي الدفع. لم يُخصم أي مبلغ.');
    }catch(e){billing=null;broken.hidden=false;records(false);if(e.code==='ADMIN_REQUIRED')error(e);}
   };
   byId('billingRetry').addEventListener('click',e=>run(e.currentTarget,async()=>{lastFeedback=null;byId('commercialFeedback').textContent='';await load();}));
   profile.addEventListener('submit',e=>{e.preventDefault();if(!profile.reportValidity())return;run(profile.querySelector('[type=submit]'),async()=>{await repo.saveBillingProfile(formData(profile));keys.quotation=crypto.randomUUID();feedback('Billing details saved.','تم حفظ بيانات الفوترة.');reload().catch(()=>{});});});
   [['requestQuotation','quotation'],['requestRenewal','renewal']].forEach(([id,kind])=>{const button=document.getElementById(id);button.addEventListener('click',()=>run(button,async()=>{const result=await repo.requestInvoice({kind,plan:plan.value},keys[kind]);saved(result);reload().catch(()=>{});}));});
   await load();return;
  }
  host.querySelectorAll('[type=submit]').forEach(n=>n.disabled=false);
 }
 init().catch(error);
})(window);
