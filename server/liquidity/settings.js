// Liquidity alert switches and thresholds. The recipient is the existing
// price-alert email. These flags live in their own settings row.

export const LIQUIDITY_ALERT_DEFAULTS = {
  liquidityAlertsEnabled: true,
  bigMoveEnabled: true,
  regimeShiftEnabled: true,
  bigMoveBillions: 150,
  bigMovePct: 2.5,
};

function numInRange(value, min, max) {
  const n = typeof value === 'number' ? value : Number(String(value ?? '').trim());
  if (!Number.isFinite(n) || n < min || n > max) return null;
  return Math.round(n * 10) / 10;
}

export function coerceLiquidityAlertSettings(stored) {
  const out = { ...LIQUIDITY_ALERT_DEFAULTS };
  if (stored && typeof stored.liquidityAlertsEnabled === 'boolean') {
    out.liquidityAlertsEnabled = stored.liquidityAlertsEnabled;
  }
  if (stored && typeof stored.bigMoveEnabled === 'boolean') {
    out.bigMoveEnabled = stored.bigMoveEnabled;
  }
  if (stored && typeof stored.regimeShiftEnabled === 'boolean') {
    out.regimeShiftEnabled = stored.regimeShiftEnabled;
  }
  const billions = numInRange(stored?.bigMoveBillions, 1, 2000);
  if (billions != null) out.bigMoveBillions = billions;
  const pct = numInRange(stored?.bigMovePct, 0.1, 50);
  if (pct != null) out.bigMovePct = pct;
  return out;
}

export function applyLiquidityAlertPatch(current, patch = {}) {
  const next = { ...coerceLiquidityAlertSettings(current) };
  const errors = [];
  for (const key of ['liquidityAlertsEnabled', 'bigMoveEnabled', 'regimeShiftEnabled']) {
    if (patch[key] !== undefined) {
      if (typeof patch[key] !== 'boolean') errors.push(`${key} must be true or false`);
      else next[key] = patch[key];
    }
  }
  if (patch.bigMoveBillions !== undefined) {
    const n = numInRange(patch.bigMoveBillions, 1, 2000);
    if (n == null) errors.push('Weekly move threshold must be between 1 and 2000 billion');
    else next.bigMoveBillions = n;
  }
  if (patch.bigMovePct !== undefined) {
    const n = numInRange(patch.bigMovePct, 0.1, 50);
    if (n == null) errors.push('Weekly move percent must be between 0.1 and 50');
    else next.bigMovePct = n;
  }
  if (errors.length) {
    const err = new Error(errors.join('; '));
    err.status = 400;
    throw err;
  }
  return next;
}
