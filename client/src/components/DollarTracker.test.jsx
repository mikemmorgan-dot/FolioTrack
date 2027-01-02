import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api.js';
import DollarTracker from './DollarTracker.jsx';

vi.mock('../api.js', () => ({
  api: {
    dollar: vi.fn(),
    refreshDollar: vi.fn(),
  },
}));

const payload = {
  asOf: '2026-12-31',
  fetchedAt: '2027-01-02T04:00:00.000Z',
  stale: false,
  staleNote: null,
  milkshake: {
    regime: 'Milkshake watch',
    flags: ['Dollar rising', 'Gold under its 200-day average', 'CAD weakening'],
    note: 'Heuristic watch of dollar strength, gold trend, CAD, and EM spreads. This is a regime read, not a forecast.',
  },
  dollar: {
    label: 'US Dollar Index (DXY)',
    seriesId: 'DX-Y.NYB',
    source: 'Yahoo Finance',
    sourceNote: 'ICE US Dollar Index via Yahoo Finance (DX-Y.NYB).',
    proxy: false,
    unit: 'index',
    value: 107.44,
    asOf: '2026-12-31',
    weekChange: 1.38,
    weekChangePct: 1.3,
    fourWeekChange: 2.4,
    fourWeekChangePct: 2.28,
    yoyPct: 9.32,
    high2022: 114.11,
    high2022Date: '2022-09-27',
    regime: 'Rising',
  },
  usdcad: {
    label: 'USD/CAD',
    seriesId: 'DEXCAUS',
    source: 'FRED',
    unit: 'cad_per_usd',
    value: 1.4339,
    asOf: '2026-12-24',
    weekChangePct: -0.78,
    fourWeekChangePct: 0.91,
    yoyPct: 4.89,
    weekChange: -0.0112,
    fourWeekChange: 0.013,
    regime: 'CAD weakening',
  },
  gold: {
    label: 'Gold (COMEX futures)',
    seriesId: 'GC=F',
    source: 'Yahoo Finance',
    proxy: true,
    unit: 'usd',
    value: 3596.7,
    asOf: '2026-12-31',
    weekChangePct: -1.37,
    fourWeekChangePct: -4.62,
    yoyPct: -17.15,
    weekChange: -50,
    fourWeekChange: -174,
    ma200: 4251,
    regime: 'Bear market',
    sourceNote: 'Spot XAU/USD was unavailable. Showing COMEX gold futures (GC=F) as a proxy, not the spot XAU/USD print.',
  },
  emSpread: {
    label: 'EM corporate OAS',
    seriesId: 'BAMLEMCBPIOAS',
    source: 'FRED',
    unit: 'percent',
    value: 1.94,
    asOf: '2026-12-30',
    weekChangeBps: 1,
    fourWeekChangeBps: 9,
    yoyPct: 22.78,
    weekChange: 0.01,
    fourWeekChange: 0.09,
    regime: 'Spreads wider YoY',
  },
  emFx: {
    label: 'EM dollar index',
    seriesId: 'DTWEXEMEGS',
    source: 'FRED',
    unit: 'index',
    value: 133.79,
    asOf: '2026-12-24',
    weekChangePct: -0.35,
    fourWeekChangePct: 0.03,
    yoyPct: 2.76,
    weekChange: -0.47,
    fourWeekChange: 0.04,
    regime: 'Range-bound',
  },
  us10y: {
    label: 'US 10-year yield',
    seriesId: 'DGS10',
    source: 'FRED',
    unit: 'percent',
    value: 5.06,
    asOf: '2026-12-30',
    weekChangePct: 0.6,
    fourWeekChangePct: -0.2,
    yoyPct: 22.22,
    weekChange: 0.03,
    fourWeekChange: -0.01,
    regime: 'Range-bound',
  },
  series: {
    dollar: [
      { date: '2026-12-24', value: 106.06 },
      { date: '2026-12-31', value: 107.44 },
    ],
    usdcad: [
      { date: '2026-12-17', value: 1.4451 },
      { date: '2026-12-24', value: 1.4339 },
    ],
    gold: [
      { date: '2026-12-24', value: 3646.7 },
      { date: '2026-12-31', value: 3596.7 },
    ],
    emSpread: [
      { date: '2026-12-23', value: 1.93 },
      { date: '2026-12-30', value: 1.94 },
    ],
    emFx: [
      { date: '2026-12-17', value: 134.25 },
      { date: '2026-12-24', value: 133.79 },
    ],
    us10y: [
      { date: '2026-12-23', value: 5.03 },
      { date: '2026-12-30', value: 5.06 },
    ],
  },
  alerts: {
    enabled: true,
    lastCheckedAt: '2027-01-02T04:00:00.000Z',
    lastAlertSentAt: null,
  },
};

beforeEach(() => {
  api.dollar.mockResolvedValue(payload);
  api.refreshDollar.mockResolvedValue(payload);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Dollar Tracker', () => {
  it('renders the dollar headline, cross-asset cards, and 2022 high chart', async () => {
    render(<DollarTracker onClose={() => {}} />);
    expect((await screen.findAllByText('US Dollar Index (DXY)')).length).toBeGreaterThan(0);
    expect(screen.getByText('Milkshake watch')).toBeTruthy();
    expect(screen.getAllByText('USD/CAD').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/DEXCAUS/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/COMEX gold futures/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/BAMLEMCBPIOAS/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/DGS10/).length).toBeGreaterThan(0);
    expect(screen.getByRole('group', { name: 'Chart timeframe' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Dollar index chart' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '5Y' }));
    expect(screen.getByRole('button', { name: '5Y' }).getAttribute('aria-pressed')).toBe('true');
    expect(document.body.textContent).not.toMatch(/\u2014/);
  });

  it('shows a stale-data note when live refresh failed', async () => {
    api.dollar.mockResolvedValue({
      ...payload,
      stale: true,
      staleNote: 'Live refresh failed. Showing cached data as of 2026-12-31.',
    });
    render(<DollarTracker onClose={() => {}} />);
    expect(await screen.findByText(/Showing cached data/)).toBeTruthy();
  });

  it('refreshes from the header button', async () => {
    render(<DollarTracker onClose={() => {}} />);
    await screen.findAllByText('US Dollar Index (DXY)');
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(api.refreshDollar).toHaveBeenCalled());
  });
});
