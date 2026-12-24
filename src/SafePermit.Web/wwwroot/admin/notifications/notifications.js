(function(){const seed=[];
const localStorage=window.SafePermitAccountData?.storage || window.localStorage;
const actor=window.SafePermitAccounts?.sessionAccount();
let items;
try { items=JSON.parse(localStorage.getItem('safePermitAdminNotifications')||'null'); } catch (_) {}
if(!Array.isArray(items)) items=actor?[]:seed;
const label=(en,ar)=>document.documentElement?.lang==='ar'?ar:en;
const when=v=>Number.isFinite(Date.parse(v))?new Date(v).toLocaleString(label('en-GB','ar-JO')):'';
// What the Admin chose in Settings (kept in this browser): which events appear, and how long before an end to warn.
let notify={};try{notify=JSON.parse(window.localStorage.getItem('safePermitAdminSettings')||'null')?.notifications||{};}catch(_){}
const kindOf=p=>({'Pending Admin Approval':'reviewAssignment',Approved:'finalApproval',Expired:'permitExpiry','Returned for Correction':'returnedRejected',Rejected:'returnedRejected'}[p.status]||'');
// Titles and times are written in the page language, so a language switch builds the list again; read marks are kept by id.
function build(){
 const previous=items;
 items=window.SafePermitData.readKnownPermits().filter(p=>(['Pending Admin Approval','Approved','Active','Stopped','Expired','Returned for Correction','Rejected'].includes(p.status)||!window.SafePermitStatusDisplay.isLegacy(p.status))).map(p=>({
  id:p.id+':'+(p.revision||1)+':'+p.status+':'+(p.updatedAt||p.submittedAt||'legacy'),kind:kindOf(p),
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
  items.unshift({id,kind:'permitExpiry',type:'lifecycle',title:label('Ends in '+Math.ceil(left)+' minutes','ينتهي خلال '+Math.ceil(left)+' دقيقة'),text:p.id+' · '+(p.basicInfo.workTitle||p.workTitle||''),time:when(new Date(end).toISOString()),read:previous.some(old=>old.id===id&&old.read===true)});
 });
}
if(actor)build();
const list=document.getElementById('notificationList'),filter=document.getElementById('notificationFilter'),feedback=document.getElementById('notificationFeedback');
const pick=(en,ar)=>document.documentElement?.lang==='ar'?ar:en;
function escapeHTML(v){return String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))}
// One bounded page of notifications at a time; the filter and Mark all as read cover every notification (client-pager.js).
const pager=window.SafePermitPager?window.SafePermitPager.mount({host:list.parentElement,after:list,size:50,nounEn:'notifications',scrollTo:list,onPage:()=>render()}):null;
function render(){
 const matching=items.filter(n=>filter.value==='all'||(filter.value==='unread'&&!n.read)||n.type===filter.value);
 if(pager)pager.sync(filter.value);
 const slice=pager?pager.update(matching.length):{start:0,end:matching.length};
 const rows=matching.slice(slice.start,slice.end);
 list.innerHTML=rows.map(n=>'<article class="notification-card '+(!n.read?'is-unread':'')+'" data-id="'+escapeHTML(n.id)+'"><div class="notification-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9a6 6 0 0 1 12 0c0 7 3 6 3 8H3c0-2 3-1 3-8M10 21h4"/></svg></div><div><h3>'+escapeHTML(n.title)+'</h3><p>'+escapeHTML(n.text)+'</p>'+
 (!n.read?'<button type="button" class="sp-btn sp-btn--secondary" data-i18n-ignore data-notification-read="'+escapeHTML(n.id)+'" aria-label="'+escapeHTML(pick('Mark notification read: ','تحديد الإشعار كمقروء: ')+n.title)+'">'+pick('Mark as read','تحديد كمقروء')+'</button>':'<span data-i18n-ignore>'+pick('Read','مقروء')+'</span>')+'</div><time>'+escapeHTML(n.time)+'</time></article>').join('')||'<div class="active-empty">'+pick('No notifications in this view.','لا توجد إشعارات في هذا العرض.')+'</div>';
}
function saveRead(id){
 const next=items.map(n=>id===null||String(n.id)===String(id)?{...n,read:true}:n);
 try {localStorage.setItem('safePermitAdminNotifications',JSON.stringify(next));}
 catch(_){feedback.setAttribute('role','alert');feedback.textContent=pick('Read state not saved. Your notifications remain unchanged; retry.','لم تُحفظ حالة القراءة. بقيت الإشعارات دون تغيير؛ أعد المحاولة.');return;}
 items=next;render();feedback.setAttribute('role','status');feedback.textContent=pick('Read state saved on this browser.','حُفظت حالة القراءة في هذا المتصفح.');
 if(id!==null)(list.querySelector('[data-notification-read]')||filter).focus();
}
list.addEventListener('click',event=>{const card=event.target.closest('[data-id]');if(card&&items.some(n=>String(n.id)===card.dataset.id&&!n.read))saveRead(card.dataset.id);});
filter.addEventListener('change',render);
document.getElementById('markAllRead').addEventListener('click',()=>saveRead(null));
document.addEventListener?.('safepermit:languagechange',()=>{if(actor)build();render();});
render();
})();
