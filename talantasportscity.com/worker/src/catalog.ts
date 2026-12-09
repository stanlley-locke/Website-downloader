import defaults from '../../lib/default-prices.json';

export interface PriceTier {
  price: number;
  label: string;
  level: string;
  levelKey: string;
  desc: string;
  sections: string[];
}

function moneyLabel(price: number): string {
  return 'KSh ' + Number(price).toLocaleString('en-KE');
}

export function normalizeTiers(input: unknown): PriceTier[] {
  const fallback = defaults as PriceTier[];
  if (!Array.isArray(input) || !input.length) {
    return fallback.map((t) => ({ ...t, sections: t.sections.slice() }));
  }
  const out: PriceTier[] = [];
  for (let i = 0; i < input.length && i < 20; i++) {
    const raw = input[i] as Partial<PriceTier>;
    const base = fallback[i];
    const price = Math.round(Number(raw?.price != null ? raw.price : base?.price));
    if (!Number.isFinite(price) || price < 1 || price > 1_000_000) continue;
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
      sections,
    });
  }
  return out.length ? out : fallback.map((t) => ({ ...t, sections: t.sections.slice() }));
}
