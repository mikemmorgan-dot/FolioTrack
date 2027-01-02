import { describe, expect, it } from 'vitest';
import { filterSeries, formatBps, formatLevel, formatPct, thinSeries } from './dollarFormat.js';

describe('dollar format helpers', () => {
  it('formats levels, percents, and basis points without em dashes', () => {
    expect(formatLevel({ value: 107.44, unit: 'index' })).toBe('107.44');
    expect(formatLevel({ value: 3596.7, unit: 'usd' })).toBe('$3,596.70');
    expect(formatLevel({ value: 1.4339, unit: 'cad_per_usd' })).toBe('1.4339');
    expect(formatPct(-1.37)).toBe('-1.37%');
    expect(formatBps(9)).toBe('+9.0 bp');
    expect(formatLevel({ value: 107.44, unit: 'index' })).not.toMatch(/\u2014/);
  });

  it('filters a series to the selected timeframe and thins long charts', () => {
    const points = [];
    for (let i = 0; i < 40; i += 1) {
      const d = new Date(Date.UTC(2026, 0, 7 + i * 7));
      points.push({ date: d.toISOString().slice(0, 10), value: i });
    }
    const year = filterSeries(points, '6M', points[points.length - 1].date);
    expect(year.length).toBeLessThan(points.length);
    expect(thinSeries(points, 10)).toHaveLength(10);
  });
});
