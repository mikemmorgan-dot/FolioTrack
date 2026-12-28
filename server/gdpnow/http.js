// GDPNow tracker routes. GET serves the cache and refreshes in the
// background when the cache is empty or stale.

import express from 'express';
import {
  cacheIsStale,
  publicGdpNowView,
  readGdpNowPayload,
  refreshGdpNow,
} from './refresh.js';

function asyncRoute(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch((err) => {
      const status = err.status || 500;
      if (status >= 500) console.error(`[gdpnow] ${req.method} ${req.path}: ${err.message}`);
      if (!res.headersSent) res.status(status).json({ error: err.message || 'Request failed' });
    });
  };
}

export function createGdpNowRouter({
  store,
  fetchImpl = globalThis.fetch,
  logger = console,
  refreshOnRead = true,
} = {}) {
  const router = express.Router();
  let inflight = null;

  function startRefresh() {
    if (inflight) return inflight;
    inflight = refreshGdpNow({ store, fetchImpl, logger })
      .catch((e) => {
        logger.error?.(`[gdpnow] refresh failed: ${e.message}`);
        return null;
      })
      .finally(() => { inflight = null; });
    return inflight;
  }

  router.get('/', asyncRoute(async (_req, res) => {
    let cache = await store.getGdpNowCache();
    const empty = !cache?.snapshot;
    if (refreshOnRead && (empty || cacheIsStale(cache))) {
      if (empty) {
        await startRefresh();
        cache = await store.getGdpNowCache();
      } else {
        void startRefresh();
      }
    }
    const payload = publicGdpNowView(cache);
    payload.refreshing = Boolean(inflight);
    if (!payload.current && cache?.lastError) {
      res.status(503).json({ error: cache.lastError, ...payload });
      return;
    }
    res.json(payload);
  }));

  router.post('/refresh', asyncRoute(async (_req, res) => {
    await refreshGdpNow({ store, fetchImpl, logger });
    res.json(await readGdpNowPayload(store));
  }));

  router.get('/status', asyncRoute(async (_req, res) => {
    const cache = await store.getGdpNowCache();
    res.json({
      refreshing: Boolean(inflight),
      stale: cacheIsStale(cache),
      lastSuccessAt: cache?.lastSuccessAt || null,
      lastAttemptAt: cache?.lastAttemptAt || null,
      lastError: cache?.lastError || null,
      atlantaError: cache?.atlantaError || null,
      asOf: cache?.snapshot?.asOf || null,
      atlantaFed: Boolean(cache?.snapshot?.sources?.atlantaFed),
    });
  }));

  return router;
}
