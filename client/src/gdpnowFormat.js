export const TIMEFRAMES = [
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

export function formatSaar(n, digits = 1) {
  if (n == null || !Number.isFinite(Number(n))) return 'n/a';
  const v = Number(n);
  const sign = v > 0 ? '+' : '';
  return `${sign}${v.toFixed(digits)}%`;
}

export function formatPp(n, digits = 1) {
  if (n == null || !Number.isFinite(Number(n))) return 'n/a';
  const v = Number(n);
  const sign = v > 0 ? '+' : '';
  return `${sign}${v.toFixed(digits)} pp`;
}

export function signClass(n) {
  if (n == null || !Number.isFinite(Number(n)) || Number(n) === 0) return '';
  return Number(n) > 0 ? 'pos' : 'neg';
}

export function regimeClass(regime) {
  if (regime === 'Strong Growth' || regime === 'Moderate Growth') return 'green';
  if (regime === 'Slowing' || regime === 'Contracting') return 'amber';
  return 'neutral';
}

export function filterSeries(points, timeframeId, asOf) {
  const rows = Array.isArray(points) ? points : [];
  const tf = TIMEFRAMES.find((t) => t.id === timeframeId) || TIMEFRAMES[0];
  if (!tf.days || !rows.length) return rows;
  const end = asOf || rows[rows.length - 1].date;
  const endMs = Date.parse(`${String(end).slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(endMs)) return rows;
  const start = new Date(endMs - tf.days * 86400000).toISOString().slice(0, 10);
  return rows.filter((row) => row.date >= start);
}

export function alignChartSeries(gdpNow = [], bea = []) {
  const nowRows = Array.isArray(gdpNow) ? gdpNow : [];
  const start = nowRows[0]?.date || null;
  const beaRows = (Array.isArray(bea) ? bea : []).filter((p) => !start || p.date >= start);
  const dates = [...new Set([
    ...nowRows.map((p) => p.date),
    ...beaRows.map((p) => p.date),
  ])].sort();
  const nowMap = new Map(nowRows.map((p) => [p.date, p.value]));
  const beaMap = new Map(beaRows.map((p) => [p.date, p.value]));
  return dates.map((date) => ({
    date,
    gdpNow: nowMap.has(date) ? nowMap.get(date) : null,
    bea: beaMap.has(date) ? beaMap.get(date) : null,
  }));
}
