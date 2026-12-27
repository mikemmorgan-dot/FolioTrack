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

export function formatBillions(n, { signed = false, digits = 1 } = {}) {
  if (n == null || !Number.isFinite(Number(n))) return 'n/a';
  const v = Number(n);
  const abs = Math.abs(v);
  const body = abs >= 1000 ? `$${(abs / 1000).toFixed(2)}T` : `$${abs.toFixed(digits)}B`;
  if (!signed) return v < 0 ? `-${body}` : body;
  if (v > 0) return `+${body}`;
  if (v < 0) return `-${body}`;
  return body;
}

export function formatPct(n, digits = 2) {
  if (n == null || !Number.isFinite(Number(n))) return 'n/a';
  const v = Number(n);
  const sign = v > 0 ? '+' : '';
  return `${sign}${v.toFixed(digits)}%`;
}

export function signClass(n) {
  if (n == null || !Number.isFinite(Number(n)) || Number(n) === 0) return '';
  return Number(n) > 0 ? 'pos' : 'neg';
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
