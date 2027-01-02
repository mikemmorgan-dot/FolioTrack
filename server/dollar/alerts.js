// Detect Dollar Tracker alert conditions. Condition triggers stay latched
// after an email until the condition clears, so a still-true close does not
// re-email every day. The weekly dollar move is keyed by observation date.

import { coerceDollarAlertSettings } from './settings.js';

export const TRIGGER_DXY_HIGH = 'dxy_high';
export const TRIGGER_WEEKLY_MOVE = 'weekly_move';
export const TRIGGER_USDCAD_BREAKOUT = 'usdcad_breakout';
export const TRIGGER_EM_STRESS = 'em_stress';
export const TRIGGER_GOLD_BREAKDOWN = 'gold_breakdown';

export const CONDITION_TRIGGERS = [
  TRIGGER_DXY_HIGH,
  TRIGGER_USDCAD_BREAKOUT,
  TRIGGER_EM_STRESS,
  TRIGGER_GOLD_BREAKDOWN,
];

export function dollarHighThreshold(snapshot, settingsInput = {}) {
  const settings = coerceDollarAlertSettings(settingsInput);
  if (settings.dxyHighLevel > 0) return settings.dxyHighLevel;
  return snapshot?.dollar?.high2022 ?? null;
}

export function detectDollarAlerts(snapshot, settingsInput = {}) {
  const settings = coerceDollarAlertSettings(settingsInput);
  const triggers = [];
  const dollar = snapshot?.dollar || {};
  const gold = snapshot?.gold || {};
  const usdcad = snapshot?.usdcad || {};
  const em = snapshot?.emSpread || {};
  const asOf = snapshot?.asOf || dollar.asOf || null;

  if (settings.dxyHighEnabled) {
    const threshold = dollarHighThreshold(snapshot, settings);
    if (dollar.value != null && threshold != null && dollar.value > threshold) {
      triggers.push({
        type: TRIGGER_DXY_HIGH,
        asOf: dollar.asOf || asOf,
        value: dollar.value,
        threshold,
        seriesId: dollar.seriesId,
        label: dollar.label,
        high2022Date: dollar.high2022Date,
      });
    }
  }

  if (settings.weeklyMoveEnabled) {
    const pct = dollar.weekChangePct;
    if (pct != null && Math.abs(pct) >= settings.weeklyMovePct) {
      triggers.push({
        type: TRIGGER_WEEKLY_MOVE,
        asOf: dollar.asOf || asOf,
        value: dollar.value,
        weekChangePct: pct,
        weekChange: dollar.weekChange,
        thresholdPct: settings.weeklyMovePct,
        seriesId: dollar.seriesId,
        label: dollar.label,
      });
    }
  }

  if (settings.usdcadBreakoutEnabled && usdcad.breakout52w) {
    triggers.push({
      type: TRIGGER_USDCAD_BREAKOUT,
      asOf: usdcad.asOf || asOf,
      value: usdcad.value,
      priorHigh52w: usdcad.priorHigh52w,
      priorHigh52wDate: usdcad.priorHigh52wDate,
      seriesId: usdcad.seriesId,
    });
  }

  if (settings.emStressEnabled) {
    const widen = em.fourWeekChangeBps;
    if (widen != null && widen >= settings.emSpreadWidenBps) {
      triggers.push({
        type: TRIGGER_EM_STRESS,
        asOf: em.asOf || asOf,
        value: em.value,
        fourWeekChangeBps: widen,
        thresholdBps: settings.emSpreadWidenBps,
        seriesId: em.seriesId,
      });
    }
  }

  if (settings.goldBreakdownEnabled) {
    const reasons = [];
    if (gold.belowMa200) reasons.push('below_ma200');
    const dd = gold.drawdownPct;
    if (dd != null && dd <= -Math.abs(settings.goldDrawdownPct)) reasons.push('drawdown');
    if (reasons.length) {
      triggers.push({
        type: TRIGGER_GOLD_BREAKDOWN,
        asOf: gold.asOf || asOf,
        value: gold.value,
        ma200: gold.ma200,
        drawdownPct: gold.drawdownPct,
        high52w: gold.high52w,
        thresholdPct: settings.goldDrawdownPct,
        reasons,
        seriesId: gold.seriesId,
        label: gold.label,
        proxy: gold.proxy,
      });
    }
  }

  return { asOf, triggers };
}

export function alertDedupeKey(trigger) {
  if (!trigger) return null;
  if (trigger.type === TRIGGER_WEEKLY_MOVE) return `${trigger.asOf}:${trigger.type}`;
  return trigger.type;
}

export function unsentTriggers(triggers, state = {}) {
  const latched = state.latched || {};
  const sent = state.sent || {};
  return (triggers || []).filter((row) => {
    if (row.type === TRIGGER_WEEKLY_MOVE) {
      return !sent[alertDedupeKey(row)];
    }
    return !latched[row.type];
  });
}

export function nextAlertState(state, { triggers, pending, checkedAt, sentOk }) {
  const active = new Set((triggers || []).map((row) => row.type));
  const latched = { ...(state.latched || {}) };
  for (const type of CONDITION_TRIGGERS) {
    if (!active.has(type)) delete latched[type];
  }
  const sent = { ...(state.sent || {}) };
  if (sentOk) {
    for (const row of pending || []) {
      if (row.type === TRIGGER_WEEKLY_MOVE) sent[alertDedupeKey(row)] = checkedAt;
      else latched[row.type] = checkedAt;
    }
  }
  return { latched, sent };
}
