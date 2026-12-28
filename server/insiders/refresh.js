// Refresh Form 4 filings for currently held SEC equities. Already-parsed
// accession numbers are never re-fetched. Startup does not wait on this.

import {
  INSIDER_LOOKBACK_DAYS,
  INSIDER_STALE_MS,
  TICKER_MAP_MAX_AGE_MS,
} from './config.js';
import { buildCoverage } from './cik.js';
import {
  fetchCompanyTickers,
  fetchForm4Xml,
  fetchSubmissions,
  listRecentForm4s,
} from './fetch.js';
import { emptyInsiderCache } from './memoryStore.js';
import { aggregateSplitFills } from './aggregate.js';
import { filingIndexUrl, parseForm4Xml } from './parse.js';
import { heldUniverse, modelsFromUniverse } from './universe.js';
import { attachModels } from './view.js';

export function cacheIsStale(cache, nowMs = Date.now(), staleMs = INSIDER_STALE_MS) {
  const at = cache?.lastSuccessAt;
  if (!at) return true;
  const t = Date.parse(at);
  if (!Number.isFinite(t)) return true;
  return nowMs - t > staleMs;
}

export function tickerMapIsStale(tickerMap, nowMs = Date.now(), maxAgeMs = TICKER_MAP_MAX_AGE_MS) {
  const at = tickerMap?.fetchedAt;
  if (!at || !tickerMap?.byTicker || !Object.keys(tickerMap.byTicker).length) return true;
  const t = Date.parse(at);
  if (!Number.isFinite(t)) return true;
  return nowMs - t > maxAgeMs;
}

export function lookbackDate(now = new Date(), days = INSIDER_LOOKBACK_DAYS) {
  const d = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  return d.toISOString().slice(0, 10);
}

function tradesFromFilings(filings) {
  const trades = [];
  for (const filing of Object.values(filings || {})) {
    for (const trade of filing?.trades || []) trades.push(trade);
  }
  trades.sort((a, b) => {
    const date = String(b.transactionDate || '').localeCompare(String(a.transactionDate || ''));
    if (date) return date;
    return String(b.filingDate || '').localeCompare(String(a.filingDate || ''));
  });
  return trades;
}

export function publicInsiderView(cache, {
  coverage,
  models,
  refreshing = false,
} = {}) {
  const cov = coverage || cache?.coverage || {
    heldCount: 0,
    trackedCount: 0,
    skippedCount: 0,
    tracked: [],
    skipped: [],
    line: 'No held SEC equities to track.',
  };
  const trades = attachModels(tradesFromFilings(cache?.filings), cov);
  const lastError = cache?.lastError || null;
  const stale = Boolean(lastError && cache?.lastSuccessAt);
  return {
    fetchedAt: cache?.lastSuccessAt || null,
    lastAttemptAt: cache?.lastAttemptAt || null,
    lastError,
    stale,
    staleNote: stale
      ? `Live SEC refresh failed. Showing cached Form 4 data as of ${String(cache.lastSuccessAt).slice(0, 10)}.`
      : null,
    refreshing: Boolean(refreshing),
    coverage: {
      heldCount: cov.heldCount,
      trackedCount: cov.trackedCount,
      skippedCount: cov.skippedCount,
      skippedEtfOrFund: cov.skippedEtfOrFund || 0,
      skippedOther: cov.skippedOther || 0,
      tracked: (cov.tracked || []).map((row) => ({
        ticker: row.ticker,
        name: row.name,
        companyName: row.companyName,
        cik: row.cik,
        models: row.models,
      })),
      skipped: (cov.skipped || []).map((row) => ({
        ticker: row.ticker,
        name: row.name,
        type: row.type,
        skipReason: row.skipReason,
        models: row.models,
      })),
      line: cov.line,
    },
    models: models || modelsFromUniverse([...(cov.tracked || []), ...(cov.skipped || [])]),
    trades,
  };
}

export async function readInsiderPayload(store, { refreshing = false } = {}) {
  const cache = await store.getInsiderCache();
  const holdings = await heldUniverse(store);
  const coverage = buildCoverage(holdings, cache?.tickerMap?.byTicker || {});
  return publicInsiderView(cache, {
    coverage,
    models: modelsFromUniverse(holdings),
    refreshing,
  });
}

