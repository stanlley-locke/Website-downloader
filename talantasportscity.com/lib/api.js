/**
 * Booking API: PesaFlux (default) or MegaPay STK, tickets, and the admin dashboard.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const store = require('./store');
const gateways = require('./gateways');
const { buildTicketEmail, buildTicketPage, resolveFrom } = require('./ticket-html');

const SESSION_MSG = 'tsc-admin-v1';
const loginFails = new Map();

function loadEnv() {
  const file = path.join(__dirname, '..', 'worker', '.env');
  const env = {};
  try {
    for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
      if (!line || line.trim().startsWith('#')) continue;
      const i = line.indexOf('=');
      if (i < 1) continue;
      env[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
  } catch { /* missing .env */ }
  return env;
}

function mask(secret) {
  if (!secret) return '';
  const s = String(secret);
  if (s.length <= 4) return '••••';
  return '••••' + s.slice(-4);
}

function signAdmin(password) {
  return crypto.createHmac('sha256', password).update(SESSION_MSG).digest('hex');
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) return false;
  return crypto.timingSafeEqual(ba, bb);
}

function readCookie(req, name) {
  const raw = req.headers.cookie || '';
  for (const part of raw.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return '';
}

function isAdmin(req, env) {
  const settings = store.effectiveSettings(env);
  if (!settings.adminPassword) return false;
  const token = readCookie(req, 'tsc_admin');
  if (!token) return false;
  return safeEqual(token, signAdmin(settings.adminPassword));
}

function cookieHeader(token, req) {
  const secure = req.headers['x-forwarded-proto'] === 'https';
  return 'tsc_admin=' + token + '; HttpOnly; Path=/; SameSite=Lax; Max-Age=604800' + (secure ? '; Secure' : '');
}

function publicOrder(o) {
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
    amount: o.amount,
    status: o.status,
    receipt: o.receipt || '',
    failureReason: o.failureReason || '',
    createdAt: o.createdAt,
    completedAt: o.completedAt || null,
    emailSent: !!o.emailSent,
    emailError: o.emailError || '',
  };
}

function publicSettings(env) {
  const s = store.effectiveSettings(env);
  return {
    provider: s.provider,
    pesaflux: { email: s.pesaflux.email, apiKeyHint: mask(s.pesaflux.apiKey), configured: !!(s.pesaflux.apiKey && s.pesaflux.email) },
    megapay: { email: s.megapay.email, apiKeyHint: mask(s.megapay.apiKey), configured: !!(s.megapay.apiKey && s.megapay.email) },
    fromEmail: s.fromEmail,
    resendConfigured: !!s.resendApiKey,
    resendHint: mask(s.resendApiKey),
  };
}

function credsFor(env, providerId) {
  const s = store.effectiveSettings(env);
  const id = providerId === 'megapay' ? 'megapay' : 'pesaflux';
  const c = s[id];
  return { id, apiKey: c.apiKey, email: c.email, name: gateways.providerInfo(id).name };
}

function makeReference() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let r = 'TSC-';
  for (let i = 0; i < 6; i++) r += chars[Math.floor(Math.random() * chars.length)];
  return r;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (d) => {
      body += d;
      if (body.length > 1_000_000) reject(new Error('Body too large'));
    });
    req.on('end', () => {
      if (!body) return resolve({});
      try { resolve(JSON.parse(body)); } catch (e) { reject(e); }
    });
    req.on('error', reject);
  });
}

async function postResend(apiKey, from, to, subject, html) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject, html }),
  });
  const raw = await res.text();
  let parsed = {};
  try { parsed = JSON.parse(raw); } catch { /* ignore */ }
  return { ok: res.ok, id: parsed.id || '', error: res.ok ? '' : (parsed.message || raw || ('HTTP ' + res.status)) };
}

async function deliverEmail(env, order) {
  const settings = store.effectiveSettings(env);
  const subject = 'Your tickets & receipt — Bayern Munich vs Ajax · 5 Jan 2027 [' + order.reference + ']';
  const mailEnv = { FROM_EMAIL: settings.fromEmail, RESEND_API_KEY: settings.resendApiKey };
  const FALLBACK_FROM = 'Talanta Sports City <onboarding@resend.dev>';
  if (!settings.resendApiKey || !order.email) {
    store.addEmail({
      to: order.email || '',
      subject,
      reference: order.reference,
      status: 'skipped',
      error: 'Resend is not configured or the guest has no email',
    });
    order.emailSent = false;
    order.emailError = 'Resend is not configured';
    return;
  }
  try {
    const primary = resolveFrom(mailEnv);
    const html = buildTicketEmail(order);
    let result = await postResend(settings.resendApiKey, primary, order.email, subject, html);
    if (!result.ok && primary !== FALLBACK_FROM) {
      result = await postResend(settings.resendApiKey, FALLBACK_FROM, order.email, subject, html);
    }
    order.emailSent = result.ok;
    order.emailError = result.error;
    store.addEmail({
      to: order.email,
      subject,
      reference: order.reference,
      status: result.ok ? 'sent' : 'failed',
      error: result.error,
      providerId: result.id,
    });
  } catch (e) {
    order.emailSent = false;
    order.emailError = e.message;
    store.addEmail({ to: order.email, subject, reference: order.reference, status: 'failed', error: e.message });
  }
}

