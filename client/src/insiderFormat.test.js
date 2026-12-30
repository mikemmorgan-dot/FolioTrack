import { describe, expect, it } from 'vitest';
import { detectClusterBuys, filterTrades, formatUsd, rankTickerActivity, summarizeTrades } from './insiderFormat.js';

const ASOF = '2026-12-27';
const trades = [
  { ticker: 'AAPL', insiderName: 'Cook', side: 'buy', transactionDate: '2026-12-10', totalValue: 100, models: [{ key: 'conservative' }], is10b51: false },
  { ticker: 'NVDA', insiderName: 'Kress', side: 'sell', transactionDate: '2026-12-14', totalValue: 50, models: [{ key: 'aggressive-growth' }], is10b51: true },
];

describe('insider format helpers', () => {
  it('filters window, side, model, and 10b5-1 sales', () => {
    expect(filterTrades(trades, { window: '90D', asOf: ASOF })).toHaveLength(2);
    expect(filterTrades(trades, { window: '90D', side: 'buys', asOf: ASOF })).toHaveLength(1);
    expect(filterTrades(trades, { window: '90D', model: 'conservative', asOf: ASOF })[0].ticker).toBe('AAPL');
    expect(filterTrades(trades, { window: '90D', hide10b51: true, asOf: ASOF })).toHaveLength(1);
  });

  it('summarizes flow and formats dollars without em dashes', () => {
    expect(summarizeTrades(trades).signal).toBe('Net Buying');
    expect(formatUsd(null)).toBe('n/a');
    expect(formatUsd(1200)).not.toMatch(/\u2014/);
    expect(detectClusterBuys(trades, { asOf: ASOF })).toHaveLength(0);
  });
});

describe('per-ticker insider activity ranking', () => {
  const rows = [
    { ticker: 'CRWD', companyName: 'CrowdStrike', insiderName: 'Kurtz', side: 'sell', totalValue: 300 },
    { ticker: 'CRWD', companyName: 'CrowdStrike', insiderName: 'Saha', side: 'sell', totalValue: 200 },
    { ticker: 'PANW', companyName: 'Palo Alto', insiderName: 'Arora', side: 'sell', totalValue: 250 },
    { ticker: 'AAPL', companyName: 'Apple', insiderName: 'Cook', side: 'buy', totalValue: 80 },
    { ticker: 'AAPL', companyName: 'Apple', insiderName: 'Adams', side: 'buy', totalValue: 40 },
    { ticker: 'AAPL', companyName: 'Apple', insiderName: 'Cook', side: 'sell', totalValue: 10 },
    { ticker: 'NVDA', companyName: 'NVIDIA', insiderName: 'Kress', side: 'sell', totalValue: null },
    { ticker: 'MSFT', companyName: 'Microsoft', insiderName: 'Nadella', side: 'grant', totalValue: 999 },
  ];

  it('aggregates sold, bought, net, trades, and distinct insiders', () => {
    const ranked = rankTickerActivity(rows);
    const crwd = ranked.find((row) => row.ticker === 'CRWD');
    expect(crwd.sellValue).toBe(500);
    expect(crwd.buyValue).toBe(0);
    expect(crwd.netValue).toBe(-500);
    expect(crwd.tradeCount).toBe(2);
    expect(crwd.insiderCount).toBe(2);
    const aapl = ranked.find((row) => row.ticker === 'AAPL');
    expect(aapl.buyValue).toBe(120);
    expect(aapl.sellValue).toBe(10);
    expect(aapl.netValue).toBe(110);
    expect(aapl.tradeCount).toBe(3);
    expect(aapl.insiderCount).toBe(2);
    expect(ranked.some((row) => row.ticker === 'MSFT')).toBe(false);
    const nvda = ranked.find((row) => row.ticker === 'NVDA');
    expect(nvda.sellValue).toBe(0);
    expect(nvda.tradeCount).toBe(1);
  });

  it('ranks by activity, most sold, most bought, and net selling', () => {
    expect(rankTickerActivity(rows, { sort: 'activity' }).map((row) => row.ticker)).toEqual(['CRWD', 'PANW', 'AAPL', 'NVDA']);
    expect(rankTickerActivity(rows, { sort: 'sold' }).map((row) => row.ticker)).toEqual(['CRWD', 'PANW', 'AAPL', 'NVDA']);
    expect(rankTickerActivity(rows, { sort: 'bought' })[0].ticker).toBe('AAPL');
    expect(rankTickerActivity(rows, { sort: 'net' }).map((row) => row.ticker)[0]).toBe('CRWD');
    expect(rankTickerActivity(rows, { sort: 'net' }).at(-1).ticker).toBe('AAPL');
  });

  it('ranks only the trades left after window and filter helpers', () => {
    const filtered = filterTrades([
      { ticker: 'CRWD', insiderName: 'Kurtz', side: 'sell', transactionDate: '2026-12-10', totalValue: 300, models: [{ key: 'aggressive-growth' }], is10b51: false },
      { ticker: 'AAPL', insiderName: 'Cook', side: 'buy', transactionDate: '2026-12-11', totalValue: 50, models: [{ key: 'conservative' }], is10b51: false },
      { ticker: 'PANW', insiderName: 'Arora', side: 'sell', transactionDate: '2026-06-01', totalValue: 900, models: [{ key: 'aggressive-growth' }], is10b51: false },
    ], { window: '90D', asOf: ASOF, model: 'aggressive-growth' });
    const ranked = rankTickerActivity(filtered, { sort: 'sold' });
    expect(ranked).toHaveLength(1);
    expect(ranked[0].ticker).toBe('CRWD');
    expect(ranked[0].sellValue).toBe(300);
  });
});
