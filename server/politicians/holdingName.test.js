import { describe, expect, it } from 'vitest';
import {
  cleanHoldingName,
  displayHoldingName,
  formatHoldingLabel,
  houseAssetLeaf,
  presentHoldingIdentity,
  tickerFromHoldingName,
} from './holdingName.js';
import { presentHoldings, positionSlices } from './holdingsView.js';
import {
  consumeHouseAnnualPage,
  createHouseAnnualParse,
  houseAnnualResult,
} from './parseHouseAnnual.js';
import {
  consumeHouseAnnualOcrPage,
  createHouseAnnualOcrParse,
  houseAnnualOcrResult,
} from './parseHouseAnnualOcr.js';

function item(str, x, y) {
  return { str, x, y };
}

function word(text, x, y, confidence = 88) {
  return { text, confidence, bbox: { x0: x, y0: y, x1: x + Math.max(8, String(text).length * 6), y1: y + 10 } };
}

describe('House path leaves', () => {
  it('keeps the security after a custodian and account arrow path', () => {
    expect(houseAssetLeaf('RBC Wealth Management ⇒ IRA ⇒ Apple Inc. - Common Stock (AAPL)'))
      .toBe('Apple Inc. - Common Stock (AAPL)');
    expect(houseAssetLeaf('Ascensus Trust ⇒ BlackRock LifePath Index Retirement Fund'))
      .toBe('BlackRock LifePath Index Retirement Fund');
    expect(houseAssetLeaf('RBC Wealth Management ⇒ RBC 9 ⇒ Bank of California Los Angeles CD 3/20/2026'))
      .toBe('Bank of California Los Angeles CD 3/20/2026');
    expect(houseAssetLeaf('State Farm ⇒ BlackRock Lifepath Index 2030 Fund Class P'))
      .toBe('BlackRock Lifepath Index 2030 Fund Class P');
  });
});

describe('Hageman screenshot names', () => {
  const cases = [
    ['RBC Wealth Management IRA JP Morgan Chase & Co. Common Stock (JPM)', 'JP Morgan Chase & Co. Common Stock', 'JPM'],
    ['RBC Wealth Management IRA Lowe\'s Companies, Inc. Common Stock (LOW)', 'Lowe\'s Companies, Inc. Common Stock', 'LOW'],
    ['RBC Wealth Management IRA LyondellBasell Industries NV Ordinary Shares Class A (LYB)', 'LyondellBasell Industries NV Ordinary Shares Class A', 'LYB'],
    ['RBC Wealth Management IRA Janus Henderson Mortgage-Backed Securities ETF (JMBS)', 'Janus Henderson Mortgage-Backed Securities ETF', 'JMBS'],
    ['RBC Wealth Management IRA Vanguard International High Dividend Yield ETF (VYMI)', 'Vanguard International High Dividend Yield ETF', 'VYMI'],
    ['RBC Wealth Management RBC 9 Bank of California Los Angeles CD 3/20/2026', 'Bank of California Los Angeles CD 3/20/2026', null],
    ['Ascensus Trust BlackRock LifePath Index Retirement Fund', 'BlackRock LifePath Index Retirement Fund', null],
    ['State Farm BlackRock Lifepath Index 2030 Fund Class P', 'BlackRock Lifepath Index 2030 Fund Class P', null],
    ['RBC Wealth Management IRA BlackRock, Inc. Common Stock (BLK)', 'BlackRock, Inc. Common Stock', 'BLK'],
    ['RBC Wealth Management IRA Bank of America Corporation Common Stock (BAC)', 'Bank of America Corporation Common Stock', 'BAC'],
    ['RBC Wealth Management IRA RBC Capital Markets LLC IRA Sweep Account', 'RBC Capital Markets LLC IRA Sweep Account', null],
    ['RBC Wealth Management IRA RBC IRA Cash', 'RBC IRA Cash', null],
    ['RBC Wealth Management RBC 9 RBC Cash Plus Account', 'RBC Cash Plus Account', null],
    ['RBC Wealth Management RBC 2 iShares Core S&P 500 ETF (IVV)', 'iShares Core S&P 500 ETF', 'IVV'],
  ];

  it.each(cases)('cleans %s', (raw, name, ticker) => {
    const identity = presentHoldingIdentity({ asset: raw, ticker });
    expect(identity.asset).toBe(name);
    expect(identity.ticker).toBe(ticker);
    if (ticker) expect(identity.label).toBe(`${ticker} · ${name}`);
    else expect(identity.label).toBe(name);
  });
});