async function markCompleted(env, order, receipt) {
  if (order.status === 'completed' && order.emailSent) return order;
  order.status = 'completed';
  if (receipt) order.receipt = receipt;
  order.completedAt = order.completedAt || new Date().toISOString();
  if (!order.emailSent) await deliverEmail(env, order);
  store.putOrder(order);
  return order;
}

function send(res, status, data, extra) {
  const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*' };
  if (extra) Object.assign(headers, extra);
  res.writeHead(status, headers);
  res.end(JSON.stringify(data));
}

async function handleApi(req, res, parsed) {
  const env = loadEnv();
  const url = parsed;

  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
    });
    res.end();
    return;
  }

  if (url.pathname === '/api/prices' && req.method === 'GET') {
    send(res, 200, { tiers: store.getPrices() });
    return;
  }

  if (url.pathname === '/api/health' && req.method === 'GET') {
    const s = store.effectiveSettings(env);
    send(res, 200, { ok: true, provider: s.provider });
    return;
  }

  if (url.pathname === '/api/initiate-payment' && req.method === 'POST') {
    try {
      const data = await readBody(req);
      const tiers = store.getPrices();
      const rawItems = Array.isArray(data.items) && data.items.length
        ? data.items
        : [{ tierIndex: data.tierIndex, section: data.section, qty: data.qty }];

      if (!data.phone || !data.email || !data.firstName || !rawItems.length || rawItems.length > 20) {
        send(res, 400, { error: 'Missing required fields' });
        return;
      }

      const cleanItems = [];
      let totalQty = 0;
      let amount = 0;
      for (const it of rawItems) {
        const q = Math.round(Number(it.qty) || 1);
        const t = tiers[Number(it.tierIndex)];
        if (!t || q < 1 || q > 10) {
          send(res, 400, { error: 'Invalid seat selection' });
          return;
        }
        if (t.enabled === false) {
          send(res, 409, { error: t.level + ' is currently disabled. Refresh the page and choose another section.' });
          return;
        }
        const sec = t.sections.includes(String(it.section)) ? String(it.section) : (t.sections[0] || String(it.section || ''));
        cleanItems.push({ tierIndex: Number(it.tierIndex), section: sec, level: t.level, unitPrice: t.price, qty: q });
        totalQty += q;
        amount += t.price * q;
      }

      if (totalQty < 1 || totalQty > 20) {
        send(res, 400, { error: 'You can book between 1 and 20 seats per order' });
        return;
      }
      if (Number(data.amount) !== amount) {
        send(res, 409, { error: 'Ticket prices were updated. Refresh the page and try again.' });
        return;
      }
      const phone = gateways.formatPhone(data.phone);
      if (phone.length !== 12 || !phone.startsWith('254')) {
        send(res, 400, { error: 'Enter a valid Kenyan phone number' });
        return;
      }
      const settings = store.effectiveSettings(env);
      const creds = credsFor(env, settings.provider);
      if (!creds.apiKey || !creds.email) {
        send(res, 503, { error: creds.name + ' is not configured. Add the API key in the dashboard.' });
        return;
      }
      const section = cleanItems.length === 1
        ? cleanItems[0].section
        : cleanItems.map((i) => i.qty > 1 ? `${i.section} (×${i.qty})` : i.section).join(', ');
      const uniqueLevels = [...new Set(cleanItems.map((i) => i.level))];
      const level = uniqueLevels.join(' + ');
      const reference = makeReference();
      const result = await gateways.initiateStk(creds.id, creds, { amount, phone, reference });
      if (!result.success) {
        send(res, 502, { error: result.message || 'Payment initiation failed' });
        return;
      }
      const order = {
        reference,
        txId: result.txId,
        provider: creds.id,
        firstName: String(data.firstName).slice(0, 60),
        lastName: String(data.lastName || '').slice(0, 60),
        email: String(data.email).slice(0, 120),
        phone,
        section,
        level,
        qty: totalQty,
        amount,
        unitPrice: cleanItems[0].unitPrice,
        items: cleanItems,
        status: 'pending',
        createdAt: new Date().toISOString(),
        emailSent: false,
      };
      store.putOrder(order);
      send(res, 200, { success: true, txId: result.txId, reference, totalAmount: amount, provider: creds.id });
    } catch (e) {
      send(res, 500, { error: e.message || 'Internal error' });
    }
    return;
  }

  if (url.pathname === '/api/payment-status' && req.method === 'GET') {
    const txId = url.searchParams.get('txId');
    if (!txId) { send(res, 400, { error: 'Missing txId' }); return; }
    const order = store.getOrder(txId);
    if (!order) { send(res, 200, { status: 'pending' }); return; }
    if (order.status === 'completed') {
      send(res, 200, { status: 'completed', receipt: order.receipt || '', amount: order.amount, reference: order.reference });
      return;
    }
    if (order.status === 'failed') {
      send(res, 200, { status: 'failed', reason: order.failureReason || 'Payment was not completed' });
      return;
    }
    const creds = credsFor(env, order.provider || 'pesaflux');
    const status = await gateways.checkStatus(creds.id, creds, txId);
    if (status.status === 'completed') {
      await markCompleted(env, order, status.receipt || '');
      send(res, 200, { status: 'completed', receipt: order.receipt || '', amount: order.amount, reference: order.reference });
      return;
    }
    if (status.status === 'failed') {
      order.status = 'failed';
      order.failureReason = status.description || 'Payment was not completed';
      store.putOrder(order);
      send(res, 200, { status: 'failed', reason: order.failureReason });
      return;
    }
    send(res, 200, { status: 'pending' });
    return;
  }

  if (url.pathname === '/api/webhook' && req.method === 'POST') {
    try {
      const payload = await readBody(req);
      const txId = payload.TransactionID || payload.transaction_request_id;
      const ref = payload.TransactionReference || payload.reference;
      let order = txId ? store.getOrder(txId) : null;
      if (!order && ref) order = store.findByReference(ref);
      if (order) {
        const code = payload.ResponseCode != null ? payload.ResponseCode : payload.ResultCode;
        if (code === 0 || code === '0') {
          await markCompleted(env, order, payload.TransactionReceipt || '');
        } else if (code != null && order.status !== 'completed') {
          order.status = 'failed';
          order.failureReason = payload.ResponseDescription || payload.ResultDesc || ('Code ' + code);
          store.putOrder(order);
        }
      }
    } catch { /* acknowledge anyway */ }
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('OK');
    return;
  }

  if (url.pathname === '/api/ticket' && req.method === 'GET') {
    const ref = url.searchParams.get('ref');
    const order = ref ? store.findByReference(ref) : null;
    if (!order || order.status !== 'completed') {
      send(res, 404, { error: 'Ticket not found or payment pending' });
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store' });
    res.end(buildTicketPage(order));
    return;
  }

  if (url.pathname === '/api/admin/login' && req.method === 'POST') {
    const ip = req.socket.remoteAddress || 'local';
    const fail = loginFails.get(ip) || { n: 0, until: 0 };
    if (fail.until > Date.now()) {
      send(res, 429, { error: 'Too many attempts. Wait a few minutes.' });
      return;
    }
    const body = await readBody(req);
    const settings = store.effectiveSettings(env);
    if (!settings.adminPassword || !safeEqual(String(body.password || ''), settings.adminPassword)) {
      fail.n += 1;
      if (fail.n >= 8) { fail.until = Date.now() + 15 * 60 * 1000; fail.n = 0; }
      loginFails.set(ip, fail);
      send(res, 401, { error: 'Wrong password' });
      return;
    }
    loginFails.delete(ip);
    send(res, 200, { ok: true }, { 'Set-Cookie': cookieHeader(signAdmin(settings.adminPassword), req) });
    return;
  }

  if (url.pathname === '/api/admin/logout' && req.method === 'POST') {
    send(res, 200, { ok: true }, { 'Set-Cookie': 'tsc_admin=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax' });
    return;
  }

  if (!url.pathname.startsWith('/api/admin/')) {
    send(res, 404, { error: 'Not found' });
    return;
  }

  if (!isAdmin(req, env)) {
    send(res, 401, { error: 'Sign in required' });
    return;
  }

  if (url.pathname === '/api/admin/session' && req.method === 'GET') {
    send(res, 200, { ok: true });
    return;
  }

  if (url.pathname === '/api/admin/overview' && req.method === 'GET') {
    const orders = store.listOrders();
    const completed = orders.filter((o) => o.status === 'completed');
    const emails = store.listEmails();
    const settings = store.effectiveSettings(env);
    const activeCreds = credsFor(env, settings.provider);
    send(res, 200, {
      provider: settings.provider,
      activeConfigured: !!(activeCreds.apiKey && activeCreds.email),
      pesafluxConfigured: !!(settings.pesaflux.apiKey && settings.pesaflux.email),
      megapayConfigured: !!(settings.megapay.apiKey && settings.megapay.email),
      payments: orders.length,
      pending: orders.filter((o) => o.status === 'pending').length,
      failed: orders.filter((o) => o.status === 'failed').length,
      completed: completed.length,
      revenue: completed.reduce((sum, o) => sum + Number(o.amount || 0), 0),
      tickets: completed.reduce((sum, o) => sum + Number(o.qty || 0), 0),
      emails: emails.filter((e) => e.status === 'sent').length,
      recent: orders.slice(0, 5).map(publicOrder),
    });
    return;
  }

  if (url.pathname === '/api/admin/payments' && req.method === 'GET') {
    send(res, 200, { payments: store.listOrders().map(publicOrder) });
    return;
  }

  if (url.pathname === '/api/admin/tickets' && req.method === 'GET') {
    send(res, 200, { tickets: store.listOrders().filter((o) => o.status === 'completed').map(publicOrder) });
    return;
  }

  if (url.pathname === '/api/admin/emails' && req.method === 'GET') {
    send(res, 200, { emails: store.listEmails() });
    return;
  }

  if (url.pathname === '/api/admin/email-preview' && req.method === 'GET') {
    const order = store.findByReference(url.searchParams.get('ref') || '');
    if (!order) { send(res, 404, { error: 'Booking not found' }); return; }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store' });
    res.end(buildTicketEmail(order));
    return;
  }

  if (url.pathname === '/api/admin/settings' && req.method === 'GET') {
    send(res, 200, publicSettings(env));
    return;
  }

  if (url.pathname === '/api/admin/settings' && req.method === 'PUT') {
    const body = await readBody(req);
    if (body.adminPassword && String(body.adminPassword).length < 8) {
      send(res, 400, { error: 'Password must be at least 8 characters' });
      return;
    }
    store.saveSettingsPatch(body);
    const settings = store.effectiveSettings(env);
    const extra = body.adminPassword ? { 'Set-Cookie': cookieHeader(signAdmin(settings.adminPassword), req) } : undefined;
    send(res, 200, publicSettings(env), extra);
    return;
  }

  if (url.pathname === '/api/admin/prices' && req.method === 'GET') {
    send(res, 200, { tiers: store.getPrices() });
    return;
  }

  if (url.pathname === '/api/admin/prices' && req.method === 'PUT') {
    const body = await readBody(req);
    const tiers = store.savePrices(body.tiers);
    send(res, 200, { tiers });
    return;
  }

  if (url.pathname === '/api/admin/check-payment' && req.method === 'POST') {
    const body = await readBody(req);
    const order = body.txId ? store.getOrder(body.txId) : (body.ref ? store.findByReference(body.ref) : null);
    if (!order) {
      send(res, 404, { error: 'Booking not found' });
      return;
    }
    if (order.status === 'completed') {
      send(res, 200, { order: publicOrder(order), changed: false });
      return;
    }
    const creds = credsFor(env, order.provider || 'pesaflux');
    if (!creds.apiKey || !creds.email) {
      send(res, 503, { error: creds.name + ' credentials are not configured' });
      return;
    }
    const status = await gateways.checkStatus(creds.id, creds, order.txId);
    if (status.status === 'completed') {
      await markCompleted(env, order, status.receipt || '');
      send(res, 200, { order: publicOrder(order), changed: true });
      return;
    }
    if (status.status === 'failed') {
      order.status = 'failed';
      order.failureReason = status.description || 'Payment was not completed';
      store.putOrder(order);
      send(res, 200, { order: publicOrder(order), changed: true });
      return;
    }
    send(res, 200, { order: publicOrder(order), changed: false });
    return;
  }

  if (url.pathname === '/api/admin/resend-ticket' && req.method === 'POST') {
    const body = await readBody(req);
    const order = store.findByReference(body.ref || '');
    if (!order || order.status !== 'completed') {
      send(res, 404, { error: 'Completed booking not found' });
      return;
    }
    order.emailSent = false;
    await deliverEmail(env, order);
    store.putOrder(order);
    send(res, order.emailSent ? 200 : 502, { ok: !!order.emailSent, error: order.emailError || '' });
    return;
  }

  send(res, 404, { error: 'Not found' });
}

module.exports = { handleApi, loadEnv, store };
