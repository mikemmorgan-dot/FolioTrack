import { describe, expect, it } from 'vitest';
import { alignChartSeries, filterSeries, formatPp, formatSaar, regimeClass } from './gdpnowFormat.js';

describe('GDPNow format helpers', () => {
  it('formats SAAR percents and percentage-point gaps', () => {
    expect(formatSaar(0.7758)).toBe('+0.8%');
    expect(formatSaar(-1.2)).toBe('-1.2%');
    expect(formatPp(-0.69)).toBe('-0.7 pp');
    expect(regimeClass('Slowing')).toBe('amber');
    expect(regimeClass('Strong Growth')).toBe('green');
  });

  it('filters quarterly series by timeframe and aligns chart rows', () => {
    const now = [
      { date: '2024-01-01', value: 2 },
      { date: '2026-07-01', value: 3.3 },
      { date: '2026-10-01', value: 0.8 },
    ];
    expect(filterSeries(now, '1Y', '2026-10-01').map((r) => r.date)).toEqual(['2026-07-01', '2026-10-01']);
    const aligned = alignChartSeries(now.slice(1), [
      { date: '1947-04-01', value: -1 },
      { date: '2026-07-01', value: 4.3 },
    ]);
    expect(aligned).toEqual([
      { date: '2026-07-01', gdpNow: 3.3, bea: 4.3 },
      { date: '2026-10-01', gdpNow: 0.8, bea: null },
    ]);
  });
});
