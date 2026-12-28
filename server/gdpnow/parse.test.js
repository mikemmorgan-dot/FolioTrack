import { describe, expect, it } from 'vitest';
import { parseFredCsv, parseUsDate, quarterFromDate, quarterLabel } from './parse.js';

const CSV = `observation_date,GDPNOW
2026-01-01,1.2392
2026-04-01,.
2026-07-01,3.2721
2026-10-01,
not-a-date,1
2025-10-01,4.2373
`;

describe('FRED CSV parsing', () => {
  it('skips header, blank values, and "." rows', () => {
    const parsed = parseFredCsv(CSV, 'GDPNOW');
    expect(parsed.seriesId).toBe('GDPNOW');
    expect(parsed.points).toEqual([
      { date: '2025-10-01', value: 4.2373 },
      { date: '2026-01-01', value: 1.2392 },
      { date: '2026-07-01', value: 3.2721 },
    ]);
  });

  it('accepts a DATE header and CRLF lines', () => {
    const parsed = parseFredCsv('DATE,A191RL1Q225SBEA\r\n2026-07-01,4.3\r\n2026-10-01,.\r\n', 'A191RL1Q225SBEA');
    expect(parsed.points).toEqual([{ date: '2026-07-01', value: 4.3 }]);
  });
});

describe('quarter labeling', () => {
  it('maps quarterly FRED dates to Q labels', () => {
    expect(quarterLabel('2026-10-01')).toBe('Q4 2026');
    expect(quarterLabel('2026-07-01')).toBe('Q3 2026');
    expect(quarterLabel('2026-01-01')).toBe('Q1 2026');
    expect(quarterLabel('2026-04-01')).toBe('Q2 2026');
    expect(quarterFromDate('2026-10-01')).toEqual({
      year: 2026,
      quarter: 4,
      date: '2026-10-01',
      label: 'Q4 2026',
    });
  });

  it('parses Atlanta Fed US and long dates', () => {
    expect(parseUsDate('12/23/2026')).toBe('2026-12-23');
    expect(parseUsDate('December 23, 2026')).toBe('2026-12-23');
    expect(parseUsDate('January 04, 2027')).toBe('2027-01-04');
  });
});
