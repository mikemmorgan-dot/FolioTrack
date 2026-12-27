// SEC EDGAR knobs for the insider Form 4 dashboard.
// Fair access: identify the client, stay at or under 5 requests per second.

export const SEC_USER_AGENT = 'FolioTrack/1.0 (https://foliotrack.onrender.com)';
export const SEC_TICKERS_URL = 'https://www.sec.gov/files/company_tickers.json';
export const SEC_SUBMISSIONS_BASE = 'https://data.sec.gov/submissions';
export const SEC_ARCHIVES_BASE = 'https://www.sec.gov/Archives/edgar/data';

export const TICKER_MAP_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const INSIDER_STALE_MS = 6 * 60 * 60 * 1000;
export const INSIDER_LOOKBACK_DAYS = 400;
export const SEC_MIN_INTERVAL_MS = 220;
export const SEC_TIMEOUT_MS = 20000;
export const CLUSTER_WINDOW_DAYS = 30;
export const CLUSTER_MIN_INSIDERS = 2;

export const SKIP_TYPES = new Set(['etf', 'mutualfund', 'cash', 'alt']);
