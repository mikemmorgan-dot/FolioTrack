// JSON-store cache for Dollar Tracker series, snapshot, and alerts.

import { applyDollarAlertPatch, coerceDollarAlertSettings } from './settings.js';

export function dollarBucket(db) {
  if (!db.dollarCache || typeof db.dollarCache !== 'object') db.dollarCache = {};
  if (!db.dollarAlerts || typeof db.dollarAlerts !== 'object') db.dollarAlerts = {};
  if (!db.dollarAlertState || typeof db.dollarAlertState !== 'object') db.dollarAlertState = {};
  return db;
}

const memoryMethods = {
  async getDollarCache() {
    return this.db.dollarCache || {};
  },
  async saveDollarCache(cache) {
    this.db.dollarCache = cache || {};
    this.persist();
    return this.db.dollarCache;
  },
  async getDollarAlertSettings() {
    return coerceDollarAlertSettings(this.db.dollarAlerts || {});
  },
  async saveDollarAlertSettings(patch) {
    const next = applyDollarAlertPatch(await this.getDollarAlertSettings(), patch);
    this.db.dollarAlerts = next;
    this.persist();
    return next;
  },
  async getDollarAlertState() {
    return this.db.dollarAlertState || {};
  },
  async setDollarAlertState(state) {
    this.db.dollarAlertState = state || {};
    this.persist();
    return this.db.dollarAlertState;
  },
};

export function installMemoryDollar(Store) {
  for (const [name, fn] of Object.entries(memoryMethods)) {
    Store.prototype[name] = function memoryDollarMethod(...args) {
      const db = dollarBucket(this.db);
      return fn.apply({ db, persist: () => this._persist() }, args);
    };
  }
}
