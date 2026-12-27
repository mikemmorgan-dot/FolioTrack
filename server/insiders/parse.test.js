import { describe, expect, it } from 'vitest';
import { aggregateSplitFills } from './aggregate.js';
import { extractRole, parseForm4Xml, rawPrimaryDocument } from './parse.js';

function form4({
  code = 'S',
  extraTx = '',
  price = '10.00',
  shares = '100',
  officerTitle = 'CEO',
  isOfficer = '1',
  isDirector = '0',
  isTenPercentOwner = '0',
  rule10b5One = '',
  aff10b5One = '',
} = {}) {
  const rule = rule10b5One !== '' ? `<rule10b5One>${rule10b5One}</rule10b5One>` : '';
  const aff = aff10b5One !== '' ? `<aff10b5One>${aff10b5One}</aff10b5One>` : '';
  const priceXml = price == null
    ? '<transactionPricePerShare></transactionPricePerShare>'
    : `<transactionPricePerShare><value>${price}</value></transactionPricePerShare>`;
  return `<?xml version="1.0"?>
<ownershipDocument>
  <documentType>4</documentType>
  <periodOfReport>2026-12-01</periodOfReport>
  <issuer>
    <issuerCik>0000320193</issuerCik>
    <issuerName>Apple Inc.</issuerName>
    <issuerTradingSymbol>AAPL</issuerTradingSymbol>
  </issuer>
  <reportingOwner>
    <reportingOwnerId>
      <rptOwnerCik>0001214156</rptOwnerCik>
      <rptOwnerName>COOK TIMOTHY D</rptOwnerName>
    </reportingOwnerId>
    <reportingOwnerRelationship>
      <isDirector>${isDirector}</isDirector>
      <isOfficer>${isOfficer}</isOfficer>
      <isTenPercentOwner>${isTenPercentOwner}</isTenPercentOwner>
      <isOther>0</isOther>
      <officerTitle>${officerTitle}</officerTitle>
    </reportingOwnerRelationship>
  </reportingOwner>
  ${rule}
  ${aff}
  <nonDerivativeTable>
    <nonDerivativeTransaction>
      <securityTitle><value>Common Stock</value></securityTitle>
      <transactionDate><value>2026-12-01</value></transactionDate>
      <transactionCoding>
        <transactionFormType>4</transactionFormType>
        <transactionCode>${code}</transactionCode>
      </transactionCoding>
      <transactionAmounts>
        <transactionShares><value>${shares}</value></transactionShares>
        ${priceXml}
        <transactionAcquiredDisposedCode><value>D</value></transactionAcquiredDisposedCode>
      </transactionAmounts>
      <postTransactionAmounts>
        <sharesOwnedFollowingTransaction><value>5000</value></sharesOwnedFollowingTransaction>
      </postTransactionAmounts>
    </nonDerivativeTransaction>
    ${extraTx}
  </nonDerivativeTable>
</ownershipDocument>`;
}

function tx({ code, shares, price, date = '2026-12-01', post = '4000' }) {
  const priceXml = price == null
    ? '<transactionPricePerShare><value>0</value></transactionPricePerShare>'
    : `<transactionPricePerShare><value>${price}</value></transactionPricePerShare>`;
  return `<nonDerivativeTransaction>
      <transactionDate><value>${date}</value></transactionDate>
      <transactionCoding><transactionCode>${code}</transactionCode></transactionCoding>
      <transactionAmounts>
        <transactionShares><value>${shares}</value></transactionShares>
        ${priceXml}
      </transactionAmounts>
      <postTransactionAmounts>
        <sharesOwnedFollowingTransaction><value>${post}</value></sharesOwnedFollowingTransaction>
      </postTransactionAmounts>
    </nonDerivativeTransaction>`;
}

const META = {
  accessionNumber: '0000320193-26-000001',
  filingDate: '2026-12-02',
  ticker: 'AAPL',
  cik: '0000320193',
};

