import { describe, expect, it } from 'vitest';
import { buildSnapshot, dollarRegime, trailingHigh } from './compute.js';

function days(start, values) {
  const out = [];
  const t0 = Date.parse(`${start}T00:00:00Z`);
  values.forEach((value, i) => {
    out.push({ date: new Date(t0 + i * 86400000).toISOString().slice(0, 10), value });
  });
  return out;
}

describe('dollar compute', () => {
  it('computes lookbacks, 2022 high, gold 200-day, and a milkshake read', () => {
    const dollarPts = [
      { date: '2022-09-27', value: 114.11 },
      ...days('2025-01-01', Array.from({ length: 730 }, (_, i) => 100 + i * 0.02)),
    ];
    const goldPts = days('2025-01-01', Array.from({ length: 730 }, (_, i) => (i < 680 ? 4200 : 3600)));
    const cadPts = days('2025-01-01', Array.from({ length: 730 }, () => 1.40));
    cadPts[cadPts.length - 1] = { date: cadPts[cadPts.length - 1].date, value: 1.45 };
    const snapshot = buildSnapshot({
      dollar: {
        kind: 'dxy',
        seriesId: 'DX-Y.NYB',
        label: 'US Dollar Index (DXY)',
        source: 'Yahoo Finance',
        sourceNote: 'ICE US Dollar Index via Yahoo Finance (DX-Y.NYB).',
        points: dollarPts,
      },
      gold: {
        seriesId: 'GC=F',
        label: 'Gold (COMEX futures)',
        source: 'Yahoo Finance',
        proxy: true,
        points: goldPts,
      },
      usdcad: {
        seriesId: 'DEXCAUS',
        label: 'USD/CAD',
        source: 'FRED',
        points: cadPts,
      },
      fred: {
        BAMLEMCBPIOAS: { points: days('2025-01-01', Array.from({ length: 730 }, (_, i) => 1.6 + i * 0.001)) },
        DTWEXEMEGS: { points: days('2025-01-01', Array.from({ length: 730 }, () => 133)) },
        DGS10: { points: days('2025-01-01', Array.from({ length: 730 }, () => 5.0)) },
      },
    });

    expect(snapshot.dollar.high2022).toBe(114.11);
    expect(snapshot.dollar.value).toBeGreaterThan(110);
    expect(snapshot.dollar.asOf > '2026-12-01').toBe(true);
    expect(snapshot.dollar.regime).toBe('Rising');
    expect(snapshot.gold.belowMa200).toBe(true);
    expect(['Bear market', 'Below 200-day']).toContain(snapshot.gold.regime);
    expect(snapshot.usdcad.breakout52w).toBe(true);
    expect(snapshot.milkshake.regime).toBe('Milkshake watch');
    expect(snapshot.series.dollar.length).toBeGreaterThan(10);
    expect(JSON.stringify(snapshot)).not.toMatch(/\u2014/);
  });

  it('labels a rising dollar from the 4-week change', () => {
    expect(dollarRegime({ fourWeekChangePct: 1.2, yoyPct: 4, weekChangePct: 0.3 })).toBe('Rising');
    expect(dollarRegime({ fourWeekChangePct: -1.1, yoyPct: -2, weekChangePct: -0.2 })).toBe('Falling');
  });

  it('can exclude the latest point from the trailing high', () => {
    const points = [
      { date: '2026-12-01', value: 1.44 },
      { date: '2026-12-16', value: 1.45 },
      { date: '2026-12-31', value: 1.46 },
    ];
    expect(trailingHigh(points, 365).value).toBe(1.46);
    expect(trailingHigh(points, 365, { excludeLatest: true }).value).toBe(1.45);
  });
});
