import { describe, expect, it } from 'vitest';
import { alignWeekly, buildSnapshot, movingAverage, regimeFor, weeklyDrivers } from './compute.js';

function wednesdays(count, start = '2025-01-01') {
  const out = [];
  const d = new Date(`${start}T00:00:00Z`);
  for (let i = 0; i < count; i += 1) {
    out.push(d.toISOString().slice(0, 10));
    d.setUTCDate(d.getUTCDate() + 7);
  }
  return out;
}

describe('net liquidity math', () => {
  it('aligns Wednesday WALCL with TGA and latest RRP on or before that date', () => {
    const weekly = alignWeekly({
      walcl: [
        { date: '2026-12-09', value: 6700000 },
        { date: '2026-12-16', value: 6749679 },
      ],
      tga: [
        { date: '2026-12-09', value: 867519 },
        { date: '2026-12-16', value: 849676 },
      ],
      rrp: [
        { date: '2026-12-08', value: 1.2 },
        { date: '2026-12-15', value: 0.9 },
        { date: '2026-12-16', value: 0.8 },
        { date: '2026-12-17', value: 0.7 },
      ],
    });
    expect(weekly).toHaveLength(2);
    expect(weekly[1].walclB).toBeCloseTo(6749.679, 3);
    expect(weekly[1].tgaB).toBeCloseTo(849.676, 3);
    expect(weekly[1].rrpB).toBeCloseTo(0.8, 3);
    expect(weekly[1].rrpDate).toBe('2026-12-16');
    expect(weekly[1].netB).toBeCloseTo(6749.679 - 849.676 - 0.8, 3);
  });

  it('uses the latest TGA on or before Wednesday when the matching day is missing', () => {
    const weekly = alignWeekly({
      walcl: [{ date: '2026-12-16', value: 1000000 }],
      tga: [{ date: '2026-12-10', value: 200000 }],
      rrp: [{ date: '2026-12-16', value: 5 }],
    });
    expect(weekly[0].tgaDate).toBe('2026-12-10');
    expect(weekly[0].netB).toBeCloseTo(1000 - 200 - 5, 6);
  });

  it('treats TGA and RRP increases as drains in the weekly driver signs', () => {
    const weekly = alignWeekly({
      walcl: [
        { date: '2026-12-09', value: 1000000 },
        { date: '2026-12-16', value: 1100000 },
      ],
      tga: [
        { date: '2026-12-09', value: 100000 },
        { date: '2026-12-16', value: 150000 },
      ],
      rrp: [
        { date: '2026-12-09', value: 10 },
        { date: '2026-12-16', value: 20 },
      ],
    });
    const drivers = weeklyDrivers(weekly);
    expect(drivers.parts[0].impactB).toBeCloseTo(100, 6);
    expect(drivers.parts[1].impactB).toBeCloseTo(-50, 6);
    expect(drivers.parts[2].impactB).toBeCloseTo(-10, 6);
    expect(drivers.netChangeB).toBeCloseTo(40, 6);
    expect(drivers.sentences[0]).toContain('added liquidity');
    expect(drivers.sentences[1]).toContain('drained liquidity');
    expect(drivers.sentences[2]).toContain('drained liquidity');
  });

  it('computes the 13-week moving average, YoY, and regime', () => {
    const dates = wednesdays(60);
    const walcl = dates.map((date, i) => ({ date, value: 6000000 + i * 1000 }));
    const tga = dates.map((date) => ({ date, value: 500000 }));
    const rrp = dates.map((date) => ({ date, value: 10 }));
    const weekly = alignWeekly({ walcl, tga, rrp });
    const last = weekly[weekly.length - 1];
    const window = weekly.slice(-13).map((row) => row.netB);
    const expectedMa = window.reduce((s, n) => s + n, 0) / 13;
    expect(last.ma13B).toBeCloseTo(expectedMa, 6);
    expect(last.yoyPct).not.toBeNull();
    expect(regimeFor(last.netB, last.ma13B)).toBe('Expanding');
    expect(movingAverage([1, 2, 3], 3)[2]).toBeCloseTo(2, 6);
  });

  it('builds M2 month over month and year over year on the monthly cadence', () => {
    const m2 = [];
    for (let i = 0; i < 14; i += 1) {
      const month = String((i % 12) + 1).padStart(2, '0');
      const year = 2025 + Math.floor(i / 12);
      m2.push({ date: `${year}-${month}-01`, value: 20000 + i * 100 });
    }
    const snap = buildSnapshot({
      WALCL: { points: [{ date: '2026-12-16', value: 6000000 }] },
      WTREGEN: { points: [{ date: '2026-12-16', value: 500000 }] },
      RRPONTSYD: { points: [{ date: '2026-12-16', value: 1 }] },
      M2SL: { points: m2 },
    });
    expect(snap.components.m2.valueB).toBe(21300);
    expect(snap.components.m2.momChangeB).toBe(100);
    expect(snap.components.m2.yoyPct).toBeCloseTo(((21300 - 20100) / 20100) * 100, 2);
  });
});
