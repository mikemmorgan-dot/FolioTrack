// Refresh FRED GDPNow and BEA series, optionally enrich from the Atlanta Fed
// page, and keep the last good cache if an upstream fetch fails.

import { buildSnapshot } from './compute.js';
import { fetchAllFredSeries, fetchAtlantaFedPage } from './fetch.js';
import { emptyGdpNowCache } from './memoryStore.js';
import { BEA_GDP_SERIES_ID, GDPNOW_SERIES_ID, SERIES_IDS } from './series.js';

export const GDPNOW_STALE_MS = 6 * 60 * 60 * 1000;

function mergeSeries(prevSeries, fetched) {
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
  return next;
}

function hasUsableSeries(series) {
  return SERIES_IDS.every((id) => Array.isArray(series?.[id]?.points) && series[id].points.length);
}

export function cacheIsStale(cache, nowMs = Date.now(), staleMs = GDPNOW_STALE_MS) {
  const at = cache?.lastSuccessAt;
  if (!at) return true;
  const t = Date.parse(at);
  if (!Number.isFinite(t)) return true;
  return nowMs - t > staleMs;
}

export function publicGdpNowView(cache) {
  const snapshot = cache?.snapshot || null;
  const lastError = cache?.lastError || null;
  const stale = Boolean(lastError && snapshot);
  const atlantaFed = Boolean(snapshot?.sources?.atlantaFed);
  return {
    asOf: snapshot?.asOf || null,
    fetchedAt: cache?.lastSuccessAt || null,
    lastAttemptAt: cache?.lastAttemptAt || null,
    stale,
    staleNote: stale
      ? `Live refresh failed. Showing cached data as of ${snapshot?.asOf || 'the last successful fetch'}.`
      : null,
    lastError,
    atlantaError: cache?.atlantaError || null,
    atlantaFed,
    sourceNote: atlantaFed
      ? 'GDPNow and BEA actuals come from FRED. Intra-quarter revisions and subcomponent contributions come from the Atlanta Fed GDPNow page.'
      : 'Showing FRED GDPNOW and FRED A191RL1Q225SBEA. Atlanta Fed subcomponent data was unavailable, so those figures are omitted.',
    current: snapshot?.current || null,
    bea: snapshot?.bea || null,
    nextUpdate: snapshot?.nextUpdate || null,
    nextUpdateLabel: snapshot?.nextUpdateLabel || null,
    updatedLabel: snapshot?.updatedLabel || null,
    evolution: snapshot?.evolution || [],
    contributions: snapshot?.contributions || null,
    blueChip: snapshot?.blueChip || null,
    quarters: snapshot?.quarters || [],
    series: snapshot?.series || { gdpNow: [], bea: [] },
    sources: snapshot?.sources || {
      gdpNow: 'FRED GDPNOW',
      bea: 'FRED A191RL1Q225SBEA',
      atlantaFed: false,
    },
  };
}

export async function refreshGdpNow({
  store,
  fetchImpl = globalThis.fetch,
  now = () => new Date(),
  logger = console,
} = {}) {
  const prev = (await store.getGdpNowCache()) || emptyGdpNowCache();
  const attemptedAt = now().toISOString();
  const { series: fetched, errors } = await fetchAllFredSeries({ fetchImpl });
  const series = mergeSeries(prev.series, fetched);
  const usable = hasUsableSeries(series);

  let atlanta = prev.atlanta || null;
  let atlantaError = null;
  try {
    atlanta = await fetchAtlantaFedPage({ fetchImpl });
  } catch (e) {
    atlantaError = e.message || String(e);
    logger.warn?.(`[gdpnow] Atlanta Fed fetch failed: ${atlantaError}`);
    if (!prev.atlanta) atlanta = null;
  }

  const snapshot = usable
    ? buildSnapshot({
      gdpNow: series[GDPNOW_SERIES_ID],
      bea: series[BEA_GDP_SERIES_ID],
      atlanta: atlanta?.arraysParsed || atlanta?.nextUpdate ? atlanta : null,
    })
    : (prev.snapshot || null);

  const fredOk = usable && errors.length === 0;
  const lastError = errors.length
    ? errors.map((row) => `${row.seriesId}: ${row.error}`).join('; ')
    : (usable ? null : 'FRED refresh did not return usable series');

  const cache = {
    series,
    atlanta,
    snapshot,
    lastAttemptAt: attemptedAt,
    lastSuccessAt: fredOk ? attemptedAt : (prev.lastSuccessAt || (usable ? attemptedAt : null)),
    lastError: fredOk ? null : lastError,
    atlantaError,
  };
  if (!fredOk && usable && !prev.lastSuccessAt) {
    cache.lastSuccessAt = attemptedAt;
  }
  await store.saveGdpNowCache(cache);
  if (!fredOk) logger.warn?.(`[gdpnow] refresh incomplete: ${lastError}`);
  else logger.log?.(`[gdpnow] refreshed as of ${snapshot?.asOf || 'n/a'}`);
  return cache;
}

export async function readGdpNowPayload(store) {
  const cache = await store.getGdpNowCache();
  return publicGdpNowView(cache);
}
