/* SafePermit database documentation: every view is generated from window.DB_DATA (database-data.js). */
(function () {
  'use strict';
  var D = window.DB_DATA;
  var SVGNS = 'http://www.w3.org/2000/svg';

  // ---------- data indexes ----------
  var tables = D.tables;
  var byName = {};
  tables.forEach(function (t) { byName[t.name] = t; });
  var rels = D.relationships;
  var outgoing = {}, incoming = {};
  tables.forEach(function (t) { outgoing[t.name] = []; incoming[t.name] = []; });
  rels.forEach(function (r, i) { r.i = i; outgoing[r.from].push(r); incoming[r.to].push(r); });
  var groupLabel = {};
  D.groups.forEach(function (g) { groupLabel[g.id] = g.label; });
  function pkColumns(t) { return t.columns.filter(function (c) { return c.pk; }).map(function (c) { return c.name; }); }
  function pkRowName(t) { var pk = pkColumns(t); return pk.indexOf('id') >= 0 ? 'id' : pk[0]; }
  var sourceLabel = {};
  (D.project.legend || []).forEach(function (l) { sourceLabel[l.id] = l.label; });
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }

  // ---------- small DOM helpers (text is always set with textContent) ----------
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function svg(tag, attrs, text) {
    var e = document.createElementNS(SVGNS, tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function $(sel, root) { return (root || document).querySelector(sel); }

  // ---------- text measuring (canvas, so it works even when the window is hidden) ----------
  var measureCtx = document.createElement('canvas').getContext('2d');
  var bodyFont = getComputedStyle(document.body).fontFamily;
  var monoFont = getComputedStyle(document.documentElement).getPropertyValue('--mono').trim() || 'monospace';
  function measure(text, weight, size, mono) {
    measureCtx.font = (weight || 400) + ' ' + size + 'px ' + (mono ? monoFont : bodyFont);
    return measureCtx.measureText(text).width;
  }

  // ---------- header ----------
  (function header() {
    var p = D.project;
    $('#project-name').textContent = p.name + ' database design';
    $('#project-engine').textContent = p.engine + ' database';
    $('#project-summary').textContent = p.summary;
    $('#project-stores').textContent = p.stores;
    $('#project-source').textContent = p.source;
    document.title = p.name + ' database design';
    var cols = tables.reduce(function (n, t) { return n + t.columns.length; }, 0);
    var legendEl = $('#source-legend');
    (D.project.legend || []).forEach(function (l) {
      var li = el('li');
      li.appendChild(el('span', 'badge src-' + l.id, l.label + ' (' + tables.filter(function (t) { return t.source === l.id; }).length + ')'));
      li.appendChild(document.createTextNode(l.note));
      legendEl.appendChild(li);
    });
    var stats = $('#project-stats');
    [[tables.length, 'tables'], [cols, 'columns'], [rels.length, 'relationships'], [D.groups.length, 'groups']].forEach(function (s) {
      var li = el('li');
      li.appendChild(el('strong', '', String(s[0])));
      li.appendChild(document.createTextNode(' ' + s[1]));
      stats.appendChild(li);
    });
  })();

  // ---------- tabs ----------
  var TAB_IDS = ['er', 'schema', 'tables', 'sql', 'rules'];
  var tabEls = {}, panelEls = {};
  TAB_IDS.forEach(function (id) { tabEls[id] = $('#tab-' + id); panelEls[id] = $('#panel-' + id); });
  var diagrams = {};
  var rendered = {};
  var activeTab = 'er';
  function activateTab(id, moveFocus) {
    if (TAB_IDS.indexOf(id) < 0) id = 'er';
    activeTab = id;
    TAB_IDS.forEach(function (t) {
      var on = t === id;
      tabEls[t].setAttribute('aria-selected', on ? 'true' : 'false');
      tabEls[t].tabIndex = on ? 0 : -1;
      panelEls[t].toggleAttribute('hidden', !on);
    });
    if (moveFocus) tabEls[id].focus();
    if (!rendered[id]) { rendered[id] = true; renderPanel(id); }
    if (diagrams[id] && !diagrams[id].userZoomed) requestAnimationFrame(function () { diagrams[id].fit(); });
  }
  TAB_IDS.forEach(function (id) {
    tabEls[id].addEventListener('click', function () { activateTab(id, false); history.replaceState(null, '', '#' + id); });
  });
  $('.tabs').addEventListener('keydown', function (e) {
    var i = TAB_IDS.indexOf(activeTab), n = TAB_IDS.length, next = -1;
    if (e.key === 'ArrowRight') next = (i + 1) % n;
    else if (e.key === 'ArrowLeft') next = (i - 1 + n) % n;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = n - 1;
    if (next >= 0) { e.preventDefault(); activateTab(TAB_IDS[next], true); history.replaceState(null, '', '#' + TAB_IDS[next]); }
  });

  function renderPanel(id) {
    if (id === 'er' || id === 'schema') diagrams[id] = buildDiagram(id);
    else if (id === 'tables') renderTables();
    else if (id === 'sql') renderSql();
    else if (id === 'rules') renderRules();
  }

  // ---------- selection state shared by both diagrams ----------
  var state = { selected: null, hover: null, hidden: {} };
  D.hubs.forEach(function (h) { state.hidden[h.table] = true; });
  function focusTable() { return state.selected || state.hover; }
  function applyAll() { Object.keys(diagrams).forEach(function (k) { diagrams[k].apply(); }); }
  function select(name) { state.selected = state.selected === name ? null : name; applyAll(); }

  // ---------- diagrams ----------
  function buildDiagram(mode) {
    var panel = panelEls[mode];
    var scroll = $('[data-role=scroll]', panel);
    var info = $('[data-role=info]', panel);
    var legend = $('[data-role=legend]', panel);
    var hubsBox = $('[data-role=hubs]', panel);
    var countEl = $('[data-role=count]', panel);
    var zoomLevel = $('[data-role=zoom-level]', panel);
    var labelsBox = $('[data-role=labels]', panel);

    var isEr = mode === 'er';
    var CFG = isEr ? { gapX: 190, gapY: 26, pad: 28, head: 28, loopRoom: 120 } : { gapX: 210, gapY: 30, pad: 28, head: 30, rowH: 20, loopRoom: 120 };

    // legend
    D.groups.forEach(function (g) {
      var li = el('li', 'group-' + g.id);
      li.appendChild(el('span', 'swatch'));
      li.appendChild(document.createTextNode(g.label));
      legend.appendChild(li);
    });

    // --- sizes ---
    var boxes = {};
    D.layout.forEach(function (names, ci) {
      var colWidth = 0;
      names.forEach(function (n) {
        var t = byName[n], w;
        var titleW = measure(n, 700, 13, false) + 28;
        if (isEr) {
          var keyText = 'key: ' + pkColumns(t).join(' + ');
          w = Math.max(190, titleW, measure(keyText, 400, 11, true) + 28);
        } else {
          var nameW = 0, typeW = 0;
          t.columns.forEach(function (c) {
            nameW = Math.max(nameW, measure(c.name, c.pk ? 700 : 400, 11, true));
            typeW = Math.max(typeW, measure(c.type, 400, 11, true));
          });
          w = Math.max(titleW, 82 + nameW + 22 + typeW + 12);
        }
        boxes[n] = { name: n, table: t, col: ci, w: w };
        colWidth = Math.max(colWidth, w);
      });
      names.forEach(function (n) { boxes[n].w = colWidth; });
    });

    // --- ER box heights grow with the number of line ends on a side, so ends can be spread evenly ---
    function sideOf(r) {
      var f = boxes[r.from].col, t = boxes[r.to].col;
      if (f < t) return { from: 'right', to: 'left' };
      if (f > t) return { from: 'left', to: 'right' };
      return { from: 'right', to: 'right' };
    }
    var sideCount = {};
    rels.forEach(function (r) {
      var s = sideOf(r);
      sideCount[r.from + '|' + s.from] = (sideCount[r.from + '|' + s.from] || 0) + 1;
      sideCount[r.to + '|' + s.to] = (sideCount[r.to + '|' + s.to] || 0) + 1;
    });
    tables.forEach(function (t) {
      var b = boxes[t.name];
      if (isEr) {
        var most = Math.max(sideCount[t.name + '|left'] || 0, sideCount[t.name + '|right'] || 0);
        b.h = Math.max(76, CFG.head + 22 + most * 5);
      } else {
        b.h = CFG.head + t.columns.length * CFG.rowH + 6;
      }
    });

    // --- positions ---
    var x = CFG.pad, tallest = 0;
    D.layout.forEach(function (names, ci) {
      var y = CFG.pad, w = boxes[names[0]].w;
      names.forEach(function (n) { boxes[n].x = x; boxes[n].y = y; y += boxes[n].h + CFG.gapY; });
      tallest = Math.max(tallest, y - CFG.gapY);
      x += w + CFG.gapX;
    });
    var W = x - CFG.gapX + CFG.pad + CFG.loopRoom, H = tallest + CFG.pad;

    // --- line ends ---
    var ends = {}; // "table|side" -> list
    function addEnd(key, item) { (ends[key] = ends[key] || []).push(item); }
    var geo = rels.map(function (r) {
      var s = sideOf(r);
      var g = { r: r, fromSide: s.from, toSide: s.to, loop: boxes[r.from].col === boxes[r.to].col };
      addEnd(r.from + '|' + s.from, { g: g, end: 'from', other: boxes[r.to] });
      addEnd(r.to + '|' + s.to, { g: g, end: 'to', other: boxes[r.from] });
      return g;
    });
    function rowY(box, colName) {
      var idx = box.table.columns.findIndex(function (c) { return c.name === colName; });
      return box.y + CFG.head + idx * CFG.rowH + CFG.rowH / 2;
    }
    Object.keys(ends).forEach(function (key) {
      var list = ends[key], name = key.split('|')[0], box = boxes[name];
      if (isEr) {
        list.sort(function (a, b) { return (a.other.y + a.other.h / 2) - (b.other.y + b.other.h / 2) || a.g.r.i - b.g.r.i; });
        var top = box.y + CFG.head + 8, span = box.h - CFG.head - 16;
        list.forEach(function (it, k) { it.g[it.end + 'Y'] = top + (k + 0.5) * span / list.length; });
      } else {
        // each end sits on its row; several ends on the same row are fanned out a few pixels
        var groups = {};
        list.forEach(function (it) {
          var col = it.end === 'from' ? it.g.r.col : pkRowName(box.table);
          (groups[col] = groups[col] || []).push(it);
        });
        Object.keys(groups).forEach(function (col) {
          var g = groups[col].sort(function (a, b) { return (a.other.y - b.other.y) || (a.g.r.i - b.g.r.i); });
          var base = rowY(box, col), step = Math.min(3, 12 / Math.max(g.length, 1));
          g.forEach(function (it, k) { it.g[it.end + 'Y'] = base + (k - (g.length - 1) / 2) * step; });
        });
      }
    });
    // loops (a table pointing at a table in its own column) go out to the side in separate lanes
    var loops = geo.filter(function (g) { return g.loop; });
    loops.sort(function (a, b) { return Math.abs(a.fromY - a.toY) - Math.abs(b.fromY - b.toY); });
    loops.forEach(function (g, k) { g.lane = k % 8; });

    // --- build the SVG ---
    var svgEl = svg('svg', { xmlns: SVGNS, viewBox: '0 0 ' + W + ' ' + H, width: W, height: H, role: 'group', 'aria-label': isEr ? 'ER diagram' : 'Schema diagram' });
    var linkLayer = svg('g', { 'class': 'links' });
    var boxLayer = svg('g', { 'class': 'boxes' });
    svgEl.appendChild(linkLayer);
    svgEl.appendChild(boxLayer);

    function marker(g, x0, y0, dir, card) {
      var d = '', dots = [];
      function bar(at) { d += 'M' + (x0 + dir * at) + ' ' + (y0 - 6) + 'L' + (x0 + dir * at) + ' ' + (y0 + 6); }
      function foot() { var ax = x0 + dir * 12; d += 'M' + ax + ' ' + y0 + 'L' + x0 + ' ' + (y0 - 6) + 'M' + ax + ' ' + y0 + 'L' + x0 + ' ' + y0 + 'M' + ax + ' ' + y0 + 'L' + x0 + ' ' + (y0 + 6); }
      if (card === 'one') { bar(8); bar(13); }
      else if (card === 'zeroOne') { bar(8); dots.push(16); }
      else if (card === 'many') { foot(); bar(16); }
      else { foot(); dots.push(17); }
      g.appendChild(svg('path', { 'class': 'mk', d: d }));
      dots.forEach(function (at) { g.appendChild(svg('circle', { 'class': 'mk-dot', cx: x0 + dir * at, cy: y0, r: 4 })); });
    }

    var linkEls = geo.map(function (gm) {
      var r = gm.r, a = boxes[r.from], b = boxes[r.to];
      var x1 = gm.fromSide === 'right' ? a.x + a.w : a.x, y1 = gm.fromY;
      var x2 = gm.toSide === 'right' ? b.x + b.w : b.x, y2 = gm.toY;
      var sf = gm.fromSide === 'right' ? 1 : -1, st = gm.toSide === 'right' ? 1 : -1;
      var c1x, c2x;
      if (gm.loop) {
        var run = 34 + gm.lane * 7 + Math.min(60, Math.abs(y2 - y1) * 0.1);
        c1x = x1 + sf * run; c2x = x2 + st * run;
      } else {
        var dx = Math.max(46, Math.abs(x2 - x1) * 0.45);
        c1x = x1 + sf * dx; c2x = x2 + st * dx;
      }
      var g = svg('g', { 'class': 'link', 'data-from': r.from, 'data-to': r.to });
      g.appendChild(svg('path', { 'class': 'line', d: 'M' + x1 + ' ' + y1 + 'C' + c1x + ' ' + y1 + ' ' + c2x + ' ' + y2 + ' ' + x2 + ' ' + y2 }));
      marker(g, x1, y1, sf, r.fromCard);
      marker(g, x2, y2, st, r.toCard);
      if (isEr) {
        var lx = (x1 + 3 * c1x + 3 * c2x + x2) / 8, ly = (y1 + 3 * y1 + 3 * y2 + y2) / 8;
        g.appendChild(svg('text', { 'class': 'label', x: lx, y: ly + 3 }, r.label));
      }
      var title = svg('title', null, r.from + '.' + r.col + ' → ' + r.to + ' (' + r.label + ')');
      g.appendChild(title);
      linkLayer.appendChild(g);
      return g;
    });

    var boxEls = {};
    tables.forEach(function (t) {
      var b = boxes[t.name];
      var g = svg('g', { 'class': 'tbl group-' + t.group + ' src-' + t.source, tabindex: 0, role: 'button', 'data-table': t.name,
        'aria-label': 'Table ' + t.name + ', ' + plural(t.columns.length, 'column', 'columns') + ', ' + groupLabel[t.group] + ', ' + (sourceLabel[t.source] || t.source) + '. Press Enter to highlight its relationships.' });
      g.appendChild(svg('rect', { 'class': 'box', x: b.x, y: b.y, width: b.w, height: b.h, rx: 6 }));
      g.appendChild(svg('path', { 'class': 'head', d: 'M' + b.x + ' ' + (b.y + CFG.head) + 'L' + b.x + ' ' + (b.y + 6) + 'Q' + b.x + ' ' + b.y + ' ' + (b.x + 6) + ' ' + b.y + 'L' + (b.x + b.w - 6) + ' ' + b.y + 'Q' + (b.x + b.w) + ' ' + b.y + ' ' + (b.x + b.w) + ' ' + (b.y + 6) + 'L' + (b.x + b.w) + ' ' + (b.y + CFG.head) + 'Z' }));
      g.appendChild(svg('text', { 'class': 'title', x: b.x + 12, y: b.y + CFG.head / 2 + 4.5 }, t.name));
      if (isEr) {
        g.appendChild(svg('text', { 'class': 'sub', x: b.x + 12, y: b.y + CFG.head + 18 }, plural(t.columns.length, 'column', 'columns') + (t.source === 'proposed-prototype' ? ' · proposed' : '')));
        g.appendChild(svg('text', { 'class': 'key', x: b.x + 12, y: b.y + CFG.head + 36 }, 'key: ' + pkColumns(t).join(' + ')));
      } else {
        t.columns.forEach(function (c, i) {
          var ry = b.y + CFG.head + i * CFG.rowH;
          if (i % 2) g.appendChild(svg('rect', { 'class': 'row-alt', x: b.x + 1, y: ry, width: b.w - 2, height: CFG.rowH }));
          var cx = b.x + 8;
          [['pk', 'PK'], ['fk', 'FK'], ['uq', 'UQ']].forEach(function (chip) {
            if (c[chip[0]]) {
              g.appendChild(svg('rect', { 'class': 'chip-bg ' + chip[0], x: cx, y: ry + 4, width: 21, height: 12, rx: 3 }));
              g.appendChild(svg('text', { 'class': 'chip-text', x: cx + 10.5, y: ry + 13, 'text-anchor': 'middle' }, chip[1]));
              cx += 24;
            }
          });
          g.appendChild(svg('text', { 'class': 'row-name' + (c.pk ? ' is-pk' : '') + (c.origin === 'proposed' ? ' is-proposed' : ''), x: b.x + 82, y: ry + 14 }, c.name + (c.origin === 'proposed' ? ' (new)' : '')));
          g.appendChild(svg('text', { 'class': 'row-type', x: b.x + b.w - 8, y: ry + 14, 'text-anchor': 'end' }, c.type + (c.null ? '?' : '')));
        });
      }
      g.addEventListener('mouseenter', function () { state.hover = t.name; applyAll(); });
      g.addEventListener('mouseleave', function () { state.hover = null; applyAll(); });
      g.addEventListener('click', function (e) { e.stopPropagation(); select(t.name); });
      g.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(t.name); } });
      boxLayer.appendChild(g);
      boxEls[t.name] = g;
    });
    scroll.appendChild(svgEl);
    scroll.addEventListener('click', function () { if (state.selected) { state.selected = null; applyAll(); } });

    // --- hub toggles ---
    var hubInputs = {};
    D.hubs.forEach(function (h) {
      var label = el('label', 'check');
      var input = el('input');
      input.type = 'checkbox';
      input.checked = !!state.hidden[h.table];
      input.addEventListener('change', function () { state.hidden[h.table] = input.checked; applyAll(); });
      label.appendChild(input);
      label.appendChild(document.createTextNode(' ' + h.label));
      hubsBox.appendChild(label);
      hubInputs[h.table] = input;
    });
    if (labelsBox) labelsBox.addEventListener('change', function () { svgEl.classList.toggle('diagram-no-labels', !labelsBox.checked); });

    // --- apply selection / hiding ---
    function describe(name) {
      var out = outgoing[name], inn = incoming[name];
      var to = unique(out.map(function (r) { return r.to; })), from = unique(inn.map(function (r) { return r.from; }));
      function list(a) { return a.length ? a.slice(0, 8).join(', ') + (a.length > 8 ? ' and ' + (a.length - 8) + ' more' : '') : 'nothing'; }
      return name + ' points to ' + list(to) + '. Referenced by ' + list(from) + '.';
    }
    function unique(a) { return a.filter(function (v, i) { return a.indexOf(v) === i; }); }
    function apply() {
      var focus = focusTable();
      var related = {};
      if (focus) {
        related[focus] = true;
        outgoing[focus].forEach(function (r) { related[r.to] = true; });
        incoming[focus].forEach(function (r) { related[r.from] = true; });
      }
      var visible = 0;
      linkEls.forEach(function (g, i) {
        var r = rels[i];
        var touches = !!focus && (r.from === focus || r.to === focus);
        var hiddenByHub = !!(state.hidden[r.to] || state.hidden[r.from]) && !touches && !(state.selected && (r.from === state.selected || r.to === state.selected));
        g.toggleAttribute('hidden', hiddenByHub);
        if (!hiddenByHub && !state.hidden[r.to] && !state.hidden[r.from]) visible++;
        g.classList.toggle('is-on', touches);
        g.classList.toggle('is-dim', !!focus && !touches);
      });
      tables.forEach(function (t) {
        var e = boxEls[t.name];
        e.classList.toggle('is-focus', t.name === focus);
        e.classList.toggle('is-related', !!focus && t.name !== focus && !!related[t.name]);
        e.classList.toggle('is-dim', !!focus && !related[t.name]);
        e.setAttribute('aria-pressed', state.selected === t.name ? 'true' : 'false');
      });
      countEl.textContent = visible + ' of ' + rels.length + ' lines shown';
      info.textContent = '';
      if (focus) {
        info.appendChild(document.createTextNode(describe(focus) + ' '));
        var a = el('a', '', 'Open in Tables');
        a.href = '#table-' + focus;
        info.appendChild(a);
      } else {
        info.textContent = 'Hover or click a table to see how it connects. Click it again, or an empty area, to let go.';
      }
    }

    // --- zoom ---
    var self = { userZoomed: false, scale: 1, apply: apply };
    function setScale(s) {
      self.scale = Math.max(0.08, Math.min(2, s));
      svgEl.setAttribute('width', String(Math.round(W * self.scale)));
      svgEl.setAttribute('height', String(Math.round(H * self.scale)));
      zoomLevel.textContent = Math.round(self.scale * 100) + '%';
    }
    self.fit = function () {
      var cw = scroll.clientWidth - 4, ch = scroll.clientHeight - 4;
      if (cw <= 0 || ch <= 0) return;
      setScale(Math.min(cw / W, ch / H));
      scroll.scrollLeft = 0; scroll.scrollTop = 0;
    };
    function zoomBy(f) { self.userZoomed = true; setScale(self.scale * f); }
    $('[data-role=zoom-in]', panel).addEventListener('click', function () { zoomBy(1.25); });
    $('[data-role=zoom-out]', panel).addEventListener('click', function () { zoomBy(0.8); });
    $('[data-role=fit]', panel).addEventListener('click', function () { self.userZoomed = false; self.fit(); });
    self.natural = { w: W, h: H };
    self.boxes = boxes;
    apply();
    requestAnimationFrame(function () { self.fit(); });
    return self;
  }

  window.addEventListener('resize', function () {
    var d = diagrams[activeTab];
    if (d && !d.userZoomed) d.fit();
  });

  // ---------- Tables tab ----------
  function renderTables() {
    var root = $('#tables-root');
    D.groups.forEach(function (g) {
      var list = tables.filter(function (t) { return t.group === g.id; });
      if (!list.length) return;
      var block = el('section', 'group-block group-' + g.id);
      var h = el('h2', 'group-title');
      h.appendChild(el('span', 'swatch'));
      h.appendChild(document.createTextNode(g.label + ' (' + list.length + ')'));
      block.appendChild(h);
      var cards = el('div', 'cards');
      list.forEach(function (t) {
        var card = el('article', 'card group-' + t.group + ' src-' + t.source);
        card.id = 'table-' + t.name;
        var head = el('div', 'card-head');
        head.appendChild(el('h3', '', t.name));
        head.appendChild(el('p', '', t.desc));
        head.appendChild(el('span', 'badge src-' + t.source, sourceLabel[t.source] || t.source));
        card.appendChild(head);
        card.setAttribute('data-search', (t.name + ' ' + t.desc + ' ' + t.columns.map(function (c) { return c.name; }).join(' ')).toLowerCase());
        var wrap = el('div', 'col-scroll');
        var table = el('table', 'cols');
        var thead = el('thead'), hr = el('tr');
        ['Column', 'Type', 'Keys', 'Default'].forEach(function (c) { hr.appendChild(el('th', '', c)); });
        thead.appendChild(hr); table.appendChild(thead);
        var tb = el('tbody');
        t.columns.forEach(function (c) {
          var tr = el('tr');
          tr.appendChild(el('td', '', c.name));
          tr.setAttribute('data-col', c.name.toLowerCase());
          tr.appendChild(el('td', 't', c.type + (c.null ? ' null' : '')));
          var keys = el('td'), chips = el('div', 'chips');
          [['pk', 'PK'], ['fk', 'FK'], ['uq', 'UQ']].forEach(function (k) { if (c[k[0]]) chips.appendChild(el('span', 'chip ' + k[0], k[1])); });
          if (c.enum) chips.appendChild(el('span', 'chip nl', 'one of ' + c.enum.length));
          if (c.origin === 'proposed') chips.appendChild(el('span', 'chip new', 'new'));
          keys.appendChild(chips); tr.appendChild(keys);
          tr.appendChild(el('td', 'd', c.def !== undefined ? c.def : ''));
          tb.appendChild(tr);
        });
        table.appendChild(tb); wrap.appendChild(table); card.appendChild(wrap);
        var cons = [];
        (t.uniques || []).forEach(function (u) { cons.push('unique (' + u.join(', ') + ')'); });
        t.columns.forEach(function (c) {
          if (c.enum) cons.push(c.name + ' in (' + c.enum.join(', ') + ')');
          if (c.uniqueWhenPresent) cons.push('unique (' + c.name + ') where ' + c.name + ' is not null');
        });
        (t.checks || []).forEach(function (k) { cons.push('check ' + k.name + ': ' + k.expr); });
        (t.indexes || []).forEach(function (ix) { cons.push('index (' + ix.join(', ') + ')'); });
        var consBox = el('div', 'constraints');
        consBox.appendChild(el('strong', '', 'Constraints: '));
        if (!cons.length) consBox.appendChild(document.createTextNode('only keys'));
        else cons.forEach(function (x, i) { if (i) consBox.appendChild(document.createTextNode(' · ')); consBox.appendChild(el('code', '', x)); });
        card.appendChild(consBox);
        var foot = el('div', 'card-foot');
        function linkLine(label, names) {
          var p = el('p');
          p.appendChild(el('strong', '', label + ' '));
          if (!names.length) p.appendChild(el('span', 'none', 'nothing'));
          names.forEach(function (n) { var a = el('a', '', n); a.href = '#table-' + n; p.appendChild(a); });
          foot.appendChild(p);
        }
        linkLine('Points to:', unique(outgoing[t.name].map(function (r) { return r.to; })));
        linkLine('Referenced by:', unique(incoming[t.name].map(function (r) { return r.from; })));
        card.appendChild(foot);
        cards.appendChild(card);
      });
      block.appendChild(cards);
      root.appendChild(block);
    });
    // search: filters cards by table name, description or column name
    var input = $('#table-search'), count = $('#table-search-count');
    function filter() {
      var term = input.value.trim().toLowerCase(), shown = 0;
      root.querySelectorAll('.card').forEach(function (card) {
        var hit = !term || card.getAttribute('data-search').indexOf(term) >= 0;
        card.hidden = !hit;
        if (hit) shown++;
        card.querySelectorAll('tbody tr').forEach(function (tr) { tr.classList.toggle('col-hit', !!term && tr.getAttribute('data-col').indexOf(term) >= 0); });
      });
      root.querySelectorAll('.group-block').forEach(function (b) { b.hidden = !b.querySelector('.card:not([hidden])'); });
      count.textContent = term ? plural(shown, 'table matches', 'tables match') : '';
    }
    input.addEventListener('input', filter);
  }
  function unique(a) { return a.filter(function (v, i) { return a.indexOf(v) === i; }); }

  // ---------- SQL script ----------
  function q(n) { return '[' + n + ']'; }
  function defaultClause(def) {
    if (def === undefined) return '';
    if (/^(N'.*'|-?\d+(\.\d+)?)$/.test(def)) return ' DEFAULT ' + def;
    return ' DEFAULT (' + def + ')';
  }
  function buildSql() {
    // order tables so each comes after the ones it references; a cycle would fall back to ALTER TABLE at the end
    var done = {}, order = [], pending = tables.map(function (t) { return t.name; });
    var guard = 0;
    while (pending.length && guard++ < 1000) {
      var ready = pending.filter(function (n) {
        return outgoing[n].every(function (r) { return r.to === n || done[r.to]; });
      });
      if (!ready.length) ready = [pending[0]];
      ready.forEach(function (n) { done[n] = true; order.push(n); });
      pending = pending.filter(function (n) { return !done[n]; });
    }
    var created = {}, later = [], lines = [];
    var cols = tables.reduce(function (n, t) { return n + t.columns.length; }, 0);
    lines.push('-- ' + D.project.name + ' — ' + D.project.engine + ' schema, generated from database-data.js');
    lines.push('-- ' + tables.length + ' tables, ' + cols + ' columns, ' + rels.length + ' foreign keys. Tables are ordered so each follows the ones it references.');
    lines.push('-- FOR REVIEW AND DOWNLOAD ONLY: this script has not been executed against any database.');
    lines.push('-- Each table is tagged [historical] (in the existing EF database) or [proposed] (added for the backend; the browser prototype already stores that data).');
    lines.push('-- Columns marked /* proposed */ would be ALTER TABLE additions on an existing table. Composite tenant-consistency keys of the historical schema are not repeated.');
    lines.push('');
    order.forEach(function (n) {
      var t = byName[n], pk = pkColumns(t), parts = [];
      t.columns.forEach(function (c) {
        var identity = c.name.toLowerCase() === 'id' && c.pk && pk.length === 1 && /^(tinyint|smallint|int|bigint)$/.test(c.type);
        var s = '    ' + q(c.name) + ' ' + c.type + (identity ? ' IDENTITY(1,1)' : '') + (c.null && !c.pk ? ' NULL' : ' NOT NULL') + (identity ? '' : defaultClause(c.def));
        if (c.origin === 'proposed') s += ' /* proposed */';
        parts.push(s);
      });
      parts.push('    CONSTRAINT ' + q('PK_' + n) + ' PRIMARY KEY (' + pk.map(q).join(', ') + ')');
      t.columns.filter(function (c) { return c.uq && !c.uniqueWhenPresent; }).forEach(function (c) {
        parts.push('    CONSTRAINT ' + q('UQ_' + n + '_' + c.name) + ' UNIQUE (' + q(c.name) + ')');
      });
      (t.uniques || []).forEach(function (u) {
        parts.push('    CONSTRAINT ' + q('UQ_' + n + '_' + u.join('_')) + ' UNIQUE (' + u.map(q).join(', ') + ')');
      });
      t.columns.filter(function (c) { return c.enum; }).forEach(function (c) {
        parts.push('    CONSTRAINT ' + q('CK_' + n + '_' + c.name) + ' CHECK (' + q(c.name) + ' IN (' + c.enum.map(function (v) { return "N'" + v + "'"; }).join(', ') + '))');
      });
      (t.checks || []).forEach(function (k) { parts.push('    CONSTRAINT ' + q(k.name) + ' CHECK (' + k.expr + ')'); });
      outgoing[n].forEach(function (r) {
        var target = byName[r.to], ref = 'REFERENCES ' + q(r.to) + ' (' + q(pkRowName(target)) + ')';
        var name = 'FK_' + n + '_' + r.col + '_' + r.to;
        if (created[r.to] || r.to === n) parts.push('    CONSTRAINT ' + q(name) + ' FOREIGN KEY (' + q(r.col) + ') ' + ref);
        else later.push('ALTER TABLE ' + q(n) + ' ADD CONSTRAINT ' + q(name) + ' FOREIGN KEY (' + q(r.col) + ') ' + ref + ';');
      });
      lines.push('-- ' + n + ' [' + (t.source === 'proposed-prototype' ? 'proposed' : 'historical') + ']');
      lines.push('CREATE TABLE ' + q(n) + ' (');
      lines.push(parts.join(',\n'));
      lines.push(');');
      t.columns.filter(function (c) { return c.uniqueWhenPresent; }).forEach(function (c) {
        var column = q(c.name);
        lines.push('CREATE UNIQUE INDEX ' + q('UQ_' + n + '_' + c.name) + ' ON ' + q(n) +
          ' (' + column + ') WHERE ' + column + ' IS NOT NULL;');
      });
      (t.indexes || []).forEach(function (ix) {
        lines.push('CREATE INDEX ' + q('IX_' + n + '_' + ix.join('_')) + ' ON ' + q(n) + ' (' + ix.map(q).join(', ') + ');');
      });
      lines.push('');
      created[n] = true;
    });
    if (later.length) { lines.push('-- Foreign keys that point forward are added once every table exists.'); lines.push.apply(lines, later); lines.push(''); }
    return lines.join('\n');
  }
  function renderSql() {
    var text = buildSql();
    $('#sql-code').textContent = text;
    $('#sql-hint').textContent = 'Reviewable ' + D.project.engine + ' script generated from the data file. It has NOT been executed against any database: use it for review and download only. It contains primary keys, unique constraints, foreign keys (added after all tables when they point forward), CHECK constraints for enumerated columns and table rules (additions; the historical database has none), defaults and a few indexes. IDENTITY is applied only to an integer single-column key named id.';
    var status = $('#sql-status');
    function say(msg) { status.textContent = msg; }
    $('#sql-copy').addEventListener('click', function () {
      function fallback() {
        var ta = el('textarea'); ta.value = text; ta.className = 'sr-only'; document.body.appendChild(ta); ta.select();
        var ok = false; try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
        ta.remove(); say(ok ? 'Copied to the clipboard.' : 'Copy failed. Select the script and copy it by hand.');
      }
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { say('Copied to the clipboard.'); }, fallback);
      else fallback();
    });
    $('#sql-download').addEventListener('click', function () {
      var blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      var a = el('a'); a.href = URL.createObjectURL(blob); a.download = D.project.name.toLowerCase() + '-schema.sql';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
      say('Downloaded ' + a.download + '.');
    });
  }

  // ---------- Rules tab ----------
  var ENF = [['DATABASE CONSTRAINT', 'enf-db'], ['BACKEND / TRANSACTION', 'enf-backend'], ['APPLICATION WORKFLOW', 'enf-app'], ['HUMAN / PHYSICAL VERIFICATION', 'enf-human']];
  function enfClass(e) { return (ENF.filter(function (x) { return x[0] === e; })[0] || [0, 'enf-app'])[1]; }
  function ruleItem(r) {
    var li = el('li', 'rule');
    li.setAttribute('data-enforce', r.enforce);
    li.appendChild(el('h3', '', r.title));
    var badges = el('div', 'badges');
    badges.appendChild(el('span', 'badge ' + enfClass(r.enforce), r.enforce));
    (r.origin || []).forEach(function (o) { badges.appendChild(el('span', 'badge', o)); });
    li.appendChild(badges);
    li.appendChild(el('p', '', r.text));
    if (r.refs && r.refs.length) li.appendChild(el('p', 'refs', 'Evidence: ' + r.refs.join(', ')));
    if (r.tables.length) {
      var tags = el('div', 'tags');
      r.tables.forEach(function (n) { var a = el('a', '', n); a.href = '#table-' + n; tags.appendChild(a); });
      li.appendChild(tags);
    }
    return li;
  }
  function renderRules() {
    var root = $('#rules-root');
    var sel = $('#rule-filter'), count = $('#rule-count');
    var o = el('option', '', 'All rules'); o.value = ''; sel.appendChild(o);
    ENF.forEach(function (x) { var op = el('option', '', x[0]); op.value = x[0]; sel.appendChild(op); });
    function section(title, intro, rules) {
      root.appendChild(el('h2', 'section-title', title));
      if (intro) root.appendChild(el('p', 'hint', intro));
      var list = el('ul', 'rules-list');
      rules.forEach(function (r) { list.appendChild(ruleItem(r)); });
      root.appendChild(list);
    }
    section('What the schema guarantees', 'Constraints that exist in the historical database (or are added as CHECK constraints in the generated script).', D.rules.filter(function (r) { return r.section === 'schema'; }));
    section('Business rules and who enforces them', 'Each rule says where it is evidenced (browser prototype, historical database, proposal) and who must guarantee it.', D.rules.filter(function (r) { return r.section === 'workflow'; }));
    function applyFilter() {
      var v = sel.value, shown = 0;
      root.querySelectorAll('.rule').forEach(function (li) { var hit = !v || li.getAttribute('data-enforce') === v; li.hidden = !hit; if (hit) shown++; });
      count.textContent = plural(shown, 'rule shown', 'rules shown');
    }
    sel.addEventListener('change', applyFilter); applyFilter();
    root.appendChild(el('h2', 'section-title', 'Stored values and what people see'));
    D.statusMaps.forEach(function (m) {
      var block = el('div', 'map-block');
      block.appendChild(el('h3', '', m.title));
      if (m.origin) { var bs = el('div', 'badges'); m.origin.forEach(function (x) { bs.appendChild(el('span', 'badge', x)); }); block.appendChild(bs); }
      if (m.note) block.appendChild(el('p', 'note', m.note));
      var wrap = el('div', 'col-scroll');
      var table = el('table', 'map'), thead = el('thead'), hr = el('tr');
      m.headings.forEach(function (h) { hr.appendChild(el('th', '', h)); });
      thead.appendChild(hr); table.appendChild(thead);
      var tb = el('tbody');
      m.rows.forEach(function (row) { var tr = el('tr'); row.forEach(function (c) { tr.appendChild(el('td', '', c)); }); tb.appendChild(tr); });
      table.appendChild(tb); wrap.appendChild(table); block.appendChild(wrap); root.appendChild(block);
    });
    [['gap', 'Where the sources disagree', 'Differences found between the browser prototype, the historical database and the proposed contracts. Each one is recorded, not silently resolved.'], ['open', 'Open decisions', 'Questions the repository does not answer.']].forEach(function (g) {
      var items = (D.gaps || []).filter(function (x) { return x.kind === g[0]; });
      if (!items.length) return;
      root.appendChild(el('h2', 'section-title', g[1]));
      root.appendChild(el('p', 'hint', g[2]));
      var ul = el('ul', 'gap-list');
      items.forEach(function (x) { var li = el('li', 'gap-item ' + x.kind); li.appendChild(el('h3', '', x.title)); li.appendChild(el('p', '', x.detail)); ul.appendChild(li); });
      root.appendChild(ul);
    });
  }

  // ---------- routing ----------
  function route() {
    var h = decodeURIComponent(location.hash.replace(/^#/, ''));
    if (h.indexOf('table-') === 0) {
      activateTab('tables', false);
      var target = document.getElementById(h);
      if (target) target.scrollIntoView({ block: 'start' });
    } else if (TAB_IDS.indexOf(h) >= 0) activateTab(h, false);
    else activateTab(activeTab, false);
  }
  window.addEventListener('hashchange', route);
  route();
})();