describe('Form 4 XML parsing', () => {
  it('keeps open-market P and S and drops A, M, F, and G', () => {
    for (const code of ['P', 'S']) {
      const parsed = parseForm4Xml(form4({ code }), META);
      expect(parsed.ok).toBe(true);
      expect(parsed.transactions).toHaveLength(1);
      expect(parsed.transactions[0].side).toBe(code === 'P' ? 'buy' : 'sell');
      expect(parsed.transactions[0].transactionCode).toBe(code);
    }
    for (const code of ['A', 'M', 'F', 'G', 'C', 'X']) {
      const parsed = parseForm4Xml(form4({ code }), META);
      expect(parsed.ok).toBe(true);
      expect(parsed.transactions).toHaveLength(0);
    }
  });

  it('reads rule10b5One and the current aff10b5One schema flag', () => {
    expect(parseForm4Xml(form4({ rule10b5One: '1' }), META).transactions[0].is10b51).toBe(true);
    expect(parseForm4Xml(form4({ rule10b5One: 'true' }), META).transactions[0].is10b51).toBe(true);
    expect(parseForm4Xml(form4({ aff10b5One: '1' }), META).transactions[0].is10b51).toBe(true);
    expect(parseForm4Xml(form4({ aff10b5One: 'false' }), META).transactions[0].is10b51).toBe(false);
    expect(parseForm4Xml(form4({}), META).transactions[0].is10b51).toBe(false);
  });

  it('extracts officer title, director, and 10 percent owner roles', () => {
    expect(extractRole({ isOfficer: '1', officerTitle: 'CEO' })).toBe('CEO');
    expect(extractRole({ isOfficer: 'true', officerTitle: 'CFO', isDirector: '1' })).toBe('CFO, Director');
    expect(extractRole({ isDirector: '1' })).toBe('Director');
    expect(extractRole({ isTenPercentOwner: 'true' })).toBe('10% Owner');
    expect(extractRole({ isOfficer: '1' })).toBe('Officer');
    const parsed = parseForm4Xml(form4({ officerTitle: 'CFO', isDirector: '1' }), META);
    expect(parsed.transactions[0].role).toBe('CFO, Director');
    expect(parsed.transactions[0].insiderName).toBe('COOK TIMOTHY D');
  });

  it('handles missing and zero prices without throwing', () => {
    const missing = parseForm4Xml(form4({ price: null, shares: '50' }), META);
    expect(missing.transactions[0].pricePerShare).toBeNull();
    expect(missing.transactions[0].shares).toBe(50);
    const zero = parseForm4Xml(form4({ price: '0', shares: '50' }), META);
    expect(zero.transactions[0].pricePerShare).toBe(0);
    const rows = aggregateSplitFills(zero.transactions);
    expect(rows[0].pricePerShare).toBeNull();
    expect(rows[0].totalValue).toBeNull();
  });

  it('strips the xsl prefix from primaryDocument names', () => {
    expect(rawPrimaryDocument('xslF345X06/form4.xml')).toBe('form4.xml');
    expect(rawPrimaryDocument('xslF345X05/wk-form4_1.xml')).toBe('wk-form4_1.xml');
    expect(rawPrimaryDocument('form4.xml')).toBe('form4.xml');
  });
});

describe('split-fill aggregation', () => {
  it('aggregates same filing, date, and side into weighted-average price', () => {
    const xml = form4({
      code: 'S',
      shares: '100',
      price: '10',
      extraTx: tx({ code: 'S', shares: '300', price: '20', post: '4600' }),
    });
    const parsed = parseForm4Xml(xml, META);
    expect(parsed.transactions).toHaveLength(2);
    const rows = aggregateSplitFills(parsed.transactions);
    expect(rows).toHaveLength(1);
    expect(rows[0].shares).toBe(400);
    expect(rows[0].totalValue).toBe(7000);
    expect(rows[0].pricePerShare).toBe(17.5);
    expect(rows[0].postTransactionShares).toBe(4600);
    expect(rows[0].fillCount).toBe(2);
  });

  it('keeps buys and sells on the same day as separate rows', () => {
    const xml = form4({
      code: 'P',
      extraTx: tx({ code: 'S', shares: '10', price: '11' }),
    });
    const rows = aggregateSplitFills(parseForm4Xml(xml, META).transactions);
    expect(rows.map((r) => r.side).sort()).toEqual(['buy', 'sell']);
  });

  it('computes weighted average from priced fills when one line has no usable price', () => {
    const xml = form4({
      code: 'P',
      shares: '100',
      price: '10',
      extraTx: tx({ code: 'P', shares: '50', price: null }),
    });
    const rows = aggregateSplitFills(parseForm4Xml(xml, META).transactions);
    expect(rows[0].shares).toBe(150);
    expect(rows[0].totalValue).toBe(1000);
    expect(rows[0].pricePerShare).toBe(10);
  });
});
