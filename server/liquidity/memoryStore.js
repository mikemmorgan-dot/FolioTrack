// JSON-store cache for FRED series, computed snapshot, and liquidity alerts.

import { applyLiquidityAlertPatch, coerceLiquidityAlertSettings } from './settings.js';

export function liquidityBucket(db) {
  if (!db.liquidityCache || typeof db.liquidityCache !== 'object') db.liquidityCache = {};
  if (!db.liquidityAlerts || typeof db.liquidityAlerts !== 'object') db.liquidityAlerts = {};
  if (!db.liquidityAlertState || typeof db.liquidityAlertState !== 'object') db.liquidityAlertState = {};
  return db;
}

const memoryMethods = {
  async getLiquidityCache() {
    return this.db.liquidityCache || {};
  },
  async saveLiquidityCache(cache) {
    this.db.liquidityCache = cache || {};
    this.persist();
    return this.db.liquidityCache;
  },
  async getLiquidityAlertSettings() {
    return coerceLiquidityAlertSettings(this.db.liquidityAlerts || {});
  },
  async saveLiquidityAlertSettings(patch) {
    const next = applyLiquidityAlertPatch(await this.getLiquidityAlertSettings(), patch);
    this.db.liquidityAlerts = next;
    this.persist();
    return next;
  },
  async getLiquidityAlertState() {
    return this.db.liquidityAlertState || {};
  },
  async setLiquidityAlertState(state) {
    this.db.liquidityAlertState = state || {};
    this.persist();
    return this.db.liquidityAlertState;
  },
};

export function installMemoryLiquidity(Store) {
  for (const [name, fn] of Object.entries(memoryMethods)) {
    Store.prototype[name] = function memoryLiquidityMethod(...args) {
      const db = liquidityBucket(this.db);
      return fn.apply({ db, persist: () => this._persist() }, args);
    };
  }
}
