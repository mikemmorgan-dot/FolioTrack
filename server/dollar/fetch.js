// Fetch Dollar Tracker inputs. FRED CSVs need no key. DXY and spot gold
// try a keyed provider first, then Yahoo. Every hop is optional except that
// the dollar index must resolve from DXY or the FRED broad dollar fallback.

import { parseFredCsv } from '../liquidity/parse.js';
import { FRED_IDS, fredCsvUrl, trimSeries } from './series.js';

export const FRED_USER_AGENT = 'FolioTrack/1.0 (macro dollar tracker)';
export const FETCH_TIMEOUT_MS = 20000;
export const YAHOO_CHART = 'https://query2.finance.yahoo.com/v8/finance/chart';
export const TWELVEDATA_BASE = 'https://api.twelvedata.com';

function timeoutSignal(timeoutMs) {
  return typeof AbortSignal !== 'undefined' && AbortSignal.timeout
    ? AbortSignal.timeout(timeoutMs)
    : undefined;
}

async function readText(res) {
  return typeof res?.text === 'function' ? res.text() : '';
}

export async function fetchFredSeries(seriesId, {
  fetchImpl = globalThis.fetch,
  timeoutMs = FETCH_TIMEOUT_MS,
} = {}) {
  const url = fredCsvUrl(seriesId);
  let res;
  try {
    res = await fetchImpl(url, {
      headers: {
        Accept: 'text/csv,text/plain,*/*',
        'User-Agent': FRED_USER_AGENT,
      },
      signal: timeoutSignal(timeoutMs),
    });
  } catch (e) {
    const err = new Error(e?.name === 'AbortError' || e?.name === 'TimeoutError'
      ? `FRED ${seriesId} timed out`
      : (e?.message || `FRED ${seriesId} request failed`));
    err.cause = e;
    throw err;
  }
  const text = await readText(res);
  if (!res?.ok) throw new Error(`FRED ${seriesId} HTTP ${res?.status || 'error'}`);
  if (!text || /<html/i.test(text.slice(0, 80))) {
    throw new Error(`FRED ${seriesId} did not return CSV`);
  }
  const parsed = parseFredCsv(text, seriesId);
  if (!parsed.points.length) throw new Error(`FRED ${seriesId} had no usable observations`);
  return { ...parsed, points: trimSeries(parsed.points) };
}

export function parseYahooChart(json, symbol) {
  const result = json?.chart?.result?.[0];
  if (!result) {
    const desc = json?.chart?.error?.description || `Yahoo has no chart for ${symbol}`;
    throw new Error(desc);
  }
  const ts = result.timestamp || [];
  const closes = result.indicators?.quote?.[0]?.close || [];
  const points = [];
  for (let i = 0; i < ts.length; i += 1) {
    const close = Number(closes[i]);
    if (!Number.isFinite(close) || close <= 0) continue;
    const date = new Date(ts[i] * 1000).toISOString().slice(0, 10);
    points.push({ date, value: close });
  }
  points.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  if (!points.length) throw new Error(`Yahoo ${symbol} had no usable closes`);
  return {
    seriesId: symbol,
    points: trimSeries(points),
    meta: {
      symbol: result.meta?.symbol || symbol,
      instrumentType: result.meta?.instrumentType || null,
      currency: result.meta?.currency || null,
    },
  };
}

export async function fetchYahooDaily(symbol, {
  fetchImpl = globalThis.fetch,
  timeoutMs = FETCH_TIMEOUT_MS,
} = {}) {
  const url = `${YAHOO_CHART}/${encodeURIComponent(symbol)}?interval=1d&range=10y`;
  let res;
  try {
    res = await fetchImpl(url, {
      headers: {
        Accept: 'application/json',
        'User-Agent': 'Mozilla/5.0 (compatible; FolioTrack/1.0)',
      },
      signal: timeoutSignal(timeoutMs),
    });
  } catch (e) {
    throw new Error(e?.message || `Yahoo ${symbol} request failed`);
  }
  const text = await readText(res);
  if (!res?.ok) throw new Error(`Yahoo ${symbol} HTTP ${res?.status || 'error'}`);
  let json;
  try { json = JSON.parse(text); } catch { throw new Error(`Yahoo ${symbol} did not return JSON`); }
  return parseYahooChart(json, symbol);
}

