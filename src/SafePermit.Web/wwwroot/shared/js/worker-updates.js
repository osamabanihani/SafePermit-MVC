/* Derived from real account-scoped browser records; not a server push service. */
(function(root){
 'use strict';
 const key='safePermitWorkerNotificationsRead:v2';
 const pick=(en,ar)=>document.documentElement.lang==='ar'?ar:en;
 const storage=()=>root.SafePermitAccountData.storage;
 function list(){
  if(root.SafePermitAccounts?.sessionAccount()?.role!=='Worker')return [];
  const rows=[];
  root.SafePermitAssignments.list().forEach(task=>{const permit=root.SafePermitAssignments.workerPermit(task);rows.push({id:'assignment:'+task.id,at:task.createdAt,title:pick('New work assignment','تكليف عمل جديد'),body:task.title+' · '+task.supervisorName,href:permit?'../permit-details/?id='+encodeURIComponent(permit.id):'../create-permit/basic-info/?task='+encodeURIComponent(task.id),type:'permit'});});
  root.SafePermitData.readPermits().forEach(permit=>{
   const name=permit.basicInfo?.workTitle||permit.id;
   const detail='../permit-details/?id='+encodeURIComponent(permit.id);
   const decisions=[...(permit.workflowHistory||[]),permit];
   decisions.forEach(cycle=>['supervisor','safety','admin'].forEach(role=>{
    const d=cycle[role+'Decision'];if(!d?.reviewedAt||!['approve','return','reject'].includes(d.decision))return;
    const action={approve:pick('Review approved','تمت الموافقة على المراجعة'),return:pick('Changes requested — review and correct','مطلوب تصحيح — راجع الملاحظات وعدّل الطلب'),reject:pick('Permit rejected','تم رفض التصريح')}[d.decision];
    const final=role==='admin'&&d.decision==='approve';
    rows.push({id:['decision',permit.id,role,d.reviewedAt,d.decision].join(':'),at:d.reviewedAt,title:final?pick('Final approval — awaiting activation','اعتماد نهائي — بانتظار التفعيل'):action,body:[permit.id,name,d.reviewer||d.reviewerName||role,d.comment,final?pick('Do not start work until Admin activates the permit.','لا تبدأ العمل قبل أن يفعّل الأدمن التصريح.'):''].filter(Boolean).join(' · '),href:detail+(d.decision==='return'?'#correctionAction':''),type:'permit'});
   }));
   const reportReview=permit.completionReport?.review;
   if(reportReview?.at)rows.push({id:['report',permit.id,reportReview.at,reportReview.decision].join(':'),at:reportReview.at,title:reportReview.decision==='acknowledge'?pick('Final report acknowledged','تم تأكيد استلام التقرير النهائي'):pick('Final report returned — please clarify','أُعيد التقرير النهائي — يرجى التوضيح'),body:[permit.id,name,reportReview.reviewer,reportReview.comment].filter(Boolean).join(' · '),href:detail,type:'permit'});
   if(root.SafePermitStatusDisplay&&!root.SafePermitStatusDisplay.isLegacy(permit.status))rows.push({id:['status',permit.id,permit.version||1,permit.status].join(':'),at:permit.submittedAt||permit.createdAt,title:root.SafePermitStatusDisplay.label(permit.status),body:permit.id+' · '+name,href:detail,type:'permit'});
   if(['Active','Stopped','Closed','Rejected','Returned for Correction','Approved','Cancelled','Expired'].includes(permit.status)){
    const labels={Active:['Permit activated','تم تفعيل التصريح'],Stopped:['Work stopped — review required','تم إيقاف العمل — تلزم المراجعة'],Closed:['Permit closed','تم إغلاق التصريح'],Rejected:['Permit rejected','تم رفض التصريح'],'Returned for Correction':['Changes requested — review and correct','مطلوب تصحيح — راجع الملاحظات وعدّل الطلب'],Approved:['Final approval — awaiting activation','اعتماد نهائي — بانتظار التفعيل'],Cancelled:['Permit cancelled','تم إلغاء التصريح'],Expired:['Permit expired — end time passed','انتهى التصريح — مرّ وقت الانتهاء']};
    const decision=Object.values(permit).find(v=>v&&typeof v==='object'&&v.newStatus===permit.status&&v.reviewedAt);
    if(!decision)rows.push({id:['lifecycle',permit.id,permit.revision||1,permit.status,permit.updatedAt||''].join(':'),at:permit.updatedAt||permit.submittedAt,title:pick(...labels[permit.status]),body:permit.id+' · '+name+(permit.status==='Approved'?pick(' · Do not start until activation.',' · لا تبدأ قبل التفعيل.') : '')+(permit.status==='Cancelled'&&permit.cancelReason?' · '+permit.cancelReason:''),href:detail,type:'permit'});
   }
  });
  const statuses=new Map(root.SafePermitData.readPermits().map(p=>[String(p.id),p.status]));
  rows.forEach(row=>{const id=new URLSearchParams(row.href.split('?')[1]||'').get('id');if(statuses.has(id))row.body+=' · '+pick('Current permit status: ','حالة التصريح الحالية: ')+root.SafePermitStatusDisplay.label(statuses.get(id));});
  return [...new Map(rows.map(item=>[item.id,item])).values()].sort((a,b)=>(Date.parse(b.at)||0)-(Date.parse(a.at)||0));
 }
 function readIds(){const values=JSON.parse(storage().getItem(key)||'[]');if(!Array.isArray(values)||values.some(v=>typeof v!=='string'))throw Error('Notification read state is unavailable.');return new Set(values);}
 function mark(ids){const values=readIds();ids.forEach(id=>values.add(id));const raw=JSON.stringify([...values]);storage().setItem(key,raw);if(storage().getItem(key)!==raw)throw Error('Notification read state was not saved.');root.dispatchEvent(new CustomEvent('safepermit:worker-updates'));}
 function badge(){
  try{if(root.SafePermitAccounts?.sessionAccount()?.role!=='Worker')return;}catch(_){return;}
  try{const read=readIds(),count=list().filter(e=>!read.has(e.id)).length;
   document.querySelectorAll('a[data-sp-nav-id="notifications"],a[href*="worker/notifications/"],a[href="../notifications/"]').forEach(link=>{
    let el=link.querySelector('[data-worker-unread]')||link.querySelector('#sidebarUnreadBadge');
    if(!el){el=document.createElement('span');el.className='sp-session-badge';el.dataset.workerUnread='';el.setAttribute('data-i18n-ignore','');link.append(el);}
    if(el.textContent!==String(count))el.textContent=String(count);if(el.hidden!==(count===0))el.hidden=count===0;
   });
  }catch(_){/* Page reports read failures; never erase or fabricate notification state. */}
 }
 function mount(){
  const host=document.getElementById('notificationsList'),search=document.getElementById('notificationSearch'),empty=document.getElementById('notificationsEmpty');
  host.dataset.accountUpdates='';
  const buttons=[...document.querySelectorAll('[data-filter]')];let filter='all';
  const node=(tag,text,className)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(className)el.className=className;return el;};
  const error=node('p',undefined,'notifications-feedback');error.setAttribute('role','alert');host.before(error);
  function render(){
   try{
    const rows=list(),read=readIds(),q=search.value.trim().toLowerCase();
    const visible=rows.filter(e=>(filter==='all'||filter==='unread'&&!read.has(e.id)||e.type===filter)&&[e.title,e.body].join(' ').toLowerCase().includes(q));
    host.hidden=false;host.replaceChildren();error.textContent='';
    visible.forEach(e=>{
     const item=node('article',undefined,'notification-item'+(read.has(e.id)?'':' is-unread'));item.dataset.read=String(read.has(e.id));item.dataset.eventId=e.id;
     const content=node('div',undefined,'notification-item__content'),top=node('div',undefined,'notification-item__top');top.append(node('h2',e.title));
     if(Number.isFinite(Date.parse(e.at)))top.append(node('time',new Date(e.at).toLocaleString(document.documentElement.lang==='ar'?'ar-JO':'en-GB'),'notification-item__time'));
     const actionLabel=e.href.includes('create-permit/')?pick('View assignment','عرض التكليف'):e.href.includes('#correctionAction')?pick('Review requested changes','مراجعة التعديلات المطلوبة'):pick('Open permit','فتح التصريح');
     const footer=node('div',undefined,'notification-item__footer'),link=node('a',actionLabel);link.href=e.href;
     const button=node('button',read.has(e.id)?pick('Read','مقروء'):pick('Mark as read','تحديد كمقروء'));button.type='button';button.disabled=read.has(e.id);
     button.addEventListener('click',()=>{try{mark([e.id]);render();const next=host.querySelector('button:not(:disabled)')||host.querySelector('a');next?.focus();}catch(_){error.textContent=pick('Could not save read state. Retry; your notifications are unchanged.','تعذر حفظ حالة القراءة. أعد المحاولة؛ لم تتغير إشعاراتك.');}});
     footer.append(link,button);content.append(top,node('p',e.body),footer);item.append(content);host.append(item);
    });
    [['allCount',rows.length],['unreadCount',rows.filter(e=>!read.has(e.id)).length],['permitCount',rows.filter(e=>e.type==='permit').length]].forEach(([id,value])=>{const el=document.getElementById(id);el.removeAttribute('data-i18n-text');el.textContent=String(value);});
    const count=document.getElementById('visibleCount');count.removeAttribute('data-i18n-text');count.textContent=pick(visible.length+' notifications shown','عرض '+visible.length+' إشعارًا');empty.hidden=visible.length!==0;badge();
   }catch(_){host.hidden=true;empty.hidden=true;error.textContent=pick('Notifications could not be read. Stored records were preserved. Reload to retry.','تعذرت قراءة الإشعارات. تم الاحتفاظ بالسجلات. أعد التحميل للمحاولة.');}
  }
  buttons.forEach(button=>button.addEventListener('click',()=>{filter=button.dataset.filter;buttons.forEach(b=>b.classList.toggle('is-active',b===button));render();}));search.addEventListener('input',render);
  document.getElementById('markAllReadButton').addEventListener('click',()=>{try{mark(list().map(e=>e.id));render();}catch(_){error.textContent=pick('Could not save read state. Retry.','تعذر حفظ حالة القراءة. أعد المحاولة.');}});
  ['storage','safepermit:permits-updated','safepermit:assignments-updated'].forEach(event=>root.addEventListener(event,render));document.addEventListener('safepermit:languagechange',render);render();
 }
 root.SafePermitWorkerUpdates=Object.freeze({list,readIds,mark,mount});
 ['safepermit:permits-updated','safepermit:assignments-updated','safepermit:worker-updates','storage','focus'].forEach(name=>root.addEventListener(name,badge));
 document.addEventListener('DOMContentLoaded',()=>{badge();new MutationObserver(badge).observe(document.querySelector('main')||document.body,{childList:true,subtree:true});});
})(window);
