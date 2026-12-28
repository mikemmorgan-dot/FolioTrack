// Official FRED series for the GDPNow tracker. No API key is required.

export const FRED_CSV_BASE = 'https://fred.stlouisfed.org/graph/fredgraph.csv?id=';

export const GDPNOW_SERIES_ID = 'GDPNOW';
export const BEA_GDP_SERIES_ID = 'A191RL1Q225SBEA';

export const SERIES = {
  GDPNOW: {
    id: GDPNOW_SERIES_ID,
    label: 'Atlanta Fed GDPNow',
    unit: 'saar_pct',
    cadence: 'quarterly',
  },
  A191RL1Q225SBEA: {
    id: BEA_GDP_SERIES_ID,
    label: 'BEA Real GDP',
    unit: 'saar_pct',
    cadence: 'quarterly',
  },
};

export const SERIES_IDS = Object.keys(SERIES);

export const ATLANTA_FED_GDPNOW_URL = 'https://www.atlantafed.org/research-and-data/data/gdpnow';
export const ATLANTA_FED_GDPNOW_LEGACY_URL = 'https://www.atlantafed.org/cqer/research/gdpnow';

export function fredCsvUrl(seriesId) {
  return `${FRED_CSV_BASE}${encodeURIComponent(seriesId)}`;
}