export function parseTwelveSeries(json, symbol) {
  if (!json || json.status === 'error' || json.code >= 400) {
    throw new Error(`Twelve Data: ${json?.message || `no data for ${symbol}`}`);
  }
  const values = Array.isArray(json.values) ? json.values : [];
  const points = values
    .map((row) => ({ date: String(row.datetime || '').slice(0, 10), value: Number(row.close) }))
    .filter((row) => /^\d{4}-\d{2}-\d{2}$/.test(row.date) && Number.isFinite(row.value) && row.value > 0)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  if (!points.length) throw new Error(`Twelve Data returned no rows for ${symbol}`);
  return { seriesId: symbol, points: trimSeries(points) };
}

export async function fetchTwelveDaily(symbol, {
  fetchImpl = globalThis.fetch,
  apiKey = process.env.TWELVEDATA_API_KEY,
  timeoutMs = FETCH_TIMEOUT_MS,
} = {}) {
  const key = String(apiKey || '').trim();
  if (!key) throw new Error('TWELVEDATA_API_KEY not configured');
  const url = new URL(`${TWELVEDATA_BASE}/time_series`);
  url.searchParams.set('symbol', symbol);
  url.searchParams.set('interval', '1day');
  url.searchParams.set('outputsize', '5000');
  url.searchParams.set('apikey', key);
  let res;
  try {
    res = await fetchImpl(url.toString(), {
      headers: { Accept: 'application/json' },
      signal: timeoutSignal(timeoutMs),
    });
  } catch (e) {
    throw new Error(e?.message || `Twelve Data ${symbol} request failed`);
  }
  const text = await readText(res);
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  if (!res?.ok) throw new Error(`Twelve Data ${symbol} HTTP ${res?.status || 'error'}`);
  return parseTwelveSeries(json, symbol);
}

async function tryHops(hops) {
  const errors = [];
  for (const hop of hops) {
    try {
      const result = await hop.run();
      if (result?.points?.length) return { ...result, errors };
    } catch (e) {
      errors.push({ source: hop.source, error: e.message || String(e) });
    }
  }
  return { points: [], errors };
}

export async function resolveDollarIndex(opts = {}) {
  const hops = [];
  if (String(opts.apiKey ?? process.env.TWELVEDATA_API_KEY ?? '').trim()) {
    hops.push({
      source: 'twelvedata',
      run: async () => {
        const parsed = await fetchTwelveDaily('DXY', opts);
        return {
          ...parsed,
          kind: 'dxy',
          seriesId: 'DXY',
          label: 'US Dollar Index (DXY)',
          source: 'Twelve Data',
          sourceNote: 'ICE US Dollar Index via Twelve Data.',
          proxy: false,
        };
      },
    });
  }
  hops.push({
    source: 'yahoo',
    run: async () => {
      const parsed = await fetchYahooDaily('DX-Y.NYB', opts);
      return {
        ...parsed,
        kind: 'dxy',
        seriesId: 'DX-Y.NYB',
        label: 'US Dollar Index (DXY)',
        source: 'Yahoo Finance',
        sourceNote: 'ICE US Dollar Index via Yahoo Finance (DX-Y.NYB).',
        proxy: false,
      };
    },
  });
  hops.push({
    source: 'fred',
    run: async () => {
      const parsed = await fetchFredSeries('DTWEXBGS', opts);
      return {
        ...parsed,
        kind: 'broad',
        seriesId: 'DTWEXBGS',
        label: 'Nominal Broad U.S. Dollar Index',
        source: 'FRED',
        sourceNote: 'DXY was unavailable. Showing FRED DTWEXBGS, the Nominal Broad U.S. Dollar Index, which is a different series from ICE DXY.',
        proxy: true,
      };
    },
  });
  const resolved = await tryHops(hops);
  if (!resolved.points.length) {
    const detail = resolved.errors.map((row) => `${row.source}: ${row.error}`).join('; ');
    throw new Error(detail || 'Dollar index fetch failed');
  }
  return resolved;
}

