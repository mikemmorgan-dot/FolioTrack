// Postgres cache for FRED series and liquidity alerts. Values live in
// app_settings so no extra tables are required.

import { applyLiquidityAlertPatch, coerceLiquidityAlertSettings } from './settings.js';

export function installPgLiquidity(Store) {
  const readSetting = async function readSetting(key) {
    const { rows } = await this.q('SELECT value FROM app_settings WHERE key = $1', [key]);
    return rows[0]?.value ?? null;
  };
  const writeSetting = async function writeSetting(key, value) {
    await this.q(
      `INSERT INTO app_settings (key, value, updated_at) VALUES ($1, $2::jsonb, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [key, JSON.stringify(value)],
    );
    return value;
  };

  Store.prototype.getLiquidityCache = async function getLiquidityCache() {
    return (await readSetting.call(this, 'liquidityCache')) || {};
  };
  Store.prototype.saveLiquidityCache = async function saveLiquidityCache(cache) {
    return writeSetting.call(this, 'liquidityCache', cache || {});
  };
  Store.prototype.getLiquidityAlertSettings = async function getLiquidityAlertSettings() {
    return coerceLiquidityAlertSettings(await readSetting.call(this, 'liquidityAlerts') || {});
  };
  Store.prototype.saveLiquidityAlertSettings = async function saveLiquidityAlertSettings(patch) {
    const next = applyLiquidityAlertPatch(await this.getLiquidityAlertSettings(), patch);
    await writeSetting.call(this, 'liquidityAlerts', next);
    return next;
  };
  Store.prototype.getLiquidityAlertState = async function getLiquidityAlertState() {
    return (await readSetting.call(this, 'liquidityAlertState')) || {};
  };
  Store.prototype.setLiquidityAlertState = async function setLiquidityAlertState(state) {
    return writeSetting.call(this, 'liquidityAlertState', state || {});
  };
}
