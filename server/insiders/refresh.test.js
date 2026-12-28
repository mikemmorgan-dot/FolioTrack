import { describe, expect, it } from 'vitest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { JsonStore } from '../store-json.js';
import { createInsiderRouter } from './http.js';
import { refreshInsiders } from './refresh.js';
import { SEC_USER_AGENT } from './config.js';
import { resetSecThrottle } from './fetch.js';

function tmpStore() {
  const file = path.join(os.tmpdir(), `foliotrack-ins-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
  return new JsonStore(file).init().then((store) => ({ store, file }));
}

async function seedApple(store) {
  const inst = await store.addInstrument({
    symbol: 'AAPL', name: 'Apple Inc.', type: 'stock', source: 'auto', currency: 'USD',
  });
  const model = await store.getModel('conservative');
  const holdings = [
    ...model.versions[0].holdings,
    { instrumentId: inst.id, weight: 0.01 },
  ];
  store.db.models.conservative.versions.push({
    id: 'ver_cons_aapl',
    effectiveDate: '2026-11-16',
    note: 'Add Apple',
    holdings,
    createdAt: '2026-11-16T00:00:00.000Z',
  });
  store._persist();
}

const FORM4 = `<?xml version="1.0"?>
<ownershipDocument>
  <issuer>
    <issuerCik>0000320193</issuerCik>
    <issuerName>Apple Inc.</issuerName>
    <issuerTradingSymbol>AAPL</issuerTradingSymbol>
  </issuer>
  <reportingOwner>
    <reportingOwnerId><rptOwnerName>COOK TIMOTHY D</rptOwnerName></reportingOwnerId>
    <reportingOwnerRelationship>
      <isDirector>1</isDirector>
      <isOfficer>1</isOfficer>
      <officerTitle>CEO</officerTitle>
    </reportingOwnerRelationship>
  </reportingOwner>
  <nonDerivativeTable>
    <nonDerivativeTransaction>
      <transactionDate><value>2026-12-01</value></transactionDate>
      <transactionCoding><transactionCode>P</transactionCode></transactionCoding>
      <transactionAmounts>
        <transactionShares><value>100</value></transactionShares>
        <transactionPricePerShare><value>10</value></transactionPricePerShare>
      </transactionAmounts>
    </nonDerivativeTransaction>
  </nonDerivativeTable>
</ownershipDocument>`;

function fakeFetch(counter) {
  return async (url, opts = {}) => {
    counter.calls.push({ url: String(url), ua: opts.headers?.['User-Agent'] });
    const href = String(url);
    if (href.includes('company_tickers.json')) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({ 0: { cik_str: 320193, ticker: 'AAPL', title: 'Apple Inc.' } }),
      };
    }
    if (href.includes('/submissions/CIK0000320193.json')) {
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify({
          filings: {
            recent: {
              form: ['4', '8-K'],
              filingDate: ['2026-12-02', '2026-12-03'],
              accessionNumber: ['0000320193-26-000001', '0000320193-26-000099'],
              primaryDocument: ['xslF345X06/form4.xml', 'aapl8k.htm'],
              reportDate: ['2026-12-01', '2026-12-03'],
            },
          },
        }),
      };
    }
    if (href.endsWith('/form4.xml')) {
      counter.xml += 1;
      return { ok: true, status: 200, text: async () => FORM4 };
    }
    return { ok: false, status: 404, text: async () => 'missing' };
  };
}

describe('insider store caching and accession deduplication', () => {
  it('sends a compliant User-Agent, caches filings, and never re-fetches an accession', async () => {
    resetSecThrottle();
    const { store, file } = await tmpStore();
    try {
      await seedApple(store);
      const counter = { calls: [], xml: 0 };
      const fetchImpl = fakeFetch(counter);
      const first = await refreshInsiders({
        store, fetchImpl, throttle: false, logger: { log() {}, warn() {} },
        now: () => new Date('2026-12-27T00:00:00Z'),
      });
      expect(counter.calls.every((c) => c.ua === SEC_USER_AGENT)).toBe(true);
      expect(counter.xml).toBe(1);
      expect(first.filings['0000320193-26-000001'].trades).toHaveLength(1);
      expect(first.filings['0000320193-26-000001'].trades[0].side).toBe('buy');
      expect(first.coverage.tracked.some((row) => row.ticker === 'AAPL')).toBe(true);
      expect(first.coverage.skipped.some((row) => row.skipReason === 'ETF')).toBe(true);

      const second = await refreshInsiders({
        store, fetchImpl, throttle: false, logger: { log() {}, warn() {} },
        now: () => new Date('2026-12-27T01:00:00Z'),
      });
      expect(counter.xml).toBe(1);
      expect(second.filings['0000320193-26-000001'].parsedAt).toBe(first.filings['0000320193-26-000001'].parsedAt);

      const cached = await store.getInsiderCache();
      expect(cached.filings['0000320193-26-000001']).toBeTruthy();
    } finally {
      fs.unlinkSync(file);
    }
  });
});

describe('insider HTTP', () => {
  it('serves GET /api/insiders from cache and starts refresh on POST', async () => {
    resetSecThrottle();
    const { store, file } = await tmpStore();
    const app = express();
    const counter = { calls: [], xml: 0 };
    app.use('/api/insiders', createInsiderRouter({
      store,
      fetchImpl: fakeFetch(counter),
      logger: { log() {}, warn() {}, error() {} },
      refreshOnRead: false,
      throttle: false,
    }));
    const server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const port = server.address().port;
    try {
      await seedApple(store);
      const empty = await fetch(`http://127.0.0.1:${port}/api/insiders`).then((r) => r.json());
      expect(empty.coverage.line).toBeTruthy();
      expect(Array.isArray(empty.trades)).toBe(true);

      const posted = await fetch(`http://127.0.0.1:${port}/api/insiders/refresh`, { method: 'POST' });
      expect(posted.status).toBe(202);
      const deadline = Date.now() + 3000;
      let body = await posted.json();
      while (Date.now() < deadline) {
        body = await fetch(`http://127.0.0.1:${port}/api/insiders`).then((r) => r.json());
        if (body.trades.length) break;
        await new Promise((r) => setTimeout(r, 40));
      }
      expect(body.trades[0].ticker).toBe('AAPL');
      expect(body.trades[0].filingUrl).toMatch(/sec.gov/);
      const status = await fetch(`http://127.0.0.1:${port}/api/insiders/status`).then((r) => r.json());
      expect(status.filingCount).toBeGreaterThan(0);
    } finally {
      server.close();
      fs.unlinkSync(file);
    }
  });
});
