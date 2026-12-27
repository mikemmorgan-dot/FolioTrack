// Parse FRED fredgraph.csv payloads. Missing observations are stored as "."
// and are skipped. Dates stay YYYY-MM-DD.

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function parseFredCsv(text, seriesId) {
  const raw = String(text || '').replace(/^\uFEFF/, '');
  const lines = raw.split(/\r?\n/);
  const points = [];
  let headerSeen = false;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const cols = trimmed.split(',');
    if (!headerSeen) {
      headerSeen = true;
      const first = String(cols[0] || '').trim().toLowerCase();
      if (first === 'observation_date' || first === 'date') continue;
    }
    const date = String(cols[0] || '').trim();
    const valueRaw = String(cols[1] == null ? '' : cols[1]).trim();
    if (!DATE_RE.test(date)) continue;
    if (!valueRaw || valueRaw === '.') continue;
    const value = Number(valueRaw);
    if (!Number.isFinite(value)) continue;
    points.push({ date, value });
  }

  points.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return {
    seriesId: seriesId || null,
    points,
  };
}

export function latestOnOrBefore(points, date) {
  if (!Array.isArray(points) || !points.length || !date) return null;
  let lo = 0;
  let hi = points.length - 1;
  let found = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const row = points[mid];
    if (row.date <= date) {
      found = row;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}
