import { describe, expect, it } from 'vitest';
import {
  detectClusterBuys,
  filterTrades,
  rollupByHolding,
  summarizeTrades,
} from './view.js';

const ASOF = '2026-12-27';

function trade(extra) {
  return {
    ticker: 'AAPL',
    companyName: 'Apple Inc.',
    insiderName: 'Cook',
    side: 'buy',
    transactionDate: '2026-12-10',
    filingDate: '2026-12-11',
    totalValue: 1000,
    is10b51: false,
    models: [{ key: 'conservative', name: 'Conservative' }],
    ...extra,
  };
}

const TRADES = [
  trade({ insiderName: 'Cook', side: 'buy', totalValue: 5000, transactionDate: '2026-12-10' }),
  trade({ insiderName: 'Adams', side: 'buy', totalValue: 2000, transactionDate: '2026-12-12' }),
  trade({
    ticker: 'NVDA',
    companyName: 'NVIDIA',
    insiderName: 'Kress',
    side: 'sell',
    totalValue: 8000,
    is10b51: true,
    transactionDate: '2026-12-14',
    models: [{ key: 'aggressive-growth', name: 'Aggressive Growth' }],
  }),
  trade({
    ticker: 'NVDA',
    insiderName: 'Teter',
    side: 'sell',
    totalValue: 1000,
    is10b51: false,
    transactionDate: '2026-11-01',
    models: [{ key: 'aggressive-growth', name: 'Aggressive Growth' }],
  }),
  trade({
    ticker: 'MSFT',
    insiderName: 'Nadella',
    side: 'buy',
    totalValue: 3000,
    transactionDate: '2026-06-01',
    models: [{ key: 'aggressive-growth', name: 'Aggressive Growth' }],
  }),
];

describe('insider window, model, side, and 10b5-1 filtering', () => {
  it('defaults to the 90 day window and honors other pills', () => {
    expect(filterTrades(TRADES, { window: '90D', asOf: ASOF }).map((t) => t.ticker).sort()).toEqual(['AAPL', 'AAPL', 'NVDA', 'NVDA']);
    expect(filterTrades(TRADES, { window: '30D', asOf: ASOF }).every((t) => t.transactionDate >= '2026-11-27')).toBe(true);
    expect(filterTrades(TRADES, { window: '1Y', asOf: ASOF })).toHaveLength(5);
    expect(filterTrades(TRADES, { window: '6M', asOf: ASOF }).some((t) => t.ticker === 'MSFT')).toBe(false);
  });

  it('filters by side, model, search, and planned 10b5-1 sales', () => {
    expect(filterTrades(TRADES, { window: '1Y', side: 'buys', asOf: ASOF }).every((t) => t.side === 'buy')).toBe(true);
    expect(filterTrades(TRADES, { window: '1Y', side: 'sells', asOf: ASOF })).toHaveLength(2);
    expect(filterTrades(TRADES, { window: '1Y', model: 'conservative', asOf: ASOF }).every((t) => t.ticker === 'AAPL')).toBe(true);
    expect(filterTrades(TRADES, { window: '1Y', hide10b51: true, asOf: ASOF }).some((t) => t.is10b51)).toBe(false);
    expect(filterTrades(TRADES, { window: '1Y', q: 'kress', asOf: ASOF })).toHaveLength(1);
    expect(filterTrades(TRADES, { window: '1Y', q: 'nvda', asOf: ASOF })).toHaveLength(2);
    expect(filterTrades(TRADES, { window: '1Y', ticker: 'AAPL', asOf: ASOF })).toHaveLength(2);
  });

  it('summarizes buys, sells, net flow, and the signal badge', () => {
    const windowed = filterTrades(TRADES, { window: '90D', asOf: ASOF });
    const summary = summarizeTrades(windowed);
    expect(summary.buyCount).toBe(2);
    expect(summary.sellCount).toBe(2);
    expect(summary.buyValue).toBe(7000);
    expect(summary.sellValue).toBe(9000);
    expect(summary.netValue).toBe(-2000);
    expect(summary.signal).toBe('Net Selling');
    expect(summarizeTrades([]).signal).toBe('Quiet');
    expect(summarizeTrades([trade({ totalValue: 10 })]).signal).toBe('Net Buying');
    expect(summarizeTrades([
      trade({ side: 'buy', totalValue: 10 }),
      trade({ side: 'sell', totalValue: 10 }),
    ]).signal).toBe('Mixed');
  });
});

describe('cluster buy detection', () => {
  it('highlights a ticker when two distinct insiders bought within 30 days', () => {
    const clusters = detectClusterBuys(TRADES, { asOf: ASOF });
    expect(clusters).toHaveLength(1);
    expect(clusters[0].ticker).toBe('AAPL');
    expect(clusters[0].insiderCount).toBe(2);
    expect(clusters[0].insiders.sort()).toEqual(['Adams', 'Cook']);
  });

  it('does not treat two fills from the same insider as a cluster', () => {
    const clusters = detectClusterBuys([
      trade({ insiderName: 'Cook', transactionDate: '2026-12-10' }),
      trade({ insiderName: 'Cook', transactionDate: '2026-12-11' }),
    ], { asOf: ASOF });
    expect(clusters).toHaveLength(0);
  });
});

describe('by holding rollup', () => {
  it('ranks held SEC tickers by recent activity', () => {
    const rows = rollupByHolding(
      filterTrades(TRADES, { window: '90D', asOf: ASOF }),
      [
        { ticker: 'AAPL', companyName: 'Apple Inc.', cik: '0000320193', models: [] },
        { ticker: 'NVDA', companyName: 'NVIDIA', cik: '0001045810', models: [] },
        { ticker: 'MSFT', companyName: 'Microsoft', cik: '0000789019', models: [] },
      ],
    );
    expect(rows[0].activity).toBeGreaterThanOrEqual(rows[1].activity);
    const aapl = rows.find((r) => r.ticker === 'AAPL');
    expect(aapl.buyValue).toBe(7000);
    expect(aapl.distinctBuyers).toBe(2);
    expect(aapl.latestDate).toBe('2026-12-12');
    const msft = rows.find((r) => r.ticker === 'MSFT');
    expect(msft.activity).toBe(0);
  });
});
