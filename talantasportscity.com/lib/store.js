/**
 * Local booking store. Cloudflare Worker uses KV instead (see worker/src/config.ts).
 * File is gitignored — it holds gateway keys and customer orders.
 */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { DEFAULT_TIERS, normalizeTiers } = require('./catalog');

const FILE = path.join(__dirname, '..', 'data', 'bookings.json');

function blank() {
  return {
    settings: { provider: 'pesaflux' },
    prices: null,
    orders: {},
    emails: [],
  };
}

function read() {
  try {
    const data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    data.orders = data.orders || {};
    data.emails = Array.isArray(data.emails) ? data.emails : [];
    data.settings = data.settings || { provider: 'pesaflux' };
    return data;
  } catch {
    return blank();
  }
}

function write(data) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  const tmp = FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, FILE);
}

function effectiveSettings(env) {
  const stored = read().settings || {};
  const pesa = stored.pesaflux || {};
  const mega = stored.megapay || {};
  const rawProvider = stored.provider || env.PAYMENT_PROVIDER;
  const provider = rawProvider === 'megapay' ? 'megapay' : 'pesaflux';
  return {
    provider,
    pesaflux: {
      apiKey: pesa.apiKey || env.PESAFLUX_API_KEY || '',
      email: pesa.email || env.PESAFLUX_EMAIL || '',
    },
    megapay: {
      apiKey: mega.apiKey || env.MEGAPAY_API_KEY || '',
      email: mega.email || env.MEGAPAY_EMAIL || '',
    },
    resendApiKey: stored.resendApiKey || env.RESEND_API_KEY || '',
    fromEmail: stored.fromEmail || env.FROM_EMAIL || '',
    adminPassword: stored.adminPassword || env.ADMIN_PASSWORD || '',
  };
}

function saveSettingsPatch(patch) {
  const data = read();
  const s = data.settings || { provider: 'pesaflux' };
  if (patch.provider === 'megapay' || patch.provider === 'pesaflux') s.provider = patch.provider;
  if (patch.pesaflux) {
    s.pesaflux = s.pesaflux || {};
    if (patch.pesaflux.apiKey) s.pesaflux.apiKey = String(patch.pesaflux.apiKey).trim();
    if (patch.pesaflux.email) s.pesaflux.email = String(patch.pesaflux.email).trim();
  }
  if (patch.megapay) {
    s.megapay = s.megapay || {};
    if (patch.megapay.apiKey) s.megapay.apiKey = String(patch.megapay.apiKey).trim();
    if (patch.megapay.email) s.megapay.email = String(patch.megapay.email).trim();
  }
  if (patch.resendApiKey) s.resendApiKey = String(patch.resendApiKey).trim();
  if (patch.fromEmail) s.fromEmail = String(patch.fromEmail).trim();
  if (patch.adminPassword) s.adminPassword = String(patch.adminPassword);
  data.settings = s;
  write(data);
  return s;
}

function getPrices() {
  const data = read();
  return normalizeTiers(data.prices || DEFAULT_TIERS);
}

function savePrices(tiers) {
  const data = read();
  data.prices = normalizeTiers(tiers);
  write(data);
  return data.prices;
}

function putOrder(order) {
  const data = read();
  data.orders[order.txId] = order;
  write(data);
}

function getOrder(txId) {
  return read().orders[txId] || null;
}

function findByReference(ref) {
  const orders = read().orders;
  for (const txId of Object.keys(orders)) {
    if (orders[txId].reference === ref) return orders[txId];
  }
  return null;
}

function listOrders() {
  return Object.values(read().orders).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

function addEmail(entry) {
  const data = read();
  data.emails.unshift({
    id: crypto.randomBytes(6).toString('hex'),
    at: new Date().toISOString(),
    ...entry,
  });
  data.emails = data.emails.slice(0, 300);
  write(data);
}

function listEmails() {
  return read().emails;
}

function ensureAdminPassword(env) {
  const settings = effectiveSettings(env);
  if (settings.adminPassword) return { password: settings.adminPassword, generated: false };
  const password = 'tsc-' + crypto.randomBytes(4).toString('hex');
  saveSettingsPatch({ adminPassword: password });
  return { password, generated: true };
}

module.exports = {
  effectiveSettings,
  saveSettingsPatch,
  getPrices,
  savePrices,
  putOrder,
  getOrder,
  findByReference,
  listOrders,
  addEmail,
  listEmails,
  ensureAdminPassword,
};
