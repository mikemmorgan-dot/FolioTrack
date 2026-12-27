// JSON-store cache for SEC ticker map, parsed Form 4 filings, and refresh state.

export function emptyInsiderCache() {
  return {
    tickerMap: { fetchedAt: null, byTicker: {} },
    filings: {},
    lastAttemptAt: null,
    lastSuccessAt: null,
    lastError: null,
    coverage: null,
  };
}

export function insiderBucket(db) {
  if (!db.insiderCache || typeof db.insiderCache !== 'object') db.insiderCache = emptyInsiderCache();
  if (!db.insiderCache.tickerMap || typeof db.insiderCache.tickerMap !== 'object') {
    db.insiderCache.tickerMap = { fetchedAt: null, byTicker: {} };
  }
  if (!db.insiderCache.filings || typeof db.insiderCache.filings !== 'object') {
    db.insiderCache.filings = {};
  }
  return db;
}

const memoryMethods = {
  async getInsiderCache() {
    return this.db.insiderCache || emptyInsiderCache();
  },
  async saveInsiderCache(cache) {
    this.db.insiderCache = cache || emptyInsiderCache();
    this.persist();
    return this.db.insiderCache;
  },
};

export function installMemoryInsiders(Store) {
  for (const [name, fn] of Object.entries(memoryMethods)) {
    Store.prototype[name] = function memoryInsiderMethod(...args) {
      const db = insiderBucket(this.db);
      return fn.apply({ db, persist: () => this._persist() }, args);
    };
  }
}
