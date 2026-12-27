// Refresh FRED series into the store, rebuild the snapshot, and send
// liquidity alert emails when a new weekly observation trips a trigger.

import { EMAIL_NOT_CONFIGURED } from '../alerts/email.js';
import { detectLiquidityAlerts, markTriggersSent, unsentTriggers } from './alerts.js';
import { buildSnapshot } from './compute.js';
import { buildLiquidityAlertEmail } from './email.js';
import { fetchAllFredSeries } from './fetch.js';
import { SERIES_IDS } from './series.js';

export const LIQUIDITY_STALE_MS = 6 * 60 * 60 * 1000;

function mergeSeries(prevSeries, fetched, errors) {
  const next = { ...(prevSeries || {}) };
  for (const id of SERIES_IDS) {
    if (fetched[id]?.points?.length) {
      next[id] = {
        seriesId: id,
        points: fetched[id].points,
        fetchedAt: new Date().toISOString(),
      };
    }
  }
  return { series: next, errors };
}

function hasUsableSeries(series) {
  return SERIES_IDS.every((id) => Array.isArray(series?.[id]?.points) && series[id].points.length);
}

export function cacheIsStale(cache, nowMs = Date.now(), staleMs = LIQUIDITY_STALE_MS) {
  const at = cache?.lastSuccessAt;
  if (!at) return true;
  const t = Date.parse(at);
  if (!Number.isFinite(t)) return true;
  return nowMs - t > staleMs;
}

export function publicLiquidityView(cache, alertSettings, alertState) {
  const snapshot = cache?.snapshot || null;
  const lastError = cache?.lastError || null;
  const stale = Boolean(lastError && snapshot);
  return {
    asOf: snapshot?.asOf || null,
    fetchedAt: cache?.lastSuccessAt || null,
    lastAttemptAt: cache?.lastAttemptAt || null,
    stale,
    staleNote: stale
      ? `Live FRED refresh failed. Showing cached data as of ${snapshot?.asOf || 'the last successful fetch'}.`
      : null,
    lastError,
    net: snapshot?.net || null,
    drivers: snapshot?.drivers || null,
    components: snapshot?.components || null,
    series: snapshot?.series || { net: [], walcl: [], tga: [], rrp: [], m2: [] },
    alerts: {
      enabled: alertSettings?.liquidityAlertsEnabled !== false,
      lastCheckedAt: alertState?.lastCheckedAt || null,
      lastAlertSentAt: alertState?.lastAlertSentAt || null,
      lastAlertError: alertState?.lastAlertError || null,
    },
  };
}

export async function refreshLiquidity({
  store,
  fetchImpl = globalThis.fetch,
  now = () => new Date(),
  logger = console,
} = {}) {
  const prev = await store.getLiquidityCache();
  const attemptedAt = now().toISOString();
  const { series: fetched, errors } = await fetchAllFredSeries({ fetchImpl });
  const merged = mergeSeries(prev.series, fetched, errors);
  const usable = hasUsableSeries(merged.series);
  const snapshot = usable ? buildSnapshot(merged.series) : (prev.snapshot || null);
  const ok = usable && errors.length === 0;
  const lastError = errors.length
    ? errors.map((row) => `${row.seriesId}: ${row.error}`).join('; ')
    : (usable ? null : 'FRED refresh did not return usable series');

  const cache = {
    series: merged.series,
    snapshot,
    lastAttemptAt: attemptedAt,
    lastSuccessAt: ok ? attemptedAt : (prev.lastSuccessAt || (usable ? attemptedAt : null)),
    lastError: ok ? null : lastError,
  };
  if (!ok && usable && !prev.lastSuccessAt) {
    cache.lastSuccessAt = attemptedAt;
  }
  await store.saveLiquidityCache(cache);
  if (!ok) logger.warn?.(`[liquidity] refresh incomplete: ${lastError}`);
  else logger.log?.(`[liquidity] refreshed as of ${snapshot?.asOf || 'n/a'}`);
  return cache;
}

export async function evaluateLiquidityAlerts({
  store,
  email,
  now = () => new Date(),
  logger = console,
} = {}) {
  const checkedAt = now().toISOString();
  const settings = await store.getLiquidityAlertSettings();
  const cache = await store.getLiquidityCache();
  const state = await store.getLiquidityAlertState();
  const weekly = cache?.snapshot?.weekly || [];
  const detected = detectLiquidityAlerts(weekly, settings);
  const pending = unsentTriggers(detected.triggers, state.sent || {});
  const nextState = {
    ...state,
    lastCheckedAt: checkedAt,
    lastAsOf: detected.asOf || state.lastAsOf || null,
    sent: { ...(state.sent || {}) },
  };

  if (!settings.liquidityAlertsEnabled) {
    nextState.lastAlertError = null;
    await store.setLiquidityAlertState(nextState);
    return { checkedAt, emailed: 0, pending: pending.length, skipped: 'disabled', triggers: detected.triggers };
  }

  if (!pending.length) {
    nextState.lastAlertError = null;
    await store.setLiquidityAlertState(nextState);
    return { checkedAt, emailed: 0, pending: 0, triggers: detected.triggers };
  }

  const alertSettings = await store.getAlertSettings();
  const message = buildLiquidityAlertEmail(pending, cache.snapshot || {});
  let sendResult = { ok: false, reason: 'Email sender is not configured' };
  if (email && typeof email.send === 'function') {
    sendResult = await email.send({
      to: alertSettings.alertEmail,
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
  }

  if (sendResult?.ok) {
    nextState.sent = markTriggersSent(nextState.sent, pending, checkedAt);
    nextState.lastAlertSentAt = checkedAt;
    nextState.lastAlertError = null;
    await store.setLiquidityAlertState(nextState);
    logger.log?.(`[liquidity] emailed ${pending.length} alert trigger(s) for ${detected.asOf}`);
    return { checkedAt, emailed: pending.length, pending: 0, triggers: detected.triggers };
  }

  nextState.lastAlertError = sendResult?.reason || EMAIL_NOT_CONFIGURED;
  await store.setLiquidityAlertState(nextState);
  logger.warn?.(`[liquidity] alert email pending: ${nextState.lastAlertError}`);
  return {
    checkedAt,
    emailed: 0,
    pending: pending.length,
    error: nextState.lastAlertError,
    triggers: detected.triggers,
  };
}

export async function refreshAndAlert(opts = {}) {
  const cache = await refreshLiquidity(opts);
  const alerts = await evaluateLiquidityAlerts(opts);
  return { cache, alerts };
}

export async function readLiquidityPayload(store) {
  const cache = await store.getLiquidityCache();
  const settings = await store.getLiquidityAlertSettings();
  const state = await store.getLiquidityAlertState();
  return publicLiquidityView(cache, settings, state);
}
