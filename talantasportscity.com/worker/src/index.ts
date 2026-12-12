/**
 * Talanta Sports City — Cloudflare Worker
 * API (PesaFlux by default, MegaPay optional) + static site for talanta-sportscity.com
 */

import { initiateStkPush, checkTransactionStatus, formatPhone, providerName, ProviderId } from './payments';
import { sendTicketConfirmation } from './email';
import { generateTicketHtml, TicketData } from './ticket';
import { routeAdmin } from './admin';
import { addEmailLog, credsFor, getPrices, getSettings } from './config';

export interface Env {
  PAYMENTS: KVNamespace;
  ASSETS?: Fetcher;
  MEGAPAY_API_KEY: string;
  MEGAPAY_EMAIL: string;
  PESAFLUX_API_KEY?: string;
  PESAFLUX_EMAIL?: string;
  PAYMENT_PROVIDER?: string;
  ADMIN_PASSWORD?: string;
  RESEND_API_KEY: string;
  FROM_EMAIL: string;
  SITE_URL: string;
}

const SERVICE_FEE = 0;
const SITE = 'https://talanta-sportscity.com';

const ALLOWED_ORIGINS = [
  SITE,
  'https://www.talanta-sportscity.com',
  'https://talanta-sportscity.co.ke',
  'https://www.talanta-sportscity.co.ke',
  'http://localhost:8080',
  'http://localhost:3000',
  'http://127.0.0.1:8080',
  'http://127.0.0.1:3000',
];

function corsHeaders(origin: string): Record<string, string> {
  const allow = ALLOWED_ORIGINS.includes(origin) ? origin : SITE;
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

function json(data: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      ...extraHeaders,
    },
  });
}

function makeReference(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let r = 'TSC-';
  for (let i = 0; i < 6; i++) r += chars[Math.floor(Math.random() * chars.length)];
  return r;
}

async function issueTicketEmail(
  env: Env,
  order: {
    email?: string;
    emailSent?: boolean;
    emailError?: string;
    firstName: string;
    lastName: string;
    section: string;
    level: string;
    qty: number;
    items?: Array<{ section: string; level: string; qty: number }>;
    totalAmount: number;
    reference: string;
    phone: string;
    receipt?: string;
  },
  receipt: string
): Promise<void> {
  if (order.emailSent || !order.email) return;
  const settings = await getSettings(env);
  const subject = `Your tickets & receipt — Bayern Munich vs Ajax · 5 Jan 2027 [${order.reference}]`;
  if (!settings.resendApiKey) {
    order.emailError = 'Resend is not configured';
    await addEmailLog(env, { to: order.email, subject, reference: order.reference, status: 'skipped', error: order.emailError });
    return;
  }
  const mailed = await sendTicketConfirmation(settings.resendApiKey, settings.fromEmail, {
    to: order.email,
    firstName: order.firstName,
    lastName: order.lastName,
    section: order.section,
    level: order.level,
    qty: order.qty,
    items: order.items,
    amount: order.totalAmount,
    receipt: receipt || order.receipt || '',
    reference: order.reference,
    matchDate: 'Tue 5 Jan 2027',
    phone: order.phone,
    siteUrl: env.SITE_URL,
  });
  order.emailSent = mailed.ok;
  order.emailError = mailed.ok ? undefined : mailed.error;
  await addEmailLog(env, {
    to: order.email,
    subject,
    reference: order.reference,
    status: mailed.ok ? 'sent' : 'failed',
    error: mailed.error,
  });
}

function formatDate(d: Date): string {
  return d.toLocaleDateString('en-KE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Africa/Nairobi',
  });
}

function securityHeaders(isHtml = false): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Frame-Options': 'SAMEORIGIN',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
  };
  // Explicit CSP so Chrome “saved page” quirks / defaults can’t block seat-map scripts
  if (isHtml) {
    headers['Content-Security-Policy'] = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data:",
      "connect-src 'self' https://api.pesaflux.co.ke https://megapay.co.ke https://api.resend.com",
      "frame-src 'self' https://www.google.com https://maps.google.com",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; ');
  }
  return headers;
}

