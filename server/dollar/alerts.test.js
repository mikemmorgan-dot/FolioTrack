import { describe, expect, it } from 'vitest';
import {
  detectDollarAlerts,
  nextAlertState,
  unsentTriggers,
} from './alerts.js';
import { buildDollarAlertEmail } from './email.js';
import { applyDollarAlertPatch, coerceDollarAlertSettings } from './settings.js';

function snapshot(overrides = {}) {
  return {
    asOf: '2026-12-31',
    milkshake: { regime: 'Milkshake watch' },
    dollar: {
      label: 'US Dollar Index (DXY)',
      seriesId: 'DX-Y.NYB',
      source: 'Yahoo Finance',
      sourceNote: 'ICE US Dollar Index via Yahoo Finance (DX-Y.NYB).',
      value: 115.2,
      asOf: '2026-12-31',
      high2022: 114.11,
      high2022Date: '2022-09-27',
      weekChangePct: 2.4,
      weekChange: 2.6,
      fourWeekChangePct: 3.1,
      yoyPct: 8.2,
      regime: 'Rising',
      ...(overrides.dollar || {}),
    },
    gold: {
      label: 'Gold (COMEX futures)',
      seriesId: 'GC=F',
      value: 3596,
      asOf: '2026-12-31',
      ma200: 4251,
      belowMa200: true,
      drawdownPct: -32.4,
      high52w: 5318,
      proxy: true,
      ...(overrides.gold || {}),
    },
    usdcad: {
      seriesId: 'DEXCAUS',
      value: 1.45,
      asOf: '2026-12-24',
      breakout52w: true,
      priorHigh52w: 1.4479,
      priorHigh52wDate: '2026-12-16',
      ...(overrides.usdcad || {}),
    },
    emSpread: {
      seriesId: 'BAMLEMCBPIOAS',
      value: 2.2,
      asOf: '2026-12-30',
      fourWeekChangeBps: 30,
      ...(overrides.emSpread || {}),
    },
  };
}

describe('dollar alert detection', () => {
  it('flags the five default triggers', () => {
    const detected = detectDollarAlerts(snapshot());
    expect(detected.triggers.map((row) => row.type)).toEqual([
      'dxy_high',
      'weekly_move',
      'usdcad_breakout',
      'em_stress',
      'gold_breakdown',
    ]);
  });

  it('does not flag a quiet tape', () => {
    const quiet = snapshot({
      dollar: { value: 107.4, weekChangePct: 1.1, high2022: 114.11 },
      gold: { belowMa200: false, drawdownPct: -4 },
      usdcad: { breakout52w: false },
      emSpread: { fourWeekChangeBps: 8 },
    });
    expect(detectDollarAlerts(quiet).triggers).toEqual([]);
  });

  it('honors toggles and custom thresholds', () => {
    const detected = detectDollarAlerts(snapshot(), {
      dxyHighEnabled: false,
      weeklyMovePct: 3,
      emSpreadWidenBps: 40,
      goldDrawdownPct: 40,
      goldBreakdownEnabled: true,
    });
    expect(detected.triggers.map((row) => row.type)).toEqual(['usdcad_breakout', 'gold_breakdown']);
    expect(detected.triggers.find((row) => row.type === 'gold_breakdown').reasons).toEqual(['below_ma200']);
  });

  it('does not resend a latched condition, and re-arms after it clears', () => {
    const first = detectDollarAlerts(snapshot());
    expect(unsentTriggers(first.triggers, {}).map((row) => row.type)).toContain('dxy_high');
    const afterSend = nextAlertState({}, {
      triggers: first.triggers,
      pending: first.triggers,
      checkedAt: '2027-01-01T00:00:00.000Z',
      sentOk: true,
    });
    expect(unsentTriggers(first.triggers, afterSend)).toEqual([]);

    const stillHigh = detectDollarAlerts(snapshot({ dollar: { weekChangePct: 0.4 } }));
    expect(unsentTriggers(stillHigh.triggers, afterSend).map((row) => row.type)).not.toContain('dxy_high');

    const cleared = nextAlertState(afterSend, {
      triggers: detectDollarAlerts(snapshot({
        dollar: { value: 107, weekChangePct: 0.2 },
        gold: { belowMa200: false, drawdownPct: -2 },
        usdcad: { breakout52w: false },
        emSpread: { fourWeekChangeBps: 2 },
      })).triggers,
      pending: [],
      checkedAt: '2027-01-02T00:00:00.000Z',
      sentOk: false,
    });
    expect(cleared.latched.dxy_high).toBeUndefined();
    const again = detectDollarAlerts(snapshot());
    expect(unsentTriggers(again.triggers, cleared).map((row) => row.type)).toContain('dxy_high');
  });

  it('keys the weekly move by observation date', () => {
    const detected = detectDollarAlerts(snapshot({
      dollar: { value: 107, weekChangePct: 2.5, high2022: 114 },
      gold: { belowMa200: false, drawdownPct: -1 },
      usdcad: { breakout52w: false },
      emSpread: { fourWeekChangeBps: 1 },
    }));
    const sent = nextAlertState({}, {
      triggers: detected.triggers,
      pending: detected.triggers,
      checkedAt: 't1',
      sentOk: true,
    });
    expect(unsentTriggers(detected.triggers, sent)).toEqual([]);
    const nextDay = detectDollarAlerts(snapshot({
      dollar: { value: 107.2, asOf: '2027-01-02', weekChangePct: 2.6, high2022: 114 },
      gold: { belowMa200: false, drawdownPct: -1 },
      usdcad: { breakout52w: false },
      emSpread: { fourWeekChangeBps: 1 },
    }));
    expect(unsentTriggers(nextDay.triggers, sent).map((row) => row.type)).toEqual(['weekly_move']);
  });
});

describe('dollar settings and email', () => {
  it('rejects out of range thresholds', () => {
    expect(coerceDollarAlertSettings({}).weeklyMovePct).toBe(2);
    expect(() => applyDollarAlertPatch({}, { weeklyMovePct: 0 })).toThrow(/Weekly dollar move/);
  });

  it('builds email copy without em dashes', () => {
    const detected = detectDollarAlerts(snapshot());
    const email = buildDollarAlertEmail(detected.triggers, snapshot());
    expect(email.subject).toContain('dollar alert');
    expect(email.text).toContain('USD/CAD');
    expect(email.html).toContain('Open FolioTrack');
    expect(email.subject + email.text + email.html).not.toMatch(/\u2014/);
  });
});
