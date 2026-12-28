// Align quarterly GDPNow forecasts with BEA actual Real GDP prints and
// classify the current growth regime.

import { quarterFromDate, quarterLabel, round } from './parse.js';

export function growthRegime(pct) {
  if (pct == null || !Number.isFinite(Number(pct))) return null;
  const v = Number(pct);
  if (v >= 2.5) return 'Strong Growth';
  if (v >= 1.0) return 'Moderate Growth';
  if (v >= 0) return 'Slowing';
  return 'Contracting';
}

function pointMap(points) {
  const map = new Map();
  for (const row of points || []) {
    const q = quarterFromDate(row.date);
    if (!q) continue;
    map.set(q.date, { date: q.date, value: Number(row.value), label: q.label });
  }
  return map;
}

export function alignQuarterly(gdpNowPoints, beaPoints) {
  const nowMap = pointMap(gdpNowPoints);
  const beaMap = pointMap(beaPoints);
  const dates = [...new Set([...nowMap.keys(), ...beaMap.keys()])].sort();
  return dates.map((date) => {
    const now = nowMap.get(date) || null;
    const actual = beaMap.get(date) || null;
    const forecast = now?.value ?? null;
    const bea = actual?.value ?? null;
    const pending = bea == null;
    const difference = (!pending && forecast != null) ? round(forecast - bea, 4) : null;
    return {
      date,
      quarter: quarterLabel(date),
      gdpNow: forecast,
      beaActual: bea,
      difference,
      pending,
    };
  });
}

export function latestPoint(points) {
  if (!Array.isArray(points) || !points.length) return null;
  return points[points.length - 1];
}

export function previousPoint(points) {
  if (!Array.isArray(points) || points.length < 2) return null;
  return points[points.length - 2];
}

export function buildSnapshot({ gdpNow, bea, atlanta = null } = {}) {
  const gdpNowPoints = gdpNow?.points || [];
  const beaPoints = bea?.points || [];
  const aligned = alignQuarterly(gdpNowPoints, beaPoints);
  const latestNow = latestPoint(gdpNowPoints);
  const priorNow = previousPoint(gdpNowPoints);
  const latestBea = latestPoint(beaPoints);
  const currentQuarter = latestNow ? quarterFromDate(latestNow.date) : null;
  const currentRow = aligned.find((row) => row.date === currentQuarter?.date) || aligned[aligned.length - 1] || null;
  const atlantaLatest = atlanta?.latest || null;
  const atlantaPrev = atlanta?.previous || null;

  let change = null;
  let changeLabel = null;
  if (atlantaLatest && atlantaPrev && atlantaLatest.gdpNow != null && atlantaPrev.gdpNow != null) {
    change = round(atlantaLatest.gdpNow - atlantaPrev.gdpNow, 4);
    changeLabel = 'Change vs previous update';
  } else if (latestNow && priorNow) {
    change = round(latestNow.value - priorNow.value, 4);
    changeLabel = 'Change vs prior quarter';
  }

  const currentValue = latestNow?.value ?? atlantaLatest?.gdpNow ?? atlanta?.headlinePct ?? null;
  const asOf = atlanta?.updatedAt || atlantaLatest?.date || latestNow?.date || null;

  return {
    asOf,
    current: currentValue == null ? null : {
      quarter: currentQuarter?.label || atlanta?.quarter?.label || null,
      quarterDate: currentQuarter?.date || latestNow?.date || null,
      value: round(currentValue, 4),
      change,
      changeLabel,
      previousUpdate: atlantaPrev?.gdpNow ?? priorNow?.value ?? null,
      previousUpdateDate: atlantaPrev?.date || priorNow?.date || null,
      regime: growthRegime(currentValue),
      pendingActual: currentRow?.pending === true,
    },
    bea: latestBea ? {
      quarter: quarterLabel(latestBea.date),
      quarterDate: latestBea.date,
      value: round(latestBea.value, 4),
    } : null,
    nextUpdate: atlanta?.nextUpdate || null,
    nextUpdateLabel: atlanta?.nextUpdateLabel || null,
    updatedLabel: atlanta?.updatedLabel || null,
    evolution: atlanta?.evolution || [],
    contributions: atlanta?.contributions || null,
    blueChip: atlanta?.blueChip || {
      available: false,
      note: 'Blue Chip consensus is proprietary and is not published as a machine-readable series on the Atlanta Fed page.',
    },
    quarters: aligned,
    series: {
      gdpNow: gdpNowPoints.map((row) => ({
        date: row.date,
        value: row.value,
        quarter: quarterLabel(row.date),
      })),
      bea: beaPoints.map((row) => ({
        date: row.date,
        value: row.value,
        quarter: quarterLabel(row.date),
      })),
    },
    sources: {
      gdpNow: 'FRED GDPNOW',
      bea: 'FRED A191RL1Q225SBEA',
      atlantaFed: Boolean(atlanta?.arraysParsed),
    },
  };
}