export async function resolveGold(opts = {}) {
  const hops = [];
  if (String(opts.apiKey ?? process.env.TWELVEDATA_API_KEY ?? '').trim()) {
    hops.push({
      source: 'twelvedata',
      run: async () => {
        const parsed = await fetchTwelveDaily('XAU/USD', opts);
        return {
          ...parsed,
          seriesId: 'XAU/USD',
          label: 'Gold (XAU/USD)',
          source: 'Twelve Data',
          sourceNote: 'Spot gold in US dollars per troy ounce via Twelve Data.',
          proxy: false,
        };
      },
    });
  }
  hops.push({
    source: 'yahoo',
    run: async () => {
      const parsed = await fetchYahooDaily('GC=F', opts);
      return {
        ...parsed,
        seriesId: 'GC=F',
        label: 'Gold (COMEX futures)',
        source: 'Yahoo Finance',
        sourceNote: 'Spot XAU/USD was unavailable. Showing COMEX gold futures (GC=F) as a proxy, not the spot XAU/USD print.',
        proxy: true,
      };
    },
  });
  return tryHops(hops);
}

export async function resolveUsdCad(opts = {}) {
  const hops = [
    {
      source: 'fred',
      run: async () => {
        const parsed = await fetchFredSeries('DEXCAUS', opts);
        return {
          ...parsed,
          seriesId: 'DEXCAUS',
          label: 'USD/CAD',
          source: 'FRED',
          sourceNote: 'FRED DEXCAUS, Canadian dollars per one US dollar.',
          proxy: false,
        };
      },
    },
    {
      source: 'yahoo',
      run: async () => {
        const parsed = await fetchYahooDaily('CAD=X', opts);
        return {
          ...parsed,
          seriesId: 'CAD=X',
          label: 'USD/CAD',
          source: 'Yahoo Finance',
          sourceNote: 'FRED DEXCAUS was unavailable. Showing Yahoo CAD=X as USD/CAD.',
          proxy: true,
        };
      },
    },
  ];
  return tryHops(hops);
}

export async function fetchDollarInputs(opts = {}) {
  const errors = [];
  const fred = {};
  await Promise.all(FRED_IDS.map(async (id) => {
    try {
      fred[id] = await fetchFredSeries(id, opts);
    } catch (e) {
      errors.push({ seriesId: id, error: e.message || String(e) });
    }
  }));

  let dollar = null;
  try {
    dollar = await resolveDollarIndex(opts);
    errors.push(...(dollar.errors || []).map((row) => ({ seriesId: 'DXY', error: `${row.source}: ${row.error}` })));
  } catch (e) {
    errors.push({ seriesId: 'DXY', error: e.message || String(e) });
  }

  const gold = await resolveGold(opts);
  if (!gold.points.length) {
    errors.push({ seriesId: 'GOLD', error: gold.errors.map((row) => `${row.source}: ${row.error}`).join('; ') || 'Gold fetch failed' });
  }

  let usdcad = null;
  if (fred.DEXCAUS?.points?.length) {
    usdcad = {
      ...fred.DEXCAUS,
      seriesId: 'DEXCAUS',
      label: 'USD/CAD',
      source: 'FRED',
      sourceNote: 'FRED DEXCAUS, Canadian dollars per one US dollar.',
      proxy: false,
    };
  } else {
    usdcad = await resolveUsdCad(opts);
    if (!usdcad.points.length) {
      errors.push({ seriesId: 'USDCAD', error: usdcad.errors.map((row) => `${row.source}: ${row.error}`).join('; ') || 'USD/CAD fetch failed' });
    }
  }

  return { fred, dollar, gold, usdcad, errors };
}
