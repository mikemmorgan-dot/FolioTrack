// FRED series used by the Macro Liquidity Tracker.
// WALCL and WTREGEN are published in millions of USD. RRPONTSYD and M2SL
// are already in billions of USD.

export const FRED_CSV_BASE = 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=';

export const SERIES = {
  WALCL: {
    id: 'WALCL',
    label: 'Fed Assets',
    unit: 'millions',
    cadence: 'weekly',
  },
  WTREGEN: {
    id: 'WTREGEN',
    label: 'TGA',
    unit: 'millions',
    cadence: 'weekly',
  },
  RRPONTSYD: {
    id: 'RRPONTSYD',
    label: 'Reverse Repo',
    unit: 'billions',
    cadence: 'daily',
  },
  M2SL: {
    id: 'M2SL',
    label: 'M2',
    unit: 'billions',
    cadence: 'monthly',
  },
};

export const SERIES_IDS = Object.keys(SERIES);

export function fredCsvUrl(seriesId) {
  return `${FRED_CSV_BASE}${encodeURIComponent(seriesId)}`;
}

export function toBillions(value, unit) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  if (unit === 'millions') return n / 1000;
  return n;
}
