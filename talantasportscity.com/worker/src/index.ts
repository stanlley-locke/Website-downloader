/**
 * Talanta Sports City — Cloudflare Worker
 * API (MegaPay + Resend) + static site assets for talanta-sportscity.co.ke
 */

import { initiateStkPush, checkTransactionStatus } from './payments';
import { sendTicketConfirmation } from './email';
import { generateTicketHtml, TicketData } from './ticket';

export interface Env {
  PAYMENTS: KVNamespace;
  ASSETS?: Fetcher;
  MEGAPAY_API_KEY: string;
  MEGAPAY_EMAIL: string;
  RESEND_API_KEY: string;
  FROM_EMAIL: string;
  SITE_URL: string;
}

const SERVICE_FEE = 0;
const SITE = 'https://talanta-sportscity.co.ke';

const ALLOWED_ORIGINS = [
  SITE,
  'https://www.talanta-sportscity.co.ke',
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
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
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
      "connect-src 'self' https://megapay.co.ke https://api.resend.com",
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

    // ── POST /api/initiate-payment ────────────────────────────────────────────
    if (request.method === 'POST' && url.pathname === '/api/initiate-payment') {
      try {
        const body = (await request.json()) as {
          amount: number;
          phone: string;
          email: string;
          firstName: string;
          lastName: string;
          section: string;
          level: string;
          qty: number;
        };

        if (!body.phone || !body.email || !body.amount || !body.section) {
          return json({ error: 'Missing required fields' }, 400, cors);
        }

        const reference = makeReference();
        const totalAmount = Number(body.amount) + SERVICE_FEE;

        const result = await initiateStkPush(env, {
          amount: totalAmount,
          phone: body.phone,
          reference,
        });

        if (!result.success) {
          return json({ error: result.message || 'Payment initiation failed' }, 502, cors);
        }

        const orderData = {
          reference,
          txId: result.txId,
          firstName: body.firstName,
          lastName: body.lastName,
          email: body.email,
          phone: body.phone,
          section: body.section,
          level: body.level,
          qty: body.qty,
          unitAmount: body.amount,
          totalAmount,
          status: 'pending',
          createdAt: new Date().toISOString(),
        };

        await env.PAYMENTS.put(`tx:${result.txId}`, JSON.stringify(orderData), { expirationTtl: 3600 });
        await env.PAYMENTS.put(`ref:${reference}`, result.txId, { expirationTtl: 86400 * 30 });

        return json({ success: true, txId: result.txId, reference, totalAmount }, 200, cors);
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

        const status = await checkTransactionStatus(env, txId);

        if (status.status === 'completed' && stored) {
          const order = JSON.parse(stored);
          const shouldEmail = !order.emailSent && !!env.RESEND_API_KEY && !!order.email;
          order.status = 'completed';
          order.receipt = status.receipt;
          order.completedAt = order.completedAt || new Date().toISOString();
          await env.PAYMENTS.put(`tx:${txId}`, JSON.stringify(order), { expirationTtl: 86400 * 30 });

          if (shouldEmail) {
            const mailed = await sendTicketConfirmation(env.RESEND_API_KEY, env.FROM_EMAIL, {
              to: order.email,
              firstName: order.firstName,
              lastName: order.lastName,
              section: order.section,
              level: order.level,
              qty: order.qty,
              amount: order.totalAmount,
              receipt: status.receipt || '',
              reference: order.reference,
              matchDate: 'Tue 5 Jan 2027',
              phone: order.phone,
              siteUrl: env.SITE_URL,
            });
            order.emailSent = mailed.ok;
            order.emailError = mailed.ok ? undefined : mailed.error;
            await env.PAYMENTS.put(`tx:${txId}`, JSON.stringify(order), { expirationTtl: 86400 * 30 });
          }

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

        return json({ status: status.status }, 200, cors);
      } catch (err) {
        console.error('payment-status error:', err);
        return json({ status: 'pending' }, 200, cors);
      }
    }

    // ── POST /api/webhook (MegaPay callback) ─────────────────────────────────
    if (request.method === 'POST' && url.pathname === '/api/webhook') {
      try {
        const payload = (await request.json()) as {
          ResponseCode: number;
          TransactionID: string;
          TransactionAmount: number;
          TransactionReceipt: string;
          TransactionReference: string;
          Msisdn: string;
          ResponseDescription?: string;
        };

        const txId = payload.TransactionID;
        const reference = payload.TransactionReference;

        let orderKey = `tx:${txId}`;
        let stored = await env.PAYMENTS.get(orderKey);

        if (!stored && reference) {
          const txIdByRef = await env.PAYMENTS.get(`ref:${reference}`);
          if (txIdByRef) {
            stored = await env.PAYMENTS.get(`tx:${txIdByRef}`);
            if (stored) orderKey = `tx:${txIdByRef}`;
          }
        }

        if (stored) {
          const order = JSON.parse(stored);

          if (payload.ResponseCode === 0) {
            const shouldEmail = !order.emailSent && !!env.RESEND_API_KEY && !!order.email;
            order.status = 'completed';
            order.receipt = payload.TransactionReceipt;
            order.completedAt = order.completedAt || new Date().toISOString();
            await env.PAYMENTS.put(orderKey, JSON.stringify(order), { expirationTtl: 86400 * 30 });

            if (shouldEmail) {
              const mailed = await sendTicketConfirmation(env.RESEND_API_KEY, env.FROM_EMAIL, {
                to: order.email,
                firstName: order.firstName,
                lastName: order.lastName,
                section: order.section,
                level: order.level,
                qty: order.qty,
                amount: order.totalAmount,
                receipt: payload.TransactionReceipt,
                reference: order.reference,
                matchDate: 'Tue 5 Jan 2027',
                phone: order.phone,
                siteUrl: env.SITE_URL,
              });
              order.emailSent = mailed.ok;
              order.emailError = mailed.ok ? undefined : mailed.error;
              await env.PAYMENTS.put(orderKey, JSON.stringify(order), { expirationTtl: 86400 * 30 });
            }
          } else {
            order.status = 'failed';
            order.failureReason = payload.ResponseDescription || `Code ${payload.ResponseCode}`;
            order.failedAt = new Date().toISOString();
            await env.PAYMENTS.put(orderKey, JSON.stringify(order), { expirationTtl: 3600 });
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

    // ── POST /api/resend-ticket  { ref, to? } ────────────────────────────────
    if (request.method === 'POST' && url.pathname === '/api/resend-ticket') {
      try {
        const body = (await request.json()) as { ref?: string; to?: string };
        const ref = body.ref;
        if (!ref) return json({ error: 'Missing ref' }, 400, cors);

        const txId = await env.PAYMENTS.get(`ref:${ref}`);
        if (!txId) return json({ error: 'Booking not found' }, 404, cors);
        const stored = await env.PAYMENTS.get(`tx:${txId}`);
        if (!stored) return json({ error: 'Booking not found' }, 404, cors);

        const order = JSON.parse(stored);
        if (order.status !== 'completed') {
          return json({ error: 'Payment not completed' }, 402, cors);
        }

        const to = body.to || order.email;
        const mailed = await sendTicketConfirmation(env.RESEND_API_KEY, env.FROM_EMAIL, {
          to,
          firstName: order.firstName,
          lastName: order.lastName,
          section: order.section,
          level: order.level,
          qty: order.qty,
          amount: order.totalAmount,
          receipt: order.receipt || '',
          reference: order.reference,
          matchDate: 'Tue 5 Jan 2027',
          phone: order.phone,
          siteUrl: env.SITE_URL,
        });

        order.emailSent = mailed.ok;
        order.emailError = mailed.ok ? undefined : mailed.error;
        await env.PAYMENTS.put(`tx:${txId}`, JSON.stringify(order), { expirationTtl: 86400 * 30 });

        return json(
          {
            ok: mailed.ok,
            to,
            from: mailed.from,
            error: mailed.error,
            ticketUrl: `${env.SITE_URL}/api/ticket?ref=${encodeURIComponent(ref)}`,
          },
          mailed.ok ? 200 : 502,
          cors
        );
      } catch (err) {
        console.error('resend-ticket error:', err);
        return json({ error: 'Internal error' }, 500, cors);
      }
    }

    // ── Health ──────────────────────────────────────────────────────────────
    if (url.pathname === '/api/health') {
      return json({ ok: true, site: env.SITE_URL || SITE }, 200, cors);
    }

    // Static site via Workers Assets
    if (env.ASSETS && !url.pathname.startsWith('/api/')) {
      return serveAssets(request, env);
    }

    return json({ error: 'Not found' }, 404, cors);
  },
};
