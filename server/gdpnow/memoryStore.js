// JSON-store cache for FRED GDPNow series, Atlanta Fed extras, and snapshot.

export function emptyGdpNowCache() {
  return {
    series: {},
    atlanta: null,
    snapshot: null,
    lastAttemptAt: null,
    lastSuccessAt: null,
    lastError: null,
    atlantaError: null,
  };
}

export function gdpNowBucket(db) {
  if (!db.gdpNowCache || typeof db.gdpNowCache !== 'object') db.gdpNowCache = emptyGdpNowCache();
  return db;
}

const memoryMethods = {
  async getGdpNowCache() {
    return this.db.gdpNowCache || emptyGdpNowCache();
  },
  async saveGdpNowCache(cache) {
    this.db.gdpNowCache = cache || emptyGdpNowCache();
    this.persist();
    return this.db.gdpNowCache;
  },
};

export function installMemoryGdpNow(Store) {
  for (const [name, fn] of Object.entries(memoryMethods)) {
    Store.prototype[name] = function memoryGdpNowMethod(...args) {
      const db = gdpNowBucket(this.db);
      return fn.apply({ db, persist: () => this._persist() }, args);
    };
  }
}
