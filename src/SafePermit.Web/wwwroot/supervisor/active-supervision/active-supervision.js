(function () {
  const sidebar = document.getElementById("supervisorSidebar");
  const overlay = document.getElementById("supervisorOverlay");
  const sidebarOpen = document.getElementById("sidebarOpen");
  const sidebarClose = document.getElementById("sidebarClose");

  const search = document.getElementById("activeSearch");
  const statusFilter = document.getElementById("statusFilter");
  const riskFilter = document.getElementById("riskFilter");
  const sortFilter = document.getElementById("sortFilter");

  const tableBody = document.getElementById("activeTableBody");
  const mobileList = document.getElementById("activeMobileList");
  const emptyState = document.getElementById("activeEmpty");
  const visibleCount = document.getElementById("activeVisibleCount");

  function escapeHTML(value) { return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  if(window.SafePermitAccounts?.sessionAccount()) {
    tableBody.replaceChildren();
    const now=Date.now();
    const ar=document.documentElement.lang==='ar',pick=(en,arText)=>ar?arText:en;
    const slug=v=>String(v??'').trim().toLowerCase().replaceAll(' ','-');
    // Permits store the area as a slug; show the catalog's own name, falling back to a readable form.
    function areaLabel(basic){
      try{
        const site=(window.SafePermitAssignments?.locations?.()||[]).find(s=>s.name===basic.site);
        const area=site&&site.areas.find(a=>slug(a.name)===basic.area);
        if(area)return area.name;
      }catch(_){/* catalog unreadable: fall back to the stored slug */}
      return String(basic.area||'').replace(/-/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
    }
    const RISK_LABEL={critical:['Critical','حرج'],high:['High','مرتفع'],medium:['Medium','متوسط'],low:['Low','منخفض'],unknown:['Not assessed','غير مقيَّم']};
    const duration=ms=>{const m=Math.max(0,Math.round(ms/60000)),h=Math.floor(m/60),hu=ar?'س ':'h ',mu=ar?'د':'m';return h>=1?h+hu+(m%60)+mu:m+mu;};
    const dayText=(date)=>{
      if(!date)return pick('Not recorded','غير مسجّل');
      const d=new Date();const iso=x=>x.getFullYear()+'-'+String(x.getMonth()+1).padStart(2,'0')+'-'+String(x.getDate()).padStart(2,'0');
      const today=iso(d);d.setDate(d.getDate()-1);const yesterday=iso(d);d.setDate(d.getDate()+2);
      return date===today?pick('Today','اليوم'):date===iso(d)?pick('Tomorrow','غدًا'):date===yesterday?pick('Yesterday','أمس'):date;
    };
    // The status shown is a record of the lifecycle plus the clock: an Active permit past its end time is not "work in progress".
    const STATE={
      active:{label:['Active','نشط'],badge:'active'},ending:{label:['Active','نشط'],badge:'active'},
      starting:{label:['Approved — awaiting activation','معتمد — بانتظار التفعيل'],badge:'scheduled'},
      stopped:{label:['Stopped — review required','موقوف — يلزم مراجعة'],badge:'stopped'},
      expired:{label:['Active — past end time','نشط — تجاوز وقت الانتهاء'],badge:'expired'}
    };
    window.SafePermitData.readKnownPermits().filter(p=>['Active','Approved','Stopped'].includes(p.status)).forEach(permit=>{
      const basic=permit.basicInfo||{},start=Date.parse(basic.startDate+'T'+basic.startTime),end=Date.parse(basic.endDate+'T'+basic.endTime);
      const starting=permit.status==='Approved'&&Number.isFinite(start)&&start>now&&start-now<=7200000;
      if(permit.status==='Approved'&&!starting)return;
      const expired=permit.status==='Active'&&Number.isFinite(end)&&end<=now;
      const ending=permit.status==='Active'&&!expired&&Number.isFinite(end)&&end-now<=14400000;
      const state=permit.status==='Stopped'?'stopped':expired?'expired':starting?'starting':ending?'ending':'active';
      const values=(permit.riskAssessment?.hazards||[]).map(h=>Number(h.residualScore)).filter(n=>Number.isInteger(n)&&n>=1&&n<=25);
      const score=values.length?Math.max(...values):null,risk=score===null?'unknown':score>=17?'critical':score>=10?'high':score>=5?'medium':'low';
      const area=areaLabel(basic),worker=permit.workerName||basic.workerName||pick('Worker not recorded','العامل غير مسجّل');
      const timing=state==='starting'?pick('Starts in ','يبدأ بعد ')+duration(start-now):state==='expired'?pick('Ended ','انتهى منذ ')+duration(now-end)+pick(' ago',''):
        state==='stopped'?pick('Work stopped','العمل متوقف'):Number.isFinite(end)?pick('Ends in ','ينتهي بعد ')+duration(end-now):pick('End not recorded','النهاية غير مسجلة');
      const range=dayText(basic.startDate)+' · '+(basic.startTime||'—')+' → '+(basic.endDate&&basic.endDate!==basic.startDate?dayText(basic.endDate)+' ':'')+(basic.endTime||'—');
      const row=document.createElement('tr');Object.assign(row.dataset,{id:permit.id,worker,location:[basic.site,area].join(' '),risk,status:state,startorder:String(Number.isFinite(start)?start:0),endorder:String(Number.isFinite(end)?end:0)});
      const riskText=RISK_LABEL[risk][ar?1:0],stateInfo=STATE[state];
      row.innerHTML='<td><div class="active-permit"><strong>'+escapeHTML(permit.id)+'</strong><span>'+escapeHTML(basic.workTitle||basic.permitType)+'</span></div></td><td>'+escapeHTML(worker)+'</td><td><div class="active-location"><strong>'+escapeHTML(basic.site)+'</strong><span>'+escapeHTML(area)+'</span></div></td><td><span class="active-risk active-risk--'+risk+'">'+escapeHTML(riskText)+'</span></td><td><span class="active-status active-status--'+stateInfo.badge+'">'+escapeHTML(stateInfo.label[ar?1:0])+'</span></td><td><div class="active-schedule"><strong>'+escapeHTML(timing)+'</strong><span>'+escapeHTML(range)+'</span></div></td><td><a class="active-view-button" href="../permit-details/?id='+encodeURIComponent(permit.id)+'">'+pick('View Permit','عرض التصريح')+'</a></td>';
      tableBody.append(row);
    });
    const rows=[...tableBody.querySelectorAll('tr')];
    // A fifth figure and two filter choices exist only for real accounts, where stopped or lapsed permits can occur.
    const summary=document.querySelector('.active-summary');
    const attention=document.createElement('article');attention.className='active-stat active-stat--attention';
    attention.innerHTML='<span>'+pick('Needs attention','يحتاج انتباهًا')+'</span><strong id="attentionCount">0</strong><small>'+pick('Stopped or past its end time','موقوف أو تجاوز وقت الانتهاء')+'</small>';
    summary&&summary.append(attention);
    [['stopped',pick('Stopped','موقوف')],['expired',pick('Past end time','تجاوز وقت الانتهاء')]].forEach(([value,text])=>{
      const option=document.createElement('option');option.value=value;option.textContent=text;statusFilter.append(option);
    });
    const count=pred=>rows.filter(pred).length,attentionCount=count(r=>['stopped','expired'].includes(r.dataset.status));
    document.getElementById('activeCount').textContent=count(r=>['active','ending'].includes(r.dataset.status));
    document.getElementById('priorityCount').textContent=count(r=>['high','critical'].includes(r.dataset.risk));
    document.getElementById('endingCount').textContent=count(r=>r.dataset.status==='ending');
    document.getElementById('startingCount').textContent=count(r=>r.dataset.status==='starting');
    document.getElementById('attentionCount').textContent=attentionCount;
    attention.classList.toggle('is-alert',attentionCount>0);
    document.querySelector('.active-focus').hidden=true;
    document.querySelector('.active-focus').style.display='none';
  }
  const rows = Array.from(tableBody.querySelectorAll("tr"));

  const riskOrder = {
    critical: 4,
    high: 3,
    medium: 2,
    low: 1
  };

  function openSidebar() {
    sidebar.classList.add("is-open");
    overlay.classList.add("is-open");
    document.body.style.overflow = "hidden";
  }

  function closeSidebar() {
    sidebar.classList.remove("is-open");
    overlay.classList.remove("is-open");
    document.body.style.overflow = "";
  }

  if (sidebarOpen) {
    sidebarOpen.addEventListener("click", openSidebar);
  }

  if (sidebarClose) {
    sidebarClose.addEventListener("click", closeSidebar);
  }

  if (overlay) {
    overlay.addEventListener("click", closeSidebar);
  }

  window.addEventListener("resize", function () {
    if (window.innerWidth > 820) {
      closeSidebar();
    }
  });

  function searchableText(row) {
    return (
      row.dataset.id + " " +
      row.dataset.worker + " " +
      row.dataset.location + " " +
      row.textContent
    ).toLowerCase();
  }

  function sortRows(list) {
    const mode = sortFilter.value;

    return list.sort(function (a, b) {
      if (mode === "priority") {
        const riskDifference =
          riskOrder[b.dataset.risk] - riskOrder[a.dataset.risk];

        if (riskDifference !== 0) {
          return riskDifference;
        }

        return Number(a.dataset.endorder) - Number(b.dataset.endorder);
      }

      if (mode === "ending") {
        return Number(a.dataset.endorder) - Number(b.dataset.endorder);
      }

      if (mode === "starting") {
        return Number(a.dataset.startorder) - Number(b.dataset.startorder);
      }

      if (mode === "id") {
        return a.dataset.id.localeCompare(b.dataset.id);
      }

      return 0;
    });
  }

  function buildMobileCards(list) {
    mobileList.innerHTML = "";

    list.forEach(function (row) {
      const cells = row.querySelectorAll("td");

      const permitId = row.dataset.id;
      const permitType = cells[0].querySelector("span").textContent;
      const worker = cells[1].textContent.trim();

      const locationSite = cells[2].querySelector("strong").textContent;
      const locationArea = cells[2].querySelector("span").textContent;

      const riskText = cells[3].textContent.trim();
      const statusText = cells[4].textContent.trim();

      const scheduleStrong = cells[5].querySelector("strong").textContent;
      const scheduleSpan = cells[5].querySelector("span").textContent;

      const riskClass =
        row.dataset.risk === "critical"
          ? "active-risk--critical"
          : row.dataset.risk === "high"
          ? "active-risk--high"
          : row.dataset.risk === "medium"
          ? "active-risk--medium"
          : row.dataset.risk === "unknown"
          ? "active-risk--unknown"
          : "active-risk--low";

      const statusClass = "active-status--" + (
        { starting: "scheduled", stopped: "stopped", expired: "expired" }[row.dataset.status] || "active");

      const card = document.createElement("article");
      card.className = "active-mobile-card";

      // Every value here was read back from the table as plain text, so it must be escaped again before it becomes markup.
      card.innerHTML =
        '<div class="active-mobile-card__top">' +
          '<div>' +
            '<strong>' + escapeHTML(permitId) + '</strong>' +
            '<p>' + escapeHTML(permitType) + ' · ' + escapeHTML(worker) + '</p>' +
          '</div>' +
          '<span class="active-risk ' + riskClass + '">' + escapeHTML(riskText) + '</span>' +
        '</div>' +
        '<div class="active-mobile-card__details">' +
          '<span>Location: ' + escapeHTML(locationSite) + ' · ' + escapeHTML(locationArea) + '</span>' +
          '<span>Schedule: ' + escapeHTML(scheduleSpan) + '</span>' +
          '<span>' + escapeHTML(scheduleStrong) + '</span>' +
        '</div>' +
        '<div class="active-mobile-card__bottom">' +
          '<span class="active-status ' + statusClass + '">' + escapeHTML(statusText) + '</span>' +
          '<a class="active-view-button" href="../permit-details/?id=' + encodeURIComponent(permitId) + '">' + escapeHTML(cells[6] ? cells[6].textContent.trim() : "View Permit") + '</a>' +
        '</div>';

      mobileList.appendChild(card);
    });
  }

  // One bounded page of permits is visible at a time; search, filters, sort and the count cover every permit (client-pager.js).
  const PAGE_SIZE = 50;
  const pager = window.SafePermitPager ? window.SafePermitPager.mount({ host: emptyState.parentElement, after: emptyState, size: PAGE_SIZE, nounEn: "permits", scrollTo: tableBody.closest("table") || tableBody , onPage: function () { applyFilters(); } }) : null;
  function applyFilters() {
    const term = search.value.trim().toLowerCase();
    const status = statusFilter.value;
    const risk = riskFilter.value;

    const filtered = rows.filter(function (row) {
      const matchesSearch =
        term === "" || searchableText(row).includes(term);

      const matchesRisk =
        risk === "all" || row.dataset.risk === risk;

      let matchesStatus = true;

      if (status === "active") {
        matchesStatus =
          row.dataset.status === "active" ||
          row.dataset.status === "ending";
      } else if (status === "starting") {
        matchesStatus = row.dataset.status === "starting";
      } else if (status === "ending") {
        matchesStatus = row.dataset.status === "ending";
      } else if (status === "stopped" || status === "expired") {
        matchesStatus = row.dataset.status === status;
      }

      return matchesSearch && matchesRisk && matchesStatus;
    });

    const sorted = sortRows(filtered.slice());

    if (pager) pager.sync([term, status, risk, sortFilter.value].join("|"));
    const slice = pager ? pager.update(sorted.length) : { start: 0, end: sorted.length };
    const onPage = sorted.slice(slice.start, slice.end);

    rows.forEach(function (row) {
      row.classList.add("is-hidden");
    });

    sorted.forEach(function (row) {
      tableBody.appendChild(row);
    });
    onPage.forEach(function (row) {
      row.classList.remove("is-hidden");
    });

    buildMobileCards(onPage);

    emptyState.hidden = sorted.length !== 0;

    visibleCount.textContent =
      sorted.length === 1
        ? "1 permit shown"
        : sorted.length > PAGE_SIZE
          ? sorted.length + " permits match (" + PAGE_SIZE + " per page)"
          : sorted.length + " permits shown";
  }

  search.addEventListener("input", applyFilters);
  statusFilter.addEventListener("change", applyFilters);
  riskFilter.addEventListener("change", applyFilters);
  sortFilter.addEventListener("change", applyFilters);

  applyFilters();
})();
