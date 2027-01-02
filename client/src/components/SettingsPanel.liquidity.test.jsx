import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api.js';
import SettingsPanel from './SettingsPanel.jsx';

vi.mock('../api.js', async () => {
  const actual = await vi.importActual('../api.js');
  return {
    ...actual,
    api: {
      alerts: vi.fn(),
      politicianSettings: vi.fn(),
      liquiditySettings: vi.fn(),
      liquidityStatus: vi.fn(),
      saveLiquiditySettings: vi.fn(),
      dollarSettings: vi.fn(),
      dollarStatus: vi.fn(),
      saveDollarSettings: vi.fn(),
    },
  };
});

beforeEach(() => {
  api.alerts.mockResolvedValue({
    settings: { alertThreshold: 20, alertEmail: 'owner@example.com', alertEnabled: true },
    active: [],
    history: [],
    activeCount: 0,
    emailConfigured: false,
  });
  api.politicianSettings.mockResolvedValue({
    politicianAlertsEnabled: true,
    politicianAlertsHeldOnly: false,
  });
  api.liquiditySettings.mockResolvedValue({
    liquidityAlertsEnabled: true,
    bigMoveEnabled: true,
    regimeShiftEnabled: true,
    bigMoveBillions: 150,
    bigMovePct: 2.5,
  });
  api.liquidityStatus.mockResolvedValue({
    lastCheckedAt: '2026-12-17T12:00:00.000Z',
    lastAlertSentAt: null,
  });
  api.dollarSettings.mockResolvedValue({
    dollarAlertsEnabled: true,
    dxyHighEnabled: true,
    weeklyMoveEnabled: true,
    usdcadBreakoutEnabled: true,
    emStressEnabled: true,
    goldBreakdownEnabled: true,
    dxyHighLevel: 0,
    weeklyMovePct: 2,
    emSpreadWidenBps: 25,
    goldDrawdownPct: 15,
  });
  api.dollarStatus.mockResolvedValue({
    lastCheckedAt: '2027-01-02T04:00:00.000Z',
    lastAlertSentAt: null,
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Liquidity alerts settings', () => {
  it('renders the liquidity alerts section with defaults and status', async () => {
    render(<SettingsPanel onClose={() => {}} />);
    expect(await screen.findByText('Liquidity alerts')).toBeTruthy();
    await waitFor(() => expect(api.liquiditySettings).toHaveBeenCalled());
    expect(screen.getByLabelText('Weekly move threshold ($B)').value).toBe('150');
    expect(screen.getByLabelText('Weekly move threshold (%)').value).toBe('2.5');
    expect(screen.getByRole('switch', { name: 'Liquidity alerts' })).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Big weekly move' })).toBeTruthy();
    expect(screen.getByRole('switch', { name: 'Regime shift' })).toBeTruthy();
    expect(screen.getAllByText(/Last checked:/).length).toBeGreaterThan(0);
    expect(screen.getByText(/Each weekly WALCL release/).textContent).not.toMatch(/\u2014/);
    expect(screen.getByText(/Alert when net liquidity crosses/).textContent).not.toMatch(/\u2014/);
  });
});
