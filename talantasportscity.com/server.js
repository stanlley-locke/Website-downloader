/**
 * Talanta Sports City — static file server
 *
 * Serves the downloaded site from this directory.
 * Handles the wget/browser-save quirk where query-string parameters
 * were encoded into filenames as literal "%3F" (e.g. chunk.js%3Fdpl=...css).
 *
 * Usage:
 *   node server.js            → listens on PORT env var or 3000
 *   PORT=8080 node server.js  → listens on 8080
 */

'use strict';

const SITE_URL = 'https://talanta-sportscity.co.ke';

/** Resolve the from address — use verified domain or fallback to resend.dev */
function resolveFrom(ENV) {
  const custom = ENV.FROM_EMAIL;
  if (custom && (custom.includes('talanta-sportscity.co.ke') || custom.includes('@'))) {
    // Prefer configured from; Resend requires the domain to be verified
    if (custom.includes('talanta-sportscity.co.ke') || custom.includes('resend.dev')) {
      return custom.includes('<') ? custom : 'Talanta Sports City <' + custom + '>';
    }
  }
  // Unverified custom domains: use Resend shared sender until DNS is verified
  return 'Talanta Sports City <onboarding@resend.dev>';
}

function escHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

/** Professional ticket confirmation + receipt email (matches downloadable design) */
function buildTicketEmail(order) {
  const fmtKsh = n => 'KSh ' + Number(n).toLocaleString('en-KE');
  const seats = order.qty || 1;
  const SITE = SITE_URL;
  const name = escHtml(order.firstName + ' ' + order.lastName);
  const phoneTail = String(order.phone || '').slice(-4);

  const ticketCards = Array.from({ length: seats }, (_, i) => i + 1).map(n => `
  <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 14px;background:#211D26;border:1px solid #2D2933">
    <tr><td style="padding:16px 18px;border-left:4px solid #0A7A3D">
      <table width="100%" cellpadding="0" cellspacing="0"><tr>
        <td style="vertical-align:top">
          <div style="font-size:10px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#A9A2AD;margin-bottom:6px">Match ticket ${n} of ${seats}</div>
          <div style="font-size:16px;font-weight:800;color:#F5F1EA;margin-bottom:4px">Bayern Munich vs Ajax</div>
          <div style="font-size:12px;color:#CFC7BB;line-height:1.5">Tue 5 Jan 2027 &middot; 11:00<br>Raila Odinga International Stadium, Nairobi</div>
        </td>
        <td style="vertical-align:top;text-align:right;width:110px">
          <div style="display:inline-block;background:#0A7A3D;color:#fff;font-size:18px;font-weight:800;padding:8px 12px">S${escHtml(order.section)}</div>
          <div style="font-size:11px;color:#A9A2AD;margin-top:8px">${escHtml(order.level)}</div>
        </td>
      </tr></table>
      <table width="100%" cellpadding="0" cellspacing="0" style="margin-top:14px;border-top:1px dashed #3A3640">
        <tr>
          <td style="padding-top:12px;font-size:12px;color:#A9A2AD">Guest<br><strong style="color:#F5F1EA">${name}</strong></td>
          <td style="padding-top:12px;font-size:12px;color:#A9A2AD;text-align:right">Reference<br><strong style="color:#F5F1EA;letter-spacing:.08em">${escHtml(order.reference)}</strong></td>
        </tr>
      </table>
    </td></tr>
  </table>`).join('');

  const receiptRows = [
    ['Booking reference', escHtml(order.reference)],
    ['M-Pesa receipt', escHtml(order.receipt || '—')],
    ['Payment method', 'M-Pesa'],
    ['Tickets', seats + ' &times; ' + escHtml(order.level) + ' · Section ' + escHtml(order.section)],
    ['Guest', name],
    ['Amount paid', fmtKsh(order.amount)],
  ];

  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Your Talanta Sports City Tickets</title>
</head>
<body style="margin:0;padding:0;background:#0E0C10;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#F5F1EA">
<table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background:#0E0C10">
<tr><td align="center" style="padding:28px 14px">
<table width="100%" style="max-width:580px;background:#18151C;border:1px solid #2D2933" cellpadding="0" cellspacing="0">
  <tr><td style="padding:16px 24px;background:#0E0C10;border-bottom:1px solid #2D2933">
    <img src="${SITE}/favicon.png" alt="Talanta Sports City" width="36" height="36" style="vertical-align:middle;border-radius:6px">
    <span style="display:inline-block;vertical-align:middle;margin-left:10px;font-size:14px;font-weight:800;color:#F5F1EA">TALANTA SPORTS CITY</span>
  </td></tr>
  <tr><td style="background:#0E0C10;padding:0;position:relative;overflow:hidden;height:168px;text-align:center">
    <img src="${SITE}/brand/stadium-plate-1440.webp" alt="Stadium" width="580" style="width:100%;max-width:580px;height:168px;object-fit:cover;object-position:center 88%;display:block;opacity:0.55">
    <table width="100%" cellpadding="0" cellspacing="0" style="position:absolute;top:0;left:0;right:0;bottom:0">
      <tr><td align="center" valign="middle" style="padding:18px">
        <table cellpadding="0" cellspacing="0" style="margin:0 auto 10px"><tr>
          <td><img src="${SITE}/brand/match/crest-home-360.webp" alt="Bayern" width="48" height="48" style="border-radius:50%;background:#fff;padding:3px;display:block"></td>
          <td style="padding:0 12px;font-size:14px;font-weight:800;color:rgba(255,255,255,.7)">VS</td>
          <td><img src="${SITE}/brand/match/crest-away-360.webp" alt="Ajax" width="48" height="48" style="border-radius:50%;background:#fff;padding:3px;display:block"></td>
        </tr></table>
        <div style="font-size:22px;font-weight:800;color:#fff;text-shadow:0 1px 4px rgba(0,0,0,.85)">Bayern Munich vs Ajax</div>
        <div style="font-size:12px;color:rgba(255,255,255,.8);margin-top:5px">Tue 5 Jan 2027 &middot; 11:00 &middot; Nairobi</div>
      </td></tr>
    </table>
  </td></tr>
  <tr><td style="background:#0A7A3D;padding:13px 24px;text-align:center">
    <span style="font-size:14px;font-weight:700;color:#fff">&#10003; Payment received — your ticket${seats > 1 ? 's are' : ' is'} issued</span>
  </td></tr>
  <tr><td style="padding:26px 24px 8px">
    <p style="margin:0 0 18px;font-size:14px;color:#CFC7BB;line-height:1.6">
      Hi <strong style="color:#F5F1EA">${escHtml(order.firstName)}</strong>, thank you for booking with Talanta Sports City.
      This email is your <strong style="color:#F5F1EA">official ticket</strong> and <strong style="color:#F5F1EA">payment receipt</strong>.
    </p>
    <table width="100%" cellpadding="0" cellspacing="0" style="background:#0E0C10;border:1px solid #2D2933;margin-bottom:22px">
      <tr><td style="padding:18px;text-align:center">
        <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.14em;color:#A9A2AD;margin-bottom:8px">Booking reference</div>
        <div style="font-size:28px;font-weight:800;letter-spacing:.18em;color:#F5F1EA">${escHtml(order.reference)}</div>
      </td></tr>
    </table>
    <div style="font-size:11px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:#A9A2AD;margin:0 0 12px">Your tickets</div>
    ${ticketCards}
    <div style="font-size:11px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:#A9A2AD;margin:8px 0 12px">Payment receipt</div>
    <table width="100%" cellpadding="0" cellspacing="0" style="background:#211D26;border:1px solid #2D2933;margin-bottom:22px">
      <tr><td style="padding:4px 18px 8px">
        ${receiptRows.map(([label, value]) => `
        <table width="100%" cellpadding="0" cellspacing="0"><tr>
          <td style="padding:11px 0;font-size:13px;color:#A9A2AD;border-bottom:1px solid #2D2933;width:42%">${label}</td>
          <td style="padding:11px 0;font-size:13px;font-weight:700;color:#F5F1EA;text-align:right;border-bottom:1px solid #2D2933">${value}</td>
        </tr></table>`).join('')}
      </td></tr>
    </table>
    <table width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 10px"><tr><td align="center">
      <a href="${SITE}/api/ticket?ref=${encodeURIComponent(order.reference)}"
         style="display:inline-block;background:#0A7A3D;color:#fff;text-decoration:none;font-size:15px;font-weight:700;padding:14px 32px">
        Download tickets &amp; receipt &rarr;
      </a>
    </td></tr></table>
    <p style="margin:14px 0 0;font-size:12px;color:#5F5A63;text-align:center;line-height:1.6">
      Also retrievable at the gate with phone ending ···${phoneTail}<br>Gates open 11:00 &middot; Bring a valid ID
    </p>
  </td></tr>
  <tr><td style="background:#141118;padding:14px 24px">
    <div style="font-size:12px;color:#5F5A63;text-align:center">
      <span style="color:#6FD39A">&#10003;</span> Official seller &nbsp;&nbsp;
      <span style="color:#6FD39A">&#10003;</span> Secure M-Pesa &nbsp;&nbsp;
      <span style="color:#6FD39A">&#10003;</span> Ticket by email
    </div>
  </td></tr>
  <tr><td style="padding:18px 24px;border-top:1px solid #2D2933;text-align:center">
    <p style="margin:0 0 6px;font-size:12px;color:#5F5A63">
      Talanta Sports City &middot; Ngong Rd, Nairobi &middot;
      <a href="${SITE}" style="color:#A9A2AD;text-decoration:none">talanta-sportscity.co.ke</a>
    </p>
    <p style="margin:0;font-size:11px;color:#3A3640">&copy; 2026 Talanta Sports City. Sent because you purchased a ticket.</p>
  </td></tr>
</table>
</td></tr></table>
</body></html>`;
}

/** Printable ticket + receipt (same design as email) */
function buildTicketPage(order) {
  const fmtKsh = n => 'KSh ' + Number(n).toLocaleString('en-KE');
  const seats = Array.from({ length: order.qty || 1 }, (_, i) => i + 1);
  const name = escHtml(order.firstName + ' ' + order.lastName);
  const SITE = SITE_URL;
  const issued = order.completedAt
    ? new Date(order.completedAt).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' })
    : new Date().toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' });

  return `<!DOCTYPE html>
<html lang="en"><head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Tickets &amp; Receipt — ${escHtml(order.reference)} | Talanta Sports City</title>
<link rel="icon" href="${SITE}/favicon.png" type="image/png">
<style>
:root{--night:#0E0C10;--card2:#211D26;--line:#2D2933;--ink:#F5F1EA;--muted:#A9A2AD;--body:#CFC7BB;--green:#0A7A3D;--ok:#6FD39A}
*{box-sizing:border-box;margin:0;padding:0}
body{background:var(--night);color:var(--ink);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;padding:28px 16px 48px}
.wrap{max-width:580px;margin:0 auto}
.brand{display:flex;align-items:center;justify-content:space-between;margin-bottom:16px}
.brand-left{display:flex;align-items:center;gap:10px}
.brand img{width:36px;height:36px;border-radius:6px}
.brand-name{font-size:13px;font-weight:800;letter-spacing:.04em}
.brand-tag{font-size:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.hero{position:relative;overflow:hidden;height:160px;border:1px solid var(--line)}
.hero img.bg{width:100%;height:160px;object-fit:cover;object-position:center 88%;opacity:.55;display:block}
.hero-overlay{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:16px}
.crests{display:flex;align-items:center;gap:12px;margin-bottom:8px}
.crests img{width:48px;height:48px;border-radius:50%;background:#fff;padding:3px}
.hero h1{font-size:22px;font-weight:800;text-shadow:0 1px 4px rgba(0,0,0,.85)}
.hero p{font-size:12px;color:rgba(255,255,255,.85);margin-top:4px}
.okbar{background:var(--green);color:#fff;text-align:center;padding:12px;font-size:14px;font-weight:700;margin-bottom:18px}
.refbox{background:var(--night);border:1px solid var(--line);text-align:center;padding:18px;margin-bottom:18px}
.refbox .lbl{font-size:10px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--muted);margin-bottom:8px}
.refbox .val{font-size:28px;font-weight:800;letter-spacing:.18em}
.sec-lbl{font-size:11px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:var(--muted);margin:0 0 10px}
.ticket{background:var(--card2);border:1px solid var(--line);border-left:4px solid var(--green);padding:16px 18px;margin-bottom:12px}
.ticket-top{display:flex;justify-content:space-between;gap:12px}
.ticket-meta{font-size:10px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--muted);margin-bottom:6px}
.ticket-match{font-size:16px;font-weight:800;margin-bottom:4px}
.ticket-info{font-size:12px;color:var(--body)}
.badge{background:var(--green);color:#fff;font-size:18px;font-weight:800;padding:8px 12px;display:inline-block}
.badge-lvl{font-size:11px;color:var(--muted);margin-top:8px;text-align:right}
.ticket-bot{display:flex;justify-content:space-between;margin-top:14px;padding-top:12px;border-top:1px dashed #3A3640;font-size:12px;color:var(--muted)}
.ticket-bot strong{display:block;color:var(--ink);margin-top:2px;letter-spacing:.06em}
.receipt{background:var(--card2);border:1px solid var(--line);padding:4px 18px 10px;margin-bottom:20px}
.row{display:flex;justify-content:space-between;gap:16px;padding:11px 0;border-bottom:1px solid var(--line);font-size:13px}
.row:last-child{border-bottom:0}.row .k{color:var(--muted)}.row .v{font-weight:700;text-align:right}
.actions{display:flex;gap:10px;margin:18px 0 8px}
.btn{flex:1;height:46px;border:0;background:var(--green);color:#fff;font-size:14px;font-weight:700;cursor:pointer}
.btn.ghost{background:transparent;border:1px solid var(--line);color:var(--ink);text-decoration:none;display:flex;align-items:center;justify-content:center}
.assure{background:#141118;border:1px solid var(--line);padding:12px;text-align:center;font-size:12px;color:#5F5A63;margin-bottom:16px}
.assure span{color:var(--ok)}.foot{text-align:center;font-size:12px;color:#5F5A63}.foot a{color:var(--muted);text-decoration:none}
@media print{body{background:#fff;color:#111;padding:0}.actions,.no-print{display:none!important}.ticket,.receipt,.refbox{background:#fff;border-color:#ddd}
.ticket-match,.refbox .val,.row .v,.brand-name,.ticket-bot strong{color:#111}.okbar,.badge{background:#0A7A3D;color:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}}
</style></head><body>
<div class="wrap">
  <div class="brand"><div class="brand-left"><img src="${SITE}/favicon.png" alt=""><div class="brand-name">TALANTA SPORTS CITY</div></div><div class="brand-tag">Official tickets</div></div>
  <div class="hero"><img class="bg" src="${SITE}/brand/stadium-plate-1440.webp" alt="">
    <div class="hero-overlay"><div class="crests">
      <img src="${SITE}/brand/match/crest-home-360.webp" alt="Bayern"><span style="font-weight:800;color:rgba(255,255,255,.7)">VS</span>
      <img src="${SITE}/brand/match/crest-away-360.webp" alt="Ajax"></div>
      <h1>Bayern Munich vs Ajax</h1>
      <p>Tue 5 Jan 2027 · 11:00 · Raila Odinga International Stadium, Nairobi</p>
    </div>
  </div>
  <div class="okbar">✓ Payment received — your ticket${seats.length > 1 ? 's are' : ' is'} issued</div>
  <div class="refbox"><div class="lbl">Booking reference</div><div class="val">${escHtml(order.reference)}</div></div>
  <div class="sec-lbl">Your tickets</div>
  ${seats.map(n => `<div class="ticket"><div class="ticket-top"><div>
    <div class="ticket-meta">Match ticket ${n} of ${seats.length}</div>
    <div class="ticket-match">Bayern Munich vs Ajax</div>
    <div class="ticket-info">Tue 5 Jan 2027 · 11:00<br>Raila Odinga International Stadium, Nairobi</div>
  </div><div style="text-align:right"><div class="badge">S${escHtml(order.section)}</div><div class="badge-lvl">${escHtml(order.level)}</div></div></div>
  <div class="ticket-bot"><div>Guest<strong>${name}</strong></div><div style="text-align:right">Reference<strong>${escHtml(order.reference)}</strong></div></div></div>`).join('')}
  <div class="sec-lbl" style="margin-top:8px">Payment receipt</div>
  <div class="receipt">
    <div class="row"><span class="k">Booking reference</span><span class="v">${escHtml(order.reference)}</span></div>
    <div class="row"><span class="k">M-Pesa receipt</span><span class="v">${escHtml(order.receipt || '—')}</span></div>
    <div class="row"><span class="k">Payment method</span><span class="v">M-Pesa</span></div>
    <div class="row"><span class="k">Tickets</span><span class="v">${seats.length} × ${escHtml(order.level)} · Section ${escHtml(order.section)}</span></div>
    <div class="row"><span class="k">Guest</span><span class="v">${name}</span></div>
    <div class="row"><span class="k">Amount paid</span><span class="v">${fmtKsh(order.amount)}</span></div>
    <div class="row"><span class="k">Issued</span><span class="v">${escHtml(issued)}</span></div>
  </div>
  <div class="actions no-print"><button class="btn" type="button" onclick="window.print()">Print / save PDF</button>
    <a class="btn ghost" href="/account/tickets.html">View in account</a></div>
  <div class="assure"><span>✓</span> Official seller &nbsp;&nbsp;<span>✓</span> Secure M-Pesa &nbsp;&nbsp;<span>✓</span> Present reference at gate</div>
  <p class="foot">Talanta Sports City · Ngong Rd, Nairobi · <a href="${SITE}">talanta-sportscity.co.ke</a></p>
</div></body></html>`;
}


const http = require('http');
const fs   = require('fs');
const path = require('path');

const ROOT = __dirname;
const PORT = parseInt(process.env.PORT || '3000', 10);

/** MIME type map (lowercase extension → Content-Type) */
const MIME = {
  '.html' : 'text/html; charset=utf-8',
  '.css'  : 'text/css',
  '.js'   : 'application/javascript',
  '.json' : 'application/json',
  '.webp' : 'image/webp',
  '.png'  : 'image/png',
  '.jpg'  : 'image/jpeg',
  '.jpeg' : 'image/jpeg',
  '.svg'  : 'image/svg+xml',
  '.ico'  : 'image/x-icon',
  '.gif'  : 'image/gif',
  '.woff2': 'font/woff2',
  '.woff' : 'font/woff',
  '.ttf'  : 'font/ttf',
  '.mp4'  : 'video/mp4',
  '.webm' : 'video/webm',
};

function mime(filePath) {
  // Strip any %3F-encoded query suffix before reading the extension
  const clean = filePath.replace(/%3F.*$/i, '');
  return MIME[path.extname(clean).toLowerCase()] || 'application/octet-stream';
}

function send(res, filePath) {
  const ext = path.extname(filePath.replace(/%3F.*$/i, '')).toLowerCase();
  // In production Cloudflare CDN: immutable for hashed assets, no-cache for HTML
  // In dev: no-cache everything so changes are always picked up
  const isDev = process.env.NODE_ENV !== 'production';
  const immutable = ['.css','.woff2','.woff','.ttf'];
  const longCache = ['.webp','.png','.jpg','.jpeg','.svg','.ico','.gif'];
  let cacheControl;
  if (isDev) {
    cacheControl = 'no-store, no-cache, must-revalidate';
  } else if (immutable.includes(ext)) {
    cacheControl = 'public, max-age=31536000, immutable';
  } else if (longCache.includes(ext)) {
    cacheControl = 'public, max-age=86400, stale-while-revalidate=3600';
  } else {
    cacheControl = 'no-cache';
  }

  res.writeHead(200, {
    'Content-Type': mime(filePath),
    'Access-Control-Allow-Origin': '*',
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff',
  });
  fs.createReadStream(filePath).pipe(res);
}

function exists(p) {
  try { return fs.statSync(p); } catch { return null; }
}

http.createServer(async (req, res) => {
  const parsed = new URL(req.url, `http://localhost:${PORT}`);

  // ── Real payment API (proxies MegaPay + Resend) ──────────────────────────
  if (parsed.pathname.startsWith('/api/')) {
    // Load env
    const ENV = (() => {
      try {
        const lines = require('fs').readFileSync(require('path').join(__dirname, 'worker/.env'), 'utf8').split('\n');
        const e = {};
        lines.forEach(l => { const [k,...v] = l.split('='); if(k&&!k.startsWith('#')) e[k.trim()] = v.join('=').trim(); });
        return e;
      } catch { return {}; }
    })();

    const CORS = { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'application/json' };

    if (req.method === 'OPTIONS') {
      res.writeHead(204, CORS); res.end(); return;
    }

    // ── POST /api/initiate-payment ─────────────────────────────────────────
    if (parsed.pathname === '/api/initiate-payment' && req.method === 'POST') {
      let body = '';
      req.on('data', d => { body += d; });
      req.on('end', async () => {
        try {
          const data = JSON.parse(body);
          if (!data.phone || !data.email || !data.amount) {
            res.writeHead(400, CORS); res.end(JSON.stringify({ error: 'Missing fields' })); return;
          }
          // Format phone
          let phone = String(data.phone).replace(/\D/g,'');
          if (phone.startsWith('0') && phone.length === 10) phone = '254' + phone.slice(1);
          else if (phone.length === 9) phone = '254' + phone;

          const ref = 'TSC-' + Math.random().toString(36).slice(2,8).toUpperCase();
          // Checkout already sends total (unit × qty)
          const amount = Number(data.amount);

          const mpResp = await fetch('https://megapay.co.ke/backend/v1/initiatestk', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              api_key: ENV.MEGAPAY_API_KEY,
              email: ENV.MEGAPAY_EMAIL,
              amount: String(amount),
              msisdn: phone,
              reference: ref,
            }),
          });
          const mp = await mpResp.json();

          if (!mp.transaction_request_id) {
            res.writeHead(502, CORS);
            res.end(JSON.stringify({ error: mp.message || 'STK push failed' }));
            return;
          }

          // Store order in memory (simple Map for dev)
          if (!global._orders) global._orders = new Map();
          global._orders.set(mp.transaction_request_id, {
            reference: ref, txId: mp.transaction_request_id,
            firstName: data.firstName, lastName: data.lastName,
            email: data.email, phone: data.phone,
            section: data.section, level: data.level,
            qty: data.qty || 1, amount,
            status: 'pending', createdAt: Date.now(),
          });

          res.writeHead(200, CORS);
          res.end(JSON.stringify({ success: true, txId: mp.transaction_request_id, reference: ref, totalAmount: amount }));
        } catch(e) {
          res.writeHead(500, CORS); res.end(JSON.stringify({ error: e.message }));
        }
      });
      return;
    }

    // ── GET /api/payment-status ────────────────────────────────────────────
    if (parsed.pathname === '/api/payment-status' && req.method === 'GET') {
      const txId = parsed.searchParams.get('txId');
      if (!txId) { res.writeHead(400, CORS); res.end(JSON.stringify({ error: 'Missing txId' })); return; }

      // Check in-memory store
      const order = global._orders && global._orders.get(txId);
      if (order && order.status === 'completed') {
        res.writeHead(200, CORS);
        res.end(JSON.stringify({ status: 'completed', receipt: order.receipt, amount: order.amount, reference: order.reference }));
        return;
      }

      // Poll MegaPay
      try {
        const mpResp = await fetch('https://megapay.co.ke/backend/v1/transactionstatus', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ api_key: ENV.MEGAPAY_API_KEY, email: ENV.MEGAPAY_EMAIL, transaction_request_id: txId }),
        });
        const mp = await mpResp.json();

        if (mp.TransactionStatus === 'Completed' || mp.ResultCode === '0' || mp.ResultCode === 0) {
          // Update order
          if (order) {
            order.status = 'completed';
            order.receipt = mp.TransactionReceipt || mp.transaction_receipt || '';
            order.completedAt = Date.now();

            // Send confirmation email
            if (ENV.RESEND_API_KEY && order.email) {
              const emailHtml = buildTicketEmail(order);
              fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: { 'Authorization': 'Bearer ' + ENV.RESEND_API_KEY, 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  from: resolveFrom(ENV),
                  to: [order.email],
                  subject: 'Your tickets & receipt — Bayern Munich vs Ajax · 5 Jan 2027 [' + order.reference + ']',
                  html: emailHtml,
                }),
              }).then(r => { if(!r.ok) r.text().then(t => console.error('Resend error:', t)); })
                .catch(e => console.error('Email send failed:', e));
            }
          }
          res.writeHead(200, CORS);
          res.end(JSON.stringify({ status: 'completed', receipt: mp.TransactionReceipt, amount: order ? order.amount : 0, reference: order ? order.reference : '' }));
        } else {
          res.writeHead(200, CORS);
          res.end(JSON.stringify({ status: 'pending' }));
        }
      } catch(e) {
        res.writeHead(200, CORS); res.end(JSON.stringify({ status: 'pending' }));
      }
      return;
    }

    // ── POST /api/webhook ──────────────────────────────────────────────────
    if (parsed.pathname === '/api/webhook' && req.method === 'POST') {
      let body = '';
      req.on('data', d => { body += d; });
      req.on('end', () => {
        try {
          const payload = JSON.parse(body);
          const txId = payload.TransactionID;
          const order = global._orders && global._orders.get(txId);
          if (order && payload.ResponseCode === 0) {
            order.status = 'completed';
            order.receipt = payload.TransactionReceipt;
          }
        } catch {}
        res.writeHead(200); res.end('OK');
      });
      return;
    }

    // ── GET /api/ticket ────────────────────────────────────────────────────
    if (parsed.pathname === '/api/ticket' && req.method === 'GET') {
      const ref = parsed.searchParams.get('ref');
      let found = null;
      if (global._orders) global._orders.forEach(o => { if (o.reference === ref) found = o; });
      if (!found || found.status !== 'completed') {
        res.writeHead(404, CORS); res.end(JSON.stringify({ error: 'Ticket not found or payment pending' })); return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store' });
      res.end(buildTicketPage(found));
      return;
    }

    res.writeHead(404, CORS); res.end(JSON.stringify({ error: 'Not found' }));
    return;
  }


  // Decoded path (normal case)
  let decoded = decodeURIComponent(parsed.pathname);
  if (decoded === '/') decoded = '/index.html';

  // Raw path — wget saves files with literal %3F in the name
  let raw = parsed.pathname;
  if (raw === '/') raw = '/index.html';

  // Helpers
  const tryFile = (p) => {
    const stat = exists(p);
    return stat && !stat.isDirectory() ? p : null;
  };

  // 1. Decoded path as-is
  let file = tryFile(path.join(ROOT, decoded));

  // 2. Raw (encoded) path — matches wget-downloaded assets like
  //    chunk.js%3Fdpl=...css  or  font.woff2%3Fdpl=...
  if (!file) file = tryFile(path.join(ROOT, raw));

  // 2b. /media/... → /_next/static/media/... (CSS @font-face relative path fix)
  if (!file && (decoded.startsWith('/media/') || raw.startsWith('/media/'))) {
    // Try decoded path first
    const redirected = decoded.replace('/media/', '/_next/static/media/');
    file = tryFile(path.join(ROOT, redirected));
    // Try with %3F-encoded query string (how files are actually saved on disk)
    if (!file && parsed.search) {
      const qs = parsed.search.slice(1);
      const withQs = path.join(ROOT, redirected + '%3F' + qs);
      file = tryFile(withQs);
    }
    // Try raw path
    if (!file) file = tryFile(path.join(ROOT, raw.replace('/media/', '/_next/static/media/')));
  }

  // 3. Directory index
  if (!file) {
    file = tryFile(path.join(ROOT, decoded, 'index.html'));
  }

  // 4. %3F + query string as suffix (e.g. /path?foo=bar → /path%3Ffoo=bar)
  if (!file && parsed.search) {
    const qs = parsed.search.slice(1);
    file = tryFile(path.join(ROOT, decoded + '%3F' + qs));
    if (!file) file = tryFile(path.join(ROOT, decoded + '%3F' + qs + '.css'));
  }

  if (file) return send(res, file);

  // 404
  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end(`404 Not found: ${req.url}`);

}).listen(PORT, () => {
  console.log(`\n  Talanta Sports City`);
  console.log(`  ───────────────────────────────────`);
  console.log(`  Local:  http://localhost:${PORT}/`);
  console.log(`  Match:  http://localhost:${PORT}/events/fc-bayern-munchen-vs-afc-ajax/seats.html`);
  console.log(`  Press Ctrl+C to stop.\n`);
});
