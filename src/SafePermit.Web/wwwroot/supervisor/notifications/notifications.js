(function () {
  const localStorage = window.SafePermitAccountData?.storage || window.localStorage;
  const actor = window.SafePermitAccounts?.sessionAccount();
  if (actor) {
    const list = document.getElementById('notificationsList');
    list.replaceChildren();
    const pick = (en, arText) => document.documentElement.lang === 'ar' ? arText : en;
    const writers = [], write = fill => { writers.push(fill); fill(); };
    const showTime = (node, at) => write(() => { node.textContent = new Date(at).toLocaleString(pick('en-GB', 'ar-JO')); });
    document.addEventListener('safepermit:languagechange', () => writers.forEach(fill => fill()));
    // A notification says what the permit needs from the supervisor, not just its stored status word.
    function describe(permit) {
      if (!window.SafePermitStatusDisplay.isLegacy(permit.status)) return { title: window.SafePermitStatusDisplay.value(permit.status), icon: "i" };
      const basic = permit.basicInfo || {}, end = Date.parse((basic.endDate || '') + 'T' + (basic.endTime || ''));
      if (permit.completionReport && String(permit.completionReport.status).toLowerCase() === 'submitted') return { title: pick('Final work report awaiting your review', 'تقرير العمل النهائي بانتظار مراجعتك'), icon: 'R' };
      if (permit.status === 'Pending Supervisor Review') return { title: pick('Permit awaiting your review', 'تصريح بانتظار مراجعتك'), icon: 'R' };
      if (permit.status === 'Stopped') return { title: pick('Work stopped — review required', 'تم إيقاف العمل — يلزم مراجعة'), icon: '!' };
      if (permit.status === 'Expired') return { title: pick('Permit expired — end time passed', 'انتهى التصريح — مرّ وقت الانتهاء'), icon: 'X' };
      if (permit.status === 'Cancelled') return { title: pick('Permit cancelled by Admin', 'ألغى الأدمن التصريح'), icon: 'C', detail: permit.cancelReason };
      if (Number.isFinite(end) && end <= Date.now()) return { title: pick('Active permit past its end time', 'تصريح نشط تجاوز وقت الانتهاء'), icon: '!' };
    }
    const stamp = permit => Date.parse(permit.updatedAt || permit.resubmittedAt || permit.submittedAt || '') || 0;
    // The worker may be recorded on the permit or only as its owner account.
    const ownerName = permit => {
      try { return window.SafePermitAccounts.listUsers().find(u => String(u.id) === String(permit.ownerAccountId))?.name || ''; } catch (_) { return ''; }
    };
    window.SafePermitData.readKnownPermits().filter(p => (['Pending Supervisor Review','Active','Stopped','Cancelled','Expired'].includes(p.status) || !window.SafePermitStatusDisplay.isLegacy(p.status)) && (p.status !== 'Active' || !!describe(p))).sort((a, b) => stamp(b) - stamp(a)).forEach(permit => {
      const info = describe(permit);
      const item = document.createElement('article');item.className = 'notification-item is-unread';
      item.dataset.read = 'false';item.dataset.type = permit.status === 'Pending Supervisor Review' ? 'review' : 'active';
      item.dataset.id = permit.id + ':' + (permit.revision || 1) + ':' + permit.status + ':' + (permit.updatedAt || permit.submittedAt || 'legacy');
      item.dataset.search = [permit.id,permit.status,permit.basicInfo?.workTitle,permit.workerName].join(' ').toLowerCase();
      const icon=document.createElement('div');icon.className='notification-item__icon notification-item__icon--warning';icon.textContent=info.icon;
      const content=document.createElement('div');content.className='notification-item__content';
      const top=document.createElement('div');top.className='notification-item__top';
      const title=document.createElement('h2');write(()=>{title.textContent=describe(permit)?.title||info.title;});top.append(title);
      if(stamp(permit)){const when=document.createElement('time');when.className='notification-item__time';when.dateTime=new Date(stamp(permit)).toISOString();showTime(when,stamp(permit));top.append(when);}
      const text=document.createElement('p');write(()=>{text.textContent=permit.id+' · '+(permit.basicInfo?.workTitle || permit.workTitle || '')+' · '+(permit.workerName || permit.basicInfo?.workerName || ownerName(permit) || pick('Worker not recorded', 'العامل غير مسجّل'))+(info.detail?' · '+info.detail:'');});
      const footer=document.createElement('div');footer.className='notification-item__footer';
      const link=document.createElement('a');link.href='../'+(item.dataset.type==='review'?'review-permit':'permit-details')+'/?id='+encodeURIComponent(permit.id);write(()=>{link.textContent=item.dataset.type==='review'?pick('Review permit','مراجعة التصريح'):pick('Open permit','فتح التصريح');link.setAttribute('aria-label',link.textContent+' '+permit.id);});
      const read=document.createElement('button');read.type='button';read.dataset.markRead='';read.dataset.i18nText='supervisor.notifications.mark_as_read';read.textContent='Mark as read';
      footer.append(link,read);content.append(top,text,footer);item.append(icon,content);list.append(item);
    });
    // The safety officer answered the planned hazards of a task: release it, or fix and send it again.
    const tasks = window.SafePermitAssignments;
    if (tasks) {
      try {
        tasks.list().filter(task => ['recommended', 'returned'].includes(tasks.stageOf(task))).forEach(task => {
          const stage = tasks.stageOf(task), note = (task.baseline && task.baseline.recommendation) || {};
          const item = document.createElement('article');item.className = 'notification-item is-unread';
          item.dataset.read = 'false';item.dataset.type = 'review';item.dataset.id = 'task:' + task.id + ':' + stage + ':' + (note.at || '');
          item.dataset.search = [task.title, stage, note.by].join(' ').toLowerCase();
          const icon = document.createElement('div');icon.className = 'notification-item__icon notification-item__icon--warning';icon.textContent = stage === 'returned' ? '!' : 'R';
          const content = document.createElement('div');content.className = 'notification-item__content';
          const top = document.createElement('div');top.className = 'notification-item__top';
          const title = document.createElement('h2');write(() => { title.textContent = stage === 'returned' ? pick('Safety officer returned the planned hazards', 'أعاد موظف السلامة المخاطر المخططة') : pick('Hazards recommended — release the task', 'تمت التوصية بالمخاطر — أطلق المهمة'); });top.append(title);
          if (Number.isFinite(Date.parse(note.at))) { const when = document.createElement('time');when.className = 'notification-item__time';when.dateTime = note.at;showTime(when, note.at);top.append(when); }
          const text = document.createElement('p');text.textContent = [task.title, note.by, note.comment].filter(Boolean).join(' · ');
          const footer = document.createElement('div');footer.className = 'notification-item__footer';
          const link = document.createElement('a');link.href = '../assignments/';write(() => { link.textContent = pick('Open work assignments', 'فتح تكليفات العمل'); });
          const read = document.createElement('button');read.type = 'button';read.dataset.markRead = '';read.dataset.i18nText = 'supervisor.notifications.mark_as_read';read.textContent = 'Mark as read';
          footer.append(link, read);content.append(top, text, footer);item.append(icon, content);list.append(item);
        });
      } catch (_) { /* assignments unreadable: the page reports it elsewhere */ }
    }
  }
  const sidebar = document.getElementById("supervisorSidebar");
  const overlay = document.getElementById("supervisorOverlay");
  const sidebarOpen = document.getElementById("sidebarOpen");
  const sidebarClose = document.getElementById("sidebarClose");

  const filterButtons = document.querySelectorAll("[data-filter]");
  const notificationItems = Array.from(
    document.querySelectorAll(".notification-item")
  );

  const searchInput = document.getElementById("notificationSearch");
  const markAllReadButton = document.getElementById("markAllReadButton");

  const allCount = document.getElementById("allCount");
  const unreadCount = document.getElementById("unreadCount");
  const reviewCount = document.getElementById("reviewCount");
  const activeCount = document.getElementById("activeCount");
  const sidebarUnreadBadge = document.getElementById("sidebarUnreadBadge");
  const visibleCount = document.getElementById("visibleCount");
  const emptyState = document.getElementById("notificationsEmpty");

  let activeFilter = "all";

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

  function updateCounts() {
    const unread = notificationItems.filter(function (item) {
      return item.dataset.read === "false";
    }).length;

    const reviews = notificationItems.filter(function (item) {
      return item.dataset.type === "review";
    }).length;

    const active = notificationItems.filter(function (item) {
      return item.dataset.type === "active";
    }).length;

    allCount.textContent = notificationItems.length;
    unreadCount.textContent = unread;
    reviewCount.textContent = reviews;
    activeCount.textContent = active;

    sidebarUnreadBadge.textContent = unread;
    sidebarUnreadBadge.hidden = unread === 0;
  }

  // One bounded page of notifications is visible at a time; the filter, the search, the counts and Mark all as read cover every notification (client-pager.js).
  const PAGE_SIZE = 50;
  const pager = window.SafePermitPager ? window.SafePermitPager.mount({ host: emptyState.parentElement, after: emptyState, size: PAGE_SIZE, nounEn: "notifications" , onPage: function () { applyFilters(); } }) : null;
  function applyFilters() {
    const searchValue = searchInput.value.trim().toLowerCase();
    let shown = 0;

    notificationItems.forEach(function (item) {
      const matchesSearch =
        item.dataset.search.toLowerCase().includes(searchValue);

      let matchesFilter = true;

      if (activeFilter === "unread") {
        matchesFilter = item.dataset.read === "false";
      } else if (activeFilter !== "all") {
        matchesFilter = item.dataset.type === activeFilter;
      }

      const visible = matchesSearch && matchesFilter;

      item.classList.toggle("is-hidden", !visible);

      if (visible) {
        shown += 1;
      }
    });

    const matched = notificationItems.filter(function (item) { return !item.classList.contains("is-hidden"); });
    if (pager) pager.sync([activeFilter, searchValue].join("|"));
    const slice = pager ? pager.update(matched.length) : { start: 0, end: matched.length };
    matched.forEach(function (item, index) { item.classList.toggle("is-hidden", index < slice.start || index >= slice.end); });

    emptyState.hidden = shown !== 0;

    visibleCount.textContent =
      shown === 1
        ? "1 notification shown"
        : shown > PAGE_SIZE
          ? shown + " notifications match (" + PAGE_SIZE + " per page)"
          : shown + " notifications shown";
  }

  function markAsRead(item) {
    if (item.dataset.read === "true") {
      return;
    }

    item.dataset.read = "true";
    item.classList.remove("is-unread");

    const button = item.querySelector("[data-mark-read]");

    if (button) {
      button.remove();
    }

    updateCounts();
    applyFilters();
  }

  notificationItems.forEach(function (item, index) {
    item.dataset.notificationIndex = actor ? item.dataset.id : index;

    const button = item.querySelector("[data-mark-read]");

    if (button) {
      button.addEventListener("click", function () {
        saveReadState([item]);
      });
    }
  });

  function saveReadState(targets) {
    const readIndexes = notificationItems
      .filter(function (item) {
        return item.dataset.read === "true" || targets.includes(item);
      })
      .map(function (item) {
        return item.dataset.notificationIndex;
      });

    try {
      localStorage.setItem("safePermitSupervisorNotificationReadIndexes", JSON.stringify(readIndexes));
    } catch (_) {
      let feedback=document.getElementById('notificationReadFeedback');
      if(!feedback){feedback=document.createElement('p');feedback.id='notificationReadFeedback';feedback.setAttribute('role','alert');document.getElementById('notificationsList').before(feedback);}
      feedback.textContent=document.documentElement.lang==='ar'?'لم تُحفظ حالة القراءة. أعد المحاولة.':'Read state was not saved. Retry.';
      return;
    }
    document.getElementById('notificationReadFeedback')?.remove();
    targets.forEach(markAsRead);
  }

  function loadReadState() {
    const saved = localStorage.getItem(
      "safePermitSupervisorNotificationReadIndexes"
    );

    if (!saved) {
      return;
    }

    try {
      const readIndexes = JSON.parse(saved);

      notificationItems.forEach(function (item) {
        if (
          readIndexes.includes(item.dataset.notificationIndex)
        ) {
          item.dataset.read = "true";
          item.classList.remove("is-unread");

          const button = item.querySelector("[data-mark-read]");

          if (button) {
            button.remove();
          }
        }
      });
    } catch (error) {
    }
  }

  markAllReadButton.addEventListener("click", function () {
    saveReadState(notificationItems);
  });

  filterButtons.forEach(function (button) {
    button.addEventListener("click", function () {
      filterButtons.forEach(function (item) {
        item.classList.remove("is-active");
      });

      button.classList.add("is-active");
      activeFilter = button.dataset.filter;

      applyFilters();
    });
  });

  searchInput.addEventListener("input", applyFilters);

  loadReadState();
  updateCounts();
  applyFilters();

  /* Notifications Motion System */
  (function () {
    const motionRoot =
      document.querySelector(".notifications-content") ||
      document.querySelector(".safety-notifications-content");

    if (!motionRoot) {
      return;
    }

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const motionList = document.getElementById("notificationsList");
    const motionEmpty = document.getElementById("notificationsEmpty");
    const motionVisibleCount = document.getElementById("visibleCount");
    const motionMarkAll = document.getElementById("markAllReadButton");
    const motionSidebarBadge = document.getElementById("sidebarUnreadBadge");
    const motionFilterButtons = Array.from(document.querySelectorAll("[data-filter]"));
    const motionSearch = document.getElementById("notificationSearch");

    const countElements = [
      document.getElementById("allCount"),
      document.getElementById("unreadCount"),
      document.getElementById("permitCount"),
      document.getElementById("reviewCount"),
      document.getElementById("activeCount"),
      document.getElementById("riskCount")
    ].filter(Boolean);

    function getMotionItems() {
      return Array.from(
        motionList.querySelectorAll(
          ".notification-item, .safety-notification-item"
        )
      );
    }

    function getActiveFilter() {
      const active = document.querySelector("[data-filter].is-active");
      return active ? active.dataset.filter : "all";
    }

    function replayMotion(element, className, duration) {
      if (!element) {
        return;
      }

      element.classList.remove(className);
      void element.offsetWidth;
      element.classList.add(className);

      if (duration) {
        window.setTimeout(function () {
          element.classList.remove(className);
        }, duration);
      }
    }

    function markMotionStructure() {
      motionRoot.setAttribute("data-sp-notifications-live", "");

      const header =
        motionRoot.querySelector(".notifications-header") ||
        motionRoot.querySelector(".safety-notifications-header");

      if (header) {
        header.setAttribute("data-notification-header", "");
      }

      const panel =
        motionRoot.querySelector(".notifications-panel") ||
        motionRoot.querySelector(".safety-notifications-panel");

      if (panel) {
        panel.setAttribute("data-notification-panel", "");
      }

      document
        .querySelectorAll(".notifications-stat, .safety-notifications-stat")
        .forEach(function (stat, index) {
          stat.setAttribute("data-notification-stat", "");
          stat.style.setProperty(
            "--notification-delay",
            (80 + index * 90) + "ms"
          );
        });

      countElements.forEach(function (count) {
        count.setAttribute("data-notification-count", "");
      });

      if (motionSidebarBadge) {
        motionSidebarBadge.setAttribute("data-notification-badge", "");
      }

      if (motionEmpty) {
        motionEmpty.setAttribute("data-notification-empty", "");
      }

      if (motionVisibleCount) {
        motionVisibleCount.setAttribute("data-notification-visible-count", "");
      }
    }

    function prepareItem(item, index) {
      item.setAttribute("data-notification-item", "");
      item.style.setProperty(
        "--notification-delay",
        (300 + Math.min(index, 10) * 72) + "ms"
      );

      const icon = item.querySelector(
        ".notification-item__icon, .safety-notification-item__icon"
      );

      if (icon) {
        icon.setAttribute("data-notification-icon", "");
      }

      const dot = item.querySelector(
        ".notification-item__unread-dot, .safety-notification-item__unread-dot"
      );

      if (dot) {
        dot.setAttribute("data-notification-dot", "");
      }

      if (item.dataset.read === "false" || item.classList.contains("is-unread")) {
        item.classList.add("is-notification-unread");
      } else {
        item.classList.remove("is-notification-unread");
      }

      if (
        (icon && /__icon--danger/.test(icon.className)) ||
        item.dataset.type === "risk" ||
        /\bcritical\b/i.test(item.dataset.search || "")
      ) {
        item.classList.add("is-notification-critical");
      }

      if (
        (item.dataset.id && item.dataset.id.indexOf("dynamic-") === 0) ||
        (item.querySelector(".notification-item__time, .safety-notification-item__time") &&
          item.querySelector(".notification-item__time, .safety-notification-item__time")
            .textContent.trim().toLowerCase() === "new")
      ) {
        item.classList.add("is-notification-new");
      }

      item.querySelectorAll("[data-mark-read]").forEach(function (button) {
        button.setAttribute("data-notification-read-action", "");
      });

      if (!reducedMotion.matches) {
        item.classList.add("is-notification-entering");

        window.setTimeout(function () {
          item.classList.remove("is-notification-entering");
        }, 1150 + Math.min(index, 10) * 72);
      }
    }

    function prepareItems() {
      getMotionItems().forEach(prepareItem);
    }

    function animateInitialCount(element) {
      const raw = element.textContent.trim();

      if (!/^\d+$/.test(raw)) {
        return;
      }

      const target = Number(raw);
      element.dataset.motionCount = String(target);

      if (reducedMotion.matches || target === 0) {
        return;
      }

      element.textContent = "0";
      element.classList.add("is-count-morphing");

      const start = performance.now();
      const duration = Math.min(760, 430 + target * 26);

      function tick(now) {
        const progress = Math.min((now - start) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);

        element.textContent = String(Math.round(target * eased));

        if (progress < 1) {
          requestAnimationFrame(tick);
        } else {
          element.textContent = String(target);

          window.setTimeout(function () {
            element.classList.remove("is-count-morphing");
          }, 180);
        }
      }

      requestAnimationFrame(tick);
    }

    function snapshotCounts() {
      const snapshot = {};

      countElements.forEach(function (element) {
        snapshot[element.id] = Number(element.textContent.trim()) || 0;
      });

      if (motionSidebarBadge) {
        snapshot.sidebarUnreadBadge =
          Number(motionSidebarBadge.textContent.trim()) || 0;
      }

      return snapshot;
    }

    function animateNumberBetween(element, from, to) {
      if (!element || from === to || reducedMotion.matches) {
        if (element) {
          element.textContent = String(to);
          element.dataset.motionCount = String(to);
        }
        return;
      }

      replayMotion(element, "is-count-morphing", 520);

      const start = performance.now();
      const duration = 360;

      function tick(now) {
        const progress = Math.min((now - start) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);

        element.textContent = String(
          Math.round(from + (to - from) * eased)
        );

        if (progress < 1) {
          requestAnimationFrame(tick);
        } else {
          element.textContent = String(to);
          element.dataset.motionCount = String(to);
        }
      }

      requestAnimationFrame(tick);
    }

    function animateCountsAfterChange(before) {
      window.setTimeout(function () {
        countElements.forEach(function (element) {
          const finalValue = Number(element.textContent.trim()) || 0;
          const previous =
            Object.prototype.hasOwnProperty.call(before, element.id)
              ? before[element.id]
              : finalValue;

          animateNumberBetween(element, previous, finalValue);
        });

        if (motionSidebarBadge) {
          const finalBadge =
            Number(motionSidebarBadge.textContent.trim()) || 0;
          const previousBadge =
            Object.prototype.hasOwnProperty.call(before, "sidebarUnreadBadge")
              ? before.sidebarUnreadBadge
              : finalBadge;

          if (finalBadge !== previousBadge) {
            replayMotion(
              motionSidebarBadge,
              "is-badge-updated",
              600
            );
          }
        }
      }, 0);
    }

    function animateReadItem(item, index, filteredOut) {
      if (!item) {
        return;
      }

      item.style.setProperty("--read-delay", (index * 70) + "ms");
      item.classList.add("is-marking-read");
      item.classList.add("is-mark-all-wave");

      if (filteredOut) {
        item.classList.add("is-marking-read-filtered");
      }

      window.setTimeout(function () {
        item.classList.remove("is-notification-unread");
        item.classList.remove("is-marking-read");
        item.classList.remove("is-mark-all-wave");
        item.classList.remove("is-marking-read-filtered");
        item.classList.add("is-read-confirmed");

        window.setTimeout(function () {
          item.classList.remove("is-read-confirmed");
        }, 520);
      }, 720 + index * 70);
    }

    function animateVisibleResults() {
      window.setTimeout(function () {
        const visible = getMotionItems().filter(function (item) {
          return !item.classList.contains("is-hidden");
        });

        visible.forEach(function (item, index) {
          item.style.setProperty(
            "--notification-delay",
            (Math.min(index, 9) * 55) + "ms"
          );

          replayMotion(
            item,
            "is-filter-entering",
            480 + Math.min(index, 9) * 55
          );
        });

        if (motionVisibleCount) {
          replayMotion(
            motionVisibleCount,
            "is-visible-count-updated",
            420
          );
        }

        if (motionEmpty && !motionEmpty.hidden) {
          motionEmpty.classList.remove("is-waiting-empty");
          replayMotion(motionEmpty, "is-empty-live", 560);
        }
      }, 0);
    }

    if (motionList) {
      motionList.addEventListener(
        "click",
        function (event) {
          const button = event.target.closest("[data-mark-read]");

          if (!button) {
            return;
          }

          const item = button.closest(
            ".notification-item, .safety-notification-item"
          );

          if (!item || item.dataset.read === "true") {
            return;
          }

          const before = snapshotCounts();
          const unreadFilter = getActiveFilter() === "unread";
          const unreadBefore =
            before.unreadCount == null ? 0 : before.unreadCount;

          if (unreadFilter && unreadBefore === 1 && motionEmpty) {
            motionEmpty.classList.add("is-waiting-empty");
          }

          animateReadItem(item, 0, unreadFilter);
          animateCountsAfterChange(before);

          window.setTimeout(function () {
            animateVisibleResults();
          }, unreadFilter ? 650 : 80);
        },
        true
      );
    }

    if (motionMarkAll) {
      motionMarkAll.addEventListener(
        "click",
        function () {
          const before = snapshotCounts();
          const unreadItems = getMotionItems().filter(function (item) {
            return item.dataset.read === "false" || item.classList.contains("is-unread");
          });

          if (!unreadItems.length) {
            return;
          }

          const unreadFilter = getActiveFilter() === "unread";

          if (unreadFilter && motionEmpty) {
            motionEmpty.classList.add("is-waiting-empty");
          }

          replayMotion(motionMarkAll, "is-mark-all-active", 760);

          unreadItems.forEach(function (item, index) {
            animateReadItem(item, index, unreadFilter);
          });

          animateCountsAfterChange(before);

          window.setTimeout(function () {
            if (motionEmpty) {
              motionEmpty.classList.remove("is-waiting-empty");
            }

            animateVisibleResults();
          }, 760 + unreadItems.length * 70);
        },
        true
      );
    }

    motionFilterButtons.forEach(function (button) {
      button.addEventListener("click", animateVisibleResults);
    });

    if (motionSearch) {
      motionSearch.addEventListener("input", animateVisibleResults);
    }

    markMotionStructure();
    prepareItems();

    countElements.forEach(function (element, index) {
      window.setTimeout(function () {
        animateInitialCount(element);
      }, reducedMotion.matches ? 0 : 120 + index * 70);
    });
  })();

})();