describe('issuer versus custodian', () => {
  it('keeps a financial firm when that firm is the security', () => {
    expect(cleanHoldingName('JP Morgan Chase & Co. Common Stock (JPM)')).toBe('JP Morgan Chase & Co. Common Stock (JPM)');
    expect(cleanHoldingName('Bank of America Corporation Common Stock (BAC)')).toBe('Bank of America Corporation Common Stock (BAC)');
    expect(cleanHoldingName('Goldman Sachs Group Inc. Common Stock (GS)')).toBe('Goldman Sachs Group Inc. Common Stock (GS)');
    expect(cleanHoldingName('BlackRock, Inc. Common Stock (BLK)')).toBe('BlackRock, Inc. Common Stock (BLK)');
    expect(cleanHoldingName('Morgan Stanley Common Stock (MS)')).toBe('Morgan Stanley Common Stock (MS)');
    expect(cleanHoldingName('Charles Schwab Corporation (SCHW)')).toBe('Charles Schwab Corporation (SCHW)');
    expect(cleanHoldingName('RBC Bearings Incorporated Common Stock (RBC)')).toBe('RBC Bearings Incorporated Common Stock (RBC)');
    expect(cleanHoldingName('State Farm Life Insurance Self Whole Life Insurance Policy')).toBe('State Farm Life Insurance Self Whole Life Insurance Policy');
    expect(cleanHoldingName('Fidelity Select Gold Pt (FSAGX)')).toBe('Fidelity Select Gold Pt (FSAGX)');
    expect(cleanHoldingName('Fidelity 500 Index Fund (FXAIX)')).toBe('Fidelity 500 Index Fund (FXAIX)');
    expect(cleanHoldingName('Vanguard International High Dividend Yield ETF (VYMI)')).toBe('Vanguard International High Dividend Yield ETF (VYMI)');
    expect(cleanHoldingName('TIAA Traditional')).toBe('TIAA Traditional');
    expect(cleanHoldingName('Schwab IRA')).toBe('Schwab IRA');
    expect(cleanHoldingName('Fidelity (FDRXX)')).toBe('Fidelity (FDRXX)');
    expect(presentHoldingIdentity({ asset: 'Fidelity (FDRXX)' })).toMatchObject({
      ticker: 'FDRXX',
      asset: 'Fidelity',
      label: 'FDRXX · Fidelity',
    });
    expect(cleanHoldingName('Wells Fargo')).toBe('Wells Fargo');
    expect(cleanHoldingName('Edward Jones')).toBe('Edward Jones');
  });

  it('strips the same firm when it is only the account wrapper', () => {
    expect(cleanHoldingName('Charles Schwab IRA Apple Inc. - Common Stock (AAPL)')).toBe('Apple Inc. - Common Stock (AAPL)');
    expect(cleanHoldingName('Charles Schwab - Brokerage Meta Platforms, Inc. - Class A (META)')).toBe('Meta Platforms, Inc. - Class A (META)');
    expect(cleanHoldingName('Fidelity Investments IRA Full House Resorts, Inc. - Common Stock (FLL)')).toBe('Full House Resorts, Inc. - Common Stock (FLL)');
    expect(cleanHoldingName('Fidelity Traditional IRA JP Morgan Chase & Co. Common Stock (JPM)')).toBe('JP Morgan Chase & Co. Common Stock (JPM)');
    expect(cleanHoldingName('Morgan Stanley - Active Asset Account # 3 Apple Inc. (AAPL)')).toBe('Apple Inc. (AAPL)');
    expect(cleanHoldingName('Morgan Stanley - Portfolio Management Vanguard S&P 500 ETF (VOO)')).toBe('Vanguard S&P 500 ETF (VOO)');
    expect(cleanHoldingName('Morgan Stanley - Traditional Inherited IRA ACAP Strategic Fund (XCAPX)')).toBe('ACAP Strategic Fund (XCAPX)');
    expect(cleanHoldingName('Vanguard IRA Vanguard Total Bond Market ETF (BND)')).toBe('Vanguard Total Bond Market ETF (BND)');
    expect(cleanHoldingName('TIAA Brokerage DGVMM - Dreyfus Govt Cash Mgmt Investor Shs')).toBe('DGVMM - Dreyfus Govt Cash Mgmt Investor Shs');
  });
});

