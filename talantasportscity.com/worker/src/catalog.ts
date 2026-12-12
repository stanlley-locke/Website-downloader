import defaults from '../../lib/default-prices.json';

export interface PriceTier {
  price: number;
  label: string;
  level: string;
  levelKey: string;
  desc: string;
  enabled: boolean;
  sections: string[];
}

function moneyLabel(price: number): string {
  return 'KSh ' + Number(price).toLocaleString('en-KE');
}

function cloneDefault(t: PriceTier): PriceTier {
  return { ...t, enabled: t.enabled !== false, sections: t.sections.slice() };
}

export function normalizeTiers(input: unknown): PriceTier[] {
  const fallback = defaults as PriceTier[];
  if (!Array.isArray(input) || !input.length) {
    return fallback.map(cloneDefault);
  }
  const out: PriceTier[] = [];
  for (let i = 0; i < input.length && i < 20; i++) {
    const raw = input[i] as Partial<PriceTier>;
    const base = fallback[i];
    const price = Math.round(Number(raw?.price != null ? raw.price : base?.price));
    if (!Number.isFinite(price) || price < 1 || price > 5_000_000) continue;
    const sections =
      Array.isArray(raw?.sections) && raw.sections.length
        ? raw.sections.map((s) => String(s).trim()).filter(Boolean)
        : (base?.sections || []).slice();
    out.push({
      price,
      label: moneyLabel(price),
      level: String(raw?.level || base?.level || 'General').slice(0, 40),
      levelKey: String(raw?.levelKey || base?.levelKey || 'GEN').slice(0, 8),
      desc: String(raw?.desc || base?.desc || '').slice(0, 80),
      enabled: raw?.enabled !== undefined ? raw.enabled !== false : (base?.enabled !== false),
      sections,
    });
  }
  if (!out.length) return fallback.map(cloneDefault);
  for (const key of ['GD', 'SB']) {
    const def = fallback.find((t) => t.levelKey === key);
    if (def && !out.some((t) => t.levelKey === key || (def.sections[0] && t.sections.includes(def.sections[0])))) {
      out.push(cloneDefault(def));
    }
  }
  return out;
}
