/**
 * stadium-map.js — Interactive rounded-rectangle SVG stadium map
 * Neutral grey (light theme) / dark charcoal (dark theme), smooth rounded corners.
 */
(function () {
  'use strict';

  /* ── THEME PALETTES ──────────────────────────────────────────────────────── */
  const LIGHT = {
    bg: '#eef1f6',
    ring3: '#e1e5ed',
    ring2: '#e7ebf2',
    ring1: '#edf0f6',
    ringIn: '#d8dde7',
    pitch: '#72ba80',
    pitchAlt: '#66ae74',
    pitchLine: '#ffffff',
    available: '#c9cfd8',
    availHov: '#b3bcc9',
    soldout: '#4b5563',
    reserved: '#3d4552',
    selected: '#BB0000',
    stroke: '#ffffff',
    ringStroke: 'rgba(255,255,255,0.75)',
    label: '#252b34',
    labelSold: '#e5e7eb',
    labelSel: '#ffffff',
    compass: '#374151',
    hatch: 'rgba(255,255,255,0.28)',
  };

  const DARK = {
    bg: '#0A090C',
    ring3: '#141318',
    ring2: '#111015',
    ring1: '#16151B',
    ringIn: '#1A1820',
    pitch: '#1F4A2C',
    pitchAlt: '#193E24',
    pitchLine: 'rgba(255,255,255,0.88)',
    available: '#242830',
    availHov: '#363C48',
    soldout: '#5B6472',
    reserved: '#3E4552',
    selected: '#BB0000',
    stroke: '#0E0C10',
    ringStroke: 'rgba(255,255,255,0.08)',
    label: '#C4CAD3',
    labelSold: '#F3F4F6',
    labelSel: '#FFFFFF',
    compass: '#A9A2AD',
    hatch: 'rgba(255,255,255,0.22)',
  };

  function isDark() {
    const attr = document.documentElement.getAttribute('data-theme');
    if (attr === 'dark') return true;
    if (attr === 'light') return false;
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }
  function pal() { return isDark() ? DARK : LIGHT; }

  /* ── SECTION DATA ─────────────────────────────────────────────────────────── */
  const SDATA = {};
  function def(id, zone, status) { SDATA[id] = { id, zone, status }; }

  // Level 1 (101–128)
  ['101','102','103','104','106','107','108','109',
   '112','113','114','115','116','117','118',
   '120','121','122','123','124','126','127'].forEach(id => def(id, 'L1', 'available'));
  ['105','110','111','119','125','128'].forEach(id => def(id, 'L1', 'soldout'));

  // Level 2 (201–220)
  for (let i = 201; i <= 220; i++) def(String(i), 'L2', 'available');

  // Skyboxes (301–350)
  for (let i = 301; i <= 350; i++) def(String(i), 'skybox', 'available');

  // Level 3 (401–435)
  ['401','402','404','405','406','407','408','409','410','411',
   '416','417','418','419','420','421','422','423','424','425','426',
   '427','428','429','430','432','434','435'].forEach(id => def(id, 'L3', 'available'));
  ['403','412','413','414','415','431','433'].forEach(id => def(id, 'L3', 'soldout'));

  // Gold
  ['GoldF01','GoldF02','GoldF03','GoldF04','GoldF05'].forEach(id => def(id, 'gold', 'available'));

  // Platinum
  def('Platinum', 'platinum', 'available');
  def('Platinum2', 'platinum', 'available');
  def('Platinum1', 'platinum', 'soldout');

  // Reserved / Media
  def('Reserved', 'reserved', 'taken');
  def('Media', 'reserved', 'taken');

  /* ── SVG GEOMETRY (ROUNDED STADIUM BOWL) ─────────────────────────────────── */
  const NS = 'http://www.w3.org/2000/svg';
  function el(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    if (attrs) Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
    if (parent) parent.appendChild(e);
    return e;
  }

  const VW = 1500, VH = 920;

  // Concentric rounded rects: [left, top, right, bottom, cornerRadius]
  const PITCH  = [466, 304, 1034, 616, 14];
  const RING1I = [420, 260, 1080, 660, 44];
  const RING1  = [346, 194, 1154, 726, 88];
  const RING2I = [338, 186, 1162, 734, 94];
  const RING2  = [274, 128, 1226, 792, 132];
  const RINGSBI= [266, 120, 1234, 800, 138];
  const RINGSB = [234,  92, 1266, 828, 158];
  const RING3I = [226,  84, 1274, 836, 164];
  const RING3  = [126,  28, 1374, 892, 224];

  function rrectPath([l, t, r, b, cr]) {
    const rx = Math.min(cr, (r - l) / 2), ry = Math.min(cr, (b - t) / 2);
    return `M${l + rx},${t} H${r - rx} A${rx},${ry} 0 0 1 ${r},${t + ry} V${b - ry} A${rx},${ry} 0 0 1 ${r - rx},${b} H${l + rx} A${rx},${ry} 0 0 1 ${l},${b - ry} V${t + ry} A${rx},${ry} 0 0 1 ${l + rx},${t} Z`;
  }

  /**
   * Parameterize a rounded rectangle clockwise with p in [0, 8):
   * [0,1] top straight, [1,2] TR corner, [2,3] right straight, [3,4] BR corner,
   * [4,5] bottom straight, [5,6] BL corner, [6,7] left straight, [7,8] TL corner.
   */
  function rrPoint([l, t, r, b, cr], pRaw) {
    const p = ((pRaw % 8) + 8) % 8;
    const seg = Math.floor(p);
    const f = p - seg;
    const rx = Math.min(cr, (r - l) / 2);
    const ry = Math.min(cr, (b - t) / 2);
    const sw = Math.max(0, (r - l) - 2 * rx);
    const sh = Math.max(0, (b - t) - 2 * ry);
    let ang;
    switch (seg) {
      case 0: return [l + rx + f * sw, t];
      case 1: ang = -Math.PI / 2 + f * (Math.PI / 2); return [r - rx + rx * Math.cos(ang), t + ry + ry * Math.sin(ang)];
      case 2: return [r, t + ry + f * sh];
      case 3: ang = f * (Math.PI / 2); return [r - rx + rx * Math.cos(ang), b - ry + ry * Math.sin(ang)];
      case 4: return [r - rx - f * sw, b];
      case 5: ang = Math.PI / 2 + f * (Math.PI / 2); return [l + rx + rx * Math.cos(ang), b - ry + ry * Math.sin(ang)];
      case 6: return [l, b - ry - f * sh];
      default: ang = Math.PI + f * (Math.PI / 2); return [l + rx + rx * Math.cos(ang), t + ry + ry * Math.sin(ang)];
    }
  }

  function sampleArc(rect, p0, p1) {
    const pts = [rrPoint(rect, p0)];
    const steps = Math.max(2, Math.ceil((p1 - p0) * 14));
    for (let i = 1; i < steps; i++) {
      pts.push(rrPoint(rect, p0 + ((p1 - p0) * i) / steps));
    }
    pts.push(rrPoint(rect, p1));
    return pts;
  }

  function ringSlice(id, innerRect, outerRect, p0, p1) {
    const gap = 0.012;
    const a = p0 + gap, b = p1 - gap;
    const outPts = sampleArc(outerRect, a, b);
    const inPts = sampleArc(innerRect, a, b).reverse();
    const all = [...outPts, ...inPts];
    const d = all.map((pt, i) => `${i === 0 ? 'M' : 'L'}${pt[0].toFixed(1)},${pt[1].toFixed(1)}`).join(' ') + ' Z';
    const mid = (a + b) / 2;
    const po = rrPoint(outerRect, mid);
    const pi = rrPoint(innerRect, mid);
    const thickness = Math.hypot(po[0] - pi[0], po[1] - pi[1]);
    const pA = rrPoint(innerRect, a), pB = rrPoint(innerRect, b);
    const span = Math.hypot(pB[0] - pA[0], pB[1] - pA[1]);
    return { id, d, cx: (po[0] + pi[0]) / 2, cy: (po[1] + pi[1]) / 2, minDim: Math.min(thickness, span) };
  }

  function makeBand(ids, innerRect, outerRect, p0, p1, weights) {
    const totalW = weights ? weights.reduce((s, w) => s + w, 0) : ids.length;
    let cur = p0;
    return ids.map((id, i) => {
      const w = weights ? weights[i] : 1;
      const next = cur + ((p1 - p0) * w) / totalW;
      const tile = ringSlice(id, innerRect, outerRect, cur, next);
      cur = next;
      return tile;
    });
  }

  /* ── TILE LAYOUT AROUND ALL 4 ROUNDED RINGS ──────────────────────────────── */
  // Level 1 (innermost): 101–128
  const L1_TILES = [
    ...makeBand(['125'], RING1I, RING1, 7.0, 8.0),
    ...makeBand(['126','127','128','101','102','103','104'], RING1I, RING1, 0.0, 1.0),
    ...makeBand(['105'], RING1I, RING1, 1.0, 2.0),
    ...makeBand(['106','107','108','109'], RING1I, RING1, 2.0, 3.0),
    ...makeBand(['110'], RING1I, RING1, 3.0, 4.0),
    ...makeBand(['111','112','113','114','115','116','117','118'], RING1I, RING1, 4.0, 5.0),
    ...makeBand(['119'], RING1I, RING1, 5.0, 6.0),
    ...makeBand(['120','121','122','123','124'], RING1I, RING1, 6.0, 7.0),
  ];

  // Level 2: 201–220 + Platinum + Gold
  const L2_TILES = [
    ...makeBand(['218'], RING2I, RING2, 7.0, 8.0),
    ...makeBand(['219','220','Platinum1','Platinum','Platinum2','201','202'], RING2I, RING2, 0.0, 1.0, [0.9,0.9,1.25,1.45,1.25,0.9,0.9]),
    ...makeBand(['203'], RING2I, RING2, 1.0, 2.0),
    ...makeBand(['204','205','206','207','208'], RING2I, RING2, 2.0, 3.0),
    ...makeBand(['209'], RING2I, RING2, 3.0, 4.0),
    ...makeBand(['210','GoldF01','GoldF02','GoldF03','GoldF04','GoldF05','211'], RING2I, RING2, 4.0, 5.0),
    ...makeBand(['212'], RING2I, RING2, 5.0, 6.0),
    ...makeBand(['213','214','215','216','217'], RING2I, RING2, 6.0, 7.0),
  ];

  // Skybox ring: 301–350 + Reserved
  const SB_TILES = [
    ...makeBand(['347'], RINGSBI, RINGSB, 7.1, 7.9),
    ...makeBand(['348','349','350','Reserved','301','302','303'], RINGSBI, RINGSB, 0.0, 1.0, [1,1,1,2.2,1,1,1]),
    ...makeBand(['304'], RINGSBI, RINGSB, 1.1, 1.9),
    ...makeBand(['305','306','307','308','309','310','311','312','313','314','315'], RINGSBI, RINGSB, 2.0, 3.0),
    ...makeBand(['316'], RINGSBI, RINGSB, 3.1, 3.9),
    ...makeBand(['317','318','319','320','321','322','323','324','325','326','327','328','329','330','331','332','333'], RINGSBI, RINGSB, 4.0, 5.0),
    ...makeBand(['334'], RINGSBI, RINGSB, 5.1, 5.9),
    ...makeBand(['335','336','337','338','339','340','341','342','343','344','345','346'], RINGSBI, RINGSB, 6.0, 7.0),
  ];

  // Level 3 (outermost): 401–435 + Media
  const L3_TILES = [
    ...makeBand(['432'], RING3I, RING3, 7.0, 8.0),
    ...makeBand(['433','434','435','Media','401','402'], RING3I, RING3, 0.0, 1.0),
    ...makeBand(['403','404'], RING3I, RING3, 1.0, 2.0),
    ...makeBand(['405','406','407','408','409','410','411'], RING3I, RING3, 2.0, 3.0),
    ...makeBand(['412','413'], RING3I, RING3, 3.0, 4.0),
    ...makeBand(['414','415','416','417','418','419','420','421','422'], RING3I, RING3, 4.0, 5.0),
    ...makeBand(['423','424'], RING3I, RING3, 5.0, 6.0),
    ...makeBand(['425','426','427','428','429','430','431'], RING3I, RING3, 6.0, 7.0),
  ];

  const ALL_TILES = [...L1_TILES, ...L2_TILES, ...SB_TILES, ...L3_TILES];

  /* ── STATE ────────────────────────────────────────────────────────────────── */
  let activeLevel = null;
  let activeSection = null;
  let selectedSet = new Set();
  let activeTierFilter = null; // Optional tier object from checkout.js

  function tierForSection(id) {
    const tiers = window._TSC_TIERS;
    if (!Array.isArray(tiers)) return null;
    return tiers.find(t => t.enabled !== false && Array.isArray(t.sections) && t.sections.includes(id)) || null;
  }

  function isSectionUnavailable(id) {
    const d = SDATA[id];
    if (!d || d.status === 'soldout' || d.status === 'taken') return true;
    if (Array.isArray(window._TSC_TIERS) && !tierForSection(id)) return true;
    return false;
  }

  function isSelected(id) {
    return id === activeSection || selectedSet.has(id);
  }

  function tileFill(id) {
    const c = pal();
    const d = SDATA[id];
    if (!d) return c.available;
    if (isSelected(id)) return c.selected;
    if (d.status === 'soldout') return c.soldout;
    if (d.status === 'taken') return c.reserved;
    return c.available;
  }

  function tileOpacity(id) {
    const d = SDATA[id];
    if (!d) return 1;
    if (isSelected(id)) return 1;
    if (activeTierFilter && Array.isArray(activeTierFilter.sections)) {
      return activeTierFilter.sections.includes(id) ? 1 : 0.35;
    }
    if (activeLevel) {
      const matches = d.zone === activeLevel ||
        (activeLevel === 'L2' && (d.zone === 'gold' || d.zone === 'platinum' || d.zone === 'skybox'));
      return matches ? 1 : 0.35;
    }
    return 1;
  }

  /* ── BUILD SVG ────────────────────────────────────────────────────────────── */
  let svgRefs = {};

  function buildSVG() {
    const c = pal();
    const svg = el('svg', {
      viewBox: `0 0 ${VW} ${VH}`,
      style: `width:100%;height:100%;display:block;cursor:grab;background:${c.bg}`,
      id: 'stadium-svg',
    });

    const defs = el('defs', {}, svg);
    const pat = el('pattern', { id: 'hatch', patternUnits: 'userSpaceOnUse', width: '6', height: '6', patternTransform: 'rotate(45)' }, defs);
    const hatchLine = el('line', { x1: '0', y1: '0', x2: '0', y2: '6', stroke: c.hatch, 'stroke-width': '2.5' }, pat);

    const bgRect = el('rect', { x: 0, y: 0, width: VW, height: VH, fill: c.bg }, svg);
    const r3 = el('path', { d: rrectPath(RING3), fill: c.ring3 }, svg);
    const r2 = el('path', { d: rrectPath(RING2), fill: c.ring2 }, svg);
    const r1 = el('path', { d: rrectPath(RING1), fill: c.ring1 }, svg);
    const ri = el('path', { d: rrectPath(RING1I), fill: c.ringIn }, svg);

    // Pitch
    const cp = el('clipPath', { id: 'pc' }, defs);
    el('path', { d: rrectPath(PITCH) }, cp);
    const pitchBg = el('path', { d: rrectPath(PITCH), fill: c.pitch }, svg);

    const [lp, tp, rp, bp] = PITCH;
    const stripG = el('g', { 'clip-path': 'url(#pc)', 'pointer-events': 'none' }, svg);
    const nsw = 6, sw = (rp - lp) / nsw;
    const pitchStrips = [];
    for (let i = 0; i < nsw; i += 2) {
      pitchStrips.push(el('rect', { x: lp + i * sw, y: tp, width: sw, height: bp - tp, fill: c.pitchAlt, opacity: '0.5' }, stripG));
    }

    const lineG = el('g', { 'clip-path': 'url(#pc)', fill: 'none', stroke: c.pitchLine, 'stroke-width': '2', 'pointer-events': 'none' }, svg);
    const pcx = (lp + rp) / 2, pcy = (tp + bp) / 2;
    el('line', { x1: pcx, y1: tp, x2: pcx, y2: bp }, lineG);
    el('circle', { cx: pcx, cy: pcy, r: '50' }, lineG);
    const centerSpot = el('circle', { cx: pcx, cy: pcy, r: '4', fill: c.pitchLine, stroke: 'none' }, lineG);
    const paW = 92, paH = 118;
    el('rect', { x: lp, y: pcy - paH / 2, width: paW, height: paH }, lineG);
    el('rect', { x: rp - paW, y: pcy - paH / 2, width: paW, height: paH }, lineG);
    el('rect', { x: lp, y: pcy - 40, width: 30, height: 80 }, lineG);
    el('rect', { x: rp - 30, y: pcy - 40, width: 30, height: 80 }, lineG);
    el('rect', { x: lp - 8, y: pcy - 26, width: 8, height: 52, stroke: c.pitchLine }, lineG);
    el('rect', { x: rp, y: pcy - 26, width: 8, height: 52, stroke: c.pitchLine }, lineG);
    const penL = el('circle', { cx: lp + 66, cy: pcy, r: '3', fill: c.pitchLine, stroke: 'none' }, svg);
    const penR = el('circle', { cx: rp - 66, cy: pcy, r: '3', fill: c.pitchLine, stroke: 'none' }, svg);

    const crestG = el('g', { 'clip-path': 'url(#pc)', 'pointer-events': 'none', opacity: '0.35' }, svg);
    el('image', { x: pcx - 140 - 36, y: pcy - 36, width: 72, height: 72, href: '/seats/crest-away-360.webp' }, crestG);
    el('image', { x: pcx + 140 - 36, y: pcy - 36, width: 72, height: 72, href: '/seats/crest-home-360.webp' }, crestG);

    // Section tiles
    const secG = el('g', { id: 'sec-group' }, svg);
    ALL_TILES.forEach(tile => {
      const d = SDATA[tile.id];
      if (!d) return;
      const g = el('g', {
        'data-section': tile.id,
        'data-zone': d.zone,
        'data-status': d.status,
        class: 'map-sec',
        style: d.status === 'taken' ? 'cursor:default' : 'cursor:pointer',
      }, secG);
      el('path', {
        d: tile.d,
        class: 'map-tile',
        fill: tileFill(tile.id),
        stroke: c.stroke,
        'stroke-width': '1.2',
        'stroke-linejoin': 'round',
      }, g);
      if (d.status === 'soldout' || d.status === 'taken') {
        el('path', {
          d: tile.d,
          class: 'map-hatch',
          fill: 'url(#hatch)',
          stroke: 'none',
          'pointer-events': 'none',
        }, g);
      }
      if (tile.minDim >= 15) {
        const fs = tile.minDim >= 30 ? 11 : tile.minDim >= 20 ? 9.5 : 7.5;
        const lbl = el('text', {
          x: tile.cx.toFixed(1),
          y: tile.cy.toFixed(1),
          'text-anchor': 'middle',
          'dominant-baseline': 'middle',
          'font-size': fs,
          'font-family': 'system-ui,-apple-system,sans-serif',
          'font-weight': '600',
          fill: d.status === 'soldout' || d.status === 'taken' ? c.labelSold : c.label,
          'pointer-events': 'none',
          'user-select': 'none',
        }, g);
        const shortLabel = tile.id
          .replace('GoldF', 'F')
          .replace('Platinum1', 'PL1')
          .replace('Platinum2', 'PL2')
          .replace('Platinum', 'PL')
          .replace('Reserved', 'Res')
          .replace('Media', '');
        lbl.textContent = shortLabel;
      }
    });

    const ringBorders = [RING1, RING2, RINGSB, RING3].map(ring =>
      el('path', { d: rrectPath(ring), fill: 'none', stroke: c.ringStroke, 'stroke-width': '1.5', 'pointer-events': 'none' }, svg)
    );

    const compassLabels = [[VW / 2, 14, 'WEST'], [VW / 2, VH - 10, 'EAST'], [28, VH / 2, 'SOUTH'], [VW - 28, VH / 2, 'NORTH']].map(([x, y, t]) => {
      const lbl = el('text', {
        x, y, 'text-anchor': 'middle', 'dominant-baseline': 'middle',
        'font-size': '13', 'font-weight': '700', 'font-family': 'system-ui,sans-serif',
        fill: c.compass, 'pointer-events': 'none',
      }, svg);
      lbl.textContent = t;
      return lbl;
    });

    svgRefs = { svg, bgRect, r3, r2, r1, ri, pitchBg, pitchStrips, lineG, centerSpot, penL, penR, hatchLine, ringBorders, compassLabels };
    return svg;
  }

  /* ── COLOR & THEME UPDATE ────────────────────────────────────────────────── */
  function updateColors(animate) {
    const c = pal();
    document.querySelectorAll('.map-sec').forEach(g => {
      const id = g.dataset.section;
      const d = SDATA[id];
      const tile = g.querySelector('.map-tile');
      const txt = g.querySelector('text');
      if (!tile) return;
      const fill = tileFill(id);
      const op = tileOpacity(id);
      tile.setAttribute('stroke', c.stroke);
      if (txt && d) {
        if (isSelected(id)) txt.setAttribute('fill', c.labelSel);
        else if (d.status === 'soldout' || d.status === 'taken') txt.setAttribute('fill', c.labelSold);
        else txt.setAttribute('fill', c.label);
      }
      if (animate && window.anime) {
        anime({ targets: tile, fill, opacity: op, duration: 220, easing: 'easeOutQuad' });
      } else {
        tile.setAttribute('fill', fill);
        tile.setAttribute('opacity', String(op));
      }
    });
  }

  window._updateMapTheme = function () {
    const c = pal();
    if (!svgRefs.svg) return;
    svgRefs.svg.style.background = c.bg;
    svgRefs.bgRect.setAttribute('fill', c.bg);
    svgRefs.r3.setAttribute('fill', c.ring3);
    svgRefs.r2.setAttribute('fill', c.ring2);
    svgRefs.r1.setAttribute('fill', c.ring1);
    svgRefs.ri.setAttribute('fill', c.ringIn);
    svgRefs.pitchBg.setAttribute('fill', c.pitch);
    svgRefs.pitchStrips.forEach(s => s.setAttribute('fill', c.pitchAlt));
    svgRefs.lineG.setAttribute('stroke', c.pitchLine);
    svgRefs.centerSpot.setAttribute('fill', c.pitchLine);
    svgRefs.penL.setAttribute('fill', c.pitchLine);
    svgRefs.penR.setAttribute('fill', c.pitchLine);
    svgRefs.hatchLine.setAttribute('stroke', c.hatch);
    svgRefs.ringBorders.forEach(rb => rb.setAttribute('stroke', c.ringStroke));
    svgRefs.compassLabels.forEach(cl => cl.setAttribute('fill', c.compass));
    const wrap = document.getElementById('sp-imgmap');
    if (wrap) wrap.style.background = c.bg;
    updateColors(false);
  };

  window._setMapTierFilter = function (tier) {
    activeTierFilter = tier || null;
    updateColors(true);
  };

  window._selectMapSection = function (id) {
    activeSection = id || null;
    updateColors(true);
  };

  window._setSelectedSections = function (ids) {
    selectedSet = new Set(Array.isArray(ids) ? ids : []);
    activeSection = null;
    updateColors(true);
  };

  /* ── ANIME LOADER ─────────────────────────────────────────────────────────── */
  function loadAnime(cb) {
    if (window.anime) { cb(); return; }
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/animejs/3.2.2/anime.min.js';
    s.onload = cb; s.onerror = cb;
    document.head.appendChild(s);
  }

  /* ── SECTION CLICK ────────────────────────────────────────────────────────── */
  function onSectionClick(id) {
    const d = SDATA[id];
    if (!d || isSectionUnavailable(id)) {
      showTooltip(id, d);
      return;
    }
    showTooltip(id, d);
    window.dispatchEvent(new CustomEvent('tsc:section-select', { detail: { id } }));
  }

  /* ── TOOLTIP ──────────────────────────────────────────────────────────────── */
  function showTooltip(id, d) {
    const tip = document.querySelector('.sp_tip');
    if (!tip || !d) return;
    const tiptxt = tip.querySelector('.sp_tiptxt');
    const zl = { L1: 'Level 1', L2: 'Level 2', L3: 'Level 3', gold: 'Gold', platinum: 'Platinum', skybox: 'Skybox', reserved: 'Reserved' }[d.zone] || d.zone;
    const tier = tierForSection(id);
    const labelName = d.zone === 'skybox' ? `Skybox ${id}` : (id.startsWith('GoldF') ? id.replace('GoldF', 'Gold F') : (id.startsWith('Platinum') ? id : `Section ${id}`));
    let statusTxt = 'Unavailable';
    if (d.status === 'soldout') statusTxt = 'Sold out';
    else if (d.status === 'taken') statusTxt = 'Reserved';
    else if (tier) statusTxt = `KSh ${Number(tier.price).toLocaleString('en-KE')}`;
    if (tiptxt) tiptxt.innerHTML = `<b>${labelName}</b><br><span class="mut">${zl} · ${statusTxt}</span>`;

    const tile = ALL_TILES.find(t => t.id === id);
    if (tile) {
      const svg = document.getElementById('stadium-svg');
      const wrap = document.getElementById('sp-imgmap');
      if (svg && wrap) {
        const sr = svg.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
        const sx = sr.width / VW, sy = sr.height / VH;
        tip.style.left = (tile.cx * sx + sr.left - wr.left) + 'px';
        tip.style.top = Math.max(8, tile.cy * sy + sr.top - wr.top - 52) + 'px';
      }
    }
    tip.style.opacity = '1';
    clearTimeout(tip._t);
    tip._t = setTimeout(() => { tip.style.opacity = '0'; }, 3000);
  }

  /* ── HOVER ────────────────────────────────────────────────────────────────── */
  function setupHover(svg) {
    svg.addEventListener('mouseover', e => {
      const g = e.target.closest('.map-sec');
      if (!g || isSelected(g.dataset.section)) return;
      const d = SDATA[g.dataset.section];
      if (!d || d.status !== 'available') return;
      const r = g.querySelector('.map-tile');
      if (r) r.setAttribute('fill', pal().availHov);
    });
    svg.addEventListener('mouseout', e => {
      const g = e.target.closest('.map-sec');
      if (!g || isSelected(g.dataset.section)) return;
      const r = g.querySelector('.map-tile');
      if (r) r.setAttribute('fill', tileFill(g.dataset.section));
    });
  }

  /* ── ZOOM / PAN ───────────────────────────────────────────────────────────── */
  function setupZoomPan(wrap, svg) {
    let vb = { x: 0, y: 0, w: VW, h: VH };
    function applyVB() { svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`); }
    function zoomAt(cx, cy, f) {
      const nw = Math.max(360, Math.min(2600, vb.w * f));
      const nh = nw * (VH / VW);
      vb.x = cx - (cx - vb.x) * (nw / vb.w); vb.y = cy - (cy - vb.y) * (nh / vb.h); vb.w = nw; vb.h = nh; applyVB();
    }
    function resetVB() {
      if (window.anime) {
        const o = { ...vb };
        anime({ targets: o, x: 0, y: 0, w: VW, h: VH, duration: 350, easing: 'easeOutQuad', update: () => { vb = { ...o }; applyVB(); } });
      } else { vb = { x: 0, y: 0, w: VW, h: VH }; applyVB(); }
    }
    document.querySelector('[aria-label="Zoom in"]')?.addEventListener('click', () => zoomAt(vb.x + vb.w / 2, vb.y + vb.h / 2, 0.72));
    document.querySelector('[aria-label="Zoom out"]')?.addEventListener('click', () => zoomAt(vb.x + vb.w / 2, vb.y + vb.h / 2, 1.38));
    document.querySelector('[aria-label="Reset view"]')?.addEventListener('click', resetVB);
    wrap.addEventListener('wheel', e => {
      e.preventDefault();
      const r = wrap.getBoundingClientRect();
      zoomAt(((e.clientX - r.left) / r.width) * vb.w + vb.x, ((e.clientY - r.top) / r.height) * vb.h + vb.y, e.deltaY < 0 ? 0.85 : 1.18);
    }, { passive: false });

    let dr = false, moved = false, mx0, my0, vbx0, vby0;
    wrap.addEventListener('mousedown', e => { dr = true; moved = false; mx0 = e.clientX; my0 = e.clientY; vbx0 = vb.x; vby0 = vb.y; svg.style.cursor = 'grabbing'; });
    window.addEventListener('mousemove', e => {
      if (!dr) return;
      if (Math.hypot(e.clientX - mx0, e.clientY - my0) > 4) moved = true;
      const r = wrap.getBoundingClientRect();
      vb.x = vbx0 - ((e.clientX - mx0) / r.width) * vb.w;
      vb.y = vby0 - ((e.clientY - my0) / r.height) * vb.h;
      applyVB();
    });
    window.addEventListener('mouseup', () => { dr = false; svg.style.cursor = 'grab'; });

    let tx0, ty0, tvbx, tvby;
    wrap.addEventListener('touchstart', e => { if (e.touches.length === 1) { tx0 = e.touches[0].clientX; ty0 = e.touches[0].clientY; tvbx = vb.x; tvby = vb.y; } }, { passive: true });
    wrap.addEventListener('touchmove', e => {
      if (e.touches.length !== 1) return;
      e.preventDefault();
      const r = wrap.getBoundingClientRect();
      vb.x = tvbx - ((e.touches[0].clientX - tx0) / r.width) * vb.w;
      vb.y = tvby - ((e.touches[0].clientY - ty0) / r.height) * vb.h;
      applyVB();
    }, { passive: false });

    svg.addEventListener('click', e => {
      if (moved) return;
      const g = e.target.closest('.map-sec');
      if (g) onSectionClick(g.dataset.section);
    });
  }

  /* ── LEVEL CHIPS ──────────────────────────────────────────────────────────── */
  function setupChips() {
    document.querySelectorAll('.sp_maptiers .sp_chip').forEach(chip => {
      chip.addEventListener('click', () => {
        const lvl = 'L' + chip.textContent.trim().slice(-1);
        const was = chip.getAttribute('aria-pressed') === 'true';
        document.querySelectorAll('.sp_maptiers .sp_chip').forEach(c => c.setAttribute('aria-pressed', 'false'));
        activeLevel = was ? null : lvl;
        if (!was) chip.setAttribute('aria-pressed', 'true');
        updateColors(true);
        filterListings();
      });
    });
  }

  function filterListings() {
    const nameMap = { L1: 'Level 1', L2: 'Level 2', L3: 'Level 3' };
    document.querySelectorAll('.sp_gwrap').forEach(g => {
      if (!activeLevel) { g.style.display = ''; return; }
      const nm = g.querySelector('.sp_cname');
      if (!nm) { g.style.display = ''; return; }
      const t = nm.textContent.trim();
      const show = t === (nameMap[activeLevel] || '') ||
        (activeLevel === 'L2' && (t === 'Gold' || t === 'Platinum' || t === 'Skyboxes')) ||
        (activeLevel === 'L1' && t === 'Accessible');
      g.style.display = show ? '' : 'none';
    });
  }

  /* ── LIST SYNC ────────────────────────────────────────────────────────────── */
  function setupList() {
    const list = document.getElementById('sp-listings');
    if (!list) return;
    list.addEventListener('click', e => {
      const grp = e.target.closest('.sp_grp');
      if (grp) {
        const wrap = grp.closest('.sp_gwrap');
        const body = wrap && wrap.querySelector('.sp_gbody');
        if (!body) return;
        const exp = grp.getAttribute('aria-expanded') === 'true';
        grp.setAttribute('aria-expanded', !exp);
        if (window.anime) {
          if (!exp) {
            body.style.display = ''; body.style.overflow = 'hidden';
            const h = body.scrollHeight; body.style.height = '0';
            anime({ targets: body, height: h, duration: 220, easing: 'easeOutQuad', complete: () => { body.style.height = ''; body.style.overflow = ''; } });
          } else {
            anime({ targets: body, height: 0, duration: 180, easing: 'easeInQuad', complete: () => { body.style.display = 'none'; body.style.height = ''; } });
          }
        } else { body.style.display = exp ? 'none' : ''; }
        return;
      }

      const card = e.target.closest('.sp_card');
      if (card) {
        const btn = card.querySelector('.sp_open');
        if (btn && btn.disabled) return;
        const id = card.dataset.section;
        if (id && SDATA[id]) {
          onSectionClick(id);
        }
      }
    });
  }

  /* ── SECTION THUMBNAILS ───────────────────────────────────────────────────── */
  function updateThumbnails() {
    const IMGS = {
      L1: '/seats/405-320.webp', L2: '/seats/405-320.webp', L3: '/seats/405-320.webp',
      gold: '/seats/405-320.webp', platinum: '/seats/405-320.webp',
      skybox: '/brand/stadium/exterior-640.webp', accessible: '/seats/405-320.webp',
    };
    document.querySelectorAll('.sp_card .sp_thumb').forEach(thumb => {
      const card = thumb.closest('.sp_card');
      const nm = card && card.querySelector('.sp_cname');
      if (!nm) return;
      const txt = nm.textContent.trim().toLowerCase();
      let zone = 'L1';
      if (txt.includes('gold')) zone = 'gold';
      else if (txt.includes('platinum')) zone = 'platinum';
      else if (txt.includes('skybox')) zone = 'skybox';
      else if (txt.includes('accessible')) zone = 'accessible';
      else if (txt.match(/\b2\d\d\b/)) zone = 'L2';
      else if (txt.match(/\b[34]\d\d\b/)) zone = 'L3';
      thumb.style.backgroundImage = `url(${IMGS[zone] || IMGS.L1})`;
      thumb.style.backgroundSize = 'cover';
      thumb.style.backgroundPosition = 'center 60%';
      thumb.style.borderRadius = '7px';
    });
  }

  /* ── BOOT ─────────────────────────────────────────────────────────────────── */
  function boot() {
    const wrap = document.getElementById('sp-imgmap');
    if (!wrap) return;
    const oldImg = document.getElementById('sp-mapimg');
    if (oldImg) oldImg.remove();

    const mapbox = wrap.closest('.sp_mapbox') || wrap.parentElement;
    const ctrls = mapbox && mapbox.querySelector('.sp_ctrls');
    const tiers = mapbox && mapbox.querySelector('.sp_maptiers');
    if (ctrls && tiers && mapbox) {
      const row = document.createElement('div');
      row.id = 'map-ctrl-row';
      row.style.cssText = 'display:flex;align-items:center;gap:8px;flex:none;width:100%;min-width:0';
      mapbox.insertBefore(row, wrap);
      row.appendChild(ctrls);
      row.appendChild(tiers);
      if (window.innerWidth <= 880) {
        const mini = document.createElement('div');
        mini.id = 'map-legend-mini';
        [{ c: pal().available }, { c: '#BB0000' }, { c: pal().soldout, h: true }].forEach(item => {
          const sw = document.createElement('span');
          sw.className = 'map-legend-swatch';
          sw.style.background = item.h
            ? `repeating-linear-gradient(135deg,rgba(255,255,255,0.3) 0 1px,transparent 1px 3px),${item.c}`
            : item.c;
          mini.appendChild(sw);
        });
        row.appendChild(mini);
      }
    }

    const svg = buildSVG();
    wrap.appendChild(svg);
    wrap.style.background = pal().bg;
    wrap.style.cursor = 'grab';

    setupHover(svg);
    setupZoomPan(wrap, svg);
    setupChips();
    setupList();
    updateThumbnails();

    document.querySelectorAll('.sp_gbody').forEach(b => { b.style.display = ''; });
    updateColors(false);

    if (window.anime) {
      anime({
        targets: '.map-sec .map-tile',
        opacity: [0, 1], duration: 400,
        delay: anime.stagger(1.5, { start: 40 }),
        easing: 'easeOutQuad',
      });
    }
  }

  loadAnime(boot);
})();
