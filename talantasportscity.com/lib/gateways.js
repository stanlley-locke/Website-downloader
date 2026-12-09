/**
 * M-Pesa STK gateways. PesaFlux is the default; MegaPay stays available.
 * Both accept the same JSON body and return transaction_request_id.
 */

const PROVIDERS = {
  pesaflux: {
    id: 'pesaflux',
    name: 'PesaFlux',
    base: 'https://api.pesaflux.co.ke/v1',
  },
  megapay: {
    id: 'megapay',
    name: 'MegaPay',
    base: 'https://megapay.co.ke/backend/v1',
  },
};

const FAIL_CODES = new Set(['1', '1032', '1037', '1025', '9999', '2001', '1019', '1001']);

function formatPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.startsWith('254') && digits.length === 12) return digits;
  if (digits.startsWith('0') && digits.length === 10) return '254' + digits.slice(1);
  if (digits.length === 9) return '254' + digits;
  return digits;
}

function providerInfo(id) {
  return PROVIDERS[id] || PROVIDERS.pesaflux;
}

function isStkAccepted(data) {
  if (!data || !data.transaction_request_id) return false;
  if (data.success === true || data.success === 'true' || data.success === '200' || data.success === 200) return true;
  const code = data.ResponseCode != null ? data.ResponseCode : data.ResultCode;
  return code === 0 || code === '0';
}

async function initiateStk(providerId, creds, opts) {
  const provider = providerInfo(providerId);
  const body = {
    api_key: creds.apiKey,
    email: creds.email,
    amount: String(opts.amount),
    msisdn: formatPhone(opts.phone),
    reference: opts.reference,
  };

  let res;
  let raw = '';
  try {
    res = await fetch(provider.base + '/initiatestk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    raw = await res.text();
  } catch (e) {
    return { success: false, txId: '', message: provider.name + ' could not be reached' };
  }

  let data = {};
  try { data = JSON.parse(raw); } catch {
    return { success: false, txId: '', message: 'Invalid ' + provider.name + ' response (HTTP ' + res.status + ')' };
  }

  if (isStkAccepted(data)) {
    return {
      success: true,
      txId: data.transaction_request_id,
      message: data.message || data.massage || 'Request sent',
    };
  }

  return {
    success: false,
    txId: '',
    message: data.message || data.massage || data.ResponseDescription || (provider.name + ' rejected the STK push'),
  };
}

async function checkStatus(providerId, creds, txId) {
  const provider = providerInfo(providerId);
  try {
    const res = await fetch(provider.base + '/transactionstatus', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: creds.apiKey,
        email: creds.email,
        transaction_request_id: txId,
      }),
    });
    if (!res.ok) return { status: 'pending' };
    const data = await res.json();

    const status = String(data.TransactionStatus || '').toLowerCase();
    const code = String(data.TransactionCode != null ? data.TransactionCode : '');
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
        amount: data.TransactionAmount ? Number(data.TransactionAmount) : undefined,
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

module.exports = { PROVIDERS, formatPhone, providerInfo, initiateStk, checkStatus };
