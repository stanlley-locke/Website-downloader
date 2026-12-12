/**
 * Talanta Sports City — Ticket Checkout Flow & Header Controls
 * Supports multi-seat & multi-section selection with live price calculation,
 * Skyboxes, theme switcher, back button, and M-Pesa STK checkout.
 */
(function () {
  'use strict';

  const WORKER_URL = window.location.origin;
  const SERVICE_FEE = 0;
  const MATCH = { date: 'Tue 5 Jan 2027', time: '11:00', venue: 'Raila Odinga International Stadium, Nairobi' };

  /* ── FALLBACK PRICE TIERS (overridden by /api/prices) ───────────────────── */
  let PRICE_TIERS = [
    { price: 2500,  label: 'KSh 2,500',  level: 'Level 3',  levelKey: 'L3', desc: 'Upper tier (value)',   enabled: true, sections: ['401','402','404','422','423','424','425','426'] },
    { price: 3500,  label: 'KSh 3,500',  level: 'Level 3',  levelKey: 'L3', desc: 'Upper tier (mid)',     enabled: true, sections: ['407','408','409','410','411','413','427','428','429','430'] },
    { price: 5000,  label: 'KSh 5,000',  level: 'Level 3',  levelKey: 'L3', desc: 'Upper tier (front)',   enabled: true, sections: ['405','406','416','417','418','419','420','421'] },
    { price: 8000,  label: 'KSh 8,000',  level: 'Level 3',  levelKey: 'L3', desc: 'Upper tier (premium)', enabled: true, sections: ['432','434','435'] },
    { price: 10000, label: 'KSh 10,000', level: 'Level 2',  levelKey: 'L2', desc: 'Middle tier',          enabled: true, sections: ['201','202','203','204','205','206','207','208','209','210','211','212','213','214','215','216','217','218','219','220'] },
    { price: 15000, label: 'KSh 15,000', level: 'Level 1',  levelKey: 'L1', desc: 'Lower tier (premium)', enabled: true, sections: ['101','102','103','104','106','107','108','109','112','113','114','115','116','117','118','120','121','122','123','124','126','127'] },
    { price: 15000, label: 'KSh 15,000', level: 'Gold',     levelKey: 'GD', desc: 'Gold hospitality',     enabled: true, sections: ['GoldF01','GoldF02','GoldF03','GoldF04','GoldF05'] },
    { price: 20000, label: 'KSh 20,000', level: 'Platinum', levelKey: 'PL', desc: 'VIP Platinum',         enabled: true, sections: ['Platinum','Platinum2'] },
    { price: 35000, label: 'KSh 35,000', level: 'Skyboxes', levelKey: 'SB', desc: 'Private Skybox Suite', enabled: true, sections: Array.from({ length: 50 }, (_, i) => String(301 + i)) },
  ];
  window._TSC_TIERS = PRICE_TIERS;

  /* ── STATE ──────────────────────────────────────────────────────────────── */
  let activeTierIdx = -1;
  let cart = []; // [{ tierIndex, section, level, unitPrice, qty }]
  let currentModal = null;
  let paymentTxId = null;
  let paymentRef = null;
  let pollInterval = null;
  let countdownInterval = null;
  let resendCountdown = 60;
  let lastCheckout = null;

  /* ── HELPERS ────────────────────────────────────────────────────────────── */
  function fmt(n) { return 'KSh ' + Number(n || 0).toLocaleString('en-KE'); }
  function esc(s) { return String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
  function enabledTiers() { return PRICE_TIERS.filter(t => t.enabled !== false); }

  function formatSectionName(id) {
    if (!id) return '';
    if (/^3\d\d$/.test(id)) return 'Skybox ' + id;
    if (id.startsWith('GoldF')) return id.replace('GoldF', 'Gold F');
    if (id === 'Platinum2') return 'Platinum 2';
    if (id === 'Platinum1') return 'Platinum 1';
    if (id === 'Platinum') return 'Platinum';
    return 'Section ' + id;
  }

  function findTierForSection(sectionId) {
    return PRICE_TIERS.find(t => t.enabled !== false && Array.isArray(t.sections) && t.sections.includes(sectionId)) || null;
  }

  function cartStats() {
    let seats = 0;
    let total = 0;
    for (const item of cart) {
      seats += item.qty;
      total += (item.unitPrice + SERVICE_FEE) * item.qty;
    }
    return { seats, total };
  }

  async function loadPrices() {
    try {
      const res = await fetch(`${WORKER_URL}/api/prices`);
      const data = await res.json();
      if (Array.isArray(data.tiers) && data.tiers.length) {
        PRICE_TIERS = data.tiers;
        window._TSC_TIERS = PRICE_TIERS;
      }
    } catch (_) { /* keep fallback */ }
  }

  /* ── THEME, BACK & SHARE CONTROLS ───────────────────────────────────────── */
  function currentTheme() {
    const attr = document.documentElement.getAttribute('data-theme');
    if (attr === 'dark' || attr === 'light') return attr;
    return (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light';
  }

  function syncThemeButton() {
    const btn = document.querySelector('[data-testid="bar-theme"]');
    if (!btn) return;
    const isDark = currentTheme() === 'dark';
    btn.setAttribute('aria-label', isDark ? 'Switch to light theme' : 'Switch to dark theme');
    btn.title = isDark ? 'Switch to light theme' : 'Switch to dark theme';
    btn.innerHTML = isDark
      ? '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4.5" fill="none" stroke="currentColor" stroke-width="2"></circle><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" stroke="currentColor" stroke-width="2"></path></svg>'
      : '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"></path></svg>';
  }

  function wireHeaderControls() {
    const backBtn = document.querySelector('[data-testid="bar-back"]');
    if (backBtn && !backBtn.dataset.wired) {
      backBtn.dataset.wired = '1';
      backBtn.addEventListener('click', () => {
        try {
          if (history.length > 1 && document.referrer && new URL(document.referrer).origin === location.origin) {
            history.back();
            return;
          }
        } catch (_) {}
        window.location.href = '/index.html';
      });
    }

    const themeBtn = document.querySelector('[data-testid="bar-theme"]');
    if (themeBtn && !themeBtn.dataset.wired) {
      themeBtn.dataset.wired = '1';
      syncThemeButton();
      themeBtn.addEventListener('click', () => {
        const next = currentTheme() === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        try { localStorage.setItem('tsc-theme', next); } catch (_) {}
        syncThemeButton();
        if (typeof window._updateMapTheme === 'function') window._updateMapTheme();
      });
    }

    const shareBtn = document.querySelector('[data-testid="bar-share"]');
    if (shareBtn && !shareBtn.dataset.wired) {
      shareBtn.dataset.wired = '1';
      shareBtn.addEventListener('click', async () => {
        const url = window.location.href;
        if (navigator.share) {
          try { await navigator.share({ title: 'Bayern Munich vs Ajax — Talanta Sports City', url }); return; } catch (_) {}
        }
        try {
          await navigator.clipboard.writeText(url);
          showToast('Link copied');
        } catch (_) {
          showToast('Copy URL from address bar');
        }
      });
    }

    const accountLink = document.querySelector('[data-testid="bar-account"]');
    if (accountLink) {
      accountLink.setAttribute('href', '/account/tickets.html');
    }
  }

  function showToast(msg) {
    let t = document.getElementById('tsc-toast');
    if (!t) {
      t = document.createElement('div');
      t.id = 'tsc-toast';
      t.className = 'sp_toast';
      document.body.appendChild(t);
    }
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.remove('on'), 2200);
  }

  /* ── INJECT CSS ─────────────────────────────────────────────────────────── */
  function injectStyles() {
    if (document.getElementById('tsc-checkout-css')) return;
    const s = document.createElement('style');
    s.id = 'tsc-checkout-css';
    s.textContent = `
#tsc-price-rail{padding:0;width:100%}
#tsc-price-rail .tsc-tier-label{font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.06em;color:var(--sp-muted,#6b7280);margin:8px 0 6px;display:block}
#tsc-tier-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:8px}
.tsc-tier{display:flex;flex-direction:column;align-items:center;justify-content:center;padding:8px 5px;border-radius:2px!important;border:1.5px solid var(--sp-line,#e6e7ea);background:var(--surface,#fff);cursor:pointer;transition:border-color .15s,background .15s;text-align:center;min-height:50px}
.tsc-tier:hover{border-color:var(--primary,#0A7A3D)}
.tsc-tier.active{border-color:var(--primary,#0A7A3D);background:var(--ok-bg,#E8F3EC)}
.tsc-tier .tsc-price{font-size:12px;font-weight:800;color:var(--sp-ink,#101820);line-height:1.2}
.tsc-tier .tsc-level{font-size:10px;color:var(--sp-muted,#6b7280);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%}
#tsc-sec-row{margin:6px 0 10px;display:none}
#tsc-sec-row.open{display:block}
#tsc-sec-chips{display:flex;gap:5px;flex-wrap:wrap;max-height:70px;overflow-y:auto;padding:2px 0}
.tsc-sec-chip{padding:4px 8px;font-size:11px;font-weight:700;border:1px solid var(--sp-line,#e6e7ea);background:var(--surface,#fff);color:var(--sp-ink,#101820);border-radius:2px!important;cursor:pointer}
.tsc-sec-chip:hover{border-color:var(--primary,#0A7A3D)}
.tsc-sec-chip.active{background:var(--primary,#0A7A3D);color:#fff;border-color:var(--primary,#0A7A3D)}
#tsc-cart-box{display:none;flex-direction:column;gap:6px;margin:8px 0 10px;padding:8px 10px;background:var(--surface-2,#f7f8fa);border:1px solid var(--sp-line,#e6e7ea);border-radius:2px!important}
#tsc-cart-box.open{display:flex}
.tsc-cart-head{display:flex;justify-content:space-between;align-items:center;font-size:11px;font-weight:800;text-transform:uppercase;letter-spacing:.06em;color:var(--sp-muted,#6b7280)}
.tsc-cart-clear{background:none;border:0;padding:0;font-size:11px;font-weight:700;color:var(--sp-ink,#101820);text-decoration:underline;cursor:pointer;text-transform:none}
.tsc-cart-list{display:flex;flex-direction:column;gap:6px;max-height:148px;overflow-y:auto}
.tsc-cart-row{display:flex;align-items:center;gap:6px;font-size:12px;background:var(--surface,#fff);border:1px solid var(--sp-line,#e6e7ea);padding:6px 8px;border-radius:2px!important}
.tsc-cart-info{flex:1;min-width:0}
.tsc-cart-sec{font-weight:800;color:var(--sp-ink,#101820);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tsc-cart-sub{font-size:10.5px;color:var(--sp-muted,#6b7280)}
.tsc-cart-qty{display:inline-flex;align-items:center;border:1px solid var(--sp-line,#e6e7ea);border-radius:2px!important;background:var(--surface-2,#f7f8fa)}
.tsc-cart-qbtn{width:22px;height:22px;border:0;background:none;font-size:14px;font-weight:700;cursor:pointer;color:var(--sp-ink,#101820);display:flex;align-items:center;justify-content:center}
.tsc-cart-qbtn:disabled{opacity:.35;cursor:default}
.tsc-cart-qval{min-width:18px;text-align:center;font-size:12px;font-weight:800;color:var(--sp-ink,#101820)}
.tsc-cart-price{font-weight:800;font-size:12px;color:var(--sp-ink,#101820);white-space:nowrap}
.tsc-cart-rm{border:0;background:none;font-size:16px;line-height:1;color:var(--sp-muted,#6b7280);cursor:pointer;padding:0 2px}
.tsc-cart-rm:hover{color:var(--bad,#A3190F)}
#tsc-buy-bar{display:flex;flex-direction:column;gap:6px}
#tsc-buy-btn{width:100%;height:44px;border:0;border-radius:2px!important;background:var(--primary,#0A7A3D);color:#fff;font-size:14px;font-weight:700;cursor:pointer;transition:background .12s;display:flex;align-items:center;justify-content:center;gap:6px}
#tsc-buy-btn:hover:not(:disabled){background:var(--primary-hover,#08652F)}
#tsc-buy-btn:disabled{opacity:.55;cursor:not-allowed}
#tsc-selection-info{font-size:12px;color:var(--sp-muted,#6b7280);text-align:center;min-height:16px}

/* Modal overlay */
.tsc-overlay{position:fixed;inset:0;background:rgba(10,9,12,.65);z-index:9000;display:flex;align-items:center;justify-content:center;padding:16px;backdrop-filter:blur(2px)}
.tsc-modal{background:#fff;border-radius:2px!important;width:100%;max-width:440px;max-height:92dvh;overflow-y:auto;box-shadow:0 20px 60px rgba(0,0,0,.3);position:relative}
.tsc-modal-header{padding:20px 20px 16px;border-bottom:1px solid #f0f0f0;position:sticky;top:0;background:#fff;z-index:1}
.tsc-modal-title{font-size:16px;font-weight:800;color:#14121A;margin:0}
.tsc-modal-sub{font-size:12px;color:#5F5A63;margin:4px 0 0}
.tsc-close{position:absolute;right:16px;top:16px;width:32px;height:32px;border:0;background:none;cursor:pointer;font-size:20px;color:#9ca3af;display:flex;align-items:center;justify-content:center;border-radius:2px!important}
.tsc-close:hover{background:#f0f0f0;color:#374151}
.tsc-modal-body{padding:20px}
.tsc-summary-list{background:#f7f8fa;border:1px solid #e5e7eb;border-radius:2px!important;padding:8px 12px;margin-bottom:14px;display:flex;flex-direction:column;gap:4px;font-size:12.5px}
.tsc-summary-item{display:flex;justify-content:space-between;gap:8px;color:#111827}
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
:root[data-theme=dark] .tsc-modal,:root[data-theme=dark] .tsc-modal-header{background:#18151C}
:root[data-theme=dark] .tsc-modal-title,:root[data-theme=dark] .tsc-pending-title,:root[data-theme=dark] .tsc-success-title,:root[data-theme=dark] .tsc-pay-name{color:#F5F1EA}
:root[data-theme=dark] .tsc-field input,:root[data-theme=dark] .tsc-phone-wrap,:root[data-theme=dark] .tsc-phone-input{background:#211D26;border-color:#2D2933;color:#F5F1EA}
:root[data-theme=dark] .tsc-phone-code{background:#18151C;border-color:#2D2933;color:#CFC7BB}
:root[data-theme=dark] .tsc-pay-card{background:#18151C;border-color:#2D2933}
:root[data-theme=dark] .tsc-pay-card.selected{background:#12261B;border-color:#0A7A3D}
:root[data-theme=dark] .tsc-total-row,:root[data-theme=dark] .tsc-paid-row{border-color:#2D2933}
:root[data-theme=dark] .tsc-to-pay,:root[data-theme=dark] .tsc-summary-list{background:#211D26;border-color:#2D2933}
:root[data-theme=dark] .tsc-summary-item{color:#F5F1EA}
:root[data-theme=dark] .tsc-to-pay .v,:root[data-theme=dark] .tsc-total-row .tsc-tv,:root[data-theme=dark] .tsc-paid-row .v{color:#F5F1EA}
:root[data-theme=dark] .tsc-terms,:root[data-theme=dark] .tsc-step{color:#D6CFD8}
:root[data-theme=dark] .tsc-tier,:root[data-theme=dark] .tsc-sec-chip,:root[data-theme=dark] .tsc-cart-row{background:var(--surface,#18151C);border-color:var(--fill-line,#2D2933)}
:root[data-theme=dark] .tsc-tier.active{background:#12261B}
@media(max-width:880px){
  html .stpk .sp_mapbox,.sp_mapbox{background:var(--stpk-map,#eef1f6)!important}
  #map-ctrl-row{background:var(--stpk-map,#eef1f6)!important;border-bottom-color:var(--fill-line,#d8dce4)!important}
  #sp-imgmap{background:var(--stpk-map,#eef1f6)!important}
}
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

  /* ── CART ACTIONS ───────────────────────────────────────────────────────── */
  function addOrToggleSection(sectionId, mode) {
    const tier = findTierForSection(sectionId);
    if (!tier) return;
    const tierIdx = PRICE_TIERS.indexOf(tier);
    activeTierIdx = tierIdx;

    const existingIdx = cart.findIndex(i => i.section === sectionId);
    if (existingIdx >= 0) {
      if (mode === 'toggle') {
        cart.splice(existingIdx, 1);
      } else if (mode === 'inc') {
        const stats = cartStats();
        if (cart[existingIdx].qty < 10 && stats.seats < 20) cart[existingIdx].qty += 1;
      }
    } else {
      const stats = cartStats();
      if (stats.seats >= 20) {
        showToast('Maximum 20 seats per booking');
        return;
      }
      cart.push({
        tierIndex: tierIdx,
        section: sectionId,
        level: tier.level,
        unitPrice: tier.price,
        qty: 1,
      });
    }
    syncSelectionUI();
  }

  function setItemQty(sectionId, delta) {
    const idx = cart.findIndex(i => i.section === sectionId);
    if (idx < 0) return;
    const stats = cartStats();
    const next = cart[idx].qty + delta;
    if (next <= 0) {
      cart.splice(idx, 1);
    } else if (next <= 10 && (delta < 0 || stats.seats < 20)) {
      cart[idx].qty = next;
    } else if (delta > 0) {
      showToast('Maximum 20 seats per booking');
    }
    syncSelectionUI();
  }

  function syncSelectionUI() {
    // Sync tier button highlights
    document.querySelectorAll('.tsc-tier').forEach(b => {
      b.classList.toggle('active', Number(b.dataset.tier) === activeTierIdx);
    });

    // Sync section chips for active tier
    const tier = activeTierIdx >= 0 ? PRICE_TIERS[activeTierIdx] : null;
    renderSectionChips(tier);

    // Sync map & right-hand card highlights for ALL selected sections
    const selectedIds = cart.map(i => i.section);
    if (typeof window._setSelectedSections === 'function') window._setSelectedSections(selectedIds);
    if (typeof window._setMapTierFilter === 'function') window._setMapTierFilter(tier);
    document.querySelectorAll('.sp_card').forEach(c => {
      c.classList.toggle('sel', !!c.dataset.section && selectedIds.includes(c.dataset.section));
    });

    // Render cart list
    const box = document.getElementById('tsc-cart-box');
    const list = document.getElementById('tsc-cart-list');
    const countLbl = document.getElementById('tsc-cart-count');
    const { seats, total } = cartStats();

    if (box && list && countLbl) {
      if (cart.length) {
        box.classList.add('open');
        countLbl.textContent = `Your selection (${seats} seat${seats > 1 ? 's' : ''})`;
        list.innerHTML = cart.map(item => `
          <div class="tsc-cart-row" data-sec="${esc(item.section)}">
            <div class="tsc-cart-info">
              <div class="tsc-cart-sec">${esc(formatSectionName(item.section))}</div>
              <div class="tsc-cart-sub">${esc(item.level)} · ${fmt(item.unitPrice)}/seat</div>
            </div>
            <div class="tsc-cart-qty">
              <button type="button" class="tsc-cart-qbtn" data-q="-1" aria-label="Remove one seat">−</button>
              <span class="tsc-cart-qval">${item.qty}</span>
              <button type="button" class="tsc-cart-qbtn" data-q="1" aria-label="Add one seat" ${item.qty >= 10 || seats >= 20 ? 'disabled' : ''}>+</button>
            </div>
            <span class="tsc-cart-price">${fmt(item.unitPrice * item.qty)}</span>
            <button type="button" class="tsc-cart-rm" aria-label="Remove ${esc(formatSectionName(item.section))}">×</button>
          </div>
        `).join('');

        list.querySelectorAll('.tsc-cart-row').forEach(row => {
          const sec = row.dataset.sec;
          row.querySelector('[data-q="-1"]').addEventListener('click', () => setItemQty(sec, -1));
          row.querySelector('[data-q="1"]').addEventListener('click', () => setItemQty(sec, 1));
          row.querySelector('.tsc-cart-rm').addEventListener('click', () => {
            cart = cart.filter(i => i.section !== sec);
            syncSelectionUI();
          });
        });
      } else {
        box.classList.remove('open');
        list.innerHTML = '';
      }
    }

    // Update main Buy button
    const buyBtn = document.getElementById('tsc-buy-btn');
    const buyLbl = document.getElementById('tsc-buy-label');
    const infoEl = document.getElementById('tsc-selection-info');
    if (buyBtn && buyLbl && infoEl) {
      if (seats > 0) {
        buyBtn.disabled = false;
        buyLbl.textContent = `Checkout · ${seats} seat${seats > 1 ? 's' : ''} · ${fmt(total)}`;
        const names = cart.map(i => `${formatSectionName(i.section)}${i.qty > 1 ? ' ×' + i.qty : ''}`).join(', ');
        infoEl.textContent = names;
      } else {
        buyBtn.disabled = true;
        buyLbl.textContent = 'Select sections on the map or above';
        infoEl.textContent = 'Tap multiple sections or use + to add more seats';
      }
    }
  }

  /* ── BUILD PRICE TIER & MULTI-SEAT RAIL UI ──────────────────────────────── */
  function buildPriceTierUI() {
    const lhead = document.querySelector('.sp_lhead');
    if (!lhead || document.getElementById('tsc-price-rail')) return;

    const visibleTiers = enabledTiers();
    lhead.innerHTML = `<div id="tsc-price-rail">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
        <span style="font-size:16px;font-weight:800;color:var(--sp-ink,#101820)">Tickets</span>
        <span style="font-size:11.5px;color:var(--sp-muted,#6b7280)">Select 1 or more seats</span>
      </div>
      <div class="tsc-tier-label">Choose a tier to browse sections</div>
      <div id="tsc-tier-grid">
        ${visibleTiers.map(t => {
          const origIdx = PRICE_TIERS.indexOf(t);
          return `<button class="tsc-tier" data-tier="${origIdx}" type="button" aria-label="${esc(t.label)} — ${esc(t.level)}">
            <span class="tsc-price">${esc(t.label)}</span>
            <span class="tsc-level">${esc(t.level)}</span>
          </button>`;
        }).join('')}
      </div>
      <div id="tsc-sec-row">
        <div class="tsc-tier-label" style="margin-top:4px">Tap sections to add or remove</div>
        <div id="tsc-sec-chips"></div>
      </div>
      <div id="tsc-cart-box">
        <div class="tsc-cart-head">
          <span id="tsc-cart-count">Your selection</span>
          <button type="button" class="tsc-cart-clear" id="tsc-cart-clear">Clear all</button>
        </div>
        <div class="tsc-cart-list" id="tsc-cart-list"></div>
      </div>
      <div id="tsc-buy-bar">
        <button id="tsc-buy-btn" type="button" disabled>
          <span id="tsc-buy-label">Select sections on the map or above</span>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" aria-hidden="true"><path d="M5 12h14M12 5l7 7-7 7"/></svg>
        </button>
        <div id="tsc-selection-info">Tap multiple sections or use + to add more seats</div>
      </div>
    </div>`;

    lhead.querySelectorAll('.tsc-tier').forEach(btn => {
      btn.addEventListener('click', () => selectTier(parseInt(btn.dataset.tier, 10)));
    });
    document.getElementById('tsc-cart-clear').addEventListener('click', () => {
      cart = [];
      syncSelectionUI();
    });
    document.getElementById('tsc-buy-btn').addEventListener('click', openCheckoutModal);
  }

  function renderSectionChips(tier) {
    const row = document.getElementById('tsc-sec-row');
    const chips = document.getElementById('tsc-sec-chips');
    if (!row || !chips) return;
    if (!tier || !Array.isArray(tier.sections) || !tier.sections.length) {
      row.classList.remove('open');
      chips.innerHTML = '';
      return;
    }
    row.classList.add('open');
    const selectedSet = new Set(cart.map(i => i.section));
    chips.innerHTML = tier.sections.map(sec => {
      const active = selectedSet.has(sec) ? 'active' : '';
      return `<button type="button" class="tsc-sec-chip ${active}" data-sec="${esc(sec)}">${esc(formatSectionName(sec).replace('Section ', ''))}</button>`;
    }).join('');
    chips.querySelectorAll('.tsc-sec-chip').forEach(btn => {
      btn.addEventListener('click', () => addOrToggleSection(btn.dataset.sec, 'toggle'));
    });
  }

  function selectTier(idx, skipScroll) {
    const tier = PRICE_TIERS[idx];
    if (!tier || tier.enabled === false) return;
    activeTierIdx = idx;
    if (!cart.length && tier.sections.length) {
      cart.push({ tierIndex: idx, section: tier.sections[0], level: tier.level, unitPrice: tier.price, qty: 1 });
    }
    syncSelectionUI();
    if (!skipScroll) scrollToGroup(tier.level);
  }

  function scrollToGroup(levelName) {
    const groups = document.querySelectorAll('.sp_gwrap .sp_cname');
    for (const el of groups) {
      if (el.textContent.trim().toLowerCase() === String(levelName || '').toLowerCase()) {
        el.closest('.sp_gwrap').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        const btn = el.closest('.sp_gwrap').querySelector('.sp_grp');
        if (btn && btn.getAttribute('aria-expanded') === 'false') btn.click();
        break;
      }
    }
  }

  /* ── CHECKOUT MODAL ─────────────────────────────────────────────────────── */
  function openCheckoutModal() {
    const { seats, total } = cartStats();
    if (!seats || !cart.length) return;
    closeModal();
    currentModal = 'checkout';

    const overlay = createOverlay();
    const summaryRows = cart.map(item =>
      `<div class="tsc-summary-item"><span>${item.qty} × ${esc(formatSectionName(item.section))} (${esc(item.level)})</span><strong>${fmt(item.unitPrice * item.qty)}</strong></div>`
    ).join('');

    overlay.innerHTML = `
<div class="tsc-modal" role="dialog" aria-modal="true" aria-labelledby="tsc-checkout-title">
  <div class="tsc-modal-header">
    <h2 class="tsc-modal-title" id="tsc-checkout-title">Bayern Munich vs Ajax</h2>
    <p class="tsc-modal-sub">${seats} seat${seats > 1 ? 's' : ''} · ${MATCH.date} · ${MATCH.time}</p>
    <button class="tsc-close" id="tsc-modal-close" aria-label="Close">×</button>
  </div>
  <div class="tsc-modal-body">
    <div id="tsc-form-error" class="tsc-error" role="alert"></div>

    <div class="tsc-summary-list">${summaryRows}</div>

    <div class="tsc-row">
      <div class="tsc-field">
        <label for="tsc-fname">First name</label>
        <input type="text" id="tsc-fname" autocomplete="given-name" placeholder="Janet" value="${lastCheckout ? esc(lastCheckout.fname) : ''}" required>
      </div>
      <div class="tsc-field">
        <label for="tsc-lname">Last name</label>
        <input type="text" id="tsc-lname" autocomplete="family-name" placeholder="Kitsao" value="${lastCheckout ? esc(lastCheckout.lname) : ''}" required>
      </div>
    </div>

    <div class="tsc-row full">
      <div class="tsc-field">
        <label>Phone that will pay</label>
        <div class="tsc-phone-wrap">
          <span class="tsc-phone-code">+254</span>
          <input class="tsc-phone-input" type="tel" id="tsc-phone" autocomplete="tel" placeholder="712 345 678" inputmode="numeric" maxlength="12" value="${lastCheckout ? esc(lastCheckout.phone) : ''}">
        </div>
      </div>
    </div>

    <div class="tsc-row full">
      <div class="tsc-field">
        <label for="tsc-email">E-mail</label>
        <input type="email" id="tsc-email" autocomplete="email" placeholder="janet@gmail.com" value="${lastCheckout ? esc(lastCheckout.email) : ''}" required>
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
      <span class="tsc-tl">Total (${seats} seat${seats > 1 ? 's' : ''})</span>
      <span class="tsc-tv" id="tsc-total-display">${fmt(total)}</span>
    </div>

    <button class="tsc-continue-btn" id="tsc-continue-btn" type="button">Continue · ${fmt(total)}</button>
  </div>
</div>`;

    document.body.appendChild(overlay);
    trapFocus(overlay);

    overlay.querySelectorAll('.tsc-pay-card').forEach(card => {
      card.addEventListener('click', () => {
        if (card.dataset.method === 'card') return;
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

    setTimeout(() => document.getElementById('tsc-fname').focus(), 100);
  }

  function validateCheckout() {
    const fname = document.getElementById('tsc-fname').value.trim();
    const lname = document.getElementById('tsc-lname').value.trim();
    const phone = document.getElementById('tsc-phone').value.replace(/\D/g, '');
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
    const { seats, total } = cartStats();
    const items = cart.map(i => ({ tierIndex: i.tierIndex, section: i.section, qty: i.qty }));

    const payload = {
      amount: total,
      items,
      tierIndex: items[0].tierIndex,
      section: items[0].section,
      level: cart[0].level,
      qty: seats,
      phone,
      email,
      firstName: fname,
      lastName: lname,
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
      btn.textContent = `Continue · ${fmt(total)}`;
      errEl.textContent = e.message || 'Could not connect to payment service. Please try again.';
      errEl.style.display = 'block';
    }
  }

  /* ── PAYMENT PENDING MODAL ──────────────────────────────────────────────── */
  function openPendingModal({ fname, phone, total }) {
    closeModal();
    currentModal = 'pending';
    resendCountdown = 60;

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
    <div class="tsc-pending-sub" id="tsc-pending-sub">We sent an M-Pesa prompt to ${esc(masked)}</div>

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

    setTimeout(() => {
      const bar = document.getElementById('tsc-prog-bar');
      if (bar) bar.style.width = '100%';
    }, 100);

    countdownInterval = setInterval(() => {
      resendCountdown--;
      const el = document.getElementById('tsc-countdown');
      if (el) el.textContent = `0:${String(resendCountdown).padStart(2, '0')}`;
      if (resendCountdown <= 0) {
        clearInterval(countdownInterval);
        const btn = document.getElementById('tsc-resend-btn');
        if (btn) {
          btn.disabled = false;
          btn.innerHTML = "Didn't get the prompt? <strong>Send again</strong>";
        }
      }
    }, 1000);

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
        resendBtn.innerHTML = `${esc(e.message || 'Send failed')} · <strong>Try again</strong>`;
      }
    });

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
      } catch { /* keep polling */ }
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
    <p class="tsc-success-sub" style="margin-bottom:20px">${esc(reason)}</p>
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

    <a href="${WORKER_URL}/api/ticket?ref=${encodeURIComponent(reference)}" target="_blank" class="tsc-dl-btn">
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

  function closeModal() {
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
    document.addEventListener('keydown', function escKey(e) {
      if (e.key === 'Escape') { closeModal(); document.removeEventListener('keydown', escKey); }
    });
  }

  /* ── UPDATE SECTION LISTING BADGES & GROUP HEADERS ──────────────────────── */
  function updateSectionBadges() {
    const SECTION_TIERS = {};
    PRICE_TIERS.forEach((t, idx) => {
      (t.sections || []).forEach(id => { SECTION_TIERS[id] = { tier: t, idx }; });
    });

    const SOLD_OUT = new Set(['105', '110', '111', '119', '125', '128', '403', '412', '413', '414', '415', '431', '433', 'Platinum1']);

    document.querySelectorAll('.sp_card').forEach(card => {
      const nm = card.querySelector('.sp_cname');
      if (!nm) return;
      const badge = card.querySelector('.sp_cright span:last-child');
      if (!badge) return;

      const txt = nm.textContent.trim();
      let sectionId = null;
      if (txt.startsWith('Section ')) sectionId = txt.replace('Section ', '');
      else if (txt.match(/^Skybox\s+(\d+)/i)) sectionId = txt.match(/^Skybox\s+(\d+)/i)[1];
      else if (txt.match(/Gold\s*F0?(\d)/i)) sectionId = 'GoldF0' + txt.match(/F0?(\d)/i)[1];
      else if (txt.startsWith('Platinum')) sectionId = txt.replace(' ', '');
      else if (txt.includes('Accessible')) {
        const m = txt.match(/^(\d{3})/);
        if (m) sectionId = m[1];
      }

      if (sectionId) card.dataset.section = sectionId;

      if (SOLD_OUT.has(sectionId) || card.classList.contains('dis')) {
        badge.textContent = 'Sold out';
        badge.style.cssText = 'display:inline-block;font-size:10px;font-weight:700;padding:3px 9px;border-radius:2px;background:var(--sp-soldout,#374151);color:#fff';
        return;
      }

      const match = sectionId ? SECTION_TIERS[sectionId] : null;
      if (match && match.tier.enabled !== false) {
        const price = match.tier.price;
        card.dataset.price = price;
        badge.textContent = fmt(price);
        badge.style.cssText = 'display:inline-block;font-size:11px;font-weight:700;padding:3px 9px;border-radius:2px;background:#E8F3EC;color:#0A7A3D;cursor:pointer';
        badge.onclick = (e) => {
          e.stopPropagation();
          addOrToggleSection(sectionId, 'inc');
          openCheckoutModal();
        };
      } else {
        badge.textContent = 'Off sale';
        badge.style.cssText = 'display:inline-block;font-size:10px;font-weight:700;padding:3px 9px;border-radius:2px;background:var(--sp-soon,#cbd0d8);color:var(--sp-soon-label,#4b5563)';
        const openBtn = card.querySelector('.sp_open');
        if (openBtn) openBtn.disabled = true;
      }
    });

    document.querySelectorAll('.sp_gwrap').forEach(g => {
      const nameEl = g.querySelector('.sp_grp .sp_cname');
      const tierEl = g.querySelector('.sp_grp .sp_ctier');
      if (!nameEl || !tierEl) return;
      const gName = nameEl.textContent.trim();
      const lookup = gName === 'Accessible' ? 'Level 1' : gName;
      const matching = PRICE_TIERS.filter(t => t.enabled !== false && t.level.toLowerCase() === lookup.toLowerCase());
      if (matching.length) {
        const minP = Math.min(...matching.map(t => t.price));
        const maxP = Math.max(...matching.map(t => t.price));
        const range = minP === maxP ? fmt(minP) : `${fmt(minP)} – ${fmt(maxP)}`;
        tierEl.textContent = tierEl.textContent.replace('Not yet on sale', range);
      } else {
        tierEl.textContent = tierEl.textContent.replace('Not yet on sale', 'Off sale');
      }
    });
  }

  /* ── SYNC MAP / LIST SECTION CLICKS WITH MULTI-SEAT CART ────────────────── */
  function wireSectionSelection() {
    window.addEventListener('tsc:section-select', e => {
      const id = e.detail && e.detail.id;
      if (!id) return;
      addOrToggleSection(id, 'toggle');
    });
  }

  /* ── BOOT ───────────────────────────────────────────────────────────────── */
  async function init() {
    injectStyles();
    wireHeaderControls();
    wireSectionSelection();
    await loadPrices();

    const ready = () => {
      buildPriceTierUI();
      updateSectionBadges();
      const firstIdx = PRICE_TIERS.findIndex(t => t.enabled !== false);
      if (firstIdx >= 0 && activeTierIdx < 0) {
        selectTier(firstIdx, true);
      }
    };

    if (document.getElementById('stadium-svg')) {
      ready();
    } else {
      const obs = new MutationObserver(() => {
        if (document.getElementById('stadium-svg')) { obs.disconnect(); setTimeout(ready, 120); }
      });
      obs.observe(document.body, { childList: true, subtree: true });
      setTimeout(ready, 1800);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
