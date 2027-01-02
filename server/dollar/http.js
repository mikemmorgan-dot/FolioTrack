// Dollar Tracker routes. GET serves the cache and refreshes in the
// background when the cache is empty or stale.

import express from 'express';
import { applyDollarAlertPatch } from './settings.js';
import {
  cacheIsStale,
  publicDollarView,
  readDollarPayload,
  refreshAndAlert,
} from './refresh.js';

function asyncRoute(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch((err) => {
      const status = err.status || 500;
      if (status >= 500) console.error(`[dollar] ${req.method} ${req.path}: ${err.message}`);
      if (!res.headersSent) res.status(status).json({ error: err.message || 'Request failed' });
    });
  };
}

export function createDollarRouter({
  store,
  fetchImpl = globalThis.fetch,
  email = null,
  logger = console,
  refreshOnRead = true,
} = {}) {
  const router = express.Router();
  let inflight = null;

  function startRefresh() {
    if (inflight) return inflight;
    inflight = refreshAndAlert({ store, fetchImpl, email, logger })
      .catch((e) => {
        logger.error?.(`[dollar] refresh failed: ${e.message}`);
        return null;
      })
      .finally(() => { inflight = null; });
    return inflight;
  }

  router.get('/', asyncRoute(async (_req, res) => {
    let cache = await store.getDollarCache();
    const empty = !cache?.snapshot;
    if (refreshOnRead && (empty || cacheIsStale(cache))) {
      if (empty) {
        await startRefresh();
        cache = await store.getDollarCache();
      } else {
        void startRefresh();
      }
    }
    const settings = await store.getDollarAlertSettings();
    const state = await store.getDollarAlertState();
    const payload = publicDollarView(cache, settings, state);
    if (!payload.dollar && cache?.lastError) {
      res.status(503).json({ error: cache.lastError, ...payload });
      return;
    }
    res.json(payload);
  }));

  router.post('/refresh', asyncRoute(async (_req, res) => {
    await refreshAndAlert({ store, fetchImpl, email, logger });
    res.json(await readDollarPayload(store));
  }));

  router.get('/settings', asyncRoute(async (_req, res) => {
    res.json(await store.getDollarAlertSettings());
  }));

  router.put('/settings', asyncRoute(async (req, res) => {
    const next = applyDollarAlertPatch(
      await store.getDollarAlertSettings(),
      req.body || {},
    );
    res.json(await store.saveDollarAlertSettings(next));
  }));

  router.get('/status', asyncRoute(async (_req, res) => {
    const cache = await store.getDollarCache();
    const settings = await store.getDollarAlertSettings();
    const state = await store.getDollarAlertState();
    res.json({
      refreshing: Boolean(inflight),
      stale: cacheIsStale(cache),
      lastSuccessAt: cache?.lastSuccessAt || null,
      lastAttemptAt: cache?.lastAttemptAt || null,
      lastError: cache?.lastError || null,
      asOf: cache?.snapshot?.asOf || null,
      seriesId: cache?.snapshot?.dollar?.seriesId || null,
      alertsEnabled: settings.dollarAlertsEnabled,
      lastCheckedAt: state.lastCheckedAt || null,
      lastAlertSentAt: state.lastAlertSentAt || null,
      lastAlertError: state.lastAlertError || null,
    });
  }));

  return router;
}
