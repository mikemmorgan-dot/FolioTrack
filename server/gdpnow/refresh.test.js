import { describe, expect, it } from 'vitest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { JsonStore } from '../store-json.js';
import { createGdpNowRouter } from './http.js';
import { publicGdpNowView, refreshGdpNow } from './refresh.js';

function tmpStore() {
  const file = path.join(os.tmpdir(), `foliotrack-gdp-${Date.now()}-${Math.random().toString(36).slice(2)}.json`);
  return new JsonStore(file).init().then((store) => ({ store, file }));
}

function csv(id, rows) {
  return `observation_date,${id}\n${rows.map(([d, v]) => `${d},${v}`).join('\n')}\n`;
}

const ATLANTA_HTML = `<!doctype html><html><body>
<p class="data-value">0.8%%</p>
<p><strong>Fourth-Quarter GDPNow Estimate for 2026:Q4</strong></p>
<p><strong>Updated:</strong> December 23, 2026</p>
<p><strong>Next update:</strong> January 04, 2027</p>
<script>
var forecastDates = ["12/17/2026","12/23/2026"];
var forecastQuarters = ["12/31/2026","12/31/2026"];
var pce = [1.68,1.24];
var bfi = [1.81,1.86];
var resid = [-0.48,-0.44];
var invent = [0.46,0.13];
var net_exp = [-2.39,-2.38];
var govt = [0.38,0.37];
var gdpForecast = [1.47,0.78];
var dataReleases = ["Housing starts","GDP Q3"];
</script>
</body></html>`;

const SERIES = {
  GDPNOW: csv('GDPNOW', [
    ['2026-04-01', '1.5400'],
    ['2026-07-01', '3.2721'],
    ['2026-10-01', '0.7758'],
  ]),
  A191RL1Q225SBEA: csv('A191RL1Q225SBEA', [
    ['2026-04-01', '2.2'],
    ['2026-07-01', '4.3'],
    ['2026-10-01', '.'],
  ]),
};

function fakeFetch({ atlanta = ATLANTA_HTML, atlantaOk = true, fred = SERIES } = {}) {
  return async (url) => {
    const href = String(url);
    if (href.includes('fred.stlouisfed.org')) {
      const id = new URL(href).searchParams.get('id');
      const body = fred[id];
      if (!body) return { ok: false, status: 500, text: async () => 'nope' };
      return { ok: true, status: 200, text: async () => body };
    }
    if (href.includes('atlantafed.org')) {
      if (!atlantaOk) throw new Error('Atlanta Fed blocked');
      return { ok: true, status: 200, text: async () => atlanta };
    }
    return { ok: false, status: 404, text: async () => '' };
  };
}

describe('GDPNow refresh and cache', () => {
  it('stores FRED series, Atlanta Fed extras, and a snapshot', async () => {
    const { store, file } = await tmpStore();
    try {
      const cache = await refreshGdpNow({
        store,
        fetchImpl: fakeFetch(),
        logger: { log() {}, warn() {} },
      });
      expect(cache.snapshot.current.quarter).toBe('Q4 2026');
      expect(cache.snapshot.current.value).toBe(0.7758);
      expect(cache.snapshot.bea.quarter).toBe('Q3 2026');
      expect(cache.snapshot.sources.atlantaFed).toBe(true);
      expect(cache.snapshot.contributions.parts).toHaveLength(5);
      expect(cache.series.GDPNOW.points).toHaveLength(3);
      expect(cache.lastError).toBeNull();

      const cached = await store.getGdpNowCache();
      expect(cached.snapshot.current.regime).toBe('Slowing');
    } finally {
      try { fs.unlinkSync(file); } catch { /* gone */ }
    }
  });

  it('keeps FRED data and omits invented subcomponents when Atlanta Fed fails', async () => {
    const { store, file } = await tmpStore();
    try {
      const cache = await refreshGdpNow({
        store,
        fetchImpl: fakeFetch({ atlantaOk: false }),
        logger: { log() {}, warn() {} },
      });
      expect(cache.snapshot.current.value).toBe(0.7758);
      expect(cache.snapshot.contributions).toBeNull();
      expect(cache.snapshot.evolution).toEqual([]);
      expect(cache.atlantaError).toMatch(/blocked/);
      const view = publicGdpNowView(cache);
      expect(view.atlantaFed).toBe(false);
      expect(view.sourceNote).toMatch(/FRED GDPNOW/);
      expect(view.sourceNote).not.toMatch(/\u2014/);
    } finally {
      try { fs.unlinkSync(file); } catch { /* gone */ }
    }
  });

  it('keeps the cached snapshot when FRED later fails', async () => {
    const { store, file } = await tmpStore();
    try {
      await refreshGdpNow({ store, fetchImpl: fakeFetch(), logger: { log() {}, warn() {} } });
      const failed = await refreshGdpNow({
        store,
        fetchImpl: async () => { throw new Error('offline'); },
        logger: { log() {}, warn() {} },
      });
      expect(failed.snapshot.current.quarter).toBe('Q4 2026');
      expect(failed.lastError).toMatch(/offline/);
      const view = publicGdpNowView(failed);
      expect(view.stale).toBe(true);
      expect(view.staleNote).toMatch(/cached data/);
      expect(view.staleNote).not.toMatch(/\u2014/);
    } finally {
      try { fs.unlinkSync(file); } catch { /* gone */ }
    }
  });
});

describe('GDPNow HTTP', () => {
  it('serves GET /api/gdpnow and POST /api/gdpnow/refresh from cache', async () => {
    const { store, file } = await tmpStore();
    const app = express();
    app.use('/api/gdpnow', createGdpNowRouter({
      store,
      fetchImpl: fakeFetch(),
      refreshOnRead: true,
      logger: { log() {}, warn() {}, error() {} },
    }));
    const server = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    const { port } = server.address();
    try {
      const first = await fetch(`http://127.0.0.1:${port}/api/gdpnow`).then((r) => r.json());
      expect(first.current.quarter).toBe('Q4 2026');
      expect(first.bea.value).toBe(4.3);
      const refreshed = await fetch(`http://127.0.0.1:${port}/api/gdpnow/refresh`, { method: 'POST' }).then((r) => r.json());
      expect(refreshed.current.regime).toBe('Slowing');
      const status = await fetch(`http://127.0.0.1:${port}/api/gdpnow/status`).then((r) => r.json());
      expect(status.atlantaFed).toBe(true);
    } finally {
      server.close();
      try { fs.unlinkSync(file); } catch { /* gone */ }
    }
  });
});
