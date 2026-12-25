(function () {
  const localStorage = window.SafePermitAccountData?.storage || window.localStorage;
  const sidebar = document.getElementById("workerSidebar");
  const overlay = document.getElementById("workerOverlay");
  const sidebarOpen = document.getElementById("sidebarOpen");
  const sidebarClose = document.getElementById("sidebarClose");
  const searchInput = document.getElementById("permitSearch");
  const riskFilter = document.getElementById("riskFilter");
  const sortFilter = document.getElementById("sortFilter");
  // One button for each state, so a permit is counted once. Two stay hidden until they are needed: "approved" is the former group of approved, active and closed
  // permits, kept for saved addresses, and "other" is for a status this page does not know.
  const statusViews = {
    all:["All permits","كل التصاريح"],
    draft:["Drafts","المسودات"],
    pending:["Under review","قيد المراجعة"],
    returned:["Needs correction","مطلوب تصحيح"],
    ready:["Awaiting activation","بانتظار التفعيل"],
    active:["Active work","العمل النشط"],
    stopped:["Stopped work","أعمال تم إيقافها"],
    rejected:["Rejected","المرفوضة"],
    ended:["Closed & expired","المغلقة والمنتهية"],
    approved:["Approval & work history","الاعتماد وسجل العمل"],
    other:["Other permit statuses","حالات أخرى"]
  };
  const summaryBar = document.querySelector(".permits-summary");
  const summaryButtons = Object.keys(statusViews).map(function(view){
    let button = summaryBar.querySelector('[data-status-filter="' + view + '"]');
    if (!button) {
      button = document.createElement("button");
      button.type = "button"; button.className = "summary-card"; button.dataset.statusFilter = view;
      button.innerHTML = '<span class="summary-card__label"></span><strong>0</strong>';
    }
    const label = button.querySelector(".summary-card__label");
    label.removeAttribute("data-i18n-text"); label.setAttribute("data-i18n-ignore", "");
    summaryBar.append(button);
    return button;
  });
  const emptyState = document.getElementById("permitsEmpty");
  const resultsCount = document.getElementById("resultsCount");
  const tableBody = document.getElementById("permitTableBody");
  const cardsContainer = document.getElementById("permitCards");
  let activeStatus = "all";
  // The list is kept as data (entries); only one bounded page of rows is in the document at a time. Counts, search, filters and sort cover every entry.
  const entries = [];
  const PAGE_SIZE = 50;
  let pager = null;

  const permitTypeLabels = { electrical:"Electrical Work", "hot-work":"Hot Work", height:"Work at Height", confined:"Confined Space Entry", excavation:"Excavation", general:"General Maintenance" };
  const siteLabels = {};

  function escapeHTML(value){return String(value==null?"":value).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#039;");}
  function titleCase(value){if(!value)return"—";return String(value).replaceAll("-"," ").replace(/\b\w/g,function(l){return l.toUpperCase();});}
  function highestResidual(assessment){if(!assessment||!Array.isArray(assessment.hazards)||!assessment.hazards.length||assessment.hazards.some(h=>!Number.isInteger(Number(h?.residualScore))||Number(h.residualScore)<1||Number(h.residualScore)>25))return null;return assessment.hazards.reduce(function(max,h){return Math.max(max,Number(h.residualScore)||0);},0);}
  function riskFromScore(score){if(score===null)return"unknown";if(score>=17)return"critical";if(score>=10)return"high";if(score>=5)return"medium";return"low";}
  function statusGroup(status){if(window.SafePermitStatusDisplay)return window.SafePermitStatusDisplay.group(status);if(status==="Approved"||status==="Active"||status==="Closed")return"approved";if(status==="Stopped")return"stopped";if(status==="Rejected")return"rejected";if(status==="Returned for Correction")return"returned";if(status==="Draft")return"draft";if(status==="Cancelled"||status==="Expired")return"cancelled";return"other";}
  function statusClass(group){return "status-badge--"+group;}
  function formatDate(value){const d=new Date(value);if(Number.isNaN(d.getTime()))return{date:"—",time:"—",sort:"1970-01-01"};return{date:d.toLocaleDateString("en-US",{month:"short",day:"numeric",year:"numeric"}),time:d.toLocaleTimeString("en-US",{hour:"2-digit",minute:"2-digit"}),sort:d.toISOString().slice(0,10)};}

  function openSidebar(){sidebar.classList.add("is-open");overlay.classList.add("is-open");document.body.style.overflow="hidden";}
  function closeSidebar(){sidebar.classList.remove("is-open");overlay.classList.remove("is-open");document.body.style.overflow="";}
  if(sidebarOpen)sidebarOpen.addEventListener("click",openSidebar);
  if(sidebarClose)sidebarClose.addEventListener("click",closeSidebar);
  if(overlay)overlay.addEventListener("click",closeSidebar);
  window.addEventListener("resize",function(){if(window.innerWidth>820)closeSidebar();});

  function readSubmittedPermits(){
    const list=JSON.parse(localStorage.getItem("safePermitSubmittedPermits")||"[]");
    if(!Array.isArray(list))throw new Error("Stored permit list is unavailable.");
    const latest=JSON.parse(localStorage.getItem("safePermitSubmittedPermit")||"null");
    if(latest&&(typeof latest!=="object"||Array.isArray(latest)))throw new Error("Stored permit record is unavailable.");
    if(latest&&latest.id&&!list.some(function(p){return p&&p.id===latest.id;}))list.unshift(latest);
    return list;
  }

  function injectSubmittedPermits(){
    const existing=new Set(entries.map(function(entry){return (entry.row.querySelector("small")||{textContent:""}).textContent.trim();}));
    let added=0;
    const addedByGroup = { pending: 0, approved: 0, returned: 0, draft: 0, stopped: 0, rejected: 0, cancelled: 0, other: 0 };
    readSubmittedPermits().forEach(function(permit){
      if(!permit||!permit.id||existing.has(permit.id))return;
      const b=permit.basicInfo||{};const type=permitTypeLabels[b.permitType]||titleCase(b.permitType);const site=siteLabels[b.site]||titleCase(b.site);const area=titleCase(b.area);const risk=riskFromScore(highestResidual(permit.riskAssessment));const group=statusGroup(permit.status || "Unknown permit status");const stamp=formatDate(permit.submittedAt||new Date().toISOString());
      const row=document.createElement("tr");row.className="permit-item";row.dataset.search=(permit.id+" "+type+" "+site+" "+area).toLowerCase();row.dataset.status=group;row.dataset.lifecycle=permit.status||"";row.dataset.risk=risk;row.dataset.date=stamp.sort;
      row.innerHTML='<td><div class="permit-cell-main"><div><strong>'+escapeHTML(type)+'</strong><small>'+escapeHTML(permit.id)+'</small></div></div></td><td><strong class="permit-location">'+escapeHTML(site)+'</strong><small>'+escapeHTML(area)+'</small></td><td><span class="risk-badge risk-badge--'+risk+'">'+escapeHTML(titleCase(risk))+'</span></td><td><span class="status-badge '+statusClass(group)+'">'+escapeHTML(permit.status || "Unknown permit status")+'</span></td><td><strong class="permit-date">'+escapeHTML(stamp.date)+'</strong><small>'+escapeHTML(stamp.time)+'</small></td><td><a class="permit-open" href="../permit-details/?id='+encodeURIComponent(permit.id)+'" aria-label="Open '+escapeHTML(permit.id)+'">→</a></td>';
      row.dataset.dynamic="true";
      const card=document.createElement("article");card.className="permit-mobile-card permit-item";card.dataset.search=row.dataset.search;card.dataset.status=group;card.dataset.lifecycle=permit.status||"";card.dataset.risk=risk;card.dataset.date=stamp.sort;
      card.innerHTML='<div class="permit-mobile-card__top"><div class="permit-cell-main"><div><strong>'+escapeHTML(type)+'</strong><small>'+escapeHTML(permit.id)+'</small></div></div><span class="risk-badge risk-badge--'+risk+'">'+escapeHTML(titleCase(risk))+'</span></div><div class="permit-mobile-card__details"><span><b>Location:</b> '+escapeHTML(site)+' · '+escapeHTML(area)+'</span><span><b>Updated:</b> '+escapeHTML(stamp.date)+'</span></div><div class="permit-mobile-card__bottom"><span class="status-badge '+statusClass(group)+'">'+escapeHTML(permit.status || "Unknown permit status")+'</span><a class="permit-open" href="../permit-details/?id='+encodeURIComponent(permit.id)+'">→</a></div>';
      card.dataset.dynamic="true";entries.unshift({row:row,card:card,dynamic:true});existing.add(permit.id);added+=1;addedByGroup[group]+=1;
    });
    if(added){
      Array.from(summaryButtons).forEach(function(button){
        const group = button.dataset.statusFilter;
        const strong = button.querySelector("strong");
        if (!strong) return;
        if (group === "all") {
          strong.textContent = Number(strong.textContent || 0) + added;
        } else if (addedByGroup[group]) {
          strong.textContent = Number(strong.textContent || 0) + addedByGroup[group];
        }
      });
    }
  }

  function injectPersonalDraft() {
    if (!personalAccount) return;
    const drafts = window.SafePermitAssignments ? window.SafePermitAssignments.drafts() : [window.SafePermitAccountData.readDraft()].filter(Boolean);
    drafts.forEach(basic => {
    // A saved wizard is a draft, never a fabricated submitted permit/ID.
    const ar = document.documentElement.lang === 'ar';
    const title = basic.workTitle || (ar ? 'مسودة غير مُرسلة' : 'Unsubmitted draft');
    const label = ar ? 'متابعة المسودة' : 'Continue draft';
    const row = document.createElement('tr');
    row.className = 'permit-item'; row.dataset.dynamic = 'true'; row.dataset.status = 'draft';
    row.dataset.lifecycle = 'Draft'; row.dataset.risk = 'unknown'; row.dataset.date = basic._draftMeta?.savedAt || '1970-01-01';
    row.dataset.search = [title,basic.site,basic.area].join(' ').toLowerCase();
    // Same cell structure as submitted rows so a draft aligns with them: badge status and a real action button.
    const draftArea = basic.area ? titleCase(basic.area) : '';
    row.innerHTML = '<td><div class="permit-cell-main"><div><strong'+(!basic.workTitle ? ' data-i18n-text="worker.permits.unsubmitted_draft"' : '')+'>'+escapeHTML(title)+'</strong><small>'+(ar ? 'غير مُرسلة' : 'Not submitted')+'</small></div></div></td><td><strong class="permit-location">'+escapeHTML(siteLabels[basic.site] || basic.site || '—')+'</strong>'+(draftArea ? '<small>'+escapeHTML(draftArea)+'</small>' : '')+'</td><td>—</td><td><span class="status-badge '+statusClass('draft')+'">'+ (ar ? 'مسودة' : 'Draft') +'</span></td><td>—</td><td><a class="permit-open" data-i18n-text="worker.permits.continue_draft" href="../create-permit/basic-info/">'+label+'</a></td>';
    const card = document.createElement('article'); card.className='permit-mobile-card permit-item';
    Object.assign(card.dataset,row.dataset);
    card.innerHTML='<div class="permit-mobile-card__top"><div class="permit-cell-main"><div><strong'+(!basic.workTitle ? ' data-i18n-text="worker.permits.unsubmitted_draft"' : '')+'>'+escapeHTML(title)+'</strong><small>'+(ar ? 'غير مُرسلة' : 'Not submitted')+'</small></div></div></div><div class="permit-mobile-card__bottom"><span class="status-badge '+statusClass('draft')+'">'+(ar ? 'مسودة' : 'Draft')+'</span><a class="permit-open" data-i18n-text="worker.permits.continue_draft" href="../create-permit/basic-info/">'+label+'</a></div>';
    const href='../create-permit/basic-info/'+(basic.assignmentId?'?task='+encodeURIComponent(basic.assignmentId):'');
    row.querySelector('a').href=href;card.querySelector('a').href=href;
    entries.unshift({row:row,card:card,dynamic:true});
    });
  }

  // Counters and list use this same rule. Approved and Active are separate states: approval alone never allows work.
  function statusMatches(item,view){
    const lifecycle=item.dataset.lifecycle||"";
    if(view==="all")return true;
    if(view==="ready")return lifecycle==="Approved";
    if(view==="active")return lifecycle==="Active";
    if(view==="ended")return lifecycle==="Closed"||item.dataset.status==="cancelled";
    return item.dataset.status===view;
  }
  function syncStatusButtons(){
    const ar=document.documentElement.lang==="ar";
    summaryButtons.forEach(function(button){
      const view=button.dataset.statusFilter,on=view===activeStatus;
      button.classList.toggle("is-active",on);button.setAttribute("aria-pressed",String(on));
      button.querySelector(".summary-card__label").textContent=statusViews[view][ar?1:0];
      if(view==="approved")button.hidden=!on;
      if(view==="other")button.hidden=!on&&!entries.some(function(entry){return statusMatches(entry.row,view);});
    });
  }
  function applyStatusFromUrl(){
    const requested=(new URLSearchParams(window.location.search).get("status")||"").toLowerCase();
    if(Object.hasOwn(statusViews,requested))activeStatus=requested;
    syncStatusButtons();
  }
  function updateViewCopy(){
    const ar=document.documentElement.lang==='ar';
    const copy={all:['My permits','تصاريحي','Follow your requests from draft to closure.','تابع طلباتك من المسودة إلى الإغلاق.'],
      draft:['Draft permits','مسودات التصاريح','Continue a saved request. A draft does not authorize work.','أكمل طلبًا محفوظًا. المسودة لا تسمح ببدء العمل.'],
      pending:['Permits under review','تصاريح قيد المراجعة','Track supervisor, safety and final approval. Do not start work.','تابع مراجعة المشرف والسلامة والاعتماد النهائي. لا تبدأ العمل.'],
      returned:['Returned for correction','معادة للتصحيح','Open the permit, read the reviewer’s comments and correct the same request.','افتح التصريح واقرأ ملاحظات المراجع وصحّح الطلب نفسه.'],
      active:['Active work','العمل النشط','View activated permits. Stop work and report if conditions become unsafe.','راجع التصاريح المفعّلة. أوقف العمل وبلّغ إذا أصبحت الظروف غير آمنة.'],
      ready:['Approved — awaiting activation','معتمدة — بانتظار التفعيل','Final approval is complete. Admin must activate the permit before work starts.','اكتمل الاعتماد النهائي. يلزم أن يفعّل الأدمن التصريح قبل بدء العمل.'],
      rejected:['Rejected permits','تصاريح مرفوضة','Rejected requests cannot be corrected or used for work. Review the reason with your supervisor.','الطلبات المرفوضة لا تسمح بالعمل ولا تُعدّل كطلبات معادة للتصحيح. راجع سبب الرفض مع مشرفك.'],
      stopped:['Stopped work','أعمال تم إيقافها','Work stays stopped until the controlled review and activation process is complete.','يبقى العمل موقوفًا حتى اكتمال المراجعة وإجراءات التفعيل.'],
      ended:['Closed and expired permits','التصاريح المغلقة والمنتهية','Closed, expired and cancelled permits. None of them allows work.','تصاريح مغلقة أو منتهية الصلاحية أو ملغاة. لا يسمح أي منها بالعمل.'],
      approved:['Approved permits and history','التصاريح المعتمدة وسجل العمل','Approval, activation and closure are separate stages. Check the exact permit status.','الاعتماد والتفعيل والإغلاق مراحل منفصلة. تحقق من حالة التصريح المحددة.']};
    const values=copy[activeStatus]||copy.all;
    const heading=document.querySelector('.permits-header h1'),description=document.querySelector('.permits-header p'),cta=document.querySelector('.permits-create');
    [heading,description,cta].forEach(el=>el?.removeAttribute('data-i18n-text'));
    heading.textContent=values[ar?1:0];description.textContent=values[ar?3:2];cta.textContent=ar?'مهام العمل المكلّف بها':'My work assignments';
    syncStatusButtons();
    // Table rows and mobile cards share the same action wording; a bare arrow tells the worker nothing.
    [...tableBody.querySelectorAll('.permit-item'),...cardsContainer.querySelectorAll('.permit-item')].forEach(row=>{
      const a=row.querySelector('.permit-open');if(!a)return;const status=row.dataset.lifecycle;
      const label=status==='Draft'?(ar?'متابعة المسودة':'Continue draft'):status==='Returned for Correction'?(ar?'قراءة الملاحظات والتصحيح':'Read comments & correct'):status==='Rejected'?(ar?'قراءة سبب الرفض':'Read rejection reason'):status==='Cancelled'?(ar?'قراءة سبب الإلغاء':'Read cancellation reason'):status==='Approved'?(ar?'عرض الاعتماد وانتظار التفعيل':'View approval; awaiting activation'):(ar?'فتح التصريح':'Open permit');
      if(a.textContent!==label)a.textContent=label;a.setAttribute('aria-label',label);
    });
    tableBody.dataset.workerView=activeStatus;
  }
  function matches(entry){const row=entry.row;return row.dataset.search.toLowerCase().includes(searchInput.value.trim().toLowerCase())&&statusMatches(row,activeStatus)&&(riskFilter.value==="all"||row.dataset.risk===riskFilter.value);}
  function compareEntries(a,b){const sortValue=sortFilter.value,riskOrder={low:1,medium:2,high:3,critical:4};if(sortValue==="oldest")return new Date(a.row.dataset.date)-new Date(b.row.dataset.date);if(sortValue==="risk-high")return riskOrder[b.row.dataset.risk]-riskOrder[a.row.dataset.risk];return new Date(b.row.dataset.date)-new Date(a.row.dataset.date);}
  function setResultsText(total){
    const ar=document.documentElement.lang==='ar';
    resultsCount.removeAttribute("data-i18n-text");resultsCount.setAttribute("data-i18n-ignore","");
    if(total<=PAGE_SIZE){resultsCount.textContent=ar?(total===1?"تصريح واحد معروض":total+" تصاريح معروضة"):(total===1?"1 permit shown":total+" permits shown");}
    else resultsCount.textContent=ar?"عدد التصاريح المطابقة: "+total+" ("+PAGE_SIZE+" في الصفحة)":total+" permits match ("+PAGE_SIZE+" per page)";
    resultsCount.dataset.total=String(total);
  }
  function applyFilters(){
    const matching=entries.filter(matches).sort(compareEntries);
    const slice=pager?pager.update(matching.length):{start:0,end:matching.length};
    const shown=matching.slice(slice.start,slice.end);
    tableBody.dataset.listTotal=String(entries.length);tableBody.dataset.listMatching=String(matching.length);
    tableBody.replaceChildren.apply(tableBody,shown.map(function(entry){return entry.row;}));
    cardsContainer.replaceChildren.apply(cardsContainer,shown.map(function(entry){return entry.card;}));
    updateViewCopy();
    emptyState.hidden=matching.length!==0;setResultsText(matching.length);lastFilterKey=filterKey();
  }
  function sortPermits(){applyFilters();}
  // A real change of search, status, risk or sort starts again from page 1. The shared filter restore on back/forward sets the same values again and must keep the page.
  let lastFilterKey=null;
  function filterKey(){return [searchInput.value.trim().toLowerCase(),activeStatus,riskFilter.value,sortFilter.value].join("|");}
  function firstPage(){if(pager&&lastFilterKey!==null&&filterKey()!==lastFilterKey)pager.reset();}

  summaryButtons.forEach(function(button){button.addEventListener("click",function(){activeStatus=button.dataset.statusFilter;firstPage();applyFilters();});});
  searchInput.addEventListener("input",function(){firstPage();applyFilters();});riskFilter.addEventListener("change",function(){firstPage();applyFilters();});sortFilter.addEventListener("change",function(){firstPage();applyFilters();});
  const personalAccount = window.SafePermitAccountData && !window.SafePermitAccountData.samplesAllowed();
  if (personalAccount) {
    document.querySelectorAll(".permit-item").forEach(item => item.remove());
    summaryButtons.forEach(button => { const count = button.querySelector("strong"); if (count) {count.removeAttribute("data-i18n-text");count.setAttribute("data-i18n-ignore", "");count.textContent = "0";} });
  }
  // Static demo rows carry their lifecycle in the badge text.
  Array.from(document.querySelectorAll(".permit-item")).forEach(function(item){if(item.dataset.lifecycle==null){const badge=item.querySelector("[class*='status-badge']");item.dataset.lifecycle=badge?badge.textContent.trim():"";}});
  (function captureStaticRows(){const rows=Array.from(tableBody.querySelectorAll(".permit-item")),cards=Array.from(cardsContainer.querySelectorAll(".permit-item"));rows.forEach(function(row,i){entries.push({row:row,card:cards[i]||document.createElement("article"),dynamic:false});row.remove();if(cards[i])cards[i].remove();});})();
  if(window.SafePermitPager)pager=window.SafePermitPager.mount({host:emptyState.parentElement,after:emptyState,size:PAGE_SIZE,nounEn:"permits",scrollTo:document.querySelector(".permits-table-wrap"),onPage:applyFilters});
  const initialCounts=Array.from(summaryButtons).map(button=>[button,button.querySelector("strong")?.textContent]);
  function refreshPermits(){
    tableBody.dataset.listState="loading";
    try{
      entries.splice(0,entries.length,...entries.filter(entry=>!entry.dynamic));
      initialCounts.forEach(([button,count])=>{if(button.querySelector("strong"))button.querySelector("strong").textContent=count;});
      injectSubmittedPermits();injectPersonalDraft();
      summaryButtons.forEach(button => {
        const count = button.querySelector('strong');
        if (count) count.textContent = String(entries.filter(entry => statusMatches(entry.row, button.dataset.statusFilter)).length);
      });
      sortPermits();tableBody.dataset.listState="ready";
    }catch(_){tableBody.dataset.listState="error";}
  }
  document.addEventListener('safepermit:languagechange',function(){updateViewCopy();setResultsText(Number(resultsCount.dataset.total||0));});
  applyStatusFromUrl();refreshPermits();
  window.addEventListener("safepermit:permits-updated",refreshPermits);
  window.addEventListener("storage",refreshPermits);
})();
