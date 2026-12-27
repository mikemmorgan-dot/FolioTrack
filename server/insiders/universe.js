// Current FolioTrack model holdings, deduplicated by ticker, with model tags.

import { currentVersionOf } from '../util.js';

export async function heldUniverse(store) {
  const models = await store.listModels();
  const instruments = await store.listInstruments();
  const byId = new Map((instruments || []).map((inst) => [inst.id, inst]));
  const byTicker = new Map();

  for (const model of models || []) {
    const version = currentVersionOf(model);
    if (!version) continue;
    for (const holding of version.holdings || []) {
      const inst = byId.get(holding.instrumentId);
      if (!inst?.symbol) continue;
      const key = String(inst.symbol).trim().toUpperCase();
      if (!key) continue;
      if (!byTicker.has(key)) {
        byTicker.set(key, {
          ticker: String(inst.symbol).trim(),
          name: inst.name || inst.symbol,
          type: inst.type || 'stock',
          models: [],
        });
      }
      const row = byTicker.get(key);
      if (!row.models.some((m) => m.key === model.key)) {
        row.models.push({ key: model.key, name: model.name });
      }
    }
  }

  return [...byTicker.values()].sort((a, b) => a.ticker.localeCompare(b.ticker));
}

export function modelsFromUniverse(holdings) {
  const map = new Map();
  for (const holding of holdings || []) {
    for (const model of holding.models || []) {
      if (!map.has(model.key)) map.set(model.key, { key: model.key, name: model.name });
    }
  }
  return [...map.values()];
}
