// Window, model, side, and 10b5-1 filters plus summary, clusters, and rollup.

import { CLUSTER_MIN_INSIDERS, CLUSTER_WINDOW_DAYS } from './config.js';

export const WINDOWS = {
  '30D': 30,
  '90D': 90,
  '6M': 182,
  '1Y': 365,
};

export function windowDays(windowId) {
  return WINDOWS[windowId] || WINDOWS['90D'];
}

export function tradeDate(trade) {
  return String(trade?.transactionDate || trade?.filingDate || '').slice(0, 10);
}

export function inWindow(trade, days, asOf) {
  const date = tradeDate(trade);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const end = asOf ? new Date(`${String(asOf).slice(0, 10)}T00:00:00Z`) : new Date();
  if (Number.isNaN(end.getTime())) return false;
  const start = new Date(end.getTime() - (Number(days) || 90) * 24 * 60 * 60 * 1000);
  const t = new Date(`${date}T00:00:00Z`);
  return t >= start && t <= end;
}

export function filterTrades(trades, {
  window: windowId = '90D',
  side = 'all',
  model = '',
  hide10b51 = false,
  q = '',
  ticker = '',
  asOf = null,
} = {}) {
  const days = windowDays(windowId);
  const needle = String(q || '').trim().toLowerCase();
  const wantTicker = String(ticker || '').trim().toUpperCase();
  const wantSide = String(side || 'all').toLowerCase();
  const wantModel = String(model || '').trim();

  return (trades || []).filter((trade) => {
    if (!inWindow(trade, days, asOf)) return false;
    if (wantSide === 'buy' || wantSide === 'buys') {
      if (trade.side !== 'buy') return false;
    } else if (wantSide === 'sell' || wantSide === 'sells') {
      if (trade.side !== 'sell') return false;
    }
    if (hide10b51 && trade.side === 'sell' && trade.is10b51) return false;
    if (wantModel) {
      const keys = (trade.models || []).map((m) => m.key || m);
      if (!keys.includes(wantModel)) return false;
    }
    if (wantTicker && String(trade.ticker || '').toUpperCase() !== wantTicker) return false;
    if (needle) {
      const hay = `${trade.ticker || ''} ${trade.companyName || ''} ${trade.insiderName || ''}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });
}

function money(n) {
  return n != null && Number.isFinite(n) ? n : 0;
}

export function netSignal({ buyValue, sellValue, buyCount, sellCount }) {
  if (!buyCount && !sellCount) return 'Quiet';
  if (buyValue > sellValue) return 'Net Buying';
  if (sellValue > buyValue) return 'Net Selling';
  return 'Mixed';
}

export function summarizeTrades(trades) {
  let buyValue = 0;
  let sellValue = 0;
  let buyCount = 0;
  let sellCount = 0;
  for (const trade of trades || []) {
    if (trade.side === 'buy') {
      buyCount += 1;
      buyValue += money(trade.totalValue);
    } else if (trade.side === 'sell') {
      sellCount += 1;
      sellValue += money(trade.totalValue);
    }
  }
  const netValue = buyValue - sellValue;
  return {
    buyValue,
    sellValue,
    buyCount,
    sellCount,
    netValue,
    signal: netSignal({ buyValue, sellValue, buyCount, sellCount }),
  };
}

export function detectClusterBuys(trades, {
  asOf = null,
  days = CLUSTER_WINDOW_DAYS,
  minInsiders = CLUSTER_MIN_INSIDERS,
} = {}) {
  const buys = (trades || []).filter((trade) => trade.side === 'buy' && inWindow(trade, days, asOf));
  const byTicker = new Map();
  for (const trade of buys) {
    const ticker = String(trade.ticker || '').toUpperCase();
    if (!ticker) continue;
    if (!byTicker.has(ticker)) {
      byTicker.set(ticker, {
        ticker: trade.ticker,
        companyName: trade.companyName,
        insiders: new Set(),
        buyValue: 0,
        buyCount: 0,
        latestDate: null,
        models: trade.models || [],
      });
    }
    const row = byTicker.get(ticker);
    if (trade.insiderName) row.insiders.add(trade.insiderName);
    row.buyValue += money(trade.totalValue);
    row.buyCount += 1;
    const date = tradeDate(trade);
    if (!row.latestDate || date > row.latestDate) row.latestDate = date;
  }
  return [...byTicker.values()]
    .filter((row) => row.insiders.size >= minInsiders)
    .map((row) => ({
      ticker: row.ticker,
      companyName: row.companyName,
      insiderCount: row.insiders.size,
      insiders: [...row.insiders],
      buyValue: row.buyValue,
      buyCount: row.buyCount,
      latestDate: row.latestDate,
      models: row.models,
    }))
    .sort((a, b) => b.insiderCount - a.insiderCount || b.buyValue - a.buyValue);
}

export function rollupByHolding(trades, trackedHoldings) {
  const byTicker = new Map();
  for (const holding of trackedHoldings || []) {
    byTicker.set(String(holding.ticker).toUpperCase(), {
      ticker: holding.ticker,
      companyName: holding.companyName || holding.name,
      cik: holding.cik,
      models: holding.models || [],
      buyValue: 0,
      sellValue: 0,
      netValue: 0,
      buyCount: 0,
      sellCount: 0,
      buyers: new Set(),
      sellers: new Set(),
      latestDate: null,
    });
  }
  for (const trade of trades || []) {
    const key = String(trade.ticker || '').toUpperCase();
    if (!byTicker.has(key)) continue;
    const row = byTicker.get(key);
    if (trade.side === 'buy') {
      row.buyCount += 1;
      row.buyValue += money(trade.totalValue);
      if (trade.insiderName) row.buyers.add(trade.insiderName);
    } else if (trade.side === 'sell') {
      row.sellCount += 1;
      row.sellValue += money(trade.totalValue);
      if (trade.insiderName) row.sellers.add(trade.insiderName);
    }
    const date = tradeDate(trade);
    if (date && (!row.latestDate || date > row.latestDate)) row.latestDate = date;
  }
  return [...byTicker.values()]
    .map((row) => ({
      ticker: row.ticker,
      companyName: row.companyName,
      cik: row.cik,
      models: row.models,
      buyValue: row.buyValue,
      sellValue: row.sellValue,
      netValue: row.buyValue - row.sellValue,
      buyCount: row.buyCount,
      sellCount: row.sellCount,
      distinctBuyers: row.buyers.size,
      distinctSellers: row.sellers.size,
      latestDate: row.latestDate,
      activity: row.buyCount + row.sellCount,
    }))
    .sort((a, b) => b.activity - a.activity || Math.abs(b.netValue) - Math.abs(a.netValue) || a.ticker.localeCompare(b.ticker));
}

export function attachModels(trades, coverage) {
  const byTicker = new Map();
  for (const row of coverage?.tracked || []) {
    byTicker.set(String(row.ticker).toUpperCase(), row);
    if (row.secTicker) byTicker.set(String(row.secTicker).toUpperCase(), row);
  }
  return (trades || []).map((trade) => {
    const hit = byTicker.get(String(trade.ticker || '').toUpperCase());
    return {
      ...trade,
      ticker: hit?.ticker || trade.ticker,
      models: hit?.models || trade.models || [],
      companyName: trade.companyName || hit?.companyName || hit?.name || trade.ticker,
    };
  }).filter((trade) => {
    const hit = byTicker.get(String(trade.ticker || '').toUpperCase());
    return Boolean(hit);
  });
}
