// Dollar Tracker alert switches and thresholds. The recipient is the existing
// price-alert email. These flags live in their own settings row.

export const DOLLAR_ALERT_DEFAULTS = {
  dollarAlertsEnabled: true,
  dxyHighEnabled: true,
  weeklyMoveEnabled: true,
  usdcadBreakoutEnabled: true,
  emStressEnabled: true,
  goldBreakdownEnabled: true,
  dxyHighLevel: 0,
  weeklyMovePct: 2,
  emSpreadWidenBps: 25,
  goldDrawdownPct: 15,
};

function numInRange(value, min, max, digits = 2) {
  const n = typeof value === 'number' ? value : Number(String(value ?? '').trim());
  if (!Number.isFinite(n) || n < min || n > max) return null;
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

export function coerceDollarAlertSettings(stored) {
  const out = { ...DOLLAR_ALERT_DEFAULTS };
  if (!stored || typeof stored !== 'object') return out;
  for (const key of [
    'dollarAlertsEnabled',
    'dxyHighEnabled',
    'weeklyMoveEnabled',
    'usdcadBreakoutEnabled',
    'emStressEnabled',
    'goldBreakdownEnabled',
  ]) {
    if (typeof stored[key] === 'boolean') out[key] = stored[key];
  }
  const high = numInRange(stored.dxyHighLevel, 0, 250, 2);
  if (high != null) out.dxyHighLevel = high;
  const weekly = numInRange(stored.weeklyMovePct, 0.1, 50, 2);
  if (weekly != null) out.weeklyMovePct = weekly;
  const em = numInRange(stored.emSpreadWidenBps, 1, 500, 1);
  if (em != null) out.emSpreadWidenBps = em;
  const gold = numInRange(stored.goldDrawdownPct, 1, 80, 1);
  if (gold != null) out.goldDrawdownPct = gold;
  return out;
}

export function applyDollarAlertPatch(current, patch = {}) {
  const next = { ...coerceDollarAlertSettings(current) };
  const errors = [];
  for (const key of [
    'dollarAlertsEnabled',
    'dxyHighEnabled',
    'weeklyMoveEnabled',
    'usdcadBreakoutEnabled',
    'emStressEnabled',
    'goldBreakdownEnabled',
  ]) {
    if (patch[key] !== undefined) {
      if (typeof patch[key] !== 'boolean') errors.push(`${key} must be true or false`);
      else next[key] = patch[key];
    }
  }
  if (patch.dxyHighLevel !== undefined) {
    const n = numInRange(patch.dxyHighLevel, 0, 250, 2);
    if (n == null) errors.push('Dollar 2022 high threshold must be between 0 and 250. Use 0 to follow the shown series.');
    else next.dxyHighLevel = n;
  }
  if (patch.weeklyMovePct !== undefined) {
    const n = numInRange(patch.weeklyMovePct, 0.1, 50, 2);
    if (n == null) errors.push('Weekly dollar move percent must be between 0.1 and 50');
    else next.weeklyMovePct = n;
  }
  if (patch.emSpreadWidenBps !== undefined) {
    const n = numInRange(patch.emSpreadWidenBps, 1, 500, 1);
    if (n == null) errors.push('EM spread widening must be between 1 and 500 basis points');
    else next.emSpreadWidenBps = n;
  }
  if (patch.goldDrawdownPct !== undefined) {
    const n = numInRange(patch.goldDrawdownPct, 1, 80, 1);
    if (n == null) errors.push('Gold drawdown percent must be between 1 and 80');
    else next.goldDrawdownPct = n;
  }
  if (errors.length) {
    const err = new Error(errors.join('; '));
    err.status = 400;
    throw err;
  }
  return next;
}
