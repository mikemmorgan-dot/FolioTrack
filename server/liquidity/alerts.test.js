import { describe, expect, it } from 'vitest';
import {
  alertDedupeKey,
  detectLiquidityAlerts,
  markTriggersSent,
  unsentTriggers,
} from './alerts.js';
import { buildLiquidityAlertEmail } from './email.js';

function week(date, netB, ma13B, yoyPct) {
  return { date, netB, ma13B, yoyPct };
}

describe('liquidity alert detection', () => {
  it('flags a big weekly move when the billion or percent threshold is hit', () => {
    const weekly = [
      week('2026-12-09', 5800, 5750, 1.2),
      week('2026-12-16', 5960, 5760, 1.4),
    ];
    const hitB = detectLiquidityAlerts(weekly, { bigMoveBillions: 150, bigMovePct: 10 });
    expect(hitB.triggers.map((t) => t.type)).toEqual(['big_move']);
    expect(hitB.triggers[0].hitBillions).toBe(true);

    const hitPct = detectLiquidityAlerts(
      [week('2026-12-09', 1000, 990, 1), week('2026-12-16', 1030, 995, 1.1)],
      { bigMoveBillions: 150, bigMovePct: 2.5 },
    );
    expect(hitPct.triggers[0].hitPct).toBe(true);
  });

  it('does not flag a quiet week', () => {
    const weekly = [
      week('2026-12-09', 5800, 5790, 1.2),
      week('2026-12-16', 5810, 5792, 1.3),
    ];
    expect(detectLiquidityAlerts(weekly).triggers).toEqual([]);
  });

  it('flags a 13-week average cross and a YoY sign flip', () => {
    const cross = detectLiquidityAlerts([
      week('2026-12-09', 5700, 5750, 1.0),
      week('2026-12-16', 5800, 5760, 1.1),
    ], { bigMoveEnabled: false });
    expect(cross.triggers[0].type).toBe('regime_shift');
    expect(cross.triggers[0].reasons).toContain('crossed_above_ma');

    const flip = detectLiquidityAlerts([
      week('2026-12-09', 5800, 5700, 0.4),
      week('2026-12-16', 5790, 5710, -0.2),
    ], { bigMoveEnabled: false });
    expect(flip.triggers[0].reasons).toContain('yoy_turned_negative');
  });

  it('deduplicates by WALCL date and trigger type', () => {
    const triggers = [
      { type: 'big_move', asOf: '2026-12-16' },
      { type: 'regime_shift', asOf: '2026-12-16' },
    ];
    const sent = markTriggersSent({}, [triggers[0]], '2026-12-17T00:00:00.000Z');
    expect(sent[alertDedupeKey('2026-12-16', 'big_move')]).toBeTruthy();
    expect(unsentTriggers(triggers, sent).map((t) => t.type)).toEqual(['regime_shift']);
    expect(unsentTriggers(triggers, markTriggersSent(sent, triggers, 'later'))).toEqual([]);
  });
});

describe('liquidity email formatting', () => {
  it('includes net liquidity, drivers, and sign conventions without em dashes', () => {
    const email = buildLiquidityAlertEmail(
      [{
        type: 'big_move',
        asOf: '2026-12-16',
        changeB: 160,
        changePct: 2.8,
        thresholdBillions: 150,
        thresholdPct: 2.5,
      }],
      {
        asOf: '2026-12-16',
        net: {
          valueB: 5899.2,
          regime: 'Expanding',
          weekChangeB: 160,
          weekChangePct: 2.8,
          ma13B: 5800,
          yoyPct: 1.4,
        },
        drivers: {
          sentences: [
            'Fed assets rose $20.0B, which added liquidity.',
            'The Treasury General Account fell $10.0B, which added liquidity.',
          ],
        },
      },
    );
    expect(email.subject).toContain('big weekly move');
    expect(email.subject).toContain('2026-12-16');
    expect(email.text).toContain('Fed Net Liquidity');
    expect(email.text).toContain('Fed assets up adds liquidity');
    expect(email.text).toContain('TGA up drains liquidity');
    expect(email.html).toContain('Open FolioTrack');
    expect(email.subject + email.text + email.html).not.toMatch(/\u2014/);
  });
});
