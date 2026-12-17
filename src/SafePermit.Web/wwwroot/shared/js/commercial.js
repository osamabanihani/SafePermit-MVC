(function(root){
 'use strict';const host=document.querySelector('[data-commercial-page]');if(!host)return;
 const repo=root.SafePermitCommercialRepository,ar=()=>document.documentElement.lang==='ar',say=(en,arabic)=>ar()?arabic:en;
 let billing=null,busy=false,lastFeedback=null;const keys={demo:crypto.randomUUID(),quotation:crypto.randomUUID(),renewal:crypto.randomUUID()};
 function translate(){const serverCopy=/(?:^|;\s*)safepermit_mode=server/.test(document.cookie || "");host.querySelectorAll('[data-commercial-en]').forEach(n=>n.textContent=ar()?(serverCopy&&n.dataset.commercialServerAr||n.dataset.commercialAr):(serverCopy&&n.dataset.commercialServerEn||n.dataset.commercialEn));if(billing)renderBilling();if(lastFeedback){const n=document.getElementById("commercialFeedback");n.textContent=say(lastFeedback[0],lastFeedback[1]);}}
 function feedback(en,arabic,error=false){const n=document.getElementById('commercialFeedback');if(!n)return;lastFeedback=[en,arabic];n.textContent=say(en,arabic);n.dataset.error=String(error);n.focus();}
 function error(e){const codes={PAYMENTS_NOT_CONFIGURED:['Online payment is not available right now. Pay by bank transfer and contact us.','الدفع الإلكتروني غير متاح حاليًا. ادفع بالحوالة البنكية وتواصل معنا.'],INVOICE_NOT_PAYABLE:['This invoice can no longer be paid online.','لم تعد هذه الفاتورة قابلة للدفع الإلكتروني.'],CURRENCY_NOT_SUPPORTED_ONLINE:['This invoice currency cannot be paid online. Pay by bank transfer.','عملة هذه الفاتورة لا تُدفع إلكترونيًا. ادفع بالحوالة البنكية.'],PAYMENT_PROVIDER_TIMEOUT:['The payment service took too long. Nothing was charged. Try again in a moment.','استغرقت خدمة الدفع وقتًا طويلًا. لم يُخصم أي مبلغ. حاول بعد قليل.'],PAYMENT_PROVIDER_ERROR:['The payment page could not be opened. Nothing was charged. Try again later.','تعذّر فتح صفحة الدفع. لم يُخصم أي مبلغ. حاول لاحقًا.'],ADMIN_REQUIRED:['Sign in as your company Admin to manage billing.','سجّل الدخول بحساب أدمن الشركة لإدارة الفوترة.'],BILLING_DETAILS_REQUIRED:['Save your company billing details first, then request a quotation.','احفظ بيانات فوترة شركتك أولًا، ثم اطلب عرض السعر.'],SUBSCRIPTION_REQUIRED:['No active agreement is available to renew. Request a quotation instead.','لا يوجد اتفاق فعّال للتجديد. اطلب عرض سعر أولًا.']};const m=codes[e.code]||['Could not save. Your inputs are still here. Check browser storage or your connection and retry.','تعذّر الحفظ. مدخلاتك ما زالت موجودة. تحقّق من تخزين المتصفح أو الاتصال وحاول مجددًا.'];feedback(...m,true);}
 async function run(button,work){if(busy)return;busy=true;button.disabled=true;button.setAttribute('aria-busy','true');try{await work();}catch(e){error(e);}finally{busy=false;button.disabled=false;button.removeAttribute('aria-busy');}}
 function saved(result){if(!result||!['browser-only','server'].includes(result.delivery)||typeof result.id!=='string')throw Error('INVALID_RESPONSE');if(result.delivery==='browser-only')feedback('Saved in this browser only. It has not been sent and no payment was taken. Reference: '+result.id,'تم الحفظ في هذا المتصفح فقط. لم يُرسل الطلب ولم يُخصم مبلغ. المرجع: '+result.id);else feedback('Request received. Reference: '+result.id,'تم استلام الطلب. المرجع: '+result.id);}
 function formData(form){return Object.fromEntries(new FormData(form));}
 function formatMoney(minor,currency){if(!Number.isSafeInteger(minor)||minor<0)throw Error('INVALID_AMOUNT');const format=new Intl.NumberFormat(ar()?'ar-JO-u-nu-latn':'en',{style:'currency',currency});return format.format(minor/(10**format.resolvedOptions().maximumFractionDigits));}
 // The order the company follows, with links to where each step happens.
 function billingSteps(){
  const intro=host.querySelector('h1+p');if(!intro)return;
  let list=host.querySelector('.sp-commercial__flow');if(!list){list=document.createElement('ol');list.className='sp-commercial__flow';intro.after(list);}
  const done=[!!billing.profile,!!billing.subscription,!!billing.invoices.length];
  const steps=[['#billingProfileForm','Save billing details','احفظ بيانات الفوترة','Company name and billing email, at the bottom of this page.','اسم الشركة وبريد الفوترة، في أسفل الصفحة.'],['#requestQuotation','Request a quotation','اطلب عرض سعر','A request does not activate a subscription.','الطلب لا يفعّل اشتراكًا.'],['#invoiceList','Receive the invoice','استلم الفاتورة','It is listed under Invoices once issued.','تظهر في قسم الفواتير عند إصدارها.']];
  list.setAttribute('aria-label',say('How subscribing works','خطوات الاشتراك'));
  list.replaceChildren(...steps.map(([target,en,arText,noteEn,noteAr],i)=>{const li=document.createElement('li');li.dataset.done=String(done[i]);const go=document.createElement('a');go.href=target;go.textContent=say(en,arText);const note=document.createElement('span');note.textContent=say(noteEn,noteAr);li.append(go,note);return li;}));
 }
 function renderBilling(){
  billingSteps();
  const agreementStates={'pending-payment':['Awaiting payment record','بانتظار توثيق التحصيل'],'paid-awaiting-setup':['Paid · awaiting setup record','التحصيل موثّق · بانتظار توثيق التجهيز'],active:['Active agreement · preview','اتفاق فعّال · معاينة']};
  const state=billing.subscription?.status;
  document.getElementById('subscriptionStatus').textContent=billing.subscription?(billing.subscription.renewalDate<=new Date().toISOString().slice(0,10)?say('Agreement period ended','انتهت مدة الاتفاق'):agreementStates[state]?say(...agreementStates[state]):say('Agreement available','يوجد اتفاق')):say('No connected agreement','لا يوجد اتفاق مربوط');
  document.getElementById('subscriptionSites').textContent=billing.subscription?.includedSites??say('Defined in your quotation','تُحدّد في عرض السعر');
  document.getElementById('subscriptionRenewal').textContent=billing.subscription?.renewalDate||say('Not scheduled','غير محدد');
  document.getElementById('subscriptionNote').textContent=billing.subscription?say('Review your agreement before requesting renewal.','راجع اتفاقك قبل طلب التجديد.'):say('Save your billing details, then request a quotation. A request does not activate a subscription.','احفظ بيانات الفوترة ثم اطلب عرض سعر. الطلب لا يفعّل اشتراكًا.');
  document.getElementById('requestRenewal').hidden=!billing.subscription||!!(state&&state!=='active');
  const box=document.getElementById('invoiceList');box.replaceChildren();
  if(!billing.invoices.length){const e=document.createElement('p');e.className='sp-commercial__empty';e.textContent=say('No invoices yet. An invoice appears here once it is issued.','لا توجد فواتير بعد. ستظهر الفاتورة هنا عند إصدارها.');box.append(e);return;}
  const wrap=document.createElement('div');wrap.className='sp-commercial__table';const table=document.createElement('table'),caption=document.createElement('caption');caption.textContent=say('Issued company invoices','فواتير الشركة الصادرة');table.append(caption);const thead=document.createElement('thead'),tr=document.createElement('tr');[say('Invoice','الفاتورة'),say('Due date','الاستحقاق'),say('Amount','المبلغ'),say('Status','الحالة')].concat(billing.invoices.some(i=>i.canPayOnline||i.canPayCliq)?[say('Payment','الدفع')]:[]).forEach(label=>{const th=document.createElement('th');th.scope='col';th.textContent=label;tr.append(th);});thead.append(tr);table.append(thead);const tbody=document.createElement('tbody');const states={issued:['Issued','صادرة'],paid:['Paid','مدفوعة'],overdue:['Overdue','متأخرة'],void:['Void','ملغاة']};
  billing.invoices.forEach(row=>{const tr=document.createElement('tr');const state=states[row.status]||['Unknown','غير معروفة'];[row.number,row.dueDate,formatMoney(row.totalMinor,row.currency),say(...state)].forEach(value=>{const td=document.createElement('td');td.textContent=value;tr.append(td);});if(billing.invoices.some(i=>i.canPayOnline||i.canPayCliq)){const td=document.createElement('td');if(row.canPayOnline){const pay=document.createElement('button');pay.type='button';pay.className='sp-btn sp-btn--primary';pay.dataset.payInvoice=row.id;pay.textContent=say('Pay online','ادفع إلكترونيًا');pay.setAttribute('aria-label',say('Pay invoice '+row.number+' online','ادفع الفاتورة '+row.number+' إلكترونيًا'));pay.addEventListener('click',()=>run(pay,async()=>{const started=await repo.startCheckout(row.id);if(started&&typeof started.clientSecret==='string'){await openEmbeddedPayment(started,row);return;}if(!started||typeof started.url!=='string'||!/^https:\/\//.test(started.url))throw Error('INVALID_RESPONSE');feedback('Opening the secure payment page. Your card details are entered there, never on this site.','جارٍ فتح صفحة الدفع الآمنة. تُدخل بيانات البطاقة هناك وليس في هذا الموقع.');root.location.assign(started.url);}));td.append(pay);}if(row.canPayCliq){const cq=document.createElement('button');cq.type='button';cq.className='sp-btn sp-btn--secondary';cq.dataset.cliqInvoice=row.id;cq.textContent=say('Pay with CliQ (test)','ادفع عبر CliQ (تجريبي)');cq.setAttribute('aria-label',say('Request a CliQ payment for invoice '+row.number,'اطلب دفع CliQ للفاتورة '+row.number));cq.addEventListener('click',()=>run(cq,()=>startCliq(row)));td.append(cq);}tr.append(td);}tbody.append(tr);});table.append(tbody);wrap.append(table);box.append(wrap);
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
  if(form){form.addEventListener('submit',e=>{e.preventDefault();if(!form.reportValidity())return;run(form.querySelector('[type=submit]'),async()=>{const data=formData(form);data.consent=form.elements.consent.checked;const result=await repo.submitDemo(data,keys.demo);saved(result);form.hidden=true;document.getElementById('newRequest').hidden=false;});});document.getElementById('newRequest').addEventListener('click',e=>{form.reset();form.hidden=false;e.currentTarget.hidden=true;keys.demo=crypto.randomUUID();document.getElementById('commercialFeedback').textContent='';lastFeedback=null;form.elements.company.focus();});}
  const profile=document.getElementById('billingProfileForm');if(profile){
   try{billing=await repo.getBilling();if(!billing||!Array.isArray(billing.invoices))throw Error('INVALID_RESPONSE');const back=new URL(root.location.href).searchParams.get('payment');if(back==='return'&&repo.refreshInvoice){const waiting=billing.invoices.filter(i=>i.status==='issued'&&i.canPayOnline);if(waiting.length){await Promise.all(waiting.map(i=>repo.refreshInvoice(i.id).catch(()=>null)));const fresh=await repo.getBilling();if(fresh&&Array.isArray(fresh.invoices))billing=fresh;}}if(billing.profile)for(const [name,value]of Object.entries(billing.profile))if(profile.elements[name])profile.elements[name].value=value;renderBilling();if(back==='return')feedback('Thank you. The invoice shows as paid only after the payment provider confirms the payment. Refresh in a moment.','شكرًا لك. تظهر الفاتورة مدفوعة بعد أن يؤكد مزود الدفع العملية فقط. حدّث الصفحة بعد لحظات.');else if(back==='cancelled')feedback('Payment cancelled. Nothing was charged.','أُلغي الدفع. لم يُخصم أي مبلغ.');}catch(e){error(e);host.querySelectorAll('button,input').forEach(n=>n.disabled=true);return;}
   profile.addEventListener('submit',e=>{e.preventDefault();if(!profile.reportValidity())return;run(profile.querySelector('[type=submit]'),async()=>{await repo.saveBillingProfile(formData(profile));keys.quotation=crypto.randomUUID();feedback('Billing details saved.','تم حفظ بيانات الفوترة.');});});
   [['requestQuotation','quotation'],['requestRenewal','renewal']].forEach(([id,kind])=>{const button=document.getElementById(id);button.addEventListener('click',()=>run(button,async()=>{const result=await repo.requestInvoice({kind},keys[kind]);saved(result);}));});
  }
  host.querySelectorAll('[type=submit]').forEach(n=>n.disabled=false);
 }
 init().catch(error);
})(window);
