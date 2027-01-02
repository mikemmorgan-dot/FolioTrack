import { describe, expect, it } from 'vitest';
import { parseYahooChart } from './fetch.js';

describe('dollar fetch parsers', () => {
  it('drops Yahoo weekend zero closes', () => {
    const parsed = parseYahooChart({
      chart: {
        result: [{
          meta: { symbol: 'DX-Y.NYB' },
          timestamp: [
            Date.parse('2026-12-25T00:00:00Z') / 1000,
            Date.parse('2026-12-26T00:00:00Z') / 1000,
            Date.parse('2026-12-27T00:00:00Z') / 1000,
          ],
          indicators: { quote: [{ close: [106.1, 0, 106.4] }] },
        }],
      },
    }, 'DX-Y.NYB');
    expect(parsed.points.map((row) => row.value)).toEqual([106.1, 106.4]);
  });
});
