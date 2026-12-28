// Fetch FRED public CSVs and the Atlanta Fed GDPNow HTML page. No API key.

import { parseFredCsv } from './parse.js';
import { parseAtlantaFedHtml } from './atlanta.js';
import {
  ATLANTA_FED_GDPNOW_LEGACY_URL,
  ATLANTA_FED_GDPNOW_URL,
  SERIES_IDS,
  fredCsvUrl,
} from './series.js';

export const GDPNOW_USER_AGENT = 'FolioTrack/1.0 (gdpnow tracker)';
export const FRED_TIMEOUT_MS = 20000;
export const ATLANTA_TIMEOUT_MS = 25000;

async function fetchText(url, {
  fetchImpl = globalThis.fetch,
  timeoutMs = FRED_TIMEOUT_MS,
  accept = 'text/plain,*/*',
} = {}) {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  let res;
  try {
    res = await fetchImpl(url, {
      headers: {
        Accept: accept,
        'User-Agent': GDPNOW_USER_AGENT,
      },
      redirect: 'follow',
      signal: ctrl?.signal,
    });
  } catch (e) {
    const err = new Error(e?.name === 'AbortError' ? `${url} timed out` : (e?.message || `${url} request failed`));
    err.cause = e;
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
  const text = typeof res?.text === 'function' ? await res.text() : '';
  return { res, text };
}

export async function fetchFredSeries(seriesId, opts = {}) {
  const url = fredCsvUrl(seriesId);
  const { res, text } = await fetchText(url, {
    ...opts,
    timeoutMs: opts.timeoutMs || FRED_TIMEOUT_MS,
    accept: 'text/csv,text/plain,*/*',
  });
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

export async function fetchAtlantaFedPage(opts = {}) {
  const urls = [ATLANTA_FED_GDPNOW_URL, ATLANTA_FED_GDPNOW_LEGACY_URL];
  let lastError = null;
  for (const url of urls) {
    try {
      const { res, text } = await fetchText(url, {
        ...opts,
        timeoutMs: opts.timeoutMs || ATLANTA_TIMEOUT_MS,
        accept: 'text/html,application/xhtml+xml,*/*',
      });
      if (!res?.ok) {
        lastError = new Error(`Atlanta Fed GDPNow HTTP ${res?.status || 'error'}`);
        continue;
      }
      if (!text || text.length < 200) {
        lastError = new Error('Atlanta Fed GDPNow page was empty');
        continue;
      }
      return parseAtlantaFedHtml(text);
    } catch (e) {
      lastError = e;
    }
  }
  throw lastError || new Error('Atlanta Fed GDPNow page was unreachable');
}
