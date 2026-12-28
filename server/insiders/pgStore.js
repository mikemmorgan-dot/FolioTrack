// Postgres cache for parsed Form 4 filings. Values live in app_settings.

import { emptyInsiderCache } from './memoryStore.js';

export function installPgInsiders(Store) {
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

  Store.prototype.getInsiderCache = async function getInsiderCache() {
    const stored = await readSetting.call(this, 'insiderCache');
    if (!stored || typeof stored !== 'object') return emptyInsiderCache();
    return {
      ...emptyInsiderCache(),
      ...stored,
      tickerMap: stored.tickerMap || { fetchedAt: null, byTicker: {} },
      filings: stored.filings || {},
    };
  };
  Store.prototype.saveInsiderCache = async function saveInsiderCache(cache) {
    return writeSetting.call(this, 'insiderCache', cache || emptyInsiderCache());
  };
}
