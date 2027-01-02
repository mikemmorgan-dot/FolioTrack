export const TIMEFRAMES = [
  { id: '6M', label: '6M', days: 183 },
  { id: '1Y', label: '1Y', days: 365 },
  { id: '3Y', label: '3Y', days: 1096 },
  { id: '5Y', label: '5Y', days: 1826 },
  { id: 'ALL', label: 'ALL', days: null },
];

export function prettyDate(iso) {
  if (!iso) return 'n/a';
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return String(iso);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  });
}

export function formatNumber(n, digits = 2) {
  if (n == null || !Number.isFinite(Number(n))) return 'n/a';
  return Number(n).toLocaleString('en-CA', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function formatPct(n, digits = 2) {
  if (n == null || !Number.isFinite(Number(n))) return 'n/a';
  const v = Number(n);
  const sign = v > 0 ? '+' : '';
  return `${sign}${v.toFixed(digits)}%`;
}

export function formatSigned(n, digits = 2) {
  if (n == null || !Number.isFinite(Number(n))) return 'n/a';
  const v = Number(n);
  const sign = v > 0 ? '+' : '';
  return `${sign}${v.toFixed(digits)}`;
}

export function formatBps(n) {
  if (n == null || !Number.isFinite(Number(n))) return 'n/a';
  const v = Number(n);
  const sign = v > 0 ? '+' : '';
  return `${sign}${v.toFixed(1)} bp`;
}

export function signClass(n) {
  if (n == null || !Number.isFinite(Number(n)) || Number(n) === 0) return '';
  return Number(n) > 0 ? 'pos' : 'neg';
}

export function regimeClass(regime) {
  if (regime === 'Rising' || regime === 'Dollar bid' || regime === 'Milkshake watch' || regime === 'CAD weakening' || regime === 'CAD weak, 52-week high' || regime === 'Spreads widening' || regime === 'Spreads wider YoY' || regime === 'Yields rising') {
    return 'amber';
  }
  if (regime === 'Falling' || regime === 'Dollar offered' || regime === 'CAD firming' || regime === 'Spreads tightening' || regime === 'Bull market' || regime === 'Yields falling') {
    return 'green';
  }
  if (regime === 'Bear market' || regime === 'Below 200-day' || regime === 'Correcting') return 'amber';
  return 'neutral';
}

export function filterSeries(points, timeframeId, asOf) {
  const rows = Array.isArray(points) ? points : [];
  const tf = TIMEFRAMES.find((t) => t.id === timeframeId) || TIMEFRAMES[1];
  if (!tf.days || !rows.length) return rows;
  const end = asOf || rows[rows.length - 1].date;
  const endMs = Date.parse(`${end}T00:00:00Z`);
  if (!Number.isFinite(endMs)) return rows;
  const start = new Date(endMs - tf.days * 86400000).toISOString().slice(0, 10);
  return rows.filter((row) => row.date >= start);
}

export function thinSeries(points, maxPoints = 280) {
  const rows = Array.isArray(points) ? points : [];
  if (rows.length <= maxPoints) return rows;
  const step = (rows.length - 1) / (maxPoints - 1);
  const out = [];
  for (let i = 0; i < maxPoints; i += 1) {
    out.push(rows[Math.round(i * step)]);
  }
  return out;
}

export function formatLevel(card) {
  if (!card || card.value == null) return 'n/a';
  if (card.unit === 'usd') return `$${formatNumber(card.value, 2)}`;
  if (card.unit === 'percent') return `${formatNumber(card.value, 2)}%`;
  if (card.unit === 'cad_per_usd') return formatNumber(card.value, 4);
  return formatNumber(card.value, card.unit === 'index' ? 2 : 2);
}
