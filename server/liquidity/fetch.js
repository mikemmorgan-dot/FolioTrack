// Fetch FRED public CSVs. No API key is required.

import { parseFredCsv } from './parse.js';
import { SERIES_IDS, fredCsvUrl } from './series.js';

export const FRED_USER_AGENT = 'FolioTrack/1.0 (macro liquidity tracker)';
export const FRED_TIMEOUT_MS = 20000;

export async function fetchFredSeries(seriesId, {
  fetchImpl = globalThis.fetch,
  timeoutMs = FRED_TIMEOUT_MS,
} = {}) {
  const url = fredCsvUrl(seriesId);
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  let res;
  try {
    res = await fetchImpl(url, {
      headers: {
        Accept: 'text/csv,text/plain,*/*',
        'User-Agent': FRED_USER_AGENT,
      },
      signal: ctrl?.signal,
    });
  } catch (e) {
    const err = new Error(e?.name === 'AbortError' ? `FRED ${seriesId} timed out` : (e?.message || `FRED ${seriesId} request failed`));
    err.cause = e;
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
  const text = typeof res?.text === 'function' ? await res.text() : '';
  if (!res?.ok) {
    throw new Error(`FRED ${seriesId} HTTP ${res?.status || 'error'}`);
  }
  if (!text || /<html/i.test(text.slice(0, 80))) {
    throw new Error(`FRED ${seriesId} did not return CSV`);
  }
  const parsed = parseFredCsv(text, seriesId);
  if (!parsed.points.length) {
    throw new Error(`FRED ${seriesId} had no usable observations`);
  }
  return parsed;
}

export async function fetchAllFredSeries(opts = {}) {
  const series = {};
  const errors = [];
  await Promise.all(SERIES_IDS.map(async (id) => {
    try {
      series[id] = await fetchFredSeries(id, opts);
    } catch (e) {
      errors.push({ seriesId: id, error: e.message || String(e) });
    }
  }));
  return { series, errors };
}
