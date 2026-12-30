export const WINDOWS = [
  { id: '30D', label: '30D', days: 30 },
  { id: '90D', label: '90D', days: 90 },
  { id: '6M', label: '6M', days: 182 },
  { id: '1Y', label: '1Y', days: 365 },
];

export const SIDES = [
  { id: 'all', label: 'All' },
  { id: 'buys', label: 'Buys' },
  { id: 'sells', label: 'Sells' },
];

export const RANK_SORTS = [
  { id: 'activity', label: 'Activity' },
  { id: 'sold', label: 'Most sold' },
  { id: 'bought', label: 'Most bought' },
  { id: 'net', label: 'Net' },
];

export function prettyDate(iso) {
  if (!iso) return 'n/a';
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return String(iso);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC',
  });
}

export function formatUsd(value, { signed = false } = {}) {
  if (value == null || !Number.isFinite(Number(value))) return 'n/a';
  const n = Number(value);
  const abs = Math.abs(n);
  const formatted = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: abs >= 1000 ? 0 : 2,
  }).format(abs);
  if (!signed) return n < 0 ? `-${formatted}` : formatted;
  if (n > 0) return `+${formatted}`;
  if (n < 0) return `-${formatted}`;
  return formatted;
}

export function formatShares(value) {
  if (value == null || !Number.isFinite(Number(value))) return 'n/a';
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(Number(value));
}

export function formatPrice(value) {
  if (value == null || !Number.isFinite(Number(value))) return 'n/a';
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 4,
  }).format(Number(value));
}

export function tradeDate(trade) {
  return String(trade?.transactionDate || trade?.filingDate || '').slice(0, 10);
}

export function inWindow(trade, days, asOf) {
  const date = tradeDate(trade);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const end = asOf ? new Date(`${String(asOf).slice(0, 10)}T00:00:00Z`) : new Date();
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
  const days = WINDOWS.find((w) => w.id === windowId)?.days || 90;
  const needle = String(q || '').trim().toLowerCase();
  const wantTicker = String(ticker || '').trim().toUpperCase();
  return (trades || []).filter((trade) => {
    if (!inWindow(trade, days, asOf)) return false;
    if (side === 'buys' && trade.side !== 'buy') return false;
    if (side === 'sells' && trade.side !== 'sell') return false;
    if (hide10b51 && trade.side === 'sell' && trade.is10b51) return false;
    if (model) {
      const keys = (trade.models || []).map((m) => m.key || m);
      if (!keys.includes(model)) return false;
    }
    if (wantTicker && String(trade.ticker || '').toUpperCase() !== wantTicker) return false;
    if (needle) {
      const hay = `${trade.ticker || ''} ${trade.companyName || ''} ${trade.insiderName || ''}`.toLowerCase();
      if (!hay.includes(needle)) return false;
    }
    return true;
  });
}

export function summarizeTrades(trades) {
  let buyValue = 0;
  let sellValue = 0;
  let buyCount = 0;
  let sellCount = 0;
  for (const trade of trades || []) {
    const value = Number(trade.totalValue);
    const n = Number.isFinite(value) ? value : 0;
    if (trade.side === 'buy') {
      buyCount += 1;
      buyValue += n;
    } else if (trade.side === 'sell') {
      sellCount += 1;
      sellValue += n;
    }
  }
  let signal = 'Quiet';
  if (buyCount || sellCount) {
    if (buyValue > sellValue) signal = 'Net Buying';
    else if (sellValue > buyValue) signal = 'Net Selling';
    else signal = 'Mixed';
  }
  return { buyValue, sellValue, buyCount, sellCount, netValue: buyValue - sellValue, signal };
}

export function detectClusterBuys(trades, { asOf = null, days = 30 } = {}) {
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
      });
    }
    const row = byTicker.get(ticker);
    if (trade.insiderName) row.insiders.add(trade.insiderName);
    row.buyValue += Number.isFinite(Number(trade.totalValue)) ? Number(trade.totalValue) : 0;
  }
  return [...byTicker.values()]
    .filter((row) => row.insiders.size >= 2)
    .map((row) => ({
      ticker: row.ticker,
      companyName: row.companyName,
      insiderCount: row.insiders.size,
      buyValue: row.buyValue,
    }))
    .sort((a, b) => b.insiderCount - a.insiderCount || b.buyValue - a.buyValue);
}

