import { describe, expect, it } from 'vitest';
import { JsonStore } from '../store-json.js';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { evaluateLiquidityAlerts, publicLiquidityView, refreshLiquidity } from './refresh.js';
import { createLiquidityRouter } from './http.js';
import express from 'express';

function tmpStore() {
  const file = path.join(os.tmpdir(), `foliotrack-liq-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
  return new JsonStore(file).init().then((store) => ({ store, file }));
}

function csv(id, rows) {
  return `observation_date,${id}\n${rows.map(([d, v]) => `${d},${v}`).join('\n')}\n`;
}

function fakeFetch(map) {
  return async (url) => {
    const id = new URL(url).searchParams.get('id');
    const body = map[id];
    if (!body) return { ok: false, status: 500, text: async () => 'nope' };
    return { ok: true, status: 200, text: async () => body };
  };
}

const SERIES = {
  WALCL: csv('WALCL', [['2026-12-09', '6700000'], ['2026-12-16', '6749679']]),
  WTREGEN: csv('WTREGEN', [['2026-12-09', '867519'], ['2026-12-16', '849676']]),
  RRPONTSYD: csv('RRPONTSYD', [['2026-12-16', '0.850'], ['2026-12-17', '.']]),
  M2SL: csv('M2SL', [['2026-10-01', '23532.1'], ['2026-11-01', '23623.4']]),
};

describe('liquidity refresh and cache', () => {
  it('stores parsed series and a snapshot, then keeps cache when FRED fails', async () => {
    const { store, file } = await tmpStore();
    try {
      const cache = await refreshLiquidity({ store, fetchImpl: fakeFetch(SERIES), logger: { log() {}, warn() {} } });
      expect(cache.snapshot.net.asOf).toBe('2026-12-16');
      expect(cache.series.WALCL.points).toHaveLength(2);
      expect(cache.lastError).toBeNull();

      const failed = await refreshLiquidity({
        store,
        fetchImpl: async () => { throw new Error('offline'); },
        logger: { log() {}, warn() {} },
      });
      expect(failed.snapshot.net.asOf).toBe('2026-12-16');
      expect(failed.lastError).toMatch(/offline/);
      const view = publicLiquidityView(failed, { liquidityAlertsEnabled: true }, {});
      expect(view.stale).toBe(true);
      expect(view.staleNote).toMatch(/cached data/);
      expect(view.staleNote).not.toMatch(/\u2014/);
    } finally {
      try { fs.unlinkSync(file); } catch { /* gone */ }
    }
  });

  it('sends one email per trigger and does not resend the same WALCL week', async () => {
    const { store, file } = await tmpStore();
    const sent = [];
    try {
      await refreshLiquidity({ store, fetchImpl: fakeFetch(SERIES), logger: { log() {}, warn() {} } });
      const cache = await store.getLiquidityCache();
      cache.snapshot.weekly = [
        { date: '2026-12-09', netB: 5800, ma13B: 5750, yoyPct: 1, walclB: 6700, tgaB: 867, rrpB: 1 },
        { date: '2026-12-16', netB: 6000, ma13B: 5760, yoyPct: 1.2, walclB: 6750, tgaB: 850, rrpB: 0.8 },
      ];
      cache.snapshot.asOf = '2026-12-16';
      cache.snapshot.net = { valueB: 6000, regime: 'Expanding', weekChangeB: 200, weekChangePct: 3.4, ma13B: 5760, yoyPct: 1.2 };
      await store.saveLiquidityCache(cache);

      const email = {
        send: async (msg) => {
          sent.push(msg);
          return { ok: true, id: 'msg_1' };
        },
      };
      const first = await evaluateLiquidityAlerts({ store, email, logger: { log() {}, warn() {} } });
      expect(first.emailed).toBe(1);
      expect(sent).toHaveLength(1);
      expect(sent[0].subject).toContain('liquidity alert');
      const second = await evaluateLiquidityAlerts({ store, email, logger: { log() {}, warn() {} } });
      expect(second.emailed).toBe(0);
      expect(sent).toHaveLength(1);
    } finally {
      try { fs.unlinkSync(file); } catch { /* gone */ }
    }
  });
});

describe('liquidity HTTP', () => {
  it('returns settings defaults and rejects a bad threshold', async () => {
    const { store, file } = await tmpStore();
    const app = express();
    app.use(express.json());
    app.use('/api/liquidity', createLiquidityRouter({
      store,
      fetchImpl: fakeFetch(SERIES),
      refreshOnRead: false,
      logger: { log() {}, warn() {}, error() {} },
    }));
    const server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const { port } = server.address();
    try {
      const settings = await fetch(`http://127.0.0.1:${port}/api/liquidity/settings`).then((r) => r.json());
      expect(settings.bigMoveBillions).toBe(150);
      expect(settings.bigMovePct).toBe(2.5);
      const bad = await fetch(`http://127.0.0.1:${port}/api/liquidity/settings`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bigMoveBillions: 0 }),
      });
      expect(bad.status).toBe(400);
    } finally {
      server.close();
      try { fs.unlinkSync(file); } catch { /* gone */ }
    }
  });
});
