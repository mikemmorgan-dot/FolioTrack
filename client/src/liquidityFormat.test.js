import { describe, expect, it } from 'vitest';
import { filterSeries, formatBillions, formatPct, thinSeries } from './liquidityFormat.js';

describe('liquidity format helpers', () => {
  it('formats trillions, signed billions, and percents', () => {
    expect(formatBillions(5899.2)).toBe('$5.90T');
    expect(formatBillions(12.4, { signed: true })).toBe('+$12.4B');
    expect(formatPct(-0.68)).toBe('-0.68%');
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
