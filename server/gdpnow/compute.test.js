import { describe, expect, it } from 'vitest';
import { alignQuarterly, buildSnapshot, growthRegime } from './compute.js';

const GDPNOW = [
  { date: '2026-01-01', value: 1.2392 },
  { date: '2026-04-01', value: 1.54 },
  { date: '2026-07-01', value: 3.2721 },
  { date: '2026-10-01', value: 0.7758 },
];

const BEA = [
  { date: '2026-01-01', value: 2.5 },
  { date: '2026-04-01', value: 2.2 },
  { date: '2026-07-01', value: 4.3 },
];

describe('growth regime classification', () => {
  it('uses the published GDPNow bands', () => {
    expect(growthRegime(2.5)).toBe('Strong Growth');
    expect(growthRegime(3.1)).toBe('Strong Growth');
    expect(growthRegime(1.0)).toBe('Moderate Growth');
    expect(growthRegime(2.49)).toBe('Moderate Growth');
    expect(growthRegime(0)).toBe('Slowing');
    expect(growthRegime(0.7758)).toBe('Slowing');
    expect(growthRegime(-0.1)).toBe('Contracting');
    expect(growthRegime(null)).toBeNull();
  });
});

describe('GDPNow vs BEA alignment', () => {
  it('aligns matching quarters and marks the in-progress quarter pending', () => {
    const rows = alignQuarterly(GDPNOW, BEA);
    expect(rows.map((r) => r.quarter)).toEqual(['Q1 2026', 'Q2 2026', 'Q3 2026', 'Q4 2026']);
    expect(rows[2]).toMatchObject({
      quarter: 'Q3 2026',
      gdpNow: 3.2721,
      beaActual: 4.3,
      pending: false,
    });
    expect(rows[2].difference).toBeCloseTo(3.2721 - 4.3, 4);
    expect(rows[3]).toMatchObject({
      quarter: 'Q4 2026',
      gdpNow: 0.7758,
      beaActual: null,
      difference: null,
      pending: true,
    });
  });

  it('builds a snapshot with prior-quarter change when Atlanta Fed history is missing', () => {
    const snapshot = buildSnapshot({
      gdpNow: { points: GDPNOW },
      bea: { points: BEA },
      atlanta: null,
    });
    expect(snapshot.current.quarter).toBe('Q4 2026');
    expect(snapshot.current.value).toBe(0.7758);
    expect(snapshot.current.regime).toBe('Slowing');
    expect(snapshot.current.changeLabel).toBe('Change vs prior quarter');
    expect(snapshot.current.change).toBeCloseTo(0.7758 - 3.2721, 4);
    expect(snapshot.bea).toMatchObject({ quarter: 'Q3 2026', value: 4.3 });
    expect(snapshot.sources.atlantaFed).toBe(false);
    expect(snapshot.contributions).toBeNull();
  });

  it('uses Atlanta Fed previous-update change when evolution is present', () => {
    const snapshot = buildSnapshot({
      gdpNow: { points: GDPNOW },
      bea: { points: BEA },
      atlanta: {
        arraysParsed: true,
        updatedAt: '2026-12-23',
        nextUpdate: '2027-01-04',
        latest: { date: '2026-12-23', gdpNow: 0.78 },
        previous: { date: '2026-12-17', gdpNow: 1.47 },
        evolution: [
          { date: '2026-12-17', gdpNow: 1.47 },
          { date: '2026-12-23', gdpNow: 0.78 },
        ],
        contributions: { quarter: 'Q4 2026', parts: [{ id: 'pce', label: 'PCE', value: 1.24 }] },
      },
    });
    expect(snapshot.current.changeLabel).toBe('Change vs previous update');
    expect(snapshot.current.change).toBeCloseTo(0.78 - 1.47, 4);
    expect(snapshot.asOf).toBe('2026-12-23');
    expect(snapshot.nextUpdate).toBe('2027-01-04');
    expect(snapshot.sources.atlantaFed).toBe(true);
  });
});
