import { normalizeTiers, PriceTier } from './catalog';
import { GatewayCreds, ProviderId } from './payments';

export interface GatewayEnv {
  PAYMENTS: KVNamespace;
  MEGAPAY_API_KEY?: string;
  MEGAPAY_EMAIL?: string;
  PESAFLUX_API_KEY?: string;
  PESAFLUX_EMAIL?: string;
  PAYMENT_PROVIDER?: string;
  RESEND_API_KEY?: string;
  FROM_EMAIL?: string;
  ADMIN_PASSWORD?: string;
  SITE_URL?: string;
}

export interface StoredSettings {
  provider?: ProviderId;
  pesaflux?: { apiKey?: string; email?: string };
  megapay?: { apiKey?: string; email?: string };
  resendApiKey?: string;
  fromEmail?: string;
  adminPassword?: string;
}

export interface EffectiveSettings {
  provider: ProviderId;
  pesaflux: { apiKey: string; email: string };
  megapay: { apiKey: string; email: string };
  resendApiKey: string;
  fromEmail: string;
  adminPassword: string;
}

const SETTINGS_KEY = 'cfg:settings';
const PRICES_KEY = 'cfg:prices';
const EMAILS_KEY = 'log:emails';

export interface EmailLog {
  id: string;
  at: string;
  to: string;
  subject: string;
  reference: string;
  status: 'sent' | 'failed' | 'skipped';
  error?: string;
}

async function readJson<T>(env: GatewayEnv, key: string): Promise<T | null> {
  const raw = await env.PAYMENTS.get(key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function getSettings(env: GatewayEnv): Promise<EffectiveSettings> {
  const stored = (await readJson<StoredSettings>(env, SETTINGS_KEY)) || {};
  const rawProvider = stored.provider || env.PAYMENT_PROVIDER;
  const provider: ProviderId = rawProvider === 'megapay' ? 'megapay' : 'pesaflux';
  return {
    provider,
    pesaflux: {
      apiKey: stored.pesaflux?.apiKey || env.PESAFLUX_API_KEY || '',
      email: stored.pesaflux?.email || env.PESAFLUX_EMAIL || '',
    },
    megapay: {
      apiKey: stored.megapay?.apiKey || env.MEGAPAY_API_KEY || '',
      email: stored.megapay?.email || env.MEGAPAY_EMAIL || '',
    },
    resendApiKey: stored.resendApiKey || env.RESEND_API_KEY || '',
    fromEmail: stored.fromEmail || env.FROM_EMAIL || '',
    adminPassword: stored.adminPassword || env.ADMIN_PASSWORD || '',
  };
}

export async function saveSettingsPatch(env: GatewayEnv, patch: StoredSettings): Promise<void> {
  const stored = (await readJson<StoredSettings>(env, SETTINGS_KEY)) || {};
  if (patch.provider === 'megapay' || patch.provider === 'pesaflux') stored.provider = patch.provider;
  if (patch.pesaflux) {
    stored.pesaflux = stored.pesaflux || {};
    if (patch.pesaflux.apiKey) stored.pesaflux.apiKey = patch.pesaflux.apiKey.trim();
    if (patch.pesaflux.email) stored.pesaflux.email = patch.pesaflux.email.trim();
  }
  if (patch.megapay) {
    stored.megapay = stored.megapay || {};
    if (patch.megapay.apiKey) stored.megapay.apiKey = patch.megapay.apiKey.trim();
    if (patch.megapay.email) stored.megapay.email = patch.megapay.email.trim();
  }
  if (patch.resendApiKey) stored.resendApiKey = patch.resendApiKey.trim();
  if (patch.fromEmail) stored.fromEmail = patch.fromEmail.trim();
  if (patch.adminPassword) stored.adminPassword = patch.adminPassword;
  await env.PAYMENTS.put(SETTINGS_KEY, JSON.stringify(stored));
}

export function credsFor(settings: EffectiveSettings, provider: ProviderId): GatewayCreds {
  const src = provider === 'megapay' ? settings.megapay : settings.pesaflux;
  return { provider, apiKey: src.apiKey, email: src.email };
}

export function maskSecret(secret: string): string {
  if (!secret) return '';
  if (secret.length <= 4) return '••••';
  return '••••' + secret.slice(-4);
}

export async function getPrices(env: GatewayEnv): Promise<PriceTier[]> {
  const stored = await readJson<unknown>(env, PRICES_KEY);
  return normalizeTiers(stored);
}

export async function savePrices(env: GatewayEnv, tiers: unknown): Promise<PriceTier[]> {
  const normalized = normalizeTiers(tiers);
  await env.PAYMENTS.put(PRICES_KEY, JSON.stringify(normalized));
  return normalized;
}

export async function addEmailLog(env: GatewayEnv, entry: Omit<EmailLog, 'id' | 'at'>): Promise<void> {
  const list = (await readJson<EmailLog[]>(env, EMAILS_KEY)) || [];
  list.unshift({ ...entry, id: crypto.randomUUID().slice(0, 12), at: new Date().toISOString() });
  await env.PAYMENTS.put(EMAILS_KEY, JSON.stringify(list.slice(0, 300)));
}

export async function listEmailLogs(env: GatewayEnv): Promise<EmailLog[]> {
  return (await readJson<EmailLog[]>(env, EMAILS_KEY)) || [];
}

export interface OrderRecord {
  reference: string;
  txId: string;
  provider?: ProviderId;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  section: string;
  level: string;
  qty: number;
  unitAmount?: number;
  totalAmount: number;
  items?: Array<{ tierIndex: number; section: string; level: string; unitPrice: number; qty: number }>;
  status: string;
  receipt?: string;
  failureReason?: string;
  createdAt: string;
  completedAt?: string;
  emailSent?: boolean;
  emailError?: string;
}

export async function listOrders(env: GatewayEnv): Promise<OrderRecord[]> {
  const orders: OrderRecord[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < 5; page++) {
    const listed = await env.PAYMENTS.list({ prefix: 'tx:', cursor, limit: 200 });
    for (const key of listed.keys) {
      const raw = await env.PAYMENTS.get(key.name);
      if (!raw) continue;
      try {
        orders.push(JSON.parse(raw) as OrderRecord);
      } catch { /* skip */ }
    }
    if (listed.list_complete) break;
    cursor = listed.cursor;
  }
  orders.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return orders;
}