let inflightRefresh = null;

export async function refreshInsiders(opts = {}) {
  if (inflightRefresh) return inflightRefresh;
  inflightRefresh = refreshInsidersOnce(opts).finally(() => { inflightRefresh = null; });
  return inflightRefresh;
}

async function refreshInsidersOnce({
  store,
  fetchImpl = globalThis.fetch,
  now = () => new Date(),
  logger = console,
  throttle = true,
} = {}) {
  const prev = { ...emptyInsiderCache(), ...(await store.getInsiderCache()) };
  const attemptedAt = now().toISOString();
  const fetchOpts = { fetchImpl, throttle };
  let lastError = null;

  let tickerMap = prev.tickerMap || { fetchedAt: null, byTicker: {} };
  try {
    if (tickerMapIsStale(tickerMap, now().getTime())) {
      const byTicker = await fetchCompanyTickers(fetchOpts);
      tickerMap = { fetchedAt: attemptedAt, byTicker };
    }
  } catch (e) {
    lastError = e.message;
    logger.warn?.(`[insiders] ticker map refresh failed: ${e.message}`);
    if (!tickerMap?.byTicker || !Object.keys(tickerMap.byTicker).length) {
      const cache = {
        ...prev,
        lastAttemptAt: attemptedAt,
        lastError,
      };
      await store.saveInsiderCache(cache);
      return cache;
    }
  }

  const holdings = await heldUniverse(store);
  const coverage = buildCoverage(holdings, tickerMap.byTicker || {});
  const filings = { ...(prev.filings || {}) };
  const sinceDate = lookbackDate(now());
  const errors = [];

  for (const holding of coverage.tracked) {
    let submissions;
    try {
      submissions = await fetchSubmissions(holding.cik, fetchOpts);
    } catch (e) {
      errors.push(`${holding.ticker}: ${e.message}`);
      logger.warn?.(`[insiders] submissions ${holding.ticker}: ${e.message}`);
      continue;
    }
    const recent = listRecentForm4s(submissions, { sinceDate });
    for (const filing of recent) {
      if (filings[filing.accessionNumber]?.parsedAt) continue;
      try {
        const { xml } = await fetchForm4Xml(holding.cik, filing, fetchOpts);
        const parsed = parseForm4Xml(xml, {
          cik: holding.cik,
          ticker: holding.ticker,
          companyName: holding.companyName,
          accessionNumber: filing.accessionNumber,
          filingDate: filing.filingDate,
          filingUrl: filingIndexUrl(holding.cik, filing.accessionNumber),
        });
        if (!parsed.ok) {
          filings[filing.accessionNumber] = {
            accessionNumber: filing.accessionNumber,
            cik: holding.cik,
            ticker: holding.ticker,
            filingDate: filing.filingDate,
            parsedAt: attemptedAt,
            error: parsed.error,
            trades: [],
          };
          continue;
        }
        filings[filing.accessionNumber] = {
          accessionNumber: filing.accessionNumber,
          cik: holding.cik,
          ticker: holding.ticker,
          filingDate: filing.filingDate,
          parsedAt: attemptedAt,
          error: null,
          trades: aggregateSplitFills(parsed.transactions),
        };
      } catch (e) {
        errors.push(`${holding.ticker} ${filing.accessionNumber}: ${e.message}`);
        logger.warn?.(`[insiders] Form 4 ${filing.accessionNumber}: ${e.message}`);
      }
    }
  }

  const ok = errors.length === 0 && !lastError;
  const cache = {
    tickerMap,
    filings,
    coverage,
    lastAttemptAt: attemptedAt,
    lastSuccessAt: ok ? attemptedAt : (prev.lastSuccessAt || attemptedAt),
    lastError: ok ? null : (lastError || errors.slice(0, 4).join('; ')),
  };
  await store.saveInsiderCache(cache);
  if (!ok) logger.warn?.(`[insiders] refresh incomplete: ${cache.lastError}`);
  else logger.log?.(`[insiders] refreshed ${coverage.trackedCount} tickers, ${Object.keys(filings).length} cached filings`);
  return cache;
}
