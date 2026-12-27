import { describe, expect, it } from 'vitest';
import { latestOnOrBefore, parseFredCsv } from './parse.js';
import { toBillions } from './series.js';

const CSV = `observation_date,WALCL
2002-12-18,719542
2002-12-25,.
2003-01-01,730994
2003-01-08,
not-a-date,1
2003-01-15,720074
`;

describe('FRED CSV parsing', () => {
  it('skips header, blank values, and "." rows', () => {
    const parsed = parseFredCsv(CSV, 'WALCL');
    expect(parsed.seriesId).toBe('WALCL');
    expect(parsed.points).toEqual([
      { date: '2002-12-18', value: 719542 },
      { date: '2003-01-01', value: 730994 },
      { date: '2003-01-15', value: 720074 },
    ]);
  });

  it('accepts a DATE header and CRLF lines', () => {
    const parsed = parseFredCsv('DATE,RRPONTSYD\r\n2026-12-16,1.250\r\n2026-12-17,.\r\n', 'RRPONTSYD');
    expect(parsed.points).toEqual([{ date: '2026-12-16', value: 1.25 }]);
  });

  it('finds the latest observation on or before a Wednesday', () => {
    const points = [
      { date: '2026-12-14', value: 1 },
      { date: '2026-12-15', value: 2 },
      { date: '2026-12-17', value: 3 },
    ];
    expect(latestOnOrBefore(points, '2026-12-16')).toEqual({ date: '2026-12-15', value: 2 });
    expect(latestOnOrBefore(points, '2026-12-13')).toBeNull();
  });
});

describe('unit conversion', () => {
  it('divides millions by 1000 and leaves billions unchanged', () => {
    expect(toBillions(6749679, 'millions')).toBe(6749.679);
    expect(toBillions(0.85, 'billions')).toBe(0.85);
    expect(toBillions('.', 'millions')).toBeNull();
  });
});
