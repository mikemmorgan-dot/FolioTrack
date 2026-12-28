// Parse FRED fredgraph.csv payloads and label quarterly observation dates.
// Missing observations are stored as "." and are skipped. Dates stay YYYY-MM-DD.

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

export function quarterFromDate(isoDate) {
  const raw = String(isoDate || '').slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!year || month < 1 || month > 12) return null;
  const quarter = Math.ceil(month / 3);
  return {
    year,
    quarter,
    date: `${year}-${String((quarter - 1) * 3 + 1).padStart(2, '0')}-01`,
    label: `Q${quarter} ${year}`,
  };
}

export function quarterLabel(isoDate) {
  return quarterFromDate(isoDate)?.label || null;
}

export function parseUsDate(text) {
  const raw = String(text || '').trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
  if (us) {
    const month = String(us[1]).padStart(2, '0');
    const day = String(us[2]).padStart(2, '0');
    return `${us[3]}-${month}-${day}`;
  }
  const long = /^([A-Za-z]+)\s+(\d{1,2}),\s+(\d{4})$/.exec(raw);
  if (!long) return null;
  const months = {
    january: '01', february: '02', march: '03', april: '04',
    may: '05', june: '06', july: '07', august: '08',
    september: '09', october: '10', november: '11', december: '12',
  };
  const month = months[long[1].toLowerCase()];
  if (!month) return null;
  return `${long[3]}-${month}-${String(long[2]).padStart(2, '0')}`;
}

export function round(n, digits = 4) {
  if (n == null || !Number.isFinite(Number(n))) return null;
  const f = 10 ** digits;
  return Math.round(Number(n) * f) / f;
}
