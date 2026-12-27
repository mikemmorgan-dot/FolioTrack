// Liquidity tracker routes. GET serves the cache and refreshes in the
// background when the cache is empty or stale.

import express from 'express';
import { applyLiquidityAlertPatch } from './settings.js';
import {
  cacheIsStale,
  publicLiquidityView,
  readLiquidityPayload,
  refreshAndAlert,
} from './refresh.js';

function asyncRoute(fn) {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch((err) => {
      const status = err.status || 500;
      if (status >= 500) console.error(`[liquidity] ${req.method} ${req.path}: ${err.message}`);
      if (!res.headersSent) res.status(status).json({ error: err.message || 'Request failed' });
    });
  };
}

export function createLiquidityRouter({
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
        logger.error?.(`[liquidity] refresh failed: ${e.message}`);
        return null;
      })
      .finally(() => { inflight = null; });
    return inflight;
  }

  router.get('/', asyncRoute(async (_req, res) => {
    let cache = await store.getLiquidityCache();
    const empty = !cache?.snapshot;
    if (refreshOnRead && (empty || cacheIsStale(cache))) {
      if (empty) {
        await startRefresh();
        cache = await store.getLiquidityCache();
      } else {
        void startRefresh();
      }
    }
    const settings = await store.getLiquidityAlertSettings();
    const state = await store.getLiquidityAlertState();
    const payload = publicLiquidityView(cache, settings, state);
    if (!payload.net && cache?.lastError) {
      res.status(503).json({ error: cache.lastError, ...payload });
      return;
    }
    res.json(payload);
  }));

  router.post('/refresh', asyncRoute(async (_req, res) => {
    await refreshAndAlert({ store, fetchImpl, email, logger });
    res.json(await readLiquidityPayload(store));
  }));

  router.get('/settings', asyncRoute(async (_req, res) => {
    res.json(await store.getLiquidityAlertSettings());
  }));

  router.put('/settings', asyncRoute(async (req, res) => {
    const next = applyLiquidityAlertPatch(
      await store.getLiquidityAlertSettings(),
      req.body || {},
    );
    res.json(await store.saveLiquidityAlertSettings(next));
  }));

  router.get('/status', asyncRoute(async (_req, res) => {
    const cache = await store.getLiquidityCache();
    const settings = await store.getLiquidityAlertSettings();
    const state = await store.getLiquidityAlertState();
    res.json({
      refreshing: Boolean(inflight),
      stale: cacheIsStale(cache),
      lastSuccessAt: cache?.lastSuccessAt || null,
      lastAttemptAt: cache?.lastAttemptAt || null,
      lastError: cache?.lastError || null,
      asOf: cache?.snapshot?.asOf || null,
      alertsEnabled: settings.liquidityAlertsEnabled,
      lastCheckedAt: state.lastCheckedAt || null,
      lastAlertSentAt: state.lastAlertSentAt || null,
      lastAlertError: state.lastAlertError || null,
    });
  }));

  return router;
}
