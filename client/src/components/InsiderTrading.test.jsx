import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from '../api.js';
import InsiderTrading from './InsiderTrading.jsx';

vi.mock('../api.js', () => ({
  api: {
    insiders: vi.fn(),
    refreshInsiders: vi.fn(),
    insiderStatus: vi.fn(),
  },
}));

const payload = {
  fetchedAt: '2026-12-27T12:00:00.000Z',
  stale: false,
  refreshing: false,
  coverage: {
    line: 'Tracking 2 held SEC equities. Skipped 3 ETF, fund, cash, alternative, and non-SEC holdings.',
    tracked: [
      { ticker: 'AAPL', companyName: 'Apple Inc.', models: [{ key: 'conservative', name: 'Conservative' }] },
      { ticker: 'NVDA', companyName: 'NVIDIA CORP', models: [{ key: 'aggressive-growth', name: 'Aggressive Growth' }] },
    ],
  },
  models: [
    { key: 'conservative', name: 'Conservative' },
    { key: 'aggressive-growth', name: 'Aggressive Growth' },
  ],
  trades: [
    {
      id: 'a1',
      ticker: 'AAPL',
      companyName: 'Apple Inc.',
      insiderName: 'COOK TIMOTHY D',
      role: 'CEO, Director',
      side: 'buy',
      transactionDate: '2026-12-10',
      filingDate: '2026-12-11',
      shares: 1000,
      pricePerShare: 190.5,
      totalValue: 190500,
      is10b51: false,
      filingUrl: 'https://www.sec.gov/Archives/edgar/data/320193/000032019326000001/0000320193-26-000001-index.htm',
      models: [{ key: 'conservative', name: 'Conservative' }],
    },
    {
      id: 'a2',
      ticker: 'AAPL',
      companyName: 'Apple Inc.',
      insiderName: 'ADAMS KATHERINE',
      role: 'Officer',
      side: 'buy',
      transactionDate: '2026-12-12',
      filingDate: '2026-12-13',
      shares: 200,
      pricePerShare: 191,
      totalValue: 38200,
      is10b51: false,
      filingUrl: 'https://www.sec.gov/example-aapl',
      models: [{ key: 'conservative', name: 'Conservative' }],
    },
    {
      id: 'n1',
      ticker: 'NVDA',
      companyName: 'NVIDIA CORP',
      insiderName: 'Teter Timothy S.',
      role: 'EVP, General Counsel and Sec',
      side: 'sell',
      transactionDate: '2026-12-14',
      filingDate: '2026-12-16',
      shares: 500,
      pricePerShare: 128,
      totalValue: 64000,
      is10b51: true,
      filingUrl: 'https://www.sec.gov/example-nvda',
      models: [{ key: 'aggressive-growth', name: 'Aggressive Growth' }],
    },
  ],
};

beforeEach(() => {
  api.insiders.mockResolvedValue(payload);
  api.refreshInsiders.mockResolvedValue(payload);
  api.insiderStatus.mockResolvedValue({ refreshing: false, filingCount: 3 });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('Insider Trading dashboard', () => {
  it('renders coverage, summary cards, cluster buys, and the recent trades feed', async () => {
    render(<InsiderTrading onClose={() => {}} />);
    expect(await screen.findByText('Insider Trading')).toBeTruthy();
    expect(screen.getByText(/Tracking 2 held SEC equities/)).toBeTruthy();
    expect(screen.getByText('Most active holdings')).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Rank holdings by' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Activity' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Open-market buys')).toBeTruthy();
    expect(screen.getByText('Open-market sells')).toBeTruthy();
    expect(screen.getByText('Net insider flow')).toBeTruthy();
    expect(screen.getByText('Net Buying')).toBeTruthy();
    expect(screen.getByText('Cluster buys')).toBeTruthy();
    expect(screen.getByText('COOK TIMOTHY D')).toBeTruthy();
    expect(screen.getByText('10b5-1')).toBeTruthy();
    expect(screen.getAllByText('Form 4').length).toBeGreaterThan(0);
    expect(screen.getByRole('group', { name: 'Timeframe' })).toBeTruthy();
    expect(screen.getByRole('button', { name: '90D' }).getAttribute('aria-pressed')).toBe('true');
    expect(document.body.textContent).not.toMatch(/\u2014/);
  });

  it('ranks holdings by sold, bought, and net and follows the page filters', async () => {
    render(<InsiderTrading onClose={() => {}} />);
    await screen.findByText('Most active holdings');
    const activityRows = screen.getAllByRole('button', { name: /AAPL|NVDA/ }).filter((btn) => btn.className.includes('ins-rank-row'));
    expect(activityRows[0].textContent).toMatch(/AAPL/);
    expect(activityRows[0].textContent).toMatch(/Bought/);
    expect(activityRows[0].textContent).toMatch(/2 trades/);
    expect(activityRows[0].textContent).toMatch(/2 insiders/);
    fireEvent.click(screen.getByRole('button', { name: 'Most sold' }));
    const soldRows = screen.getAllByRole('button', { name: /AAPL|NVDA/ }).filter((btn) => btn.className.includes('ins-rank-row'));
    expect(soldRows[0].textContent).toMatch(/NVDA/);
    fireEvent.click(screen.getByRole('button', { name: 'Sells' }));
    const filteredRows = screen.getAllByRole('button', { name: /NVDA/ }).filter((btn) => btn.className.includes('ins-rank-row'));
    expect(filteredRows).toHaveLength(1);
    expect(screen.getAllByRole('button', { name: /AAPL|NVDA/ }).filter((btn) => btn.className.includes('ins-rank-row'))).toHaveLength(1);
  });

  it('filters the feed and switches to the By Holding rollup', async () => {
    render(<InsiderTrading onClose={() => {}} />);
    await screen.findByText('COOK TIMOTHY D');
    fireEvent.click(screen.getByRole('button', { name: 'Sells' }));
    expect(screen.queryByText('COOK TIMOTHY D')).toBeNull();
    expect(screen.getByText('Teter Timothy S.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hide 10b5-1 planned sales' }));
    expect(screen.queryByText('Teter Timothy S.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'All' }));
    fireEvent.click(screen.getByRole('button', { name: 'By Holding' }));
    expect(screen.getAllByText('By Holding').length).toBeGreaterThan(0);
    const holdingButtons = screen.getAllByRole('button', { name: /AAPL/ });
    fireEvent.click(holdingButtons[holdingButtons.length - 1]);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Recent Trades' }).getAttribute('aria-pressed')).toBe('true'));
    expect(screen.getByText('COOK TIMOTHY D')).toBeTruthy();
    expect(screen.queryByText('Teter Timothy S.')).toBeNull();
  });

  it('refreshes from the header button', async () => {
    render(<InsiderTrading onClose={() => {}} />);
    await screen.findByText('COOK TIMOTHY D');
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(api.refreshInsiders).toHaveBeenCalled());
  });
});
