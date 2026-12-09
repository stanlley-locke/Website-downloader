/**
 * Talanta Sports City — Ticket Checkout Flow
 * Handles: price selection, checkout modal, payment pending, payment success
 */
(function () {
  'use strict';

  /* ── CONFIGURATION ──────────────────────────────────────────────────────── */
  // Worker URL: use production worker or local fallback
  // Same-origin API (Cloudflare Worker serves site + /api/*, local server.js proxies)
  const WORKER_URL = window.location.origin;
  const SERVICE_FEE = 0;
  const MATCH = { date: 'Tue 5 Jan 2027', time: '11:00', venue: 'Raila Odinga International Stadium, Nairobi' };

  /* ── PRICE TIERS ────────────────────────────────────────────────────────── */
  let PRICE_TIERS = [
    { price: 2500,  label: 'KSh 2,500',  level: 'Level 3', levelKey: 'L3', desc: 'Upper tier (value)',   sections: ['401','402','404','422','423','424','425','426'] },
    { price: 3500,  label: 'KSh 3,500',  level: 'Level 3', levelKey: 'L3', desc: 'Upper tier (mid)',     sections: ['407','408','409','410','413','427','428','429','430'] },
    { price: 5000,  label: 'KSh 5,000',  level: 'Level 3', levelKey: 'L3', desc: 'Upper tier (front)',   sections: ['405','406','416','417','418','419','420','421'] },
    { price: 8000,  label: 'KSh 8,000',  level: 'Level 3', levelKey: 'L3', desc: 'Upper tier (premium)', sections: ['432','434','435'] },
    { price: 10000, label: 'KSh 10,000', level: 'Level 2', levelKey: 'L2', desc: 'Middle tier',          sections: ['201','202','203','204','205','206','207','208','209','210','211','212','213','214','215','216','217','218','219','220'] },
    { price: 15000, label: 'KSh 15,000', level: 'Level 1', levelKey: 'L1', desc: 'Lower tier (premium)', sections: ['101','102','103','104','106','107','108','109','112','113','114','115','116','117','118','120','121','122','123','124','126','127'] },
    { price: 20000, label: 'KSh 20,000', level: 'Platinum',levelKey: 'PL', desc: 'VIP Platinum',         sections: ['Platinum','Platinum2'] },
  ];

  /* ── STATE ──────────────────────────────────────────────────────────────── */
  let selectedTier = null;      // PRICE_TIERS item
  let selectedSection = null;   // Optional specific section clicked
  let ticketQty = 1;
  let currentModal = null;      // 'checkout' | 'pending' | 'success' | 'failed'
  let paymentTxId = null;
  let paymentRef = null;
  let pollInterval = null;
  let countdownInterval = null;
  let resendCountdown = 60;
  let lastCheckout = null;      // { fname, lname, phone, email, payload }

  /* ── FORMAT HELPERS ─────────────────────────────────────────────────────── */
  function fmt(n) { return 'KSh ' + n.toLocaleString('en-KE'); }

  async function loadPrices() {
    try {
      const res = await fetch(`${WORKER_URL}/api/prices`);
      const data = await res.json();
      if (Array.isArray(data.tiers) && data.tiers.length) PRICE_TIERS = data.tiers;
    } catch (_) { /* keep the built-in prices */ }
  }
  function fmtTotal(price, qty) { return fmt((price + SERVICE_FEE) * qty); }

  /* ── INJECT CSS ─────────────────────────────────────────────────────────── */
  function injectStyles() {
    if (document.getElementById('tsc-checkout-css')) return;
    const s = document.createElement('style');
    s.id = 'tsc-checkout-css';
    s.textContent = `
/* ── Price tier panel (replaces sp_lhead content) ── */
#tsc-price-rail{padding:0;width:100%}
#tsc-price-rail .tsc-tier-label{font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.06em;color:var(--sp-muted,#6b7280);margin:10px 0 8px;display:block}
#tsc-tier-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:12px}
.tsc-tier{display:flex;flex-direction:column;align-items:center;justify-content:center;padding:9px 6px;border-radius:2px!important;border:1.5px solid var(--sp-line,#e6e7ea);background:var(--surface,#fff);cursor:pointer;transition:border-color .15s,background .15s;text-align:center;min-height:56px}
.tsc-tier:hover{border-color:var(--primary,#0A7A3D)}
.tsc-tier.active{border-color:var(--primary,#0A7A3D);background:var(--ok-bg,#E8F3EC)}
.tsc-tier .tsc-price{font-size:12px;font-weight:800;color:var(--sp-ink,#101820);line-height:1.2}
.tsc-tier .tsc-level{font-size:10px;color:var(--sp-muted,#6b7280);margin-top:2px}
#tsc-buy-bar{display:flex;flex-direction:column;gap:6px}
#tsc-buy-btn{width:100%;height:44px;border:0;border-radius:2px!important;background:var(--primary,#0A7A3D);color:#fff;font-size:14px;font-weight:700;cursor:pointer;transition:background .12s;display:flex;align-items:center;justify-content:center;gap:6px}
#tsc-buy-btn:hover{background:var(--primary-hover,#08652F)}
#tsc-selection-info{font-size:12px;color:var(--sp-muted,#6b7280);text-align:center}
#tsc-qty-wrap{display:inline-flex;align-items:center;border:1.5px solid var(--sp-line,#e6e7ea);border-radius:2px!important;background:var(--surface,#fff);padding:2px;align-self:flex-start}
.tsc-qty-btn{width:28px;height:28px;border:0;background:none;font-size:17px;font-weight:700;cursor:pointer;color:var(--sp-ink,#101820);display:flex;align-items:center;justify-content:center;border-radius:2px!important}
.tsc-qty-btn:hover:not(:disabled){background:var(--surface-2,#f0f0f0)}
.tsc-qty-btn:disabled{opacity:.35;cursor:default}
#tsc-qty-val{min-width:26px;text-align:center;font-size:14px;font-weight:800;color:var(--sp-ink,#101820)}

/* ── Modal overlay ── */
.tsc-overlay{position:fixed;inset:0;background:rgba(10,9,12,.65);z-index:9000;display:flex;align-items:center;justify-content:center;padding:16px;backdrop-filter:blur(2px)}
.tsc-modal{background:#fff;border-radius:2px!important;width:100%;max-width:440px;max-height:92dvh;overflow-y:auto;box-shadow:0 20px 60px rgba(0,0,0,.3);position:relative}
.tsc-modal-header{padding:20px 20px 16px;border-bottom:1px solid #f0f0f0;position:sticky;top:0;background:#fff;z-index:1}
.tsc-modal-title{font-size:16px;font-weight:800;color:#14121A;margin:0}
.tsc-modal-sub{font-size:12px;color:#5F5A63;margin:4px 0 0}
.tsc-close{position:absolute;right:16px;top:16px;width:32px;height:32px;border:0;background:none;cursor:pointer;font-size:20px;color:#9ca3af;display:flex;align-items:center;justify-content:center;border-radius:2px!important}
.tsc-close:hover{background:#f0f0f0;color:#374151}
.tsc-modal-body{padding:20px}
.tsc-row{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:14px}
.tsc-row.full{grid-template-columns:1fr}
.tsc-field{display:flex;flex-direction:column;gap:4px}
.tsc-field label{font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:#6b7280}
.tsc-field input{height:42px;border:1.5px solid #e5e7eb;border-radius:2px!important;padding:0 12px;font-size:14px;color:#111827;background:#fff;width:100%;transition:border-color .15s}
.tsc-field input:focus{outline:none;border-color:#0A7A3D}
.tsc-phone-wrap{display:flex;border:1.5px solid #e5e7eb;border-radius:2px!important;overflow:hidden;background:#fff}
.tsc-phone-wrap:focus-within{border-color:#0A7A3D}
.tsc-phone-code{display:flex;align-items:center;gap:4px;padding:0 10px;background:#f9fafb;border-right:1.5px solid #e5e7eb;font-size:13px;font-weight:700;color:#374151}
.tsc-phone-input{flex:1;height:40px;border:0;background:transparent;padding:0 10px;font-size:14px;color:#111827}
.tsc-phone-input:focus{outline:none}
.tsc-pay-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:14px}
.tsc-pay-card{border:1.5px solid #e5e7eb;border-radius:2px!important;padding:12px;cursor:pointer;position:relative;transition:border-color .15s}
.tsc-pay-card:hover{border-color:#0A7A3D}
.tsc-pay-card.selected{border-color:#0A7A3D;background:#f0faf4}
.tsc-pay-card .check{position:absolute;top:8px;right:8px;width:18px;height:18px;border-radius:50%;background:#0A7A3D;display:none;align-items:center;justify-content:center}
.tsc-pay-card.selected .check{display:flex}
.tsc-pay-card .check::after{content:'✓';font-size:11px;color:#fff;font-weight:800}
.tsc-pay-logo{font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:.06em;color:#0A7A3D;margin-bottom:2px}
.tsc-pay-name{font-size:14px;font-weight:700;color:#111827}
.tsc-pay-desc{font-size:11px;color:#6b7280;margin-top:1px}
.tsc-pay-icons{display:flex;gap:4px;margin-bottom:4px}
.tsc-pay-icon{width:28px;height:18px;border:1px solid #e5e7eb;border-radius:2px!important;background:#f9fafb;display:flex;align-items:center;justify-content:center;font-size:7px;font-weight:800;color:#374151}
.tsc-pay-card.full-width{grid-column:1/-1}
.tsc-terms{display:flex;align-items:center;gap:8px;margin-bottom:16px;font-size:12px;color:#374151}
.tsc-terms input[type=checkbox]{width:16px;height:16px;accent-color:#0A7A3D;cursor:pointer;flex-shrink:0}
.tsc-terms a{color:#0A7A3D;text-underline-offset:2px}
.tsc-total-row{display:flex;justify-content:space-between;padding:12px 0;border-top:1px solid #f0f0f0;margin-bottom:12px}
.tsc-total-row .tsc-tl{font-size:13px;color:#6b7280;font-weight:700}
.tsc-total-row .tsc-tv{font-size:16px;font-weight:800;color:#111827}
.tsc-continue-btn{width:100%;height:48px;border:0;border-radius:2px!important;background:#0A7A3D;color:#fff;font-size:15px;font-weight:700;cursor:pointer;transition:background .15s;display:flex;align-items:center;justify-content:center;gap:8px}
.tsc-continue-btn:hover:not(:disabled){background:#08652F}
.tsc-continue-btn:disabled{opacity:.55;cursor:not-allowed}
.tsc-error{background:#FCEDEB;border:1px solid #A3190F;border-radius:2px!important;padding:10px 14px;font-size:13px;color:#A3190F;margin-bottom:12px;display:none}
.tsc-to-pay{display:flex;justify-content:space-between;padding:12px 16px;background:#f7f8fa;border-radius:2px!important;margin-bottom:16px}
.tsc-to-pay .k{font-size:13px;color:#6b7280}
.tsc-to-pay .v{font-size:16px;font-weight:800;color:#111827;font-variant-numeric:tabular-nums}
.tsc-steps{display:flex;flex-direction:column;gap:8px;margin-bottom:20px}
.tsc-step{display:flex;align-items:flex-start;gap:10px;font-size:13px;color:#374151}
.tsc-step-num{width:22px;height:22px;border-radius:2px!important;background:#111827;color:#fff;font-size:11px;font-weight:800;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.tsc-progress{height:3px;background:#e5e7eb;border-radius:2px!important;overflow:hidden;margin-bottom:8px}
.tsc-progress-bar{height:100%;background:#0A7A3D;border-radius:2px!important;width:0%;transition:width 60s linear}
.tsc-wait-row{display:flex;justify-content:space-between;font-size:12px;color:#9ca3af;margin-bottom:16px}
.tsc-pending-title{font-size:20px;font-weight:800;color:#111827;text-align:center;margin:12px 0 4px}
.tsc-pending-sub{font-size:13px;color:#6b7280;text-align:center;margin:0 0 20px}
.tsc-resend-btn{background:none;border:none;font-size:12px;color:#0A7A3D;cursor:pointer;padding:0;text-decoration:underline}
.tsc-resend-btn:disabled{color:#9ca3af;text-decoration:none;cursor:default}
.tsc-phone-icon{text-align:center;padding:8px 0 0}
.tsc-success-icon{text-align:center;padding:24px 0 8px}
.tsc-success-check{width:64px;height:64px;border-radius:50%;background:#E8F3EC;margin:0 auto;display:flex;align-items:center;justify-content:center}
.tsc-success-check svg{width:32px;height:32px}
.tsc-success-title{font-size:22px;font-weight:800;color:#111827;text-align:center;margin:12px 0 4px}
.tsc-success-sub{font-size:13px;color:#6b7280;text-align:center;margin:0 0 24px}
.tsc-paid-row{display:flex;justify-content:space-between;padding:12px 0;border-top:1px solid #f0f0f0;margin-bottom:20px}
.tsc-paid-row .k{font-size:13px;color:#6b7280}
.tsc-paid-row .v{font-size:18px;font-weight:800;color:#111827}
.tsc-dl-btn{width:100%;height:48px;border:0;border-radius:2px!important;background:#0A7A3D;color:#fff;font-size:15px;font-weight:700;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px;text-decoration:none;margin-bottom:12px}
.tsc-dl-btn:hover{background:#08652F;color:#fff}
.tsc-view-link{display:block;text-align:center;font-size:14px;color:#0A7A3D;font-weight:600;text-decoration:none}
/* Dark mode */
:root[data-theme=dark] .tsc-modal,.tsc-modal-header{background:#18151C}
:root[data-theme=dark] .tsc-modal-title,.tsc-pending-title,.tsc-success-title{color:#F5F1EA}
:root[data-theme=dark] .tsc-field input,:root[data-theme=dark] .tsc-phone-wrap{background:#211D26;border-color:#2D2933;color:#F5F1EA}
:root[data-theme=dark] .tsc-pay-card{background:#18151C;border-color:#2D2933}
:root[data-theme=dark] .tsc-pay-card.selected{background:#12261B;border-color:#0A7A3D}
:root[data-theme=dark] .tsc-total-row,:root[data-theme=dark] .tsc-paid-row{border-color:#2D2933}
:root[data-theme=dark] .tsc-to-pay{background:#211D26}
:root[data-theme=dark] .tsc-to-pay .v,:root[data-theme=dark] .tsc-total-row .tsc-tv,:root[data-theme=dark] .tsc-paid-row .v{color:#F5F1EA}
:root[data-theme=dark] .tsc-tier{background:var(--surface,#18151C);border-color:var(--fill-line,#2D2933)}
:root[data-theme=dark] .tsc-tier.active{background:#12261B}
@media(max-width:480px){
  .tsc-modal{border-radius:2px!important 2px 0 0;max-height:95dvh}
  .tsc-overlay{align-items:flex-end;padding:0}
  .tsc-row{grid-template-columns:1fr}
  .tsc-pay-grid{grid-template-columns:1fr}
  .tsc-pay-card.full-width{grid-column:1}
  #tsc-tier-grid{grid-template-columns:repeat(3,1fr)}
}
    `;
    document.head.appendChild(s);
  }

  /* ── BUILD PRICE TIER UI ────────────────────────────────────────────────── */
  function buildPriceTierUI() {
    // The sp_lhead contains: Tickets counter + zone chips + Find my seats button
    // We REPLACE its entire content with our price tier UI
    const lhead = document.querySelector('.sp_lhead');
    if (!lhead || document.getElementById('tsc-price-rail')) return;

    // Clear sp_lhead entirely and replace with our UI
    lhead.innerHTML = `<div id="tsc-price-rail">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px">
        <span style="font-size:16px;font-weight:800;color:var(--sp-ink,#101820)">Tickets</span>
        <div id="tsc-qty-wrap">
          <button class="tsc-qty-btn" id="tsc-qty-minus" type="button" aria-label="Fewer tickets" disabled>−</button>
          <span id="tsc-qty-val" aria-live="polite">1</span>
          <button class="tsc-qty-btn" id="tsc-qty-plus" type="button" aria-label="More tickets">+</button>
        </div>
      </div>
      <div class="tsc-tier-label">Choose your ticket price</div>
      <div id="tsc-tier-grid">
        ${PRICE_TIERS.map((t, i) => `
          <button class="tsc-tier" data-tier="${i}" type="button" aria-label="${t.label} — ${t.level}">
            <span class="tsc-price">${t.label}</span>
            <span class="tsc-level">${t.level}</span>
          </button>
        `).join('')}
      </div>
      <div id="tsc-buy-bar">
        <button id="tsc-buy-btn" type="button">
          <span id="tsc-buy-label">Select a price above</span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
        </button>
        <div id="tsc-selection-info"></div>
      </div>
    </div>`;

    // Wire tier buttons
    lhead.querySelectorAll('.tsc-tier').forEach(btn => {
      btn.addEventListener('click', () => selectTier(parseInt(btn.dataset.tier)));
    });

    // Wire qty buttons
    document.getElementById('tsc-qty-minus').addEventListener('click', () => { if (ticketQty > 1) { ticketQty--; updateQtyUI(); } });
    document.getElementById('tsc-qty-plus').addEventListener('click', () => { if (ticketQty < 10) { ticketQty++; updateQtyUI(); } });

    // Wire buy button
    document.getElementById('tsc-buy-btn').addEventListener('click', openCheckoutModal);
  }

  function selectTier(idx, sectionId) {
    selectedTier = PRICE_TIERS[idx];
    selectedSection = sectionId || null;

    // Update UI
    document.querySelectorAll('.tsc-tier').forEach((b, i) => b.classList.toggle('active', i === idx));
    document.getElementById('tsc-buy-btn').classList.add('visible');
    updateQtyUI();

    // Highlight sections on map
    highlightSections(selectedTier);

    // Scroll listing to that level group
    scrollToGroup(selectedTier.level);
  }

  function updateQtyUI() {
    document.getElementById('tsc-qty-val').textContent = ticketQty;
    document.getElementById('tsc-qty-minus').disabled = ticketQty <= 1;
    document.getElementById('tsc-qty-plus').disabled = ticketQty >= 10;
    if (selectedTier) {
      const total = (selectedTier.price + SERVICE_FEE) * ticketQty;
      document.getElementById('tsc-buy-label').textContent = `Buy ${ticketQty > 1 ? ticketQty + ' tickets' : 'ticket'} · ${fmt(total)}`;
      document.getElementById('tsc-selection-info').textContent =
        `${selectedTier.level} · ${fmt(selectedTier.price)}/seat`;
    }
  }

  function highlightSections(tier) {
    const svg = document.getElementById('stadium-svg');
    if (!svg) return;
    // Dim all, highlight tier sections
    svg.querySelectorAll('.map-sec rect:first-child').forEach(rect => {
      const id = rect.closest('.map-sec').dataset.section;
      const isMatch = tier.sections.includes(id) ||
        (tier.levelKey === 'L1' && window._SDATA && window._SDATA[id]?.zone === 'L1') ||
        (tier.levelKey === 'L2' && window._SDATA && window._SDATA[id]?.zone === 'L2') ||
        (tier.levelKey === 'L3' && window._SDATA && window._SDATA[id]?.zone === 'L3') ||
        (tier.levelKey === 'PL' && window._SDATA && ['platinum'].includes(window._SDATA[id]?.zone));
      if (isMatch) {
        rect.setAttribute('fill', '#5b8def');
        rect.setAttribute('opacity', '1');
      } else {
        rect.setAttribute('opacity', '0.4');
      }
    });
    // Animate with anime.js if available
    if (window.anime) {
      window.anime({
        targets: svg.querySelectorAll('.map-sec rect:first-child'),
        opacity: (el) => el.getAttribute('opacity') === '0.4' ? 0.4 : 1,
        duration: 250,
        easing: 'easeOutQuad',
      });
    }
  }

  function scrollToGroup(levelName) {
    const groups = document.querySelectorAll('.sp_gwrap .sp_cname');
    for (const el of groups) {
      if (el.textContent.trim() === levelName) {
        el.closest('.sp_gwrap').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        // Expand the group if collapsed
        const btn = el.closest('.sp_gwrap').querySelector('.sp_grp');
        if (btn && btn.getAttribute('aria-expanded') === 'false') btn.click();
        break;
      }
    }
  }

  /* ── CHECKOUT MODAL ─────────────────────────────────────────────────────── */
  function openCheckoutModal() {
    if (!selectedTier) return;
    closeModal();
    currentModal = 'checkout';

    const overlay = createOverlay();
    const total = (selectedTier.price + SERVICE_FEE) * ticketQty;

    overlay.innerHTML = `
<div class="tsc-modal" role="dialog" aria-modal="true" aria-labelledby="tsc-checkout-title">
  <div class="tsc-modal-header">
    <h2 class="tsc-modal-title" id="tsc-checkout-title">Bayern Munich vs Ajax</h2>
    <p class="tsc-modal-sub">Reserved seating · ${ticketQty} seat${ticketQty > 1 ? 's' : ''} · ${MATCH.date} · ${MATCH.time}</p>
    <button class="tsc-close" id="tsc-modal-close" aria-label="Close">×</button>
  </div>
  <div class="tsc-modal-body">
    <div id="tsc-form-error" class="tsc-error" role="alert"></div>

    <div class="tsc-row">
      <div class="tsc-field">
        <label for="tsc-fname">First name</label>
        <input type="text" id="tsc-fname" autocomplete="given-name" placeholder="Janet" value="${lastCheckout ? lastCheckout.fname.replace(/"/g, '&quot;') : ''}" required>
      </div>
      <div class="tsc-field">
        <label for="tsc-lname">Last name</label>
        <input type="text" id="tsc-lname" autocomplete="family-name" placeholder="Kitsao" value="${lastCheckout ? lastCheckout.lname.replace(/"/g, '&quot;') : ''}" required>
      </div>
    </div>

    <div class="tsc-row full">
      <div class="tsc-field">
        <label>Phone that will pay</label>
        <div class="tsc-phone-wrap">
          <span class="tsc-phone-code">
            +254
            <svg viewBox="0 0 24 24"><path d="M7 10l5 5 5-5H7z"/></svg>
          </span>
          <input class="tsc-phone-input" type="tel" id="tsc-phone" autocomplete="tel" placeholder="712 345 678" inputmode="numeric" maxlength="12" value="${lastCheckout ? lastCheckout.phone.replace(/"/g, '&quot;') : ''}">
        </div>
      </div>
    </div>

    <div class="tsc-row full">
      <div class="tsc-field">
        <label for="tsc-email">E-mail</label>
        <input type="email" id="tsc-email" autocomplete="email" placeholder="janet@gmail.com" value="${lastCheckout ? lastCheckout.email.replace(/"/g, '&quot;') : ''}" required>
      </div>
    </div>

    <div class="tsc-pay-grid">
      <div class="tsc-pay-card selected" data-method="mpesa" role="radio" aria-checked="true" tabindex="0">
        <div class="check"></div>
        <div class="tsc-pay-logo">M-PESA</div>
        <div class="tsc-pay-name">M-Pesa</div>
        <div class="tsc-pay-desc">Prompt on your phone</div>
      </div>
      <div class="tsc-pay-card" data-method="airtel" role="radio" aria-checked="false" tabindex="0">
        <div class="check"></div>
        <div class="tsc-pay-logo" style="color:#e01">Airtel</div>
        <div class="tsc-pay-name">Airtel Money</div>
        <div class="tsc-pay-desc">Prompt on your phone</div>
      </div>
      <div class="tsc-pay-card full-width" data-method="card" role="radio" aria-checked="false" tabindex="0">
        <div class="check"></div>
        <div class="tsc-pay-icons">
          <div class="tsc-pay-icon">VISA</div>
          <div class="tsc-pay-icon">MC</div>
          <div class="tsc-pay-icon">AMEX</div>
        </div>
        <div class="tsc-pay-name">Card</div>
        <div class="tsc-pay-desc">Visa, Mastercard or Amex · Coming soon</div>
      </div>
    </div>

    <div class="tsc-terms">
      <input type="checkbox" id="tsc-terms" required>
      <label for="tsc-terms">I agree to the <a href="/ticketing-terms.html" target="_blank">Terms of Sale</a>.</label>
    </div>

    <div class="tsc-total-row">
      <span class="tsc-tl">Seats (${ticketQty} × ${selectedTier.level})</span>
      <span class="tsc-tv" id="tsc-total-display">${fmt(total)}</span>
    </div>

    <button class="tsc-continue-btn" id="tsc-continue-btn" type="button">Continue</button>
  </div>
</div>`;

    document.body.appendChild(overlay);
    trapFocus(overlay);

    // Payment method selection
    overlay.querySelectorAll('.tsc-pay-card').forEach(card => {
      card.addEventListener('click', () => {
        if (card.dataset.method === 'card') return; // Not yet available
        overlay.querySelectorAll('.tsc-pay-card').forEach(c => {
          c.classList.remove('selected');
          c.setAttribute('aria-checked', 'false');
        });
        card.classList.add('selected');
        card.setAttribute('aria-checked', 'true');
      });
    });

    document.getElementById('tsc-modal-close').addEventListener('click', closeModal);
    overlay.addEventListener('click', e => { if (e.target === overlay) closeModal(); });
    document.getElementById('tsc-continue-btn').addEventListener('click', onContinue);

    // Focus first field
    setTimeout(() => document.getElementById('tsc-fname').focus(), 100);
  }

  function validateCheckout() {
    const fname = document.getElementById('tsc-fname').value.trim();
    const lname = document.getElementById('tsc-lname').value.trim();
    const phone = document.getElementById('tsc-phone').value.replace(/\D/g,'');
    const email = document.getElementById('tsc-email').value.trim();
    const terms = document.getElementById('tsc-terms').checked;

    if (!fname) return 'Please enter your first name.';
    if (!lname) return 'Please enter your last name.';
    if (phone.length < 9) return 'Please enter a valid Kenyan phone number.';
    if (!email.includes('@')) return 'Please enter a valid email address.';
    if (!terms) return 'Please agree to the Terms of Sale.';
    return null;
  }

  async function onContinue() {
    const err = validateCheckout();
    const errEl = document.getElementById('tsc-form-error');
    if (err) {
      errEl.textContent = err;
      errEl.style.display = 'block';
      errEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      return;
    }
    errEl.style.display = 'none';

    const btn = document.getElementById('tsc-continue-btn');
    btn.disabled = true;
    btn.textContent = 'Processing…';

    const fname = document.getElementById('tsc-fname').value.trim();
    const lname = document.getElementById('tsc-lname').value.trim();
    const phone = document.getElementById('tsc-phone').value.trim();
    const email = document.getElementById('tsc-email').value.trim();
    const total = (selectedTier.price + SERVICE_FEE) * ticketQty;

    const payload = {
      amount: selectedTier.price * ticketQty,
      tierIndex: PRICE_TIERS.indexOf(selectedTier),
      phone,
      email,
      firstName: fname,
      lastName: lname,
      section: selectedSection && selectedTier.sections.includes(selectedSection) ? selectedSection : selectedTier.sections[0],
      level: selectedTier.level,
      qty: ticketQty,
    };
    lastCheckout = { fname, lname, phone, email, payload };

    try {
      const res = await fetch(`${WORKER_URL}/api/initiate-payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!data.success) throw new Error(data.error || 'Payment failed');

      paymentTxId = data.txId;
      paymentRef = data.reference;
      openPendingModal({ fname, phone, total: data.totalAmount });

    } catch (e) {
      btn.disabled = false;
      btn.textContent = 'Continue';
      errEl.textContent = e.message || 'Could not connect to payment service. Please try again.';
      errEl.style.display = 'block';
    }
  }

  /* ── PAYMENT PENDING MODAL ──────────────────────────────────────────────── */
  function openPendingModal({ fname, phone, total }) {
    closeModal();
    currentModal = 'pending';
    resendCountdown = 60;

    // Mask phone: 07** ***070
    const masked = phone.replace(/(\d{2})(\d{2})\d{3}(\d{3})/, '$1** ***$3');

    const overlay = createOverlay();
    overlay.innerHTML = `
<div class="tsc-modal" role="dialog" aria-modal="true" aria-label="Waiting for payment">
  <button class="tsc-close" id="tsc-modal-close" aria-label="Close" style="right:16px;top:16px">×</button>
  <div class="tsc-modal-body" style="padding-top:24px">
    <div class="tsc-phone-icon">
      <svg viewBox="0 0 48 48" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="12" y="4" width="24" height="40" rx="4" stroke="#0A7A3D" stroke-width="2.5" fill="none"/>
        <circle cx="24" cy="38" r="2" fill="#0A7A3D"/>
        <line x1="20" y1="9" x2="28" y2="9" stroke="#0A7A3D" stroke-width="2" stroke-linecap="round"/>
        <rect x="16" y="14" width="16" height="18" rx="2" fill="#E8F3EC"/>
        <text x="24" y="27" text-anchor="middle" font-size="11" font-weight="800" fill="#0A7A3D">M-Pesa</text>
      </svg>
    </div>
    <div class="tsc-pending-title">Check your phone</div>
    <div class="tsc-pending-sub" id="tsc-pending-sub">We sent an M-Pesa prompt to ${masked}</div>

    <div class="tsc-to-pay">
      <span class="k">To pay</span>
      <span class="v">${fmt(total)}</span>
    </div>

    <div class="tsc-steps">
      <div class="tsc-step"><div class="tsc-step-num">1</div><span>Open the M-Pesa prompt on your phone</span></div>
      <div class="tsc-step"><div class="tsc-step-num">2</div><span>Check the amount: <strong>${fmt(total)}</strong></span></div>
      <div class="tsc-step"><div class="tsc-step-num">3</div><span>Enter your M-Pesa PIN and send</span></div>
    </div>

    <div class="tsc-progress"><div class="tsc-progress-bar" id="tsc-prog-bar"></div></div>
    <div class="tsc-wait-row">
      <span>Waiting for your payment…</span>
      <span>Updates by itself</span>
    </div>

    <div style="text-align:center;padding:8px 0 16px">
      <button class="tsc-resend-btn" id="tsc-resend-btn" disabled>
        Didn't get the prompt? Send again in <span id="tsc-countdown">0:60</span>
      </button>
    </div>
  </div>
</div>`;

    document.body.appendChild(overlay);
    document.getElementById('tsc-modal-close').addEventListener('click', () => { stopPolling(); closeModal(); });

    // Animate progress bar
    setTimeout(() => {
      const bar = document.getElementById('tsc-prog-bar');
      if (bar) bar.style.width = '100%';
    }, 100);

    // Countdown
    countdownInterval = setInterval(() => {
      resendCountdown--;
      const el = document.getElementById('tsc-countdown');
      if (el) el.textContent = `0:${String(resendCountdown).padStart(2,'0')}`;
      if (resendCountdown <= 0) {
        clearInterval(countdownInterval);
        const btn = document.getElementById('tsc-resend-btn');
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = "Didn't get the prompt? <strong>Send again</strong>";
        }
      }
    }, 1000);

    // Resend prompt
    const resendBtn = document.getElementById('tsc-resend-btn');
    resendBtn.addEventListener('click', async () => {
      if (!lastCheckout || resendBtn.disabled) return;
      resendBtn.disabled = true;
      resendBtn.textContent = 'Sending another prompt…';
      try {
        const res = await fetch(`${WORKER_URL}/api/initiate-payment`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(lastCheckout.payload),
        });
        const data = await res.json();
        if (!data.success) throw new Error(data.error || 'Could not send prompt');
        paymentTxId = data.txId;
        paymentRef = data.reference;
        openPendingModal({ fname: lastCheckout.fname, phone: lastCheckout.phone, total: data.totalAmount || total });
      } catch (e) {
        resendBtn.disabled = false;
        resendBtn.innerHTML = `${e.message || 'Send failed'} · <strong>Try again</strong>`;
      }
    });

    // Poll
    startPolling(total);
  }

  function startPolling(total) {
    if (pollInterval) clearInterval(pollInterval);
    pollInterval = setInterval(async () => {
      if (!paymentTxId) return;
      try {
        const res = await fetch(`${WORKER_URL}/api/payment-status?txId=${paymentTxId}`);
        const data = await res.json();
        if (data.status === 'completed') {
          stopPolling();
          openSuccessModal({ total: data.amount || total, receipt: data.receipt, reference: data.reference });
        } else if (data.status === 'failed') {
          stopPolling();
          openFailedModal(data.reason || 'The M-Pesa prompt was cancelled or timed out.');
        }
      } catch { /* network error, keep polling */ }
    }, 3000);
  }

  function openFailedModal(reason) {
    closeModal(false);
    currentModal = 'failed';
    const overlay = createOverlay();
    overlay.innerHTML = `
<div class="tsc-modal" role="dialog" aria-modal="true" aria-label="Payment not completed">
  <button class="tsc-close" id="tsc-modal-close" aria-label="Close">×</button>
  <div class="tsc-modal-body" style="padding-top:28px;text-align:center">
    <div style="width:56px;height:56px;border-radius:50%;background:#FCEDEB;margin:0 auto 12px;display:flex;align-items:center;justify-content:center;color:#A3190F;font-size:26px;font-weight:800">!</div>
    <div class="tsc-success-title">Payment not completed</div>
    <p class="tsc-success-sub" style="margin-bottom:20px">${String(reason).replace(/[<>&"]/g, c => ({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;'}[c]))}</p>
    <button class="tsc-continue-btn" id="tsc-retry-btn" type="button">Try again</button>
  </div>
</div>`;
    document.body.appendChild(overlay);
    document.getElementById('tsc-modal-close').addEventListener('click', closeModal);
    document.getElementById('tsc-retry-btn').addEventListener('click', openCheckoutModal);
  }

  function stopPolling() {
    if (pollInterval) { clearInterval(pollInterval); pollInterval = null; }
    if (countdownInterval) { clearInterval(countdownInterval); countdownInterval = null; }
  }

  /* ── PAYMENT SUCCESS MODAL ──────────────────────────────────────────────── */
  function openSuccessModal({ total, receipt, reference }) {
    closeModal(false);
    currentModal = 'success';

    const overlay = createOverlay();
    overlay.innerHTML = `
<div class="tsc-modal" role="dialog" aria-modal="true" aria-label="Payment received">
  <button class="tsc-close" id="tsc-modal-close" aria-label="Close">×</button>
  <div class="tsc-modal-body" style="padding-top:24px">
    <div class="tsc-success-icon">
      <div class="tsc-success-check">
        <svg viewBox="0 0 32 32" fill="none">
          <path d="M6 16l8 8L26 8" stroke="#0A7A3D" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </div>
    </div>
    <div class="tsc-success-title">Payment received</div>
    <div class="tsc-success-sub">Your tickets are issued.</div>

    <div class="tsc-paid-row">
      <span class="k">Paid</span>
      <span class="v">${fmt(total)}</span>
    </div>

    <a href="${WORKER_URL}/api/ticket?ref=${reference}" target="_blank" class="tsc-dl-btn">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M12 3v13M5 14l7 7 7-7"/><line x1="3" y1="21" x2="21" y2="21"/></svg>
      Download tickets
    </a>
    <a href="/account/tickets.html" class="tsc-view-link">View tickets</a>
  </div>
</div>`;

    document.body.appendChild(overlay);
    document.getElementById('tsc-modal-close').addEventListener('click', closeModal);
  }

  /* ── MODAL UTILITIES ────────────────────────────────────────────────────── */
  function createOverlay() {
    const div = document.createElement('div');
    div.className = 'tsc-overlay';
    div.id = 'tsc-overlay';
    return div;
  }

  function closeModal(animate = true) {
    stopPolling();
    const overlay = document.getElementById('tsc-overlay');
    if (overlay) overlay.remove();
    currentModal = null;
  }

  function trapFocus(el) {
    const focusable = el.querySelectorAll('a,button,input,[tabindex="0"]');
    if (!focusable.length) return;
    const first = focusable[0], last = focusable[focusable.length - 1];
    el.addEventListener('keydown', e => {
      if (e.key !== 'Tab') return;
      if (e.shiftKey) { if (document.activeElement === first) { e.preventDefault(); last.focus(); } }
      else { if (document.activeElement === last) { e.preventDefault(); first.focus(); } }
    });
    document.addEventListener('keydown', function esc(e) {
      if (e.key === 'Escape') { closeModal(); document.removeEventListener('keydown', esc); }
    });
  }

  /* ── UPDATE SECTION LISTING BADGES ─────────────────────────────────────── */
  function updateSectionBadges() {
    const SECTION_PRICES = {
      // Level 1
      '101':15000,'102':15000,'103':15000,'104':15000,'105':15000,'106':15000,
      '107':15000,'108':15000,'109':15000,'110':15000,'111':15000,'112':15000,
      '113':15000,'114':15000,'115':15000,'116':15000,'117':15000,'118':15000,
      '119':15000,'120':15000,'121':15000,'122':15000,'123':15000,'124':15000,
      '125':15000,'126':15000,'127':15000,'128':15000,
      // Level 2
      '201':10000,'202':10000,'203':10000,'204':10000,'205':10000,'206':10000,
      '207':10000,'208':10000,'209':10000,'210':10000,'211':10000,'212':10000,
      '213':10000,'214':10000,'215':10000,'216':10000,'217':10000,'218':10000,
      '219':10000,'220':10000,
      // Level 3 — various
      '401':2500,'402':2500,'403':0,'404':2500,'405':5000,'406':5000,
      '407':3500,'408':3500,'409':3500,'410':3500,'411':3500,'412':0,
      '413':3500,'414':0,'415':0,'416':5000,'417':5000,'418':5000,
      '419':5000,'420':5000,'421':5000,'422':2500,'423':2500,'424':2500,
      '425':2500,'426':2500,'427':3500,'428':3500,'429':3500,'430':3500,
      '431':0,'432':8000,'433':0,'434':8000,'435':8000,
      // Gold
      'GoldF01':15000,'GoldF02':15000,'GoldF03':15000,'GoldF04':15000,'GoldF05':15000,
      // Platinum
      'Platinum':20000,'Platinum2':20000,'Platinum1':0,
    };
    PRICE_TIERS.forEach((t) => {
      (t.sections || []).forEach((id) => { SECTION_PRICES[id] = t.price; });
    });

    document.querySelectorAll('.sp_card').forEach(card => {
      const nm = card.querySelector('.sp_cname');
      if (!nm) return;
      const badge = card.querySelector('.sp_cright span:last-child');
      if (!badge) return;

      const txt = nm.textContent.trim();
      // Extract section id from text
      let sectionId = null;
      if (txt.startsWith('Section ')) sectionId = txt.replace('Section ','');
      else if (txt.startsWith('Gold ')) sectionId = 'GoldF' + txt.replace('Gold F','').replace('Gold F0','F0').replace('Gold ','');
      else if (txt.startsWith('Platinum')) sectionId = txt.replace(' ','');
      else if (txt.includes('Accessible')) { badge.textContent = 'KSh 15,000'; badge.style.background = '#E8F3EC'; badge.style.color = '#0A7A3D'; return; }
      else if (txt.startsWith('Skybox')) { badge.textContent = 'By enquiry'; return; }

      // Map Gold label
      if (txt.match(/Gold F0?(\d)/)) {
        const num = txt.match(/F0?(\d)/)[1];
        sectionId = 'GoldF0' + num;
      }

      const price = sectionId ? SECTION_PRICES[sectionId] : null;
      if (price && price > 0) {
        badge.textContent = `KSh ${price.toLocaleString()}`;
        badge.style.cssText = 'display:inline-block;font-size:11px;font-weight:700;padding:3px 9px;border-radius:2px;background:#E8F3EC;color:#0A7A3D;cursor:pointer';
        // Click badge → select that tier and open checkout
        badge.addEventListener('click', e => {
          e.stopPropagation();
          let tier = PRICE_TIERS.findIndex(t => Array.isArray(t.sections) && t.sections.includes(sectionId));
          if (tier < 0) tier = PRICE_TIERS.findIndex(t => t.price === price);
          if (tier >= 0) {
            selectTier(tier, sectionId);
            openCheckoutModal();
          }
        });
      } else if (price === 0) {
        badge.textContent = 'Sold out';
        badge.style.cssText = 'display:inline-block;font-size:10px;font-weight:700;padding:3px 9px;border-radius:2px;background:var(--sp-soldout,#374151);color:#fff';
      }

      // Add data attributes to card for JS targeting
      if (sectionId) card.dataset.section = sectionId;
      if (price > 0) card.dataset.price = price;
    });
  }

  /* ── EXPOSE SECTION DATA TO CHECKOUT FOR MAP HIGHLIGHTING ──────────────── */
  function exposeMapData() {
    // Try to read SDATA from stadium-map.js scope (it's in a closure, so we re-define a minimal version)
    if (!window._SDATA) {
      window._SDATA = {};
      const L1 = ['101','102','103','104','105','106','107','108','109','110','111','112','113','114','115','116','117','118','119','120','121','122','123','124','125','126','127','128'];
      const L2 = ['201','202','203','204','205','206','207','208','209','210','211','212','213','214','215','216','217','218','219','220','301','302','303','304','305','306','307','308','309','310','311','312','313','314','315','316','317','318','319','320','321','322','323','324','325'];
      const L3 = ['401','402','403','404','405','406','407','408','409','410','411','412','413','414','415','416','417','418','419','420','421','422','423','424','425','426','427','428','429','430','431','432','433','434','435'];
      L1.forEach(id => { window._SDATA[id] = { zone: 'L1' }; });
      L2.forEach(id => { window._SDATA[id] = { zone: 'L2' }; });
      L3.forEach(id => { window._SDATA[id] = { zone: 'L3' }; });
      ['Platinum','Platinum1','Platinum2'].forEach(id => { window._SDATA[id] = { zone: 'platinum' }; });
      ['GoldF01','GoldF02','GoldF03','GoldF04','GoldF05'].forEach(id => { window._SDATA[id] = { zone: 'gold' }; });
    }
  }

  /* ── BOOT ───────────────────────────────────────────────────────────────── */
  async function init() {
    injectStyles();
    exposeMapData();
    await loadPrices();

    // Wait for map to be rendered
    const ready = () => {
      buildPriceTierUI();
      updateSectionBadges();
    };

    if (document.getElementById('stadium-svg')) {
      ready();
    } else {
      const obs = new MutationObserver(() => {
        if (document.getElementById('stadium-svg')) { obs.disconnect(); setTimeout(ready, 200); }
      });
      obs.observe(document.body, { childList: true, subtree: true });
      // Fallback
      setTimeout(ready, 2000);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
