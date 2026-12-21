(function(root){
 'use strict';
 const access=root.SafePermitOwnerAccess,repo=root.SafePermitOwnerRepository,view=document.body.dataset.ownerView;
 const isProfile = view === 'profile';
 const content=document.getElementById('ownerContent'),feedback=document.getElementById('ownerFeedback');
 const arabic=()=>document.documentElement.lang==='ar',say=(en,ar)=>arabic()?ar:en;
 const E=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 let data=null,busy=false,message=null,filter='',loading=false,tableSeq=0;const formKeys=new Map();
 const labels={new:['New','جديد'],contacted:['Contacted','تم التواصل'],'demo-done':['Demonstration completed','اكتمل العرض'],closed:['Closed lead','أُغلق الطلب'],demo:['Demo request','طلب تجربة'],quotation:['Quotation request','طلب عرض سعر'],renewal:['Renewal request','طلب تجديد'],draft:['Prepared · not sent','مجهز · غير مُرسل'],sent:['Sent externally · recorded','إرسال خارجي موثّق'],accepted:['Customer acceptance recorded','قبول العميل موثّق'],declined:['Customer declined','رفض العميل'],'pending-payment':['Awaiting payment record','بانتظار توثيق التحصيل'],'paid-awaiting-setup':['Paid · awaiting setup record','التحصيل موثّق · بانتظار توثيق التجهيز'],active:['Active agreement · preview','اتفاق فعّال · معاينة'],issued:['Issued · preview','صادرة · معاينة'],paid:['Transfer recorded · preview','تحويل موثّق · معاينة']};
 const events={ONLINE_PAYMENT_CONFIRMED:['Online payment confirmed by the payment provider','تأكيد دفع إلكتروني من مزود الدفع'],ONLINE_PAYMENT_REJECTED:['Online payment rejected: needs review','رفض دفع إلكتروني: يحتاج مراجعة'],CHECKOUT_STARTED:['Hosted checkout opened','فتح صفحة الدفع المستضافة'],LEAD_UPDATED:['Lead follow-up recorded','توثيق متابعة الطلب'],COMPANY_CREATED:['Commercial customer created','إنشاء عميل تجاري'],BILLING_LINK_RECORDED:['Company billing linked','ربط فوترة الشركة'],QUOTE_PREPARED:['Quotation prepared','تجهيز عرض سعر'],QUOTE_SENT:['External delivery recorded','توثيق إرسال خارجي'],QUOTE_ACCEPTED:['Customer acceptance recorded','توثيق قبول العميل'],QUOTE_DECLINED:['Customer rejection recorded','توثيق رفض العميل'],AGREEMENT_RECORDED:['Agreement recorded','توثيق اتفاق'],INVOICE_ISSUED_PREVIEW:['Preview invoice issued','إصدار فاتورة معاينة'],TRANSFER_RECORDED_PREVIEW:['Transfer recorded in preview','توثيق تحويل بالمعاينة'],SETUP_RECORDED_PREVIEW:['Setup recorded in preview','توثيق التجهيز بالمعاينة']};
 if(access.mode==='server'){labels.issued=['Issued','صادرة'];labels.paid=['Paid','مدفوعة'];labels.active=['Active agreement','اتفاق فعّال'];}
 const label=key=>labels[key]?say(...labels[key]):key;
 const status=key=>{const n=E('span',label(key),'sp-owner__status');n.dataset.state=key;return n;};
 const normalize=raw=>root.SafePermitOwnerContract.normalize(raw);
 const dirty=()=>!!content?.querySelector('form[data-dirty=true]');
 const company=id=>data.companies.find(c=>c.id===id),quote=id=>data.quotes.find(q=>q.id===id),leadState=id=>data.leadEvents.filter(e=>e.requestId===id).at(-1)?.status||'new';
 const requestName=r=>r.payload.company||r.payload.profile?.legalName||say('Company quotation request','طلب عرض سعر لشركة');
 const requestEmail=r=>r.payload.email||r.payload.profile?.billingEmail||'';
 const selected=()=>new URL(location.href).searchParams.get('id');
 const money=r=>{const f=new Intl.NumberFormat(arabic()?'ar-JO-u-nu-latn':'en',{style:'currency',currency:r.currency,currencyDisplay:arabic()?'code':'symbol'});return f.format(r.totalMinor/10**f.resolvedOptions().maximumFractionDigits).replace(/[\u200e\u200f]/g,'');};
 const day=v=>v?new Intl.DateTimeFormat(arabic()?'ar-JO-u-nu-latn':'en',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(v.length===10?v+'T00:00:00Z':v)):say('Not set','غير محدد');
 function show(en,ar,error=false){message={en,ar,error};feedback.textContent=say(en,ar);feedback.dataset.error=String(error);feedback.focus();}
 function error(e){
  const map={IDEMPOTENCY_CONFLICT:['This request was already sent with different details. Reload and try again.','أُرسل هذا الطلب سابقًا بتفاصيل مختلفة. أعد التحميل وحاول مجددًا.'],OWNER_REQUIRED:['Owner session ended or a company session is active. Leave this preview and reopen through owner access.','انتهت جلسة المالك أو توجد جلسة شركة. اخرج من المعاينة وادخل مجددًا من مدخل المالك.'],COMPANY_SESSION_ACTIVE:['Sign out from the company workspace first. A company Admin session does not grant owner access. No company session was changed.','سجّل الخروج من مساحة الشركة أولًا. جلسة أدمن الشركة لا تمنح دخول المالك. لم نغيّر جلسة شركتك.'],CONTACT_FIRST:['Record contact with this lead before creating the customer record.','وثّق التواصل مع صاحب الطلب قبل إنشاء سجل العميل.'],ALREADY_EXISTS:['This record already exists. Refresh the list instead of creating a duplicate.','السجل موجود مسبقًا. حدّث القائمة بدل إنشاء نسخة مكررة.'],ALREADY_LINKED:['This company or company billing account is already linked. No change was made.','الشركة أو حساب الفوترة مرتبط مسبقًا. لم يتم التغيير.'],INVALID_TRANSITION:['This action is no longer available for the current state. Refresh and review the record.','الإجراء غير متاح للحالة الحالية. حدّث الصفحة وراجع السجل.'],QUOTE_EXPIRED:['The quotation validity ended. Prepare a new quotation; do not record an expired acceptance.','انتهت صلاحية العرض. جهّز عرضًا جديدًا بدل توثيق قبول عرض منتهٍ.'],ACCEPT_QUOTE_FIRST:['Record the customer’s acceptance before creating the agreement.','وثّق قبول العميل قبل إنشاء الاتفاق.'],AGREEMENT_OVERLAP:['This company already has an agreement covering these dates. Choose a non-overlapping renewal period.','للشركة اتفاق يغطي هذه المدة. اختر فترة تجديد غير متداخلة.'],PAYMENT_FIRST:['Record payment against the invoice before confirming setup.','وثّق التحصيل على الفاتورة قبل تأكيد التجهيز.'],DUPLICATE_REFERENCE:['This transfer reference is already recorded. Do not record it twice.','مرجع التحويل موثّق مسبقًا. لا تسجّله مرتين.'],DATE_INVALID:['Review the dates: validity and invoice due date cannot be past, payment cannot be future, and setup must be within the agreement period.','راجع التواريخ: صلاحية العرض والاستحقاق لا تكون بالماضي، والتحصيل لا يكون بالمستقبل، والتجهيز ضمن فترة الاتفاق.'],INVALID_INPUT:['Check the required fields, amount precision and evidence length. Keep your inputs and retry.','تحقّق من الحقول المطلوبة ودقة المبلغ وطول التوثيق، ثم حاول مجددًا.']};
  const m=map[e.code]||['Could not save or load these records. Inputs are retained. Check storage or connection, then retry. Damaged records were not reset.','تعذّر حفظ أو تحميل السجلات. المدخلات محفوظة بالصفحة. تحقّق من التخزين أو الاتصال وحاول مجددًا. لم تُمسح السجلات التالفة.'];show(...m,true);
 }
 function translate(){const sidebar=document.getElementById('ownerSidebar');if(sidebar)sidebar.setAttribute('aria-label',say('Platform owner navigation','التنقل في مساحة مالك المنصة'));['ownerMenuClose','ownerBackdrop'].forEach(id=>document.getElementById(id)?.setAttribute('aria-label',say('Close navigation','إغلاق التنقل')));document.querySelectorAll('[data-owner-en]').forEach(n=>n.textContent=arabic()?n.dataset.ownerAr:n.dataset.ownerEn);if(message){feedback.textContent=say(message.en,message.ar);}if(data&&!busy){const values=[...content.querySelectorAll('form')].map(f=>({id:f.id,dirty:f.dataset.dirty,fields:[...f.elements].filter(n=>n.name).map(n=>({name:n.name,value:n.value,checked:n.checked,error:n.dataset.ownerErrorId?n.validationMessage:null}))}));render();values.forEach(v=>{const f=document.getElementById(v.id);if(f){f.dataset.dirty=v.dirty||'false';v.fields.forEach(p=>{const n=f.elements[p.name];if(n){n.value=p.value;if(n.type==='checkbox')n.checked=p.checked;if(p.error)applyFieldErrors(f,{fieldErrors:{[p.name]:p.error}},false);}});}});}}
  /* Every commercial page opens with where it sits in the cycle and what it holds now. */
 const CYCLE=[['requests','Requests','الطلبات'],['companies','Customers','العملاء'],['quotes','Quotations','العروض'],['subscriptions','Agreements','الاتفاقات'],['invoices','Invoices','الفواتير']];
 const PURPOSE={requests:['Contact each new request and record what happened.','تواصل مع كل طلب جديد ووثّق ما حدث.'],companies:['The customers you are dealing with commercially.','العملاء الذين تتعامل معهم تجاريًا.'],quotes:['Prepare a quotation, then record the customer’s answer.','جهّز عرض السعر ثم وثّق رد العميل.'],subscriptions:['Agreements made from accepted quotations.','الاتفاقات الناتجة عن العروض المقبولة.'],invoices:['Invoices for your agreements and the transfers received.','فواتير الاتفاقات والتحويلات المستلمة.']};
 function overview(current){
  const by=(list,status)=>list.filter(x=>x.status===status).length,leads=status=>data.requests.filter(r=>leadState(r.id)===status).length;
  const tiles={
   requests:()=>[['New','جديدة',leads('new')],['Contacted','تم التواصل',leads('contacted')],['Demonstrated','اكتمل العرض',leads('demo-done')],['Closed','مغلقة',leads('closed')]],
   companies:()=>[['Customers','العملاء',data.companies.length],['With a quotation','لديهم عرض سعر',data.companies.filter(c=>data.quotes.some(q=>q.companyId===c.id)).length],['With an agreement','لديهم اتفاق',data.companies.filter(c=>data.subscriptions.some(x=>x.companyId===c.id)).length]],
   quotes:()=>[['Not sent','لم تُرسل',by(data.quotes,'draft')],['Awaiting reply','بانتظار الرد',by(data.quotes,'sent')],['Accepted','مقبولة',by(data.quotes,'accepted')],['Declined','مرفوضة',by(data.quotes,'declined')]],
   subscriptions:()=>[['Awaiting payment','بانتظار التحصيل',by(data.subscriptions,'pending-payment')],['Awaiting setup','بانتظار التجهيز',by(data.subscriptions,'paid-awaiting-setup')],['Active','فعّالة',by(data.subscriptions,'active')]],
   invoices:()=>[['Unpaid','غير مدفوعة',by(data.invoices,'issued')],['Paid','مدفوعة',by(data.invoices,'paid')],['Payments recorded','دفعات مسجلة',data.payments.length]]
  };
  if(!tiles[current])return;
  const box=E('div',undefined,'sp-owner__overview'),trail=E('nav',undefined,'sp-owner__cycle'),stats=E('dl',undefined,'sp-owner__stats');
  trail.setAttribute('aria-label',say('Commercial cycle','الدورة التجارية'));
  CYCLE.forEach(([key,en,ar])=>{const a=E('a',say(en,ar));a.href='../'+key+'/';if(key===current)a.setAttribute('aria-current','step');trail.append(a);});
  tiles[current]().forEach(([en,ar,count])=>{const tile=E('div');tile.append(E('dt',say(en,ar)),E('dd',String(count)));stats.append(tile);});
  box.append(trail,E('p',say(...PURPOSE[current]),'sp-owner__purpose'),stats);content.prepend(box);
 }
 function section(title){const s=E('section',undefined,'sp-owner__section');s.append(E('h2',title));content.append(s);return s;}
 let ownerSecurity = null;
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
   if (busy || loading || !form.reportValidity()) return;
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
 function link(en,ar,route){const a=E('a',say(en,ar),'sp-btn sp-btn--secondary');a.href='../'+route;return a;}
 function open(record){const b=E('button',say('View details','عرض التفاصيل'),'sp-btn sp-btn--primary');b.type='button';b.dataset.recordId=record.id;b.addEventListener('click',()=>{if(dirty()||busy){show('Save or clear your edited form before opening another record.','احفظ النموذج الذي تعدّله أو امسحه قبل فتح سجل آخر.',true);return;}const u=new URL(location.href);u.searchParams.set('id',record.id);history.replaceState(null,'',u);render();document.getElementById('ownerDetail')?.scrollIntoView({block:'start',behavior:'instant'});});return b;}
 function table(parent,heads,rows){
  if(!rows.length){const empty=E('div',undefined,'sp-owner__empty');const routes={requests:['Requests appear here after a demo or company quotation request.','تظهر الطلبات هنا بعد طلب تجربة أو عرض سعر من الشركة.','requests/'],companies:['Contact a request first, then add a commercial customer.','تواصل مع صاحب طلب أولًا، ثم أضف العميل التجاري.','requests/'],quotes:['Add a customer before preparing a quotation.','أضف عميلًا قبل تجهيز عرض السعر.','companies/'],subscriptions:['Record customer acceptance on a quotation before creating an agreement.','وثّق قبول العميل للعرض قبل إنشاء الاتفاق.','quotes/'],invoices:['Create an accepted agreement before preparing its invoice.','أنشئ الاتفاق المقبول قبل تجهيز فاتورته.','subscriptions/'],audit:['Commercial history appears after the first saved action.','يظهر السجل التجاري بعد أول إجراء محفوظ.','requests/']};const m=routes[view]||routes.requests;empty.append(E('p',view==='requests'&&filter?say('No requests match your search.','لا توجد طلبات تطابق بحثك.'):say(m[0],m[1])));if(view!=='requests')empty.append(view==='invoices'?link('Agreements and renewals','الاتفاقات والتجديدات',m[2]):link('Go to the previous step','انتقل للخطوة السابقة',m[2]));parent.append(empty);return;}
  const wrap=E('div',undefined,'sp-owner__table');wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label',say('Scrollable records','سجلات قابلة للتمرير'));const t=E('table'),caption=E('caption',say('Commercial records','السجلات التجارية'),'sp-owner__muted'),thead=E('thead'),tr=E('tr');heads.forEach(h=>{const th=E('th',h);th.scope='col';tr.append(th);});thead.append(tr);t.append(caption,thead);const body=E('tbody');
  const rowNodes=rows.map(cells=>{const tr=E('tr');cells.forEach(value=>{const td=E('td');if(value instanceof Node)td.append(value);else td.textContent=String(value??'—');tr.append(td);});const action=cells.find(v=>v instanceof Node&&v.dataset.recordId);if(action)tr.dataset.selected=String(action.dataset.recordId===selected());body.append(tr);return tr;});t.append(body);wrap.append(t);
  if(view!=='requests'){const tools=E('div',undefined,'sp-owner__table-tools'),l=E('label',say('Search these records','ابحث في هذه السجلات')),input=E('input'),count=E('p');input.type='search';input.id='owner-table-filter-'+tableSeq++;l.htmlFor=input.id;l.append(input);tools.append(l,count);const noMatches=E('p',say('No records match. Clear the search to show all records.','لا توجد سجلات مطابقة. امسح البحث لعرض جميع السجلات.'),'sp-owner__empty');noMatches.hidden=true;const apply=()=>{let visible=0;rowNodes.forEach(row=>{row.hidden=!row.textContent.toLowerCase().includes(input.value.trim().toLowerCase());if(!row.hidden)visible++;});count.textContent=say('Showing '+visible+' of '+rows.length,'عرض '+visible+' من '+rows.length);noMatches.hidden=visible!==0;};input.addEventListener('input',apply);apply();parent.append(tools,wrap,noMatches);}else parent.append(wrap);
 }
 function details(parent,values){const dl=E('dl',undefined,'sp-owner__details');values.forEach(([k,v])=>{const cell=E('div');cell.append(E('dt',k),E('dd',v||'—'));dl.append(cell);});parent.append(dl);}
 function detail(title,selectedDetail=false){const s=E('section',undefined,'sp-owner__panel');s.id=selectedDetail?'ownerDetail':'ownerPanel-'+document.querySelectorAll('.sp-owner__panel').length;s.append(E('h2',title));content.append(s);return s;}
 function field(form,name,title,type='text',options){const label=E('label',undefined,'sp-owner__field'+(type==='textarea'?' sp-owner__wide':''));label.htmlFor=form.id+'-'+name;label.append(E('span',title));let n;
  if(type==='select'){n=E('select');n.append(new Option(say('Choose…','اختر…'),''));options.forEach(([v,t])=>n.append(new Option(t,v)));}
  else if(type==='textarea')n=E('textarea');else{n=E('input');n.type=type;}
  n.id=form.id+'-'+name;n.name=name;n.required=true;if(['text','email'].includes(type))n.maxLength=type==='email'?100:120;if(type==='textarea'){n.minLength=10;n.maxLength=name==='scope'?1200:500;}if(type==='number'){n.min='1';n.max=name==='users'?'100000':'10000';n.step='1';}label.append(n);form.querySelector('.sp-owner__fields').append(label);return n;
 }
 function form(parent,title,method,submitText,make){parent.append(E('h2',title));const f=E('form'),fields=E('div',undefined,'sp-owner__fields'),button=E('button',submitText,'sp-btn sp-btn--primary');button.type='submit';f.id='owner-form-'+method;f.append(fields);parent.append(f);const collect=make(f);const actions=E('div',undefined,'sp-owner__form-actions'),reset=E('button',say('Clear form','مسح النموذج'),'sp-btn sp-btn--secondary');reset.type='reset';actions.append(reset,button);f.append(actions);f.addEventListener('input',e=>{f.dataset.dirty='true';clearFieldError(e.target);});f.addEventListener('change',()=>f.dataset.dirty='true');f.addEventListener('reset',()=>{f.dataset.dirty='false';f.querySelectorAll('[aria-invalid=true]').forEach(clearFieldError);});const keyId=method+':'+(selected()||'new');if(!formKeys.has(keyId))formKeys.set(keyId,crypto.randomUUID());const key=formKeys.get(keyId);
  f.addEventListener('submit',async event=>{event.preventDefault();if(busy||!f.reportValidity())return;const payload=collect();if(!payload)return;if([...content.querySelectorAll('form[data-dirty=true]')].some(other=>other!==f)){show('Save or clear the other edited form first.','احفظ النموذج الآخر الذي تعدّله أو امسحه أولًا.',true);return;}busy=true;const old=[...document.querySelectorAll('button,input,select,textarea')].map(n=>[n,n.disabled]);old.forEach(([n])=>n.disabled=true);f.setAttribute('aria-busy','true');const saveLabel=button.textContent;button.textContent=say('Saving…','جارٍ الحفظ…');let saved=false;
   try{await repo[method](payload,key);saved=true;data=normalize(await repo.snapshot());f.dataset.dirty='false';formKeys.delete(keyId);render();if(repo.mode==='server')show('Saved. No email was sent and no company access was changed.','تم الحفظ. لم يُرسل بريد ولم تتغير أي صلاحيات للشركة.');else show('Saved in this browser only. No email, bank verification or operational access was performed.','تم الحفظ في هذا المتصفح فقط. لم يُرسل بريد أو يُتحقق من بنك أو تُعدّل صلاحيات تشغيلية.');}
   catch(e){if(saved)show('Saved, but the list could not reload. Refresh to inspect it, or retry with the same request.','تم الحفظ، لكن تعذّر تحديث القائمة. حدّث الصفحة لمراجعته أو أعد المحاولة بنفس الطلب.',true);else{error(e);applyFieldErrors(f,e);}}finally{busy=false;old.forEach(([n,disabled])=>{if(n.isConnected)n.disabled=disabled;});f.removeAttribute('aria-busy');if(button.isConnected)button.textContent=saveLabel;}
  });return f;
 }
 function clearFieldError(n){if(!n?.name)return;n.setCustomValidity?.('');n.removeAttribute('aria-invalid');const id=n.dataset.ownerErrorId;if(id){document.getElementById(id)?.remove();n.removeAttribute('aria-describedby');delete n.dataset.ownerErrorId;}}
 function applyFieldErrors(f,e,focus=true){let first;Object.entries(e.fieldErrors||{}).forEach(([name,message])=>{const n=f.elements[name];if(!n||typeof message!=='string')return;clearFieldError(n);const id=n.id+'-error',hint=E('small',message.slice(0,500),'sp-owner__field-error');hint.id=id;n.setAttribute('aria-invalid','true');n.setAttribute('aria-describedby',id);n.dataset.ownerErrorId=id;n.setCustomValidity?.(hint.textContent);n.after(hint);first=first||n;});if(first&&focus)setTimeout(()=>first.focus(),0);}
 async function refreshRecords(initial=false){if(loading||busy)return;if(!initial&&dirty()){show('Save or clear your edited form before refreshing.','احفظ النموذج الذي تعدّله أو امسحه قبل تحديث السجلات.',true);return;}loading=true;const state=document.getElementById('ownerLoadState'),text=document.getElementById('ownerLoadMessage'),retry=document.getElementById('ownerRetry'),button=document.getElementById('ownerRefresh');state.hidden=false;state.dataset.error='false';state.setAttribute('role','status');text.dataset.ownerEn=isProfile?'Loading owner profile…':'Loading commercial records…';text.dataset.ownerAr=isProfile?'جارٍ تحميل ملف المالك…':'جارٍ تحميل السجلات التجارية…';text.textContent=say(text.dataset.ownerEn,text.dataset.ownerAr);retry.hidden=true;button.disabled=true;content.setAttribute('aria-busy','true');
  try{const session=await access.getSession();if(!session||(isProfile&&session.scope!=='platform-owner'))throw Object.assign(Error('OWNER_REQUIRED'),{code:'OWNER_REQUIRED'});data=isProfile?session:normalize(await repo.snapshot());render();content.hidden=false;state.hidden=true;}
  catch(e){data=null;content.replaceChildren();content.hidden=true;state.dataset.error='true';state.setAttribute('role','alert');text.dataset.ownerEn=isProfile?'The owner profile could not be loaded.':'Records could not be loaded. No unavailable records are shown as empty or safe.';text.dataset.ownerAr=isProfile?'تعذّر تحميل ملف المالك.':'تعذّر تحميل السجلات. لا نعرض البيانات غير المتاحة كأنها قائمة فارغة.';text.textContent=say(text.dataset.ownerEn,text.dataset.ownerAr);retry.hidden=false;error(e);}
  finally{loading=false;button.disabled=false;content.removeAttribute('aria-busy');}
 }
 function check(form,en,ar){const label=E('label',undefined,'sp-owner__check'),n=E('input');n.type='checkbox';n.name='acknowledgment';n.required=true;label.append(n,E('span',say(en,ar)));form.append(label);}
 const PACKAGES={essential:['Essential','أساسية'],business:['Business','أعمال'],enterprise:['Enterprise','مؤسسات']};
 const packageName=key=>PACKAGES[key]?say(...PACKAGES[key]):say('Not stated','غير محدد');
 // The package a request names: company requests carry it as a field, demo requests as the first line of the note.
 const requestPackage=r=>r.payload.plan||/^Plan: (essential|business|enterprise)(\n|$)/.exec(r.payload.needs||'')?.[1]||'';
 const todayIso=()=>new Date().toISOString().slice(0,10);
 function renewalText(v){const left=Math.round((Date.parse(v.endDate)-Date.parse(todayIso()))/86400000),followed=data.subscriptions.some(o=>o.companyId===v.companyId&&o.id!==v.id&&o.startDate>=v.endDate);
  if(followed)return say('Next agreement recorded','الاتفاق التالي مسجَّل');if(left<=0)return say('Ended · no renewal recorded','انتهى · لا تجديد مسجَّل');return left<=30?say('Due in '+left+' days','يستحق خلال '+left+' يومًا'):say(left+' days left','بقي '+left+' يومًا');}
 const collection=i=>i.status==='issued'&&i.dueDate<todayIso()?say('Overdue','متأخرة'):status(i.status);
 function requestView(){
  const s=section(say('Incoming commercial requests','الطلبات التجارية الواردة'));const search=E('input',undefined,'sp-owner__search');search.type='search';search.id='ownerSearch';search.value=filter;const l=E('label',say('Search company or billing email','ابحث باسم الشركة أو بريد التواصل'));l.htmlFor=search.id;s.append(l,search);const listing=E('div');s.append(listing);
  function draw(){const rows=data.requests.filter(r=>(requestName(r)+' '+requestEmail(r)).toLowerCase().includes(filter.toLowerCase()));table(listing,[say('Company','الشركة'),say('Contact','التواصل'),say('Request','الطلب'),say('Received','الوصول'),say('Progress','المتابعة'),say('Action','الإجراء')],rows.map(r=>[requestName(r),requestEmail(r),label(r.kind),day(r.createdAt),status(leadState(r.id)),open(r)]));}draw();search.addEventListener('input',()=>{filter=search.value;listing.replaceChildren();draw();});
  const r=data.requests.find(r=>r.id===selected());if(!r)return;const box=detail(requestName(r),true);details(box,[[say('Contact name','اسم جهة التواصل'),r.payload.name],[say('Email','البريد'),requestEmail(r)],[say('Expected sites','المواقع المتوقعة'),r.payload.sites],[say('Expected users','المستخدمون المتوقعون'),r.payload.people],[say('Request progress','متابعة الطلب'),label(leadState(r.id))],[say('Package asked about','الباقة المطلوبة'),packageName(requestPackage(r))]]);box.append(E('p',r.payload.needs||''));const states={new:['contacted','closed'],contacted:['demo-done','closed'],'demo-done':['closed'],closed:[]}[leadState(r.id)];
  if(states.length)form(box,say('Record follow-up','وثّق المتابعة'),'updateLead',say('Save follow-up','احفظ المتابعة'),f=>{const status=field(f,'status',say('Next progress state','حالة المتابعة التالية'),'select',states.map(s=>[s,label(s)])),note=field(f,'note',say('Follow-up note (10+ characters)','ملاحظة المتابعة (10 أحرف فأكثر)'),'textarea');return ()=>({requestId:r.id,status:status.value,note:note.value});});
  if(!data.companies.some(c=>c.requestId===r.id))box.append(link('Create commercial customer','إنشاء سجل عميل تجاري','companies/?request='+encodeURIComponent(r.id)));
 }
 function companiesView(){const s=section(say('Customer directory · commercial data only','دليل العملاء · بيانات تجارية فقط'));table(s,[say('Company','الشركة'),say('Billing contact','جهة الفوترة'),say('Company billing link','ربط فوترة الشركة'),say('Action','الإجراء')],data.companies.map(c=>[c.name,c.email,c.billingKey?say('Explicitly linked','مرتبط صراحةً'):say('Not linked','غير مرتبط'),open(c)]));
  const leads=data.requests.filter(r=>['contacted','demo-done'].includes(leadState(r.id))&&!data.companies.some(c=>c.requestId===r.id));
  if(leads.length){const box=detail(say('Add a commercial customer','أضف عميلًا تجاريًا'));form(box,say('From an existing request','من طلب موجود'),'createCompany',say('Save customer record','احفظ سجل العميل'),f=>{const r=field(f,'requestId',say('Contacted request','طلب تم التواصل معه'),'select',leads.map(r=>[r.id,requestName(r)+' · '+requestEmail(r)])),name=field(f,'name',say('Company name','اسم الشركة')),email=field(f,'email',say('Commercial contact email','بريد جهة التواصل التجارية'),'email');const fill=()=>{const v=leads.find(x=>x.id===r.value);if(v){name.value=requestName(v);email.value=requestEmail(v);}};r.addEventListener('change',fill);const id=new URL(location.href).searchParams.get('request');if(leads.some(r=>r.id===id)){r.value=id;fill();}check(f,'This is a commercial record, not a deployed company or an employee account.','هذا سجل تجاري، وليس شركة مجهزة تشغيليًا أو حساب موظف.');return ()=>({requestId:r.value,name:name.value,email:email.value});});}
  else s.append(E('p',say('Record contact on a new request before adding a customer.','وثّق التواصل على طلب جديد قبل إضافة العميل.')),link('Open requests','افتح الطلبات','requests/'));
  const c=company(selected());if(c&&!c.billingKey){const requests=data.requests.filter(r=>r.kind!=='demo'&&!data.companies.some(c=>c.billingKey===r.owner));const box=detail(say('Link customer billing explicitly','اربط فوترة العميل صراحةً'),true);box.append(E('p',say('Public demo requests are not matched to accounts by email. Select the company Admin’s own billing request after independently verifying the company. This never grants employee or permit access.','طلبات التجربة العامة لا تُربط بالحسابات حسب البريد. اختر طلب فوترة أدمن الشركة بعد التحقق من الشركة خارج النظام. الربط لا يمنح صلاحيات موظفين أو تصاريح.')));if(requests.length)form(box,c.name,'linkBilling',say('Record verified billing link','وثّق ربط الفوترة'),f=>{const r=field(f,'requestId',say('Company Admin quotation request','طلب عرض السعر من أدمن الشركة'),'select',requests.map(r=>[r.id,requestName(r)+' · '+requestEmail(r)])),note=field(f,'note',say('How was the company link verified?','كيف تم التحقق من ربط الشركة؟'),'textarea');check(f,'I verified this request belongs to this company.','تحققت أن الطلب يعود لهذه الشركة.');return ()=>({companyId:c.id,requestId:r.value,note:note.value});});}
 }
 function quotesView(){const s=section(say('Quotations and external customer decisions','عروض الأسعار وقرارات العميل الخارجية'));table(s,[say('Company','الشركة'),say('Agreed total','الإجمالي المتفق عليه'),say('Valid until','الصلاحية'),say('Status','الحالة'),say('Action','الإجراء')],data.quotes.map(q=>[company(q.companyId).name,money(q),day(q.validUntil),status(q.status),open(q)]));
  if(data.companies.length){const box=detail(say('Prepare a quotation','جهّز عرض سعر'));box.append(E('p',say('Enter the final agreed total, including any applicable taxes. This preview does not calculate tax or send documents.','أدخل الإجمالي النهائي المتفق عليه شاملًا الضرائب إن وجدت. المعاينة لا تحسب ضريبة ولا ترسل مستندات.')));form(box,say('Scope and price','النطاق والسعر'),'createQuote',say('Save quotation draft','احفظ مسودة العرض'),f=>{const companyId=field(f,'companyId',say('Customer company','الشركة العميلة'),'select',data.companies.map(c=>[c.id,c.name])),currency=field(f,'currency',say('Currency','العملة'),'select',[['JOD',say('Jordanian dinar (3 decimals)','دينار أردني (3 منازل)')],['USD',say('US dollar (2 decimals)','دولار أمريكي (منزلتان)')]]),total=field(f,'total',say('Final total','الإجمالي النهائي'));total.inputMode='decimal';const sites=field(f,'sites',say('Included sites','المواقع المشمولة'),'number'),users=field(f,'users',say('Included users','المستخدمون المشمولون'),'number'),validUntil=field(f,'validUntil',say('Valid until','صالح حتى'),'date'),scope=field(f,'scope',say('Term, setup, training and support scope','مدة الاتفاق والإعداد والتدريب ونطاق الدعم'),'textarea');const template=E('button',say('Insert scope outline','أدرج مخطط النطاق'),'sp-btn sp-btn--secondary sp-owner__wide');template.type='button';template.addEventListener('click',()=>{if(!companyId.value){show('Choose the customer company first.','اختر الشركة العميلة أولًا.',true);return;}if(scope.value.trim()){show('The scope already has text. Clear it first to insert the outline.','في حقل النطاق نص. امسحه أولًا لإدراج المخطط.',true);return;}const asked=data.requests.find(r=>r.id===company(companyId.value)?.requestId),latest=data.requests.filter(r=>r.owner===company(companyId.value)?.billingKey&&r.kind!=='demo').at(-1),plan=requestPackage(latest||asked||{payload:{}});scope.value=say('Package: '+packageName(plan)+'\nTerm: annual agreement\nSubscription for the term: \nSetup and training (one-time): \nSupport: \nAdditional fees: ','الباقة: '+packageName(plan)+'\nالمدة: اتفاق سنوي\nاشتراك المدة: \nالإعداد والتدريب (مرة واحدة): \nالدعم: \nرسوم إضافية: ');scope.dispatchEvent(new Event('input',{bubbles:true}));});scope.closest('label').after(template);return ()=>({companyId:companyId.value,currency:currency.value,total:total.value,sites:Number(sites.value),users:Number(users.value),validUntil:validUntil.value,scope:scope.value});});}
  const q=quote(selected());if(q){const box=detail(company(q.companyId).name+' · '+money(q),true);box.append(E('p',q.scope));const states={draft:['sent'],sent:['accepted','declined']}[q.status];if(states)form(box,say('Record an external action','وثّق إجراءً خارجيًا'),'updateQuote',say('Record action','وثّق الإجراء'),f=>{const status=field(f,'status',say('Action already taken outside this preview','الإجراء المنفذ خارج المعاينة'),'select',states.map(s=>[s,label(s)])),note=field(f,'note',say('Delivery or customer decision evidence','توثيق الإرسال أو قرار العميل'),'textarea');check(f,'I am recording a documented external action, not accepting on the customer’s behalf.','أوثّق إجراءً خارجيًا مثبتًا، ولا أوافق نيابةً عن العميل.');return ()=>({quoteId:q.id,status:status.value,note:note.value});});if(q.status==='accepted')box.append(link('Prepare agreement','جهّز الاتفاق','subscriptions/'));}
 }
 function subscriptionsView(){const s=section(say('Agreements and renewals','الاتفاقات والتجديدات'));table(s,[say('Company','الشركة'),say('Start','البداية'),say('Renewal / end','التجديد / النهاية'),say('Commercial status','الحالة التجارية'),say('Renewal follow-up','متابعة التجديد'),say('Action','الإجراء')],data.subscriptions.map(v=>[company(v.companyId).name,day(v.startDate),day(v.endDate),v.endDate<=todayIso()?say('Agreement period ended','انتهت مدة الاتفاق'):status(v.status),renewalText(v),open(v)]));
  s.append(E('p',say('Nothing renews or is charged automatically. A renewal needs a new accepted quotation. No grace period or cancellation policy is defined yet.','لا يوجد تجديد أو خصم تلقائي. التجديد يحتاج عرضًا جديدًا مقبولًا. لا توجد فترة سماح أو سياسة إلغاء معتمدة بعد.'),'sp-owner__muted'));
  const available=data.quotes.filter(q=>q.status==='accepted'&&!data.subscriptions.some(s=>s.quoteId===q.id));if(available.length){const box=detail(say('Record an accepted agreement','وثّق اتفاقًا مقبولًا'));form(box,say('Agreed service period','فترة الخدمة المتفق عليها'),'createSubscription',say('Create commercial agreement','أنشئ الاتفاق التجاري'),f=>{const q=field(f,'quoteId',say('Accepted quotation','عرض السعر المقبول'),'select',available.map(q=>[q.id,company(q.companyId).name+' · '+money(q)])),start=field(f,'startDate',say('Start date','تاريخ البداية'),'date'),end=field(f,'endDate',say('End / renewal date','تاريخ النهاية والتجديد'),'date');return ()=>({quoteId:q.value,startDate:start.value,endDate:end.value});});}
  const v=data.subscriptions.find(s=>s.id===selected());if(v){const box=detail(company(v.companyId).name,true);box.append(E('p',say('Payment and setup are separate records. Saving an agreement does not deploy a company or activate permits. Renewal uses a newly accepted quotation and a non-overlapping service period.','التحصيل والتجهيز سجلان منفصلان. حفظ الاتفاق لا يجهز شركة أو يفعّل تصاريح. التجديد يحتاج عرضًا جديدًا مقبولًا وفترة خدمة غير متداخلة.')));if(v.status==='paid-awaiting-setup')form(box,say('Record setup confirmation · preview','وثّق تأكيد التجهيز · معاينة'),'confirmSetup',say('Record setup completed','وثّق اكتمال التجهيز'),f=>{const note=field(f,'note',say('Deployment confirmation evidence','توثيق تأكيد التجهيز'),'textarea');check(f,'This is a local commercial record only. Actual tenant provisioning remains a backend operation.','هذا سجل تجاري محلي فقط. تجهيز الشركة الحقيقي من مسؤولية الباك اند.');return ()=>({subscriptionId:v.id,note:note.value});});else box.append(link('Open invoices & collection','افتح الفواتير والتحصيل','invoices/'));}
 }
 function invoicesView(){const s=section(say('Invoice records · no card processing','سجلات الفواتير · بدون معالجة بطاقات'));table(s,[say('Invoice','الفاتورة'),say('Company','الشركة'),say('Total','الإجمالي'),say('Due','الاستحقاق'),say('Collection','التحصيل'),say('Action','الإجراء')],data.invoices.map(i=>[i.number,company(i.companyId).name,money(i),day(i.dueDate),collection(i),open(i)]));
  s.append(E('p',say('Who confirms a payment: an online card payment is confirmed by the payment provider. A bank or CliQ transfer is checked and recorded by you, the platform owner; a receipt or screenshot alone is not payment. Both are written to the commercial audit.','من يؤكد الدفعة: دفع البطاقة الإلكتروني يؤكده مزوّد الدفع. الحوالة البنكية أو CliQ تتحقق منها وتسجلها أنت بصفتك مالك المنصة؛ الإيصال أو لقطة الشاشة وحدهما ليسا دفعًا. ويُسجَّل الاثنان في سجل التدقيق التجاري.'),'sp-owner__muted'));
  const available=data.subscriptions.filter(v=>!data.invoices.some(i=>i.subscriptionId===v.id));if(available.length){const box=detail(say('Prepare an invoice record','جهّز سجل فاتورة'));form(box,say('From the accepted agreement','من الاتفاق المقبول'),'issueInvoice',say('Issue preview invoice','أصدر فاتورة المعاينة'),f=>{const subscriptionId=field(f,'subscriptionId',say('Agreement · fixed quotation amount','الاتفاق · مبلغ العرض الثابت'),'select',available.map(v=>[v.id,company(v.companyId).name+' · '+money(quote(v.quoteId))])),dueDate=field(f,'dueDate',say('Payment due date','موعد الاستحقاق'),'date');check(f,'This is a preview record, not a delivered or tax-compliant invoice.','هذا سجل معاينة، وليس فاتورة مرسلة أو معتمدة ضريبيًا.');return ()=>({subscriptionId:subscriptionId.value,dueDate:dueDate.value});});}
  const i=data.invoices.find(i=>i.id===selected());if(i){const box=detail(company(i.companyId).name+' · '+money(i),true);details(box,[[say('Invoice','الفاتورة'),i.number],[say('Collection','التحصيل'),label(i.status)],[say('Total is locked to quotation','الإجمالي ثابت من عرض السعر'),money(i)]]);if(i.status==='issued')form(box,say('Record a full bank transfer · preview','وثّق تحويلًا بنكيًا كاملًا · معاينة'),'recordPayment',say('Record verified transfer','وثّق التحويل المتحقق منه'),f=>{const reference=field(f,'reference',say('Unique transfer reference (5+ characters)','مرجع تحويل فريد (5 أحرف فأكثر)'));reference.minLength=5;reference.maxLength=100;const paidDate=field(f,'paidDate',say('Actual payment date','تاريخ التحصيل الفعلي'),'date'),note=field(f,'note',say('Verification evidence (10+ characters)','دليل التحقق (10 أحرف فأكثر)'),'textarea');check(f,'I checked the external transfer for the exact full amount. This preview does not contact the bank.','تحققت من التحويل الخارجي لكامل المبلغ بالضبط. المعاينة لا تتصل بالبنك.');return ()=>({invoiceId:i.id,reference:reference.value,paidDate:paidDate.value,note:note.value});});else{const p=data.payments.find(p=>p.invoiceId===i.id);details(box,[[say('Method','الطريقة'),p.method==='online-card'?say('Online card, confirmed by the provider','بطاقة إلكترونيًا بتأكيد المزوّد'):say('Bank transfer, recorded by the platform owner','حوالة بنكية سجلها مالك المنصة')],[say('Transfer reference','مرجع التحويل'),p.reference],[say('Payment date','تاريخ التحصيل'),day(p.paidDate)],[say('Verification note','ملاحظة التحقق'),p.note]]);box.append(link('Continue to agreement setup','تابع لتجهيز الاتفاق','subscriptions/?id='+encodeURIComponent(i.subscriptionId)));}}
 }
 function dashboard(){SafePermitOwnerDashboard.mount(content,data);}

 function render(){if(!data||!content)return;tableSeq=0;content.replaceChildren();({dashboard,profile:profileView,requests:requestView,companies:companiesView,quotes:quotesView,subscriptions:subscriptionsView,invoices:invoicesView,audit(){const s=section(say('Commercial events · local append-only history','الأحداث التجارية · سجل محلي متتابع'));table(s,[say('Time','الوقت'),say('Event','الحدث'),say('Record reference','مرجع السجل'),say('Evidence / note','التوثيق والملاحظة')],data.audit.slice().reverse().map(e=>[day(e.at),events[e.type]?say(...events[e.type]):e.type,e.entityId,e.note]));}}[view]||dashboard)();overview(view);}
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
  swap('Local frontend preview, separate from company Admin. No real authentication, email delivery, payment verification or company deployment is connected.','Separate from company Admin. Commercial records are stored on the server. Email delivery, tax invoices and company deployment are not connected.','منفصلة عن أدمن الشركة. السجلات التجارية محفوظة على الخادم. إرسال البريد والفواتير الضريبية وتجهيز الشركات غير مربوطة.');
 }
 async function init(){bindOwnerDrawer();serverWording();
 translate();document.addEventListener('safepermit:languagechange',translate);document.getElementById('ownerLanguage')?.addEventListener('click',()=>root.SafePermitI18n.setLanguage(arabic()?'en':'ar'));document.getElementById('ownerTheme')?.addEventListener('click',()=>root.SafePermitTheme.toggleTheme(document.getElementById('ownerTheme')));

  if(view==='login'&&access.mode==='server'){
   const box=document.querySelector('.auth-form');
   [...box.children].forEach(n=>{if(n.id!=='ownerFeedback'&&!n.matches('a.auth-link'))n.remove();});
   const f=E('form');f.id='ownerSignInForm';f.noValidate=true;
   const field=(id,type,en,ar,auto)=>{const w=E('div',undefined,'auth-field spg-field'),l=E('label');l.htmlFor=id;l.textContent=say(en,ar);l.dataset.ownerEn=en;l.dataset.ownerAr=ar;const wrap=E('div',undefined,'auth-input-wrap'),i=E('input');i.id=id;i.name=id;i.type=type;i.required=true;i.autocomplete=auto;wrap.append(i);w.append(l,wrap);f.append(w);return i;};
   const email=field('ownerEmail','email','Email address','البريد الإلكتروني','username'),password=field('ownerPassword','password','Password','كلمة المرور','current-password');
   const submit=E('button',say('Sign in as platform owner','دخول مالك المنصة'),'sp-btn sp-btn--primary auth-submit');submit.type='submit';f.append(submit);
   box.prepend(f);
   // Second sign-in step: the form steps aside, the shared panel asks for the factor; nothing opens before the server accepts it.
   const restore=()=>{document.querySelectorAll('.sp-mfa-host').forEach(n=>n.remove());f.hidden=false;password.value='';busy=false;submit.disabled=false;submit.removeAttribute('aria-busy');};
   const notOwner=['This account is not a platform owner. Company staff sign in from the company page.','هذا الحساب ليس لمالك المنصة. يدخل موظفو الشركة من صفحة الشركة.'];
   const secondStep=state=>{f.hidden=true;const holder=E('div',undefined,'sp-mfa-host');f.after(holder);
    root.SafePermitMfa.run({container:holder,state,
     onDone:async()=>{try{await access.completeSignIn();location.assign('../dashboard/');}catch(err){restore();show(...(err.code==='NOT_OWNER'?notOwner:['Could not sign in. Check the connection and retry.','تعذّر تسجيل الدخول. تحقّق من الاتصال وحاول مجددًا.']),true);}},
     onRestart:reason=>{restore();if(reason)show(reason.en,reason.ar,true);password.focus();}});};
   f.addEventListener('submit',async e=>{e.preventDefault();if(busy)return;if(!email.value.trim()||!password.value){show('Enter your email and password.','أدخل البريد الإلكتروني وكلمة المرور.',true);return;}busy=true;submit.disabled=true;submit.setAttribute('aria-busy','true');try{await access.signIn(email.value.trim(),password.value);location.assign('../dashboard/');}catch(err){if(err.code==='MFA_REQUIRED'&&root.SafePermitMfa){secondStep(err.mfa);return;}const m={INVALID_CREDENTIALS:['The email or password is not correct.','البريد الإلكتروني أو كلمة المرور غير صحيحة.'],NOT_OWNER:['This account is not a platform owner. Company staff sign in from the company page.','هذا الحساب ليس لمالك المنصة. يدخل موظفو الشركة من صفحة الشركة.']}[err.code]||['Could not sign in. Check the connection and retry.','تعذّر تسجيل الدخول. تحقّق من الاتصال وحاول مجددًا.'];show(...m,true);password.value='';busy=false;submit.disabled=false;submit.removeAttribute('aria-busy');}});
   return;
  }
  if(view==='login'){const b=document.getElementById('ownerEnter'),consent=document.getElementById('ownerPreviewConsent');consent.addEventListener('change',()=>b.disabled=!consent.checked);b.addEventListener('click',async()=>{if(!consent.checked||busy)return;busy=true;b.disabled=true;try{throw Object.assign(Error('SERVER_REQUIRED'),{code:'SERVER_REQUIRED'});}catch(e){error(e);busy=false;b.disabled=false;}});return;}
  document.getElementById('ownerRefresh').addEventListener('click',()=>refreshRecords());document.getElementById('ownerRetry').addEventListener('click',()=>refreshRecords());window.addEventListener('beforeunload',e=>{if(dirty()||busy){e.preventDefault();e.returnValue='';}});
  document.getElementById('ownerSignOut').addEventListener('click',async()=>{if(dirty()||busy){show('Save or clear the current form before leaving the owner preview.','احفظ النموذج الحالي أو امسحه قبل إنهاء معاينة المالك.',true);return;}await access.signOut();location.assign('../login/');});
  if(!(await access.getSession())){location.replace('../login/');return;}
  const recheck=async()=>{if(!(await access.getSession(true))){data=null;content.replaceChildren();content.hidden=true;location.replace('../login/');}};window.addEventListener('focus',()=>recheck().catch(error));document.addEventListener('visibilitychange',()=>{if(!document.hidden)recheck().catch(error);});setInterval(()=>recheck().catch(error),30000);content.setAttribute('data-i18n-ignore','');if(view==='reports'){document.getElementById('ownerLoadState').hidden=true;content.hidden=false;root.SafePermitReports.mount({scope:'owner',host:content,refreshButton:document.getElementById('ownerRefresh')});return;}await refreshRecords(true);
 }
 init().catch(e=>{error(e);const state=document.getElementById('ownerLoadState'),message=document.getElementById('ownerLoadMessage'),retry=document.getElementById('ownerRetry');if(state){state.hidden=false;state.dataset.error='true';state.setAttribute('role','alert');message.removeAttribute('data-owner-en');message.removeAttribute('data-owner-ar');message.textContent=say('Access or records could not be loaded. Retry when the connection is restored.','تعذّر تحميل صلاحية الدخول أو السجلات. أعد المحاولة عند عودة الاتصال.');retry.hidden=false;}});
})(window);
