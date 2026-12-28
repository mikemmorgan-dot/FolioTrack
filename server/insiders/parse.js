// Parse SEC Form 4 XML. Keep open-market purchases (P) and sales (S) only.
// Grants, option exercises, tax withholding, gifts, and other codes are dropped.

import { load } from 'cheerio';
import { padCik } from './cik.js';

const KEEP_CODES = new Set(['P', 'S']);

function truthyFlag(value) {
  const s = String(value ?? '').trim().toLowerCase();
  return s === '1' || s === 'true' || s === 'yes' || s === 'y';
}

function textOf($, el) {
  if (!el || !el.length) return '';
  const value = el.find('value').first();
  const raw = (value.length ? value.text() : el.text()) || '';
  return String(raw).replace(/\s+/g, ' ').trim();
}

function numOrNull(value) {
  if (value == null || value === '') return null;
  const n = Number(String(value).replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}

function isoDate(value) {
  const s = String(value || '').trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

export function extractRole(rel) {
  const parts = [];
  const title = String(rel?.officerTitle || '').trim();
  if (truthyFlag(rel?.isOfficer) || title) {
    parts.push(title || 'Officer');
  }
  if (truthyFlag(rel?.isDirector)) parts.push('Director');
  if (truthyFlag(rel?.isTenPercentOwner)) parts.push('10% Owner');
  if (truthyFlag(rel?.isOther)) {
    const other = String(rel?.otherText || '').trim();
    parts.push(other || 'Other');
  }
  return parts.join(', ') || 'Insider';
}

export function filingIndexUrl(cik, accessionNumber) {
  const cikNum = String(Number(padCik(cik) || '0'));
  const accn = String(accessionNumber || '').trim();
  const nodash = accn.replace(/-/g, '');
  if (!cikNum || cikNum === '0' || !accn || !nodash) return null;
  return `https://www.sec.gov/Archives/edgar/data/${cikNum}/${nodash}/${accn}-index.htm`;
}

export function rawPrimaryDocument(primaryDocument) {
  const raw = String(primaryDocument || '').trim();
  if (!raw) return '';
  return raw.replace(/^xsl[^/]*\//i, '');
}

export function parseForm4Xml(xml, meta = {}) {
  const source = String(xml || '');
  if (!source.trim()) {
    return { ok: false, error: 'Empty Form 4 document', transactions: [], filing: null };
  }
  if (/<html[\s>]/i.test(source.slice(0, 200)) && !/<ownershipDocument[\s>]/i.test(source)) {
    return { ok: false, error: 'Form 4 response was HTML, not XML', transactions: [], filing: null };
  }

  const $ = load(source, { xml: true });
  const root = $('ownershipDocument').first();
  if (!root.length) {
    return { ok: false, error: 'Not a Form 4 ownershipDocument', transactions: [], filing: null };
  }

  const issuerCik = padCik(textOf($, root.find('issuer > issuerCik').first()) || meta.cik);
  const companyName = textOf($, root.find('issuer > issuerName').first()) || meta.companyName || '';
  const ticker = (textOf($, root.find('issuer > issuerTradingSymbol').first()) || meta.ticker || '').toUpperCase();
  const periodOfReport = isoDate(textOf($, root.find('periodOfReport').first()));

  const owners = [];
  root.find('reportingOwner').each((_, node) => {
    const owner = $(node);
    const rel = owner.find('reportingOwnerRelationship').first();
    owners.push({
      name: textOf($, owner.find('rptOwnerName').first()) || 'Unknown insider',
      cik: padCik(textOf($, owner.find('rptOwnerCik').first())),
      isDirector: textOf($, rel.find('isDirector').first()),
      isOfficer: textOf($, rel.find('isOfficer').first()),
      isTenPercentOwner: textOf($, rel.find('isTenPercentOwner').first()),
      isOther: textOf($, rel.find('isOther').first()),
      officerTitle: textOf($, rel.find('officerTitle').first()),
      otherText: textOf($, rel.find('otherText').first()),
    });
  });
  const primary = owners[0] || { name: 'Unknown insider' };
  const role = extractRole(primary);
  const insiderName = owners.map((o) => o.name).filter(Boolean).join(', ') || 'Unknown insider';

  const ruleFlag = textOf($, root.find('rule10b5One').first())
    || textOf($, root.find('aff10b5One').first());
  const is10b51 = truthyFlag(ruleFlag);

  const accessionNumber = meta.accessionNumber || null;
  const filingDate = isoDate(meta.filingDate) || periodOfReport;
  const filingUrl = meta.filingUrl || filingIndexUrl(issuerCik, accessionNumber);

  const transactions = [];
  root.find('nonDerivativeTable > nonDerivativeTransaction').each((_, node) => {
    const tx = $(node);
    const code = textOf($, tx.find('transactionCoding > transactionCode').first()).toUpperCase();
    if (!KEEP_CODES.has(code)) return;
    const shares = numOrNull(textOf($, tx.find('transactionAmounts > transactionShares').first()));
    const price = numOrNull(textOf($, tx.find('transactionAmounts > transactionPricePerShare').first()));
    const post = numOrNull(textOf($, tx.find('postTransactionAmounts > sharesOwnedFollowingTransaction').first()));
    const transactionDate = isoDate(textOf($, tx.find('transactionDate').first())) || periodOfReport;
    transactions.push({
      ticker: meta.ticker || ticker,
      companyName: meta.companyName || companyName,
      cik: issuerCik,
      insiderName,
      role,
      side: code === 'P' ? 'buy' : 'sell',
      transactionCode: code,
      transactionDate,
      filingDate,
      shares: shares != null && shares > 0 ? shares : (shares === 0 ? 0 : null),
      pricePerShare: price,
      postTransactionShares: post,
      is10b51,
      accessionNumber,
      filingUrl,
    });
  });

  return {
    ok: true,
    error: null,
    filing: {
      accessionNumber,
      cik: issuerCik,
      ticker: meta.ticker || ticker,
      companyName: meta.companyName || companyName,
      filingDate,
      insiderName,
      role,
      is10b51,
      filingUrl,
    },
    transactions,
  };
}
