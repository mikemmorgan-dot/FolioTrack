// Postgres cache for GDPNow series. Values live in app_settings.

import { emptyGdpNowCache } from './memoryStore.js';

export function installPgGdpNow(Store) {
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

  Store.prototype.getGdpNowCache = async function getGdpNowCache() {
    const stored = await readSetting.call(this, 'gdpNowCache');
    if (!stored || typeof stored !== 'object') return emptyGdpNowCache();
    return {
      ...emptyGdpNowCache(),
      ...stored,
      series: stored.series || {},
    };
  };
  Store.prototype.saveGdpNowCache = async function saveGdpNowCache(cache) {
    return writeSetting.call(this, 'gdpNowCache', cache || emptyGdpNowCache());
  };
}
