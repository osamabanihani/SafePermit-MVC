/* Derived from real account-scoped browser records; not a server push service. */
(function(root){
 'use strict';
 const key='safePermitWorkerNotificationsRead:v2';
 const pick=(en,ar)=>document.documentElement.lang==='ar'?ar:en;
 const storage=()=>root.SafePermitAccountData.storage;
 // One date style for the worker's tables: Latin digits, the month name the permit itself uses, 24-hour time. Null when there is no real date.
 function stamp(value){
  const at=new Date(value);if(!value||!Number.isFinite(at.getTime()))return null;
  return {iso:at.toISOString(),date:at.toLocaleDateString(document.documentElement.lang==='ar'?'ar-EG-u-nu-latn':'en-GB',{day:'numeric',month:'short',year:'numeric'}),time:at.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})};
 }
 function list(){
  if(root.SafePermitAccounts?.sessionAccount()?.role!=='Worker')return [];
  const rows=[];
  root.SafePermitAssignments.list().forEach(task=>{const permit=root.SafePermitAssignments.workerPermit(task);rows.push({id:'assignment:'+task.id,at:task.createdAt,title:pick('New work assignment','تكليف عمل جديد'),body:task.title+' · '+task.supervisorName,work:task.title,person:task.supervisorName,href:permit?'../permit-details/?id='+encodeURIComponent(permit.id):'../tasks/?task='+encodeURIComponent(task.id),type:'permit'});});
  root.SafePermitData.readPermits().forEach(permit=>{
   const name=permit.basicInfo?.workTitle||permit.id;
   const detail='../permit-details/?id='+encodeURIComponent(permit.id);
   const decisions=[...(permit.workflowHistory||[]),permit];
   decisions.forEach(cycle=>['supervisor','safety','admin'].forEach(role=>{
    const d=cycle[role+'Decision'];if(!d?.reviewedAt||!['approve','return','reject'].includes(d.decision))return;
    const action={approve:pick('Review approved','تمت الموافقة على المراجعة'),return:pick('Changes requested — review and correct','مطلوب تصحيح — راجع الملاحظات وعدّل الطلب'),reject:pick('Permit rejected','تم رفض التصريح')}[d.decision];
    const final=role==='admin'&&d.decision==='approve';
    rows.push({id:['decision',permit.id,role,d.reviewedAt,d.decision].join(':'),at:d.reviewedAt,title:final?pick('Final approval — awaiting activation','اعتماد نهائي — بانتظار التفعيل'):action,body:[permit.id,name,d.reviewer||d.reviewerName||role,d.comment,final?pick('Do not start work until Admin activates the permit.','لا تبدأ العمل قبل أن يفعّل الأدمن التصريح.'):''].filter(Boolean).join(' · '),work:name,person:d.reviewer||d.reviewerName||role,comment:d.comment,note:final?pick('Do not start work until Admin activates the permit.','لا تبدأ العمل قبل أن يفعّل الأدمن التصريح.'):'',href:detail+(d.decision==='return'?'#correctionAction':''),type:'permit'});
   }));
   const reportReview=permit.completionReport?.review;
   if(reportReview?.at)rows.push({id:['report',permit.id,reportReview.at,reportReview.decision].join(':'),at:reportReview.at,title:reportReview.decision==='acknowledge'?pick('Final report acknowledged','تم تأكيد استلام التقرير النهائي'):pick('Final report returned — please clarify','أُعيد التقرير النهائي — يرجى التوضيح'),body:[permit.id,name,reportReview.reviewer,reportReview.comment].filter(Boolean).join(' · '),work:name,person:reportReview.reviewer,comment:reportReview.comment,href:detail,type:'permit'});
   if(root.SafePermitStatusDisplay&&!root.SafePermitStatusDisplay.isLegacy(permit.status))rows.push({id:['status',permit.id,permit.version||1,permit.status].join(':'),at:permit.submittedAt||permit.createdAt,title:root.SafePermitStatusDisplay.label(permit.status),body:permit.id+' · '+name,work:name,href:detail,type:'permit'});
   if(['Active','Stopped','Closed','Rejected','Returned for Correction','Approved','Cancelled','Expired'].includes(permit.status)){
    const labels={Active:['Permit activated','تم تفعيل التصريح'],Stopped:['Work stopped — review required','تم إيقاف العمل — تلزم المراجعة'],Closed:['Permit closed','تم إغلاق التصريح'],Rejected:['Permit rejected','تم رفض التصريح'],'Returned for Correction':['Changes requested — review and correct','مطلوب تصحيح — راجع الملاحظات وعدّل الطلب'],Approved:['Final approval — awaiting activation','اعتماد نهائي — بانتظار التفعيل'],Cancelled:['Permit cancelled','تم إلغاء التصريح'],Expired:['Permit expired — end time passed','انتهى التصريح — مرّ وقت الانتهاء']};
    const decision=Object.values(permit).find(v=>v&&typeof v==='object'&&v.newStatus===permit.status&&v.reviewedAt);
    if(!decision)rows.push({id:['lifecycle',permit.id,permit.revision||1,permit.status,permit.updatedAt||''].join(':'),at:permit.updatedAt||permit.submittedAt,title:pick(...labels[permit.status]),body:permit.id+' · '+name+(permit.status==='Approved'?pick(' · Do not start until activation.',' · لا تبدأ قبل التفعيل.') : '')+(permit.status==='Cancelled'&&permit.cancelReason?' · '+permit.cancelReason:''),work:name,comment:permit.status==='Cancelled'?permit.cancelReason:'',note:permit.status==='Approved'?pick('Do not start until activation.','لا تبدأ قبل التفعيل.'):'',href:detail,type:'permit'});
   }
  });
  const statuses=new Map(root.SafePermitData.readPermits().map(p=>[String(p.id),p.status]));
  rows.forEach(row=>{const id=new URLSearchParams(row.href.split('#')[0].split('?')[1]||'').get('id');if(statuses.has(id)){row.permitId=id;row.status=statuses.get(id);}if(statuses.has(id))row.body+=' · '+pick('Current permit status: ','حالة التصريح الحالية: ')+root.SafePermitStatusDisplay.label(statuses.get(id));});
  return [...new Map(rows.map(item=>[item.id,item])).values()].sort((a,b)=>(Date.parse(b.at)||0)-(Date.parse(a.at)||0));
 }
 function readIds(){const values=JSON.parse(storage().getItem(key)||'[]');if(!Array.isArray(values)||values.some(v=>typeof v!=='string'))throw Error('Notification read state is unavailable.');return new Set(values);}
 function mark(ids){const values=readIds();ids.forEach(id=>values.add(id));const raw=JSON.stringify([...values]);storage().setItem(key,raw);if(storage().getItem(key)!==raw)throw Error('Notification read state was not saved.');root.dispatchEvent(new CustomEvent('safepermit:worker-updates'));}
 function badge(){
  try{if(root.SafePermitAccounts?.sessionAccount()?.role!=='Worker')return;}catch(_){return;}
  try{const read=readIds(),count=list().filter(e=>!read.has(e.id)).length;
   document.querySelectorAll('a[data-sp-nav-id="notifications"],a[href*="worker/notifications/"],a[href="../notifications/"]').forEach(link=>{
    if(link.closest('#notificationsList'))return; // The list's own links open one update; the unread count belongs to the menu.
    let el=link.querySelector('[data-worker-unread]')||link.querySelector('#sidebarUnreadBadge');
    if(!el){el=document.createElement('span');el.className='sp-session-badge';el.dataset.workerUnread='';el.setAttribute('data-i18n-ignore','');link.append(el);}
    if(el.textContent!==String(count))el.textContent=String(count);if(el.hidden!==(count===0))el.hidden=count===0;
   });
  }catch(_){/* Page reports read failures; never erase or fabricate notification state. */}
 }
 function mount(){
  const host=document.getElementById('notificationsList'),search=document.getElementById('notificationSearch'),empty=document.getElementById('notificationsEmpty');
  host.dataset.accountUpdates='';
  // "?event=" opens the page of one update; "?filter=" lets that page lead back to the same list.
  const asked=new URLSearchParams(location.search),eventId=asked.get('event');
  const buttons=[...document.querySelectorAll('[data-filter]')];let filter=buttons.some(b=>b.dataset.filter===asked.get('filter'))?asked.get('filter'):'all';
  const node=(tag,text,className)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(className)el.className=className;return el;};
  const own=el=>{el.setAttribute('data-i18n-ignore','');return el;};
  const words=(tag,text,className)=>{const el=own(node(tag,text,className));el.dir='auto';return el;};
  const address=id=>{const query=new URLSearchParams();if(filter!=='all')query.set('filter',filter);if(id)query.set('event',id);const text=query.toString();return location.pathname+(text?'?'+text:'');};
  const error=node('p',undefined,'notifications-feedback');error.setAttribute('role','alert');host.before(error);
  // Written in English and translated with the page, like the status on the other lists, so one status has one name.
  const statusMark=e=>{const el=node('span',root.SafePermitStatusDisplay.label(e.status,'en'),'sp-wt__status');el.dataset.tone=root.SafePermitStatusDisplay.tone(e.status);return el;};
  function when(e,className){const at=stamp(e.at),el=own(node(className?'small':'time',undefined,className));if(at){if(!className)el.dateTime=at.iso;el.append(at.date+(className?' ':' · ')+at.time);}else el.textContent='—';return el;}
  function heading(){
   if(!eventId)return;
   document.querySelector('.notifications-app').dataset.eventPage='';
   const title=document.querySelector('.notifications-header h1'),text=document.querySelector('.notifications-header p');
   [title,text].forEach(el=>{if(el){el.removeAttribute('data-i18n-text');own(el);}});
   if(title)title.textContent=pick('Notification details','تفاصيل الإشعار');if(text)text.textContent=pick('What happened, who did it and what to do next.','ماذا حدث، ومن قام به، وما الخطوة التالية.');
  }
  function row(e,read){
   const item=node('tr',undefined,'notification-item'+(read?'':' is-unread'));item.dataset.read=String(read);item.dataset.eventId=e.id;
   const name=node('td',undefined,'sp-wt__name'),title=own(node('strong',e.title));
   if(!read)name.append(own(node('span',pick('New','جديد'),'sp-wt__new')));
   name.append(title);if(e.work)name.append(words('small',e.work,'sp-wt__narrow'));name.append(when(e,'sp-wt__narrow'));
   const work=node('td',undefined,'sp-wt__more');work.append(words('strong',e.work||'—'));if(e.permitId){const number=own(node('small',e.permitId));number.dir='ltr';work.append(number);}
   const state=node('td',undefined,'sp-wt__state');state.append(e.status?statusMark(e):own(node('span','—')));
   const time=node('td',undefined,'sp-wt__when sp-wt__more'),at=stamp(e.at);if(at){const clock=own(node('small',at.time));clock.dir='ltr';time.append(own(node('strong',at.date)),clock);}else time.append('—');
   const action=node('td',undefined,'sp-wt__actions'),link=own(node('a',pick('Details','التفاصيل'),'sp-btn sp-btn--secondary'));
   link.href=address(e.id);link.setAttribute('aria-label',pick('Details: ','التفاصيل: ')+e.title+(e.work?' — '+e.work:''));action.append(link);
   item.append(name,work,state,time,action);return item;
  }
  function table(rows,read){
   const el=node('table',undefined,'sp-worker-table'),head=node('thead'),heads=node('tr'),body=node('tbody');el.dataset.spRowQr='off';el.setAttribute('aria-label',pick('Notifications','الإشعارات'));
   [[pick('Notification','الإشعار')],[pick('Work','العمل'),'sp-wt__more'],[pick('Permit now','حالة التصريح الآن')],[pick('Time','الوقت'),'sp-wt__more'],[pick('Action','الإجراء')]].forEach(([text,className])=>{const th=own(node('th',text,className));th.scope='col';heads.append(th);});
   head.append(heads);body.append(...rows.map(e=>row(e,read.has(e.id))));el.append(head,body);return el;
  }
  function eventPage(rows){
   const back=own(node('a',pick('← Back to notifications','→ العودة إلى الإشعارات'),'sp-wt-back'));back.href=address('');host.append(back);
   const e=rows.find(item=>item.id===eventId);
   // A failed read says nothing about the notification itself, so it is never reported as gone.
   if(!e&&(root.SafePermitData.permitsAvailable===false||root.SafePermitAssignments.readError)){error.textContent=pick('This notification could not be loaded. Reload the page to retry.','تعذر تحميل هذا الإشعار. أعد تحميل الصفحة للمحاولة.');return;}
   if(!e){host.append(own(node('h2',pick('This notification is no longer in your list','هذا الإشعار لم يعد في قائمتك'))),own(node('p',pick('The permit may have changed since. Open the list to see the latest updates.','ربما تغيّر التصريح بعده. افتح القائمة لترى آخر التحديثات.'))));return;}
   const card=node('article',undefined,'sp-wt-card'),details=node('dl');card.dataset.eventId=e.id;card.dataset.spRowQr='off';
   const field=(label,value)=>{if(!value)return;const group=node('div'),dd=node('dd');dd.append(value);group.append(own(node('dt',label)),dd);details.append(group);};
   card.append(own(node('h2',e.title)));if(e.note)card.append(own(node('p',e.note,'sp-wt-card__note')));
   field(pick('Work','العمل'),e.work&&words('span',e.work));
   if(e.permitId){const number=own(node('span',e.permitId));number.dir='ltr';field(pick('Permit number','رقم التصريح'),number);}
   field(pick('Permit status now','حالة التصريح الآن'),e.status&&statusMark(e));
   field(pick('By','بواسطة'),e.person&&words('span',e.person));
   field(pick('Time','الوقت'),when(e));
   field(pick('Comment','التعليق'),e.comment&&words('span',e.comment));
   const actions=node('div',undefined,'sp-wt-card__actions'),link=own(node('a',e.href.includes('#correctionAction')?pick('Review requested changes','مراجعة التعديلات المطلوبة'):e.permitId?pick('Open permit','فتح التصريح'):pick('View assignment','عرض التكليف'),'sp-btn sp-btn--primary'));
   link.href=e.href;actions.append(link);card.append(details,actions);host.append(card);
   // Opening an update is reading it. A failed save is said and never shown as read.
   if(!readIds().has(e.id))try{mark([e.id]);}catch(_){error.textContent=pick('Could not save read state. Your notifications are unchanged.','تعذر حفظ حالة القراءة. لم تتغير إشعاراتك.');}
  }
  function render(){
   try{
    const rows=list(),read=readIds(),q=search.value.trim().toLowerCase();
    host.hidden=false;host.replaceChildren();error.textContent='';heading();
    if(eventId){empty.hidden=true;eventPage(rows);badge();return;}
    const visible=rows.filter(e=>(filter==='all'||filter==='unread'&&!read.has(e.id)||e.type===filter)&&[e.title,e.body].join(' ').toLowerCase().includes(q));
    if(visible.length)host.append(table(visible,read));
    [['allCount',rows.length],['unreadCount',rows.filter(e=>!read.has(e.id)).length],['permitCount',rows.filter(e=>e.type==='permit').length]].forEach(([id,value])=>{const el=document.getElementById(id);el.removeAttribute('data-i18n-text');el.textContent=String(value);});
    const count=document.getElementById('visibleCount');count.removeAttribute('data-i18n-text');count.textContent=pick(visible.length+' notifications shown','عرض '+visible.length+' إشعارًا');empty.hidden=visible.length!==0;badge();
   }catch(_){host.hidden=true;empty.hidden=true;error.textContent=pick('Notifications could not be read. Stored records were preserved. Reload to retry.','تعذرت قراءة الإشعارات. تم الاحتفاظ بالسجلات. أعد التحميل للمحاولة.');}
  }
  const choose=()=>buttons.forEach(b=>{const on=b.dataset.filter===filter;b.classList.toggle('is-active',on);b.setAttribute('aria-pressed',String(on));});choose();
  buttons.forEach(button=>button.addEventListener('click',()=>{filter=button.dataset.filter;choose();history.replaceState(null,'',address(''));render();}));search.addEventListener('input',render);
  document.getElementById('markAllReadButton').addEventListener('click',()=>{try{mark(list().map(e=>e.id));render();}catch(_){error.textContent=pick('Could not save read state. Retry.','تعذر حفظ حالة القراءة. أعد المحاولة.');}});
  ['storage','safepermit:permits-updated','safepermit:assignments-updated'].forEach(event=>root.addEventListener(event,render));document.addEventListener('safepermit:languagechange',render);render();
 }
 root.SafePermitWorkerUpdates=Object.freeze({list,readIds,mark,mount,stamp});
 ['safepermit:permits-updated','safepermit:assignments-updated','safepermit:worker-updates','storage','focus'].forEach(name=>root.addEventListener(name,badge));
 document.addEventListener('DOMContentLoaded',()=>{badge();new MutationObserver(badge).observe(document.querySelector('main')||document.body,{childList:true,subtree:true});});
})(window);
