// Refresh Dollar Tracker series into the store, rebuild the snapshot, and
// send alert emails when a new condition trips. Condition alerts stay
// latched until they clear so the same close does not re-email daily.

import { EMAIL_NOT_CONFIGURED } from '../alerts/email.js';
import { detectDollarAlerts, nextAlertState, unsentTriggers } from './alerts.js';
import { buildSnapshot } from './compute.js';
import { buildDollarAlertEmail } from './email.js';
import { fetchDollarInputs } from './fetch.js';

export const DOLLAR_STALE_MS = 6 * 60 * 60 * 1000;

function keepSeries(prev, next) {
  if (next?.points?.length) {
    return {
      ...next,
      fetchedAt: new Date().toISOString(),
    };
  }
  return prev || null;
}

function mergeFred(prevFred, fetched) {
  const next = { ...(prevFred || {}) };
  for (const [id, row] of Object.entries(fetched || {})) {
    if (row?.points?.length) {
      next[id] = { seriesId: id, points: row.points, fetchedAt: new Date().toISOString() };
    }
  }
  return next;
}

export function cacheIsStale(cache, nowMs = Date.now(), staleMs = DOLLAR_STALE_MS) {
  const at = cache?.lastSuccessAt;
  if (!at) return true;
  const t = Date.parse(at);
  if (!Number.isFinite(t)) return true;
  return nowMs - t > staleMs;
}

export function publicDollarView(cache, alertSettings, alertState) {
  const snapshot = cache?.snapshot || null;
  const lastError = cache?.lastError || null;
  const stale = Boolean(lastError && snapshot);
  return {
    asOf: snapshot?.asOf || null,
    fetchedAt: cache?.lastSuccessAt || null,
    lastAttemptAt: cache?.lastAttemptAt || null,
    stale,
    staleNote: stale
      ? `Live refresh failed. Showing cached data as of ${snapshot?.asOf || 'the last successful fetch'}.`
      : null,
    lastError,
    sourceNote: snapshot?.dollar?.sourceNote || null,
    milkshake: snapshot?.milkshake || null,
    dollar: snapshot?.dollar || null,
    gold: snapshot?.gold || null,
    usdcad: snapshot?.usdcad || null,
    emSpread: snapshot?.emSpread || null,
    emFx: snapshot?.emFx || null,
    us10y: snapshot?.us10y || null,
    series: snapshot?.series || {
      dollar: [], gold: [], usdcad: [], emSpread: [], emFx: [], us10y: [],
    },
    alerts: {
      enabled: alertSettings?.dollarAlertsEnabled !== false,
      lastCheckedAt: alertState?.lastCheckedAt || null,
      lastAlertSentAt: alertState?.lastAlertSentAt || null,
      lastAlertError: alertState?.lastAlertError || null,
    },
  };
}

export async function refreshDollar({
  store,
  fetchImpl = globalThis.fetch,
  now = () => new Date(),
  logger = console,
  apiKey,
} = {}) {
  const prev = await store.getDollarCache();
  const attemptedAt = now().toISOString();
  const fetched = await fetchDollarInputs({ fetchImpl, apiKey });
  const dollar = keepSeries(prev.dollar, fetched.dollar);
  const gold = keepSeries(prev.gold, fetched.gold);
  const usdcad = keepSeries(prev.usdcad, fetched.usdcad);
  const fred = mergeFred(prev.fred, fetched.fred);
  const usable = Boolean(dollar?.points?.length);
  const snapshot = usable
    ? buildSnapshot({ dollar, gold, usdcad, fred })
    : (prev.snapshot || null);
  const hardErrors = (fetched.errors || []).filter((row) => {
    if (row.seriesId === 'DXY' && dollar?.kind === 'dxy') return false;
    if (row.seriesId === 'DTWEXBGS' && dollar?.kind === 'dxy') return false;
    if (row.seriesId === 'DEXCAUS' && usdcad?.points?.length) return false;
    return true;
  });
  const ok = usable && hardErrors.length === 0;
  const lastError = hardErrors.length
    ? hardErrors.map((row) => `${row.seriesId}: ${row.error}`).join('; ')
    : (usable ? null : 'Dollar refresh did not return a usable dollar index');

  const cache = {
    dollar,
    gold,
    usdcad,
    fred,
    snapshot,
    lastAttemptAt: attemptedAt,
    lastSuccessAt: ok ? attemptedAt : (prev.lastSuccessAt || (usable ? attemptedAt : null)),
    lastError: ok ? null : lastError,
  };
  if (!ok && usable && !prev.lastSuccessAt) cache.lastSuccessAt = attemptedAt;
  await store.saveDollarCache(cache);
  if (!ok) logger.warn?.(`[dollar] refresh incomplete: ${lastError}`);
  else logger.log?.(`[dollar] refreshed as of ${snapshot?.asOf || 'n/a'} using ${dollar?.seriesId || 'n/a'}`);
  return cache;
}

export async function evaluateDollarAlerts({
  store,
  email,
  now = () => new Date(),
  logger = console,
} = {}) {
  const checkedAt = now().toISOString();
  const settings = await store.getDollarAlertSettings();
  const cache = await store.getDollarCache();
  const state = await store.getDollarAlertState();
  const snapshot = cache?.snapshot || {};
  const detected = detectDollarAlerts(snapshot, settings);
  const pending = unsentTriggers(detected.triggers, state);
  const cleared = nextAlertState(state, {
    triggers: detected.triggers,
    pending: [],
    checkedAt,
    sentOk: false,
  });
  const nextState = {
    ...state,
    lastCheckedAt: checkedAt,
    lastAsOf: detected.asOf || state.lastAsOf || null,
    latched: cleared.latched,
    sent: { ...(state.sent || {}) },
  };

  if (!settings.dollarAlertsEnabled) {
    nextState.lastAlertError = null;
    await store.setDollarAlertState(nextState);
    return { checkedAt, emailed: 0, pending: pending.length, skipped: 'disabled', triggers: detected.triggers };
  }

  if (!pending.length) {
    nextState.lastAlertError = null;
    await store.setDollarAlertState(nextState);
    return { checkedAt, emailed: 0, pending: 0, triggers: detected.triggers };
  }

  const alertSettings = await store.getAlertSettings();
  const message = buildDollarAlertEmail(pending, snapshot);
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
    const marked = nextAlertState(nextState, {
      triggers: detected.triggers,
      pending,
      checkedAt,
      sentOk: true,
    });
    nextState.latched = marked.latched;
    nextState.sent = marked.sent;
    nextState.lastAlertSentAt = checkedAt;
    nextState.lastAlertError = null;
    await store.setDollarAlertState(nextState);
    logger.log?.(`[dollar] emailed ${pending.length} alert trigger(s) for ${detected.asOf}`);
    return { checkedAt, emailed: pending.length, pending: 0, triggers: detected.triggers };
  }

  nextState.lastAlertError = sendResult?.reason || EMAIL_NOT_CONFIGURED;
  await store.setDollarAlertState(nextState);
  logger.warn?.(`[dollar] alert email pending: ${nextState.lastAlertError}`);
  return {
    checkedAt,
    emailed: 0,
    pending: pending.length,
    error: nextState.lastAlertError,
    triggers: detected.triggers,
  };
}

export async function refreshAndAlert(opts = {}) {
  const cache = await refreshDollar(opts);
  const alerts = await evaluateDollarAlerts(opts);
  return { cache, alerts };
}

export async function readDollarPayload(store) {
  const cache = await store.getDollarCache();
  const settings = await store.getDollarAlertSettings();
  const state = await store.getDollarAlertState();
  return publicDollarView(cache, settings, state);
}
