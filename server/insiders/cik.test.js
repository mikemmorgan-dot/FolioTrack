import { describe, expect, it } from 'vitest';
import {
  buildCoverage,
  classifyHolding,
  lookupCik,
  parseCompanyTickers,
  tickerCandidates,
} from './cik.js';
import { heldUniverse } from './universe.js';
import { JsonStore } from '../store-json.js';
import fs from 'fs';
import os from 'os';
import path from 'path';

const TICKERS = parseCompanyTickers({
  0: { cik_str: 320193, ticker: 'AAPL', title: 'Apple Inc.' },
  1: { cik_str: 1000275, ticker: 'RY', title: 'ROYAL BANK OF CANADA' },
  2: { cik_str: 884394, ticker: 'SPY', title: 'SPDR S&P 500 ETF TRUST' },
});

describe('CIK lookup and ETF skipping', () => {
  it('maps company_tickers.json rows and pads CIKs', () => {
    expect(TICKERS.AAPL).toEqual({ ticker: 'AAPL', cik: '0000320193', title: 'Apple Inc.' });
    expect(lookupCik('aapl', TICKERS).cik).toBe('0000320193');
  });

  it('retries Canadian listings without the exchange suffix', () => {
    expect(tickerCandidates('RY.TO')).toContain('RY');
    expect(lookupCik('RY.TO', TICKERS).matchedTicker).toBe('RY');
    expect(lookupCik('TOU.TO', TICKERS)).toBeNull();
  });

  it('skips ETFs, funds, cash, and names with no SEC CIK without throwing', () => {
    const spy = classifyHolding({ ticker: 'SPY', name: 'SPDR', type: 'etf', models: [] }, TICKERS);
    expect(spy.tracked).toBe(false);
    expect(spy.skipReason).toBe('ETF');
    const cash = classifyHolding({ ticker: 'CASH', name: 'Cash', type: 'cash', models: [] }, TICKERS);
    expect(cash.skipReason).toBe('cash');
    const fund = classifyHolding({ ticker: 'RBF1005', name: 'Fund', type: 'mutualfund', models: [] }, TICKERS);
    expect(fund.skipReason).toBe('mutual fund');
    const tou = classifyHolding({ ticker: 'TOU.TO', name: 'Tourmaline', type: 'stock', models: [] }, TICKERS);
    expect(tou.tracked).toBe(false);
    expect(tou.skipReason).toBe('no SEC CIK');
    const aapl = classifyHolding({ ticker: 'AAPL', name: 'Apple', type: 'stock', models: [] }, TICKERS);
    expect(aapl.tracked).toBe(true);
    expect(aapl.cik).toBe('0000320193');
  });

  it('builds a coverage line for tracked vs skipped holdings', () => {
    const coverage = buildCoverage([
      { ticker: 'AAPL', name: 'Apple', type: 'stock', models: [{ key: 'conservative', name: 'Conservative' }] },
      { ticker: 'SPY', name: 'SPDR', type: 'etf', models: [] },
      { ticker: 'CASH', name: 'Cash', type: 'cash', models: [] },
    ], TICKERS);
    expect(coverage.trackedCount).toBe(1);
    expect(coverage.skippedCount).toBe(2);
    expect(coverage.line).toMatch(/Tracking 1 held SEC equity/);
    expect(coverage.line).toMatch(/Skipped 2/);
    expect(coverage.line).not.toMatch(/\u2014/);
  });
});

describe('held universe', () => {
  it('deduplicates current model holdings and records which models hold each ticker', async () => {
    const file = path.join(os.tmpdir(), `foliotrack-ins-u-${Date.now()}.json`);
    const store = await new JsonStore(file).init();
    try {
      const holdings = await heldUniverse(store);
      const xbb = holdings.find((h) => h.ticker === 'XBB.TO');
      expect(xbb.models.map((m) => m.key).sort()).toEqual(['balanced', 'conservative', 'growth']);
      const tickers = holdings.map((h) => h.ticker);
      expect(new Set(tickers).size).toBe(tickers.length);
    } finally {
      fs.unlinkSync(file);
    }
  });
});
