/**
 * Printable ticket + receipt HTML — same design language as the email.
 * Images use same-origin relative paths so they load on workers.dev and custom domains.
 */

export interface TicketData {
  reference: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  section: string;
  level: string;
  qty: number;
  items?: Array<{ section: string; level: string; qty: number }>;
  amount: number;
  receipt: string;
  matchDate: string;
  issuedAt: string;
  siteUrl?: string;
}

function esc(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtKsh(n: number): string {
  return 'KSh ' + Number(n).toLocaleString('en-KE');
}

export function generateTicketHtml(t: TicketData): string {
  const seats: Array<{ section: string; level: string }> = [];
  if (Array.isArray(t.items) && t.items.length) {
    for (const it of t.items) {
      const q = Math.max(1, Number(it.qty) || 1);
      for (let i = 0; i < q; i++) seats.push({ section: it.section || t.section, level: it.level || t.level });
    }
  }
  if (!seats.length) {
    for (let i = 0; i < (t.qty || 1); i++) seats.push({ section: t.section, level: t.level });
  }
  const name = esc(`${t.firstName} ${t.lastName}`);
  // Relative paths = always load from the host serving this ticket page
  const asset = (path: string) => path;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>Tickets &amp; Receipt — ${esc(t.reference)} | Talanta Sports City</title>
<link rel="icon" href="${asset('/favicon.png')}" type="image/png">
<style>
  :root{--night:#0E0C10;--card:#18151C;--card2:#211D26;--line:#2D2933;--ink:#F5F1EA;--muted:#A9A2AD;--body:#CFC7BB;--green:#0A7A3D;--ok:#6FD39A}
  *{box-sizing:border-box;margin:0;padding:0}
  body{background:var(--night);color:var(--ink);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;padding:28px 16px 48px;line-height:1.45}
  .wrap{max-width:580px;margin:0 auto}
  .brand{display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;padding:0 2px}
  .brand-left{display:flex;align-items:center;gap:10px}
  .brand img{width:36px;height:36px;border-radius:6px;object-fit:cover;background:#fff}
  .brand-name{font-size:13px;font-weight:800;letter-spacing:.04em}
  .brand-tag{font-size:10px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
  .hero{position:relative;overflow:hidden;height:160px;background:var(--night);border:1px solid var(--line);margin-bottom:0}
  .hero img.bg{width:100%;height:160px;object-fit:cover;object-position:center 88%;opacity:.55;display:block}
  .hero-overlay{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:16px}
  .crests{display:flex;align-items:center;gap:12px;margin-bottom:8px}
  .crests img{width:48px;height:48px;border-radius:50%;background:#fff;padding:3px;object-fit:contain}
  .crests span{font-size:13px;font-weight:800;color:rgba(255,255,255,.7)}
  .hero h1{font-size:22px;font-weight:800;letter-spacing:-.01em;text-shadow:0 1px 4px rgba(0,0,0,.85)}
  .hero p{font-size:12px;color:rgba(255,255,255,.85);margin-top:4px;text-shadow:0 1px 3px rgba(0,0,0,.85)}
  .okbar{background:var(--green);color:#fff;text-align:center;padding:12px 16px;font-size:14px;font-weight:700;margin-bottom:18px}
  .refbox{background:var(--night);border:1px solid var(--line);text-align:center;padding:18px;margin-bottom:18px}
  .refbox .lbl{font-size:10px;font-weight:700;letter-spacing:.14em;text-transform:uppercase;color:var(--muted);margin-bottom:8px}
  .refbox .val{font-size:28px;font-weight:800;letter-spacing:.18em;font-variant-numeric:tabular-nums}
  .sec-lbl{font-size:11px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:var(--muted);margin:0 0 10px}
  .ticket{background:var(--card2);border:1px solid var(--line);border-left:4px solid var(--green);padding:16px 18px;margin-bottom:12px}
  .ticket-top{display:flex;justify-content:space-between;gap:12px}
  .ticket-meta{font-size:10px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:var(--muted);margin-bottom:6px}
  .ticket-match{font-size:16px;font-weight:800;margin-bottom:4px}
  .ticket-info{font-size:12px;color:var(--body)}
  .badge{background:var(--green);color:#fff;font-size:18px;font-weight:800;padding:8px 12px;letter-spacing:.04em;display:inline-block}
  .badge-lvl{font-size:11px;color:var(--muted);margin-top:8px;text-align:right}
  .ticket-bot{display:flex;justify-content:space-between;margin-top:14px;padding-top:12px;border-top:1px dashed #3A3640;font-size:12px;color:var(--muted)}
  .ticket-bot strong{display:block;color:var(--ink);margin-top:2px;letter-spacing:.06em}
  .receipt{background:var(--card2);border:1px solid var(--line);padding:4px 18px 10px;margin-bottom:20px}
  .row{display:flex;justify-content:space-between;gap:16px;padding:11px 0;border-bottom:1px solid var(--line);font-size:13px}
  .row:last-child{border-bottom:0}
  .row .k{color:var(--muted)}
  .row .v{font-weight:700;text-align:right}
  .actions{display:flex;gap:10px;margin:18px 0 8px}
  .btn{flex:1;height:46px;border:0;background:var(--green);color:#fff;font-size:14px;font-weight:700;cursor:pointer;text-decoration:none;display:flex;align-items:center;justify-content:center}
  .btn.ghost{background:transparent;border:1px solid var(--line);color:var(--ink)}
  .assure{background:#141118;border:1px solid var(--line);padding:12px;text-align:center;font-size:12px;color:#5F5A63;margin-bottom:16px}
  .assure span{color:var(--ok)}
  .foot{text-align:center;font-size:12px;color:#5F5A63}
  .foot a{color:var(--muted);text-decoration:none}
  @media print{
    body{background:#fff;color:#111;padding:0}
    .actions,.no-print{display:none!important}
    .wrap{max-width:100%}
    .hero,.okbar,.refbox,.ticket,.receipt,.assure{border-color:#ddd}
    .ticket,.receipt,.refbox{background:#fff}
    .ticket-match,.refbox .val,.row .v,.brand-name,.ticket-bot strong{color:#111}
    .ticket-info,.row .k,.ticket-meta,.sec-lbl,.refbox .lbl,.badge-lvl,.foot{color:#555}
    .okbar,.badge{background:#0A7A3D;color:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  }
</style>
</head>
<body>
<div class="wrap">
  <div class="brand">
    <div class="brand-left">
      <img src="${asset('/favicon.png')}" alt="Talanta Sports City" width="36" height="36">
      <div class="brand-name">TALANTA SPORTS CITY</div>
    </div>
    <div class="brand-tag">Official tickets</div>
  </div>

  <div class="hero">
    <img class="bg" src="${asset('/brand/stadium-plate-1440.webp')}" alt="Raila Odinga International Stadium" width="580" height="160">
    <div class="hero-overlay">
      <div class="crests">
        <img src="${asset('/brand/match/crest-home-360.webp')}" alt="Bayern Munich" width="48" height="48">
        <span>VS</span>
        <img src="${asset('/brand/match/crest-away-360.webp')}" alt="Ajax" width="48" height="48">
      </div>
      <h1>Bayern Munich vs Ajax</h1>
      <p>Tue 5 Jan 2027 · 11:00 · Raila Odinga International Stadium, Nairobi</p>
    </div>
  </div>
  <div class="okbar">✓ Payment received — your ticket${seats.length > 1 ? 's are' : ' is'} issued</div>

  <div class="refbox">
    <div class="lbl">Booking reference</div>
    <div class="val">${esc(t.reference)}</div>
  </div>

  <div class="sec-lbl">Your tickets</div>
  ${seats
    .map(
      (seat, idx) => `
  <div class="ticket">
    <div class="ticket-top">
      <div>
        <div class="ticket-meta">Match ticket ${idx + 1} of ${seats.length}</div>
        <div class="ticket-match">Bayern Munich vs Ajax</div>
        <div class="ticket-info">Tue 5 Jan 2027 · 11:00<br>Raila Odinga International Stadium, Nairobi</div>
      </div>
      <div style="text-align:right">
        <div class="badge">S${esc(seat.section)}</div>
        <div class="badge-lvl">${esc(seat.level)}</div>
      </div>
    </div>
    <div class="ticket-bot">
      <div>Guest<strong>${name}</strong></div>
      <div style="text-align:right">Reference<strong>${esc(t.reference)}</strong></div>
    </div>
  </div>`
    )
    .join('')}

  <div class="sec-lbl" style="margin-top:8px">Payment receipt</div>
  <div class="receipt">
    <div class="row"><span class="k">Booking reference</span><span class="v">${esc(t.reference)}</span></div>
    <div class="row"><span class="k">M-Pesa receipt</span><span class="v">${esc(t.receipt || '—')}</span></div>
    <div class="row"><span class="k">Payment method</span><span class="v">M-Pesa</span></div>
    <div class="row"><span class="k">Tickets</span><span class="v">${seats.length} × ${esc(t.level)} · Section ${esc(t.section)}</span></div>
    <div class="row"><span class="k">Guest</span><span class="v">${name}</span></div>
    <div class="row"><span class="k">Email</span><span class="v">${esc(t.email)}</span></div>
    <div class="row"><span class="k">Issued</span><span class="v">${esc(t.issuedAt)}</span></div>
    <div class="row"><span class="k">Amount paid</span><span class="v">${fmtKsh(t.amount)}</span></div>
  </div>

  <div class="actions no-print">
    <button class="btn" type="button" onclick="window.print()">Print / save PDF</button>
    <a class="btn ghost" href="/account/tickets.html">View in account</a>
  </div>

  <div class="assure">
    <span>✓</span> Official seller &nbsp;&nbsp;
    <span>✓</span> Secure M-Pesa &nbsp;&nbsp;
    <span>✓</span> Present reference at gate
  </div>

  <p class="foot">
    Talanta Sports City · Ngong Rd, Nairobi ·
    <a href="/">talanta-sportscity.com</a><br>
    Gates open 11:00 · Bring a valid ID · Issued ${esc(t.issuedAt)}
  </p>
</div>
</body>
</html>`;
}
