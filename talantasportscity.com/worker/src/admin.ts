import { buildEmailHtml, sendTicketConfirmation } from './email';
import { checkTransactionStatus, providerName } from './payments';
import {
  addEmailLog,
  credsFor,
  EffectiveSettings,
  GatewayEnv,
  getPrices,
  getSettings,
  listEmailLogs,
  listOrders,
  maskSecret,
  OrderRecord,
  savePrices,
  saveSettingsPatch,
} from './config';

const SESSION = 'tsc-admin-v1';

function json(data: unknown, status: number, extra: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra },
  });
}

async function hmacHex(secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(SESSION));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let out = 0;
  for (let i = 0; i < a.length; i++) out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return out === 0;
}

function readCookie(request: Request, name: string): string {
  const raw = request.headers.get('Cookie') || '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return '';
}

async function isAdmin(request: Request, settings: EffectiveSettings): Promise<boolean> {
  if (!settings.adminPassword) return false;
  const token = readCookie(request, 'tsc_admin');
  if (!token) return false;
  return safeEqual(token, await hmacHex(settings.adminPassword));
}

function cookie(token: string, secure: boolean): string {
  return `tsc_admin=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=604800${secure ? '; Secure' : ''}`;
}

function publicOrder(o: OrderRecord) {
  return {
    reference: o.reference,
    txId: o.txId,
    provider: o.provider || 'pesaflux',
    firstName: o.firstName,
    lastName: o.lastName,
    email: o.email,
    phone: o.phone,
    section: o.section,
    level: o.level,
    qty: o.qty,
    amount: o.totalAmount,
    status: o.status,
    receipt: o.receipt || '',
    failureReason: o.failureReason || '',
    createdAt: o.createdAt,
    completedAt: o.completedAt || null,
    emailSent: !!o.emailSent,
    emailError: o.emailError || '',
  };
}

function publicSettings(s: EffectiveSettings) {
  return {
    provider: s.provider,
    pesaflux: {
      email: s.pesaflux.email,
      apiKeyHint: maskSecret(s.pesaflux.apiKey),
      configured: !!(s.pesaflux.apiKey && s.pesaflux.email),
    },
    megapay: {
      email: s.megapay.email,
      apiKeyHint: maskSecret(s.megapay.apiKey),
      configured: !!(s.megapay.apiKey && s.megapay.email),
    },
    fromEmail: s.fromEmail,
    resendConfigured: !!s.resendApiKey,
    resendHint: maskSecret(s.resendApiKey),
  };
}

async function findByReference(env: GatewayEnv, ref: string): Promise<{ key: string; order: OrderRecord } | null> {
  const txId = await env.PAYMENTS.get(`ref:${ref}`);
  if (!txId) return null;
  const raw = await env.PAYMENTS.get(`tx:${txId}`);
  if (!raw) return null;
  return { key: `tx:${txId}`, order: JSON.parse(raw) as OrderRecord };
}

