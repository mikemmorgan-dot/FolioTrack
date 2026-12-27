// Detect big weekly Net Liquidity moves and regime shifts.
// Dedup keys are the latest WALCL observation date plus trigger type.

import { coerceLiquidityAlertSettings } from './settings.js';

export const TRIGGER_BIG_MOVE = 'big_move';
export const TRIGGER_REGIME_SHIFT = 'regime_shift';

function signOf(n) {
  if (n == null || !Number.isFinite(n) || n === 0) return 0;
  return n > 0 ? 1 : -1;
}

function sideOfMa(netB, ma13B) {
  if (netB == null || ma13B == null) return 0;
  if (netB > ma13B) return 1;
  if (netB < ma13B) return -1;
  return 0;
}

export function detectLiquidityAlerts(weekly, settingsInput = {}) {
  const settings = coerceLiquidityAlertSettings(settingsInput);
  const triggers = [];
  if (!Array.isArray(weekly) || weekly.length < 2) {
    return { asOf: weekly?.[weekly.length - 1]?.date || null, triggers };
  }
  const curr = weekly[weekly.length - 1];
  const prev = weekly[weekly.length - 2];
  const asOf = curr.date;

  if (settings.bigMoveEnabled) {
    const changeB = curr.netB - prev.netB;
    const changePct = prev.netB === 0 ? null : (changeB / Math.abs(prev.netB)) * 100;
    const hitBillions = Math.abs(changeB) >= settings.bigMoveBillions;
    const hitPct = changePct != null && Math.abs(changePct) >= settings.bigMovePct;
    if (hitBillions || hitPct) {
      triggers.push({
        type: TRIGGER_BIG_MOVE,
        asOf,
        changeB,
        changePct,
        thresholdBillions: settings.bigMoveBillions,
        thresholdPct: settings.bigMovePct,
        hitBillions,
        hitPct,
        netB: curr.netB,
        prevNetB: prev.netB,
      });
    }
  }

  if (settings.regimeShiftEnabled) {
    const reasons = [];
    const prevSide = sideOfMa(prev.netB, prev.ma13B);
    const currSide = sideOfMa(curr.netB, curr.ma13B);
    if (prevSide !== 0 && currSide !== 0 && prevSide !== currSide) {
      reasons.push(currSide > 0 ? 'crossed_above_ma' : 'crossed_below_ma');
    }
    const prevYoy = signOf(prev.yoyPct);
    const currYoy = signOf(curr.yoyPct);
    if (prevYoy !== 0 && currYoy !== 0 && prevYoy !== currYoy) {
      reasons.push(currYoy > 0 ? 'yoy_turned_positive' : 'yoy_turned_negative');
    }
    if (reasons.length) {
      triggers.push({
        type: TRIGGER_REGIME_SHIFT,
        asOf,
        reasons,
        netB: curr.netB,
        ma13B: curr.ma13B,
        prevNetB: prev.netB,
        prevMa13B: prev.ma13B,
        yoyPct: curr.yoyPct,
        prevYoyPct: prev.yoyPct,
        regime: curr.netB > curr.ma13B ? 'Expanding' : curr.netB < curr.ma13B ? 'Contracting' : 'Neutral',
      });
    }
  }

  return { asOf, triggers };
}

export function alertDedupeKey(asOf, type) {
  return `${asOf}:${type}`;
}

export function unsentTriggers(triggers, sent = {}) {
  return (triggers || []).filter((row) => {
    const key = alertDedupeKey(row.asOf, row.type);
    return !sent[key];
  });
}

export function markTriggersSent(sent, triggers, at) {
  const next = { ...(sent || {}) };
  for (const row of triggers || []) {
    next[alertDedupeKey(row.asOf, row.type)] = at;
  }
  return next;
}