export function rollupByHolding(trades, trackedHoldings) {
  const byTicker = new Map();
  for (const holding of trackedHoldings || []) {
    byTicker.set(String(holding.ticker).toUpperCase(), {
      ticker: holding.ticker,
      companyName: holding.companyName || holding.name,
      models: holding.models || [],
      buyValue: 0,
      sellValue: 0,
      buyers: new Set(),
      sellers: new Set(),
      latestDate: null,
      activity: 0,
    });
  }
  for (const trade of trades || []) {
    const key = String(trade.ticker || '').toUpperCase();
    if (!byTicker.has(key)) continue;
    const row = byTicker.get(key);
    const value = Number.isFinite(Number(trade.totalValue)) ? Number(trade.totalValue) : 0;
    if (trade.side === 'buy') {
      row.buyValue += value;
      if (trade.insiderName) row.buyers.add(trade.insiderName);
    } else if (trade.side === 'sell') {
      row.sellValue += value;
      if (trade.insiderName) row.sellers.add(trade.insiderName);
    }
    row.activity += 1;
    const date = tradeDate(trade);
    if (date && (!row.latestDate || date > row.latestDate)) row.latestDate = date;
  }
  return [...byTicker.values()]
    .map((row) => ({
      ticker: row.ticker,
      companyName: row.companyName,
      models: row.models,
      buyValue: row.buyValue,
      sellValue: row.sellValue,
      netValue: row.buyValue - row.sellValue,
      distinctBuyers: row.buyers.size,
      distinctSellers: row.sellers.size,
      latestDate: row.latestDate,
      activity: row.activity,
    }))
    .sort((a, b) => b.activity - a.activity || Math.abs(b.netValue) - Math.abs(a.netValue) || a.ticker.localeCompare(b.ticker));
}

export function signalClass(signal) {
  if (signal === 'Net Buying') return 'green';
  if (signal === 'Net Selling') return 'amber';
  if (signal === 'Mixed') return 'neutral';
  return 'neutral';
}

function tradeValue(trade) {
  const n = Number(trade?.totalValue);
  return Number.isFinite(n) ? n : 0;
}

export function rankTickerActivity(trades, { sort = 'activity' } = {}) {
  const byTicker = new Map();
  for (const trade of trades || []) {
    if (trade?.side !== 'buy' && trade?.side !== 'sell') continue;
    const key = String(trade.ticker || '').trim().toUpperCase();
    if (!key) continue;
    if (!byTicker.has(key)) {
      byTicker.set(key, {
        ticker: trade.ticker,
        companyName: trade.companyName || trade.ticker,
        buyValue: 0,
        sellValue: 0,
        tradeCount: 0,
        insiders: new Set(),
      });
    }
    const row = byTicker.get(key);
    const value = tradeValue(trade);
    if (trade.side === 'buy') row.buyValue += value;
    else row.sellValue += value;
    row.tradeCount += 1;
    if (trade.insiderName) row.insiders.add(trade.insiderName);
    if (!row.companyName && trade.companyName) row.companyName = trade.companyName;
  }

  const rows = [...byTicker.values()].map((row) => ({
    ticker: row.ticker,
    companyName: row.companyName,
    buyValue: row.buyValue,
    sellValue: row.sellValue,
    netValue: row.buyValue - row.sellValue,
    tradeCount: row.tradeCount,
    insiderCount: row.insiders.size,
    activityValue: row.buyValue + row.sellValue,
  }));

  const mode = String(sort || 'activity');
  rows.sort((a, b) => {
    if (mode === 'sold') {
      return b.sellValue - a.sellValue || b.activityValue - a.activityValue || a.ticker.localeCompare(b.ticker);
    }
    if (mode === 'bought') {
      return b.buyValue - a.buyValue || b.activityValue - a.activityValue || a.ticker.localeCompare(b.ticker);
    }
    if (mode === 'net') {
      return a.netValue - b.netValue || b.sellValue - a.sellValue || a.ticker.localeCompare(b.ticker);
    }
    return b.activityValue - a.activityValue || b.sellValue - a.sellValue || a.ticker.localeCompare(b.ticker);
  });
  return rows;
}