/** Dashboard + public price list. Returns null when the path is not ours. */
export async function routeAdmin(
  request: Request,
  env: GatewayEnv,
  url: URL,
  cors: Record<string, string>
): Promise<Response | null> {
  const path = url.pathname;
  const adminish =
    path === '/api/prices' ||
    path === '/api/admin/login' ||
    path === '/api/admin/logout' ||
    path.startsWith('/api/admin/');
  if (!adminish) return null;

  const secure = url.protocol === 'https:';

  if (path === '/api/prices' && request.method === 'GET') {
    return json({ tiers: await getPrices(env) }, 200, cors);
  }

  if (path === '/api/admin/login' && request.method === 'POST') {
    const body = (await request.json().catch(() => ({}))) as { password?: string };
    const settings = await getSettings(env);
    if (!settings.adminPassword) {
      return json({ error: 'Set ADMIN_PASSWORD on the worker before signing in.' }, 503, cors);
    }
    if (!safeEqual(String(body.password || ''), settings.adminPassword)) {
      return json({ error: 'Wrong password' }, 401, cors);
    }
    return json({ ok: true }, 200, { ...cors, 'Set-Cookie': cookie(await hmacHex(settings.adminPassword), secure) });
  }

  if (path === '/api/admin/logout' && request.method === 'POST') {
    return json({ ok: true }, 200, { ...cors, 'Set-Cookie': 'tsc_admin=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax' });
  }

  const settings = await getSettings(env);
  if (!(await isAdmin(request, settings))) {
    return json({ error: 'Sign in required' }, 401, cors);
  }

  if (path === '/api/admin/session' && request.method === 'GET') return json({ ok: true }, 200, cors);

  if (path === '/api/admin/overview' && request.method === 'GET') {
    const orders = await listOrders(env);
    const completed = orders.filter((o) => o.status === 'completed');
    const emails = await listEmailLogs(env);
    const activeCreds = credsFor(settings, settings.provider);
    return json(
      {
        provider: settings.provider,
        activeConfigured: !!(activeCreds.apiKey && activeCreds.email),
        pesafluxConfigured: !!(settings.pesaflux.apiKey && settings.pesaflux.email),
        megapayConfigured: !!(settings.megapay.apiKey && settings.megapay.email),
        payments: orders.length,
        pending: orders.filter((o) => o.status === 'pending').length,
        failed: orders.filter((o) => o.status === 'failed').length,
        completed: completed.length,
        revenue: completed.reduce((sum, o) => sum + Number(o.totalAmount || 0), 0),
        tickets: completed.reduce((sum, o) => sum + Number(o.qty || 0), 0),
        emails: emails.filter((e) => e.status === 'sent').length,
        recent: orders.slice(0, 5).map(publicOrder),
      },
      200,
      cors
    );
  }

  if (path === '/api/admin/payments' && request.method === 'GET') {
    return json({ payments: (await listOrders(env)).map(publicOrder) }, 200, cors);
  }

  if (path === '/api/admin/tickets' && request.method === 'GET') {
    const tickets = (await listOrders(env)).filter((o) => o.status === 'completed').map(publicOrder);
    return json({ tickets }, 200, cors);
  }

  if (path === '/api/admin/emails' && request.method === 'GET') {
    return json({ emails: await listEmailLogs(env) }, 200, cors);
  }

  if (path === '/api/admin/email-preview' && request.method === 'GET') {
    const found = await findByReference(env, url.searchParams.get('ref') || '');
    if (!found) return json({ error: 'Booking not found' }, 404, cors);
    const o = found.order;
    const html = buildEmailHtml({
      to: o.email,
      firstName: o.firstName,
      lastName: o.lastName,
      section: o.section,
      level: o.level,
      qty: o.qty,
      items: o.items,
      amount: o.totalAmount,
      receipt: o.receipt || '',
      reference: o.reference,
      matchDate: 'Tue 5 Jan 2027',
      phone: o.phone,
      siteUrl: env.SITE_URL,
    });
    return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', ...cors } });
  }

  if (path === '/api/admin/settings' && request.method === 'GET') {
    return json(publicSettings(settings), 200, cors);
  }

  if (path === '/api/admin/settings' && request.method === 'PUT') {
    const body = (await request.json()) as {
      provider?: 'pesaflux' | 'megapay';
      pesaflux?: { apiKey?: string; email?: string };
      megapay?: { apiKey?: string; email?: string };
      resendApiKey?: string;
      fromEmail?: string;
      adminPassword?: string;
    };
    if (body.adminPassword && body.adminPassword.length < 8) {
      return json({ error: 'Password must be at least 8 characters' }, 400, cors);
    }
    await saveSettingsPatch(env, body);
    const next = await getSettings(env);
    const headers = { ...cors };
    if (body.adminPassword) headers['Set-Cookie'] = cookie(await hmacHex(next.adminPassword), secure);
    return json(publicSettings(next), 200, headers);
  }

  if (path === '/api/admin/prices' && request.method === 'GET') {
    return json({ tiers: await getPrices(env) }, 200, cors);
  }

  if (path === '/api/admin/prices' && request.method === 'PUT') {
    const body = (await request.json()) as { tiers?: unknown };
    return json({ tiers: await savePrices(env, body.tiers) }, 200, cors);
  }

  if (path === '/api/admin/check-payment' && request.method === 'POST') {
    const body = (await request.json().catch(() => ({}))) as { txId?: string; ref?: string };
    let key = body.txId ? `tx:${body.txId}` : '';
    let raw = key ? await env.PAYMENTS.get(key) : null;
    if (!raw && body.ref) {
      const found = await findByReference(env, body.ref);
      if (found) {
        key = found.key;
        raw = JSON.stringify(found.order);
      }
    }
    if (!raw || !key) return json({ error: 'Booking not found' }, 404, cors);
    const o = JSON.parse(raw) as OrderRecord;
    if (o.status === 'completed') {
      return json({ order: publicOrder(o), changed: false }, 200, cors);
    }
    const provider = o.provider || settings.provider;
    const creds = credsFor(settings, provider);
    if (!creds.apiKey || !creds.email) {
      return json({ error: `${providerName(provider)} credentials are not configured` }, 503, cors);
    }
    const status = await checkTransactionStatus(creds, o.txId);
    if (status.status === 'completed') {
      o.status = 'completed';
      o.receipt = status.receipt || o.receipt || '';
      o.completedAt = o.completedAt || new Date().toISOString();
      if (!o.emailSent && o.email) {
        if (!settings.resendApiKey) {
          o.emailError = 'Resend is not configured';
          await addEmailLog(env, {
            to: o.email,
            subject: `Your tickets & receipt — Bayern Munich vs Ajax · 5 Jan 2027 [${o.reference}]`,
            reference: o.reference,
            status: 'skipped',
            error: o.emailError,
          });
        } else {
          const mailed = await sendTicketConfirmation(settings.resendApiKey, settings.fromEmail, {
            to: o.email,
            firstName: o.firstName,
            lastName: o.lastName,
            section: o.section,
            level: o.level,
            qty: o.qty,
            items: o.items,
            amount: o.totalAmount,
            receipt: o.receipt,
            reference: o.reference,
            matchDate: 'Tue 5 Jan 2027',
            phone: o.phone,
            siteUrl: env.SITE_URL,
          });
          o.emailSent = mailed.ok;
          o.emailError = mailed.ok ? undefined : mailed.error;
          await addEmailLog(env, {
            to: o.email,
            subject: `Your tickets & receipt — Bayern Munich vs Ajax · 5 Jan 2027 [${o.reference}]`,
            reference: o.reference,
            status: mailed.ok ? 'sent' : 'failed',
            error: mailed.error,
          });
        }
      }
      await env.PAYMENTS.put(key, JSON.stringify(o), { expirationTtl: 86400 * 30 });
      return json({ order: publicOrder(o), changed: true }, 200, cors);
    }
    if (status.status === 'failed') {
      o.status = 'failed';
      o.failureReason = status.description || 'Payment was not completed';
      await env.PAYMENTS.put(key, JSON.stringify(o), { expirationTtl: 86400 * 7 });
      return json({ order: publicOrder(o), changed: true }, 200, cors);
    }
    return json({ order: publicOrder(o), changed: false }, 200, cors);
  }

  if (path === '/api/admin/resend-ticket' && request.method === 'POST') {
    const body = (await request.json()) as { ref?: string };
    const found = await findByReference(env, body.ref || '');
    if (!found || found.order.status !== 'completed') {
      return json({ error: 'Completed booking not found' }, 404, cors);
    }
    const o = found.order;
    const mailed = await sendTicketConfirmation(settings.resendApiKey, settings.fromEmail, {
      to: o.email,
      firstName: o.firstName,
      lastName: o.lastName,
      section: o.section,
      level: o.level,
      qty: o.qty,
      items: o.items,
      amount: o.totalAmount,
      receipt: o.receipt || '',
      reference: o.reference,
      matchDate: 'Tue 5 Jan 2027',
      phone: o.phone,
      siteUrl: env.SITE_URL,
    });
    o.emailSent = mailed.ok;
    o.emailError = mailed.ok ? undefined : mailed.error;
    await env.PAYMENTS.put(found.key, JSON.stringify(o), { expirationTtl: 86400 * 30 });
    const subject = `Your tickets & receipt — Bayern Munich vs Ajax · 5 Jan 2027 [${o.reference}]`;
    await addEmailLog(env, {
      to: o.email,
      subject,
      reference: o.reference,
      status: mailed.ok ? 'sent' : 'failed',
      error: mailed.error,
    });
    return json({ ok: mailed.ok, error: mailed.error || '' }, mailed.ok ? 200 : 502, cors);
  }

  return json({ error: 'Not found' }, 404, cors);
}
