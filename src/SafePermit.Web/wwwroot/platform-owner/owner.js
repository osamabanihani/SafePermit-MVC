(function(root){
 'use strict';
 const access=root.SafePermitOwnerAccess,repo=root.SafePermitOwnerRepository,view=document.body.dataset.ownerView;
 const isProfile = view === 'profile';
 const content=document.getElementById('ownerContent'),feedback=document.getElementById('ownerFeedback');
 const arabic=()=>document.documentElement.lang==='ar',say=(en,ar)=>arabic()?ar:en;
 const E=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 let data=null,busy=false,message=null,filter='',loading=false,tableSeq=0,createOpen=null;const formKeys=new Map();
 const labels={new:['New','جديد'],contacted:['Contacted','تم التواصل'],'demo-done':['Demonstration done','تم العرض التجريبي'],closed:['Closed','مغلق'],demo:['Demo request','طلب تجربة'],quotation:['Quotation request','طلب عرض سعر'],renewal:['Renewal request','طلب تجديد'],draft:['Prepared · not sent','مجهّز · لم يُرسل'],sent:['Sent · awaiting answer','مُرسل · بانتظار الرد'],accepted:['Accepted','مقبول'],declined:['Declined','مرفوض'],'pending-payment':['Awaiting payment','بانتظار الدفع'],'paid-awaiting-setup':['Paid · awaiting setup','مدفوع · بانتظار التجهيز'],active:['Active agreement','اتفاق فعّال'],issued:['Unpaid','غير مدفوعة'],paid:['Paid','مدفوعة']};
 const events={ONLINE_PAYMENT_CONFIRMED:['Online payment confirmed by the payment provider','تأكيد دفع إلكتروني من مزوّد الدفع'],ONLINE_PAYMENT_REJECTED:['Online payment not accepted: needs review','دفعة إلكترونية لم تُقبل: تحتاج مراجعة'],CHECKOUT_STARTED:['Payment page opened','فتح صفحة الدفع'],LEAD_UPDATED:['Request follow-up recorded','توثيق متابعة الطلب'],COMPANY_CREATED:['Customer added','إضافة عميل'],BILLING_LINK_RECORDED:['Company billing linked','ربط فوترة الشركة'],QUOTE_PREPARED:['Quotation prepared','تجهيز عرض سعر'],QUOTE_SENT:['Quotation recorded as sent','توثيق إرسال العرض'],QUOTE_ACCEPTED:['Customer acceptance recorded','توثيق قبول العميل'],QUOTE_DECLINED:['Customer refusal recorded','توثيق رفض العميل'],AGREEMENT_RECORDED:['Agreement recorded','توثيق اتفاق'],INVOICE_ISSUED_PREVIEW:['Invoice issued','إصدار فاتورة'],INVOICE_EMAIL_QUEUED:['Invoice email prepared','تجهيز بريد الفاتورة'],TRANSFER_RECORDED_PREVIEW:['Bank transfer recorded by the platform owner','توثيق حوالة بنكية من مالك المنصة'],SETUP_RECORDED_PREVIEW:['Company setup recorded','توثيق تجهيز الشركة']};
 // Notes the system writes itself are shown in the reader's language. The stored audit text is never changed, and what a person typed is shown as typed.
 const notes={
  'Paid online through PayPal; PayPal reported the capture completed.':['Paid online through PayPal. PayPal confirmed that the payment was completed.','دُفعت إلكترونيًا عبر باي بال، وأكد باي بال اكتمال الدفع.'],
  'Paid online through the hosted checkout; confirmed by the payment provider.':['Paid online by card. The payment provider confirmed it.','دُفعت إلكترونيًا بالبطاقة، وأكدها مزوّد الدفع.'],
  'PayPal checkout opened; nothing is paid until PayPal confirms a completed capture.':['PayPal was opened. Nothing is paid until PayPal confirms the payment.','فُتحت صفحة باي بال. لا يُعد شيء مدفوعًا حتى يؤكد باي بال الدفع.'],
  'Hosted checkout opened at the payment provider; nothing is paid until the provider confirms it.':['The payment page was opened. Nothing is paid until the provider confirms it.','فُتحت صفحة الدفع. لا يُعد شيء مدفوعًا حتى يؤكده المزوّد.'],
  'Commercial customer record only; no operational tenant created.':['Customer record only. No company workspace was created.','سجل عميل فقط. لم تُنشأ مساحة عمل للشركة.'],
  'Pending collection and deployment confirmation; no permit entitlements changed.':['Awaiting payment and setup. No permit rights changed.','بانتظار الدفع والتجهيز. لم تتغير أي صلاحيات للتصاريح.'],
  'Preview record only; not a tax invoice or an email delivery.':['Invoice record only. Not a tax invoice, and no email was sent.','سجل فاتورة فقط. ليس فاتورة ضريبية ولم يُرسل بريد.'],
  'Invoice record queued for the customer contact (not a tax invoice).':['Invoice email prepared for the customer contact. Not a tax invoice.','جُهّز بريد الفاتورة لجهة التواصل. ليست فاتورة ضريبية.'],
  'The reference does not match the invoice.':['The payment reference does not match the invoice.','مرجع الدفعة لا يطابق الفاتورة.'],
  'The currency does not match the invoice.':['The currency does not match the invoice.','العملة لا تطابق الفاتورة.'],
  'The amount does not match the invoice.':['The amount does not match the invoice.','المبلغ لا يطابق الفاتورة.'],
  'The invoice was already paid; this payment needs a manual refund review.':['The invoice was already paid. Review this extra payment for a refund.','الفاتورة مدفوعة مسبقًا. راجع هذه الدفعة الإضافية لاحتمال ردّها.'],
  'This provider payment was already recorded.':['This payment was already recorded.','هذه الدفعة مسجّلة مسبقًا.'],
  'Unknown checkout session.':['The payment does not belong to a known payment page.','الدفعة لا تتبع صفحة دفع معروفة.']};
 const LATE=' (found by reconciliation, no webhook had arrived)';
 function noteText(note){const late=note.endsWith(LATE),m=notes[late?note.slice(0,-LATE.length):note];return m?say(...m)+(late?say(' Found by the periodic check.',' اكتُشفت بالفحص الدوري.'):''):note;}
 const free=(text,tag='p')=>{const n=E(tag,text,'sp-owner__free');n.dir='auto';return n;};
 const label=key=>labels[key]?say(...labels[key]):key;
 const status=key=>{const n=E('span',label(key),'sp-owner__status');n.dataset.state=key;return n;};
 const normalize=raw=>root.SafePermitOwnerContract.normalize(raw);
 const dirty=()=>!!content?.querySelector('form[data-dirty=true]');
 const company=id=>data.companies.find(c=>c.id===id),quote=id=>data.quotes.find(q=>q.id===id),leadState=id=>data.leadEvents.filter(e=>e.requestId===id).at(-1)?.status||'new';
 const requestName=r=>r.payload.company||r.payload.profile?.legalName||say('Company quotation request','طلب عرض سعر لشركة');
 const requestEmail=r=>r.payload.email||r.payload.profile?.billingEmail||'';
 const selected=()=>new URL(location.href).searchParams.get('id');
 const money=r=>{const f=new Intl.NumberFormat(arabic()?'ar-JO-u-nu-latn':'en',{style:'currency',currency:r.currency,currencyDisplay:arabic()?'code':'symbol'});const text=f.format(r.totalMinor/10**f.resolvedOptions().maximumFractionDigits).replace(/[\u200e\u200f]/g,'');return arabic()?'\u2066'+text+'\u2069':text;};
 const day=v=>v?new Intl.DateTimeFormat(arabic()?'ar-JO-u-nu-latn':'en',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(v.length===10?v+'T00:00:00Z':v)):say('Not set','غير محدد');
 function show(en,ar,error=false){message={en,ar,error};feedback.textContent=say(en,ar);feedback.dataset.error=String(error);feedback.focus();}
 function error(e){
  const map={IDEMPOTENCY_CONFLICT:['This request was already sent with different details. Reload and try again.','أُرسل هذا الطلب سابقًا بتفاصيل مختلفة. أعد التحميل وحاول مجددًا.'],OWNER_REQUIRED:['Owner session ended or a company session is active. Sign in again as the platform owner.','انتهت جلسة المالك أو توجد جلسة شركة. سجّل الدخول مجددًا كمالك المنصة.'],COMPANY_SESSION_ACTIVE:['Sign out from the company workspace first. A company Admin session does not grant owner access. No company session was changed.','سجّل الخروج من مساحة الشركة أولًا. جلسة أدمن الشركة لا تمنح دخول المالك. لم نغيّر جلسة شركتك.'],CONTACT_FIRST:['Record contact with this lead before creating the customer record.','وثّق التواصل مع صاحب الطلب قبل إنشاء سجل العميل.'],ALREADY_EXISTS:['This record already exists. Refresh the list instead of creating a duplicate.','السجل موجود مسبقًا. حدّث القائمة بدل إنشاء نسخة مكررة.'],ALREADY_LINKED:['This company or company billing account is already linked. No change was made.','الشركة أو حساب الفوترة مرتبط مسبقًا. لم يتم التغيير.'],INVALID_TRANSITION:['This action is no longer available for the current state. Refresh and review the record.','الإجراء غير متاح للحالة الحالية. حدّث الصفحة وراجع السجل.'],QUOTE_EXPIRED:['The quotation validity ended. Prepare a new quotation; do not record an expired acceptance.','انتهت صلاحية العرض. جهّز عرضًا جديدًا بدل توثيق قبول عرض منتهٍ.'],ACCEPT_QUOTE_FIRST:['Record the customer’s acceptance before creating the agreement.','وثّق قبول العميل قبل إنشاء الاتفاق.'],AGREEMENT_OVERLAP:['This company already has an agreement covering these dates. Choose a non-overlapping renewal period.','للشركة اتفاق يغطي هذه المدة. اختر فترة تجديد غير متداخلة.'],PAYMENT_FIRST:['Record payment against the invoice before confirming setup.','وثّق التحصيل على الفاتورة قبل تأكيد التجهيز.'],DUPLICATE_REFERENCE:['This transfer reference is already recorded. Do not record it twice.','مرجع التحويل موثّق مسبقًا. لا تسجّله مرتين.'],DATE_INVALID:['Review the dates: validity and invoice due date cannot be past, payment cannot be future, and setup must be within the agreement period.','راجع التواريخ: صلاحية العرض والاستحقاق لا تكون بالماضي، والتحصيل لا يكون بالمستقبل، والتجهيز ضمن فترة الاتفاق.'],INVALID_INPUT:['Check the required fields, amount precision and evidence length. Keep your inputs and retry.','تحقّق من الحقول المطلوبة ودقة المبلغ وطول التوثيق، ثم حاول مجددًا.']};
  const m=map[e.code]||['Could not save or load these records. What you entered is still here. Check the connection, then try again.','تعذّر حفظ أو تحميل السجلات. ما أدخلته ما زال موجودًا. تحقّق من الاتصال وحاول مجددًا.'];show(...m,true);
 }
 function translate(){const sidebar=document.getElementById('ownerSidebar');if(sidebar)sidebar.setAttribute('aria-label',say('Platform owner navigation','التنقل في مساحة مالك المنصة'));['ownerMenuClose','ownerBackdrop'].forEach(id=>document.getElementById(id)?.setAttribute('aria-label',say('Close navigation','إغلاق التنقل')));document.querySelectorAll('[data-owner-en]').forEach(n=>n.textContent=arabic()?n.dataset.ownerAr:n.dataset.ownerEn);if(message){feedback.textContent=say(message.en,message.ar);}if(data&&!busy){const values=[...content.querySelectorAll('form')].map(f=>({id:f.id,dirty:f.dataset.dirty,fields:[...f.elements].filter(n=>n.name).map(n=>({name:n.name,value:n.value,checked:n.checked,error:n.dataset.ownerErrorId?document.getElementById(n.dataset.ownerErrorId)?.textContent:null})),checked:f.dataset.checked}));render();values.forEach(v=>{const f=document.getElementById(v.id);if(f){f.dataset.dirty=v.dirty||'false';v.fields.forEach(p=>{const n=f.elements[p.name];if(n){n.value=p.value;if(n.type==='checkbox')n.checked=p.checked;if(p.error){const own=v.checked&&fieldProblem(n);applyFieldErrors(f,{fieldErrors:{[p.name]:own||p.error}},false);}}});if(v.checked)f.dataset.checked='true';}});}}
  /* Every commercial page opens with where it sits in the cycle and what it holds now. */
 const CYCLE=[['requests','Requests','الطلبات'],['companies','Customers','العملاء'],['quotes','Quotations','العروض'],['subscriptions','Agreements','الاتفاقات'],['invoices','Invoices','الفواتير']];
 const PURPOSE={requests:['Contact each new request, then add the company as a customer.','تواصل مع كل طلب جديد، ثم أضف الشركة كعميل.'],companies:['Your commercial customers and what each one is waiting for.','عملاؤك التجاريون وما ينتظره كل عميل.'],quotes:['Prepare a quotation, send it, then record the customer’s answer.','جهّز عرض السعر وأرسله، ثم وثّق رد العميل.'],subscriptions:['Agreements made from accepted quotations, their setup and renewal.','الاتفاقات الناتجة عن العروض المقبولة، وتجهيزها وتجديدها.'],invoices:['One invoice per agreement, and how each one was paid.','فاتورة لكل اتفاق، وكيف دُفعت كل فاتورة.']};
 function overview(current){
  const by=(list,status)=>list.filter(x=>x.status===status).length,leads=status=>data.requests.filter(r=>leadState(r.id)===status).length;
  const tiles={
   requests:()=>[['New','جديدة',leads('new')],['Contacted','تم التواصل',leads('contacted')+leads('demo-done')],['Closed','مغلقة',leads('closed')]],
   companies:()=>[['Customers','العملاء',data.companies.length],['With an agreement','لديهم اتفاق',data.companies.filter(c=>data.subscriptions.some(x=>x.companyId===c.id)).length]],
   quotes:()=>[['Not sent','لم تُرسل',by(data.quotes,'draft')],['Awaiting answer','بانتظار الرد',by(data.quotes,'sent')],['Accepted','مقبولة',by(data.quotes,'accepted')],['Declined','مرفوضة',by(data.quotes,'declined')]],
   subscriptions:()=>[['Awaiting payment','بانتظار الدفع',by(data.subscriptions,'pending-payment')],['Awaiting setup','بانتظار التجهيز',by(data.subscriptions,'paid-awaiting-setup')],['Active','فعّالة',by(data.subscriptions,'active')]],
   invoices:()=>[['Unpaid','غير مدفوعة',by(data.invoices,'issued')],['Overdue','متأخرة',data.invoices.filter(overdue).length],['Payments recorded','دفعات مسجّلة',data.payments.length]]
  };
  if(!tiles[current])return;
  const box=E('div',undefined,'sp-owner__overview'),trail=E('nav',undefined,'sp-owner__cycle'),stats=E('dl',undefined,'sp-owner__stats');
  trail.setAttribute('aria-label',say('Commercial cycle','الدورة التجارية'));
  CYCLE.forEach(([key,en,ar])=>{const a=E('a',say(en,ar));a.href='../'+key+'/';if(key===current)a.setAttribute('aria-current','step');trail.append(a);});
  tiles[current]().forEach(([en,ar,count])=>{const tile=E('div');tile.append(E('dt',say(en,ar)),E('dd',String(count)));stats.append(tile);});
  box.append(trail,E('p',say(...PURPOSE[current]),'sp-owner__purpose'),stats);
  if(current==='invoices'&&data.invoices.length)box.append(collected());
  content.prepend(box);
 }
 // Each currency keeps its own row: amounts in different currencies are never added together.
 function collected(){
  const wrap=E('div',undefined,'sp-owner__table sp-owner__collected'),t=E('table'),head=E('tr'),thead=E('thead'),body=E('tbody'),sum=(list,currency)=>money({currency,totalMinor:list.reduce((a,r)=>a+r.totalMinor,0)});
  const heads=[say('Currency','العملة'),say('Confirmed by the provider','بتأكيد مزوّد الدفع'),say('Recorded by you','سجّلتها بنفسك'),say('Still unpaid','غير مدفوع')];
  heads.forEach(h=>{const th=E('th',h);th.scope='col';head.append(th);});thead.append(head);
  ['JOD','USD'].filter(c=>data.invoices.some(i=>i.currency===c)).forEach(c=>{const paid=data.payments.filter(p=>p.currency===c),tr=E('tr');
   [c,sum(paid.filter(online),c),sum(paid.filter(p=>!online(p)),c),sum(data.invoices.filter(i=>i.currency===c&&i.status==='issued'),c)].forEach((v,i)=>{const td=E(i?'td':'th',undefined);if(!i)td.scope='row';td.dataset.label=heads[i];td.append(E('span',v));tr.append(td);});body.append(tr);});
  t.append(E('caption',say('Collection by currency','التحصيل حسب العملة')),thead,body);wrap.append(t);return wrap;
 }
 function section(title){const s=E('section',undefined,'sp-owner__section');s.append(E('h2',title));content.append(s);return s;}
 let ownerSecurity = null, ownerDevices = null;
 /** The fingerprint or face module, or null where the installation has it switched off. Loaded here because the owner profile page does not carry shared.js. */
 function loadPasskeys() {
  return new Promise(resolve => {
   if (root.SafePermitPasskeys) { resolve(); return; }
   const item = E('script');
   item.src = new URL('../../shared/js/passkeys.js', location.href).href;
   item.onload = item.onerror = resolve;
   document.head.append(item);
  }).then(() => root.SafePermitPasskeys ? root.SafePermitPasskeys.ready() : null);
 }
 function profileView() {
  const preview = false; // there is no browser-only owner preview any more
  const role = say('Platform owner', 'مالك المنصة');
  const missing = say('Not provided', 'غير متوفر');
  const name = !preview && typeof data.displayName === 'string' ? data.displayName.trim().slice(0, 80) : '';
  const email = !preview && typeof data.email === 'string' ? data.email.trim().slice(0, 254) : '';
  const expiresAt = typeof data.expiresAt === 'string' || typeof data.expiresAt === 'number'
   ? new Date(data.expiresAt) : null;
  const expiry = expiresAt && Number.isFinite(expiresAt.getTime())
   ? new Intl.DateTimeFormat(arabic() ? 'ar-JO-u-nu-latn' : 'en', {dateStyle: 'medium', timeStyle: 'short'}).format(expiresAt)
   : missing;
  const panel = section(say('Account information', 'معلومات الحساب'));
  panel.classList.add('sp-owner__profile');
  if (preview) panel.append(E('p', say('You are viewing the local owner preview. Name and password changes become available after connecting an owner account.', 'أنت في معاينة المالك المحلية. يتاح تعديل الاسم وكلمة المرور بعد ربط حساب المالك.'), 'sp-owner__muted'));
  const fields = [[say('Role', 'الدور'), role]];
  if (!preview) {
   fields.unshift([say('Display name', 'الاسم الظاهر'), name || missing]);
   const verification = !email || typeof data.emailVerified !== 'boolean' ? missing
    : data.emailVerified ? say('Verified', 'تم التحقق') : say('Pending verification', 'بانتظار التحقق');
   fields.push([say('Sign-in email', 'بريد تسجيل الدخول'), email || missing], [say('Email verification', 'التحقق من البريد'), verification]);
  }
  profileDetails(panel, fields);
  const canEdit = !preview && typeof access.updateProfile === 'function';
  if (canEdit) {
   const displayForm = profileForm(panel, 'displayName', 'updateProfile', ['Save name', 'حفظ الاسم'], ['Display name updated.', 'تم تحديث الاسم الظاهر.'], f => {
    const displayName = f.elements.displayName.value.trim();
    if (!displayName) {
     profileFieldError(f, 'displayName', say('Enter a display name.', 'أدخل اسمًا ظاهرًا.'));
     return;
    }
    return {displayName};
   });
   const displayName = field(displayForm, 'displayName', say('Edit display name', 'تعديل الاسم الظاهر'));
   displayName.maxLength = 80;
   displayName.autocomplete = 'name';
   displayName.defaultValue = name;
  }

  const security = section(say('Security and current session', 'الأمان والجلسة الحالية'));
  profileDetails(security, [
   [say('Session', 'الجلسة'), preview ? say('Local preview', 'معاينة محلية') : say('Owner account', 'حساب المالك')],
   [say('Session expires', 'انتهاء الجلسة'), expiry]
  ]);
  const endSession = E('button', preview ? say('Exit preview', 'إنهاء المعاينة') : say('End current session', 'إنهاء الجلسة الحالية'), 'sp-btn sp-btn--secondary');
  endSession.type = 'button';
  endSession.addEventListener('click', () => document.getElementById('ownerSignOut').click());
  security.append(endSession);
  // Two-step sign-in: one panel for the life of the page, re-attached on every render (a language change re-renders this view) so an
  // open flow or the one-time recovery codes are never lost to a re-render. It hides itself where the switch is off.
  if (!preview && root.SafePermitAccountSecurity) {
   ownerSecurity = ownerSecurity || root.SafePermitAccountSecurity.create({signInUrl: new URL('../login/', location.href).href});
   content.append(ownerSecurity.element);
  }
  // The owner's fingerprint or face devices: also one panel for the life of the page. Nothing is added where the installation has it switched off.
  if (!preview) {
   const place = E('div');
   content.append(place);
   loadPasskeys().then(passkeys => {
    if (!passkeys || !place.isConnected) return;
    ownerDevices = ownerDevices || passkeys.panel({signInUrl: new URL('../login/', location.href).href});
    place.append(ownerDevices.element);
   });
  }
  if (preview || typeof access.changePassword !== 'function') return;
  security.append(E('h3', say('Change password', 'تغيير كلمة المرور')));
  const passwordForm = profileForm(security, 'password', 'changePassword', ['Change password', 'تغيير كلمة المرور'], ['Password updated.', 'تم تحديث كلمة المرور.'], f => {
   const {currentPassword, newPassword, confirmPassword} = f.elements;
   if (newPassword.value !== confirmPassword.value) {
    profileFieldError(f, 'confirmPassword', say('Passwords do not match.', 'كلمتا المرور غير متطابقتين.'));
    return;
   }
   return {currentPassword: currentPassword.value, newPassword: newPassword.value};
  });
  for (const [key, en, ar] of [
   ['currentPassword', 'Current password', 'كلمة المرور الحالية'],
   ['newPassword', 'New password', 'كلمة المرور الجديدة'],
   ['confirmPassword', 'Confirm new password', 'تأكيد كلمة المرور الجديدة']
  ]) {
   const input = field(passwordForm, key, say(en, ar), 'password');
   input.autocomplete = key === 'currentPassword' ? 'current-password' : 'new-password';
   input.maxLength = 128;
   if (key !== 'currentPassword') input.minLength = 8;
  }
 }
 function profileDetails(panel, fields) {
  const details = E('dl', undefined, 'sp-owner__details');
  for (const [title, value] of fields) {
   const field = E('div');
   const entry = E('dd');
   entry.append(E('bdi', value));
   field.append(E('dt', title), entry);
   details.append(field);
  }
  panel.append(details);
 }
 function profileFieldError(form, name, message) {
  applyFieldErrors(form, {fieldErrors: {[name]: message}});
 }
 function profileForm(panel, id, method, action, success, collect) {
  const form = E('form');
  form.id = 'owner-profile-' + id;
  form.method = 'post';
  form.noValidate = true;
  const button = E('button', say(...action), 'sp-btn sp-btn--primary');
  button.type = 'submit';
  const actions = E('div', undefined, 'sp-owner__form-actions');
  const reset = E('button', say('Cancel changes', 'إلغاء التعديلات'), 'sp-btn sp-btn--secondary');
  reset.type = 'reset';
  actions.append(reset);
  actions.append(button);
  form.append(E('div', undefined, 'sp-owner__fields'), actions);
  panel.append(form);
  form.addEventListener('input', () => {
   form.dataset.dirty = 'true';
   form.querySelectorAll('[aria-invalid=true]').forEach(clearFieldError);
  });
  form.addEventListener('reset', () => {
   form.dataset.dirty = 'false';
   form.querySelectorAll('[aria-invalid=true]').forEach(clearFieldError);
  });
  form.addEventListener('submit', async event => {
   event.preventDefault();
   if (busy || loading || !valid(form)) return;
   if ([...content.querySelectorAll('form[data-dirty=true]')].some(other => other !== form)) {
    show('Save or cancel changes in the other form first.', 'احفظ أو ألغِ التعديلات في النموذج الآخر أولًا.', true);
    return;
   }
   const payload = collect(form);
   if (!payload) return;
   busy = true;
   form.setAttribute('aria-busy', 'true');
   const controls = [...form.elements];
   controls.forEach(control => control.disabled = true);
   button.textContent = say('Saving…', 'جارٍ الحفظ…');
   try {
    const next = await access[method](payload);
    if (next?.scope !== 'platform-owner') throw Error('INVALID_OWNER_SESSION');
    data = next;
    render();
    show(...success);
   } catch (error) {
    if (error?.code === 'OWNER_REQUIRED') {
     content.replaceChildren();
     location.replace('../login/');
    } else if (id === 'password' && error?.code === 'CURRENT_PASSWORD') {
     profileFieldError(form, 'currentPassword', say('Current password is incorrect.', 'كلمة المرور الحالية غير صحيحة.'));
    } else if (id === 'password' && error?.code === 'PASSWORD_REUSED') {
     profileFieldError(form, 'newPassword', say('Choose a different password.', 'اختر كلمة مرور مختلفة.'));
    } else {
     show('Could not save the change. Review your entries and try again.', 'تعذّر حفظ التعديل. راجع المدخلات وحاول مجددًا.', true);
    }
   } finally {
    busy = false;
    form.removeAttribute('aria-busy');
    controls.forEach(control => control.disabled = false);
    button.textContent = say(...action);
   }
  });
  return form;
 }
 function link(en,ar,route,cls='sp-btn--secondary'){const a=E('a',say(en,ar),'sp-btn '+cls);a.href='../'+route;return a;}
 function select(id){const u=new URL(location.href);['request','company','quote','agreement'].forEach(k=>u.searchParams.delete(k));if(id)u.searchParams.set('id',id);else u.searchParams.delete('id');history.replaceState(null,'',u);}
 function open(record,name){const b=E('button',say('View details','عرض التفاصيل'),'sp-btn sp-btn--secondary');b.type='button';b.dataset.recordId=record.id;b.setAttribute('aria-label',say('View details: ','عرض التفاصيل: ')+name);b.addEventListener('click',()=>{if(held())return;select(record.id);render();const title=document.getElementById('ownerDetailTitle');title?.scrollIntoView({block:'center',behavior:'instant'});title?.focus({preventScroll:true});});return b;}
 function held(){if(!dirty()&&!busy)return false;show('Save or clear your edited form before opening another record.','احفظ النموذج الذي تعدّله أو امسحه قبل فتح سجل آخر.',true);return true;}
 const stack=(main,...more)=>{const n=E('div',undefined,'sp-owner__stack');n.append(main);more.filter(Boolean).forEach(m=>{if(m instanceof Node)n.append(m);else n.append(E('small',m));});return n;};
 function table(parent,heads,rows){
  if(!rows.length){const empty=E('div',undefined,'sp-owner__empty');const routes={requests:['No requests yet. They appear here when a company asks for a demo or a quotation.','لا توجد طلبات بعد. تظهر هنا عندما تطلب شركة تجربة أو عرض سعر.','requests/'],companies:['No customers yet. Contact a request first, then add the company.','لا يوجد عملاء بعد. تواصل مع صاحب طلب أولًا، ثم أضف الشركة.','requests/','Open requests','افتح الطلبات'],quotes:['No quotations yet. Add a customer before preparing one.','لا توجد عروض أسعار بعد. أضف عميلًا قبل تجهيز عرض.','companies/','Open customers','افتح العملاء'],subscriptions:['No agreements yet. Record the customer’s acceptance of a quotation first.','لا توجد اتفاقات بعد. وثّق قبول العميل لعرض السعر أولًا.','quotes/','Open quotations','افتح عروض الأسعار'],invoices:['No invoices yet. Record an accepted agreement before issuing its invoice.','لا توجد فواتير بعد. وثّق الاتفاق المقبول قبل إصدار فاتورته.','subscriptions/','Agreements and renewals','الاتفاقات والتجديدات'],audit:['The commercial history starts after the first saved action.','يبدأ السجل التجاري بعد أول إجراء محفوظ.','requests/','Open requests','افتح الطلبات']};const m=routes[view]||routes.requests;empty.append(E('p',view==='requests'&&filter?say('No requests match your search.','لا توجد طلبات تطابق بحثك.'):say(m[0],m[1])));if(m[3])empty.append(link(m[3],m[4],m[2]));parent.append(empty);return;}
  const wrap=E('div',undefined,'sp-owner__table');wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label',say('Records','السجلات'));const t=E('table'),caption=E('caption',say('Commercial records','السجلات التجارية'),'sp-sr-only'),thead=E('thead'),tr=E('tr');heads.forEach(h=>{const th=E('th',h);th.scope='col';tr.append(th);});thead.append(tr);t.append(caption,thead);const body=E('tbody');
  const rowNodes=rows.map(cells=>{const tr=E('tr');cells.forEach((value,i)=>{const td=E('td');td.dataset.label=heads[i];if(value instanceof Node)td.append(value);else td.append(E('span',String(value??'—')));tr.append(td);});const action=cells.find(v=>v instanceof Node&&v.dataset.recordId);if(action)tr.dataset.selected=String(action.dataset.recordId===selected());body.append(tr);return tr;});t.append(body);wrap.append(t);
  // A short list needs no search box.
  if(view!=='requests'&&rows.length>5){const tools=E('div',undefined,'sp-owner__table-tools'),l=E('label',say('Search these records','ابحث في هذه السجلات')),input=E('input'),count=E('p');input.type='search';input.id='owner-table-filter-'+tableSeq++;l.htmlFor=input.id;l.append(input);tools.append(l,count);const noMatches=E('p',say('No records match. Clear the search to show all records.','لا توجد سجلات مطابقة. امسح البحث لعرض جميع السجلات.'),'sp-owner__empty');noMatches.hidden=true;const apply=()=>{let visible=0;rowNodes.forEach(row=>{row.hidden=!row.textContent.toLowerCase().includes(input.value.trim().toLowerCase());if(!row.hidden)visible++;});count.textContent=say('Showing '+visible+' of '+rows.length,'عرض '+visible+' من '+rows.length);noMatches.hidden=visible!==0;};input.addEventListener('input',apply);apply();parent.append(tools,wrap,noMatches);}else parent.append(wrap);
 }
 function details(parent,values){const dl=E('dl',undefined,'sp-owner__details');values.filter(Boolean).forEach(([k,v])=>{const cell=E('div'),dd=E('dd');if(v instanceof Node)dd.append(v);else dd.append(E('bdi',v===undefined||v===null||v===''?'—':String(v)));cell.append(E('dt',k),dd);dl.append(cell);});parent.append(dl);}

 /* ---- One answer to "what does this record need now", used by the lists and by the open record. mine: the owner acts; wait: someone else does. ---- */
 const todayIso=()=>new Date().toISOString().slice(0,10),daysTo=v=>Math.round((Date.parse(v)-Date.parse(todayIso()))/86400000);
 const online=p=>/^online-/.test(p.method),overdue=i=>i.status==='issued'&&i.dueDate<todayIso();
 const agreementOf=q=>data.subscriptions.find(v=>v.quoteId===q.id),invoiceOf=v=>data.invoices.find(i=>i.subscriptionId===v.id),paymentOf=i=>data.payments.find(p=>p.invoiceId===i.id);
 const customerOf=r=>data.companies.find(c=>c.requestId===r.id)||(r.kind!=='demo'&&data.companies.find(c=>c.billingKey===r.owner))||null;
 const refused=i=>data.audit.filter(e=>e.type==='ONLINE_PAYMENT_REJECTED'&&e.entityId===i.id);
 const linkable=()=>data.requests.filter(r=>r.kind!=='demo'&&!data.companies.some(c=>c.billingKey===r.owner));
 const followed=v=>data.subscriptions.some(o=>o.companyId===v.companyId&&o.id!==v.id&&o.startDate>=v.endDate);
 const quoteOpen=q=>q.status==='accepted'?!agreementOf(q):['draft','sent'].includes(q.status)&&q.validUntil>=todayIso();
 const mine=(en,ar,go)=>({state:'mine',text:[en,ar],go}),wait=(en,ar,go)=>({state:'wait',text:[en,ar],go}),none=(en='Nothing is waiting.',ar='لا شيء معلّق.')=>({state:'none',text:[en,ar]});
 const NEXT={
  requests(r){const c=customerOf(r),lead=leadState(r.id),id=encodeURIComponent;
   if(lead==='closed')return none('Closed. Nothing is waiting.','مغلق. لا شيء معلّق.');
   if(c){const answer=data.quotes.find(q=>q.companyId===c.id&&q.createdAt>r.createdAt);const step=answer&&NEXT.quotes(answer);return step?{...step,go:step.go||['Open the quotation','افتح عرض السعر','quotes/?id='+id(answer.id)]}:mine('Prepare a quotation for this customer.','جهّز عرض سعر لهذا العميل.',['Prepare quotation','جهّز عرض السعر','quotes/?company='+id(c.id)]);}
   return lead==='new'?mine('Contact them, then record what happened.','تواصل معهم، ثم وثّق ما حدث.'):mine('Add the company as a customer.','أضف الشركة كعميل.',['Add as customer','أضف كعميل','companies/?request='+id(r.id)]);},
  companies(c){
   if(!c.billingKey&&linkable().length)return mine('Link the company’s billing account so it sees its quotations and invoices.','اربط حساب فوترة الشركة لترى عروضها وفواتيرها.');
   const list=data.quotes.filter(q=>q.companyId===c.id).sort((a,b)=>a.createdAt<b.createdAt?1:-1),steps=list.map(q=>NEXT.quotes(q)),newest=list[0];
   return steps.find(s=>s.state==='mine')||steps.find(s=>s.state==='wait')||(!newest||(!agreementOf(newest)&&!quoteOpen(newest))?mine('Prepare a quotation.','جهّز عرض سعر.',['Prepare quotation','جهّز عرض السعر','quotes/?company='+encodeURIComponent(c.id)]):none());},
  quotes(q){const here='quotes/?id='+encodeURIComponent(q.id),again=['Prepare a new quotation','جهّز عرضًا جديدًا','quotes/?company='+encodeURIComponent(q.companyId)],late=q.validUntil<todayIso();
   if(q.status==='accepted'){const v=agreementOf(q);return v?NEXT.subscriptions(v):mine('Record the agreement.','وثّق الاتفاق.',['Record agreement','وثّق الاتفاق','subscriptions/?quote='+encodeURIComponent(q.id)]);}
   if(q.status==='declined')return {...none('The customer declined it.','رفضه العميل.'),go:again};
   if(late)return {...none('Its validity ended without an accepted answer.','انتهت صلاحيته دون قبول.'),go:again};
   return q.status==='draft'?mine('Send it to the customer, then record that you sent it.','أرسله إلى العميل، ثم وثّق الإرسال.',['Open the quotation','افتح عرض السعر',here]):wait('Waiting for the customer’s written answer.','بانتظار رد العميل المكتوب.',['Open the quotation','افتح عرض السعر',here]);},
  subscriptions(v){const i=invoiceOf(v),here='subscriptions/?id='+encodeURIComponent(v.id);
   if(!i)return mine('Issue the invoice for this agreement.','أصدر فاتورة هذا الاتفاق.',['Issue invoice','أصدر الفاتورة','invoices/?agreement='+encodeURIComponent(v.id)]);
   if(v.status==='pending-payment')return NEXT.invoices(i);
   if(v.status==='paid-awaiting-setup')return v.startDate>todayIso()?wait('Paid. Setup can be recorded from '+day(v.startDate)+'.','مدفوع. يمكن توثيق التجهيز من '+day(v.startDate)+'.',['Open the agreement','افتح الاتفاق',here]):v.endDate<=todayIso()?none('The period ended before setup was recorded.','انتهت المدة قبل توثيق التجهيز.'):mine('Paid. Set up the company, then record it.','مدفوع. جهّز الشركة، ثم وثّق التجهيز.',['Record setup','وثّق التجهيز',here]);
   if(daysTo(v.endDate)<=30&&!followed(v)){const q=data.quotes.find(x=>x.companyId===v.companyId&&x.createdAt>v.createdAt&&quoteOpen(x));return q?NEXT.quotes(q):mine('Prepare the renewal quotation.','جهّز عرض سعر التجديد.',['Prepare quotation','جهّز عرض السعر','quotes/?company='+encodeURIComponent(v.companyId)]);}
   return none();},
  invoices(i){const v=data.subscriptions.find(x=>x.id===i.subscriptionId),go=['Open the invoice','افتح الفاتورة','invoices/?id='+encodeURIComponent(i.id)];
   if(i.status==='paid')return v.status==='paid-awaiting-setup'?NEXT.subscriptions(v):none('Paid. Nothing is waiting.','مدفوعة. لا شيء معلّق.');
   if(refused(i).length)return mine('An online payment was not accepted. Review it before asking the customer to pay again.','لم تُقبل دفعة إلكترونية. راجعها قبل أن تطلب من العميل الدفع مجددًا.',go);
   if(!company(i.companyId)?.billingKey)return mine('The company cannot see this invoice yet. Link its billing account.','لا ترى الشركة هذه الفاتورة بعد. اربط حساب فوترتها.',['Open the customer','افتح العميل','companies/?id='+encodeURIComponent(i.companyId)]);
   return overdue(i)?mine('Overdue. Follow up the payment with the customer.','متأخرة. تابع الدفع مع العميل.',go):wait('Waiting for the customer’s payment.','بانتظار دفع العميل.',go);}
 };
 const nextText=(kind,r)=>say(...NEXT[kind](r).text);

 /* ---- An open record: state, next step, linked records, facts, then the one form that belongs to its stage. ---- */
 function record(kind,r,title,state){
  const s=E('section',undefined,'sp-owner__panel sp-owner__record');s.id='ownerDetail';s.setAttribute('aria-labelledby','ownerDetailTitle');
  const head=E('div',undefined,'sp-owner__record-head'),h=E('h2',title),close=E('button',say('Close record','أغلق السجل'),'sp-btn sp-btn--secondary');h.id='ownerDetailTitle';h.tabIndex=-1;close.type='button';close.id='ownerDetailClose';
  close.addEventListener('click',()=>{if(held())return;const id=r.id;select(null);render();content.querySelector('[data-record-id="'+CSS.escape(id)+'"]')?.focus();});
  const name=E('div');name.append(h,state);head.append(name,close);s.append(head);
  const next=NEXT[kind](r),line=E('div',undefined,'sp-owner__next');line.id='ownerNext';line.dataset.state=next.state;
  const words=E('p');words.append(E('strong',next.state==='mine'?say('Your next step: ','خطوتك التالية: '):next.state==='wait'?say('Waiting: ','قيد الانتظار: '):say('Status: ','الحالة: ')),E('span',say(...next.text)));line.append(words);
  if(next.go&&next.go[2]!==kind+'/?id='+encodeURIComponent(r.id))line.append(link(next.go[0],next.go[1],next.go[2],next.state==='mine'?'sp-btn--primary':'sp-btn--secondary'));
  s.append(line);related(s,kind,r);content.append(s);return s;
 }
 const shortNumber=n=>/^INV-[0-9A-F]{8}-/i.test(n)?n.slice(0,12):n;
 const period=v=>day(v.startDate)+' – '+day(v.endDate);
 function related(box,kind,r){
  const c=kind==='companies'?r:kind==='requests'?customerOf(r):company(r.companyId);if(!c)return;
  const quotes=kind==='quotes'?[r]:kind==='subscriptions'||kind==='invoices'?[quote(r.quoteId)]:kind==='requests'?data.quotes.filter(q=>q.companyId===c.id&&q.createdAt>r.createdAt):data.quotes.filter(q=>q.companyId===c.id);
  const agreements=quotes.map(agreementOf).filter(Boolean),invoices=agreements.map(invoiceOf).filter(Boolean),asked=kind==='requests'?r:data.requests.find(x=>x.id===c.requestId);
  const rows=[[ 'requests',say('Request','الطلب'),asked,day(asked.createdAt),label(leadState(asked.id))],['companies',say('Customer','العميل'),c,c.name,''],...quotes.map(q=>['quotes',say('Quotation','عرض السعر'),q,money(q),label(q.status)]),...agreements.map(v=>['subscriptions',say('Agreement','الاتفاق'),v,period(v),label(v.status)]),...invoices.map(i=>['invoices',say('Invoice','الفاتورة'),i,shortNumber(i.number),collectionText(i)])];
  const nav=E('nav',undefined,'sp-owner__related'),list=E('ul');nav.setAttribute('aria-label',say('Linked records','السجلات المرتبطة'));
  rows.forEach(([route,name,x,text,state])=>{const li=E('li'),self=route===kind&&x.id===r.id,a=E(self?'span':'a');a.append(E('small',name),E('bdi',text));if(state)a.append(E('small',state));if(self)a.setAttribute('aria-current','true');else a.href='../'+route+'/?id='+encodeURIComponent(x.id);li.append(a);list.append(li);});
  nav.append(list);box.append(nav);
 }
 // The part of the audit trail that belongs to this record.
 function history_(box,ids){
  const rows=data.audit.filter(e=>ids.includes(e.entityId)).reverse();if(!rows.length)return;
  const d=E('details',undefined,'sp-owner__history'),list=E('ul');d.append(E('summary',say('History of this record ('+rows.length+')','سجل هذا القيد ('+rows.length+')')));
  rows.forEach(e=>{const li=E('li');li.append(E('strong',events[e.type]?say(...events[e.type]):e.type),E('small',moment(e.at)),free(noteText(e.note),'p'));list.append(li);});d.append(list);box.append(d);
 }
 const moment=v=>new Intl.DateTimeFormat(arabic()?'ar-JO-u-nu-latn':'en',{dateStyle:'medium',timeStyle:'short'}).format(new Date(v));
 // Creating a record stays folded under the list unless it is the thing to do now.
 function create(title,openNow){
  const d=E('details',undefined,'sp-owner__panel sp-owner__create'),s=E('summary');d.id='ownerCreate';s.append(E('h2',title));d.append(s);
  d.open=createOpen===null?!!openNow:createOpen;d.addEventListener('toggle',()=>{createOpen=d.open;});content.append(d);return d;
 }
 const wanted=(key,list)=>{const id=new URL(location.href).searchParams.get(key);return list.some(r=>r.id===id)?id:'';};
 function field(form,name,title,type='text',options){const label=E('label',undefined,'sp-owner__field'+(type==='textarea'?' sp-owner__wide':''));label.htmlFor=form.id+'-'+name;label.append(E('span',title));let n;
  if(type==='select'){n=E('select');n.append(new Option(say('Choose…','اختر…'),''));options.forEach(([v,t])=>n.append(new Option(t,v)));}
  else if(type==='textarea')n=E('textarea');else{n=E('input');n.type=type;}
  n.id=form.id+'-'+name;n.name=name;n.required=true;if(['text','email'].includes(type))n.maxLength=type==='email'?100:120;if(type==='textarea'){n.minLength=10;n.maxLength=name==='scope'?1200:500;}if(type==='number'){n.min='1';n.max=name==='users'?'100000':'10000';n.step='1';}label.append(n);form.querySelector('.sp-owner__fields').append(label);return n;
 }
 // With one possible answer there is nothing to choose, so no list is shown.
 function choice(form,name,title,states){if(states.length>1)return field(form,name,title,'select',states.map(s=>[s,label(s)]));const n=E('input');n.type='hidden';n.name=name;n.value=n.defaultValue=states[0];form.append(n);return n;}
 // Messages in the page's own language; the browser's own bubbles follow the browser's language instead.
 function fieldProblem(n){
  const v=n.validity,value=n.value.trim();
  if(n.type==='checkbox')return n.required&&!n.checked?say('Tick this box to confirm.','ضع علامة هنا للتأكيد.'):'';
  if(v.badInput)return say('Enter a valid value.','أدخل قيمة صحيحة.');
  if(n.required&&!value)return n.tagName==='SELECT'?say('Choose from the list.','اختر من القائمة.'):say('This field is required.','هذا الحقل مطلوب.');
  if(v.typeMismatch)return say('Enter a full email address, such as name@company.com.','أدخل بريدًا إلكترونيًا كاملًا، مثل name@company.com.');
  if(n.minLength>0&&value.length<n.minLength)return say('Write at least '+n.minLength+' characters.','اكتب '+n.minLength+' أحرف على الأقل.');
  if(n.type==='date'&&v.rangeUnderflow)return say('Choose '+day(n.min)+' or later.','اختر '+day(n.min)+' أو بعده.');
  if(n.type==='date'&&v.rangeOverflow)return say('Choose '+day(n.max)+' or earlier.','اختر '+day(n.max)+' أو قبله.');
  if(v.rangeUnderflow||v.rangeOverflow||v.stepMismatch)return say('Enter a whole number from '+n.min+' to '+n.max+'.','أدخل عددًا صحيحًا من '+n.min+' إلى '+n.max+'.');
  return '';
 }
 function valid(f){const problems={};[...f.elements].filter(n=>n.name&&n.type!=='hidden').forEach(n=>{const text=fieldProblem(n);if(text)problems[n.name]=text;else clearFieldError(n);});f.dataset.checked='true';applyFieldErrors(f,{fieldErrors:problems});return !Object.keys(problems).length;}
 const CREATES=['createCompany','createQuote','createSubscription','issueInvoice'];
 function form(parent,title,method,submitText,make){if(title)parent.append(E('h3',title));const f=E('form'),fields=E('div',undefined,'sp-owner__fields'),button=E('button',submitText,'sp-btn sp-btn--primary');button.type='submit';f.id='owner-form-'+method;f.noValidate=true;f.append(fields);parent.append(f);const collect=make(f);const actions=E('div',undefined,'sp-owner__form-actions'),reset=E('button',say('Clear form','مسح النموذج'),'sp-btn sp-btn--secondary');reset.type='reset';actions.append(reset,button);f.append(actions);f.addEventListener('input',e=>{f.dataset.dirty='true';clearFieldError(e.target);});f.addEventListener('change',()=>f.dataset.dirty='true');f.addEventListener('reset',()=>{f.dataset.dirty='false';delete f.dataset.checked;f.querySelectorAll('[aria-invalid=true]').forEach(clearFieldError);});const keyId=method+':'+(selected()||'new');if(!formKeys.has(keyId))formKeys.set(keyId,crypto.randomUUID());const key=formKeys.get(keyId);
  f.addEventListener('submit',async event=>{event.preventDefault();if(busy||!valid(f))return;const payload=collect();if(!payload)return;if([...content.querySelectorAll('form[data-dirty=true]')].some(other=>other!==f)){show('Save or clear the other edited form first.','احفظ النموذج الآخر الذي تعدّله أو امسحه أولًا.',true);return;}busy=true;const old=[...document.querySelectorAll('button,input,select,textarea')].map(n=>[n,n.disabled]);old.forEach(([n])=>n.disabled=true);f.setAttribute('aria-busy','true');const saveLabel=button.textContent;button.textContent=say('Saving…','جارٍ الحفظ…');let saved=false;
   // A new record opens straight away, so its own next step is the first thing shown.
   try{const stored=await repo[method](payload,key);saved=true;data=normalize(await repo.snapshot());f.dataset.dirty='false';formKeys.delete(keyId);if(CREATES.includes(method)&&typeof stored?.id==='string'){createOpen=null;select(stored.id);}render();show('Saved. No email was sent and no company access was changed.','تم الحفظ. لم يُرسل بريد ولم تتغير أي صلاحيات للشركة.');}
   catch(e){if(saved)show('Saved, but the list could not reload. Refresh to inspect it, or retry with the same request.','تم الحفظ، لكن تعذّر تحديث القائمة. حدّث الصفحة لمراجعته أو أعد المحاولة بنفس الطلب.',true);else{error(e);applyFieldErrors(f,e);}}finally{busy=false;old.forEach(([n,disabled])=>{if(n.isConnected)n.disabled=disabled;});f.removeAttribute('aria-busy');if(button.isConnected)button.textContent=saveLabel;}
  });return f;
 }
 function clearFieldError(n){if(!n?.name)return;n.removeAttribute('aria-invalid');const id=n.dataset.ownerErrorId;if(id){document.getElementById(id)?.remove();n.removeAttribute('aria-describedby');delete n.dataset.ownerErrorId;}}
 function applyFieldErrors(f,e,focus=true){let first;Object.entries(e.fieldErrors||{}).forEach(([name,message])=>{const n=f.elements[name];if(!n||typeof message!=='string')return;clearFieldError(n);const id=(n.id||f.id+'-'+name)+'-error',hint=E('small',message.slice(0,500),'sp-owner__field-error');hint.id=id;n.setAttribute('aria-invalid','true');n.setAttribute('aria-describedby',id);n.dataset.ownerErrorId=id;(n.type==='checkbox'?n.parentElement:n).after(hint);first=first||n;});if(first){const box=f.closest('details');if(box)box.open=true;}if(first&&focus)setTimeout(()=>first.focus(),0);}
 async function refreshRecords(initial=false){if(loading||busy)return;if(!initial&&dirty()){show('Save or clear your edited form before refreshing.','احفظ النموذج الذي تعدّله أو امسحه قبل تحديث السجلات.',true);return;}loading=true;const state=document.getElementById('ownerLoadState'),text=document.getElementById('ownerLoadMessage'),retry=document.getElementById('ownerRetry'),button=document.getElementById('ownerRefresh');state.hidden=false;state.dataset.error='false';state.setAttribute('role','status');text.dataset.ownerEn=isProfile?'Loading owner profile…':'Loading commercial records…';text.dataset.ownerAr=isProfile?'جارٍ تحميل ملف المالك…':'جارٍ تحميل السجلات التجارية…';text.textContent=say(text.dataset.ownerEn,text.dataset.ownerAr);retry.hidden=true;button.disabled=true;content.setAttribute('aria-busy','true');
  try{const session=await access.getSession();if(!session||(isProfile&&session.scope!=='platform-owner'))throw Object.assign(Error('OWNER_REQUIRED'),{code:'OWNER_REQUIRED'});data=isProfile?session:normalize(await repo.snapshot());render();content.hidden=false;state.hidden=true;}
  catch(e){data=null;content.replaceChildren();content.hidden=true;state.dataset.error='true';state.setAttribute('role','alert');text.dataset.ownerEn=isProfile?'The owner profile could not be loaded.':'Records could not be loaded. No unavailable records are shown as empty or safe.';text.dataset.ownerAr=isProfile?'تعذّر تحميل ملف المالك.':'تعذّر تحميل السجلات. لا نعرض البيانات غير المتاحة كأنها قائمة فارغة.';text.textContent=say(text.dataset.ownerEn,text.dataset.ownerAr);retry.hidden=false;error(e);}
  finally{loading=false;button.disabled=false;content.removeAttribute('aria-busy');}
 }
 function check(form,en,ar){const label=E('label',undefined,'sp-owner__check'),n=E('input');n.type='checkbox';n.name='acknowledgment';n.id=form.id+'-acknowledgment';n.required=true;label.append(n,E('span',say(en,ar)));form.append(label);}
 const PACKAGES={essential:['Essential','أساسية'],business:['Business','أعمال'],enterprise:['Enterprise','مؤسسات']};
 const packageName=key=>PACKAGES[key]?say(...PACKAGES[key]):say('Not stated','غير محدد');
 // The package a request names: company requests carry it as a field, demo requests as the first line of the note.
 const requestPackage=r=>r.payload.plan||/^Plan: (essential|business|enterprise)(\n|$)/.exec(r.payload.needs||'')?.[1]||'';
 const requestKind=r=>r.kind==='demo'&&requestPackage(r)?say('Quotation request from the website','طلب عرض سعر من الموقع'):label(r.kind);
 function renewalText(v){const left=daysTo(v.endDate);
  if(followed(v))return say('Next agreement recorded','الاتفاق التالي مسجَّل');if(left<=0)return say('Ended · no renewal recorded','انتهى · لا تجديد مسجَّل');return left<=30?say('Due in '+left+' days','يستحق التجديد خلال '+left+' يومًا'):say(left+' days left','بقي '+left+' يومًا');}
 const collectionText=i=>overdue(i)?say('Overdue','متأخرة'):label(i.status);
 const collection=i=>{const n=status(i.status);if(overdue(i)){n.textContent=collectionText(i);n.dataset.state='overdue';}return n;};
 // Who stands behind a payment: the provider confirmed it, or the owner checked the bank and recorded it.
 const confirmedBy=p=>p.method==='online-paypal'?say('PayPal, confirmed by PayPal','باي بال، بتأكيد باي بال'):p.method==='online-card'?say('Online card, confirmed by the provider','بطاقة إلكترونيًا، بتأكيد المزوّد'):say('Bank transfer, recorded by you','حوالة بنكية سجّلتها بنفسك');
 const progress=(badge,kind,r)=>stack(badge,nextText(kind,r));
 function requestView(){
  const r=data.requests.find(r=>r.id===selected());
  if(r){const box=record('requests',r,requestName(r),status(leadState(r.id)));const words=(r.payload.needs||'').replace(/^Plan: (essential|business|enterprise)(\n|$)/,'').trim(),demo=r.kind==='demo';
   details(box,[[say('Request','الطلب'),requestKind(r)],[say('Plan asked about','الباقة المطلوبة'),packageName(requestPackage(r))],[say('Received','تاريخ الوصول'),day(r.createdAt)],demo&&[say('Contact name','اسم جهة التواصل'),r.payload.name],[say('Email','البريد'),requestEmail(r)],demo&&r.payload.phone&&[say('Phone','الهاتف'),r.payload.phone],demo&&[say('Expected sites and users','المواقع والمستخدمون المتوقعون'),scopeText(r.payload.sites,r.payload.people)]]);
   if(words)box.append(E('h3',say('What they wrote','ما كتبوه')),free(words));
   const last=data.leadEvents.filter(e=>e.requestId===r.id).at(-1);if(last)box.append(E('h3',say('Last follow-up','آخر متابعة')),free(last.note));
   if(!customerOf(r)&&!demo&&data.companies.some(c=>!c.billingKey))box.append(E('p',say('Already a customer? Open the customer record and link this request there instead of adding the company twice.','شركة لديها سجل عميل؟ افتح سجلها واربط هذا الطلب هناك بدل إضافتها مرتين.'),'sp-owner__muted'));
   const states={new:['contacted','closed'],contacted:['demo-done','closed'],'demo-done':['closed'],closed:[]}[leadState(r.id)];
   if(states.length)form(box,leadState(r.id)==='new'?say('Record the contact','وثّق التواصل'):say('Record another follow-up','وثّق متابعة أخرى'),'updateLead',say('Save follow-up','احفظ المتابعة'),f=>{const status=choice(f,'status',say('What happened','ما الذي حدث'),states),note=field(f,'note',say('Short note (10+ characters)','ملاحظة قصيرة (10 أحرف فأكثر)'),'textarea');return ()=>({requestId:r.id,status:status.value,note:note.value});});
   history_(box,[r.id]);}
  const s=section(say('Requests','الطلبات')),listing=E('div');
  if(data.requests.length>5||filter){const search=E('input',undefined,'sp-owner__search');search.type='search';search.id='ownerSearch';search.value=filter;const l=E('label',say('Search by company or email','ابحث باسم الشركة أو البريد'));l.htmlFor=search.id;s.append(l,search);search.addEventListener('input',()=>{filter=search.value;listing.replaceChildren();draw();});}
  s.append(listing);
  function draw(){const rows=data.requests.filter(r=>(requestName(r)+' '+requestEmail(r)).toLowerCase().includes(filter.toLowerCase())).reverse();table(listing,[say('Company','الشركة'),say('Request','الطلب'),say('Received','الوصول'),say('Status and next step','الحالة والخطوة التالية'),say('Action','الإجراء')],rows.map(r=>[stack(E('strong',requestName(r)),E('small',requestEmail(r))),stack(E('span',requestKind(r)),requestPackage(r)?packageName(requestPackage(r)):''),day(r.createdAt),progress(status(leadState(r.id)),'requests',r),open(r,requestName(r))]));}draw();
 }
 const scopeText=(sites,users)=>say('Sites: '+sites+' · Users: '+users,'المواقع: '+sites+' · المستخدمون: '+users);
 function companiesView(){
  const c=company(selected());
  if(c){const box=record('companies',c,c.name,E('span',c.billingKey?say('Billing linked','الفوترة مرتبطة'):say('Billing not linked','الفوترة غير مرتبطة'),'sp-owner__status'));
   details(box,[[say('Billing contact','جهة الفوترة'),c.email],[say('Customer since','عميل منذ'),day(c.createdAt)]]);
   if(!c.billingKey){const requests=linkable();
    box.append(E('h3',say('Link the company’s billing','اربط فوترة الشركة')),E('p',say('Until it is linked, the company Admin does not see these quotations and invoices. Requests are never matched by email: first confirm outside the system that the request is theirs. Linking gives no access to employees or permits.','قبل الربط لا يرى أدمن الشركة هذه العروض والفواتير. لا نطابق الطلبات حسب البريد: تأكد خارج النظام أولًا أن الطلب يعود لهم. الربط لا يمنح أي وصول للموظفين أو التصاريح.')));
    if(requests.length)form(box,null,'linkBilling',say('Record the billing link','وثّق ربط الفوترة'),f=>{const r=field(f,'requestId',say('Request from the company Admin','الطلب الوارد من أدمن الشركة'),'select',requests.map(r=>[r.id,requestName(r)+' · '+requestEmail(r)])),note=field(f,'note',say('How did you verify it? (10+ characters)','كيف تحققت منه؟ (10 أحرف فأكثر)'),'textarea');check(f,'I verified this request belongs to this company.','تحققت أن الطلب يعود لهذه الشركة.');return ()=>({companyId:c.id,requestId:r.value,note:note.value});});
    else box.append(E('p',say('There is no request to link yet. Ask the company Admin to request a quotation from the company’s subscription page.','لا يوجد طلب للربط بعد. اطلب من أدمن الشركة إرسال طلب عرض سعر من صفحة اشتراك الشركة.'),'sp-owner__muted'));}
   history_(box,[c.id]);}
  const s=section(say('Customers','العملاء'));table(s,[say('Company','الشركة'),say('Quotations and agreements','العروض والاتفاقات'),say('Next step','الخطوة التالية'),say('Action','الإجراء')],data.companies.slice().reverse().map(c=>{const n=NEXT.companies(c);return [stack(E('strong',c.name),E('small',c.email)),say('Quotations: ','العروض: ')+data.quotes.filter(q=>q.companyId===c.id).length+say(' · Agreements: ',' · الاتفاقات: ')+data.subscriptions.filter(v=>v.companyId===c.id).length,say(...n.text),open(c,c.name)];}));
  const leads=data.requests.filter(r=>['contacted','demo-done'].includes(leadState(r.id))&&!customerOf(r)),asked=wanted('request',leads);
  if(leads.length){const box=create(say('Add a customer','أضف عميلًا'),asked||!data.companies.length);box.append(E('p',say('This adds a commercial record only. It does not create a company workspace or any account.','يضيف هذا سجلًا تجاريًا فقط، ولا ينشئ مساحة عمل للشركة أو أي حساب.'),'sp-owner__muted'));form(box,null,'createCompany',say('Save customer','احفظ العميل'),f=>{const r=field(f,'requestId',say('From this request','من هذا الطلب'),'select',leads.map(r=>[r.id,requestName(r)+' · '+requestEmail(r)])),name=field(f,'name',say('Company name','اسم الشركة')),email=field(f,'email',say('Billing contact email','بريد جهة الفوترة'),'email');const fill=()=>{const v=leads.find(x=>x.id===r.value);if(v){name.value=requestName(v);email.value=requestEmail(v);}};r.addEventListener('change',fill);if(asked||leads.length===1){r.value=asked||leads[0].id;fill();}return ()=>({requestId:r.value,name:name.value,email:email.value});});}
  else if(data.companies.length)s.append(E('p',say('To add another customer, record contact on a new request first.','لإضافة عميل آخر، وثّق التواصل على طلب جديد أولًا.'),'sp-owner__muted'));
 }
 function quotesView(){
  const q=quote(selected());
  if(q){const box=record('quotes',q,company(q.companyId).name+' · '+money(q),status(q.status)),late=q.validUntil<todayIso();
   details(box,[[say('Final total','الإجمالي النهائي'),money(q)],[say('Sites and users','المواقع والمستخدمون'),scopeText(q.sites,q.users)],[say('Valid until','صالح حتى'),day(q.validUntil)+(late&&q.status!=='accepted'?say(' · ended',' · انتهت'):'')]]);
   box.append(E('h3',say('Term, fees and scope','المدة والرسوم والنطاق')),free(q.scope));if(q.evidence)box.append(E('h3',say('Last recorded evidence','آخر توثيق مسجَّل')),free(q.evidence));
   const states=late?null:{draft:['sent'],sent:['accepted','declined']}[q.status];
   if(states)form(box,q.status==='draft'?say('Record that you sent it','وثّق إرسال العرض'):say('Record the customer’s answer','وثّق رد العميل'),'updateQuote',q.status==='draft'?say('Record as sent','وثّق الإرسال'):say('Record the answer','وثّق الرد'),f=>{const status=choice(f,'status',say('The customer’s answer','رد العميل'),states),note=field(f,'note',q.status==='draft'?say('How and when was it sent? (10+ characters)','كيف ومتى أُرسل؟ (10 أحرف فأكثر)'):say('Where is the written answer? (10+ characters)','أين الرد المكتوب؟ (10 أحرف فأكثر)'),'textarea');check(f,'This already happened outside the system. I am not accepting on the customer’s behalf.','حدث هذا فعلًا خارج النظام، ولا أوافق نيابةً عن العميل.');return ()=>({quoteId:q.id,status:status.value,note:note.value});});
   history_(box,[q.id]);}
  const s=section(say('Quotations','عروض الأسعار'));table(s,[say('Company','الشركة'),say('Total','الإجمالي'),say('Valid until','صالح حتى'),say('Status and next step','الحالة والخطوة التالية'),say('Action','الإجراء')],data.quotes.slice().reverse().map(q=>[stack(E('strong',company(q.companyId).name),E('small',scopeText(q.sites,q.users))),money(q),day(q.validUntil),progress(status(q.status),'quotes',q),open(q,company(q.companyId).name+' · '+money(q))]));
  if(!data.companies.length)return;
  const asked=wanted('company',data.companies),box=create(say('Prepare a quotation','جهّز عرض سعر'),asked||!data.quotes.length);
  box.append(E('p',say('Enter the final agreed total, including any taxes that apply. The system does not calculate tax and does not send the quotation.','أدخل الإجمالي النهائي المتفق عليه شاملًا أي ضرائب مطبّقة. النظام لا يحسب الضريبة ولا يرسل العرض.'),'sp-owner__muted'));
  form(box,null,'createQuote',say('Save quotation draft','احفظ مسودة العرض'),f=>{
   const companyId=field(f,'companyId',say('Customer','العميل'),'select',data.companies.map(c=>[c.id,c.name])),validUntil=field(f,'validUntil',say('Valid until','صالح حتى'),'date'),currency=field(f,'currency',say('Currency','العملة'),'select',[['JOD',say('Jordanian dinar (3 decimals)','دينار أردني (3 منازل)')],['USD',say('US dollar (2 decimals)','دولار أمريكي (منزلتان)')]]),total=field(f,'total',say('Final total','الإجمالي النهائي'));total.inputMode='decimal';validUntil.min=todayIso();
   const sites=field(f,'sites',say('Included sites','المواقع المشمولة'),'number'),users=field(f,'users',say('Included users','المستخدمون المشمولون'),'number'),filled=E('p',undefined,'sp-owner__muted sp-owner__wide');filled.setAttribute('role','status');filled.hidden=true;users.closest('label').after(filled);
   // What the company already told us is offered, never forced: only empty fields are filled, and the page says where the numbers came from.
   const known=()=>{const c=company(companyId.value);filled.hidden=true;if(!c)return;const before=data.quotes.filter(q=>q.companyId===c.id&&q.status==='accepted').at(-1),asked=data.requests.find(r=>r.id===c.requestId)?.payload,from=before?{sites:before.sites,users:before.users,currency:before.currency}:asked?.sites?{sites:asked.sites,users:asked.people}:null;if(!from)return;let any=false;[[sites,from.sites],[users,from.users],[currency,from.currency]].forEach(([n,v])=>{if(v&&!n.value){n.value=String(v);any=true;clearFieldError(n);}});if(any){filled.hidden=false;filled.textContent=before?say('Sites, users and currency come from the last accepted quotation. Change them if the new agreement differs.','المواقع والمستخدمون والعملة من آخر عرض مقبول. عدّلها إذا اختلف الاتفاق الجديد.'):say('Sites and users come from the customer’s request. Change them if you agreed otherwise.','المواقع والمستخدمون من طلب العميل. عدّلها إذا اتفقتم على غير ذلك.');}};
   companyId.addEventListener('change',known);
   const scope=field(f,'scope',say('Term, setup, training and support','مدة الاتفاق والإعداد والتدريب والدعم'),'textarea');const template=E('button',say('Insert scope outline','أدرج مخطط النطاق'),'sp-btn sp-btn--secondary sp-owner__wide');template.type='button';template.addEventListener('click',()=>{if(!companyId.value){show('Choose the customer company first.','اختر الشركة العميلة أولًا.',true);return;}if(scope.value.trim()){show('The scope already has text. Clear it first to insert the outline.','في حقل النطاق نص. امسحه أولًا لإدراج المخطط.',true);return;}const asked=data.requests.find(r=>r.id===company(companyId.value)?.requestId),latest=data.requests.filter(r=>r.owner===company(companyId.value)?.billingKey&&r.kind!=='demo').at(-1),plan=requestPackage(latest||asked||{payload:{}});scope.value=say('Package: '+packageName(plan)+'\nTerm: annual agreement\nSubscription for the term: \nSetup and training (one-time): \nSupport: \nAdditional fees: ','الباقة: '+packageName(plan)+'\nالمدة: اتفاق سنوي\nاشتراك المدة: \nالإعداد والتدريب (مرة واحدة): \nالدعم: \nرسوم إضافية: ');scope.dispatchEvent(new Event('input',{bubbles:true}));});scope.closest('label').after(template);
   if(asked){companyId.value=asked;known();}
   return ()=>({companyId:companyId.value,currency:currency.value,total:total.value,sites:Number(sites.value),users:Number(users.value),validUntil:validUntil.value,scope:scope.value});});
 }
 function subscriptionsView(){
  const v=data.subscriptions.find(s=>s.id===selected());
  if(v){const q=quote(v.quoteId),i=invoiceOf(v),p=i&&paymentOf(i),box=record('subscriptions',v,company(v.companyId).name+' · '+money(q),status(v.status));
   details(box,[[say('Agreement period','مدة الاتفاق'),period(v)],[say('Renewal','التجديد'),renewalText(v)],[say('Agreed total','الإجمالي المتفق عليه'),money(q)],[say('Sites and users','المواقع والمستخدمون'),scopeText(q.sites,q.users)],[say('Payment','الدفع'),i?collectionText(i)+(p?' · '+confirmedBy(p):''):say('No invoice yet','لا توجد فاتورة بعد')],[say('Company setup','تجهيز الشركة'),v.status==='active'?say('Recorded on ','وُثّق في ')+day(v.setupRecordedAt):say('Not recorded','غير موثّق')]]);
   box.append(E('h3',say('Term, fees and scope','المدة والرسوم والنطاق')),free(q.scope));if(v.setupEvidence)box.append(E('h3',say('Setup evidence','توثيق التجهيز')),free(v.setupEvidence));
   if(v.status==='paid-awaiting-setup'&&v.startDate<=todayIso()&&v.endDate>todayIso())form(box,say('Record that the company is set up','وثّق تجهيز الشركة'),'confirmSetup',say('Record setup completed','وثّق اكتمال التجهيز'),f=>{const note=field(f,'note',say('What was set up, and who confirmed it? (10+ characters)','ما الذي جُهّز، ومن أكّده؟ (10 أحرف فأكثر)'),'textarea');check(f,'The company was really set up. Saving this record does not set it up or activate any permit.','جُهّزت الشركة فعلًا. حفظ هذا السجل لا يجهّزها ولا يفعّل أي تصريح.');return ()=>({subscriptionId:v.id,note:note.value});});
   history_(box,[v.id]);}
  const s=section(say('Agreements and renewals','الاتفاقات والتجديدات'));table(s,[say('Company','الشركة'),say('Period','المدة'),say('Status and next step','الحالة والخطوة التالية'),say('Renewal','التجديد'),say('Action','الإجراء')],data.subscriptions.slice().reverse().map(v=>[stack(E('strong',company(v.companyId).name),E('small',money(quote(v.quoteId)))),period(v),v.endDate<=todayIso()?stack(E('span',say('Agreement period ended','انتهت مدة الاتفاق'),'sp-owner__status'),nextText('subscriptions',v)):progress(status(v.status),'subscriptions',v),renewalText(v),open(v,company(v.companyId).name+' · '+period(v))]));
  s.append(E('p',say('Nothing renews or is charged automatically. A renewal needs a new accepted quotation. No grace period or cancellation policy is defined yet.','لا يوجد تجديد أو خصم تلقائي. التجديد يحتاج عرضًا جديدًا مقبولًا. لا توجد فترة سماح أو سياسة إلغاء معتمدة بعد.'),'sp-owner__muted'));
  const available=data.quotes.filter(q=>q.status==='accepted'&&!agreementOf(q)),asked=wanted('quote',available);
  if(available.length){const box=create(say('Record an accepted agreement','وثّق اتفاقًا مقبولًا'),asked||!data.subscriptions.length);form(box,null,'createSubscription',say('Record agreement','وثّق الاتفاق'),f=>{const q=field(f,'quoteId',say('Accepted quotation','عرض السعر المقبول'),'select',available.map(q=>[q.id,company(q.companyId).name+' · '+money(q)])),start=field(f,'startDate',say('Start date','تاريخ البداية'),'date'),end=field(f,'endDate',say('End and renewal date','تاريخ النهاية والتجديد'),'date');q.closest('label').classList.add('sp-owner__wide');
   // Agreements are annual unless agreed otherwise, so the end is offered one year on and stays editable.
   start.addEventListener('change',()=>{if(!start.value)return;end.min=start.value;if(!end.value){const d=new Date(start.value+'T00:00:00Z');d.setUTCFullYear(d.getUTCFullYear()+1);end.value=d.toISOString().slice(0,10);clearFieldError(end);}});if(asked||available.length===1)q.value=asked||available[0].id;return ()=>({quoteId:q.value,startDate:start.value,endDate:end.value});});}
 }
 function invoicesView(){
  const i=data.invoices.find(i=>i.id===selected());
  if(i){const p=paymentOf(i),bad=refused(i),v=data.subscriptions.find(x=>x.id===i.subscriptionId),box=record('invoices',i,company(i.companyId).name+' · '+money(i),collection(i));
   if(bad.length){const alert=E('div',undefined,'sp-owner__alert');alert.append(E('strong',p?say('An extra online payment needs review','توجد دفعة إلكترونية إضافية تحتاج مراجعة'):say('An online payment was not accepted','لم تُقبل دفعة إلكترونية')));bad.forEach(e=>alert.append(E('p',moment(e.at)+' · '+noteText(e.note))));box.append(alert);}
   details(box,[[say('Invoice','الفاتورة'),i.number],[say('Total, fixed by the quotation','الإجمالي، ثابت من عرض السعر'),money(i)],[say('Due date','تاريخ الاستحقاق'),day(i.dueDate)],[say('Agreement period','مدة الاتفاق'),period(v)]]);
   if(p){box.append(E('h3',say('Payment','الدفعة')));details(box,[[say('Method','الطريقة'),confirmedBy(p)],[say('Payment reference','مرجع الدفع'),p.reference],[say('Payment date','تاريخ الدفع'),day(p.paidDate)],[say('Note','الملاحظة'),free(noteText(p.note),'span')]]);}
   else form(box,say('Record a full bank transfer','وثّق حوالة بنكية كاملة'),'recordPayment',say('Record verified transfer','وثّق الحوالة المتحقق منها'),f=>{f.querySelector('.sp-owner__fields').before(E('p',say('Only for money you have checked in the bank. An online payment is recorded by itself after the provider confirms it.','فقط لمبلغ تحققت من وصوله إلى البنك. الدفع الإلكتروني يُسجَّل تلقائيًا بعد تأكيد المزوّد.'),'sp-owner__muted'));const reference=field(f,'reference',say('Transfer reference (5+ characters)','مرجع الحوالة (5 أحرف فأكثر)'));reference.minLength=5;reference.maxLength=100;const paidDate=field(f,'paidDate',say('Date the money arrived','تاريخ وصول المبلغ'),'date'),note=field(f,'note',say('How did you verify it? (10+ characters)','كيف تحققت منها؟ (10 أحرف فأكثر)'),'textarea');paidDate.max=todayIso();check(f,'I checked that exactly '+money(i)+' arrived. A receipt or screenshot alone is not enough.','تحققت من وصول '+money(i)+' بالضبط. الإيصال أو لقطة الشاشة وحدهما لا يكفيان.');return ()=>({invoiceId:i.id,reference:reference.value,paidDate:paidDate.value,note:note.value});});
   history_(box,[i.id,p?.id]);}
  const s=section(say('Invoices','الفواتير'));table(s,[say('Invoice','الفاتورة'),say('Total','الإجمالي'),say('Due','الاستحقاق'),say('Collection','التحصيل'),say('Action','الإجراء')],data.invoices.slice().reverse().map(i=>{const p=paymentOf(i),number=E('bdi',shortNumber(i.number));number.title=i.number;return [stack(E('strong',company(i.companyId).name),number),money(i),day(i.dueDate),stack(collection(i),p?confirmedBy(p):'',p&&NEXT.invoices(i).state==='none'?'':nextText('invoices',i)),open(i,company(i.companyId).name+' · '+shortNumber(i.number))];}));
  if(data.invoices.length)s.append(E('p',say('Who confirms a payment: the payment provider confirms an online payment (card or PayPal). You check and record a bank or CliQ transfer yourself. Both are written to the commercial audit.','من يؤكد الدفعة: مزوّد الدفع يؤكد الدفع الإلكتروني (بالبطاقة أو باي بال). أما الحوالة البنكية أو CliQ فتتحقق منها وتسجلها بنفسك. ويُسجَّل الاثنان في سجل التدقيق التجاري.'),'sp-owner__muted'));
  const available=data.subscriptions.filter(v=>!invoiceOf(v)),asked=wanted('agreement',available);
  if(available.length){const box=create(say('Issue an invoice','أصدر فاتورة'),asked||!data.invoices.length);box.append(E('p',say('The amount comes from the accepted quotation and cannot be changed here. This is an invoice record, not a tax invoice, and it is not emailed.','المبلغ من عرض السعر المقبول ولا يمكن تغييره هنا. هذا سجل فاتورة وليس فاتورة ضريبية، ولا يُرسل بالبريد.'),'sp-owner__muted'));form(box,null,'issueInvoice',say('Issue invoice','أصدر الفاتورة'),f=>{const subscriptionId=field(f,'subscriptionId',say('Agreement and amount','الاتفاق والمبلغ'),'select',available.map(v=>[v.id,company(v.companyId).name+' · '+money(quote(v.quoteId))])),dueDate=field(f,'dueDate',say('Payment due date','موعد الاستحقاق'),'date');dueDate.min=todayIso();if(asked||available.length===1)subscriptionId.value=asked||available[0].id;return ()=>({subscriptionId:subscriptionId.value,dueDate:dueDate.value});});}
 }
 // Where an audit line leads: the record it is about, named the way the lists name it.
 function auditRecord(id){
  const p=data.payments.find(x=>x.id===id),i=data.invoices.find(x=>x.id===(p?p.invoiceId:id)),q=quote(id),v=data.subscriptions.find(x=>x.id===id),c=company(id),r=data.requests.find(x=>x.id===id);
  const m=i?['invoices',i.id,shortNumber(i.number)+' · '+company(i.companyId).name]:v?['subscriptions',v.id,company(v.companyId).name]:q?['quotes',q.id,company(q.companyId).name]:c?['companies',c.id,c.name]:r?['requests',r.id,requestName(r)]:null;
  if(!m){const n=E('bdi',id.slice(0,8));n.title=id;return n;}
  const a=E('a',m[2]);a.href='../'+m[0]+'/?id='+encodeURIComponent(m[1]);return a;
 }
 function auditView(){const s=section(say('Commercial history','السجل التجاري'));s.append(E('p',say('Every saved commercial and payment action, newest first. Entries cannot be edited here.','كل إجراء تجاري ومالي محفوظ، من الأحدث إلى الأقدم. لا يمكن تعديل القيود من هنا.'),'sp-owner__muted'));table(s,[say('Time','الوقت'),say('Event','الحدث'),say('Record','السجل'),say('Note','الملاحظة')],data.audit.slice().reverse().map(e=>[moment(e.at),events[e.type]?say(...events[e.type]):e.type,auditRecord(e.entityId),free(noteText(e.note),'span')]));}
 function dashboard(){SafePermitOwnerDashboard.mount(content,data);}

 function render(){if(!data||!content)return;tableSeq=0;content.replaceChildren();({dashboard,profile:profileView,requests:requestView,companies:companiesView,quotes:quotesView,subscriptions:subscriptionsView,invoices:invoicesView,audit:auditView}[view]||dashboard)();overview(view);}
 function bindOwnerDrawer(){
  const sidebar=document.getElementById('ownerSidebar'),open=document.getElementById('ownerMenuOpen'),close=document.getElementById('ownerMenuClose'),backdrop=document.getElementById('ownerBackdrop'),main=document.getElementById('ownerMain');if(!sidebar)return;
  const media=matchMedia('(max-width:820px)');let expanded=false;
  function setOpen(value,restore=true){expanded=media.matches&&value;sidebar.hidden=media.matches&&!expanded;backdrop.hidden=!expanded;main.inert=expanded;document.body.style.overflow=expanded?'hidden':'';open.setAttribute('aria-expanded',String(expanded));if(expanded){sidebar.setAttribute('role','dialog');sidebar.setAttribute('aria-modal','true');close.focus();}else{sidebar.removeAttribute('role');sidebar.removeAttribute('aria-modal');if(media.matches&&restore)open.focus();}}
  open.addEventListener('click',()=>setOpen(true));close.addEventListener('click',()=>setOpen(false));backdrop.addEventListener('click',()=>setOpen(false));sidebar.addEventListener('click',e=>{if(e.target.closest('a[href]')&&media.matches)setOpen(false);});
  document.addEventListener('keydown',e=>{if(!expanded)return;if(e.key==='Escape'){e.preventDefault();setOpen(false);return;}if(e.key==='Tab'){const nodes=[...sidebar.querySelectorAll('a[href],button:not([disabled]),summary,input:not([disabled]),select:not([disabled])')].filter(n=>n.getClientRects().length),first=nodes[0],last=nodes.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}});
  media.addEventListener('change',()=>setOpen(false,false));setOpen(false,false);
 }
 function serverWording(){
  if(access.mode!=='server')return;
  const swap=(from,en,ar)=>document.querySelectorAll('[data-owner-en="'+from+'"]').forEach(n=>{n.dataset.ownerEn=en;n.dataset.ownerAr=ar;});
  swap('Exit preview','Sign out','تسجيل الخروج');swap('Local preview','Platform owner account','حساب مالك المنصة');
 }
 async function init(){bindOwnerDrawer();serverWording();
 translate();document.addEventListener('safepermit:languagechange',translate);document.getElementById('ownerLanguage')?.addEventListener('click',()=>root.SafePermitI18n.setLanguage(arabic()?'en':'ar'));document.getElementById('ownerTheme')?.addEventListener('click',()=>root.SafePermitTheme.toggleTheme(document.getElementById('ownerTheme')));

  if(view==='login'&&access.mode==='server'){
   const box=document.querySelector('.auth-form');
   [...box.children].forEach(n=>{if(n.id!=='ownerFeedback'&&!n.matches('a.auth-link'))n.remove();});
   const f=E('form');f.id='ownerSignInForm';f.noValidate=true;
   const field=(id,type,en,ar,auto)=>{const w=E('div',undefined,'auth-field spg-field'),l=E('label');l.htmlFor=id;l.textContent=say(en,ar);l.dataset.ownerEn=en;l.dataset.ownerAr=ar;const wrap=E('div',undefined,'auth-input-wrap'),i=E('input');i.id=id;i.name=id;i.type=type;i.required=true;i.autocomplete=auto;wrap.append(i);w.append(l,wrap);f.append(w);return i;};
   const email=field('ownerEmail','email','Email address','البريد الإلكتروني','username'),password=field('ownerPassword','password','Password','كلمة المرور','current-password');
   const submit=E('button',say('Sign in as platform owner','دخول مالك المنصة'),'sp-btn sp-btn--primary auth-submit');submit.type='submit';submit.dataset.ownerEn='Sign in as platform owner';submit.dataset.ownerAr='دخول مالك المنصة';f.append(submit);
   box.prepend(f);
   // Added only when the server can really send the reset mail, like on the company sign-in page. Without an answer the page stays as it is.
   fetch(new URL('../../api/auth/capabilities',location.href),{credentials:'same-origin',headers:{Accept:'application/json'}}).then(r=>r.ok?r.json():null).then(can=>{if(!can||!can.passwordRecovery)return;
    const options=E('div',undefined,'auth-options'),forgot=E('a',say('Forgot password?','نسيت كلمة المرور؟'),'auth-link');forgot.id='ownerForgot';forgot.href='../../auth/reset-password/?mode=forgot&from=owner';forgot.dataset.ownerEn='Forgot password?';forgot.dataset.ownerAr='نسيت كلمة المرور؟';
    options.append(forgot);f.insertBefore(options,submit);}).catch(()=>{});
   // Second sign-in step: the form steps aside, the shared panel asks for the factor; nothing opens before the server accepts it.
   const restore=()=>{document.querySelectorAll('.sp-mfa-host').forEach(n=>n.remove());f.hidden=false;password.value='';busy=false;submit.disabled=false;submit.removeAttribute('aria-busy');};
   const notOwner=['This account is not a platform owner. Company staff sign in from the company page.','هذا الحساب ليس لمالك المنصة. يدخل موظفو الشركة من صفحة الشركة.'];
   const secondStep=state=>{f.hidden=true;const holder=E('div',undefined,'sp-mfa-host');f.after(holder);
    root.SafePermitMfa.run({container:holder,state,
     onDone:async()=>{try{await access.completeSignIn();try{sessionStorage.setItem('safepermit:assistant:welcome','1');}catch(_){}location.assign('../dashboard/');}catch(err){restore();show(...(err.code==='NOT_OWNER'?notOwner:['Could not sign in. Check the connection and retry.','تعذّر تسجيل الدخول. تحقّق من الاتصال وحاول مجددًا.']),true);}},
     onRestart:reason=>{restore();if(reason)show(reason.en,reason.ar,true);password.focus();}});};
   f.addEventListener('submit',async e=>{e.preventDefault();if(busy)return;if(!email.value.trim()||!password.value){show('Enter your email and password.','أدخل البريد الإلكتروني وكلمة المرور.',true);return;}busy=true;submit.disabled=true;submit.setAttribute('aria-busy','true');try{await access.signIn(email.value.trim(),password.value);try{sessionStorage.setItem('safepermit:assistant:welcome','1');}catch(_){}location.assign('../dashboard/');}catch(err){if(err.code==='MFA_REQUIRED'&&root.SafePermitMfa){secondStep(err.mfa);return;}const m={INVALID_CREDENTIALS:['The email or password is not correct.','البريد الإلكتروني أو كلمة المرور غير صحيحة.'],NOT_OWNER:['This account is not a platform owner. Company staff sign in from the company page.','هذا الحساب ليس لمالك المنصة. يدخل موظفو الشركة من صفحة الشركة.']}[err.code]||['Could not sign in. Check the connection and retry.','تعذّر تسجيل الدخول. تحقّق من الاتصال وحاول مجددًا.'];show(...m,true);password.value='';busy=false;submit.disabled=false;submit.removeAttribute('aria-busy');}});
   // The device's own fingerprint or face check instead of the password. The account must still be a platform owner: completeSignIn() signs anyone else out.
   loadPasskeys().then(passkeys=>passkeys&&passkeys.signInButton({after:submit,
    onStart:()=>{if(busy)return false;busy=true;submit.disabled=true;return true;},
    onDone:async()=>{try{await access.completeSignIn();try{sessionStorage.setItem('safepermit:assistant:welcome','1');}catch(_){}location.assign('../dashboard/');}catch(err){restore();show(...(err.code==='NOT_OWNER'?notOwner:['Could not sign in. Check the connection and retry.','تعذّر تسجيل الدخول. تحقّق من الاتصال وحاول مجددًا.']),true);}},
    onFail:reason=>{restore();show(reason.en,reason.ar,true);}}));
   return;
  }
  if(view==='login'){const b=document.getElementById('ownerEnter'),consent=document.getElementById('ownerPreviewConsent');consent.addEventListener('change',()=>b.disabled=!consent.checked);b.addEventListener('click',async()=>{if(!consent.checked||busy)return;busy=true;b.disabled=true;try{throw Object.assign(Error('SERVER_REQUIRED'),{code:'SERVER_REQUIRED'});}catch(e){error(e);busy=false;b.disabled=false;}});return;}
  document.getElementById('ownerRefresh').addEventListener('click',()=>refreshRecords());document.getElementById('ownerRetry').addEventListener('click',()=>refreshRecords());window.addEventListener('beforeunload',e=>{if(dirty()||busy){e.preventDefault();e.returnValue='';}});
  document.getElementById('ownerSignOut').addEventListener('click',async()=>{if(dirty()||busy){show('Save or clear the current form before signing out.','احفظ النموذج الحالي أو امسحه قبل تسجيل الخروج.',true);return;}await access.signOut();location.assign('../login/');});
  if(!(await access.getSession())){location.replace('../login/');return;}
  const recheck=async()=>{if(!(await access.getSession(true))){data=null;content.replaceChildren();content.hidden=true;location.replace('../login/');}};window.addEventListener('focus',()=>recheck().catch(error));document.addEventListener('visibilitychange',()=>{if(!document.hidden)recheck().catch(error);});setInterval(()=>recheck().catch(error),30000);content.setAttribute('data-i18n-ignore','');if(view==='reports'){document.getElementById('ownerLoadState').hidden=true;content.hidden=false;root.SafePermitReports.mount({scope:'owner',host:content,refreshButton:document.getElementById('ownerRefresh')});return;}await refreshRecords(true);
 }
 init().catch(e=>{error(e);const state=document.getElementById('ownerLoadState'),message=document.getElementById('ownerLoadMessage'),retry=document.getElementById('ownerRetry');if(state){state.hidden=false;state.dataset.error='true';state.setAttribute('role','alert');message.removeAttribute('data-owner-en');message.removeAttribute('data-owner-ar');message.textContent=say('Access or records could not be loaded. Retry when the connection is restored.','تعذّر تحميل صلاحية الدخول أو السجلات. أعد المحاولة عند عودة الاتصال.');retry.hidden=false;}});
})(window);
