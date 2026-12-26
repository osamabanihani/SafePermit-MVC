(function () {
  const sidebar = document.getElementById("supervisorSidebar");
  const overlay = document.getElementById("supervisorOverlay");
  const sidebarOpen = document.getElementById("sidebarOpen");
  const sidebarClose = document.getElementById("sidebarClose");

  const permitData = {};

  const typeLabels = { electrical:"Electrical Work", "hot-work":"Hot Work", height:"Work at Height", confined:"Confined Space Entry", excavation:"Excavation", general:"General Maintenance" };
  const siteLabels = {};

  function openSidebar(){ sidebar.classList.add("is-open"); overlay.classList.add("is-open"); document.body.style.overflow="hidden"; }
  function closeSidebar(){ sidebar.classList.remove("is-open"); overlay.classList.remove("is-open"); document.body.style.overflow=""; }
  if(sidebarOpen) sidebarOpen.addEventListener("click",openSidebar);
  if(sidebarClose) sidebarClose.addEventListener("click",closeSidebar);
  if(overlay) overlay.addEventListener("click",closeSidebar);
  window.addEventListener("resize",function(){ if(window.innerWidth>820) closeSidebar(); });

  function titleCase(value){ if(!value) return "—"; return String(value).replaceAll("-"," ").replace(/\b\w/g,function(l){return l.toUpperCase();}); }
  function formatDateTime(date,time){ if(!date&&!time)return"—"; if(!date)return time; const d=new Date(date+"T00:00:00"); const dt=Number.isNaN(d.getTime())?date:d.toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"}); return time?dt+" · "+time:dt; }
  function formatRange(b){ const start=formatDateTime(b.startDate,b.startTime); if(b.startDate&&b.startDate===b.endDate&&b.startTime&&b.endTime)return start+" – "+b.endTime; return start+" – "+formatDateTime(b.endDate,b.endTime); }
  function escapeHTML(value){ return String(value==null?"":value).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;").replaceAll("'","&#039;"); }
  function riskLevel(score){ if(score<=4)return{label:"Low",className:"low"}; if(score<=9)return{label:"Medium",className:"medium"}; if(score<=16)return{label:"High",className:"high"}; return{label:"Critical",className:"critical"}; }

  function findSubmittedPermit(id){
    // A signed-in supervisor sees only permits this account may review; never the raw store (it holds other supervisors' permits).
    if(window.SafePermitAccounts&&window.SafePermitAccounts.sessionAccount()&&window.SafePermitData&&window.SafePermitData.readKnownPermits){
      return window.SafePermitData.readKnownPermits().find(function(p){return p&&String(p.id)===String(id);})||null;
    }
    let list=[];
    try{ list=JSON.parse(localStorage.getItem("safePermitSubmittedPermits")||"[]"); if(!Array.isArray(list))list=[]; }catch(e){ list=[]; }
    let found=list.find(function(p){return p&&p.id===id;});
    if(found)return found;
    try{ const latest=JSON.parse(localStorage.getItem("safePermitSubmittedPermit")||"null"); if(latest&&latest.id===id)return latest; }catch(e){}
    return null;
  }

  function normalizeSubmitted(permit){
    const b=permit.basicInfo||{};
    const hazards=permit.riskAssessment&&Array.isArray(permit.riskAssessment.hazards)?permit.riskAssessment.hazards:[];
    let maxI=0,maxR=0; hazards.forEach(function(h){maxI=Math.max(maxI,Number(h.initialScore)||0);maxR=Math.max(maxR,Number(h.residualScore)||0);});
    const r=riskLevel(maxR||1);
    const checklist=permit.safetyChecklist&&Array.isArray(permit.safetyChecklist.answers)?permit.safetyChecklist.answers:[];
    return { type:typeLabels[b.permitType]||titleCase(b.permitType), title:b.workTitle||"Permit Details", description:b.description||"No work description available.", worker:permit.workerName||b.workerName||"Worker not recorded", site:siteLabels[b.site]||titleCase(b.site), area:(window.SafePermitAssignments&&window.SafePermitAssignments.areaName?window.SafePermitAssignments.areaName(b):titleCase(b.area)), start:formatDateTime(b.startDate,b.startTime), end:formatDateTime(b.endDate,b.endTime), supervisor:b.supervisor||"", schedule:formatRange(b), workers:String(b.workerCount||"—"), status:permit.status || "Unknown permit status", risk:r.label, riskClass:r.className, initialScore:maxI, residualScore:maxR, hazards:hazards, checklist:checklist, timeText:"See permit schedule" };
  }

  function renderHazards(data){
    const list=document.getElementById("hazardList");
    let hazards=data.hazards;
    if(!Array.isArray(hazards)||!hazards.length){ hazards=[{hazard:data.hazard,initialScore:data.initialScore,residualScore:data.residualScore,controls:data.controls}]; }
    list.innerHTML="";
    let maxI=0,maxR=0;
    hazards.forEach(function(h,index){
      const i=Number(h.initialScore)||0,r=Number(h.residualScore)||0; maxI=Math.max(maxI,i);maxR=Math.max(maxR,r);
      const il=riskLevel(i||1),rl=riskLevel(r||1);
      const card=document.createElement("article"); card.className="permit-hazard";
      card.innerHTML='<div class="permit-hazard__top"><strong>Hazard '+(index+1)+' · '+escapeHTML(h.hazard||"Operational hazard")+'</strong><div class="permit-hazard__chips"><span class="permit-risk permit-risk--'+il.className+'">Initial '+(i||"—")+' · '+il.label+'</span><span class="permit-risk permit-risk--'+rl.className+'">Residual '+(r||"—")+' · '+rl.label+'</span></div></div><div class="permit-hazard__control"><span>Control Measures</span><p>'+escapeHTML(h.controls||"Controls recorded in the permit.")+'</p></div>';
      list.appendChild(card);
    });
    const il=riskLevel(maxI||1),rl=riskLevel(maxR||1);
    document.getElementById("hazardCount").textContent=hazards.length===1?"1 hazard":hazards.length+" hazards";
    document.getElementById("initialRiskSummary").textContent=maxI?maxI+" · "+il.label:"—";
    document.getElementById("residualRiskSummary").textContent=maxR?maxR+" · "+rl.label:"—";
  }

  function renderChecklist(data){
    const answers=Array.isArray(data.checklist)?data.checklist:[];
    if(!answers.length)return;
    const list=document.getElementById("checklistList");
    const count=document.getElementById("checklistCount");
    list.innerHTML="";
    let answered=0;
    answers.forEach(function(item){
      const value=String(item.answer||"").toLowerCase();
      if(value)answered+=1;
      let cls="na",label="N/A";
      if(value==="yes"){cls="yes";label="YES";}
      else if(value==="no"){cls="no";label="NO";}
      const row=document.createElement("div");
      row.className="permit-checklist-item";
      row.innerHTML='<strong>'+escapeHTML(item.label||item.item||"Checklist item")+'</strong><span class="permit-answer permit-answer--'+cls+'">'+label+'</span>';
      list.appendChild(row);
    });
    count.textContent=answered+" / "+answers.length+" answered";
  }

  // One reading order, placed once before the shared scripts run (they reuse the hosts they find by id): the header, stop work,
  // the next step, the final work report, the permit's details, the four status layers, then the safety evidence folded.
  const pickText=function(en,ar){ return document.documentElement.lang==="ar"?ar:en; };
  const layout=(function arrange(){
    const hero=document.querySelector(".permit-hero"), content=hero&&hero.parentElement;
    if(!content)return {};
    const make=function(tag,id,className){ const n=document.createElement(tag); if(id)n.id=id; if(className)n.className=className; return n; };
    const host=function(id,className){ const n=document.getElementById(id)||make("section",id,className); n.hidden=true; return n; };
    const now=make("section","supervisorNow","permit-now"), title=make("h2","supervisorNowTitle","permit-now__title");
    now.setAttribute("aria-labelledby",title.id);
    const notice=document.querySelector(".permit-side-card--notice");
    now.append(title,host("permitJourney","sp-journey"));
    if(notice){ notice.classList.add("permit-now__note"); now.append(notice); }
    hero.after(now);
    const report=host("supervisorCompletionReport","sp-cr"); report.classList.add("permit-report");
    now.after(report);
    let last=report;
    const grid=content.querySelector(".permit-grid");
    if(grid){
      last.after(grid); last=grid; grid.classList.add("permit-grid--single");
      // The work window repeats the header; the approval steps repeat the third status layer; the record card repeats the
      // header too. They stay in the page, hidden, because this script still writes to them.
      grid.querySelectorAll(".permit-card:has(.permit-monitor-grid),.permit-side-card:not(.permit-side-card--notice)").forEach(function(card){ card.hidden=true; });
    }
    const layers=document.getElementById("permitStatusLayers");
    if(layers){ last.after(layers); last=layers; }
    const evidence=document.querySelector("[data-sp-safety-evidence]");
    let evidenceFold=null;
    if(evidence){
      evidenceFold=make("details","supervisorEvidenceFold","details-fold");
      const summary=make("summary","","details-fold__summary"), body=make("div","","details-fold__body");
      summary.append(make("span","","details-fold__title"),make("span","","details-fold__hint"));
      body.append(evidence); evidenceFold.append(summary,body); last.after(evidenceFold);
    }
    content.classList.add("permit-content--arranged");
    return { now:now, title:title, report:report, evidence:evidence, evidenceFold:evidenceFold };
  })();
  function foldText(){
    if(layout.title)layout.title.textContent=pickText("Next step","الخطوة التالية");
    const fold=layout.evidenceFold; if(!fold)return;
    fold.querySelector(".details-fold__title").textContent=pickText("Safety evidence & blockers","أدلة السلامة والموانع");
    fold.querySelector(".details-fold__hint").textContent=pickText("Read-only records: hazards, checklist, safety gates, isolation, stop-work cases and more.","سجلات للقراءة فقط: الأخطار وقائمة التحقق وبوابات السلامة والعزل وحالات الإيقاف وغيرها.");
  }
  document.addEventListener("safepermit:languagechange",foldText);
  foldText();
  // Blockers or a failed read are shown without a click; a person who closes the section again keeps it closed.
  if(layout.evidenceFold&&window.MutationObserver){
    let opened=false;
    new MutationObserver(function(){
      if(opened)return;
      const alert=layout.evidence.querySelector('.sp-evidence__feedback[role="alert"]');
      if(layout.evidence.querySelector(".sp-evidence__blockers li")||(alert&&alert.textContent.trim())){ opened=true; layout.evidenceFold.open=true; }
    }).observe(layout.evidence,{childList:true,subtree:true,attributes:true,attributeFilter:["role"]});
  }
  // A link to a part of this permit inside the folded section opens it and moves there without reloading the page,
  // so the way back to the list (returnTo) is kept. It works on every click, and for an address that names the part.
  function reveal(id,focus){
    const target=id&&document.getElementById(id); if(!target)return false;
    const section=target.closest("details.details-fold");
    if(section)section.open=true;
    (section||target).scrollIntoView({block:"start"});
    if(focus===false)return true;
    if(section)section.querySelector("summary").focus({preventScroll:true});
    else{ if(!target.hasAttribute("tabindex"))target.tabIndex=-1; target.focus({preventScroll:true}); }
    return true;
  }
  document.addEventListener("click",function(event){
    const link=event.target.closest&&event.target.closest("a[href*='#']");
    if(!link||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    const url=new URL(link.href,window.location.href);
    if(url.origin!==window.location.origin||url.pathname!==window.location.pathname||!url.hash)return;
    if(new URLSearchParams(url.search).get("id")!==new URLSearchParams(window.location.search).get("id"))return;
    const id=decodeURIComponent(url.hash.slice(1)), target=document.getElementById(id);
    if(!target||target.hidden)return;
    event.preventDefault();
    window.history.replaceState(window.history.state,"",window.location.pathname+window.location.search+url.hash);
    reveal(id);
  });
  window.addEventListener("hashchange",function(){ const id=decodeURIComponent(window.location.hash.slice(1)); if(id&&document.getElementById(id)?.closest("details.details-fold"))reveal(id); });

  let shownStatus=null;
  function applyPermit(){
    const params=new URLSearchParams(window.location.search); const requestedId=params.get("id")||"";
    const permitState=window.SafePermitPermitState;
    const submitted=requestedId?findSubmittedPermit(requestedId):null;
    const sample=!submitted&&requestedId&&permitState&&permitState.demoRequested()?permitData[requestedId]||null:null;
    if(!submitted&&!sample){ if(permitState)permitState.showNotFound({id:requestedId,backHref:"../active-supervision/",backLabel:"Back to Active Supervision"}); return; }
    if(sample&&permitState)permitState.showDemoBanner();
    const data=submitted?normalizeSubmitted(submitted):sample; const finalId=submitted?submitted.id:requestedId;
    document.getElementById("permitId").textContent=finalId; document.getElementById("permitType").textContent=data.type; document.getElementById("workTitle").textContent=data.title; document.getElementById("workDescription").textContent=data.description;
    const workerMeta=document.getElementById("workerMeta"); workerMeta.removeAttribute("data-i18n-ignore"); workerMeta.textContent="Worker: "+data.worker; document.getElementById("locationMeta").textContent=data.site+" · "+data.area; document.getElementById("scheduleMeta").textContent=data.schedule;
    document.getElementById("infoPermitType").textContent=data.type; document.getElementById("infoWorker").textContent=data.worker; document.getElementById("infoSite").textContent=data.site; document.getElementById("infoArea").textContent=data.area; document.getElementById("infoStart").textContent=data.start; document.getElementById("infoEnd").textContent=data.end; document.getElementById("infoWorkers").textContent=data.workers;
    const supervisorRow=document.querySelector('.permit-info-grid [data-i18n-text="supervisor.permit_details.supervisor"]');
    if(supervisorRow&&supervisorRow.nextElementSibling){ supervisorRow.nextElementSibling.textContent=data.supervisor||"—"; supervisorRow.parentElement.hidden=!data.supervisor; }
    document.getElementById("recordId").textContent=finalId; document.getElementById("recordWorker").textContent=data.worker; document.getElementById("recordStatus").textContent=data.status;
    const status=document.getElementById("permitStatus"); status.textContent=data.status; status.className="permit-status "+(data.status==="Active"?"permit-status--active":["Stopped","Rejected","Cancelled","Expired"].includes(data.status)?"permit-status--danger":data.status==="Returned for Correction"?"permit-status--warning":"");
    const risk=document.getElementById("permitRisk"); risk.textContent=data.risk; risk.className="permit-risk permit-risk--"+data.riskClass;
    document.getElementById("monitorStatus").textContent=data.status; document.getElementById("monitorLocation").textContent=data.site+" · "+data.area; document.getElementById("monitorTime").textContent=data.timeText||"See permit schedule";
    renderHazards(data); renderChecklist(data); if(permitState)permitState.renderApprovalFlow(data.status,submitted); document.title=finalId+" | SafePermit"; shownStatus=data.status;
  }
  applyPermit();

  // Final work report: the supervisor reads what the worker says happened, then acknowledges it or sends it back.
  (function mountCompletionReport(){
    const id=new URLSearchParams(window.location.search).get("id");
    const completion=window.SafePermitCompletion,repository=window.SafePermitData&&window.SafePermitData.repository,anchor=document.getElementById("permitStatusLayers");
    if(!id||!completion||!repository||!anchor)return;
    let host=document.getElementById("supervisorCompletionReport");
    if(!host){host=document.createElement("section");host.id="supervisorCompletionReport";host.className="sp-cr";host.hidden=true;anchor.after(host);}
    let arrived=false;
    function show(){repository.getPermit(id).then(function(permit){
      if(permit)completion.mountSupervisor(host,permit,show);
      const named=decodeURIComponent(window.location.hash.slice(1));
      if(!arrived&&!host.hidden&&named){ arrived=true; if(host.id===named||host.querySelector("[id='"+named.replace(/'/g,"")+"']"))requestAnimationFrame(function(){reveal(named,false);}); }
      else if(!arrived&&named&&document.getElementById(named)?.closest("details.details-fold")){ arrived=true; reveal(named,false); }
    }).catch(function(){});}
    show();
    // The repository announces this only after reading its confirmed records again. An unchanged status is ignored, so a background read cannot discard a comment being typed.
    window.addEventListener("safepermit:permits-updated",function(){
      const latest=findSubmittedPermit(id);
      if(!latest||latest.status===shownStatus)return;
      applyPermit(); show(); if(window.SafePermitI18n)window.SafePermitI18n.apply(document);
    });
  })();
})();
