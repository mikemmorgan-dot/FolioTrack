// Dollar Tracker series. DXY is ICE data and is not on FRED. The tracker
// tries a keyed provider, then Yahoo DX-Y.NYB, then FRED's Nominal Broad
// U.S. Dollar Index and labels whichever series is actually shown.

export const FRED_CSV_BASE = 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=';

export const FRED_SERIES = {
  DTWEXBGS: {
    id: 'DTWEXBGS',
    label: 'Nominal Broad U.S. Dollar Index',
    unit: 'index',
    cadence: 'daily',
  },
  DEXCAUS: {
    id: 'DEXCAUS',
    label: 'USD/CAD',
    unit: 'cad_per_usd',
    cadence: 'daily',
  },
  BAMLEMCBPIOAS: {
    id: 'BAMLEMCBPIOAS',
    label: 'EM corporate OAS',
    unit: 'percent',
    cadence: 'daily',
  },
  DTWEXEMEGS: {
    id: 'DTWEXEMEGS',
    label: 'Nominal EM U.S. Dollar Index',
    unit: 'index',
    cadence: 'daily',
  },
  DGS10: {
    id: 'DGS10',
    label: 'US 10-year yield',
    unit: 'percent',
    cadence: 'daily',
  },
};

export const FRED_IDS = Object.keys(FRED_SERIES);

export const DXY_FALLBACK_2022_HIGH = 114.11;
export const BROAD_DOLLAR_FALLBACK_2022_HIGH = 128.45;

export function fredCsvUrl(seriesId) {
  return `${FRED_CSV_BASE}${encodeURIComponent(seriesId)}`;
}

export function trimSeries(points, years = 12) {
  const rows = Array.isArray(points) ? points : [];
  if (!rows.length) return [];
  const last = rows[rows.length - 1].date;
  const startMs = Date.parse(`${last}T00:00:00Z`) - years * 365.25 * 86400000;
  if (!Number.isFinite(startMs)) return rows;
  const start = new Date(startMs).toISOString().slice(0, 10);
  return rows.filter((row) => row.date >= start);
}
