/**
 * M-Pesa STK gateways. PesaFlux is the default; MegaPay uses the same request shape.
 */

export type ProviderId = 'pesaflux' | 'megapay';

const BASE: Record<ProviderId, string> = {
  pesaflux: 'https://api.pesaflux.co.ke/v1',
  megapay: 'https://megapay.co.ke/backend/v1',
};

const FAIL_CODES = new Set(['1', '1032', '1037', '1025', '9999', '2001', '1019', '1001']);

export interface GatewayCreds {
  provider: ProviderId;
  apiKey: string;
  email: string;
}

export interface StkPushResult {
  success: boolean;
  txId: string;
  message: string;
}

export interface PaymentStatus {
  status: 'pending' | 'completed' | 'failed';
  receipt?: string;
  amount?: number;
  phone?: string;
  description?: string;
}

export function providerName(id: ProviderId): string {
  return id === 'megapay' ? 'MegaPay' : 'PesaFlux';
}

export function formatPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('254') && digits.length === 12) return digits;
  if (digits.startsWith('0') && digits.length === 10) return '254' + digits.slice(1);
  if (digits.length === 9) return '254' + digits;
  return digits;
}

function isStkAccepted(data: {
  success?: string | boolean | number;
  ResponseCode?: string | number;
  ResultCode?: string | number;
  transaction_request_id?: string;
}): boolean {
  if (!data.transaction_request_id) return false;
  if (data.success === true || data.success === 'true' || data.success === '200' || data.success === 200) return true;
  const code = data.ResponseCode ?? data.ResultCode;
  return code === 0 || code === '0';
}

export async function initiateStkPush(
  creds: GatewayCreds,
  opts: { amount: number; phone: string; reference: string }
): Promise<StkPushResult> {
  const name = providerName(creds.provider);
  let res: Response;
  let raw = '';
  try {
    res = await fetch(`${BASE[creds.provider]}/initiatestk`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: creds.apiKey,
        email: creds.email,
        amount: String(opts.amount),
        msisdn: formatPhone(opts.phone),
        reference: opts.reference,
      }),
    });
    raw = await res.text();
  } catch {
    return { success: false, txId: '', message: `${name} could not be reached` };
  }

  let data: {
    success?: string | boolean | number;
    massage?: string;
    message?: string;
    ResponseCode?: string | number;
    ResultCode?: string | number;
    ResponseDescription?: string;
    transaction_request_id?: string;
  } = {};
  try {
    data = JSON.parse(raw);
  } catch {
    return { success: false, txId: '', message: `Invalid ${name} response (HTTP ${res.status})` };
  }

  if (isStkAccepted(data) && data.transaction_request_id) {
    return { success: true, txId: data.transaction_request_id, message: data.message || data.massage || 'Request sent' };
  }
  return {
    success: false,
    txId: '',
    message: data.message || data.massage || data.ResponseDescription || `${name} rejected the STK push`,
  };
}

export async function checkTransactionStatus(creds: GatewayCreds, txId: string): Promise<PaymentStatus> {
  try {
    const res = await fetch(`${BASE[creds.provider]}/transactionstatus`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: creds.apiKey,
        email: creds.email,
        transaction_request_id: txId,
      }),
    });
    if (!res.ok) return { status: 'pending' };
    const data = (await res.json()) as {
      ResultCode?: string | number;
      TransactionStatus?: string;
      TransactionReceipt?: string;
      TransactionAmount?: string;
      TransactionCode?: string | number;
      Msisdn?: string;
      ResultDesc?: string;
      ResponseDescription?: string;
    };
    const status = String(data.TransactionStatus || '').toLowerCase();
    const code = String(data.TransactionCode ?? '');
    const receipt = data.TransactionReceipt || '';
    const completed =
      status === 'completed' ||
      status === 'success' ||
      (code === '0' && !!receipt) ||
      data.ResultCode === 0 ||
      data.ResultCode === '0';
    if (completed && (receipt || status === 'completed' || status === 'success')) {
      return {
        status: 'completed',
        receipt,
        amount: data.TransactionAmount ? parseInt(data.TransactionAmount, 10) : undefined,
        phone: data.Msisdn,
      };
    }
    if (status === 'failed' || status === 'cancelled' || status === 'canceled' || status === 'expired' || FAIL_CODES.has(code)) {
      return { status: 'failed', description: data.ResultDesc || data.ResponseDescription || 'Payment was not completed' };
    }
    return { status: 'pending' };
  } catch {
    return { status: 'pending' };
  }
}
