import { describe, expect, it } from 'vitest';
import { detectClusterBuys, filterTrades, formatUsd, summarizeTrades } from './insiderFormat.js';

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
