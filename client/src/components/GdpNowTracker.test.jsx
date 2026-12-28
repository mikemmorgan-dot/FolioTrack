import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api.js';
import GdpNowTracker from './GdpNowTracker.jsx';

vi.mock('../api.js', () => ({
  api: {
    gdpnow: vi.fn(),
    refreshGdpNow: vi.fn(),
  },
}));

const payload = {
  asOf: '2026-12-23',
  fetchedAt: '2026-12-23T18:00:00.000Z',
  stale: false,
  staleNote: null,
  atlantaFed: true,
  sourceNote: 'GDPNow and BEA actuals come from FRED. Intra-quarter revisions and subcomponent contributions come from the Atlanta Fed GDPNow page.',
  current: {
    quarter: 'Q4 2026',
    quarterDate: '2026-10-01',
    value: 0.7758,
    change: -0.69,
    changeLabel: 'Change vs previous update',
    regime: 'Slowing',
    pendingActual: true,
  },
  bea: { quarter: 'Q3 2026', quarterDate: '2026-07-01', value: 4.3 },
  nextUpdate: '2027-01-04',
  evolution: [
    { date: '2026-12-17', gdpNow: 1.47, release: 'Housing starts' },
    { date: '2026-12-23', gdpNow: 0.78, release: 'GDP Q3' },
  ],
  contributions: {
    quarter: 'Q4 2026',
    parts: [
      { id: 'pce', label: 'PCE', value: 1.24 },
      { id: 'investment', label: 'Investment', value: 1.42 },
      { id: 'government', label: 'Government', value: 0.37 },
      { id: 'netExports', label: 'Net Exports', value: -2.38 },
      { id: 'inventories', label: 'Inventories', value: 0.13 },
    ],
  },
  blueChip: {
    available: false,
    note: 'Blue Chip consensus is proprietary and is not published as a machine-readable series on the Atlanta Fed page.',
  },
  quarters: [
    { date: '2026-04-01', quarter: 'Q2 2026', gdpNow: 1.54, beaActual: 2.2, difference: -0.66, pending: false },
    { date: '2026-07-01', quarter: 'Q3 2026', gdpNow: 3.2721, beaActual: 4.3, difference: -1.0279, pending: false },
    { date: '2026-10-01', quarter: 'Q4 2026', gdpNow: 0.7758, beaActual: null, difference: null, pending: true },
  ],
  series: {
    gdpNow: [
      { date: '2025-10-01', value: 4.24 },
      { date: '2026-01-01', value: 1.24 },
      { date: '2026-04-01', value: 1.54 },
      { date: '2026-07-01', value: 3.27 },
      { date: '2026-10-01', value: 0.78 },
    ],
    bea: [
      { date: '2025-10-01', value: 0.2 },
      { date: '2026-01-01', value: 2.5 },
      { date: '2026-04-01', value: 2.2 },
      { date: '2026-07-01', value: 4.3 },
    ],
  },
};

beforeEach(() => {
  api.gdpnow.mockResolvedValue(payload);
  api.refreshGdpNow.mockResolvedValue(payload);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('GDPNow Tracker', () => {
  it('renders the headline, contributions, chart, and comparison table', async () => {
    render(<GdpNowTracker onClose={() => {}} />);
    expect(await screen.findByText('Q4 2026 GDPNow')).toBeTruthy();
    expect(screen.getByText('Slowing')).toBeTruthy();
    expect(screen.getByText(/Q3 2026: \+4.3%/)).toBeTruthy();
    expect(screen.getByText('PCE')).toBeTruthy();
    expect(screen.getByText('Investment')).toBeTruthy();
    expect(screen.getByText('Government')).toBeTruthy();
    expect(screen.getByText('Net Exports')).toBeTruthy();
    expect(screen.getByText('Inventories')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Chart timeframe' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '1Y' })).toBeTruthy();
    expect(screen.getByRole('img', { name: 'GDPNow vs Actual Real GDP chart' })).toBeTruthy();
    expect(screen.getByRole('table', { name: 'Recent quarters comparison' })).toBeTruthy();
    expect(screen.getByText('Pending')).toBeTruthy();
    expect(screen.getByText(/in progress/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '5Y' }));
    expect(screen.getByRole('button', { name: '5Y' }).getAttribute('aria-pressed')).toBe('true');
    expect(document.body.textContent).not.toMatch(/\u2014/);
  });

  it('omits invented subcomponents when Atlanta Fed data is missing', async () => {
    api.gdpnow.mockResolvedValue({
      ...payload,
      atlantaFed: false,
      contributions: null,
      evolution: [],
      sourceNote: 'Showing FRED GDPNOW and FRED A191RL1Q225SBEA. Atlanta Fed subcomponent data was unavailable, so those figures are omitted.',
    });
    render(<GdpNowTracker onClose={() => {}} />);
    expect((await screen.findAllByText(/FRED GDPNOW/)).length).toBeGreaterThan(0);
    expect(screen.queryByText('PCE')).toBeNull();
    expect(screen.getByText(/subcomponent contributions are unavailable/)).toBeTruthy();
  });

  it('shows a stale-data note when live refresh failed', async () => {
    api.gdpnow.mockResolvedValue({
      ...payload,
      stale: true,
      staleNote: 'Live refresh failed. Showing cached data as of 2026-12-23.',
    });
    render(<GdpNowTracker onClose={() => {}} />);
    expect(await screen.findByText(/Showing cached data/)).toBeTruthy();
  });

  it('refreshes from the header button', async () => {
    render(<GdpNowTracker onClose={() => {}} />);
    await screen.findByText('Q4 2026 GDPNow');
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(api.refreshGdpNow).toHaveBeenCalled());
  });
});
