/**
 * MegaPay STK Push integration
 */

const MEGAPAY_BASE = 'https://megapay.co.ke/backend/v1';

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
  responseCode?: number;
  description?: string;
}

/** Format phone to 254XXXXXXXXX */
export function formatPhone(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('254') && digits.length === 12) return digits;
  if (digits.startsWith('0') && digits.length === 10) return '254' + digits.slice(1);
  if (digits.length === 9) return '254' + digits;
  return digits;
}

function isStkSuccess(data: {
  success?: string | boolean | number;
  ResponseCode?: string | number;
  ResultCode?: string | number;
  transaction_request_id?: string;
}): boolean {
  if (!data.transaction_request_id) return false;
  if (data.success === true || data.success === 'true' || data.success === '200' || data.success === 200) {
    return true;
  }
  const code = data.ResponseCode ?? data.ResultCode;
  return code === 0 || code === '0';
}

/** Initiate M-Pesa STK Push via MegaPay */
export async function initiateStkPush(
  env: {
    MEGAPAY_API_KEY: string;
    MEGAPAY_EMAIL: string;
  },
  opts: {
    amount: number;
    phone: string;
    reference: string;
  }
): Promise<StkPushResult> {
  const body = {
    api_key: env.MEGAPAY_API_KEY,
    email: env.MEGAPAY_EMAIL,
    amount: String(opts.amount),
    msisdn: formatPhone(opts.phone),
    reference: opts.reference,
  };

  const res = await fetch(`${MEGAPAY_BASE}/initiatestk`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  const raw = await res.text();
  let data: {
    success?: string | boolean | number;
    massage?: string;
    message?: string;
    ResponseCode?: string | number;
    ResultCode?: string | number;
    transaction_request_id?: string;
  } = {};

  try {
    data = JSON.parse(raw);
  } catch {
    return { success: false, txId: '', message: `Invalid MegaPay response (HTTP ${res.status})` };
  }

  if (!res.ok) {
    return {
      success: false,
      txId: '',
      message: data.message || data.massage || `HTTP ${res.status}`,
    };
  }

  if (isStkSuccess(data) && data.transaction_request_id) {
    return {
      success: true,
      txId: data.transaction_request_id,
      message: data.message || data.massage || 'Request sent',
    };
  }

  return {
    success: false,
    txId: '',
    message: data.message || data.massage || 'STK push failed',
  };
}

/** Check MegaPay transaction status */
export async function checkTransactionStatus(
  env: {
    MEGAPAY_API_KEY: string;
    MEGAPAY_EMAIL: string;
  },
  txId: string
): Promise<PaymentStatus> {
  const body = {
    api_key: env.MEGAPAY_API_KEY,
    email: env.MEGAPAY_EMAIL,
    transaction_request_id: txId,
  };

  try {
    const res = await fetch(`${MEGAPAY_BASE}/transactionstatus`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

    if (!res.ok) return { status: 'pending' };

    const data = (await res.json()) as {
      ResultCode?: string | number;
      ResponseCode?: string | number;
      TransactionStatus?: string;
      TransactionReceipt?: string;
      TransactionAmount?: string;
      Msisdn?: string;
      ResultDesc?: string;
    };

    const status = String(data.TransactionStatus || '').toLowerCase();
    const ok =
      status === 'completed' ||
      data.ResultCode === '0' ||
      data.ResultCode === 0 ||
      data.ResponseCode === '0' ||
      data.ResponseCode === 0;

    if (ok && (data.TransactionReceipt || status === 'completed')) {
      return {
        status: 'completed',
        receipt: data.TransactionReceipt,
        amount: data.TransactionAmount ? parseInt(data.TransactionAmount, 10) : undefined,
        phone: data.Msisdn,
      };
    }

    if (status === 'failed' || status === 'cancelled') {
      return { status: 'failed', description: data.ResultDesc };
    }

    return { status: 'pending' };
  } catch {
    return { status: 'pending' };
  }
}
