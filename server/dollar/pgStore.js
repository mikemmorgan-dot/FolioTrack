// Postgres cache for Dollar Tracker series and alerts. Values live in
// app_settings so no extra tables are required.

import { applyDollarAlertPatch, coerceDollarAlertSettings } from './settings.js';

export function installPgDollar(Store) {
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

  Store.prototype.getDollarCache = async function getDollarCache() {
    return (await readSetting.call(this, 'dollarCache')) || {};
  };
  Store.prototype.saveDollarCache = async function saveDollarCache(cache) {
    return writeSetting.call(this, 'dollarCache', cache || {});
  };
  Store.prototype.getDollarAlertSettings = async function getDollarAlertSettings() {
    return coerceDollarAlertSettings(await readSetting.call(this, 'dollarAlerts') || {});
  };
  Store.prototype.saveDollarAlertSettings = async function saveDollarAlertSettings(patch) {
    const next = applyDollarAlertPatch(await this.getDollarAlertSettings(), patch);
    await writeSetting.call(this, 'dollarAlerts', next);
    return next;
  };
  Store.prototype.getDollarAlertState = async function getDollarAlertState() {
    return (await readSetting.call(this, 'dollarAlertState')) || {};
  };
  Store.prototype.setDollarAlertState = async function setDollarAlertState(state) {
    return writeSetting.call(this, 'dollarAlertState', state || {});
  };
}