describe('House, Senate, and presidential account patterns', () => {
  it('strips IRA, 401(k), brokerage, and plan prefixes', () => {
    expect(cleanHoldingName('IRA DFA U.S. Social Core Equity 2 Portfolio (DFUEX)')).toBe('DFA U.S. Social Core Equity 2 Portfolio (DFUEX)');
    expect(cleanHoldingName('Roth IRA DFA Emerging Markets Social Core Equity Portfolio (DFESX)')).toBe('DFA Emerging Markets Social Core Equity Portfolio (DFESX)');
    expect(cleanHoldingName('Solo 401(k) Avantis Real Estate ETF (AVRE)')).toBe('Avantis Real Estate ETF (AVRE)');
    expect(cleanHoldingName('SEP IRA Dimensional ETF Trust Dimensional Global Real Estate ETF (DFGR)')).toBe('Dimensional ETF Trust Dimensional Global Real Estate ETF (DFGR)');
    expect(cleanHoldingName('Brokerage Account 1 Target Corporation Common Stock (TGT)')).toBe('Target Corporation Common Stock (TGT)');
    expect(cleanHoldingName('Retirement Account 3 (IRA) iShares Core S&P Small-Cap ETF (IJR)')).toBe('iShares Core S&P Small-Cap ETF (IJR)');
    expect(cleanHoldingName('Tusk Strategies 401(k) Profit Sharing Plan Fidelity 500 Index Fund (FXAIX)')).toBe('Fidelity 500 Index Fund (FXAIX)');
    expect(cleanHoldingName('Heaven Hill Distilleries, Inc 401(K) Columbia Select Large Cap Value Fund')).toBe('Columbia Select Large Cap Value Fund');
    expect(cleanHoldingName('LPL Joint Brokerage Vanguard S&P 500 Value ETF (VOOV)')).toBe('Vanguard S&P 500 Value ETF (VOOV)');
    expect(cleanHoldingName('Edward Jones Roth IRA American Funds Growth Fund Class A')).toBe('American Funds Growth Fund Class A');
    expect(cleanHoldingName('Marjorie 401K ⇒ Vanguard Growth Index Fd Admiral Shs (VIGAX)')).toBe('Vanguard Growth Index Fd Admiral Shs (VIGAX)');
    expect(cleanHoldingName('IRA 9527 ⇒ iShares Core MSCI EAFE ETF (IEFA)')).toBe('iShares Core MSCI EAFE ETF (IEFA)');
    expect(cleanHoldingName('CETERA ⇒ AbbVie Inc. (ABBV)')).toBe('AbbVie Inc. (ABBV)');
    expect(cleanHoldingName('Wells Fargo ⇒ Roth IRA ⇒ Berkshire Hathaway Inc. New Common Stock (BRK.B)')).toBe('Berkshire Hathaway Inc. New Common Stock (BRK.B)');
  });

  it('leaves ordinary Senate and OGE security names alone', () => {
    expect(cleanHoldingName('APPLE INC')).toBe('APPLE INC');
    expect(cleanHoldingName('Caterpillar, Inc. Common Stock')).toBe('Caterpillar, Inc. Common Stock');
    expect(cleanHoldingName('Vanguard S&P 500 ETF')).toBe('Vanguard S&P 500 ETF');
    expect(cleanHoldingName('USAA Savings')).toBe('USAA Savings');
    expect(cleanHoldingName('ANB Bank Checking Account')).toBe('ANB Bank Checking Account');
    expect(cleanHoldingName('25 Point Lobos - Commercial Property')).toBe('25 Point Lobos - Commercial Property');
    expect(cleanHoldingName('401 North Wabash Venture LLC real estate Chicago, IL')).toBe('401 North Wabash Venture LLC real estate Chicago, IL');
  });
});

