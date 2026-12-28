// Insider Form 4 routes. GET serves the cache and refreshes in the background
// when the cache is empty or stale. POST /refresh starts a background pull.

import express from 'express';
import { cacheIsStale, readInsiderPayload, refreshInsiders } from './refresh.js';

function asyncRoute(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch((err) => {
      const status = err.status || 500;
      if (status >= 500) console.error(`[insiders] ${req.method} ${req.path}: ${err.message}`);
      if (!res.headersSent) res.status(status).json({ error: err.message || 'Request failed' });
    });
  };
}

export function createInsiderRouter({
  store,
  fetchImpl = globalThis.fetch,
  logger = console,
  refreshOnRead = true,
  throttle = true,
} = {}) {
  const router = express.Router();
  let inflight = null;

  function startRefresh() {
    if (inflight) return inflight;
    inflight = refreshInsiders({ store, fetchImpl, logger, throttle })
      .catch((e) => {
        logger.error?.(`[insiders] refresh failed: ${e.message}`);
        return null;
      })
      .finally(() => { inflight = null; });
    return inflight;
  }

  router.get('/', asyncRoute(async (_req, res) => {
    const cache = await store.getInsiderCache();
    if (refreshOnRead && cacheIsStale(cache)) void startRefresh();
    res.json(await readInsiderPayload(store, { refreshing: Boolean(inflight) }));
  }));

  router.post('/refresh', asyncRoute(async (_req, res) => {
    void startRefresh();
    res.status(202).json(await readInsiderPayload(store, { refreshing: true }));
  }));

  router.get('/status', asyncRoute(async (_req, res) => {
    const cache = await store.getInsiderCache();
    res.json({
      refreshing: Boolean(inflight),
      stale: cacheIsStale(cache),
      lastSuccessAt: cache?.lastSuccessAt || null,
      lastAttemptAt: cache?.lastAttemptAt || null,
      lastError: cache?.lastError || null,
      filingCount: Object.keys(cache?.filings || {}).length,
      trackedCount: cache?.coverage?.trackedCount || 0,
    });
  }));

  return router;
}
