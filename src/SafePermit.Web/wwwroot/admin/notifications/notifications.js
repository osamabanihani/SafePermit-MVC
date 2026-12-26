(function(){const seed=[];
const localStorage=window.SafePermitAccountData?.storage || window.localStorage;
const actor=window.SafePermitAccounts?.sessionAccount();
let items;
try { items=JSON.parse(localStorage.getItem('safePermitAdminNotifications')||'null'); } catch (_) {}
if(!Array.isArray(items)) items=actor?[]:seed;
const label=(en,ar)=>document.documentElement?.lang==='ar'?ar:en;
// One date shape across the workspace: "26 Dec 2026 · 15:30", Latin digits in both languages.
const when=v=>{if(!Number.isFinite(Date.parse(v)))return '';const d=new Date(v),loc=label('en-GB','ar-EG-u-nu-latn');return d.toLocaleDateString(loc,{day:'numeric',month:'short',year:'numeric'})+' · '+d.toLocaleTimeString(loc,{hour:'2-digit',minute:'2-digit',hour12:false});};
// What the Admin chose in Settings (kept in this browser): which events appear, and how long before an end to warn.
let notify={};try{notify=JSON.parse(window.localStorage.getItem('safePermitAdminSettings')||'null')?.notifications||{};}catch(_){}
const kindOf=p=>({'Pending Admin Approval':'reviewAssignment',Approved:'finalApproval',Expired:'permitExpiry','Returned for Correction':'returnedRejected',Rejected:'returnedRejected'}[p.status]||'');
// Titles and times are written in the page language, so a language switch builds the list again; read marks are kept by id.
function build(){
 const previous=items;
 items=window.SafePermitData.readKnownPermits().filter(p=>(['Pending Admin Approval','Approved','Active','Stopped','Expired','Returned for Correction','Rejected'].includes(p.status)||!window.SafePermitStatusDisplay.isLegacy(p.status))).map(p=>({
  id:p.id+':'+(p.revision||1)+':'+p.status+':'+(p.updatedAt||p.submittedAt||'legacy'),kind:kindOf(p),permit:p.id,
  cat:p.status==='Pending Admin Approval'?'approval':p.status==='Approved'?'activation':p.status==='Active'?(p.closureRequest||p.completionReport?.status==='Acknowledged'?'closure':'active'):p.status==='Stopped'?'stopped':p.status==='Expired'?'validity':p.status==='Returned for Correction'||p.status==='Rejected'?'outcome':'update',
  type:p.status==='Pending Admin Approval'?'approval':'lifecycle',
  // The worker asked to close an Active permit: that is the next thing the admin has to do for it.
  title:p.status==='Active'&&p.completionReport?.status==='Acknowledged'?label('Final report acknowledged — ready to close','التقرير النهائي مؤكَّد — جاهز للإغلاق'):p.status==='Active'&&p.closureRequest?label('Closure requested','طلب إغلاق'):({'Pending Admin Approval':label('Ready for final approval','جاهز للاعتماد النهائي'),Approved:label('Approved — ready to activate','معتمد — جاهز للتفعيل'),Active:label('Active','فعّال'),Stopped:label('Work stopped','تم إيقاف العمل'),Expired:label('Permit expired','انتهى التصريح'),'Returned for Correction':label('Returned for correction','أُعيد للتصحيح'),Rejected:label('Rejected','مرفوض')}[p.status]||p.status),
  text:p.id+' · '+(p.basicInfo?.workTitle||p.workTitle||'')+(p.status==='Active'&&p.closureRequest?.note?' · '+p.closureRequest.note:''),time:when(p.status==='Active'&&p.closureRequest?.requestedAt||p.updatedAt||p.resubmittedAt||p.submittedAt),read:false
 })).map(n=>({...n,read:previous.some(old=>old.id===n.id&&old.read===true)})).filter(n=>!n.kind||notify[n.kind]!==false);
 // A live permit close to its end: the warning lead time is the Admin's setting (30 minutes unless saved otherwise).
 const lead=Number(notify.expiryAlertMinutes)>0?Number(notify.expiryAlertMinutes):30;
 if(notify.permitExpiry!==false)window.SafePermitData.readKnownPermits().filter(p=>p.status==='Active'&&p.basicInfo?.endDate&&p.basicInfo?.endTime).forEach(p=>{
  const end=Date.parse(p.basicInfo.endDate+'T'+p.basicInfo.endTime),left=(end-Date.now())/60000;
  if(!(left>0&&left<=lead))return;
  const id=p.id+':expiring:'+p.basicInfo.endDate+'T'+p.basicInfo.endTime;
  items.unshift({id,kind:'permitExpiry',type:'lifecycle',permit:p.id,cat:'validity',title:label('Ends in '+Math.ceil(left)+' minutes','ينتهي خلال '+Math.ceil(left)+' دقيقة'),text:p.id+' · '+(p.basicInfo.workTitle||p.workTitle||''),time:when(new Date(end).toISOString()),read:previous.some(old=>old.id===id&&old.read===true)});
 });
}
if(actor)build();
const list=document.getElementById('notificationList'),filter=document.getElementById('notificationFilter'),feedback=document.getElementById('notificationFeedback');
const pick=(en,ar)=>document.documentElement?.lang==='ar'?ar:en;
function escapeHTML(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
// The same layout as the Safety Officer's notifications: four counters, filter buttons with a search, then one panel of notifications.
// The filter buttons drive the existing select (kept hidden), so the page keeps one source for its filter.
const FILTERS=['all','unread','approval','lifecycle'];
const words={all:['All','الكل'],unread:['Unread','غير مقروءة'],approval:['Final approvals','الاعتمادات النهائية'],lifecycle:['Permit updates','تحديثات التصاريح']};
const statWords={all:['All notifications','كل الإشعارات','Admin workflow events','أحداث سير العمل للإدارة'],unread:['Unread','غير مقروءة','Need your attention','تحتاج انتباهك'],
 approval:['Final approvals','الاعتمادات النهائية','Waiting for your decision','بانتظار قرارك'],lifecycle:['Permit updates','تحديثات التصاريح','Activation, closure and stops','التفعيل والإغلاق والإيقاف']};
let chrome=null;
function mountChrome(){
 if(!(typeof document.createElement==='function'&&list&&list.parentElement&&typeof list.before==='function'&&filter&&typeof filter.closest==='function'))return;
 const make=(tag,cls)=>{const n=document.createElement(tag);if(cls)n.className=cls;return n;};
 const summary=make('section','admin-notice-summary'),stats={};
 for(const key of FILTERS){const card=make('article','admin-notice-stat');card.append(make('span'),make('strong'),make('small'));summary.append(card);stats[key]=card;}
 const panel=make('section','admin-notice-panel'),bar=make('div','admin-notice-toolbar'),group=make('div','admin-notice-filters'),buttons={};
 group.setAttribute('role','group');
 for(const key of FILTERS){const button=make('button','admin-notice-filter');button.type='button';button.dataset.filter=key;button.addEventListener('click',()=>{filter.value=key;filter.dispatchEvent(new Event('change'));});group.append(button);buttons[key]=button;}
 const search=make('div','admin-notice-search'),input=make('input');
 search.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m16 16 5 5"></path></svg>';
 input.type='search';input.id='notificationSearch';input.autocomplete='off';input.addEventListener('input',()=>render());search.append(input);
 bar.append(group,search);
 const foot=make('p','admin-notice-footer');
 const tools=filter.closest('.active-toolbar');if(tools){tools.hidden=true;tools.after(summary);}else list.before(summary);
 list.before(panel);panel.append(bar,list,foot);
 // A notification is a pointer to its permit; the QR code belongs on the permit's own page.
 list.dataset.spRowQr='off';
 chrome={stats,buttons,group,input,foot};
}
mountChrome();
// One bounded page of notifications at a time; the filter and Mark all as read cover every notification (client-pager.js).
const pager=window.SafePermitPager?window.SafePermitPager.mount({host:list.parentElement,after:list,size:50,nounEn:'notifications',scrollTo:list,onPage:()=>render()}):null;
// Each notification names what it is about; the tone colours only the icon, the words carry the meaning.
const CATS={approval:['Final approval','اعتماد نهائي','warning'],activation:['Activation','التفعيل','warning'],closure:['Closure','الإغلاق','warning'],active:['Active work','عمل نشط','success'],
 stopped:['Stop work','إيقاف العمل','danger'],validity:['Validity','الصلاحية','danger'],outcome:['Review outcome','نتيجة المراجعة','info'],update:['Permit update','تحديث تصريح','info']};
const BELL='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9a6 6 0 0 1 12 0c0 7 3 6 3 8H3c0-2 3-1 3-8M10 21h4"/></svg>';
function card(n){
 const cat=CATS[n.cat]||(n.type==='approval'?CATS.approval:CATS.update);
 const review=n.cat==='approval'||n.cat==='outcome'||(!n.cat&&n.type==='approval');
 const open=n.permit?'<a data-notification-open href="'+(review?'../review-permit/?id=':'../active-permits/?q=')+encodeURIComponent(n.permit)+'">'+escapeHTML(review?pick('Review permit →','مراجعة التصريح ←'):pick('Open in Permit control →','فتح في التحكم بالتصاريح ←'))+'</a>':'';
 return '<article class="notification-card'+(!n.read?' is-unread':'')+'" data-id="'+escapeHTML(n.id)+'" data-tone="'+cat[2]+'"><div class="notification-icon" aria-hidden="true">'+BELL+'</div>'+
  '<div class="notification-body"><div class="notification-top"><div>'+(!n.read?'<span class="notification-sr" data-i18n-ignore>'+pick('Unread','غير مقروء')+'</span>':'')+'<span class="notification-category" data-i18n-ignore>'+escapeHTML(pick(cat[0],cat[1]))+'</span><h3>'+escapeHTML(n.title)+'</h3></div><time>'+escapeHTML(n.time)+'</time></div>'+
  '<p>'+escapeHTML(n.text)+'</p><div class="notification-footer notification-item__footer">'+open+
  (!n.read?'<button type="button" class="notification-read" data-i18n-ignore data-notification-read="'+escapeHTML(n.id)+'" aria-label="'+escapeHTML(pick('Mark notification read: ','تحديد الإشعار كمقروء: ')+n.title)+'">'+pick('Mark as read','تحديد كمقروء')+'</button>':'<span class="notification-state" data-i18n-ignore>'+pick('Read','مقروء')+'</span>')+
  '</div></div>'+(!n.read?'<span class="notification-dot" aria-hidden="true"></span>':'')+'</article>';
}
function paintChrome(shown){
 const counts={all:items.length,unread:items.filter(n=>!n.read).length,approval:items.filter(n=>n.type==='approval').length,lifecycle:items.filter(n=>n.type==='lifecycle').length};
 for(const key of FILTERS){const s=chrome.stats[key],w=statWords[key];s.children[0].textContent=pick(w[0],w[1]);s.children[1].textContent=String(counts[key]);s.children[2].textContent=pick(w[2],w[3]);
  const b=chrome.buttons[key];b.textContent=pick(words[key][0],words[key][1]);b.setAttribute('aria-pressed',String(filter.value===key));}
 chrome.group.setAttribute('aria-label',pick('Notification filters','تصفية الإشعارات'));
 chrome.input.placeholder=pick('Search notifications…','ابحث في الإشعارات…');chrome.input.setAttribute('aria-label',pick('Search notifications','ابحث في الإشعارات'));
 chrome.foot.textContent=pick(shown===1?'1 notification shown':shown+' notifications shown','الإشعارات المعروضة: '+shown);
}
function render(){
 const q=chrome?chrome.input.value.trim().toLowerCase():'';
 const matching=items.filter(n=>(filter.value==='all'||(filter.value==='unread'&&!n.read)||n.type===filter.value)&&(!q||(String(n.title)+' '+String(n.text)).toLowerCase().includes(q)));
 if(pager)pager.sync(filter.value+'|'+q);
 const slice=pager?pager.update(matching.length):{start:0,end:matching.length};
 const rows=matching.slice(slice.start,slice.end);
 list.innerHTML=rows.map(card).join('')||'<div class="active-empty">'+pick('No notifications in this view.','لا توجد إشعارات في هذا العرض.')+'</div>';
 if(chrome)paintChrome(rows.length);
}
function store(next){localStorage.setItem('safePermitAdminNotifications',JSON.stringify(next));}
function saveRead(id){
 const next=items.map(n=>id===null||String(n.id)===String(id)?{...n,read:true}:n);
 try {store(next);}
 catch(_){feedback.setAttribute('role','alert');feedback.textContent=pick('Read state not saved. Your notifications remain unchanged; retry.','لم تُحفظ حالة القراءة. بقيت الإشعارات دون تغيير؛ أعد المحاولة.');return;}
 items=next;render();feedback.setAttribute('role','status');feedback.textContent=pick('Read state saved on this browser.','حُفظت حالة القراءة في هذا المتصفح.');
 if(id!==null)(list.querySelector('[data-notification-read]')||(chrome?chrome.buttons[filter.value]:filter)).focus();
}
// Opening a notification's permit also marks it read; the page is left as it is so the link still navigates.
list.addEventListener('click',event=>{const card=event.target.closest('[data-id]');if(!card||!items.some(n=>String(n.id)===card.dataset.id&&!n.read))return;
 if(event.target.closest('a')){try{const next=items.map(n=>String(n.id)===card.dataset.id?{...n,read:true}:n);store(next);items=next;}catch(_){}return;}
 saveRead(card.dataset.id);});
filter.addEventListener('change',render);
document.getElementById('markAllRead').addEventListener('click',()=>saveRead(null));
document.addEventListener?.('safepermit:languagechange',()=>{if(actor)build();render();});
render();
})();
