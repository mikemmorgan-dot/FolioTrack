// Resolve held tickers to SEC CIKs using company_tickers.json.
// ETFs, funds, cash, and alts are skipped even when a CIK exists.
// Canadian listings are retried without the exchange suffix (.TO, .V).

import { SKIP_TYPES } from './config.js';

export function padCik(cik) {
  const digits = String(cik ?? '').replace(/\D/g, '');
  if (!digits) return null;
  return digits.padStart(10, '0');
}

export function cikNumber(cik) {
  const padded = padCik(cik);
  if (!padded) return null;
  return String(Number(padded));
}

export function parseCompanyTickers(payload) {
  const byTicker = {};
  const rows = payload && typeof payload === 'object' ? Object.values(payload) : [];
  for (const row of rows) {
    const ticker = String(row?.ticker || '').trim().toUpperCase();
    const cik = padCik(row?.cik_str ?? row?.cik);
    if (!ticker || !cik) continue;
    byTicker[ticker] = {
      ticker,
      cik,
      title: String(row?.title || '').trim() || ticker,
    };
  }
  return byTicker;
}

export function tickerCandidates(symbol) {
  const raw = String(symbol || '').trim().toUpperCase();
  if (!raw) return [];
  const out = [raw];
  const stripped = raw.replace(/\.(TO|V|NE|CN)$/i, '');
  if (stripped && stripped !== raw) out.push(stripped);
  const dashed = raw.replace(/\./g, '-');
  if (dashed && !out.includes(dashed)) out.push(dashed);
  const strippedDashed = stripped.replace(/\./g, '-');
  if (strippedDashed && !out.includes(strippedDashed)) out.push(strippedDashed);
  return out;
}

export function lookupCik(symbol, byTicker) {
  const map = byTicker || {};
  for (const candidate of tickerCandidates(symbol)) {
    if (map[candidate]) return { ...map[candidate], matchedTicker: candidate };
  }
  return null;
}

export function skipReason(holding) {
  const type = String(holding?.type || '').toLowerCase();
  if (type === 'etf') return 'ETF';
  if (type === 'mutualfund') return 'mutual fund';
  if (type === 'cash') return 'cash';
  if (type === 'alt') return 'alternative';
  if (SKIP_TYPES.has(type)) return type;
  return null;
}

export function classifyHolding(holding, byTicker) {
  const reason = skipReason(holding);
  if (reason) {
    return {
      ticker: holding.ticker,
      name: holding.name,
      type: holding.type,
      models: holding.models || [],
      tracked: false,
      skipReason: reason,
      cik: null,
      companyName: holding.name || holding.ticker,
    };
  }
  const hit = lookupCik(holding.ticker, byTicker);
  if (!hit) {
    return {
      ticker: holding.ticker,
      name: holding.name,
      type: holding.type,
      models: holding.models || [],
      tracked: false,
      skipReason: 'no SEC CIK',
      cik: null,
      companyName: holding.name || holding.ticker,
    };
  }
  return {
    ticker: holding.ticker,
    name: holding.name,
    type: holding.type,
    models: holding.models || [],
    tracked: true,
    skipReason: null,
    cik: hit.cik,
    companyName: hit.title || holding.name || holding.ticker,
    secTicker: hit.matchedTicker,
  };
}

export function buildCoverage(holdings, byTicker) {
  const mapReady = byTicker && Object.keys(byTicker).length > 0;
  if (!mapReady) {
    const classified = (holdings || []).map((h) => {
      const reason = skipReason(h);
      return {
        ticker: h.ticker,
        name: h.name,
        type: h.type,
        models: h.models || [],
        tracked: false,
        skipReason: reason || 'SEC ticker map pending',
        cik: null,
        companyName: h.name || h.ticker,
      };
    });
    const skipped = classified.filter((row) => row.skipReason !== 'SEC ticker map pending');
    return {
      heldCount: classified.length,
      trackedCount: 0,
      skippedCount: skipped.length,
      skippedEtfOrFund: skipped.filter((row) => row.skipReason === 'ETF' || row.skipReason === 'mutual fund').length,
      skippedOther: skipped.length,
      tracked: [],
      skipped,
      classified,
      line: 'SEC ticker map is loading. Held equities will be matched to Form 4 filers after the first refresh.',
    };
  }
  const classified = (holdings || []).map((h) => classifyHolding(h, byTicker));
  const tracked = classified.filter((row) => row.tracked);
  const skipped = classified.filter((row) => !row.tracked);
  const etfOrFund = skipped.filter((row) => row.skipReason === 'ETF' || row.skipReason === 'mutual fund').length;
  const other = skipped.length - etfOrFund;
  const line = tracked.length
    ? `Tracking ${tracked.length} held SEC ${tracked.length === 1 ? 'equity' : 'equities'}. Skipped ${skipped.length} ETF, fund, cash, alternative, and non-SEC ${skipped.length === 1 ? 'holding' : 'holdings'}.`
    : `No held SEC equities to track. Skipped ${skipped.length} ETF, fund, cash, alternative, and non-SEC ${skipped.length === 1 ? 'holding' : 'holdings'}.`;
  return {
    heldCount: classified.length,
    trackedCount: tracked.length,
    skippedCount: skipped.length,
    skippedEtfOrFund: etfOrFund,
    skippedOther: other,
    tracked,
    skipped,
    classified,
    line,
  };
}
