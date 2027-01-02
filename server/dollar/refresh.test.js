import { describe, expect, it } from 'vitest';
import { JsonStore } from '../store-json.js';
import fs from 'fs';
import os from 'os';
import path from 'path';
import express from 'express';
import { createDollarRouter } from './http.js';
import { evaluateDollarAlerts, publicDollarView, refreshDollar } from './refresh.js';

function tmpStore() {
  const file = path.join(os.tmpdir(), `foliotrack-dollar-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
  return new JsonStore(file).init().then((store) => ({ store, file }));
}

function csv(id, rows) {
  return `observation_date,${id}\n${rows.map(([d, v]) => `${d},${v}`).join('\n')}\n`;
}

function yahooChart(symbol, rows) {
  return JSON.stringify({
    chart: {
      result: [{
        meta: { symbol, instrumentType: 'INDEX', currency: 'USD' },
        timestamp: rows.map(([d]) => Math.floor(Date.parse(`${d}T00:00:00Z`) / 1000)),
        indicators: { quote: [{ close: rows.map(([, v]) => v) }] },
      }],
    },
  });
}

function daily(start, n, value, bumpLast = 0) {
  const rows = [];
  const t0 = Date.parse(`${start}T00:00:00Z`);
  for (let i = 0; i < n; i += 1) {
    const date = new Date(t0 + i * 86400000).toISOString().slice(0, 10);
    rows.push([date, i === n - 1 ? value + bumpLast : value]);
  }
  return rows;
}

const DXY_ROWS = [
  ['2022-09-27', 114.11],
  ...daily('2026-06-01', 220, 106, 1.5),
];
const GOLD_ROWS = daily('2026-01-01', 250, 4200, -600);
const CAD_ROWS = [
  ...daily('2026-01-01', 250, 1.40),
];
CAD_ROWS[CAD_ROWS.length - 1][1] = 1.41;

function fakeFetch(url) {
  const href = String(url);
  if (href.includes('fred.stlouisfed.org')) {
    const id = new URL(href).searchParams.get('id');
    const map = {
      DTWEXBGS: csv('DTWEXBGS', daily('2026-01-01', 250, 125)),
      DEXCAUS: csv('DEXCAUS', CAD_ROWS),
      BAMLEMCBPIOAS: csv('BAMLEMCBPIOAS', daily('2026-01-01', 250, 1.9)),
      DTWEXEMEGS: csv('DTWEXEMEGS', daily('2026-01-01', 250, 133)),
      DGS10: csv('DGS10', daily('2026-01-01', 250, 5.0)),
    };
    const body = map[id];
    if (!body) return Promise.resolve({ ok: false, status: 500, text: async () => 'nope' });
    return Promise.resolve({ ok: true, status: 200, text: async () => body });
  }
  if (href.includes('DX-Y.NYB')) {
    return Promise.resolve({ ok: true, status: 200, text: async () => yahooChart('DX-Y.NYB', DXY_ROWS) });
  }
  if (href.includes('GC%3DF') || href.includes('GC=F')) {
    return Promise.resolve({ ok: true, status: 200, text: async () => yahooChart('GC=F', GOLD_ROWS) });
  }
  if (href.includes('CAD%3DX') || href.includes('CAD=X')) {
    return Promise.resolve({ ok: true, status: 200, text: async () => yahooChart('CAD=X', CAD_ROWS) });
  }
  return Promise.resolve({ ok: false, status: 404, text: async () => 'missing' });
}

describe('dollar refresh and cache', () => {
  it('stores DXY from Yahoo, gold futures proxy, and FRED companions', async () => {
    const { store, file } = await tmpStore();
    try {
      const cache = await refreshDollar({
        store,
        fetchImpl: fakeFetch,
        apiKey: '',
        logger: { log() {}, warn() {} },
      });
      expect(cache.snapshot.dollar.seriesId).toBe('DX-Y.NYB');
      expect(cache.snapshot.dollar.kind).toBe('dxy');
      expect(cache.snapshot.gold.proxy).toBe(true);
      expect(cache.snapshot.usdcad.seriesId).toBe('DEXCAUS');
      expect(cache.snapshot.emSpread.seriesId).toBe('BAMLEMCBPIOAS');
      expect(cache.lastError).toBeNull();

      const failed = await refreshDollar({
        store,
        fetchImpl: async () => { throw new Error('offline'); },
        apiKey: '',
        logger: { log() {}, warn() {} },
      });
      expect(failed.snapshot.dollar.seriesId).toBe('DX-Y.NYB');
      expect(failed.lastError).toMatch(/offline/);
      const view = publicDollarView(failed, { dollarAlertsEnabled: true }, {});
      expect(view.stale).toBe(true);
      expect(view.staleNote).toMatch(/cached data/);
      expect(view.staleNote).not.toMatch(/\u2014/);
    } finally {
      try { fs.unlinkSync(file); } catch { /* gone */ }
    }
  });

  it('falls back to the FRED broad dollar index when DXY hops fail', async () => {
    const { store, file } = await tmpStore();
    try {
      const cache = await refreshDollar({
        store,
        apiKey: '',
        logger: { log() {}, warn() {} },
        fetchImpl: async (url) => {
          const href = String(url);
          if (href.includes('DX-Y.NYB') || href.includes('twelvedata')) {
            return { ok: false, status: 500, text: async () => 'no dxy' };
          }
          return fakeFetch(url);
        },
      });
      expect(cache.snapshot.dollar.seriesId).toBe('DTWEXBGS');
      expect(cache.snapshot.dollar.proxy).toBe(true);
      expect(cache.snapshot.dollar.sourceNote).toMatch(/DTWEXBGS/);
    } finally {
      try { fs.unlinkSync(file); } catch { /* gone */ }
    }
  });

  it('sends one email per condition and does not resend while it stays true', async () => {
    const { store, file } = await tmpStore();
    const sent = [];
    try {
      await refreshDollar({ store, fetchImpl: fakeFetch, apiKey: '', logger: { log() {}, warn() {} } });
      const cache = await store.getDollarCache();
      cache.snapshot.dollar.value = 115.5;
      cache.snapshot.dollar.high2022 = 114.11;
      cache.snapshot.dollar.weekChangePct = 0.4;
      cache.snapshot.gold.belowMa200 = false;
      cache.snapshot.gold.drawdownPct = -2;
      cache.snapshot.usdcad.breakout52w = false;
      cache.snapshot.emSpread.fourWeekChangeBps = 4;
      await store.saveDollarCache(cache);

      const email = {
        send: async (msg) => {
          sent.push(msg);
          return { ok: true, id: 'msg_1' };
        },
      };
      const first = await evaluateDollarAlerts({ store, email, logger: { log() {}, warn() {} } });
      expect(first.emailed).toBe(1);
      expect(sent).toHaveLength(1);
      expect(sent[0].subject).toContain('dollar alert');
      const second = await evaluateDollarAlerts({ store, email, logger: { log() {}, warn() {} } });
      expect(second.emailed).toBe(0);
      expect(sent).toHaveLength(1);
    } finally {
      try { fs.unlinkSync(file); } catch { /* gone */ }
    }
  });
});

describe('dollar HTTP', () => {
  it('returns settings defaults and rejects a bad threshold', async () => {
    const { store, file } = await tmpStore();
    const app = express();
    app.use(express.json());
    app.use('/api/dollar', createDollarRouter({
      store,
      fetchImpl: fakeFetch,
      refreshOnRead: false,
      logger: { log() {}, warn() {}, error() {} },
    }));
    const server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const { port } = server.address();
    try {
      const settings = await fetch(`http://127.0.0.1:${port}/api/dollar/settings`).then((r) => r.json());
      expect(settings.weeklyMovePct).toBe(2);
      expect(settings.emSpreadWidenBps).toBe(25);
      expect(settings.goldDrawdownPct).toBe(15);
      const bad = await fetch(`http://127.0.0.1:${port}/api/dollar/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ weeklyMovePct: 0 }),
      });
      expect(bad.status).toBe(400);
    } finally {
      server.close();
      try { fs.unlinkSync(file); } catch { /* gone */ }
    }
  });
});
