(function(){
  'use strict';
  const api=window.SafePermitAssignments;
  let user=null,sessionError=null,editing=null,beginEdit=()=>{},view=new URLSearchParams(location.search).get('view')||'all',reportsPage=location.pathname.includes('/supervisor/')&&view==='reports',query='',supervisorReady=false,refreshing=false;
  // The worker's list is a table; "?task=" opens the page of one task, where everything the table leaves out is shown.
  const detailId=location.pathname.includes('/worker/')?new URLSearchParams(location.search).get('task'):null;
  try{user=SafePermitAccounts.sessionAccount();}catch(error){sessionError=error;}
  const worker=location.pathname.includes('/worker/'),feedback=document.getElementById('taskFeedback'),list=document.getElementById('taskList');
  const pick=(en,ar)=>document.documentElement.lang==='ar'?ar:en;
  const node=(tag,value)=>{const el=document.createElement(tag);if(value!==undefined)el.textContent=value;return el;};
  const fullPermit=p=>{
    if(!p)return p;
    const detail=window.SafePermitData?.getPermit(p.id);if(!detail)return p;
    const code=value=>window.SafePermitStatusDisplay?.describe(value).code;
    // Two API snapshots can disagree after a concurrent change. Neither is a permission fallback.
    if(code(p.serverStatus||p.status)!==code(detail.serverStatus||detail.status))return {...p,status:'Unknown permit status (conflicting records)',serverStatus:'CONFLICTING_RECORDS'};
    return detail;
  };
  const reportState=p=>String(fullPermit(p)?.completionReport?.status||'').toLowerCase();
  function requestError(error){
    const messages={403:['You do not have access to this action. Your inputs were kept.','لا تملك صلاحية هذا الإجراء. احتُفظ بمدخلاتك.'],404:['This assignment is no longer available. Refresh the list.','هذا التكليف لم يعد متاحًا. حدّث القائمة.'],409:['The record changed or this action is no longer available. Refresh and review the current state before trying again.','تغير السجل أو لم يعد الإجراء متاحًا. حدّث الحالة وراجعها قبل إعادة المحاولة.'],503:['The service is unavailable. The outcome is not confirmed; refresh before repeating the action.','الخدمة غير متاحة. لم تُؤكد النتيجة؛ حدّث الحالة قبل تكرار الإجراء.']};
    return messages[error?.status]?pick(...messages[error.status]):error?.message||pick('Could not confirm the request. Refresh and try again.','تعذر تأكيد الطلب. حدّث الحالة وحاول مجددًا.');
  }
  async function runAction(button,work,success){
    if(button.disabled||refreshing||api.readError||window.SafePermitData?.permitsAvailable===false)return;button.disabled=true;button.setAttribute('aria-busy','true');
    try{await work();render();message(success());}catch(error){if(api.readError)render();else message(requestError(error),true);}
    finally{button.disabled=false;button.removeAttribute('aria-busy');}
  }
  async function refreshTasks(){
    if(refreshing)return;refreshing=true;feedback.dataset.state='loading';document.querySelector('.sp-task-records').setAttribute('aria-busy','true');
    message(pick('Refreshing assignments and permit states…','جارٍ تحديث التكليفات وحالات التصاريح…'));
    try{await Promise.all([api.refresh?.(),window.SafePermitData?.repository?.listKnownPermits?.()]);render();if(!api.readError&&window.SafePermitData?.permitsAvailable!==false){await initializeSupervisor();message(pick('Assignments and permit states updated.','تم تحديث التكليفات وحالات التصاريح.'));}}
    catch(error){render();if(!api.readError&&window.SafePermitData?.permitsAvailable!==false)message(requestError(error),true);}
    finally{refreshing=false;document.querySelector('.sp-task-records').removeAttribute('aria-busy');render();}
  }

  // Schedule values read as people say them ("Tue, 3 Nov 2026 · 09:50"), and a duration saves the reader a subtraction.
  // The worker's pages name months the way the permit itself does ("ديسمبر").
  const locale=()=>document.documentElement.lang==='ar'?(worker?'ar-EG-u-nu-latn':'ar-JO-u-nu-latn'):'en-GB';
  function friendlyStamp(date,time){
    const at=new Date(date+'T'+time);if(!Number.isFinite(at.getTime()))return date+' · '+time;
    return at.toLocaleDateString(locale(),{weekday:'short',day:'numeric',month:'short',year:'numeric'})+' · '+time;
  }
  function durationText(task){
    const hours=(Date.parse(task.endDate+'T'+task.endTime)-Date.parse(task.startDate+'T'+task.startTime))/3600000;
    if(!Number.isFinite(hours)||hours<=0)return '';
    const whole=Math.round(hours),days=Math.floor(whole/24),rest=whole%24;
    const hoursAr=n=>n===1?'ساعة واحدة':n===2?'ساعتان':n<=10?n+' ساعات':n+' ساعة',daysAr=n=>n===2?'يومان':n<=10?n+' أيام':n+' يومًا';
    if(whole<48)return pick(whole+(whole===1?' hour':' hours'),hoursAr(whole));
    return pick(days+' days'+(rest?' '+rest+' h':''),daysAr(days)+(rest?' و'+hoursAr(rest):''));
  }
  // The supervisor's card: the day once, then the two clock times, then the length ("26 Dec 2026 · 17:45 – 23:45", "6 hours").
  function cardSchedule(value,task){
    const day=date=>{const at=new Date(date+'T00:00');return Number.isFinite(at.getTime())?at.toLocaleDateString(document.documentElement.lang==='ar'?'ar-EG-u-nu-latn':'en-GB',{day:'numeric',month:'short',year:'numeric'}):date;};
    const clock=(date,time)=>{const el=node('time',time);el.dateTime=date+'T'+time;el.dir='ltr';return el;};
    const whole=(...parts)=>{const s=node('span');s.className='sp-supervisor-task__stamp';s.append(...parts);return s;};
    const line=node('span');line.className='sp-supervisor-task__when';
    if(task.startDate===task.endDate)line.append(whole(day(task.startDate)+' · ',clock(task.startDate,task.startTime),' – ',clock(task.endDate,task.endTime)));
    else line.append(whole(day(task.startDate)+' · ',clock(task.startDate,task.startTime)),pick(' to ',' إلى '),whole(day(task.endDate)+' · ',clock(task.endDate,task.endTime)));
    value.append(line);
    const length=durationText(task);
    if(length){const total=node('span',length);total.className='sp-worker-task__duration';value.append(total);}
  }
  function scheduleLines(value,task){
    [['Start','البداية',task.startDate,task.startTime],['End','النهاية',task.endDate,task.endTime]].forEach(([en,ar,date,time])=>{
      const line=node('span'),stamp=node('time',friendlyStamp(date,time));stamp.dateTime=date+'T'+time;stamp.dir='ltr';line.append(node('span',pick(en,ar)),stamp);value.append(line);
    });
    const length=durationText(task);
    if(length){const total=node('span');total.className='sp-worker-task__duration';total.append(node('span',pick('Duration','المدة')),node('span',length));value.append(total);}
  }
  function language(){
    const mobile=document.querySelector('.active-mobile-top > span');if(mobile)mobile.textContent=pick(worker?'Worker workspace':'Supervisor workspace',worker?'مساحة العامل':'مساحة المشرف');
    document.getElementById('taskPageTitle').textContent=pick(worker?'My work assignments':'Work assignments',worker?'مهام العمل المكلّف بها':'تكليفات العمل');
    const reportTitle=reportsPage?pick('Final report review','مراجعة تقارير الإنجاز'):'';if(reportsPage)document.getElementById('taskPageTitle').textContent=reportTitle;
    document.getElementById('taskPageDescription').textContent=pick(worker?'Prepare a separate permit for each assigned task. A task or submitted permit does not authorize starting work.':'Assign named workers to a task. Each worker prepares a separate permit before work can begin.',worker?'جهّز تصريحك المستقل لكل مهمة. التكليف أو إرسال الطلب لا يسمحان ببدء العمل.':'حدد عمال المهمة بالاسم. كل عامل يجهّز تصريحًا مستقلًا قبل بدء العمل.');
    if(detailId){document.getElementById('taskPageTitle').textContent=pick('Task details','تفاصيل المهمة');document.getElementById('taskPageDescription').textContent=pick('Being assigned a task or sending a permit does not authorize starting work.','التكليف أو إرسال الطلب لا يسمحان ببدء العمل.');}
    if(reportsPage)document.getElementById('taskPageDescription').textContent=pick('Read each worker’s final report, then acknowledge it or return it for clarification.','اقرأ التقرير النهائي لكل عامل، ثم أكّد استلامه أو أعده للتوضيح.');
    document.getElementById('taskEditorTitle').textContent=editing?pick('Edit work scope','تعديل نطاق العمل'):pick('Assign work','تكليف بعمل');document.getElementById('taskListTitle').textContent=pick('Assignments','التكليفات');
    // Headings that split the long planning form into steps, in the order the supervisor fills it.
    if(!worker)for(const [field,en,ar] of [['title','Task','المهمة'],['siteId','Place and time','المكان والوقت'],['description','Work scope','نطاق العمل']]){
      const form=document.getElementById('taskForm');let heading=form.querySelector('[data-step="'+field+'"]');
      if(!heading){heading=node('h3');heading.className='sp-task-step';heading.dataset.step=field;form.elements[field].closest('label').before(heading);}
      heading.textContent=pick(en,ar);
    }
    if(reportsPage)document.getElementById('taskListTitle').textContent=pick('Final reports','تقارير الإنجاز');
    const labels={title:['Task title','عنوان المهمة'],permitType:['Work type','نوع العمل'],siteId:['Site','الموقع'],areaId:['Work area','منطقة العمل'],startDate:['Start date','تاريخ البداية'],startTime:['Start time','وقت البداية'],endDate:['End date','تاريخ النهاية'],endTime:['End time','وقت النهاية'],description:['Work scope','نطاق العمل']};
    Object.entries(labels).forEach(([name,values])=>{const input=document.querySelector('#taskForm [name="'+name+'"]');if(input?.parentElement.firstChild)input.parentElement.firstChild.textContent=pick(...values);});
    document.getElementById('taskWorkers').closest('fieldset').querySelector('legend').textContent=pick('Assign named workers','تحديد العمال بالاسم');
    document.getElementById('taskWorkers').closest('fieldset').querySelector('p').textContent=pick('Each selected worker receives the task and submits their own permit. Assignment does not authorize work.','كل عامل يستلم المهمة ويرسل تصريحًا مستقلًا. التكليف لا يسمح ببدء العمل.');
    document.querySelector('#taskForm [type=submit]').textContent=editing?pick('Save changes','حفظ التعديلات'):pick('Send assignment','إرسال التكليف');
    const types={'':'Select work type',electrical:'Electrical Work','hot-work':'Hot Work',height:'Work at Height',confined:'Confined Space Entry',excavation:'Excavation',general:'General Maintenance'};
    const arTypes={'':'اختر نوع العمل',electrical:'أعمال كهربائية','hot-work':'أعمال ساخنة',height:'العمل على ارتفاع',confined:'دخول مكان محصور',excavation:'الحفر',general:'صيانة عامة'};
    document.querySelectorAll('#taskForm [name=permitType] option').forEach(option=>{option.textContent=option.dataset.name||pick(types[option.value],arTypes[option.value]);if(option.value)option.hidden=option.disabled=!window.SafePermitAssignments.typeAvailable(option.value);});
  }
  function message(value,error=false){feedback.textContent=value;feedback.setAttribute('role',error?'alert':'status');if(error){feedback.tabIndex=-1;feedback.focus();}
    // The message sits above the list; a person who pressed a button further down must still see it.
    else if(value){const box=feedback.getBoundingClientRect();if(box.top<0||box.bottom>innerHeight)feedback.scrollIntoView({block:'center'});}}
  function accessState(){
    const expected=worker?'worker':'supervisor';
    if(user?.workspaceRole===expected)return true;
    document.getElementById('taskEditor').hidden=true;list.replaceChildren();
    const heading=node('h3'),description=node('p'),link=node('a');link.className='sp-btn sp-btn--primary';
    if(user){
      feedback.dataset.state='wrong-role';message(pick('This page belongs to another workspace.','هذه الصفحة تخص دورًا آخر.'));
      heading.textContent=pick('Return to your workspace','العودة إلى مساحة عملك');
      description.textContent=pick('Work assignments use the role of your signed-in account.','التكليفات مرتبطة بدور الحساب الذي سجّلت الدخول به.');
      link.href=new URL(user.workspaceRole+'/dashboard/',SafePermitPaths.projectRoot).href;link.textContent=pick('Open my workspace','فتح مساحة عملي');
    }else{
      let preview=false;
      feedback.dataset.state=preview?'demo':'sign-in';
      document.querySelectorAll('.sp-session-account strong,.active-profile strong').forEach(label=>{label.setAttribute('data-i18n-ignore','');label.textContent=pick(preview?'Role preview':'Not signed in',preview?'عرض تجريبي للدور':'لم يتم تسجيل الدخول');});
      message(pick(preview?'Role preview — no named account is signed in.':'Sign in to an administrator-created account to view assignments.',preview?'عرض تجريبي للدور — لم تسجّل الدخول بحساب مسمّى.':'سجّل الدخول بحساب أنشأه الأدمن لعرض التكليفات.'),!preview);
      heading.textContent=pick(preview?'Why no assignments appear':'A named account is required',preview?'لماذا لا تظهر التكليفات؟':'التكليفات تحتاج حسابًا مسمّى');
      description.textContent=pick('Sign in with an account created by your administrator to see the work assigned to you.','سجّل الدخول بحساب أنشأه الأدمن لترى العمل المكلّف به.');
      const steps=node('ol');
      [pick('Admin creates the worker and supervisor accounts and configures the sites and areas.','الأدمن يضيف حسابات العمال والمشرفين ويجهّز المواقع والمناطق.'),
       pick('The supervisor signs in with their account and assigns the task to named workers in Work assignments.','المشرف يدخل بحسابه ويحدد العمال بالاسم من تكليفات العمل.'),
       pick('Each worker signs in with the account selected by the supervisor. Their task appears here.','كل عامل يدخل بالحساب الذي اختاره المشرف؛ عندها يظهر تكليفه هنا.')].forEach(text=>steps.append(node('li',text)));
      list.append(heading,description,steps);
      link.href=SafePermitPaths.login;link.textContent=pick('Sign in with my account','الدخول بحسابي');list.append(link);
      const note=node('p',pick('This frontend stores accounts and tasks in the same browser and site address. Changing the browser or port uses different storage.','هذه النسخة تحفظ الحسابات والتكليفات بنفس المتصفح وعنوان الموقع. تغيير المتصفح أو المنفذ يستخدم تخزينًا مختلفًا.'));list.append(note);
      return false;
    }
    list.append(heading,description,link);return false;
  }
  // One reading of a worker's task, shared by its table row and its own page, so the two can never disagree.
  function taskState(task){
    const permit=fullPermit(api.workerPermit(task,user)),released=!!permit&&window.SafePermitStatusDisplay?.isLegacy(permit.status)&&!api.activePermit(task,user);
    const draft=(!permit||released)&&api.drafts().find(d=>d.assignmentId===task.id);
    const permitLabel=permit?window.SafePermitI18n?.translateValue(permit.status)||permit.status:'',ownStatus=!!permit&&!(released&&draft);
    const wizard='../create-permit/basic-info/?task='+encodeURIComponent(task.id);
    const main=!permit?{text:draft?pick('Continue my draft','متابعة مسودتي'):pick('Prepare my permit','تجهيز تصريحي'),href:wizard}
      :permit.status==='Draft'?{text:pick('Continue my draft','متابعة مسودتي'),href:wizard}
      :{text:permit.status==='Returned for Correction'?pick('Read & correct','قراءة وتصحيح'):permit.status==='Rejected'?pick('Read rejection reason','قراءة سبب الرفض'):pick('Open my permit','فتح تصريحي'),href:'../permit-details/?id='+encodeURIComponent(permit.id)};
    // A rejected or cancelled permit is closed history; the task is still assigned, so offer a fresh permit.
    const fresh=released?{text:draft?pick('Continue my draft','متابعة مسودتي'):pick('Prepare a new permit','تجهيز تصريح جديد'),href:wizard}:null;
    return {permit,released,draft,permitLabel,main,fresh,
      label:ownStatus?permitLabel:draft?pick('Draft saved','مسودة محفوظة'):pick('Not started','لم يبدأ الطلب'),
      tone:ownStatus?window.SafePermitStatusDisplay?.tone(permit.status)||'quiet':'quiet',
      // What this worker can do now. Empty while the next step belongs to a reviewer.
      action:fresh||(!permit||['Draft','Returned for Correction'].includes(permit.status)?main:null)};
  }
  function actionLink(target,primary){const link=node('a',target.text);link.className='sp-btn sp-btn--'+(primary?'primary':'secondary');link.href=target.href;return link;}
  // The address of a task's page keeps the list's filter and page, so "back" returns to the same rows.
  function taskAddress(id){const url=new URL(location.href);if(id)url.searchParams.set('task',id);else url.searchParams.delete('task');url.hash='';return url.pathname+url.search;}
  function whenCell(task){
    const cell=node('td');cell.className='sp-wt__when';cell.setAttribute('data-i18n-ignore','');
    const day=date=>{const at=new Date(date+'T00:00');return Number.isFinite(at.getTime())?at.toLocaleDateString(locale(),{day:'numeric',month:'short',year:'numeric'}):date;};
    const time=(date,clock,text)=>{const el=node('time',text);el.dateTime=date+'T'+clock;return el;};
    const first=node('strong'),second=node('small');first.append(time(task.startDate,task.startTime,day(task.startDate)));
    if(task.startDate===task.endDate){second.dir='ltr';second.append(time(task.startDate,task.startTime,task.startTime),' – ',time(task.endDate,task.endTime,task.endTime));}
    else{first.append(' · '+task.startTime);second.append(pick('to ','إلى '),time(task.endDate,task.endTime,day(task.endDate)+' · '+task.endTime));}
    cell.append(first,second);return cell;
  }
  function workerRow(task){
    const state=taskState(task),{permit}=state,row=node('tr');row.className='sp-task-record sp-worker-task';
    const name=node('td'),title=node('strong',task.title);name.className='sp-wt__name';title.dir='auto';title.setAttribute('data-i18n-ignore','');name.append(title);
    if(permit){const number=node('a',permit.id);number.href='../permit-details/?id='+encodeURIComponent(permit.id);number.className='sp-wt__number';number.dir='ltr';number.setAttribute('aria-label',pick('Open permit ','فتح التصريح ')+permit.id);name.append(number);}
    const start=node('small',new Date(task.startDate+'T00:00').toLocaleDateString(locale(),{day:'numeric',month:'short',year:'numeric'}));start.className='sp-wt__narrow';start.setAttribute('data-i18n-ignore','');name.append(start);
    if(api.serverMode)name.append(meetingLine(task));
    const place=node('td'),site=node('strong',task.site),area=node('small',task.area);place.className='sp-wt__more';place.setAttribute('data-i18n-ignore','');site.dir=area.dir='auto';place.append(site,area);
    const when=whenCell(task);when.classList.add('sp-wt__more');
    const statusCell=node('td'),status=node('span',state.label);statusCell.className='sp-wt__state';status.className='sp-worker-task__status sp-wt__status';status.dataset.tone=state.tone;statusCell.append(status);
    // One short line where the status alone could be misread: approved is not active, stopped stays stopped.
    const waiting=state.tone==='wait',unknown=permit&&!window.SafePermitStatusDisplay.describe(permit.status).legacy;
    const note=!permit?pick('Work is not authorized','لم يُسمح ببدء العمل'):unknown?pick('No next action is available. Do not start work.','لا يتوفر إجراء تالٍ. لا تبدأ العمل.'):waiting?'':window.SafePermitJourney?.describe(permit,'worker').title;
    if(note)statusCell.append(node('small',note));
    const actions=node('td'),box=node('div');actions.className='sp-wt__actions';box.className='sp-worker-task__actions';
    if(state.action)box.append(actionLink(state.action,true));
    const more=actionLink({text:pick('Details','التفاصيل'),href:taskAddress(task.id)},false);more.setAttribute('aria-label',pick('Details: ','التفاصيل: ')+task.title);more.dataset.taskDetails=task.id;
    box.append(more);actions.append(box);row.append(name,place,when,statusCell,actions);return row;
  }
  function workerTable(tasks){
    const table=node('table'),head=node('thead'),heads=node('tr'),body=node('tbody');table.className='sp-worker-table';table.dataset.spRowQr='off';table.setAttribute('aria-labelledby','taskListTitle');
    [[pick('Task','المهمة'),''],[pick('Location','الموقع'),'sp-wt__more'],[pick('Schedule','الموعد'),'sp-wt__more'],[pick('Status','الحالة'),''],[pick('Action','الإجراء'),'']].forEach(([text,cls])=>{const th=node('th',text);th.scope='col';if(cls)th.className=cls;heads.append(th);});
    head.append(heads);body.append(...tasks.map(workerRow));table.append(head,body);return table;
  }
  function workerDetails(tasks){
    const task=tasks.find(item=>item.id===detailId),back=node('a',pick('← Back to my tasks','→ العودة إلى مهامي'));back.className='sp-wt-back';back.href=taskAddress(null);
    if(document.getElementById('taskToolbar'))document.getElementById('taskToolbar').hidden=true;
    document.getElementById('taskListTitle').hidden=true;list.append(back);
    if(task){list.append(workerTask(task));return;}
    list.append(node('h3',pick('This task is not available','هذه المهمة غير متاحة')),node('p',pick('It is not among the tasks assigned to your account. Go back to your list, or ask your supervisor.','ليست ضمن المهام المسندة إلى حسابك. ارجع إلى قائمتك أو اسأل مشرفك.')));
  }
  function workerTask(task){
    const {permit,released,draft,label,permitLabel,main,fresh,tone}=taskState(task);
    const item=node('article');item.className='sp-task-record sp-worker-task';
    const header=node('div');header.className='sp-worker-task__header';
    const title=node('h3',task.title),status=node('span',label);title.dir='auto';
    status.className='sp-worker-task__status sp-wt__status';status.dataset.tone=tone;status.dataset.stage=permit?.status||'Draft';header.append(title,status);
    const description=node('p',task.description);description.className='sp-worker-task__description';description.dir='auto';
    const details=node('dl');details.className='sp-worker-task__details';
    const field=(label,value)=>{const group=node('div');group.append(node('dt',label),node('dd',value));details.append(group);return group;};
    field(pick('Location','الموقع'),task.site+' · '+task.area);
    field(pick('Supervisor','المشرف'),task.supervisorName);
    const schedule=field(pick('Work schedule','جدول العمل'),'');
    const value=schedule.querySelector('dd');
    scheduleLines(value,task);
    const footer=node('div');footer.className='sp-worker-task__footer';
    const reference=node('span',permit?(released&&draft?permit.id+' · '+permitLabel:permit.id):pick('Individual permit · Work is not authorized','تصريح فردي · لم يُسمح ببدء العمل'));reference.className='sp-worker-task__reference';
    const actions=node('div');actions.className='sp-worker-task__actions';
    // The forward step leads; reading a closed permit is the secondary action.
    if(fresh)actions.append(actionLink(fresh,true));
    actions.append(actionLink(main,!fresh));
    footer.append(reference,actions);item.append(header,description,details);if(permit&&window.SafePermitJourney)item.append(SafePermitJourney.summary(fullPermit(permit),'worker'));item.append(footer);
    if(window.SafePermitAssignments&&window.SafePermitAssignments.serverMode)item.append(meetingBlock(task,false));
    return item;
  }
  // A video meeting for a released task (server mode only): the supervisor creates it, the named workers see the join link.
  // One request answers for every task of the list being drawn; the next drawing asks again.
  let meetings=null;
  function meetingOf(server,id){
    if(!meetings){meetings=server.call('GET','tasks/meetings');setTimeout(()=>{meetings=null;},0);}
    return meetings.then(all=>all.find(m=>m.taskId===id)||null);
  }
  // A meeting has a start time the worker must not miss, so the table names it and links to it; the task's page holds the rest.
  function meetingLine(task){
    const box=node('div'),server=window.SafePermitServerApi;box.className='sp-task-meeting sp-wt__meeting';if(!server)return box;
    meetingOf(server,task.id).then(m=>{
      if(!m)return;const at=new Date(m.startAt),link=node('a',pick('Join video meeting','انضم إلى اجتماع الفيديو'));
      link.href=m.joinUrl;link.target='_blank';link.rel='noopener noreferrer';link.setAttribute('aria-label',link.textContent+': '+task.title);
      const time=node('small',at.toLocaleDateString(locale(),{day:'numeric',month:'short',year:'numeric'})+' '+at.toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}));time.setAttribute('data-i18n-ignore','');
      box.append(link,time);
    }).catch(()=>{/* unknown is not "none": nothing is claimed */});
    return box;
  }
  function meetingBlock(task,manage){
    const box=node('div');box.className='sp-task-meeting';
    const server=window.SafePermitServerApi;if(!server||!task||!task.id)return box;
    const path='tasks/'+encodeURIComponent(task.id)+'/meeting';
    const say=(en,ar)=>pick(en,ar);
    const note=(en,ar,error)=>{let p=box.querySelector('[role=status]');if(!p){p=node('p');p.setAttribute('role','status');box.append(p);}p.textContent=say(en,ar);p.dataset.error=String(!!error);};
    const messages={MEETINGS_NOT_CONFIGURED:['Video meetings are not set up on this server yet.','لم تُفعَّل اجتماعات الفيديو على هذا الخادم بعد.'],MEETING_PROVIDER_ERROR:['The meeting service did not answer. Nothing was saved. Try again later.','لم تستجب خدمة الاجتماعات. لم يُحفظ شيء. حاول لاحقًا.'],INVALID_MEETING:['Choose a start time before the task ends, and 15 to 240 minutes.','اختر وقت بدء قبل نهاية المهمة ومدة من 15 إلى 240 دقيقة.'],MEETING_EXISTS:['This task already has a meeting.','لهذه المهمة اجتماع بالفعل.']};
    const fail=e=>{const m=messages[e&&e.code]||['Could not complete this. Try again.','تعذّر إكمال ذلك. حاول مجددًا.'];note(m[0],m[1],true);};
    const when=iso=>new Date(iso).toLocaleString(document.documentElement.lang==='ar'?'ar-EG-u-nu-latn':'en-GB',{dateStyle:'medium',timeStyle:'short'});
    function showMeeting(m){
      box.replaceChildren(node('h4',say('Video meeting','اجتماع فيديو')));
      box.append(node('p',m.topic+' · '+when(m.startAt)+' · '+m.durationMinutes+say(' min',' دقيقة')));
      const join=node('a',say('Join meeting','انضم إلى الاجتماع'));join.className='sp-btn sp-btn--primary';join.href=m.joinUrl;join.target='_blank';join.rel='noopener noreferrer';box.append(join);
      if(manage){const remove=node('button',say('Cancel meeting','إلغاء الاجتماع'));remove.type='button';remove.className='sp-btn sp-btn--secondary';remove.addEventListener('click',async()=>{remove.disabled=true;try{await server.call('DELETE',path);showNone();}catch(e){remove.disabled=false;fail(e);}});box.append(remove);}
    }
    function showNone(){
      box.replaceChildren();if(!manage)return;
      const open=node('button',say('Create video meeting','إنشاء اجتماع فيديو'));open.type='button';open.className='sp-btn sp-btn--secondary';
      open.addEventListener('click',()=>{
        const form=node('form');form.className='sp-task-meeting__form';
        const field=(label,type,value,attrs)=>{const l=node('label',label);const i=node('input');i.type=type;i.value=value;Object.assign(i,attrs||{});l.append(i);form.append(l);return i;};
        const start=new Date(Date.now()+30*60000);start.setSeconds(0,0);const local=new Date(start.getTime()-start.getTimezoneOffset()*60000).toISOString().slice(0,16);
        const at=field(say('Start','البدء'),'datetime-local',local,{required:true}),minutes=field(say('Minutes','الدقائق'),'number','30',{min:15,max:240,required:true}),topic=field(say('Topic (optional)','الموضوع (اختياري)'),'text','',{maxLength:200});
        const save=node('button',say('Create meeting','إنشاء الاجتماع'));save.type='submit';save.className='sp-btn sp-btn--primary';form.append(save);
        form.addEventListener('submit',async e=>{e.preventDefault();if(!form.reportValidity())return;save.disabled=true;try{showMeeting(await server.call('POST',path,{topic:topic.value.trim()||null,startAt:new Date(at.value).toISOString(),durationMinutes:Number(minutes.value)}));}catch(err){save.disabled=false;fail(err);}});
        open.replaceWith(form);at.focus();
      });
      box.append(open);
    }
    meetingOf(server,task.id).then(m=>m?showMeeting(m):showNone()).catch(()=>{/* unknown is not "none": nothing is offered */});
    return box;
  }
  // Planned hazards on a task: the safety officer's answer, and the supervisor's next step (release it, or fix and send it again).
  function baselineSection(task,unreleased){
    const section=node('section');section.className='sp-task-baseline';
    const hazards=task.baseline.hazards||[],note=task.baseline.recommendation,stage=api.stageOf(task);
    section.append(node('h4',pick('Planned hazards','المخاطر المخططة')+' · '+hazards.length));
    if(note&&stage!=='released'||(note&&note.decision==='recommended')){
      const who=node('p',(note.decision==='recommended'?pick('Recommended by ','أوصى بها ')+note.by+(note.changed?pick(' (hazards were adjusted)',' (عُدّلت المخاطر)'):''):pick('Returned by ','أعادها ')+note.by));
      section.append(who);if(note.comment)section.append(node('blockquote',note.comment));
    }
    const details=node('details'),summary=node('summary',pick('Read the hazards and controls','قراءة المخاطر والإجراءات'));
    details.append(summary,window.SafePermitTaskHazards.summaryNode(hazards));section.append(details);
    const actions=node('div');actions.className='sp-th__actions';
    if(stage==='recommended'){
      const go=node('button',pick('Release to workers','إطلاق المهمة للعمال'));go.type='button';go.className='sp-btn sp-btn--primary';
      go.addEventListener('click',()=>runAction(go,()=>api.release(task.id),()=>pick('Task released. The workers can now prepare their permits with these hazards.','أُطلقت المهمة. يستطيع العمال الآن تجهيز تصاريحهم بهذه المخاطر.')));
      actions.append(go);
    }
    if(stage==='returned'){
      const host=node('div');host.className='sp-th';host.hidden=true;
      const ed=window.SafePermitTaskHazards.editor(host,hazards);
      const fix=node('button',pick('Fix the hazards and send again','تصحيح المخاطر وإعادة الإرسال'));fix.type='button';fix.className='sp-btn sp-btn--primary';
      const send=node('button',pick('Send to the safety officer','إرسال إلى موظف السلامة'));send.type='button';send.className='sp-btn sp-btn--primary';send.hidden=true;
      fix.addEventListener('click',()=>{host.hidden=false;fix.hidden=true;send.hidden=false;host.querySelector('input,textarea,select')?.focus();});
      send.addEventListener('click',()=>runAction(send,()=>api.resend(task.id,ed.read()),()=>pick('Sent again to the safety officer.','أُرسلت من جديد إلى موظف السلامة.')));
      section.append(host);actions.append(fix,send);
    }
    if(actions.children.length)section.append(actions);
    return section;
  }
  // The supervisor's view of one task: what it is, when and where, and where each named worker's own permit stands.
  // The report queue is its own view: one row per submitted report with the answers that decide how urgently to read it.
  function reportQueue(entries){
    const rows=entries.flatMap(({task})=>task.workers.map(w=>({task,w,permit:fullPermit(api.workerPermit(task,w))})).filter(r=>reportState(r.permit)).map(r=>({...r,report:r.permit.completionReport||{}})));
    // Waiting reports first, oldest at the top; answered ones follow, newest at the top.
    const waiting=r=>reportState(r.permit)==='submitted',sentAt=r=>String(r.report.submittedAt||'');
    rows.sort((a,b)=>waiting(b)-waiting(a)||(waiting(a)?sentAt(a).localeCompare(sentAt(b)):sentAt(b).localeCompare(sentAt(a))));
    const incident=r=>(r.report.incident?.level||'none')!=='none',partial=r=>r.report.workCompleted!=='yes';
    const wrap=node('div');wrap.className='sp-report-queue';
    const stats=node('dl');stats.className='sp-report-stats';
    for(const [value,en,ar,warn] of [[rows.filter(waiting).length,'Reports waiting for you','تقارير بانتظارك',false],[rows.filter(incident).length,'With an incident or near miss','فيها حادث أو شبه حادث',true],[rows.filter(partial).length,'Work not finished','العمل لم يكتمل',true]]){
      const box=node('div');if(warn&&value)box.dataset.warn='';box.append(node('dt',pick(en,ar)),node('dd',String(value)));stats.append(box);
    }
    const table=node('table');table.className='sp-report-table';
    const head=node('tr');for(const [en,ar] of [['Worker','العامل'],['Task and permit','المهمة والتصريح'],['Work','العمل'],['Incident','الحوادث'],['Site','الموقع بعد العمل'],['Sent','وقت الإرسال'],['Your decision','قرارك'],['','']]){const th=node('th',pick(en,ar));th.scope='col';head.append(th);}
    const thead=node('thead');thead.append(head);const tbody=node('tbody');
    rows.forEach(({task,w,permit,report})=>{
      const tr=node('tr');
      const cell=(label,...children)=>{const td=node('td');td.dataset.label=label;td.append(...children);tr.append(td);return td;};
      const badge=(text,tone)=>{const span=node('span',text);span.className='sp-report-badge';span.dataset.tone=tone;return span;};
      const name=node('strong',w.name);name.setAttribute('data-i18n-ignore','');cell(pick('Worker','العامل'),name);
      const title=node('strong',task.title),where=node('small',permit.id+' · '+task.site+' · '+task.area);title.setAttribute('data-i18n-ignore','');where.setAttribute('data-i18n-ignore','');
      cell(pick('Task and permit','المهمة والتصريح'),title,where);
      cell(pick('Work','العمل'),report.workCompleted==='yes'?badge(pick('Completed','اكتمل'),'ok'):badge(pick('Not finished','لم يكتمل'),'warn'));
      const level=report.incident?.level||'none';
      cell(pick('Incident','الحوادث'),level==='incident'?badge(pick('Incident','حادث'),'danger'):level==='near-miss'?badge(pick('Near miss','شبه حادث'),'warn'):badge(pick('None','لا يوجد'),'ok'));
      cell(pick('Site','الموقع بعد العمل'),report.siteSafe?badge(pick('Left safe','تُرك آمنًا'),'ok'):badge(pick('Not confirmed','غير مؤكد'),'danger'));
      const sent=Date.parse(report.submittedAt);
      cell(pick('Sent','وقت الإرسال'),node('span',Number.isFinite(sent)?new Date(sent).toLocaleString(document.documentElement.lang==='ar'?'ar-u-nu-latn':'en-GB',{dateStyle:'medium',timeStyle:'short'}):'—'));
      const state=reportState(permit);
      cell(pick('Your decision','قرارك'),state==='submitted'?badge(pick('Waiting','بانتظارك'),'warn'):state==='acknowledged'?badge(pick('Acknowledged','تم الاستلام'),'ok'):badge(pick('Returned','أُعيد للتوضيح'),'danger'));
      const open=node('a',state==='submitted'?pick('Review final report','مراجعة التقرير النهائي'):pick('Open report','فتح التقرير'));open.className='sp-btn sp-btn--'+(state==='submitted'?'primary':'secondary');open.href='../permit-details/?id='+encodeURIComponent(permit.id)+'#supervisorCompletionReport';
      cell('',open);tbody.append(tr);
    });
    table.append(thead,tbody);wrap.append(stats,table);return wrap;
  }
  function supervisorTask(task){
    // Workers whose permit waits for this supervisor come first, then those who have submitted, then those who have not.
    const rank=r=>r.permit?.status==='Pending Supervisor Review'?0:r.permit?1:2;
    const rows=task.workers.map(w=>({worker:w,permit:fullPermit(api.workerPermit(task,w))})).sort((a,b)=>rank(a)-rank(b)||a.worker.name.localeCompare(b.worker.name));
    const submitted=rows.filter(r=>r.permit).length,awaiting=rows.filter(r=>r.permit?.status==='Pending Supervisor Review').length;
    const translate=status=>window.SafePermitI18n?.translateValue(status)||status;
    const item=node('article');item.className='sp-task-record sp-supervisor-task';
    const header=node('div');header.className='sp-worker-task__header';
    const badges=node('div');badges.className='sp-supervisor-task__badges';
    const stage=api.stageOf(task),unreleased=stage!=='released';
    const stageText={'awaiting-safety':pick('With the safety officer','عند موظف السلامة'),recommended:pick('Recommended — ready to release','موصى بها — جاهزة للإطلاق'),returned:pick('Returned by the safety officer','أعادها موظف السلامة')}[stage]||pick('Task status unavailable — refresh','حالة المهمة غير متاحة — حدّث القائمة');
    const progress=node('span',unreleased?stageText:pick(submitted+' of '+rows.length+' individual permits recorded',submitted+' من '+rows.length+' تصاريح فردية مسجلة'));progress.className='sp-worker-task__status';if(unreleased)progress.dataset.stage=stage==='returned'?'Returned for Correction':stage==='recommended'?'Approved':'Pending';
    badges.append(progress);
    if(awaiting){const waiting=node('span',pick(awaiting+' awaiting your review','بانتظار مراجعتك: '+awaiting));waiting.className='sp-worker-task__status';waiting.dataset.stage='Pending';badges.append(waiting);}
    // A supervisor can fix the scope of a task until a worker's permit for it is under review.
    let edit=null;
    if(['awaiting-safety','recommended','returned','released'].includes(stage)&&!rows.some(r=>r.permit&&!window.SafePermitStatusDisplay?.isLegacy(r.permit.status))&&!api.scopeLock(task)){edit=node('button',pick('Edit scope','تعديل النطاق'));edit.type='button';edit.className='sp-btn sp-btn--secondary';edit.addEventListener('click',()=>beginEdit(task));}
    header.append(node('h3',task.title),badges);
    const description=node('p',task.description);description.className='sp-worker-task__description';description.dir='auto';
    const details=node('dl');details.className='sp-worker-task__details';
    const field=(label,value)=>{const group=node('div');group.append(node('dt',label),node('dd',value));details.append(group);return group;};
    field(pick('Location','الموقع'),task.site+' · '+task.area);
    const value=field(pick('Work schedule','جدول العمل'),'').querySelector('dd');
    cardSchedule(value,task);
    const team=node('section');team.className='sp-assignees';
    const heading=node('h4',pick('Workers','العمال')+' · '+rows.length);heading.className='sp-assignees__title';
    const list=node('ul');list.className='sp-assignees__list';
    rows.forEach(({worker:w,permit})=>{
      const entry=node('li');entry.className='sp-assignee';
      const who=node('div');who.className='sp-assignee__who';who.append(node('strong',w.name));
      if(permit){who.append(node('small',permit.id));if(window.SafePermitJourney)who.append(SafePermitJourney.summary(fullPermit(permit),'supervisor'));}
      const status=node('span',permit?translate(permit.status):unreleased?pick('Not released yet','لم تُطلق بعد'):pick('Waiting for worker permit','بانتظار تصريح العامل'));
      status.className='sp-worker-task__status sp-assignee__status';status.dataset.stage=permit?.status||'None';
      // The status reads beside the name; the actions wrap as one group (another script adds a QR button beside the link).
      who.insertBefore(status,who.children[1]||null);
      const side=node('div');side.className='sp-assignee__side';
      if(permit){
        const pending=permit.status==='Pending Supervisor Review',open=node('a',pending?pick('Review permit','مراجعة التصريح'):pick('Open permit','فتح التصريح'));
        open.className='sp-btn '+(pending?'sp-btn--primary':'sp-btn--secondary');
        open.href='../'+(pending?'review-permit':'permit-details')+'/?id='+encodeURIComponent(permit.id);side.append(open);if(reportState(permit)==='submitted'){const report=node('a',pick('Review final report','مراجعة التقرير النهائي'));report.className='sp-btn sp-btn--primary';report.href='../permit-details/?id='+encodeURIComponent(permit.id)+'#supervisorCompletionReport';side.prepend(report);}
      }
      entry.append(who,side);
      list.append(entry);
    });
    team.append(heading,list);
    // A long team stays scannable: show the first few, expand on demand.
    const SHOWN=4;
    if(rows.length>SHOWN){
      const extra=[...list.children].slice(SHOWN);extra.forEach(li=>{li.hidden=true;});
      const more=node('button');more.type='button';more.className='sp-btn sp-btn--secondary sp-assignees__more';more.setAttribute('aria-expanded','false');
      const label=open=>pick(open?'Show fewer workers':'Show all '+rows.length+' workers',open?'عرض عدد أقل':'عرض كل العمال ('+rows.length+')');
      more.textContent=label(false);
      more.addEventListener('click',()=>{const open=more.getAttribute('aria-expanded')!=='true';extra.forEach(li=>{li.hidden=!open;});more.setAttribute('aria-expanded',String(open));more.textContent=label(open);});
      team.append(more);
    }
    // Every card has the same slots in the same order: title and status, where and when, the scope behind one button,
    // the workers, then the quiet actions at the foot. Before release the safety officer's answer and its action stay in view.
    if(awaiting||rows.some(r=>reportState(r.permit)==='submitted')||stage==='recommended'||stage==='returned')item.dataset.attention='';
    const scope=node('details');scope.className='sp-supervisor-task__more';
    scope.append(node('summary',task.baseline&&!unreleased?pick('Work scope and planned hazards','نطاق العمل والمخاطر المخططة'):pick('Work scope','نطاق العمل')),description);
    item.append(header,details);
    if(task.baseline){const baseline=baselineSection(task,unreleased);if(unreleased)item.append(baseline);else scope.append(baseline);}
    item.append(scope,team);
    const foot=node('div');foot.className='sp-supervisor-task__foot';
    if(edit)foot.append(edit);
    if(!unreleased&&window.SafePermitAssignments&&window.SafePermitAssignments.serverMode)foot.append(meetingBlock(task,true));
    if(foot.children.length)item.append(foot);
    return item;
  }
  // What the supervisor should look at first: permits waiting for review, then open work, then finished tasks.
  const FINISHED=['Closed','Expired','Cancelled'];
  const SUPERVISOR_GROUPS=[['reports','Final reports awaiting review','تقارير إنجاز بانتظار المراجعة'],['review','Needs your review','بحاجة إلى مراجعتك'],['hazards','Hazards before release','المخاطر قبل الإطلاق'],['open','Open assignments','تكليفات مفتوحة'],['finished','Finished','منتهية'],['other','Other permit statuses','حالات تصاريح أخرى']];
  const WORKER_GROUPS=[['prepare','To prepare','للتجهيز'],['returned','Needs correction','تحتاج تصحيحًا'],['pending','Under review','قيد المراجعة'],['work','Work status','حالة العمل'],['finished','Finished requests','طلبات منتهية'],['other','Other statuses','حالات أخرى']];
  const GROUPS=worker?WORKER_GROUPS:SUPERVISOR_GROUPS;
  if(view!=='all'&&!GROUPS.some(g=>g[0]===view))view='all';
  const hasReports=task=>task.workers.some(w=>reportState(api.workerPermit(task,w))==='submitted');
  function taskGroup(task){
    if(worker){const p=fullPermit(api.workerPermit(task,user));if(!p||p.status==='Draft')return 'prepare';if(!window.SafePermitStatusDisplay?.isLegacy(p.status))return 'other';if(p.status==='Returned for Correction')return 'returned';if(p.status.startsWith('Pending '))return 'pending';return ['Active','Approved','Stopped'].includes(p.status)?'work':'finished';}
    if(hasReports(task))return 'reports';
    if(api.stageOf(task)!=='released')return 'hazards';
    const permits=task.workers.map(w=>fullPermit(api.workerPermit(task,w)));
    if(permits.some(p=>p&&window.SafePermitStatusDisplay&&!SafePermitStatusDisplay.isLegacy(p.status)))return 'other';
    if(permits.some(p=>p?.status==='Pending Supervisor Review'))return 'review';
    const ended=Date.parse(task.endDate+'T'+task.endTime)<=Date.now();
    return ended||permits.every(p=>p&&FINISHED.includes(p.status))?'finished':'open';
  }
  const deadline=task=>Date.parse(task.endDate+'T'+task.endTime)||0;
  function toolbar(counts){
    let bar=document.getElementById('taskToolbar');
    if(!bar){
      bar=node('div');bar.id='taskToolbar';bar.className='sp-task-toolbar';
      const search=node('input');search.type='search';search.id='taskSearch';search.autocomplete='off';
      const searchLabel=node('label');searchLabel.htmlFor=search.id;searchLabel.className='sp-task-search-label';
      search.addEventListener('input',()=>{query=search.value.trim().toLowerCase();if(pager)pager.reset();render();});
      const chips=node('div');chips.className='sp-task-filters';chips.setAttribute('role','group');
      [['all','All','الكل'],...GROUPS].forEach(([key,en,ar])=>{
        const chip=node('button');chip.type='button';chip.className='sp-task-filter';chip.dataset.view=key;chip.dataset.en=en;chip.dataset.ar=ar;
        chip.addEventListener('click',()=>{view=key;if(pager)pager.reset();const url=new URL(location.href);url.searchParams.set('view',key);history.replaceState(null,'',url);render();});chips.append(chip);
      });
      bar.append(searchLabel,search,chips);list.before(bar);
    }
    bar.querySelector('input').placeholder=pick('Search by task, location or worker','ابحث بالمهمة أو الموقع أو العامل');
    bar.querySelector('.sp-task-search-label').textContent=reportsPage?pick('Search reports','البحث في التقارير'):pick('Search assignments','البحث في التكليفات');
    bar.querySelector('.sp-task-filters').setAttribute('aria-label',pick('Filter assignments','تصفية التكليفات'));
    bar.querySelector('input').setAttribute('aria-label',bar.querySelector('input').placeholder);
    bar.querySelectorAll('.sp-task-filter').forEach(chip=>{
      chip.textContent=pick(chip.dataset.en,chip.dataset.ar)+' · '+counts[chip.dataset.view];
      chip.setAttribute('aria-pressed',String(view===chip.dataset.view));
      chip.hidden=chip.dataset.view==='other'&&!counts.other&&view!=='other';
    });
    return bar;
  }
  // Both assignment lists show one bounded page of cards; counts, search and the filters below still cover every assignment (client-pager.js).
  let pager=null;
  function render(){
    if(pager)pager.hide();
    if(api.readError){
      document.getElementById('taskEditor').hidden=true;
      if(document.getElementById('taskToolbar'))document.getElementById('taskToolbar').hidden=true;
      list.replaceChildren();feedback.dataset.state='error';
      message(pick('Work assignments could not be loaded. Retry the server request.','تعذر تحميل تكليفات العمل. أعد محاولة الطلب من الخادم.'),true);
      const retry=node('button',pick(reportsPage?'Refresh reports':'Refresh assignments',reportsPage?'تحديث التقارير':'تحديث التكليفات'));retry.type='button';retry.className='sp-btn sp-btn--secondary';
      retry.addEventListener('click',refreshTasks);
      feedback.append(retry);return;
    }
    if (window.SafePermitData?.permitsAvailable === false) {
      document.getElementById('taskEditor').hidden=true;
      if(document.getElementById('taskToolbar'))document.getElementById('taskToolbar').hidden=true;
      list.replaceChildren();
      feedback.dataset.state = 'error';
      message(pick('Permit statuses are unavailable. Retry the server request before preparing a permit.', 'حالات التصاريح غير متاحة. أعد محاولة الطلب من الخادم قبل تجهيز تصريح.'), true);
      const retry=node('button',pick('Refresh assignments and permits','تحديث التكليفات والتصاريح'));retry.type='button';retry.className='sp-btn sp-btn--secondary';retry.addEventListener('click',refreshTasks);feedback.append(retry);return;
    }
    if (feedback.dataset.state === 'error') message('');
    if(!accessState())return;
    document.getElementById('taskEditor').hidden=worker||!supervisorReady;
    list.replaceChildren();const tasks=api.list();
    feedback.dataset.state=refreshing?'loading':tasks.length?'ready':'empty';
    if(!tasks.length){if(document.getElementById('taskToolbar'))document.getElementById('taskToolbar').hidden=true;list.append(node('h3',pick(worker?'No tasks assigned to your account yet':'No assignments created yet',worker?'لم تُسند مهام إلى حسابك بعد':'لم تُنشأ تكليفات بعد')),node('p',pick(worker?'Signed in as '+user.name+'. Ask your supervisor to select this account when assigning work. No permit request is needed until a task is assigned.':'Create a task above and select its workers. Each worker will see their own request under My tasks.',worker?'أنت داخل بحساب '+user.name+'. اطلب من المشرف اختيار هذا الحساب عند إسناد المهمة. لا تحتاج طلب تصريح قبل أن تُكلّف بمهمة.':'أنشئ المهمة أعلاه وحدد عمالها. يظهر لكل عامل طلبه الخاص ضمن مهامي.')));return;}
    if(detailId){workerDetails(tasks);return;}
    const grouped=tasks.map(task=>({task,group:taskGroup(task)}));
    const counts=Object.fromEntries([['all',grouped.length],...GROUPS.map(([key])=>[key,0])]);grouped.forEach(g=>{counts[g.group]++;});
    toolbar(counts);
    document.getElementById('taskToolbar').hidden=false;
    document.querySelector('.sp-task-filters').hidden=reportsPage;
    const haystack=task=>[task.title,task.description,task.site,task.area,...task.workers.map(w=>w.name)].join(' ').toLowerCase();
    const shown=grouped.filter(g=>(reportsPage?g.task.workers.some(w=>reportState(api.workerPermit(g.task,w))):view==='all'||g.group===view)&&(!query||haystack(g.task).includes(query)));
    if(!shown.length){list.append(node('p',reportsPage?(query?pick('No report matches this search.','لا يوجد تقرير يطابق البحث.'):pick('No final reports have been sent to you yet.','لم يصلك أي تقرير إنجاز بعد.')):pick('No assignments match. Clear the search or choose another filter.','لا توجد تكليفات مطابقة. امسح البحث أو اختر فلترًا آخر.')));const clear=node('button',pick('Clear search and filters','مسح البحث والفلاتر'));clear.type='button';clear.className='sp-btn sp-btn--secondary';clear.addEventListener('click',()=>{query='';if(!reportsPage)view='all';document.querySelector('#taskToolbar input').value='';render();});if(!reportsPage||query)list.append(clear);return;}
    if(reportsPage){list.append(reportQueue(shown));return;}
    if(!pager&&window.SafePermitPager)pager=SafePermitPager.mount({host:list.parentElement,after:list,size:50,nounEn:'assignments',scrollTo:document.getElementById('taskListTitle')||list,onPage:()=>render()});
    if(worker){
      const slice=pager?pager.update(shown.length):{start:0,end:shown.length};
      list.append(workerTable(shown.slice(slice.start,slice.end).map(({task})=>task)));return;
    }
    // The supervisor's list keeps its groups: the whole ordered sequence is paged, each page is grouped again, and a heading states the group's full count.
    const ordered=[],groupTotals={};
    GROUPS.forEach(([key])=>{
      const rows=shown.filter(g=>g.group===key).sort((a,b)=>key==='finished'?deadline(b.task)-deadline(a.task):deadline(a.task)-deadline(b.task));
      groupTotals[key]=rows.length;ordered.push(...rows);
    });
    const slice=pager?pager.update(ordered.length):{start:0,end:ordered.length};
    const page=ordered.slice(slice.start,slice.end);
    GROUPS.forEach(([key,en,ar])=>{
      const rows=page.filter(g=>g.group===key);
      if(!rows.length)return;
      const section=node('section');section.className='sp-task-group';section.dataset.group=key;
      const heading=node('h3',pick(en,ar)+' · '+groupTotals[key]);heading.className='sp-task-group__title';
      section.append(heading,...rows.map(g=>supervisorTask(g.task)));list.append(section);
    });
  }
  language();document.addEventListener('safepermit:languagechange',()=>{language();pageActions.setAttribute('aria-label',pick('Assignment page actions','إجراءات صفحة التكليفات'));refresh.textContent=pick(reportsPage?'Refresh reports':'Refresh assignments',reportsPage?'تحديث التقارير':'تحديث التكليفات');pageActions.querySelectorAll('a').forEach(a=>{a.textContent=a.hash==='#taskListTitle'?pick('View assignments','عرض التكليفات'):pick('Plan a task','تخطيط مهمة');});try{render();}catch(error){message(error.message,true);}});
  document.getElementById('taskEditor').hidden=worker;
  if(!accessState())return;
  async function initializeSupervisor(){
    if(worker||supervisorReady||api.readError||window.SafePermitData?.permitsAvailable===false)return;
    const workers=api.serverMode?await api.workers():SafePermitAccounts.listUsers().filter(u=>u.role==='Worker'&&u.status==='Active');
    document.getElementById('taskEditor').hidden=false;
    {
      if(api.serverMode){const select=document.querySelector('#taskForm [name=permitType]');select.replaceChildren(new Option(pick('Select work type','اختر نوع العمل'),''));api.permitTypes().forEach(type=>{const option=new Option(type.name,type.id);option.dataset.name=type.name;select.add(option);});}
      const form=document.getElementById('taskForm'),sites=api.locations(),site=form.elements.siteId,area=form.elements.areaId;
      sites.forEach(s=>site.add(new Option(s.name,s.id)));
      site.addEventListener('change',()=>{area.replaceChildren(new Option(pick('Select area','اختر المنطقة'),''));const values=sites.find(s=>s.id===site.value)?.areas||[];values.forEach(a=>area.add(new Option(a.name,a.id)));area.disabled=!values.length;});
      // Planned hazards come first: they go to the safety officer before any worker sees the task.
      const hazardField=node('fieldset');hazardField.className='sp-task-hazards-field sp-th';
      hazardField.append(window.SafePermitTaskHazards.copyNode('legend','Planned hazards and required controls','المخاطر المخططة وإجراءات التحكم الإلزامية'),window.SafePermitTaskHazards.copyNode('p','List the hazards of this work and how each is controlled. The safety officer reviews them before the task reaches the workers. Workers receive them locked and can only add more.','اذكر مخاطر هذا العمل وكيف يُتحكم بكل منها. يراجعها موظف السلامة قبل أن تصل المهمة للعمال. يستلمها العمال مقفلة ولا يستطيعون إلا الإضافة.'));
      const hazardHost=node('div');hazardField.append(hazardHost);let hazardEditor=window.SafePermitTaskHazards.editor(hazardHost,null);
      form.insertBefore(hazardField,form.querySelector('fieldset'));
      // End time follows the start by the Admin's default permit length, until the supervisor types an end themselves.
      const defaultHours=()=>{try{const h=Number(JSON.parse(window.localStorage.getItem('safePermitAdminSettings')||'null')?.defaultPermitValidity);return h>0?h:8;}catch(_){return 8;}};
      const fillEnd=()=>{
        const e=form.elements;if(!e.startDate.value||!e.startTime.value)return;
        if(e.endDate.value&&e.endTime.value&&!e.endDate.dataset.auto)return;
        const end=new Date(new Date(e.startDate.value+'T'+e.startTime.value).getTime()+defaultHours()*3600000);if(!Number.isFinite(end.getTime()))return;
        const pad=n=>String(n).padStart(2,'0');
        e.endDate.value=end.getFullYear()+'-'+pad(end.getMonth()+1)+'-'+pad(end.getDate());e.endTime.value=pad(end.getHours())+':'+pad(end.getMinutes());e.endDate.dataset.auto='1';
      };
      ['startDate','startTime'].forEach(n=>form.elements[n].addEventListener('change',fillEnd));
      ['endDate','endTime'].forEach(n=>form.elements[n].addEventListener('input',()=>{delete form.elements.endDate.dataset.auto;}));
      const target=document.getElementById('taskWorkers');
      // A list the supervisor can search, tick one by one, or select all at once.
      const bar=node('div'),search=node('input'),allBox=node('label'),all=node('input'),count=node('span'),rowsBox=node('div');
      bar.className='sp-worker-list__bar';search.type='search';search.placeholder=pick('Search workers','ابحث عن عامل');search.setAttribute('aria-label',pick('Search workers','ابحث عن عامل'));
      all.type='checkbox';allBox.className='sp-worker-list__all';allBox.append(all,' ',window.SafePermitTaskHazards.copyNode('span','Select all','تحديد الكل'));
      count.className='sp-worker-list__count';count.setAttribute('role','status');count.setAttribute('aria-live','polite');
      rowsBox.className='sp-worker-list__rows';rowsBox.setAttribute('role','group');rowsBox.setAttribute('aria-label',pick('Workers','العمال'));
      bar.append(search,allBox,count);target.classList.add('sp-worker-list');target.append(bar,rowsBox);
      const boxes=[];
      workers.forEach(w=>{const label=node('label'),input=node('input'),name=node('span',w.name);input.type='checkbox';input.name='workerIds';input.value=w.id;name.dir='auto';label.append(input,name);label.dataset.name=w.name.toLowerCase();rowsBox.append(label);boxes.push(input);});
      const empty=window.SafePermitTaskHazards.copyNode('p','No worker matches this search.','لا يوجد عامل مطابق للبحث.');empty.className='sp-worker-list__empty';empty.hidden=true;rowsBox.append(empty);
      const visible=()=>boxes.filter(box=>!box.parentElement.hidden);
      const sync=()=>{const chosen=boxes.filter(box=>box.checked).length,shown=visible();count.textContent=pick(chosen+' of '+boxes.length+' selected',chosen+' من '+boxes.length+' محدد');all.checked=!!shown.length&&shown.every(box=>box.checked);all.indeterminate=!all.checked&&shown.some(box=>box.checked);};
      search.dataset.i18nIgnore='';count.dataset.i18nIgnore='';
      const workerLanguage=()=>{const label=pick('Search workers','ابحث عن عامل');search.placeholder=label;search.setAttribute('aria-label',label);rowsBox.setAttribute('aria-label',pick('Workers','العمال'));sync();};
      document.addEventListener('safepermit:languagechange',workerLanguage);
      search.addEventListener('input',()=>{const q=search.value.trim().toLowerCase();boxes.forEach(box=>{box.parentElement.hidden=!!q&&!box.parentElement.dataset.name.includes(q);});empty.hidden=visible().length>0;sync();});
      all.addEventListener('change',()=>{visible().forEach(box=>{box.checked=all.checked;});sync();});
      rowsBox.addEventListener('change',sync);
      form.addEventListener('reset',()=>setTimeout(sync,0));
      sync();
      if(!sites.length||!workers.length){message(pick('Admin must configure active sites/areas and worker accounts before you can assign work.','يجب أن يضيف الأدمن المواقع والمناطق الفعالة وحسابات العمال أولًا.'));form.querySelector('[type=submit]').disabled=true;}
      // Edit mode: the same form changes the scope of an existing task; its workers stay as they are.
      const submitButton=form.querySelector('[type=submit]'),workersGroup=target.closest('fieldset');let cancelEdit=null;
      function endEdit(){
        history.replaceState(null,'','#taskListTitle');showPane();
        editing=null;form.reset();area.replaceChildren(new Option(pick('Select site first','اختر الموقع أولًا'),''));area.disabled=true;
        workersGroup.hidden=false;hazardField.hidden=false;cancelEdit?.remove();cancelEdit=null;language();
      }
      beginEdit=task=>{
        editing=task;form.reset();history.replaceState(null,'','#taskEditorTitle');showPane();
        ['title','permitType','startDate','startTime','endDate','endTime','description'].forEach(key=>{form.elements[key].value=key==='title'?task.title:task[key];});
        site.value=task.siteId;site.dispatchEvent(new Event('change'));area.value=task.areaId;
        workersGroup.hidden=true;hazardField.hidden=true;language();
        if(!cancelEdit){cancelEdit=node('button',pick('Cancel edit','إلغاء التعديل'));cancelEdit.type='button';cancelEdit.className='sp-btn sp-btn--secondary';cancelEdit.addEventListener('click',()=>{endEdit();message('');});submitButton.after(cancelEdit);}
        message(pick('Editing “'+task.title+'”. Workers keep their assignment; a worker who must correct a permit will see the new scope.','تعديل «'+task.title+'». يبقى العمال مكلّفين؛ والعامل الذي يصحّح تصريحه سيرى النطاق الجديد.'));
        document.getElementById('taskEditor').scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});form.elements.title.focus();
      };
      form.addEventListener('submit',async event=>{event.preventDefault();const button=form.querySelector('[type=submit]');if(button.disabled)return;button.disabled=true;try{const data=Object.fromEntries(new FormData(form));data.workerIds=[...form.querySelectorAll('[name=workerIds]:checked')].map(e=>e.value);data.hazards=hazardEditor.read();if(editing){const wasRecommended=api.stageOf(editing)==='recommended';await api.update(editing.id,data);endEdit();render();message(wasRecommended?pick('Scope updated. Because it changed after the recommendation, the safety officer will review the hazards again before you can release the task.','تم تحديث النطاق. ولأنه تغيّر بعد التوصية، سيراجع موظف السلامة المخاطر من جديد قبل أن تتمكن من إطلاق المهمة.'):pick('Scope updated. Workers with a returned permit will see the new scope when they correct it.','تم تحديث النطاق. العامل الذي أُرجع تصريحه سيرى النطاق الجديد عند التصحيح.'));return;}await api.create(data);form.reset();hazardEditor=window.SafePermitTaskHazards.editor(hazardHost,null);area.replaceChildren(new Option(pick('Select site first','اختر الموقع أولًا'),''));area.disabled=true;render();message(pick('Task saved and sent to the safety officer for a hazard recommendation. You release it to the workers afterwards. Work is not authorized yet.','حُفظت المهمة وأُرسلت إلى موظف السلامة لتوصية المخاطر. تطلقها للعمال بعد ذلك. لم يُسمح ببدء العمل بعد.'));}catch(error){if(api.readError)render();else message(requestError(error),true);}finally{button.disabled=false;}});
    }
    supervisorReady=true;
  }
  (async()=>{try{await api.ready;render();await initializeSupervisor();}catch(error){message(requestError(error),true);document.getElementById('taskEditor').hidden=true;const retry=node('button',pick('Retry loading assignments','إعادة تحميل التكليفات'));retry.type='button';retry.className='sp-btn sp-btn--secondary';retry.addEventListener('click',refreshTasks);feedback.append(retry);}})();
  // One thing at a time: the address hash picks the assignment list (default) or the planning form. The report queue has neither tab.
  function showPane(){
    if(worker)return;
    const form=!reportsPage&&location.hash==='#taskEditorTitle';document.querySelector('.active-content')?.setAttribute('data-pane',reportsPage?'reports':form?'form':'list');
    document.querySelectorAll('.sp-task-page-actions a').forEach(a=>{if(a.hash===(form?'#taskEditorTitle':'#taskListTitle'))a.setAttribute('aria-current','true');else a.removeAttribute('aria-current');});
  }
  window.addEventListener('hashchange',showPane);
  const pageActions=node('nav');pageActions.className='sp-task-page-actions';pageActions.setAttribute('aria-label',pick('Assignment page actions','إجراءات صفحة التكليفات'));
  const refresh=node('button',pick(reportsPage?'Refresh reports':'Refresh assignments',reportsPage?'تحديث التقارير':'تحديث التكليفات'));refresh.type='button';refresh.className='sp-btn sp-btn--secondary';refresh.addEventListener('click',refreshTasks);pageActions.append(refresh);
  if(!worker){for(const [id,en,ar] of [['taskListTitle','View assignments','عرض التكليفات'],['taskEditorTitle','Plan a task','تخطيط مهمة']]){const link=node('a',pick(en,ar));link.href='#'+id;link.className='sp-btn sp-btn--secondary';pageActions.append(link);document.getElementById(id).tabIndex=-1;}}
  document.querySelector('.active-header').append(pageActions);
  showPane();
  window.addEventListener('storage',()=>{try{render();}catch(error){message(error.message,true);}});
  window.addEventListener('safepermit:permits-updated',()=>{try{render();}catch(error){message(error.message,true);}});
})();
