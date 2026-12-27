import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api.js';
import LiquidityTracker from './LiquidityTracker.jsx';

vi.mock('../api.js', () => ({
  api: {
    liquidity: vi.fn(),
    refreshLiquidity: vi.fn(),
  },
}));

const payload = {
  asOf: '2026-12-16',
  fetchedAt: '2026-12-17T12:00:00.000Z',
  stale: false,
  staleNote: null,
  net: {
    valueB: 5899.2,
    asOf: '2026-12-16',
    weekChangeB: 12.4,
    weekChangePct: 0.21,
    fourWeekChangeB: -40.2,
    fourWeekChangePct: -0.68,
    yoyPct: 1.35,
    ma13B: 5801.5,
    regime: 'Expanding',
  },
  drivers: {
    sentences: [
      'Fed assets rose $6.6B, which added liquidity.',
      'The Treasury General Account fell $17.8B, which added liquidity.',
      'Overnight reverse repo rose $0.2B, which drained liquidity.',
      'Net liquidity rose $24.2B this week.',
    ],
    parts: [
      { id: 'walcl', label: 'Fed assets', changeB: 6.6, impactB: 6.6, convention: 'Fed assets up adds liquidity' },
      { id: 'tga', label: 'TGA', changeB: -17.8, impactB: 17.8, convention: 'TGA up drains liquidity' },
      { id: 'rrp', label: 'Reverse repo', changeB: 0.2, impactB: -0.2, convention: 'RRP up drains liquidity' },
    ],
  },
  components: {
    walcl: { valueB: 6749.7, asOf: '2026-12-16', changeB: 6.6, changePct: 0.1 },
    tga: { valueB: 849.7, asOf: '2026-12-16', changeB: -17.8, changePct: -2.05 },
    rrp: { valueB: 0.9, asOf: '2026-12-24', changeB: -0.6, changePct: -40 },
    m2: { valueB: 23623.4, asOf: '2026-11-01', momChangeB: 91.3, momChangePct: 0.39, yoyPct: 4.1 },
  },
  series: {
    net: [
      { date: '2026-12-02', value: 5800, ma13: 5750 },
      { date: '2026-12-09', value: 5880, ma13: 5760 },
      { date: '2026-12-16', value: 5899.2, ma13: 5801.5 },
    ],
    walcl: [
      { date: '2026-12-09', value: 6743 },
      { date: '2026-12-16', value: 6749.7 },
    ],
    tga: [
      { date: '2026-12-09', value: 867.5 },
      { date: '2026-12-16', value: 849.7 },
    ],
    rrp: [
      { date: '2026-12-23', value: 1.4 },
      { date: '2026-12-24', value: 0.9 },
    ],
    m2: [
      { date: '2026-10-01', value: 23532.1 },
      { date: '2026-11-01', value: 23623.4 },
    ],
  },
  alerts: {
    enabled: true,
    lastCheckedAt: '2026-12-17T12:00:00.000Z',
    lastAlertSentAt: null,
  },
};

beforeEach(() => {
  api.liquidity.mockResolvedValue(payload);
  api.refreshLiquidity.mockResolvedValue(payload);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Liquidity Tracker', () => {
  it('renders the headline, drivers, components, and timeframe chips', async () => {
    render(<LiquidityTracker onClose={() => {}} />);
    expect((await screen.findAllByText('Fed Net Liquidity')).length).toBeGreaterThan(0);
    expect(screen.getByText('Expanding')).toBeTruthy();
    expect(screen.getByText('Weekly drivers')).toBeTruthy();
    expect(screen.getAllByText(/Fed assets up adds liquidity/).length).toBeGreaterThan(0);
    expect(screen.getByText('WALCL')).toBeTruthy();
    expect(screen.getByText('WTREGEN')).toBeTruthy();
    expect(screen.getByText('RRPONTSYD')).toBeTruthy();
    expect(screen.getByText('M2SL')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Chart timeframe' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '6M' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Fed Net Liquidity chart' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '5Y' }));
    expect(screen.getByRole('button', { name: '5Y' }).getAttribute('aria-pressed')).toBe('true');
    expect(document.body.textContent).not.toMatch(/\u2014/);
  });

  it('shows a stale-data note when live refresh failed', async () => {
    api.liquidity.mockResolvedValue({
      ...payload,
      stale: true,
      staleNote: 'Live FRED refresh failed. Showing cached data as of 2026-12-16.',
    });
    render(<LiquidityTracker onClose={() => {}} />);
    expect(await screen.findByText(/Showing cached data/)).toBeTruthy();
  });

  it('refreshes from the header button', async () => {
    render(<LiquidityTracker onClose={() => {}} />);
    await screen.findAllByText('Fed Net Liquidity');
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(api.refreshLiquidity).toHaveBeenCalled());
  });
});