async function assetFetch(env: Env, request: Request, path: string, search = ''): Promise<Response> {
  const u = new URL(request.url);
  u.pathname = path;
  u.search = search;
  return env.ASSETS!.fetch(new Request(u.toString(), request));
}

async function serveAssets(request: Request, env: Env): Promise<Response> {
  if (!env.ASSETS) {
    return json({ error: 'Not found' }, 404);
  }

  const url = new URL(request.url);
  let res = await env.ASSETS.fetch(request);

  // wget quirk fallback: /file.css?dpl=... → look up clean /file.css
  if (res.status === 404 && url.search) {
    res = await assetFetch(env, request, url.pathname, '');
  }

  // /media/... → /_next/static/media/... (CSS @font-face relative paths)
  if (res.status === 404 && url.pathname.startsWith('/media/')) {
    res = await assetFetch(env, request, '/_next/static' + url.pathname, '');
  }

  // Clean URL fallbacks: /about → /about.html
  if (res.status === 404 && !url.pathname.includes('.') && !url.pathname.endsWith('/')) {
    res = await assetFetch(env, request, url.pathname + '.html', '');
  }

  const path = url.pathname;
  const isHtml =
    res.headers.get('content-type')?.includes('text/html') ||
    path.endsWith('.html') ||
    path === '/' ||
    (!path.includes('.') && res.status === 200);

  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(securityHeaders(isHtml))) headers.set(k, v);

  if (isHtml) {
    headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
  } else if (/\.(css|js|woff2?|ttf)$/i.test(path)) {
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');
  } else if (/\.(webp|png|jpg|jpeg|svg|ico|gif)$/i.test(path)) {
    headers.set('Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800');
  }

  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin') || '';
    const cors = corsHeaders(origin);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    const adminResponse = await routeAdmin(request, env, url, cors);
    if (adminResponse) return adminResponse;

    // ── POST /api/initiate-payment ────────────────────────────────────────────
    if (request.method === 'POST' && url.pathname === '/api/initiate-payment') {
      try {
        const body = (await request.json()) as {
          amount: number;
          phone: string;
          email: string;
          firstName: string;
          lastName: string;
          section?: string;
          level?: string;
          qty?: number;
          tierIndex?: number;
          items?: Array<{ tierIndex: number; section: string; qty: number }>;
        };

        const tiers = await getPrices(env);
        const rawItems = Array.isArray(body.items) && body.items.length
          ? body.items
          : [{ tierIndex: Number(body.tierIndex), section: String(body.section || ''), qty: Number(body.qty) }];

        if (!body.phone || !body.email || !body.firstName || !rawItems.length || rawItems.length > 20) {
          return json({ error: 'Missing required fields' }, 400, cors);
        }

        const cleanItems: Array<{ tierIndex: number; section: string; level: string; unitPrice: number; qty: number }> = [];
        let totalQty = 0;
        let itemsTotal = 0;
        for (const it of rawItems) {
          const q = Math.round(Number(it.qty) || 1);
          const t = tiers[Number(it.tierIndex)];
          if (!t || q < 1 || q > 10) {
            return json({ error: 'Invalid seat selection' }, 400, cors);
          }
          if (t.enabled === false) {
            return json({ error: `${t.level} is currently disabled. Refresh the page and choose another section.` }, 409, cors);
          }
          const sec = t.sections.includes(String(it.section)) ? String(it.section) : (t.sections[0] || String(it.section || ''));
          cleanItems.push({ tierIndex: Number(it.tierIndex), section: sec, level: t.level, unitPrice: t.price, qty: q });
          totalQty += q;
          itemsTotal += t.price * q;
        }

        if (totalQty < 1 || totalQty > 20) {
          return json({ error: 'You can book between 1 and 20 seats per order' }, 400, cors);
        }
        const totalAmount = itemsTotal + SERVICE_FEE;
        if (Number(body.amount) !== itemsTotal) {
          return json({ error: 'Ticket prices were updated. Refresh the page and try again.' }, 409, cors);
        }
        const phone = formatPhone(body.phone);
        if (phone.length !== 12 || !phone.startsWith('254')) {
          return json({ error: 'Enter a valid Kenyan phone number' }, 400, cors);
        }

        const settings = await getSettings(env);
        const provider = settings.provider;
        const creds = credsFor(settings, provider);
        if (!creds.apiKey || !creds.email) {
          return json({ error: `${providerName(provider)} is not configured. Add the API key in the dashboard.` }, 503, cors);
        }

        const reference = makeReference();
        const result = await initiateStkPush(creds, {
          amount: totalAmount,
          phone,
          reference,
        });

        if (!result.success) {
          return json({ error: result.message || 'Payment initiation failed' }, 502, cors);
        }

        const section = cleanItems.length === 1
          ? cleanItems[0].section
          : cleanItems.map((i) => (i.qty > 1 ? `${i.section} (×${i.qty})` : i.section)).join(', ');
        const level = [...new Set(cleanItems.map((i) => i.level))].join(' + ');
        const orderData = {
          reference,
          txId: result.txId,
          provider,
          firstName: String(body.firstName).slice(0, 60),
          lastName: String(body.lastName || '').slice(0, 60),
          email: String(body.email).slice(0, 120),
          phone,
          section,
          level,
          qty: totalQty,
          unitAmount: cleanItems[0].unitPrice,
          totalAmount,
          items: cleanItems,
          status: 'pending',
          createdAt: new Date().toISOString(),
        };

        await env.PAYMENTS.put(`tx:${result.txId}`, JSON.stringify(orderData), { expirationTtl: 86400 * 7 });
        await env.PAYMENTS.put(`ref:${reference}`, result.txId, { expirationTtl: 86400 * 30 });

        return json({ success: true, txId: result.txId, reference, totalAmount, provider }, 200, cors);
      } catch (err) {
        console.error('initiate-payment error:', err);
        return json({ error: 'Internal server error' }, 500, cors);
      }
    }

    // ── GET /api/payment-status?txId=XXX ────────────────────────────────────
    if (request.method === 'GET' && url.pathname === '/api/payment-status') {
      const txId = url.searchParams.get('txId');
      if (!txId) return json({ error: 'Missing txId' }, 400, cors);

      try {
        const stored = await env.PAYMENTS.get(`tx:${txId}`);
        if (stored) {
          const order = JSON.parse(stored);
          if (order.status === 'completed') {
            return json(
              {
                status: 'completed',
                receipt: order.receipt,
                amount: order.totalAmount,
                reference: order.reference,
              },
              200,
              cors
            );
          }
          if (order.status === 'failed') {
            return json({ status: 'failed', reason: order.failureReason }, 200, cors);
          }
        }

        const order = stored ? JSON.parse(stored) : null;
        const settings = await getSettings(env);
        const provider: ProviderId =
          order?.provider === 'pesaflux' || order?.provider === 'megapay' ? order.provider : settings.provider;
        const status = await checkTransactionStatus(credsFor(settings, provider), txId);

        if (status.status === 'completed' && order) {
          order.status = 'completed';
          order.receipt = status.receipt;
          order.completedAt = order.completedAt || new Date().toISOString();
          await issueTicketEmail(env, order, status.receipt || '');
          await env.PAYMENTS.put(`tx:${txId}`, JSON.stringify(order), { expirationTtl: 86400 * 30 });

          return json(
            {
              status: 'completed',
              receipt: status.receipt,
              amount: order.totalAmount,
              reference: order.reference,
            },
            200,
            cors
          );
        }

        if (status.status === 'failed' && order) {
          order.status = 'failed';
          order.failureReason = status.description || 'Payment was not completed';
          await env.PAYMENTS.put(`tx:${txId}`, JSON.stringify(order), { expirationTtl: 86400 * 7 });
          return json({ status: 'failed', reason: order.failureReason }, 200, cors);
        }

        return json({ status: status.status }, 200, cors);
      } catch (err) {
        console.error('payment-status error:', err);
        return json({ status: 'pending' }, 200, cors);
      }
    }

    // ── POST /api/webhook (PesaFlux or MegaPay callback) ─────────────────────
    if (request.method === 'POST' && url.pathname === '/api/webhook') {
      try {
        const payload = (await request.json()) as {
          ResponseCode?: number | string;
          ResultCode?: number | string;
          TransactionID?: string;
          transaction_request_id?: string;
          TransactionAmount?: number;
          TransactionReceipt?: string;
          TransactionReference?: string;
          reference?: string;
          Msisdn?: string;
          ResponseDescription?: string;
          ResultDesc?: string;
        };

        const txId = payload.TransactionID || payload.transaction_request_id;
        const reference = payload.TransactionReference || payload.reference;

        let orderKey = txId ? `tx:${txId}` : '';
        let stored = orderKey ? await env.PAYMENTS.get(orderKey) : null;

        if (!stored && reference) {
          const txIdByRef = await env.PAYMENTS.get(`ref:${reference}`);
          if (txIdByRef) {
            stored = await env.PAYMENTS.get(`tx:${txIdByRef}`);
            if (stored) orderKey = `tx:${txIdByRef}`;
          }
        }

        if (stored && orderKey) {
          const order = JSON.parse(stored);
          const code = payload.ResponseCode ?? payload.ResultCode;

          if (code === 0 || code === '0') {
            if (order.status !== 'completed' || !order.emailSent) {
              order.status = 'completed';
              order.receipt = payload.TransactionReceipt || order.receipt || '';
              order.completedAt = order.completedAt || new Date().toISOString();
              await issueTicketEmail(env, order, order.receipt);
              await env.PAYMENTS.put(orderKey, JSON.stringify(order), { expirationTtl: 86400 * 30 });
            }
          } else if (code != null && order.status !== 'completed') {
            order.status = 'failed';
            order.failureReason = payload.ResponseDescription || payload.ResultDesc || `Code ${code}`;
            order.failedAt = new Date().toISOString();
            await env.PAYMENTS.put(orderKey, JSON.stringify(order), { expirationTtl: 86400 * 7 });
          }
        }

        return new Response('OK', { status: 200 });
      } catch (err) {
        console.error('webhook error:', err);
        return new Response('Error', { status: 500 });
      }
    }

    // ── GET /api/ticket?ref=TSC-XXXXX ────────────────────────────────────────
    if (request.method === 'GET' && url.pathname === '/api/ticket') {
      const ref = url.searchParams.get('ref');
      if (!ref) return json({ error: 'Missing ref' }, 400, cors);

      try {
        const txId = await env.PAYMENTS.get(`ref:${ref}`);
        if (!txId) return json({ error: 'Booking not found' }, 404, cors);

        const stored = await env.PAYMENTS.get(`tx:${txId}`);
        if (!stored) return json({ error: 'Booking not found' }, 404, cors);

        const order = JSON.parse(stored);
        if (order.status !== 'completed') {
          return json({ error: 'Payment not completed' }, 402, cors);
        }

        const ticket: TicketData = {
          reference: order.reference,
          firstName: order.firstName,
          lastName: order.lastName,
          email: order.email,
          phone: order.phone,
          section: order.section,
          level: order.level,
          qty: order.qty,
          items: order.items,
          amount: order.totalAmount,
          receipt: order.receipt,
          matchDate: 'Tue 5 Jan 2027',
          issuedAt: formatDate(new Date(order.completedAt || Date.now())),
        };

        const html = generateTicketHtml(ticket);
        return new Response(html, {
          headers: {
            'Content-Type': 'text/html; charset=utf-8',
            'Cache-Control': 'private, no-store',
            ...securityHeaders(),
            ...cors,
          },
        });
      } catch (err) {
        console.error('ticket error:', err);
        return json({ error: 'Internal error' }, 500, cors);
      }
    }

    // ── Health ──────────────────────────────────────────────────────────────
    if (url.pathname === '/api/health') {
      const settings = await getSettings(env);
      return json({ ok: true, site: env.SITE_URL || SITE, provider: settings.provider }, 200, cors);
    }

    // Static site via Workers Assets
    if (env.ASSETS && !url.pathname.startsWith('/api/')) {
      return serveAssets(request, env);
    }

    return json({ error: 'Not found' }, 404, cors);
  },
};