describe('display identity', () => {
  it('shows ticker and company name without repeating the ticker in the name', () => {
    expect(tickerFromHoldingName('Apple Inc. - Common Stock (AAPL)')).toBe('AAPL');
    expect(displayHoldingName('RBC Wealth Management IRA Apple Inc. - Common Stock (AAPL)', 'AAPL'))
      .toBe('Apple Inc. - Common Stock');
    expect(formatHoldingLabel('AAPL', 'Apple Inc. - Common Stock')).toBe('AAPL · Apple Inc. - Common Stock');
    expect(formatHoldingLabel(null, 'Bank of California Los Angeles CD 3/20/2026'))
      .toBe('Bank of California Los Angeles CD 3/20/2026');
  });
});

describe('holdings view uses cleaned names', () => {
  it('cleans Hageman-style rows already stored with flattened prefixes', () => {
    const filing = {
      id: 'f',
      source: 'house',
      reportYear: 2025,
      filedDate: '2026-08-13',
      filingKind: 'original',
      parseStatus: 'parsed',
      sourceUrl: 'https://example.test/hageman',
    };
    const holdings = [
      {
        id: '1', filingId: 'f', ticker: 'VYMI', tickerNorm: 'VYMI', tickerSource: 'filing',
        asset: 'RBC Wealth Management IRA Vanguard International High Dividend Yield ETF (VYMI)',
        assetClass: 'etf_fund', owner: 'spouse',
        valueRange: '$100,001 - $250,000', valueMin: 100001, valueMax: 250000, valueMid: 175001, valueBound: 'range',
      },
      {
        id: '2', filingId: 'f', ticker: null,
        asset: 'Ascensus Trust BlackRock LifePath Index Retirement Fund',
        assetClass: 'etf_fund', owner: 'self',
        valueRange: '$100,001 - $250,000', valueMin: 100001, valueMax: 250000, valueMid: 175000, valueBound: 'range',
      },
      {
        id: '3', filingId: 'f', ticker: null,
        asset: 'RBC Wealth Management RBC 9 Bank of California Los Angeles CD 3/20/2026',
        assetClass: 'cash', owner: 'spouse',
        valueRange: '$100,001 - $250,000', valueMin: 100001, valueMax: 250000, valueMid: 174999, valueBound: 'range',
      },
      {
        id: '4', filingId: 'f', ticker: null,
        asset: 'State Farm BlackRock Lifepath Index 2030 Fund Class P',
        assetClass: 'etf_fund', owner: 'self',
        valueRange: '$100,001 - $250,000', valueMin: 100001, valueMax: 250000, valueMid: 174998, valueBound: 'range',
      },
      ...Array.from({ length: 20 }, (_, i) => ({
        id: `b${i}`, filingId: 'f', ticker: i === 0 ? 'JPM' : null,
        asset: i === 0
          ? 'RBC Wealth Management IRA JP Morgan Chase & Co. Common Stock (JPM)'
          : `RBC Wealth Management IRA Issuer ${i} Common Stock`,
        assetClass: 'stock', owner: 'spouse',
        valueRange: '$15,001 - $50,000', valueMin: 15001, valueMax: 50000, valueMid: 32500, valueBound: 'range',
      })),
    ];
    const view = presentHoldings({ filings: [filing], holdings });
    const vymi = view.positions.find((slice) => slice.ticker === 'VYMI');
    expect(vymi).toMatchObject({
      asset: 'Vanguard International High Dividend Yield ETF',
      label: 'VYMI · Vanguard International High Dividend Yield ETF',
    });
    expect(view.positions.some((slice) => slice.asset === 'BlackRock LifePath Index Retirement Fund')).toBe(true);
    expect(view.positions.some((slice) => slice.asset === 'Bank of California Los Angeles CD 3/20/2026')).toBe(true);
    expect(view.positions.some((slice) => slice.asset === 'BlackRock Lifepath Index 2030 Fund Class P')).toBe(true);
    const bucket = view.positions.find((slice) => slice.kind === 'bucket');
    expect(bucket.names.find((entry) => entry.ticker === 'JPM')).toMatchObject({
      ticker: 'JPM',
      name: 'JP Morgan Chase & Co. Common Stock',
    });
    expect(bucket.names.every((entry) => !/RBC Wealth Management|Ascensus Trust|State Farm BlackRock/.test(entry.name))).toBe(true);
    expect(JSON.stringify(view)).not.toMatch(/RBC Wealth Management IRA/);
  });

  it('still names a ticker-only slice with the company when the filing stored both', () => {
    const slices = positionSlices([{
      id: 'p1',
      asset: 'Apple Inc. - Common Stock (AAPL)',
      ticker: 'AAPL',
      valueMid: 10,
      valueMin: 1,
      valueMax: 15,
      valueRange: '$1,001 - $15,000',
      valueBound: 'range',
    }]);
    expect(slices[0]).toMatchObject({
      ticker: 'AAPL',
      asset: 'Apple Inc. - Common Stock',
      label: 'AAPL · Apple Inc. - Common Stock',
    });
  });
});

