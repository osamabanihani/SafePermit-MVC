/* SAFETY OFFICER — Risk Landscape. A 5×5 likelihood × severity matrix built from the hazards recorded in
 * each permit's risk assessment (initial and residual). Hazards with a score but no recorded likelihood and
 * severity are listed, never placed. Linked safety controls (LOTO, SIMOPS, Stop-Work, resume requests)
 * come from the integrated safety review of each permit (safety-workflow getReview), joined by permitId only. */
(function (root) {
  "use strict";
  const C = root.SafePermitCockpit;
  if (!C) return;
  const { el, num, tr } = C;
  const viewState = { view: "residual", scope: "live" };
  const BAND_LETTER = { low: "L", medium: "M", high: "H", critical: "C" };
  const BAND_NAME = { low: "Low", medium: "Medium", high: "High", critical: "Critical" };

  function scoped(ctx) {
    const D = ctx.D;
    if (viewState.scope === "pending") return ctx.permits.filter(p => D.stageOf(p) === "safety");
    if (viewState.scope === "all") return ctx.permits;
    return ctx.permits.filter(p => D.LIVE.has(D.stageOf(p)));
  }

  /* Linked controls per permit, from the integrated review (null when the review is unavailable). */
  function controls(ctx, permits) {
    const out = { loto: [], simops: [], stop: [], resume: [], unavailable: [] };
    permits.forEach(function (p) {
      const id = String(p.id);
      const review = ctx.reviews[id];
      if (p.resumeRequest && p.resumeRequest.status === "Pending HSE Review") out.resume.push(p);
      if (!review || !review.counts) { out.unavailable.push(p); return; }
      const c = review.counts;
      if ((c.isolations || 0) + (c.missingIsolation || 0) > 0) out.loto.push(p);
      if ((c.simops || 0) > 0) out.simops.push(p);
      if ((c.stopworks || 0) > 0) out.stop.push(p);
    });
    return out;
  }
  function linkedBadges(ctx, permitId) {
    const review = ctx.reviews[permitId];
    const wrap = el("div", "spr-linked");
    wrap.append(el("span", "spr-linked__title", tr("Linked safety controls")));
    if (!review || !review.counts) { wrap.append(el("span", "spr-linked__na", tr("Integrated safety review unavailable"))); return wrap; }
    const c = review.counts;
    const add = (label, open, text, section) => {
      const b = el("span", "spr-linked__item" + (open ? " is-open" : ""));
      const g = el("span", "", open ? "⊘" : "✓"); g.setAttribute("aria-hidden", "true");
      b.append(g, el("span", "", label));
      if (text != null) b.append(num(text));
      if (open && section) { const a = el("a", "spr-linked__go", tr("Resolve")); a.href = ctx.url("safety/risk-command-center/#" + section); b.append(a); }
      wrap.append(b);
    };
    add(tr("LOTO verification"), (c.isolations || 0) + (c.missingIsolation || 0) > 0, (c.isolations || 0) + (c.missingIsolation || 0), "isolations");
    add(tr("SIMOPS conflicts"), (c.simops || 0) > 0, c.simops || 0, "conflicts");
    add(tr("Stop-work cases"), (c.stopworks || 0) > 0, c.stopworks || 0, "stopworks");
    return wrap;
  }

  function render(host, ctx, opts) {
    const D = ctx.D;
    const permits = scoped(ctx);
    const rows = D.hazardRows(permits);
    const wrap = el("div", "spr" + (opts && opts.first && !ctx.reduced ? " is-intro" : ""));
    // Controls: view and scope (segmented, plain buttons)
    const controlsBar = el("div", "spr-controls");
    const seg = (name, items, current, onPick) => {
      const g = el("div", "spc-seg spc-seg--small");
      g.setAttribute("role", "group");
      g.setAttribute("aria-label", name);
      items.forEach(function (it) {
        const b = el("button", "spc-seg__btn", it[1]);
        b.type = "button";
        b.setAttribute("aria-pressed", String(current === it[0]));
        b.addEventListener("click", () => { onPick(it[0]); host.replaceChildren(); render(host, ctx, {}); ctx.translate(host); });
        g.append(b);
      });
      return g;
    };
    controlsBar.append(
      seg("Matrix view", [["initial", tr("Before controls")], ["residual", tr("After controls")], ["movement", tr("Compare before / after")]], viewState.view, v => { viewState.view = v; }),
      seg("Permits in scope", [["live", tr("Open workflow permits")], ["pending", tr("Awaiting Safety Review")], ["all", tr("All stored permits")]], viewState.scope, v => { viewState.scope = v; })
    );
    const guidance = el("div", "spr-guidance");
    guidance.append(el("p", "spr-view-help", viewState.view === "movement"
      ? tr("Compare each hazard before and after controls. Lower scores do not verify that controls are in place.")
      : viewState.view === "initial"
        ? tr("Before controls: numbers inside the cells count hazards, not risk scores. Select a cell to inspect its hazards.")
        : tr("After controls: numbers inside the cells count hazards, not risk scores. Select a cell to inspect its hazards.")));
    const help = el("details", "spr-help");
    help.append(el("summary", "", tr("How to read this assessment")),
      el("p", "", tr("Likelihood runs from 1 to 5 vertically. Severity runs from 1 to 5 horizontally. Risk score = likelihood × severity.")),
      el("p", "", tr("Low: 1–4. Medium: 5–9. High: 10–16. Critical: 17–25. A permit requires every residual score to be below 10 and lower than its initial score, plus all other approval checks.")),
      el("p", "", tr("Open workflow includes permits under review, returned, approved, active or stopped. All stored also includes closed and rejected permits.")));
    guidance.append(help);
    wrap.append(controlsBar, guidance);
    if (!rows.length) {
      const box = el("div", "spc-emptystate");
      box.append(el("p", "spc-emptystate__title", tr("No hazards recorded for permits in this scope.")),
        el("p", "spc-emptystate__text", tr("Hazards appear on the matrix once a permit's risk assessment records likelihood and severity.")));
      wrap.append(box);
    } else wrap.append(viewState.view === "movement" ? comparisonFigure(ctx, rows) : matrixFigure(ctx, rows));
    wrap.append(controlsRibbon(ctx, permits));
    host.append(wrap);
    if (opts && opts.first && !ctx.reduced) requestAnimationFrame(() => requestAnimationFrame(() => wrap.classList.remove("is-intro")));
  }

  function matrixFigure(ctx, rows) {
    const D = ctx.D;
    const view = viewState.view === "movement" ? "residual" : viewState.view;
    const m = D.matrix(rows, view);
    const fig = el("figure", "spr-figure");
    const grid = el("div", "spr-grid");
    grid.setAttribute("role", "grid");
    grid.setAttribute("aria-label", "Likelihood by severity");
    // Rows: likelihood 5 (top) → 1; columns: severity 1 → 5.
    for (let L = 5; L >= 1; L--) {
      const row = el("div", "spr-row");
      row.setAttribute("role", "row");
      const yl = el("span", "spr-axis spr-axis--y", String(L));
      yl.setAttribute("aria-hidden", "true");
      row.append(yl);
      for (let S = 1; S <= 5; S++) {
        const list = m.cells[L + "-" + S] || [];
        const score = L * S, band = D.band(score);
        const cell = el("button", "spr-cell spr-cell--" + band);
        cell.type = "button";
        cell.setAttribute("role", "gridcell");
        cell.dataset.spcSelect = "cell:" + view + ":" + L + "-" + S;
        cell.style.setProperty("--i", (5 - L) * 5 + (S - 1));
        if (!list.length) cell.dataset.empty = "true";
        if (view === "residual" && score >= 10 && list.length) cell.dataset.blocks = "true";
        cell.setAttribute("aria-label", C.tv("Likelihood") + " " + L + " · " + C.tv("Severity") + " " + S + " · " + score + " " + C.tv(BAND_NAME[band]) + " · " + C.tv("Hazards") + ": " + list.length);
        cell.setAttribute("data-spc-tip", "L" + L + " × S" + S + " = " + score + " · " + C.tv(BAND_NAME[band]) + " · " + C.tv("Hazards") + ": " + list.length);
        const letter = el("span", "spr-cell__band", BAND_LETTER[band]);
        letter.setAttribute("aria-hidden", "true");
        cell.append(letter);
        if (list.length) cell.append(num(list.length, "spr-cell__n"));
        row.append(cell);
      }
      grid.append(row);
    }
    const xa = el("div", "spr-row spr-row--axis");
    xa.setAttribute("aria-hidden", "true");
    xa.append(el("span", "spr-axis"));
    for (let S = 1; S <= 5; S++) xa.append(el("span", "spr-axis spr-axis--x", String(S)));
    grid.append(xa);
    const wrapGrid = el("div", "spr-gridwrap");
    wrapGrid.append(el("span", "spr-axislabel spr-axislabel--y", tr("Likelihood")), grid, el("span", "spr-axislabel spr-axislabel--x", tr("Severity")));
    fig.append(wrapGrid);
    // Legend and honesty notes
    const cap = el("figcaption", "spr-legend");
    ["low", "medium", "high", "critical"].forEach(function (b) {
      const k = el("span", "spr-key spr-key--" + b);
      k.append(el("i", "", BAND_LETTER[b]), el("span", "", BAND_NAME[b]));
      cap.append(k);
    });
    const blocking = rows.filter(r => r.blocksApproval);
    if (blocking.length) {
      const b = el("button", "spr-flag");
      b.type = "button";
      b.dataset.spcSelect = "blocking";
      const g = el("span", "", "⊘"); g.setAttribute("aria-hidden", "true");
      b.append(g, num(blocking.length), el("span", "", tr("hazards do not meet the risk approval rules")));
      cap.append(b);
    }
    if (m.unplaced.length) {
      const b = el("button", "spr-flag spr-flag--quiet");
      b.type = "button";
      b.dataset.spcSelect = "unplaced:" + view;
      b.append(num(m.unplaced.length), el("span", "", tr("hazards missing matrix coordinates")));
      b.setAttribute("data-spc-tip", "No likelihood and severity recorded, so these cannot be placed on the matrix.");
      cap.append(b);
    }
    fig.append(cap, el("p", "spr-matrix-note", tr("The number in a cell is a hazard count. Select it to see the hazard descriptions and permit IDs.")));
    ctx.roving(grid, ".spr-cell", { columns: 5 });
    return fig;
  }

  function comparisonFigure(ctx, rows) {
    const fig = el("figure", "spr-figure spr-comparison");
    const table = el("table", "spr-compare-table");
    table.append(el("caption", "", tr("Recorded risk before and after controls")));
    const thead = el("thead"), head = el("tr");
    [tr("Hazard / permit"), tr("Before controls"), tr("After controls")].forEach(label => { const th = el("th", "", label); th.scope = "col"; head.append(th); });
    thead.append(head); table.append(thead);
    const body = el("tbody");
    rows.forEach((row, index) => {
      const line = el("tr"), name = el("th"); name.scope = "row";
      const inspect = el("button", "spr-compare-inspect"); inspect.type = "button"; inspect.dataset.spcSelect = "hazard:" + index;
      inspect.append(C.data("span", "", row.hazard), C.data("small", "", row.permitId)); name.append(inspect); line.append(name);
      [row.initial, row.residual].forEach(value => {
        const cell = el("td"); cell.append(num(value.score == null ? "—" : value.score));
        cell.append(el("span", "spr-compare-band", value.band ? BAND_NAME[value.band] : tr("Not assessed")));
        line.append(cell);
      });
      body.append(line);
    });
    table.append(body); fig.append(table, el("figcaption", "spr-matrix-note", tr("Select a hazard to inspect its controls and permit. These are recorded assessments, not approval decisions.")));
    return fig;
  }

  function controlsRibbon(ctx, permits) {
    const c = controls(ctx, permits);
    const ribbon = el("div", "spr-ribbon");
    ribbon.setAttribute("role", "group");
    ribbon.setAttribute("aria-label", "Linked safety controls");
    const head = el("p", "spr-ribbon__head");
    head.append(el("span", "", tr("Safety checks needing attention")), el("span", "spr-ribbon__hint", tr("Counts are permits, not individual findings. Select a check to see affected permits.")));
    ribbon.append(head);
    const item = (key, label, list, glyph) => {
      const b = el("button", "spr-gauge" + (list.length ? " is-open" : ""));
      b.type = "button";
      b.dataset.spcSelect = "ctl:" + key;
      const g = el("span", "spr-gauge__glyph", list.length ? glyph : "✓");
      g.setAttribute("aria-hidden", "true");
      b.append(g, num(list.length, "spr-gauge__n"), el("span", "spr-gauge__label", label));
      ribbon.append(b);
    };
    item("loto", tr("Energy isolation (LOTO)"), c.loto, "⊘");
    item("simops", tr("Concurrent-work conflicts (SIMOPS)"), c.simops, "⊘");
    item("stop", tr("Open Stop-Work cases"), c.stop, "⊘");
    item("resume", tr("Pending resume requests"), c.resume, "◷");
    if (c.unavailable.length) {
      const n = el("p", "spr-ribbon__na");
      n.append(num(c.unavailable.length), el("span", "", tr("permits without an available safety review")));
      ribbon.append(n);
    }
    ctx.roving(ribbon, ".spr-gauge");
    return ribbon;
  }

  function hazardItem(ctx, row) {
    const li = el("li", "spc-item spc-item--hazard");
    li.dataset.kind = row.blocksApproval ? "blocked" : "info";
    const head = el("div", "spc-item__head");
    head.append(C.data("strong", "spc-item__title", row.hazard));
    li.append(head);
    const meta = el("div", "spc-item__meta");
    const id = C.data("a", "spc-item__id", row.permitId);
    id.href = ctx.href(row.permitId, row.status);
    meta.append(id, el("span", "spc-item__status", row.status));
    li.append(meta);
    const scores = el("p", "spr-scores");
    const s = (label, v) => {
      const span = el("span", "spr-score spr-score--" + (v.band || "none"));
      span.append(el("span", "", label), num(v.score == null ? "—" : v.score));
      if (v.band) span.append(el("i", "", BAND_LETTER[v.band]));
      if (v.placed) span.append(C.data("small", "", "L" + v.likelihood + "×S" + v.severity));
      return span;
    };
    scores.append(s(tr("Before controls"), row.initial), el("span", "spr-scores__arrow", "→"), s(tr("After controls"), row.residual));
    li.append(scores);
    if (row.blocksApproval) li.append(C.mark("blocked", tr("Risk approval rules not met")));
    if (row.controls) { const p = el("p", "spr-controls-text"); p.append(el("span", "", tr("Controls")), C.data("span", "", row.controls)); li.append(p); }
    li.append(linkedBadges(ctx, row.permitId));
    return li;
  }

  function resolve(key, ctx) {
    const D = ctx.D;
    const permits = scoped(ctx);
    const rows = D.hazardRows(permits);
    if (key.indexOf("hazard:") === 0) {
      const row = rows[Number(key.slice(7))];
      return row ? {title:tr("Selected hazard"), note:tr("Check the recorded assessment and controls before making a review decision."), hazards:[row]} : null;
    }
    if (key.indexOf("cell:") === 0) {
      const parts = key.split(":"), view = parts[1], LS = parts[2].split("-").map(Number);
      const list = rows.filter(r => r[view].placed && r[view].likelihood === LS[0] && r[view].severity === LS[1]);
      const score = LS[0] * LS[1];
      return { title: [el("span", "", view === "initial" ? tr("Initial") : tr("Residual")), " · ", C.data("span", "", "L" + LS[0] + " × S" + LS[1] + " = " + score)], note: tr("Hazards recorded at this likelihood and severity, with the safety controls linked to their permit."), hazards: list, empty: tr("No hazard is recorded in this cell.") };
    }
    if (key.indexOf("unplaced:") === 0) {
      const view = key.split(":")[1];
      return { title: tr("Hazards missing matrix coordinates"), note: tr("These hazards have a score but no recorded likelihood and severity, so they are not placed on the matrix."), hazards: rows.filter(r => !r[view].placed) };
    }
    if (key === "blocking") return { title: tr("Risk approval rules not met"), note: tr("SafePermit approves a permit only when every residual score is below 10 and below its initial score."), hazards: rows.filter(r => r.blocksApproval) };
    if (key.indexOf("ctl:") === 0) {
      const c = controls(ctx, permits), k = key.slice(4);
      const meta = {
        loto: [tr("Energy isolation (LOTO)"), tr("Permits with unverified or missing LOTO isolations."), "safety/risk-command-center/#isolations", tr("Open Digital LOTO")],
        simops: [tr("Concurrent-work conflicts (SIMOPS)"), tr("Permits with an unresolved simultaneous-operations conflict."), "safety/risk-command-center/#conflicts", tr("Open SIMOPS conflicts")],
        stop: [tr("Open Stop-Work cases"), tr("Permits with an open stop-work case."), "safety/risk-command-center/#stopworks", tr("Open the Stop-Work center")],
        resume: [tr("Pending resume requests"), tr("Stopped permits waiting for your resume decision."), "safety/controlled-resume/", tr("Open controlled resume")]
      }[k];
      return meta ? { title: meta[0], note: meta[1], permits: c[k] || [], links: [{ label: meta[3], route: meta[2] }] } : null;
    }
    return null;
  }

  function highlight(host, key) {
    host.querySelectorAll("[data-spc-select]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.spcSelect === key)));
  }

  function motion(ctx) {
    const D = ctx.D;
    const live = ctx.all.filter(p => D.LIVE.has(D.stageOf(p)));
    const rows = D.hazardRows(live);
    const pending = ctx.all.filter(p => D.stageOf(p) === "safety").length;
    const facts = [{ value: pending, label: tr("pending safety review"), glyph: "◷" }];
    const hi = rows.filter(r => r.residual.band === "high" || r.residual.band === "critical").length;
    facts.push({ value: hi, label: tr("hazards at High or Critical residual risk"), glyph: hi ? "▲" : "✓", tone: hi ? "warn" : "ok" });
    const c = controls(ctx, live);
    const open = new Set([...c.loto, ...c.simops, ...c.stop].map(p => String(p.id))).size;
    facts.push({ value: open, label: tr("live permits with open LOTO, SIMOPS or stop-work"), glyph: open ? "⊘" : "✓", tone: open ? "warn" : "ok" });
    return facts;
  }

  function table(ctx) {
    const rows = ctx.D.hazardRows(scoped(ctx));
    const fmt = v => (v.score == null ? "" : v.score + (v.band ? " " + BAND_NAME[v.band] : "") + (v.placed ? " (L" + v.likelihood + "×S" + v.severity + ")" : ""));
    return {
      caption: tr("Hazards in scope"),
      columns: [
        { label: tr("Permit"), value: r => r.permitId, data: true, link: r => ctx.href(r.permitId, r.status) },
        { label: tr("Hazard"), value: r => r.hazard, data: true },
        { label: tr("Status"), value: r => r.status },
        { label: tr("Before controls"), value: r => fmt(r.initial), data: true },
        { label: tr("After controls"), value: r => fmt(r.residual), data: true },
        { label: tr("Blocks approval"), value: r => (r.blocksApproval ? tr("Yes") : tr("No")) },
        { label: tr("Controls"), value: r => r.controls, data: true }
      ],
      rows
    };
  }

  C.register("safety", {
    code: "SO · 03", title: tr("Risk assessment overview"),
    subtitle: tr("Check the risk remaining after controls, inspect any blockers, then open the permit for your decision."),
    render, resolve, highlight, motion, table, hazardItem
  });
})(typeof window !== "undefined" ? window : globalThis);
