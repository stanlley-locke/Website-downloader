/**
 * Resend email — professional ticket confirmation + receipt
 * Design matches the downloadable ticket/receipt HTML.
 */

const RESEND_API = 'https://api.resend.com/emails';
const FALLBACK_FROM = 'Talanta Sports City <onboarding@resend.dev>';

export interface TicketEmailData {
  to: string;
  firstName: string;
  lastName: string;
  section: string;
  level: string;
  qty: number;
  items?: Array<{ section: string; level: string; qty: number }>;
  amount: number;
  receipt: string;
  reference: string;
  matchDate: string;
  phone: string;
  siteUrl?: string;
}

export interface SendEmailResult {
  ok: boolean;
  id?: string;
  error?: string;
  from?: string;
}

function fmtKsh(n: number): string {
  return 'KSh ' + Number(n).toLocaleString('en-KE');
}

function esc(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function resolveFrom(fromEmail: string): string {
  if (!fromEmail) return FALLBACK_FROM;
  if (fromEmail.includes('<')) return fromEmail;
  return `Talanta Sports City <${fromEmail}>`;
}

/** Shared professional ticket + receipt email HTML */
export function buildEmailHtml(d: TicketEmailData): string {
  const SITE = (d.siteUrl || 'https://talanta-ticketing.jeanettetattoos.workers.dev').replace(/\/$/, '');
  const seatList: Array<{ section: string; level: string }> = [];
  if (Array.isArray(d.items) && d.items.length) {
    for (const it of d.items) {
      const q = Math.max(1, Number(it.qty) || 1);
      for (let i = 0; i < q; i++) seatList.push({ section: it.section || d.section, level: it.level || d.level });
    }
  }
  if (!seatList.length) {
    for (let i = 0; i < (d.qty || 1); i++) seatList.push({ section: d.section, level: d.level });
  }
  const seats = seatList.length;
  const name = esc(`${d.firstName} ${d.lastName}`);
  const phoneTail = String(d.phone || '').slice(-4);

  const ticketCards = seatList
    .map(
      (seat, idx) => `
  <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 14px;background:#211D26;border:1px solid #2D2933">
    <tr>
      <td style="padding:16px 18px;border-left:4px solid #0A7A3D">
        <table width="100%" cellpadding="0" cellspacing="0">
          <tr>
            <td style="vertical-align:top">
              <div style="font-size:10px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:#A9A2AD;margin-bottom:6px">Match ticket ${idx + 1} of ${seats}</div>
              <div style="font-size:16px;font-weight:800;color:#F5F1EA;margin-bottom:4px">Bayern Munich vs Ajax</div>
              <div style="font-size:12px;color:#CFC7BB;line-height:1.5">Tue 5 Jan 2027 &middot; 11:00<br>Raila Odinga International Stadium, Nairobi</div>
            </td>
            <td style="vertical-align:top;text-align:right;width:110px">
              <div style="display:inline-block;background:#0A7A3D;color:#fff;font-size:18px;font-weight:800;padding:8px 12px;letter-spacing:.04em">S${esc(seat.section)}</div>
              <div style="font-size:11px;color:#A9A2AD;margin-top:8px">${esc(seat.level)}</div>
            </td>
          </tr>
        </table>
        <table width="100%" cellpadding="0" cellspacing="0" style="margin-top:14px;border-top:1px dashed #3A3640">
          <tr>
            <td style="padding-top:12px;font-size:12px;color:#A9A2AD">Guest<br><strong style="color:#F5F1EA">${name}</strong></td>
            <td style="padding-top:12px;font-size:12px;color:#A9A2AD;text-align:right">Reference<br><strong style="color:#F5F1EA;letter-spacing:.08em">${esc(d.reference)}</strong></td>
          </tr>
        </table>
      </td>
    </tr>
  </table>`
    )
    .join('');

  const receiptRows: Array<[string, string]> = [
    ['Booking reference', esc(d.reference)],
    ['M-Pesa receipt', esc(d.receipt || '—')],
    ['Payment method', 'M-Pesa'],
    ['Tickets', `${seats} &times; ${esc(d.level)} · Section ${esc(d.section)}`],
    ['Guest', name],
    ['Amount paid', fmtKsh(d.amount)],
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

<table width="100%" style="max-width:580px;background:#18151C;border:1px solid #2D2933" cellpadding="0" cellspacing="0" role="presentation">

  <tr>
    <td style="padding:16px 24px;background:#0E0C10;border-bottom:1px solid #2D2933">
      <table width="100%" cellpadding="0" cellspacing="0">
        <tr>
          <td style="vertical-align:middle">
            <img src="${SITE}/favicon.png" alt="Talanta Sports City" width="36" height="36" style="display:inline-block;vertical-align:middle;border-radius:6px">
            <span style="display:inline-block;vertical-align:middle;margin-left:10px;font-size:14px;font-weight:800;letter-spacing:.02em;color:#F5F1EA">TALANTA SPORTS CITY</span>
          </td>
          <td style="text-align:right;font-size:11px;color:#A9A2AD;font-weight:700;letter-spacing:.06em;text-transform:uppercase">Official tickets</td>
        </tr>
      </table>
    </td>
  </tr>

  <tr>
    <td style="background:#0E0C10;padding:0;overflow:hidden;height:168px;text-align:center;position:relative">
      <img src="${SITE}/brand/stadium-plate-1440.webp" alt="Raila Odinga International Stadium" width="580" style="width:100%;max-width:580px;height:168px;object-fit:cover;object-position:center 88%;display:block;opacity:0.55">
      <table width="100%" cellpadding="0" cellspacing="0" style="position:absolute;top:0;left:0;right:0;bottom:0">
        <tr><td align="center" valign="middle" style="padding:18px">
          <table cellpadding="0" cellspacing="0" style="margin:0 auto 10px">
            <tr>
              <td><img src="${SITE}/brand/match/crest-home-360.webp" alt="Bayern Munich" width="48" height="48" style="border-radius:50%;background:#fff;padding:3px;display:block"></td>
              <td style="padding:0 12px;font-size:14px;font-weight:800;color:rgba(255,255,255,.7);vertical-align:middle">VS</td>
              <td><img src="${SITE}/brand/match/crest-away-360.webp" alt="Ajax" width="48" height="48" style="border-radius:50%;background:#fff;padding:3px;display:block"></td>
            </tr>
          </table>
          <div style="font-size:22px;font-weight:800;color:#fff;letter-spacing:-.01em;text-shadow:0 1px 4px rgba(0,0,0,.85)">Bayern Munich vs Ajax</div>
          <div style="font-size:12px;color:rgba(255,255,255,.8);margin-top:5px;text-shadow:0 1px 3px rgba(0,0,0,.85)">Tue 5 Jan 2027 &middot; 11:00 &middot; Nairobi</div>
        </td></tr>
      </table>
    </td>
  </tr>

  <tr>
    <td style="background:#0A7A3D;padding:13px 24px;text-align:center">
      <span style="font-size:14px;font-weight:700;color:#fff">&#10003; Payment received — your ticket${seats > 1 ? 's are' : ' is'} issued</span>
    </td>
  </tr>

  <tr>
    <td style="padding:26px 24px 8px">
      <p style="margin:0 0 18px;font-size:14px;color:#CFC7BB;line-height:1.6">
        Hi <strong style="color:#F5F1EA">${esc(d.firstName)}</strong>, thank you for booking with Talanta Sports City.
        This email is your <strong style="color:#F5F1EA">official ticket</strong> and <strong style="color:#F5F1EA">payment receipt</strong>. Present your booking reference at the gate.
      </p>
      <table width="100%" cellpadding="0" cellspacing="0" style="background:#0E0C10;border:1px solid #2D2933;margin-bottom:22px">
        <tr>
          <td style="padding:18px;text-align:center">
            <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.14em;color:#A9A2AD;margin-bottom:8px">Booking reference</div>
            <div style="font-size:28px;font-weight:800;letter-spacing:.18em;color:#F5F1EA;font-variant-numeric:tabular-nums">${esc(d.reference)}</div>
          </td>
        </tr>
      </table>

      <div style="font-size:11px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:#A9A2AD;margin:0 0 12px">Your tickets</div>
      ${ticketCards}

      <div style="font-size:11px;font-weight:800;letter-spacing:.1em;text-transform:uppercase;color:#A9A2AD;margin:8px 0 12px">Payment receipt</div>
      <table width="100%" cellpadding="0" cellspacing="0" style="background:#211D26;border:1px solid #2D2933;margin-bottom:22px">
        <tr><td style="padding:4px 18px 8px">
          ${receiptRows
            .map(
              ([label, value]) => `
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td style="padding:11px 0;font-size:13px;color:#A9A2AD;border-bottom:1px solid #2D2933;width:42%">${label}</td>
              <td style="padding:11px 0;font-size:13px;font-weight:700;color:#F5F1EA;text-align:right;border-bottom:1px solid #2D2933">${value}</td>
            </tr>
          </table>`
            )
            .join('')}
        </td></tr>
      </table>

      <table width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 10px">
        <tr>
          <td align="center">
            <a href="${SITE}/api/ticket?ref=${encodeURIComponent(d.reference)}"
               style="display:inline-block;background:#0A7A3D;color:#fff;text-decoration:none;font-size:15px;font-weight:700;padding:14px 32px;text-align:center">
              Download tickets &amp; receipt &rarr;
            </a>
          </td>
        </tr>
      </table>

      <p style="margin:14px 0 0;font-size:12px;color:#5F5A63;text-align:center;line-height:1.6">
        Also retrievable at the gate with phone ending ···${phoneTail}<br>
        Gates open 11:00 &middot; Bring a valid ID
      </p>
    </td>
  </tr>

  <tr>
    <td style="background:#141118;padding:14px 24px">
      <div style="font-size:12px;color:#5F5A63;text-align:center">
        <span style="color:#6FD39A">&#10003;</span> Official seller &nbsp;&nbsp;
        <span style="color:#6FD39A">&#10003;</span> Secure M-Pesa &nbsp;&nbsp;
        <span style="color:#6FD39A">&#10003;</span> Ticket by email
      </div>
    </td>
  </tr>

  <tr>
    <td style="padding:18px 24px;border-top:1px solid #2D2933;text-align:center">
      <p style="margin:0 0 6px;font-size:12px;color:#5F5A63">
        Talanta Sports City &middot; Ngong Rd, Nairobi &middot;
        <a href="${SITE}" style="color:#A9A2AD;text-decoration:none">${SITE.replace(/^https?:\/\//, '')}</a>
      </p>
      <p style="margin:0;font-size:11px;color:#3A3640">
        &copy; 2026 Talanta Sports City. Sent because you purchased a ticket.
      </p>
    </td>
  </tr>

</table>
</td></tr>
</table>
</body>
</html>`;
}

async function postResend(
  apiKey: string,
  from: string,
  data: TicketEmailData
): Promise<SendEmailResult> {
  const res = await fetch(RESEND_API, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from,
      to: [data.to],
      subject: `Your tickets & receipt — Bayern Munich vs Ajax · 5 Jan 2027 [${data.reference}]`,
      html: buildEmailHtml(data),
    }),
  });
  const raw = await res.text();
  let parsed: { id?: string; message?: string } = {};
  try {
    parsed = JSON.parse(raw);
  } catch {
    /* ignore */
  }
  if (!res.ok) {
    return { ok: false, error: parsed.message || raw || `HTTP ${res.status}`, from };
  }
  return { ok: true, id: parsed.id, from };
}

export async function sendTicketConfirmation(
  resendApiKey: string,
  fromEmail: string,
  data: TicketEmailData
): Promise<SendEmailResult> {
  try {
    const primary = resolveFrom(fromEmail);
    let result = await postResend(resendApiKey, primary, data);

    // Retry once with Resend's shared sender if custom domain isn't verified
    if (!result.ok && primary !== FALLBACK_FROM) {
      console.error('Resend primary failed:', result.error);
      result = await postResend(resendApiKey, FALLBACK_FROM, data);
    }

    if (!result.ok) {
      console.error('Resend error:', result.error);
    }
    return result;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error('sendTicketConfirmation failed:', msg);
    return { ok: false, error: msg };
  }
}