describe('House ingest keeps the security leaf', () => {
  it('stores the leaf of an arrow path instead of the custodian prefix', () => {
    const state = createHouseAnnualParse();
    consumeHouseAnnualPage(state, [
      item('Asset', 25, 10), item('Owner', 241, 10), item('Value of Asset', 280, 10),
      item('RBC Wealth Management ⇒ IRA ⇒ Apple Inc. - Common Stock (AAPL)', 25, 40),
      item('[ST]', 200, 40), item('SP', 241, 40), item('$15,001 - $50,000', 280, 40),
      item('Ascensus Trust ⇒ BlackRock LifePath Index Retirement Fund', 25, 70),
      item('[MF]', 200, 70), item('$100,001 - $250,000', 280, 70),
      item('RBC Wealth Management ⇒ RBC 9 ⇒ Bank of California Los Angeles CD 3/20/2026', 25, 100),
      item('[BA]', 200, 100), item('SP', 241, 100), item('$100,001 - $250,000', 280, 100),
    ]);
    const parsed = houseAnnualResult(state);
    expect(parsed.holdings.map((row) => row.asset)).toEqual([
      'Apple Inc. - Common Stock (AAPL)',
      'BlackRock LifePath Index Retirement Fund',
      'Bank of California Los Angeles CD 3/20/2026',
    ]);
    expect(parsed.holdings[0].ticker).toBe('AAPL');
  });

  it('keeps the OCR leaf when a scanned row still prints the arrow path', () => {
    const state = createHouseAnnualOcrParse();
    consumeHouseAnnualOcrPage(state, [
      word('Schedule', 20, 20), word('A', 90, 20),
      word('RBC', 20, 50), word('Wealth', 50, 50), word('Management', 100, 50),
      word('⇒', 180, 50), word('IRA', 200, 50), word('⇒', 230, 50),
      word('Apple', 250, 50), word('Inc.', 290, 50), word('(AAPL)', 320, 50),
      word('$15,001', 400, 50), word('-', 460, 50), word('$50,000', 480, 50),
    ]);
    const parsed = houseAnnualOcrResult(state);
    expect(parsed.holdings[0].asset).toBe('Apple Inc. (AAPL)');
    expect(parsed.holdings[0].ticker).toBe('AAPL');
  });
});
