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
  if (!Number.isFinite(price) || price < 1 || price > 5000000) return null;
  const sections = Array.isArray(raw && raw.sections) && raw.sections.length
    ? raw.sections.map((s) => String(s).trim()).filter(Boolean)
    : (base.sections || []);
  const level = String((raw && raw.level) || base.level || 'General').slice(0, 40);
  const levelKey = String((raw && raw.levelKey) || base.levelKey || 'GEN').slice(0, 8);
  const desc = String((raw && raw.desc) || base.desc || '').slice(0, 80);
  const enabled = raw && raw.enabled !== undefined ? raw.enabled !== false : (base.enabled !== false);
  return { price, label: moneyLabel(price), level, levelKey, desc, enabled, sections };
}

function cloneDefault(t) {
  return { ...t, enabled: t.enabled !== false, sections: t.sections.slice() };
}

function normalizeTiers(input) {
  if (!Array.isArray(input) || !input.length) return DEFAULT_TIERS.map(cloneDefault);
  const out = [];
  for (let i = 0; i < input.length && i < 20; i++) {
    const tier = normalizeTier(input[i], DEFAULT_TIERS[i]);
    if (tier) out.push(tier);
  }
  if (!out.length) return DEFAULT_TIERS.map(cloneDefault);
  // Ensure Skyboxes and Gold tiers exist if upgrading from an older 7-tier saved list
  for (const key of ['GD', 'SB']) {
    const def = DEFAULT_TIERS.find((t) => t.levelKey === key);
    if (def && !out.some((t) => t.levelKey === key || (def.sections[0] && t.sections.includes(def.sections[0])))) {
      out.push(cloneDefault(def));
    }
  }
  return out;
}

module.exports = { DEFAULT_TIERS, normalizeTiers, moneyLabel };
