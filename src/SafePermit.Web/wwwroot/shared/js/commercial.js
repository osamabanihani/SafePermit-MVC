(function(root){
 'use strict';const host=document.querySelector('[data-commercial-page]');if(!host)return;
 const repo=root.SafePermitCommercialRepository,ar=()=>document.documentElement.lang==='ar',say=(en,arabic)=>ar()?arabic:en;
 let billing=null,busy=false,leaving=false,returned=null,lastFeedback=null,review=null,method=null;const keys={demo:crypto.randomUUID(),quotation:crypto.randomUUID(),renewal:crypto.randomUUID()};
 function translate(){const serverCopy=/(?:^|;\s*)safepermit_mode=server/.test(document.cookie || "");host.querySelectorAll('[data-commercial-en]').forEach(n=>n.textContent=ar()?(serverCopy&&n.dataset.commercialServerAr||n.dataset.commercialAr):(serverCopy&&n.dataset.commercialServerEn||n.dataset.commercialEn));summaries();host.querySelectorAll('form').forEach(f=>{if(f.dataset.checked)checkForm(f,false);});if(billing)renderBilling();if(lastFeedback){const n=document.getElementById("commercialFeedback");n.textContent=say(lastFeedback[0],lastFeedback[1]);}}
 function feedback(en,arabic,error=false){const n=document.getElementById('commercialFeedback');if(!n)return;lastFeedback=[en,arabic];n.textContent=say(en,arabic);n.dataset.error=String(error);n.focus();}
 function error(e){const codes={
  PAYMENTS_NOT_CONFIGURED:['Online payment is not available right now. Choose bank transfer instead.','الدفع الإلكتروني غير متاح حاليًا. اختر الحوالة البنكية بدلًا منه.'],
  INVOICE_NOT_PAYABLE:['This invoice can no longer be paid online. Refresh the page to see its current state.','لم تعد هذه الفاتورة قابلة للدفع الإلكتروني. حدّث الصفحة لترى حالتها الحالية.'],
  CURRENCY_NOT_SUPPORTED_ONLINE:['This invoice currency cannot be paid online. Choose bank transfer instead.','عملة هذه الفاتورة لا تُدفع إلكترونيًا. اختر الحوالة البنكية بدلًا منها.'],
  PAYMENT_PROVIDER_TIMEOUT:['The payment service took too long. Nothing was charged. Try again in a moment.','استغرقت خدمة الدفع وقتًا طويلًا. لم يُخصم أي مبلغ. حاول بعد قليل.'],
  PAYMENT_PROVIDER_ERROR:['The payment page could not be opened. Nothing was charged. Try again later.','تعذّر فتح صفحة الدفع. لم يُخصم أي مبلغ. حاول لاحقًا.'],
  PAYMENT_PROVIDER_NOT_READY:['The payment service is not ready yet. Nothing was charged. Try again in a moment, or choose bank transfer.','خدمة الدفع غير جاهزة بعد. لم يُخصم أي مبلغ. حاول بعد قليل، أو اختر الحوالة البنكية.'],
  CONCURRENT_UPDATE:['This record changed while you were working. Refresh the page and try again.','تغيّر هذا السجل أثناء عملك. حدّث الصفحة وحاول مجددًا.'],
  RECORD_NOT_FOUND:['This record was not found. Refresh the page and try again.','لم يُعثر على هذا السجل. حدّث الصفحة وحاول مجددًا.'],
  INVALID_INPUT:['Some details are not accepted. Check them and try again.','بعض البيانات غير مقبولة. راجعها وحاول مجددًا.'],
  ADMIN_REQUIRED:['Sign in as your company Admin to manage billing.','سجّل الدخول بحساب أدمن الشركة لإدارة الفوترة.'],
  BILLING_DETAILS_REQUIRED:['Save your company billing details first, then request a quotation.','احفظ بيانات فوترة شركتك أولًا، ثم اطلب عرض السعر.'],
  SUBSCRIPTION_REQUIRED:['No active agreement is available to renew. Request a quotation instead.','لا يوجد اتفاق فعّال للتجديد. اطلب عرض سعر أولًا.'],
  IDEMPOTENCY_CONFLICT:['This request was already sent with different details. Reload the page and try again.','أُرسل هذا الطلب سابقًا بتفاصيل مختلفة. أعد تحميل الصفحة وحاول مجددًا.']};
  feedback(...(codes[e.code]||['This could not be completed. What you entered is still here. Check your connection and try again.','تعذّر إكمال العملية. ما أدخلته ما زال موجودًا. تحقق من الاتصال وحاول مجددًا.']),true);}
 // Once a payment page is opening, the button stays busy: a second press would open a second payment. It is released if the person comes back with the browser's Back button, or if the page never opens.
 async function run(button,work){if(busy)return;busy=true;button.disabled=true;button.setAttribute('aria-busy','true');const release=()=>{busy=false;leaving=false;button.disabled=false;button.removeAttribute('aria-busy');};try{await work();}catch(e){leaving=false;error(e);}finally{if(leaving)root.setTimeout(()=>{if(leaving){release();if(billing)renderBilling();}},20000);else release();}}
 function saved(result,next){if(!result||!['browser-only','server'].includes(result.delivery)||typeof result.id!=='string')throw Error('INVALID_RESPONSE');if(result.delivery==='browser-only')feedback('Saved in this browser only. It has not been sent and no payment was taken. Reference: '+result.id,'تم الحفظ في هذا المتصفح فقط. لم يُرسل الطلب ولم يُخصم مبلغ. المرجع: '+result.id);else feedback('Request received. Reference: '+result.id+(next?'\n'+next[0]:''),'تم استلام الطلب. المرجع: '+result.id+(next?'\n'+next[1]:''));}
 function formData(form){return Object.fromEntries(new FormData(form));}
 // Field messages come from this page, not from the browser: the browser writes its own in its own language, whatever language the page is in.
 function fieldMessage(input){
  const v=input.validity;
  if(v.valid)return '';
  if(v.valueMissing)return input.type==='checkbox'?say('Tick this box so we can contact you about the request.','ضع علامة هنا حتى نتمكن من التواصل معك بخصوص الطلب.'):say('This field is required.','هذا الحقل مطلوب.');
  if(v.typeMismatch&&input.type==='email')return say('Enter a full email address, such as name@company.com.','أدخل بريدًا إلكترونيًا كاملًا، مثل name@company.com.');
  if(input.type==='number')return say('Enter a whole number from '+input.min+' to '+Number(input.max).toLocaleString('en')+'.','أدخل عددًا صحيحًا من '+input.min+' إلى '+Number(input.max).toLocaleString('en')+'.');
  return say('Check this field.','راجع هذا الحقل.');
 }
 function checkForm(form,focus=true){
  form.dataset.checked='true';let first=null;
  [...form.elements].filter(n=>n.name&&n.willValidate).forEach(input=>{
   const text=fieldMessage(input),id=(input.id||input.name)+'Error';let note=document.getElementById(id);
   if(text&&!note){note=el('span',undefined,'sp-commercial__error');note.id=id;input.closest('label').append(note);}
   if(note){note.textContent=text;note.hidden=!text;}
   if(text){input.setAttribute('aria-invalid','true');input.setAttribute('aria-describedby',id);first=first||input;}else{input.removeAttribute('aria-invalid');input.removeAttribute('aria-describedby');}
  });
  if(first&&focus)first.focus();
  return !first;
 }
 function ownMessages(form){form.noValidate=true;form.addEventListener('input',()=>{if(form.dataset.checked)checkForm(form,false);});form.addEventListener('reset',()=>root.setTimeout(()=>{checkForm(form,false);delete form.dataset.checked;form.querySelectorAll('.sp-commercial__error').forEach(n=>{n.hidden=true;});form.querySelectorAll('[aria-invalid]').forEach(n=>n.removeAttribute('aria-invalid'));}));}
 function formatMoney(minor,currency){if(!Number.isSafeInteger(minor)||minor<0)throw Error('INVALID_AMOUNT');const format=new Intl.NumberFormat(ar()?'ar-JO-u-nu-latn':'en',{style:'currency',currency,currencyDisplay:ar()?'code':'symbol'});return format.format(minor/(10**format.resolvedOptions().maximumFractionDigits)).replace(/[\u200e\u200f]/g,'');}
 const PLANS={'':['Not sure yet','لم أحدد بعد'],essential:['Essential','أساسية'],business:['Business','أعمال'],enterprise:['Enterprise','مؤسسات']};
 const planName=key=>say(...(PLANS[key]||PLANS['']));
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const byId=id=>document.getElementById(id),today=()=>new Date().toISOString().slice(0,10);
 const day=v=>new Intl.DateTimeFormat(ar()?'ar-JO-u-nu-latn':'en',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(v.length===10?v+'T00:00:00Z':v));
 const action=(text,label,cls,click)=>{const b=el('button',text,'sp-btn '+cls);b.type='button';if(label)b.setAttribute('aria-label',label);b.addEventListener('click',()=>click(b));return b;};
 // Invoice numbers are long; the first group is enough to tell a company's invoices apart. The payment panel shows the whole number.
 const short=number=>/^INV-[0-9A-F]{8}-/i.test(number)?number.slice(0,12):number;
 const scopeText=(sites,users)=>say('Sites: '+sites+' · Users: '+users,'المواقع: '+sites+' · المستخدمون: '+users);
 // What the form is about to ask for, in words, before it is sent.
 function summaries(){
  const plan=byId('requestPlan');
  if(plan)byId('requestSummary').textContent=say('You are asking for a written quotation. Plan: '+planName(plan.value)+'. Annual agreement. Amount, currency, setup and training fees are set in the quotation. Nothing is charged now.','تطلب عرض سعر مكتوبًا. الباقة: '+planName(plan.value)+'. اتفاق سنوي. يُحدَّد المبلغ والعملة ورسوم الإعداد والتدريب في عرض السعر. لا يُخصم أي مبلغ الآن.');
  const form=byId('demoRequestForm');
  if(form&&byId('summaryPlan')){byId('summaryPlan').textContent=planName(form.elements.plan.value);const sites=form.elements.sites.value,people=form.elements.people.value;byId('summaryScope').textContent=sites&&people?scopeText(sites,people):'—';}
 }
 function requestedPlan(select){const wanted=new URL(root.location.href).searchParams.get('plan');if(select&&wanted&&Object.hasOwn(PLANS,wanted))select.value=wanted;}

 /* ---- Where the company stands: one answer, from the server's records, used by the steps and by the "what to do now" card. ---- */
 const DUE=()=>billing.invoices.filter(i=>i.status!=='paid');
 const isCurrent=i=>!!billing.subscription&&i.startDate===billing.subscription.startDate&&i.endDate===billing.subscription.renewalDate;
 // Any later term, not only the one that follows directly: a company may have several agreements recorded ahead.
 const isNext=i=>!!billing.subscription&&i.startDate>billing.subscription.startDate;
 const newest=list=>(list||[]).reduce((a,b)=>!a||b.createdAt>a.createdAt?b:a,null);
 const goTo=(id,focus)=>()=>{const target=byId(id);const box=target.closest('details');if(box)box.open=true;(target.closest('section')||target).scrollIntoView({block:'start'});const n=focus?byId(focus):target;if(!n.matches('input,select,button,a'))n.tabIndex=-1;n.focus({preventScroll:true});};
 function nextStep(){
  const sub=billing.subscription,due=DUE(),invoice=due.find(isCurrent)||due.find(i=>!isNext(i))||due[0]||null;
  const quote=newest(billing.quotes),request=newest(billing.requests),waiting=request&&(!quote||request.createdAt>quote.createdAt);
  const openQuote=quote&&quote.status==='sent'&&quote.validUntil>=today()&&!waiting?quote:null;
  const quoteFacts=q=>[[say('Total','الإجمالي'),formatMoney(q.totalMinor,q.currency)],[say('Sites and users','المواقع والمستخدمون'),scopeText(q.sites,q.users)],[say('Valid until','صالح حتى'),day(q.validUntil)]];
  const readQuote=q=>({step:2,title:say('Read your quotation and answer it','اقرأ عرض السعر ورُدّ عليه'),text:say('Check the amount, term and scope. Send your answer to SafePermit in writing; SafePermit records it here. Nothing is due until an invoice is issued.','راجع المبلغ والمدة والنطاق. أرسل ردك إلى SafePermit كتابةً، وستسجله SafePermit هنا. لا يُستحق أي مبلغ قبل إصدار فاتورة.'),facts:quoteFacts(q),primary:[say('Read the quotation','اقرأ عرض السعر'),goTo('quotesTitle')]});
  const received=kind=>({step:2,title:kind==='renewal'?say('Your renewal request was received','استلمنا طلب التجديد'):say('Your request was received','استلمنا طلبك'),text:say('SafePermit is preparing a written quotation. It will appear on this page. Nothing is needed from you now.','تُجهّز SafePermit عرض سعر مكتوبًا، وسيظهر في هذه الصفحة. لا شيء مطلوب منك الآن.'),wait:true});
  if(invoice){
   const facts=[[say('Invoice','الفاتورة'),short(invoice.number)],[say('Amount','المبلغ'),formatMoney(invoice.totalMinor,invoice.currency)],[say('Due date','تاريخ الاستحقاق'),day(invoice.dueDate)+(invoice.overdue?say(' · overdue',' · متأخرة'):'')]];
   const later=isNext(invoice),pay=[say('Pay this invoice','ادفع هذه الفاتورة'),()=>openReview(invoice)],how=[say('How to pay','طريقة الدفع'),()=>openReview(invoice)],check=[say('Check payment status','تحقق من حالة الدفع'),b=>run(b,()=>checkPayment(invoice))];
   const base={step:later?null:3,facts,invoice};
   if(invoice.paymentState==='under-review')return {...base,title:say('A payment needs review','توجد دفعة تحتاج مراجعة'),text:say('SafePermit is checking a payment made for this invoice. Do not pay again before the review ends.','تراجع SafePermit دفعة تمت لهذه الفاتورة. لا تدفع مرة أخرى قبل انتهاء المراجعة.'),wait:true};
   if(invoice.paymentState==='awaiting-confirmation'){
    if(returned==='return')return {...base,title:say('Awaiting payment confirmation','بانتظار تأكيد الدفع'),text:say('The payment provider has not confirmed the payment yet. Do not pay again; check the status in a moment.','لم يؤكد مزوّد الدفع العملية بعد. لا تدفع مرة أخرى، وتحقق من الحالة بعد لحظات.'),primary:check,wait:true};
    if(returned==='cancelled')return {...base,title:say('Payment not completed','لم يكتمل الدفع'),text:say('Open the payment page again, or choose another payment method.','افتح صفحة الدفع من جديد أو اختر طريقة دفع أخرى.'),primary:invoice.canPayOnline?[say('Try the payment again','حاول الدفع مجددًا'),pay[1]]:how,secondary:check};
    return {...base,title:say('Did you finish this payment?','هل أكملت هذه الدفعة؟'),text:say('A payment page was opened for this invoice and no confirmation has arrived. Check the status first so you do not pay twice.','فُتحت صفحة دفع لهذه الفاتورة ولم يصل تأكيد. تحقق من الحالة أولًا حتى لا تدفع مرتين.'),primary:check,secondary:invoice.canPayOnline?[say('Pay again','ادفع مجددًا'),pay[1]]:how};
   }
   if(invoice.paymentState==='transfer-requested')return {...base,title:say('Waiting for the transfer to be recorded','بانتظار تسجيل الحوالة'),text:say('A transfer was requested. The invoice becomes paid only after SafePermit confirms that the money arrived.','طُلبت الحوالة. تصبح الفاتورة مدفوعة فقط بعد أن تتأكد SafePermit من وصول المبلغ.'),primary:how,wait:true};
   return {...base,title:later?say('Pay the invoice for your next agreement','ادفع فاتورة اتفاقك القادم'):say('Pay your invoice','ادفع فاتورتك'),text:later?say('Your current agreement is not affected. This invoice covers the term starting '+day(invoice.startDate)+'.','لا يتأثر اتفاقك الحالي. هذه الفاتورة للمدة التي تبدأ في '+day(invoice.startDate)+'.'):invoice.paymentState==='not-completed'?say('The last payment attempt was not completed. The invoice is still unpaid; choose a payment method to try again.','لم تكتمل آخر محاولة دفع. ما زالت الفاتورة غير مدفوعة؛ اختر طريقة الدفع للمحاولة مجددًا.'):say('Choose a payment method. Company setup starts after the payment is confirmed.','اختر طريقة الدفع. يبدأ تجهيز شركتك بعد تأكيد الدفع.'),primary:invoice.canPayOnline?pay:how};
  }
  if(sub){
   const left=Math.round((Date.parse(sub.renewalDate)-Date.parse(today()))/86400000);
   if(sub.status==='pending-payment')return {step:3,title:say('Your invoice is being prepared','يجري تجهيز فاتورتك'),text:say('The agreement is recorded. The invoice will appear on this page. Nothing is needed from you now.','سُجّل الاتفاق، وستظهر الفاتورة في هذه الصفحة. لا شيء مطلوب منك الآن.'),wait:true};
   if(sub.status==='paid-awaiting-setup')return {step:4,title:say('Payment confirmed. Company setup is next','تأكد الدفع. الخطوة التالية تجهيز الشركة'),text:say('SafePermit sets up your company and records it here. Nothing is needed from you now.','تُجهّز SafePermit شركتك وتسجّل ذلك هنا. لا شيء مطلوب منك الآن.'),wait:true};
   if(openQuote)return {...readQuote(openQuote),step:null};
   if(!billing.upcoming&&left<=30){
    if(waiting&&request.kind==='renewal')return {...received('renewal'),step:null};
    return {step:null,title:left<=0?say('Your agreement has ended','انتهى اتفاقك'):say('Your agreement ends soon','ينتهي اتفاقك قريبًا'),text:say('Request a renewal to receive a new quotation. Nothing renews or is charged automatically.','اطلب التجديد ليصلك عرض سعر جديد. لا يوجد تجديد أو خصم تلقائي.'),primary:[say('Go to the renewal request','انتقل إلى طلب التجديد'),goTo('requestTitle','requestRenewal')]};
   }
   return {step:null,done:true,title:say('Your subscription is active','اشتراكك فعّال'),text:say('Nothing is needed from you now. The agreement runs until '+day(sub.renewalDate)+'.','لا شيء مطلوب منك الآن. يستمر الاتفاق حتى '+day(sub.renewalDate)+'.')};
  }
  if(!billing.profile)return {step:1,title:say('Start with your company details','ابدأ ببيانات شركتك'),text:say('Save the billing details, choose a plan, then request a quotation. Nothing is charged for a request.','احفظ بيانات الفوترة، ثم اختر الباقة واطلب عرض سعر. الطلب لا يكلّف شيئًا.'),primary:[say('Add company details','أضف بيانات الشركة'),goTo('profileTitle','legalName')]};
  if(waiting)return received(request.kind);
  if(openQuote)return readQuote(openQuote);
  if(quote&&quote.status==='accepted')return {step:2,title:say('Your agreement is being prepared','يجري تجهيز اتفاقك'),text:say('You accepted the quotation. SafePermit records the agreement and then issues the invoice. Nothing is needed from you now.','قبلت عرض السعر. تسجّل SafePermit الاتفاق ثم تصدر الفاتورة. لا شيء مطلوب منك الآن.'),wait:true};
  return {step:0,title:quote?say('Request a new quotation','اطلب عرض سعر جديدًا'):say('Choose a plan and request a quotation','اختر الباقة واطلب عرض سعر'),text:quote?(quote.status==='declined'?say('The last quotation was declined.','رُفض آخر عرض سعر.'):say('The last quotation has expired.','انتهت صلاحية آخر عرض سعر.')):say('Your company details are saved. SafePermit answers with a written quotation; nothing is charged for a request.','بيانات شركتك محفوظة. ترد SafePermit بعرض سعر مكتوب، والطلب لا يكلّف شيئًا.'),primary:[say('Choose a plan','اختر الباقة'),goTo('requestTitle','requestPlan')]};
 }
 // The order the company follows. A tick means the server holds that record; the page never ticks a step by itself.
 const STEPS=[['Choose a plan','اختر الباقة'],['Company details','بيانات الشركة'],['Quotation and agreement','عرض السعر والاتفاق'],['Invoice and payment','الفاتورة والدفع'],['Company setup','تجهيز الشركة']];
 // What the parties wrote (scope, names) is shown as written: the automatic page translation must not change a word or a date in it.
 const verbatim=n=>{n.setAttribute('data-i18n-ignore','');return n;};
 function facts(rows){const list=el('dl',undefined,'sp-commercial__facts');rows.forEach(([k,v])=>{const cell=el('div'),value=el('dd');value.append(v instanceof Node?v:el('bdi',v));cell.append(el('dt',k),value);list.append(cell);});return list;}
 function renderNext(){
  const next=nextStep(),sub=billing.subscription,list=byId('billingSteps'),card=byId('nextStep');
  if(list){
   const done=[!!(sub||(billing.requests||[]).length||(billing.quotes||[]).length),!!billing.profile,!!sub,!!sub&&(sub.status==='paid-awaiting-setup'||sub.status==='active'),sub?.status==='active'];
   list.setAttribute('aria-label',say('How subscribing works','خطوات الاشتراك'));
   list.replaceChildren(...STEPS.map((name,i)=>{const now=next.step===i&&!done[i],li=el('li');li.dataset.done=String(done[i]);if(now){li.dataset.now='true';li.setAttribute('aria-current','step');}li.append(el('strong',say(...name)),el('span',done[i]?say('Done','تم'):now?say('Now','الآن'):i===4&&done[3]?say('Waiting for SafePermit','بانتظار SafePermit'):i||next.step<=0||next.step===null?say('Later','لاحقًا'):byId('requestPlan')?.value?planName(byId('requestPlan').value)+say(' · not requested yet',' · لم تُطلب بعد'):say('Not chosen yet','لم تُختر بعد')));return li;}));
  }
  if(!card)return;
  const title=el('h2',next.title);title.id='nextStepTitle';card.setAttribute('aria-labelledby','nextStepTitle');card.dataset.state=next.done?'done':next.wait?'wait':'act';
  card.replaceChildren(el('p',next.done?say('All set','كل شيء جاهز'):next.wait?say('Waiting','قيد الانتظار'):say('What to do now','المطلوب منك الآن'),'sp-commercial__eyebrow'),title,el('p',next.text));
  if(next.facts)card.append(facts(next.facts));
  const actions=el('div',undefined,'sp-commercial__actions');
  if(next.primary){const b=action(next.primary[0],null,'sp-btn--primary',next.primary[1]);b.id='nextAction';actions.append(b);}
  if(next.secondary)actions.append(action(next.secondary[0],null,'sp-btn--secondary',next.secondary[1]));
  if(actions.childElementCount)card.append(actions);
 }
 // The sections follow the stage: before an invoice exists the request comes first; afterwards the invoice does.
 // On the billing page the work reads in two columns on a wide screen: invoices, payments and quotations in the main one,
 // the agreement (and the billing details once saved) beside them. The sections keep their own content and ids.
 const wide=root.matchMedia('(min-width:1280px)');
 function arrange(){const next=byId('nextStep');if(!next||host.dataset.commercialPage!=='billing'||host.querySelector(':scope > .sp-billing'))return;const grid=el('div',undefined,'sp-billing'),main=el('div',undefined,'sp-billing__main'),side=el('div',undefined,'sp-billing__side');[...host.children].filter(n=>n.tagName==='SECTION'&&n!==next).forEach(n=>main.append(n));grid.append(main,side);next.after(grid);}
 function orderSections(){
  const order=(billing.invoices.length?['invoicesTitle','agreementTitle','paymentsTitle','quotesTitle','requestTitle','profileTitle']:billing.profile?['quotesTitle','agreementTitle','requestTitle','invoicesTitle','paymentsTitle','profileTitle']:['profileTitle','requestTitle','quotesTitle','agreementTitle','invoicesTitle','paymentsTitle']).map(id=>byId(id)?.closest('section')).filter(Boolean);
  if(!billing.invoices.length&&billing.profile&&!(billing.quotes||[]).length&&!billing.subscription)order.sort((a,b)=>(b===byId('requestTitle').closest('section'))-(a===byId('requestTitle').closest('section')));
  const grid=host.querySelector(':scope > .sp-billing');
  // Narrower than the two-column layout, everything stays in the stage order in one column (the agreement, with its overdue
  // and renewal notices, right after the invoices).
  if(grid){const side=wide.matches?[byId('agreementTitle'),billing.profile&&byId('profileTitle')].map(n=>n&&n.closest('section')).filter(Boolean):[],focused=document.activeElement;
   const place=(box,list)=>{const now=[...box.children].filter(n=>list.includes(n));if(now.length===list.length&&now.every((n,i)=>n===list[i]))return;list.forEach(n=>box.append(n));};
   place(grid.querySelector('.sp-billing__side'),side);place(grid.querySelector('.sp-billing__main'),order.filter(n=>!side.includes(n)));
   if(focused&&focused!==document.activeElement&&host.contains(focused))focused.focus({preventScroll:true});return;}
  const now=[...host.children].filter(n=>order.includes(n));if(now.every((n,i)=>n===order[i]))return;
  const focused=document.activeElement;let after=byId('nextStep');if(!after)return;
  order.forEach(n=>{after.after(n);after=n;});
  if(focused&&focused!==document.activeElement&&host.contains(focused))focused.focus({preventScroll:true});
 }
 // Each payment state is what the server has recorded; none of them is inferred from the browser coming back from a payment page.
 const PAYMENT={awaiting:['Not paid · awaiting payment','غير مدفوعة · بانتظار الدفع'],'awaiting-confirmation':['Not paid · payment page opened, not yet confirmed','غير مدفوعة · فُتحت صفحة الدفع ولم يُؤكَّد الدفع بعد'],'transfer-requested':['Not paid · transfer requested, not yet recorded','غير مدفوعة · طُلبت الحوالة ولم تُسجَّل بعد'],'not-completed':['Not paid · last online payment not completed','غير مدفوعة · لم تكتمل آخر محاولة دفع'],'under-review':['Not settled · a payment needs review','غير محسومة · توجد دفعة تحتاج مراجعة'],paid:['Paid','مدفوعة']};
 function paymentText(row){const state=PAYMENT[row.paymentState]||(row.status==='paid'?PAYMENT.paid:PAYMENT.awaiting);return say(...state)+(row.overdue?say(' · overdue',' · متأخرة'):'')+(row.review&&row.status==='paid'?say(' · an extra payment is under review',' · توجد دفعة إضافية قيد المراجعة'):'');}
 const AGREEMENT={'pending-payment':['Awaiting payment','بانتظار الدفع'],'paid-awaiting-setup':['Paid · awaiting company setup','مدفوع · بانتظار تجهيز الشركة'],active:['Active agreement','اتفاق فعّال']};
 const SETUP={'pending-payment':['Starts after payment is confirmed','يبدأ بعد تأكيد الدفع'],'paid-awaiting-setup':['Waiting for company setup','بانتظار تجهيز الشركة'],active:['Company set up and recorded','تم تجهيز الشركة وتوثيقه']};
 function limit(included,used){if(included===undefined)return say('Set in your quotation','يُحدَّد في عرض السعر');if(used===undefined)return String(included);return say(included+' · '+used+' registered now'+(used>included?' (above the agreement)':''),included+' · المسجَّل الآن '+used+(used>included?' (أعلى من الاتفاق)':''));}
 function renderAgreement(){
  const sub=billing.subscription,ended=!!sub&&sub.renewalDate<=today(),set=(id,value)=>{const n=byId(id);if(n)n.textContent=value;};
  const invoice=sub&&billing.invoices.find(isCurrent),plan=(billing.requests||[]).find(r=>r.plan)?.plan;
  const table=byId('agreementFacts');if(table)table.hidden=!sub;
  set('subscriptionStatus',sub?(ended?say('Agreement period ended','انتهت مدة الاتفاق'):say(...(AGREEMENT[sub.status]||['Agreement available','يوجد اتفاق']))):say('No agreement yet','لا يوجد اتفاق بعد'));
  set('subscriptionPayment',invoice?paymentText(invoice):say('No invoice yet','لا توجد فاتورة بعد'));
  set('subscriptionSetup',sub?say(...(SETUP[sub.status]||SETUP['pending-payment'])):say('Not started','لم يبدأ'));
  const planRow=byId('subscriptionPlan');if(planRow){planRow.closest('div').hidden=!plan;planRow.textContent=plan?planName(plan):'—';}
  set('subscriptionSites',limit(sub?.includedSites,sub?billing.usage?.sites:undefined));
  set('subscriptionUsers',limit(sub?.includedUsers,sub?billing.usage?.users:undefined));
  byId('subscriptionAmount').replaceChildren(sub&&sub.totalMinor!==undefined?money(sub):say('Set in your quotation','يُحدَّد في عرض السعر'));
  set('subscriptionStart',sub?.startDate?day(sub.startDate):say('Not scheduled','غير محدد'));
  set('subscriptionRenewal',sub?day(sub.renewalDate):say('Not scheduled','غير محدد'));
  const scope=byId('subscriptionScope');scope.hidden=!sub?.scope;if(sub?.scope){const text=verbatim(el('span',sub.scope,'sp-commercial__free'));text.dir='auto';scope.replaceChildren(el('strong',say('Agreed scope and fees','النطاق والرسوم المتفق عليها')),text);}else scope.replaceChildren();
  set('subscriptionNote',sub?say('Limits come from your agreement. Exceeding one blocks nothing in the system; request a plan change instead.','الحدود من اتفاقك. تجاوزها لا يوقف أي شيء في النظام؛ اطلب تغيير الباقة.'):say('There is no subscription yet. It starts after you accept a quotation; a request alone does not activate one.','لا يوجد اشتراك بعد. يبدأ بعد قبولك عرض سعر، والطلب وحده لا يفعّل اشتراكًا.'));
  const notes=[];
  if(sub){const left=Math.round((Date.parse(sub.renewalDate)-Date.parse(today()))/86400000);
   if(billing.upcoming)notes.push(say('A next agreement starting '+day(billing.upcoming.startDate)+' is recorded.','اتفاق تالٍ يبدأ '+day(billing.upcoming.startDate)+' مسجَّل.'));
   else if(ended)notes.push(say('The agreement ended on '+day(sub.renewalDate)+'. No grace period is defined. Request a renewal; safety actions on existing work stay available.','انتهى الاتفاق في '+day(sub.renewalDate)+'. لا توجد فترة سماح معتمدة. اطلب التجديد؛ إجراءات السلامة للأعمال القائمة تبقى متاحة.'));
   else if(left<=30)notes.push(say('The agreement ends in '+left+' days. Nothing renews or is charged automatically.','ينتهي الاتفاق خلال '+left+' يومًا. لا يوجد تجديد أو خصم تلقائي.'));}
  const late=billing.invoices.filter(i=>i.overdue).map(i=>short(i.number));if(late.length)notes.push(say('Overdue invoice: '+late.join(', '),'فاتورة متأخرة: '+late.join('، ')));
  const alert=byId('renewalAlert');alert.hidden=!notes.length;alert.textContent=notes.join(' ');
  byId('requestRenewal').hidden=!sub||sub.status!=='active';
 }
 function table(caption,heads,rows){
  const wrap=el('div',undefined,'sp-commercial__table'),node=el('table'),thead=el('thead'),tr=el('tr'),tbody=el('tbody');
  node.append(el('caption',caption));heads.forEach(label=>{const th=el('th',label);th.scope='col';tr.append(th);});thead.append(tr);
  rows.forEach(cells=>{const row=el('tr');cells.forEach((value,i)=>{const td=el('td');td.dataset.label=heads[i];if(value instanceof Node)td.append(value);else td.append(el('span',value));row.append(td);});tbody.append(row);});
  node.append(thead,tbody);wrap.append(node);return wrap;
 }
 function fill(box,parts,empty){box.replaceChildren(...(parts.length?parts:[el('p',empty,'sp-commercial__empty')]));}
 // Its own direction: "100.00 USD" reads the same way round in an Arabic table as it does in the cards.
 const money=row=>el('bdi',formatMoney(row.totalMinor,row.currency));
 const number=row=>{const n=el('bdi',short(row.number));n.title=row.number;return n;};
 function scoped(head,scope){const box=el('div');box.append(el('span',head));if(scope){const more=el('details');const text=verbatim(el('p',scope));text.dir='auto';more.append(el('summary',say('Scope and fees','النطاق والرسوم')),text);box.append(more);}return box;}
 function renderQuotes(){
  const quotes=billing.quotes||[],states={sent:['Awaiting your written answer','بانتظار ردك المكتوب'],accepted:['Accepted','مقبول'],declined:['Declined','مرفوض']};
  fill(byId('quoteList'),quotes.length?[table(say('Quotations sent to your company','عروض الأسعار المرسلة لشركتك'),[say('Date','التاريخ'),say('Sites and users','المواقع والمستخدمون'),say('Total','الإجمالي'),say('Valid until','صالح حتى'),say('Status','الحالة')],
   quotes.map(q=>[day(q.createdAt),scoped(scopeText(q.sites,q.users),q.scope),money(q),day(q.validUntil),q.status==='sent'&&q.validUntil<today()?say('Expired','انتهت صلاحيته'):say(...(states[q.status]||['Unknown','غير معروفة']))]))]:[],
   say('No quotation yet. It appears here once SafePermit sends it.','لا يوجد عرض سعر بعد. يظهر هنا بعد إرساله من SafePermit.'));
 }
 async function reload(){const fresh=await repo.getBilling();if(!fresh||!Array.isArray(fresh.invoices))throw Error('INVALID_RESPONSE');billing=fresh;renderBilling();}
 async function checkPayment(row){await repo.refreshInvoice(row.id);await reload();const now=billing.invoices.find(i=>i.id===row.id);if(!now)return;if(now.status==='paid')confirmed(now);else feedback('Invoice '+short(row.number)+': '+PAYMENT[now.paymentState||'awaiting'][0],'الفاتورة '+short(row.number)+': '+PAYMENT[now.paymentState||'awaiting'][1]);}
 function confirmed(row){const ref=row.payment?.reference;feedback('Payment confirmed. Invoice '+short(row.number)+' is marked paid.'+(ref?' Payment reference: '+ref+'.':'')+' Company setup is recorded separately.','تأكد الدفع. سُجّلت الفاتورة '+short(row.number)+' مدفوعة.'+(ref?' مرجع الدفع: '+ref+'.':'')+' تجهيز الشركة يُسجَّل بشكل منفصل.');}
 function invoiceActions(row){
  const box=el('div',undefined,'sp-commercial__rowactions');
  if(row.canPayOnline){const pay=action(say('Pay','ادفع'),say('Pay invoice '+short(row.number),'ادفع الفاتورة '+short(row.number)),'sp-btn--secondary',()=>openReview(row));pay.dataset.payInvoice=row.id;box.append(pay);}
  else {const how=action(say('How to pay','طريقة الدفع'),say('How to pay invoice '+short(row.number),'طريقة دفع الفاتورة '+short(row.number)),'sp-btn--secondary',()=>openReview(row));how.dataset.howInvoice=row.id;box.append(how);}
  if(row.paymentState==='awaiting-confirmation'){const check=action(say('Check status','تحقق من الحالة'),say('Check the payment status of invoice '+short(row.number),'تحقق من حالة دفع الفاتورة '+short(row.number)),'sp-btn--secondary',b=>run(b,()=>checkPayment(row)));check.dataset.checkInvoice=row.id;box.append(check);}
  return box;
 }
 function renderInvoices(){
  const rows=billing.invoices,due=DUE(),settled=rows.filter(r=>r.status==='paid'),term=r=>r.startDate?day(r.startDate)+' – '+day(r.endDate):'—';
  const unpaid=(caption,list)=>table(caption,[say('Invoice','الفاتورة'),say('Due date','الاستحقاق'),say('Amount','المبلغ'),say('Status','الحالة'),say('Action','الإجراء')],list.map(row=>[number(row),day(row.dueDate),money(row),paymentText(row),invoiceActions(row)]));
  const now=due.filter(r=>!isNext(r)),next=due.filter(isNext),parts=[];
  if(now.length)parts.push(unpaid(say('To pay now','للدفع الآن'),now));
  if(next.length)parts.push(unpaid(say('For your next agreement','لاتفاقك القادم'),next));
  if(settled.length)parts.push(table(say('Settled invoices','فواتير تمت تسويتها'),[say('Invoice','الفاتورة'),say('Agreement term','مدة الاتفاق'),say('Amount','المبلغ'),say('Status','الحالة')],settled.map(row=>[number(row),term(row),money(row),paymentText(row)])));
  fill(byId('invoiceList'),parts,say('No invoices yet. An invoice appears here after you accept a quotation and SafePermit issues it.','لا توجد فواتير بعد. تظهر الفاتورة هنا بعد قبولك عرض سعر وإصدارها من SafePermit.'));
  const how=byId('paymentHow');how.hidden=!due.length;how.textContent=say('A bank transfer counts only after SafePermit checks and records it; a receipt alone does not mark an invoice paid.','تُحتسب الحوالة البنكية بعد أن تتحقق منها SafePermit وتسجلها فقط؛ الإيصال وحده لا يجعل الفاتورة مدفوعة.');
  const paid=rows.filter(r=>r.payment);
  fill(byId('paymentList'),paid.length?[table(say('Recorded payments','الدفعات المسجَّلة'),[say('Invoice','الفاتورة'),say('Payment date','تاريخ الدفع'),say('Amount','المبلغ'),say('Method','الطريقة'),say('Payment reference','مرجع الدفع')],
   paid.map(r=>[number(r),day(r.payment.paidDate),money(r),r.payment.method==='online-paypal'?say('PayPal, confirmed by PayPal','باي بال، بتأكيد باي بال'):r.payment.method==='online-card'?say('Online card, confirmed by the provider','بطاقة إلكترونيًا، بتأكيد المزوّد'):say('Bank transfer, recorded by SafePermit','حوالة بنكية سجلتها SafePermit'),el('bdi',r.payment.reference)]))]:[],
   say('No payments recorded yet.','لا توجد دفعات مسجَّلة بعد.'));
 }
 function renderRequests(){
  byId('requestList').replaceChildren(...(billing.requests||[]).map(r=>{const li=el('li',(r.kind==='renewal'?say('Renewal request','طلب تجديد'):say('Quotation request','طلب عرض سعر'))+(r.plan?' · '+planName(r.plan):'')+' · '+day(r.createdAt)+say(' · received, reference ',' · تم استلامه، المرجع ')),ref=el('bdi',r.id.slice(0,8));ref.title=r.id;li.append(ref);return li;}));
 }
 function renderProfile(){
  const line=byId('profileSummary'),editor=byId('profileEditor');if(!line||!editor)return;
  const p=billing.profile;line.hidden=!p;line.replaceChildren();
  if(p)[p.legalName,p.billingEmail,p.address].filter(Boolean).forEach((v,i)=>{if(i)line.append(' · ');line.append(verbatim(el('bdi',v)));});
  byId('profileEditorTitle').textContent=p?say('Edit billing details','عدّل بيانات الفوترة'):say('Billing details form','نموذج بيانات الفوترة');
  if(!p)editor.open=true;
 }
 /* The amount, term and scope are shown once more, with the ways this invoice can really be paid, before any payment page is opened. */
 const online=()=>billing&&billing.onlineProvider==='paypal'?'paypal':'card';
 function methods(row){
  const list=[];
  if(row.canPayOnline)list.push(online()==='paypal'
   ?{key:'online',name:say('PayPal','باي بال'),hint:say('Confirmed automatically by PayPal','يؤكده باي بال تلقائيًا'),note:say('You will approve the payment on PayPal’s own page, never here. The invoice becomes paid only after PayPal confirms the payment was completed. Paying does not set up or activate your company or any permit.','ستوافق على الدفع في صفحة باي بال نفسها وليس هنا. تصبح الفاتورة مدفوعة فقط بعد أن يؤكد باي بال اكتمال الدفع. الدفع لا يجهّز شركتك ولا يفعّلها ولا يفعّل أي تصريح.'),go:say('Continue to PayPal','تابع إلى باي بال')}
   :{key:'online',name:say('Bank card','بطاقة بنكية'),hint:say('Confirmed automatically by the payment provider','يؤكدها مزوّد الدفع تلقائيًا'),note:say('You will enter card details on the payment provider’s page, never here. The invoice becomes paid only when the provider confirms it. Paying does not set up or activate your company or any permit.','تُدخل بيانات البطاقة في صفحة مزوّد الدفع وليس هنا. تصبح الفاتورة مدفوعة فقط عند تأكيد المزوّد. الدفع لا يجهّز شركتك ولا يفعّلها ولا يفعّل أي تصريح.'),go:say('Continue to secure payment','تابع إلى الدفع الآمن')});
  if(row.canPayCliq)list.push({key:'cliq',name:say('CliQ (test)','CliQ (تجريبي)'),hint:say('Recorded by SafePermit after it arrives','تسجله SafePermit بعد وصوله'),note:say('A test CliQ request is sent. It does not pay the invoice; the invoice becomes paid only after SafePermit records that the transfer arrived.','يُرسل طلب CliQ تجريبي. لا يدفع الفاتورة؛ تصبح مدفوعة فقط بعد أن تسجّل SafePermit وصول التحويل.'),go:say('Send the CliQ request','أرسل طلب CliQ')});
  list.push({key:'bank',name:say('Bank transfer','حوالة بنكية'),hint:say('Checked and recorded by SafePermit','تتحقق منها SafePermit وتسجلها'),note:say('Transfer the full amount using the bank details SafePermit gives you, and write the invoice number in the transfer. SafePermit checks that the money arrived and then records the payment here. A receipt alone does not mark the invoice paid.','حوّل المبلغ كاملًا حسب البيانات البنكية التي تزوّدك بها SafePermit، واكتب رقم الفاتورة في الحوالة. تتحقق SafePermit من وصول المبلغ ثم تسجل الدفعة هنا. الإيصال وحده لا يجعل الفاتورة مدفوعة.')});
  return list;
 }
 function closeReview(focus){const panel=byId('paymentReview');if(!panel)return;const id=review?.id;panel.remove();review=null;if(byId('nextStep'))byId('nextStep').hidden=false;if(focus&&id)host.querySelector('[data-pay-invoice="'+CSS.escape(id)+'"],[data-how-invoice="'+CSS.escape(id)+'"]')?.focus();}
 function openReview(row,again){
  closeReview(false);review=row;
  const options=methods(row);if(!again||!options.some(o=>o.key===method))method=options[0].key;
  const panel=el('section',undefined,'sp-commercial__embedded');panel.id='paymentReview';panel.setAttribute('aria-labelledby','paymentReviewTitle');
  const title=el('h2',say('Check before you pay','تأكد قبل الدفع'));title.id='paymentReviewTitle';title.tabIndex=-1;
  const list=facts([[say('Amount due','المبلغ المستحق'),formatMoney(row.totalMinor,row.currency)],[say('Invoice','الفاتورة'),row.number],[say('Agreement term','مدة الاتفاق'),row.startDate?day(row.startDate)+' – '+day(row.endDate):'—'],[say('Sites and users','المواقع والمستخدمون'),row.sites?scopeText(row.sites,row.users):'—'],[say('Fees and scope','الرسوم والنطاق'),row.scope?verbatim(el('bdi',row.scope)):'—']]);
  panel.append(title,list);
  if(row.paymentState==='awaiting-confirmation')panel.append(el('p',say('A payment page was opened for this invoice recently. Check its status first so you do not pay twice.','فُتحت صفحة دفع لهذه الفاتورة مؤخرًا. تحقق من حالتها أولًا حتى لا تدفع مرتين.'),'sp-commercial__alert'));
  if(row.paymentState==='under-review')panel.append(el('p',say('A payment for this invoice is already under review. Wait for the result before paying again.','توجد دفعة لهذه الفاتورة قيد المراجعة. انتظر النتيجة قبل الدفع مجددًا.'),'sp-commercial__alert'));
  const set=el('fieldset',undefined,'sp-commercial__methods');set.append(el('legend',say('Payment method','طريقة الدفع')));
  const note=el('p');note.id='paymentMethodNote';note.setAttribute('role','status');
  const actions=el('div',undefined,'sp-commercial__actions');
  const go=action('',null,'sp-btn--primary',b=>run(b,()=>method==='cliq'?startCliq(row):startPayment(row,b)));go.id='confirmPayment';
  const back=action('',null,'sp-btn--secondary',()=>closeReview(true));back.id='cancelPayment';
  const show=()=>{const chosen=options.find(o=>o.key===method);note.textContent=chosen.note;go.hidden=!chosen.go;go.textContent=leaving?opening():chosen.go||'';back.textContent=chosen.go?say('Back','رجوع'):say('Close','إغلاق');};
  options.forEach(o=>{const label=el('label',undefined,'sp-commercial__method'),input=el('input'),text=el('span');input.type='radio';input.name='paymentMethod';input.value=o.key;input.checked=o.key===method;input.addEventListener('change',()=>{method=o.key;show();});text.append(el('strong',o.name),el('small',o.hint));label.append(input,text);set.append(label);});
  show();actions.append(go,back);panel.append(set,note,actions);
  if(leaving){go.disabled=true;go.setAttribute('aria-busy','true');}
  panel.addEventListener('keydown',e=>{if(e.key==='Escape')closeReview(true);});
  // While the payment panel is open it is the one thing to act on, so the card that led to it steps aside.
  (byId('nextStep')||byId('invoiceList').closest('section')).after(panel);if(byId('nextStep'))byId('nextStep').hidden=true;
  if(!again){panel.scrollIntoView({block:'start'});title.focus({preventScroll:true});}
 }
 const opening=()=>online()==='paypal'?say('Opening PayPal…','جارٍ فتح باي بال…'):say('Opening the payment page…','جارٍ فتح صفحة الدفع…');
 async function startPayment(row,button){
  const started=await repo.startCheckout(row.id);
  // Remembered so the return page can say whether this invoice is already confirmed.
  try{root.sessionStorage.setItem('safepermit-paying-invoice',row.id);}catch(_){}
  if(started&&typeof started.clientSecret==='string'){closeReview(false);await openEmbeddedPayment(started,row);return;}
  if(!started||typeof started.url!=='string'||!/^(https:\/\/|http:\/\/(127\.0\.0\.1|localhost)[:\/])/.test(started.url))throw Error('INVALID_RESPONSE');
  leaving=true;button.textContent=opening();
  if(online()==='paypal')feedback('Opening PayPal. You approve the payment there, never on this site.','جارٍ فتح باي بال. توافق على الدفع هناك وليس في هذا الموقع.');
  else feedback('Opening the secure payment page. Your card details are entered there, never on this site.','جارٍ فتح صفحة الدفع الآمنة. تُدخل بيانات البطاقة هناك وليس في هذا الموقع.');
  root.location.assign(started.url);
 }
 function renderBilling(){
  renderNext();orderSections();renderAgreement();renderRequests();renderQuotes();renderInvoices();renderProfile();
  if(review){const row=billing.invoices.find(i=>i.id===review.id);if(row&&row.status!=='paid')openReview(row,true);else closeReview(false);}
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
   cancel.addEventListener('click',async()=>{await closeEmbeddedPayment();cancelled(row);});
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
 function cancelled(row){feedback('Payment cancelled. Nothing was charged.'+(row?' Invoice '+short(row.number)+' is still unpaid; you can try again whenever you are ready.':''),'أُلغي الدفع. لم يُخصم أي مبلغ.'+(row?' ما زالت الفاتورة '+short(row.number)+' غير مدفوعة، ويمكنك المحاولة مجددًا متى شئت.':''));}
 // The address says how the person came back; only the server's record says whether the invoice is paid.
 function announceReturn(){
  if(!returned)return;
  let tried=null;try{tried=root.sessionStorage.getItem('safepermit-paying-invoice');}catch(_){}
  const mine=billing.invoices.find(i=>i.id===tried)||(DUE().length?null:billing.invoices.find(i=>i.payment&&/^online-/.test(i.payment.method)&&i.payment.paidDate===today()));
  if(mine?.status==='paid')confirmed(mine);
  else if(returned==='return')feedback('Thank you. The invoice shows as paid only after the payment provider confirms the payment. Check the status in a moment.','شكرًا لك. تظهر الفاتورة مدفوعة بعد أن يؤكد مزوّد الدفع العملية فقط. تحقق من الحالة بعد لحظات.');
  else cancelled(mine||DUE().find(i=>i.paymentState!=='awaiting')||null);
 }
 // Opened from a plan, the request page speaks about a quotation all the way; opened on its own it stays a demonstration request.
 function quotationWording(plan){if(!plan)return;host.querySelectorAll('[data-commercial-quote-en]').forEach(n=>{n.dataset.commercialEn=n.dataset.commercialQuoteEn;n.dataset.commercialAr=n.dataset.commercialQuoteAr;});translate();}
 async function init(){
  if(!repo)return;
  translate();document.addEventListener('safepermit:languagechange',translate);
  const form=document.getElementById('demoRequestForm');
  if(form){requestedPlan(form.elements.plan);quotationWording(form.elements.plan?.value);summaries();ownMessages(form);form.addEventListener('input',summaries);form.addEventListener('change',summaries);
   form.addEventListener('submit',e=>{e.preventDefault();if(!checkForm(form))return;run(form.querySelector('[type=submit]'),async()=>{const data=formData(form);data.consent=form.elements.consent.checked;const result=await repo.submitDemo(data,keys.demo);saved(result,['SafePermit reviews it and contacts you using the details you gave. Nothing was charged.','تراجعه SafePermit وتتواصل معك باستخدام البيانات التي أدخلتها. لم يُخصم أي مبلغ.']);form.hidden=true;document.getElementById('newRequest').hidden=false;});});document.getElementById('newRequest').addEventListener('click',e=>{form.reset();form.hidden=false;e.currentTarget.hidden=true;keys.demo=crypto.randomUUID();document.getElementById('commercialFeedback').textContent='';lastFeedback=null;summaries();form.elements.company.focus();});}
  const profile=document.getElementById('billingProfileForm');if(profile){
   const plan=byId('requestPlan'),broken=byId('billingLoadError');arrange();wide.addEventListener('change',()=>{if(billing)orderSections();});requestedPlan(plan);summaries();ownMessages(profile);
   // A different plan is a different request: it must not replay the earlier one.
   plan.addEventListener('change',()=>{keys.quotation=crypto.randomUUID();keys.renewal=crypto.randomUUID();summaries();if(billing)renderNext();});
   const controls=()=>[...host.querySelectorAll('button,input,select')].filter(n=>n.id!=='billingRetry');
   const load=async()=>{
    controls().forEach(n=>n.disabled=true);const records=show=>host.querySelectorAll('section,.sp-commercial__flow').forEach(n=>{if(n.id!=='billingLoadError')n.hidden=!show;});
    try{
     billing=await repo.getBilling();if(!billing||!Array.isArray(billing.invoices))throw Error('INVALID_RESPONSE');
     const back=new URL(root.location.href).searchParams.get('payment');returned=back==='return'||back==='cancelled'?back:null;
     if(back==='return'&&repo.refreshInvoice){const waiting=billing.invoices.filter(i=>i.status==='issued'&&i.canPayOnline);if(waiting.length){await Promise.all(waiting.map(i=>repo.refreshInvoice(i.id).catch(()=>null)));const fresh=await repo.getBilling();if(fresh&&Array.isArray(fresh.invoices))billing=fresh;}}
     broken.hidden=true;records(true);controls().forEach(n=>n.disabled=false);
     if(billing.profile)for(const [name,value]of Object.entries(billing.profile))if(profile.elements[name])profile.elements[name].value=value;
     renderBilling();announceReturn();
     if(!billing.profile&&repo.getAccount)repo.getAccount().then(me=>{const field=profile.elements.billingEmail;if(field&&!field.value&&me&&typeof me.email==='string'){field.value=me.email;byId('billingEmailHint').hidden=false;}}).catch(()=>{});
    }catch(e){billing=null;broken.hidden=false;records(false);if(e.code==='ADMIN_REQUIRED')error(e);}
   };
   byId('billingRetry').addEventListener('click',e=>run(e.currentTarget,async()=>{lastFeedback=null;byId('commercialFeedback').textContent='';await load();}));
   profile.elements.billingEmail.addEventListener('input',()=>{const hint=byId('billingEmailHint');if(hint)hint.hidden=true;});
   profile.addEventListener('submit',e=>{e.preventDefault();if(!checkForm(profile))return;run(profile.querySelector('[type=submit]'),async()=>{await repo.saveBillingProfile(formData(profile));keys.quotation=crypto.randomUUID();const editor=byId('profileEditor');if(editor)editor.open=false;const hint=byId('billingEmailHint');if(hint)hint.hidden=true;feedback('Billing details saved.','تم حفظ بيانات الفوترة.');reload().catch(()=>{});});});
   [['requestQuotation','quotation'],['requestRenewal','renewal']].forEach(([id,kind])=>{const button=document.getElementById(id);button.addEventListener('click',()=>run(button,async()=>{const result=await repo.requestInvoice({kind,plan:plan.value},keys[kind]);saved(result);reload().catch(()=>{});}));});
   // Browser Back from the payment page can restore this page as it was left: release the button and read the records again.
   root.addEventListener('pageshow',e=>{if(!e.persisted)return;busy=false;leaving=false;closeReview(false);lastFeedback=null;byId('commercialFeedback').textContent='';load();});
   await load();return;
  }
  host.querySelectorAll('[type=submit]').forEach(n=>n.disabled=false);
 }
 init().catch(error);
})(window);
