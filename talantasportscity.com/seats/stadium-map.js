/**
 * stadium-map.js — Interactive SVG stadium map (squircle/rounded-rectangle shape)
 * Matches the reference image layout: rounded-rectangle bowl with 3 rings.
 * ViewBox: 1500 × 850  (matches reference image aspect ratio)
 */
(function () {
  'use strict';

  /* ── COLORS ───────────────────────────────────────────────────────────────── */
  const C = {
    bg:        '#eef1f6',
    mapbg:     '#e8ecf2',
    pitch:     '#5fa86d',
    pitchAlt:  '#56a066',
    pitchLine: '#ffffff',
    soon:      '#c8ced8',
    soonHov:   '#b4bbc6',
    soldout:   '#3d4857',
    selected:  '#BB0000',
    L1:        '#5b8def',
    L2:        '#3f9e6f',
    L3:        '#c39433',
    gold:      '#c8961a',
    platinum:  '#8b44a8',
    reserved:  '#5a6472',
    dimmed:    '#dde2ea',
  };

  /* ── SECTION DATA ─────────────────────────────────────────────────────────── */
  const SDATA = {};
  function def(id, zone, status) { SDATA[id] = { id, zone, status }; }

  // Level 1
  ['101','102','103','104','106','107','108','109',
   '112','113','114','115','116','117','118',
   '120','121','122','123','124','126','127'].forEach(id => def(id,'L1','available'));
  ['105','110','111','119','125','128'].forEach(id => def(id,'L1','soldout'));

  // Level 2 South (200s)
  for (let i=201;i<=220;i++) def(String(i),'L2','available');

  // Level 2 North (300s) — right side + top
  for (let i=301;i<=325;i++) def(String(i),'L2','available');
  ['348','349','350'].forEach(id => def(id,'L2','available'));

  // Level 3
  ['401','402','404','405','406','407','408','409','410',
   '416','417','418','419','420','421','422','423','424','425','426',
   '427','428','429','430','432','434','435'].forEach(id => def(id,'L3','available'));
  ['403','412','413','414','415','431','433'].forEach(id => def(id,'L3','soldout'));

  // Level 3 extended (326-347) — outer South side
  for (let i=326;i<=347;i++) def(String(i),'L3','available');

  // Gold
  ['GoldF01','GoldF02','GoldF03','GoldF04','GoldF05'].forEach(id => def(id,'gold','available'));

  // Platinum
  def('Platinum','platinum','available');
  def('Platinum2','platinum','available');
  def('Platinum1','platinum','soldout');

  // Reserved / Media
  def('Reserved','reserved','taken');
  def('Media','reserved','taken');

  /* ── SVG GEOMETRY ─────────────────────────────────────────────────────────── */
  const NS = 'http://www.w3.org/2000/svg';
  function el(tag, attrs, parent) {
    const e = document.createElementNS(NS, tag);
    if (attrs) Object.entries(attrs).forEach(([k,v]) => e.setAttribute(k,v));
    if (parent) parent.appendChild(e);
    return e;
  }

  // ViewBox dimensions — reference image is 1509×835, we use a 1700×840 canvas
  // The stadium is asymmetric: South (left) side is wider than North (right)
  // We use a wider viewBox to accommodate the extra left column without clipping
  const VW = 1700, VH = 840;

  // Stadium rings defined as [left, top, right, bottom, corner-radius]
  // Shifted right by 100px to leave room for the extra South column on the left
  const PITCH  = [602, 272, 1098, 568, 20];
  const RING1  = [490, 183, 1210, 657, 46];
  const RING1I = [546, 228, 1154, 612, 34];
  const RING2  = [418, 115, 1282, 725, 60];
  const RING3  = [336,  48, 1364, 792, 76];
  // Extra section band on South (left) side only: 326-347
  // This sits between L2 and L3 on the left side
  // Will be computed after ring destructuring below

  function rrectPath([l,t,r,b,cr]) {
    const rx = Math.min(cr, (r-l)/2), ry = Math.min(cr, (b-t)/2);
    return `M${l+rx},${t} H${r-rx} A${rx},${ry} 0 0 1 ${r},${t+ry} V${b-ry} A${rx},${ry} 0 0 1 ${r-rx},${b} H${l+rx} A${rx},${ry} 0 0 1 ${l},${b-ry} V${t+ry} A${rx},${ry} 0 0 1 ${l+rx},${t} Z`;
  }

  /* ── TILE GENERATION ──────────────────────────────────────────────────────── */
  // Build rectangular section tiles along the straight sides of each ring
  function tilesH(ids, x0, x1, y, h) {
    // Horizontal row of tiles
    const n = ids.length, w = (x1-x0)/n;
    return ids.map((id,i) => ({ id, x:x0+i*w, y, w, h }));
  }
  function tilesV(ids, x, w, y0, y1) {
    // Vertical column of tiles
    const n = ids.length, h = (y1-y0)/n;
    return ids.map((id,i) => ({ id, x, y:y0+i*h, w, h }));
  }

  // Ring dimensions
  const [lp,tp,rp,bp]     = PITCH;
  const [l1,t1,r1,b1]     = RING1;    // L1 outer edge
  const [l1i,t1i,r1i,b1i] = RING1I;   // L1 inner edge (closest to pitch)
  const [l2,t2,r2,b2]     = RING2;
  const [l3,t3,r3,b3]     = RING3;

  const TH1  = l1i - l1;    // L1 ring thickness  = 446 - 390 = 56
  const TH2  = l1  - l2;    // L2 ring thickness  = 390 - 318 = 72
  const TH3  = l2  - l3;    // L3 ring thickness  = 318 - 236 = 82

  // Extra band on South (left) side: 326-347 sections
  const EXTRA_LEFT_W = 82;
  const EXTRA_LEFT_X = l3 - EXTRA_LEFT_W; // = 236 - 82 = 154

  // Corner gaps (blank space at the rounded corners, so tiles don't overlap the curves)
  const G1 = 48, G2 = 66, G3 = 84;

  /* ── LEVEL 1 ──────────────────────────────────────────────────────────────── */
  // Tiles go from l1 (outer edge) inward by TH1.
  // Top (West):  125 126 127 | 101 102 103 104 | 128  — 8 sections
  const L1_TOP = tilesH(
    ['125','126','127','101','102','103','104','128'],
    l1+G1, r1-G1, t1, TH1
  );
  // Right (North): 105 106 107 108 109
  const L1_RIGHT = tilesV(
    ['105','106','107','108','109'],
    r1-TH1, TH1, t1+G1, b1-G1
  );
  // Bottom (East): 119 118 117 116 115 114 113 112 111 110
  const L1_BOT = tilesH(
    ['119','118','117','116','115','114','113','112','111','110'],
    l1+G1, r1-G1, b1-TH1, TH1
  );
  // Left (South): 120 121 122 123 124
  const L1_LEFT = tilesV(
    ['120','121','122','123','124'],
    l1, TH1, t1+G1, b1-G1
  );

  /* ── LEVEL 2 ──────────────────────────────────────────────────────────────── */
  // Top (West): 219 220 | Platinum1 Platinum Platinum2 | 348 349 350 | 301 302 303
  const L2_TOP = tilesH(
    ['219','220','Platinum1','Platinum','Platinum2','348','349','350','301','302','303'],
    l2+G2, r2-G2, t2, TH2
  );
  // Right (North): 304–325 (22 sections)
  const L2_RIGHT = tilesV(
    ['304','305','306','307','308','309','310','311','312','313',
     '314','315','316','317','318','319','320','321','322','323','324','325'],
    r2-TH2, TH2, t2+G2, b2-G2
  );
  // Bottom (East): 211 | GoldF05 GoldF04 GoldF03 GoldF02 GoldF01 | 210
  const L2_BOT = tilesH(
    ['211','GoldF05','GoldF04','GoldF03','GoldF02','GoldF01','210'],
    l2+G2, r2-G2, b2-TH2, TH2
  );
  // Left (South): 201–218 going top to bottom (18 sections)
  const L2_LEFT = tilesV(
    ['218','217','216','215','214','213','212',
     '209','208','207','206','205','204','203','202','201'],
    l2, TH2, t2+G2, b2-G2
  );

  // Extra section band on South side: 326–347 (22 sections)
  // Rendered as a second column to the left of L3_LEFT, sharing the same background
  // Uses EXTRA_LEFT_X which is exactly l3 - EXTRA_LEFT_W (flush against L3)
  const L2_EXTRA_LEFT = tilesV(
    ['347','346','345','344','343','342','341','340','339','338',
     '337','336','335','334','333','332','331','330','329','328','327','326'],
    EXTRA_LEFT_X, EXTRA_LEFT_W-1, t3+G3+4, b3-G3-4
  );

  /* ── LEVEL 3 ──────────────────────────────────────────────────────────────── */
  // Top (West): 432 433 434 435 401 402 403 404
  const L3_TOP = tilesH(
    ['432','433','434','435','401','402','403','404'],
    l3+G3, r3-G3, t3, TH3
  );
  // Right (North): 405 406 407 408 409 410 411 412
  const L3_RIGHT = tilesV(
    ['405','406','407','408','409','410','411','412'],
    r3-TH3, TH3, t3+G3, b3-G3
  );
  // Bottom (East): 413 414 415 416 417 418 419 420 421 422
  const L3_BOT = tilesH(
    ['413','414','415','416','417','418','419','420','421','422'],
    l3+G3, r3-G3, b3-TH3, TH3
  );
  // Left (South): 431 430 429 428 427 426 425 424 423
  const L3_LEFT = tilesV(
    ['431','430','429','428','427','426','425','424','423'],
    l3, TH3, t3+G3, b3-G3
  );

  const ALL_TILES = [
    ...L1_TOP, ...L1_RIGHT, ...L1_BOT, ...L1_LEFT,
    ...L2_TOP, ...L2_RIGHT, ...L2_BOT, ...L2_LEFT, ...L2_EXTRA_LEFT,
    ...L3_TOP, ...L3_RIGHT, ...L3_BOT, ...L3_LEFT,
  ];

  /* ── STATE ────────────────────────────────────────────────────────────────── */
  let activeLevel = null;
  let activeSection = null;

  /* ── ZONE COLOR ───────────────────────────────────────────────────────────── */
  const ZONE_COLOR = {
    L1: C.L1, L2: C.L2, L3: C.L3,
    gold: C.gold, platinum: C.platinum, reserved: C.reserved,
  };
  function tileFill(id) {
    const d = SDATA[id];
    if (!d) return C.soon;
    if (id === activeSection) return C.selected;
    if (d.status === 'soldout') return C.soldout;
    if (d.status === 'taken')   return C.reserved;
    if (activeLevel) {
      const matches = d.zone === activeLevel ||
        (activeLevel === 'L2' && (d.zone === 'gold' || d.zone === 'platinum'));
      return matches ? (ZONE_COLOR[d.zone] || C.L1) : C.dimmed;
    }
    // available: show zone color
    return ZONE_COLOR[d.zone] || C.L1;
  }

  /* ── BUILD SVG ────────────────────────────────────────────────────────────── */
  function buildSVG() {
    const svg = el('svg', {
      viewBox: `0 0 ${VW} ${VH}`,
      style: `width:100%;height:100%;display:block;cursor:grab;background:${C.bg}`,
      id: 'stadium-svg',
    });

    // Defs (hatch pattern for sold-out)
    const defs = el('defs', {}, svg);
    const pat = el('pattern', { id:'hatch', patternUnits:'userSpaceOnUse', width:'6', height:'6', patternTransform:'rotate(45)' }, defs);
    el('line', { x1:'0',y1:'0',x2:'0',y2:'6', stroke:'rgba(255,255,255,0.28)', 'stroke-width':'2.5' }, pat);

    // Ring backgrounds (fill between rings with slightly different greys for depth)
    el('rect', { x:0,y:0,width:VW,height:VH, fill:C.bg }, svg);
    el('path', { d:rrectPath(RING3), fill:'#dee3ec' }, svg);
    el('path', { d:rrectPath(RING2), fill:'#e4e9f0' }, svg);
    el('path', { d:rrectPath(RING1), fill:'#eaecf3' }, svg);
    el('path', { d:rrectPath(RING1I), fill:'#d8dce8' }, svg);

    // Extra South column background (flush connector to L3)
    el('rect', { x:EXTRA_LEFT_X, y:t3+G3, width:EXTRA_LEFT_W+1, height:b3-t3-G3*2, fill:'#dee3ec' }, svg);

    // ── Pitch ──
    const pitchCR = PITCH[4];
    const pitchClipId = 'pc';
    const cp = el('clipPath', { id:pitchClipId }, defs);
    el('path', { d:rrectPath(PITCH) }, cp);

    el('path', { d:rrectPath(PITCH), fill:C.pitch }, svg);

    // Alternating vertical grass stripes
    const stripG = el('g', { 'clip-path':`url(#${pitchClipId})`, 'pointer-events':'none' }, svg);
    const nsw = 6, sw = (rp-lp)/nsw;
    for (let i=0;i<nsw;i+=2) {
      el('rect', { x:lp+i*sw, y:tp, width:sw, height:bp-tp, fill:C.pitchAlt, opacity:'0.5' }, stripG);
    }

    // Pitch lines
    const lineG = el('g', { 'clip-path':`url(#${pitchClipId})`, fill:'none', stroke:C.pitchLine, 'stroke-width':'2', 'pointer-events':'none' }, svg);
    const pcx = (lp+rp)/2, pcy = (tp+bp)/2, pw = rp-lp, ph = bp-tp;
    // Halfway line
    el('line', { x1:pcx, y1:tp, x2:pcx, y2:bp }, lineG);
    // Centre circle & spot
    el('circle', { cx:pcx, cy:pcy, r:'50' }, lineG);
    el('circle', { cx:pcx, cy:pcy, r:'4', fill:C.pitchLine, stroke:'none' }, lineG);
    // Penalty areas (left & right, landscape orientation)
    const paW=92, paH=118;
    el('rect', { x:lp, y:pcy-paH/2, width:paW, height:paH }, lineG);
    el('rect', { x:rp-paW, y:pcy-paH/2, width:paW, height:paH }, lineG);
    // 6-yard boxes
    el('rect', { x:lp, y:pcy-40, width:30, height:80 }, lineG);
    el('rect', { x:rp-30, y:pcy-40, width:30, height:80 }, lineG);
    // Goals
    el('rect', { x:lp-8, y:pcy-26, width:8, height:52, stroke:C.pitchLine }, lineG);
    el('rect', { x:rp, y:pcy-26, width:8, height:52, stroke:C.pitchLine }, lineG);
    // Penalty spots
    el('circle', { cx:lp+66, cy:pcy, r:'3', fill:C.pitchLine, stroke:'none' }, svg);
    el('circle', { cx:rp-66, cy:pcy, r:'3', fill:C.pitchLine, stroke:'none' }, svg);
    // Corner arcs
    ['0','0','1','1'].forEach((_,k) => {
      const cx2 = k<2 ? lp : rp, cy2 = k%2===0 ? tp : bp;
      el('path', {
        d:`M${cx2+(k<2?12:0)},${cy2} A12,12 0 0 ${k<2?1:0} ${cx2},${cy2+(k%2===0?12:0)}`,
      }, lineG);
    });

    // Club crests on pitch (semi-transparent)
    const crestG = el('g', { 'clip-path':`url(#${pitchClipId})`, 'pointer-events':'none', opacity:'0.3' }, svg);
    el('image', { x:pcx-150-36, y:pcy-36, width:72, height:72, href:'/seats/crest-away-360.webp' }, crestG);
    el('image', { x:pcx+150-36, y:pcy-36, width:72, height:72, href:'/seats/crest-home-360.webp' }, crestG);

    // ── Section tiles ──
    const secG = el('g', { id:'sec-group' }, svg);
    ALL_TILES.forEach(tile => {
      const d = SDATA[tile.id];
      if (!d) return;
      const g = el('g', {
        'data-section': tile.id,
        'data-zone': d.zone,
        'data-status': d.status,
        class: 'map-sec',
        style: 'cursor:pointer',
      }, secG);
      el('rect', {
        x:tile.x+0.5, y:tile.y+0.5,
        width:Math.max(tile.w-1,1), height:Math.max(tile.h-1,1),
        fill: tileFill(tile.id),
        rx:'2', ry:'2',
        stroke:'#fff', 'stroke-width':'1',
      }, g);
      if (d.status === 'soldout') {
        el('rect', {
          x:tile.x+0.5, y:tile.y+0.5,
          width:Math.max(tile.w-1,1), height:Math.max(tile.h-1,1),
          rx:'2', fill:'url(#hatch)', stroke:'none', 'pointer-events':'none',
        }, g);
      }
      // Label — only if tile is large enough
      const minDim = Math.min(tile.w, tile.h);
      if (minDim >= 14) {
        const fs = minDim >= 24 ? 10 : minDim >= 18 ? 9 : 7.5;
        const lbl = el('text', {
          x: tile.x + tile.w/2,
          y: tile.y + tile.h/2,
          'text-anchor':'middle',
          'dominant-baseline':'middle',
          'font-size': fs,
          'font-family':'system-ui,-apple-system,sans-serif',
          'font-weight':'600',
          fill: d.status === 'soldout' ? '#8a95a3' : '#374151',
          'pointer-events':'none',
          'user-select':'none',
        }, g);
        const shortLabel = tile.id
          .replace('GoldF','F')
          .replace('Platinum1','PL1')
          .replace('Platinum2','PL2')
          .replace('Platinum','PL')
          .replace('Reserved','Res')
          .replace('Media','Med');
        lbl.textContent = shortLabel;
      }
    });

    // Ring border lines (clean separation between rings)
    [RING1, RING2, RING3].forEach(ring => {
      el('path', { d:rrectPath(ring), fill:'none', stroke:'rgba(255,255,255,0.7)', 'stroke-width':'2', 'pointer-events':'none' }, svg);
    });
    el('path', { d:rrectPath(RING1I), fill:'none', stroke:'rgba(255,255,255,0.5)', 'stroke-width':'1.5', 'pointer-events':'none' }, svg);

    // Compass labels
    [[VW/2,24,'WEST'],[VW/2,VH-14,'EAST'],[26,VH/2,'SOUTH'],[VW-26,VH/2,'NORTH']].forEach(([x,y,t]) => {
      el('text',{x,y,'text-anchor':'middle','dominant-baseline':'middle','font-size':'14','font-weight':'700','font-family':'system-ui,sans-serif',fill:'#374151','pointer-events':'none'},svg).textContent=t;
    });

    return svg;
  }

  /* ── COLOR UPDATE ─────────────────────────────────────────────────────────── */
  function updateColors(animate) {
    document.querySelectorAll('.map-sec rect:first-child').forEach(rect => {
      const id = rect.closest('.map-sec').dataset.section;
      const fill = tileFill(id);
      if (animate && window.anime) {
        anime({ targets:rect, fill, duration:260, easing:'easeOutQuad' });
      } else {
        rect.setAttribute('fill', fill);
      }
    });
  }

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
    if (!d || d.status === 'soldout' || d.status === 'taken') {
      // Flash
      if (window.anime) {
        const r = document.querySelector(`[data-section="${id}"] rect:first-child`);
        if (r) anime({ targets:r, fill:['#5a6472',tileFill(id)], duration:400 });
      }
      return;
    }
    const was = activeSection === id;
    activeSection = was ? null : id;
    updateColors(true);
    if (!was && window.anime) {
      const r = document.querySelector(`[data-section="${id}"] rect:first-child`);
      if (r) anime({ targets:r, opacity:[0.6,1], duration:300, easing:'easeOutBack' });
    }
    // Sync list card highlight
    document.querySelectorAll('.sp_card').forEach(c => {
      const nm = c.querySelector('.sp_cname');
      if (!nm) return;
      const txt = nm.textContent.trim().toLowerCase();
      const matches = txt.includes(id.toLowerCase()) || txt.includes((d.label||id).toLowerCase());
      c.classList.toggle('sel', matches && !was);
      if (matches && !was) c.scrollIntoView({ behavior:'smooth', block:'nearest' });
    });
    showTooltip(id, d);
  }

  /* ── TOOLTIP ──────────────────────────────────────────────────────────────── */
  function showTooltip(id, d) {
    const tip = document.querySelector('.sp_tip');
    if (!tip) return;
    const tiptxt = tip.querySelector('.sp_tiptxt');
    const zl = {L1:'Level 1',L2:'Level 2',L3:'Level 3',gold:'Gold',platinum:'Platinum',reserved:'Reserved'}[d.zone]||d.zone;
    const st = d.status==='soldout'?'Sold out':'Selling soon';
    if (tiptxt) tiptxt.innerHTML = `<b>${id.replace('GoldF','Gold F')}</b><br><span class="mut">${zl} · ${st}</span>`;
    const tile = ALL_TILES.find(t => t.id === id);
    if (tile) {
      const svg = document.getElementById('stadium-svg');
      const wrap = document.getElementById('sp-imgmap');
      if (svg && wrap) {
        const sr = svg.getBoundingClientRect(), wr = wrap.getBoundingClientRect();
        const sx = sr.width/VW, sy = sr.height/VH;
        tip.style.left = ((tile.x+tile.w/2)*sx + sr.left - wr.left) + 'px';
        tip.style.top  = (Math.max(0,(tile.y)*sy + sr.top - wr.top - 65)) + 'px';
      }
    }
    tip.style.opacity = '1';
    clearTimeout(tip._t);
    tip._t = setTimeout(()=>{ tip.style.opacity='0'; }, 3000);
  }

  /* ── HOVER ────────────────────────────────────────────────────────────────── */
  function setupHover(svg) {
    svg.addEventListener('mouseover', e => {
      const g = e.target.closest('.map-sec');
      if (!g || g.dataset.section === activeSection) return;
      const d = SDATA[g.dataset.section];
      if (!d || (d.status !== 'soon' && d.status !== 'available')) return;
      const r = g.querySelector('rect:first-child');
      if (r) r.setAttribute('fill', C.soonHov);
    });
    svg.addEventListener('mouseout', e => {
      const g = e.target.closest('.map-sec');
      if (!g || g.dataset.section === activeSection) return;
      const r = g.querySelector('rect:first-child');
      if (r) r.setAttribute('fill', tileFill(g.dataset.section));
    });
  }

  /* ── ZOOM / PAN ───────────────────────────────────────────────────────────── */
  function setupZoomPan(wrap, svg) {
    let vb = {x:0,y:0,w:VW,h:VH};
    function applyVB() { svg.setAttribute('viewBox',`${vb.x} ${vb.y} ${vb.w} ${vb.h}`); }
    function zoomAt(cx,cy,f) {
      const nw=Math.max(400,Math.min(2800,vb.w*f));
      const nh=nw*(VH/VW);
      vb.x=cx-(cx-vb.x)*(nw/vb.w); vb.y=cy-(cy-vb.y)*(nh/vb.h); vb.w=nw; vb.h=nh; applyVB();
    }
    function resetVB() {
      if (window.anime) {
        const o={...vb};
        anime({targets:o,x:0,y:0,w:VW,h:VH,duration:400,easing:'easeOutQuad',
          update:()=>{vb={...o};applyVB()}});
      } else { vb={x:0,y:0,w:VW,h:VH}; applyVB(); }
    }
    document.querySelector('[aria-label="Zoom in"]')   .addEventListener('click',()=>zoomAt(vb.x+vb.w/2,vb.y+vb.h/2,0.72));
    document.querySelector('[aria-label="Zoom out"]')  .addEventListener('click',()=>zoomAt(vb.x+vb.w/2,vb.y+vb.h/2,1.38));
    document.querySelector('[aria-label="Reset view"]').addEventListener('click',resetVB);
    wrap.addEventListener('wheel',e=>{
      e.preventDefault();
      const r=wrap.getBoundingClientRect();
      zoomAt(((e.clientX-r.left)/r.width)*vb.w+vb.x,((e.clientY-r.top)/r.height)*vb.h+vb.y,e.deltaY<0?0.85:1.18);
    },{passive:false});
    let dr=false,mx0,my0,vbx0,vby0;
    wrap.addEventListener('mousedown',e=>{dr=true;mx0=e.clientX;my0=e.clientY;vbx0=vb.x;vby0=vb.y;svg.style.cursor='grabbing';});
    window.addEventListener('mousemove',e=>{
      if(!dr)return;
      const r=wrap.getBoundingClientRect();
      vb.x=vbx0-((e.clientX-mx0)/r.width)*vb.w;
      vb.y=vby0-((e.clientY-my0)/r.height)*vb.h;
      applyVB();
    });
    window.addEventListener('mouseup',()=>{dr=false;svg.style.cursor='grab';});
    let tx0,ty0,tvbx,tvby;
    wrap.addEventListener('touchstart',e=>{if(e.touches.length===1){tx0=e.touches[0].clientX;ty0=e.touches[0].clientY;tvbx=vb.x;tvby=vb.y;}},{passive:true});
    wrap.addEventListener('touchmove',e=>{
      if(e.touches.length!==1)return; e.preventDefault();
      const r=wrap.getBoundingClientRect();
      vb.x=tvbx-((e.touches[0].clientX-tx0)/r.width)*vb.w;
      vb.y=tvby-((e.touches[0].clientY-ty0)/r.height)*vb.h;
      applyVB();
    },{passive:false});
    svg.addEventListener('click',e=>{
      if(dr)return;
      const g=e.target.closest('.map-sec');
      if(g) onSectionClick(g.dataset.section);
    });
  }

  /* ── LEVEL CHIPS ──────────────────────────────────────────────────────────── */
  function setupChips() {
    document.querySelectorAll('.sp_maptiers .sp_chip').forEach(chip=>{
      chip.addEventListener('click',()=>{
        const lvl = 'L' + chip.textContent.trim().slice(-1);
        const was = chip.getAttribute('aria-pressed') === 'true';
        document.querySelectorAll('.sp_maptiers .sp_chip').forEach(c=>c.setAttribute('aria-pressed','false'));
        activeLevel = was ? null : lvl;
        if (!was) chip.setAttribute('aria-pressed','true');
        updateColors(true);
        filterListings();
      });
    });
  }

  function filterListings() {
    const nameMap = {L1:'Level 1',L2:'Level 2',L3:'Level 3'};
    document.querySelectorAll('.sp_gwrap').forEach(g=>{
      if (!activeLevel) { g.style.display=''; return; }
      const nm = g.querySelector('.sp_cname');
      if (!nm) { g.style.display=''; return; }
      const t = nm.textContent.trim();
      const show = t === (nameMap[activeLevel]||'') ||
        (activeLevel==='L2' && (t==='Gold'||t==='Platinum'||t==='Skyboxes')) ||
        (activeLevel==='L1' && t==='Accessible');
      g.style.display = show ? '' : 'none';
    });
  }

  /* ── LIST SYNC ────────────────────────────────────────────────────────────── */
  function setupList() {
    const list = document.getElementById('sp-listings');
    if (!list) return;
    list.addEventListener('click', e => {
      // Group accordion
      const grp = e.target.closest('.sp_grp');
      if (grp) {
        const wrap = grp.closest('.sp_gwrap');
        const body = wrap && wrap.querySelector('.sp_gbody');
        if (!body) return;
        const exp = grp.getAttribute('aria-expanded') === 'true';
        grp.setAttribute('aria-expanded', !exp);
        if (window.anime) {
          if (!exp) {
            body.style.display=''; body.style.overflow='hidden';
            const h = body.scrollHeight; body.style.height='0';
            anime({targets:body,height:h,duration:220,easing:'easeOutQuad',
              complete:()=>{body.style.height='';body.style.overflow='';}});
          } else {
            anime({targets:body,height:0,duration:180,easing:'easeInQuad',
              complete:()=>{body.style.display='none';body.style.height='';}});
          }
        } else { body.style.display = exp ? 'none' : ''; }
        return;
      }
      // Card click
      const card = e.target.closest('.sp_card');
      if (card) {
        const btn = card.querySelector('.sp_open');
        if (btn && btn.disabled) return;
        const nm = card.querySelector('.sp_cname');
        if (!nm) return;
        const txt = nm.textContent.trim();
        for (const t of ALL_TILES) {
          const d = SDATA[t.id];
          if (!d) continue;
          if (txt.toLowerCase().includes(t.id.toLowerCase())) {
            document.querySelectorAll('.sp_card.sel').forEach(c=>c.classList.remove('sel'));
            onSectionClick(t.id);
            if (activeSection === t.id) card.classList.add('sel');
            break;
          }
        }
      }
    });
  }

  /* ── SECTION THUMBNAILS ───────────────────────────────────────────────────── */
  function updateThumbnails() {
    // Map section numbers to thumbnail images
    // We have: /seats/405-320.webp (stadium seating view)
    //           /brand/stadium/exterior-640.webp (exterior)
    //           /brand/stadium-plate-1440.webp (stadium plate)
    const IMGS = {
      L1:        '/seats/405-320.webp',
      L2:        '/seats/405-320.webp',
      L3:        '/seats/405-320.webp',
      gold:      '/seats/405-320.webp',
      platinum:  '/seats/405-320.webp',
      skybox:    '/brand/stadium/exterior-640.webp',
      accessible:'/seats/405-320.webp',
    };
    document.querySelectorAll('.sp_card .sp_thumb').forEach(thumb => {
      const card = thumb.closest('.sp_card');
      const nm = card && card.querySelector('.sp_cname');
      if (!nm) return;
      const txt = nm.textContent.trim().toLowerCase();
      let zone = 'L1';
      if      (txt.includes('gold'))       zone = 'gold';
      else if (txt.includes('platinum'))   zone = 'platinum';
      else if (txt.includes('skybox'))     zone = 'skybox';
      else if (txt.includes('accessible')) zone = 'accessible';
      else if (txt.match(/\b2\d\d\b/))     zone = 'L2';
      else if (txt.match(/\b[34]\d\d\b/))  zone = 'L3';
      const src = IMGS[zone] || IMGS.L1;
      thumb.style.backgroundImage = `url(${src})`;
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

    // DOM restructure: ctrl-row on mobile
    const mapbox = wrap.closest('.sp_mapbox') || wrap.parentElement;
    const ctrls  = mapbox && mapbox.querySelector('.sp_ctrls');
    const tiers  = mapbox && mapbox.querySelector('.sp_maptiers');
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
        [{c:'#5b8def'},{c:'#BB0000'},{c:'#c8ced8'},{c:'#3d4857',h:true}].forEach(item => {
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
    wrap.style.cursor = 'grab';

    setupHover(svg);
    setupZoomPan(wrap, svg);
    setupChips();
    setupList();
    updateThumbnails();

    // Expand all groups by default
    document.querySelectorAll('.sp_gbody').forEach(b => { b.style.display = ''; });
    updateColors(false);

    // Entrance animation
    if (window.anime) {
      anime({
        targets: '.map-sec rect:first-child',
        opacity: [0, 1], duration: 500,
        delay: anime.stagger(2, { start: 60 }),
        easing: 'easeOutQuad',
      });
    }
  }

  loadAnime(boot);
})();
