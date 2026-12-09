/**
 * Default ticket prices. The dashboard can replace these at runtime.
 * `sections` is which stadium blocks sell at that price.
 */
const DEFAULT_TIERS = require('./default-prices.json');

function moneyLabel(price) {
  return 'KSh ' + Number(price).toLocaleString('en-KE');
}

function normalizeTier(raw, fallback) {
  const base = fallback || {};
  const price = Math.round(Number(raw && raw.price != null ? raw.price : base.price));
  if (!Number.isFinite(price) || price < 1 || price > 1000000) return null;
  const sections = Array.isArray(raw && raw.sections) && raw.sections.length
    ? raw.sections.map((s) => String(s).trim()).filter(Boolean)
    : (base.sections || []);
  const level = String((raw && raw.level) || base.level || 'General').slice(0, 40);
  const levelKey = String((raw && raw.levelKey) || base.levelKey || 'GEN').slice(0, 8);
  const desc = String((raw && raw.desc) || base.desc || '').slice(0, 80);
  return { price, label: moneyLabel(price), level, levelKey, desc, sections };
}

function normalizeTiers(input) {
  if (!Array.isArray(input) || !input.length) return DEFAULT_TIERS.map((t) => ({ ...t, sections: t.sections.slice() }));
  const out = [];
  for (let i = 0; i < input.length && i < 20; i++) {
    const tier = normalizeTier(input[i], DEFAULT_TIERS[i]);
    if (tier) out.push(tier);
  }
  return out.length ? out : DEFAULT_TIERS.map((t) => ({ ...t, sections: t.sections.slice() }));
}

module.exports = { DEFAULT_TIERS, normalizeTiers, moneyLabel };
