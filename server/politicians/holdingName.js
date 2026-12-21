// Display names for annual holdings.
//
// House e-filed Schedule A prints a path: custodian ⇒ account ⇒ security.
// Older parses kept the arrow. Later parses replaced ⇒ with a space, so the
// stored asset became "RBC Wealth Management IRA Apple Inc. (AAPL)". Either
// way the security is the leaf. Cleaning happens at read time so rows already
// in the database display without a re-ingest.

import { canonicalTicker } from './normalize.js';

const ARROW = /[⇒➝→➔]/;

const CUSTODIANS = [
  'RBC Wealth Management',
  'Charles Schwab',
  'Fidelity Investments',
  'Fidelity Inv.',
  'Fidelity Inv',
  'Morgan Stanley',
  'Merrill Lynch',
  'Wells Fargo Advisors',
  'Wells Fargo',
  'Edward Jones',
  'Raymond James',
  'TD Ameritrade',
  'E*TRADE',
  'ETRADE',
  'Ameriprise Financial',
  'Ameriprise',
  'LPL Financial',
  'UBS Financial Services',
  'Ascensus Trust',
  'Ascensus',
  'State Farm',
  'TIAA-CREF',
  'TIAA CREF',
  'Northern Trust',
  'Pershing',
  'Empower',
  'Principal',
  'Stifel',
  'Cetera',
  'CETERA',
  'Vanguard',
  'Fidelity',
  'Schwab',
  'TIAA',
  'UBS',
  'LPL',
].sort((a, b) => b.length - a.length);

const ISSUER_TAIL = /^(?:corporation|corp\.?|inc\.?|incorporated|company|co\.?|group|plc|n\.?v\.?|common stock|ordinary shares|& co\.?|life insurance|select\b|contra|500\b|total\b|international\b|dividend\b|value\b|growth\b|index\b|emerging\b|small[- ]cap|mid[- ]cap|large[- ]cap|advisor\b|government\b|cash\b|money market)/i;

const ACCOUNT_LEAD = [
  /^(?:(?:my|his|her|their|spouse'?s?|joint)\s+)?(?:roth\s+|traditional\s+|sep(?:arate)?(?:\s|-)?|simple\s+|inherited\s+)?ira(?:\s+#?\s*\d+)?\b[\s,:-]*/i,
  /^(?:solo\s+)?401\s*(?:\(\s*k\s*\)|k)(?:\s+profit sharing(?:\s+plan)?)?(?:\s+|$|[\s,:-])/i,
  /^403\s*(?:\(\s*b\s*\)|b)(?:\s+|$|[\s,:-])/i,
  /^457\s*(?:\(\s*b\s*\)|b)(?:\s+|$|[\s,:-])/i,
  /^(?:joint\s+)?brokerage(?:\s+account)?(?:\s*#?\s*\d+)?\b[\s,:-]*/i,
  /^retirement account(?:\s+\d+)?(?:\s*\(\s*ira\s*\))?(?:\s+|$|[\s,:-])/i,
];

const ACCOUNT_NICKNAME = /^(?:[A-Z]{1,6}\s+\d+|account\s*#?\s*\d+)\b[\s,:-]*/i;

const DASH_WRAPPER = /^(Morgan Stanley|Charles Schwab|Fidelity(?: Investments)?|Merrill Lynch|Wells Fargo(?: Advisors)?|UBS|Raymond James|Edward Jones)\s*[-–—]\s*/i;

const DASH_ACCOUNT_BITS = [
  /^portfolio management\b[\s,:-]*/i,
  /^unified management account\b[\s,:-]*/i,
  /^active assets?\s+accounts?(?:\s*#\s*\d+)?\b[\s,:-]*/i,
  /^traditional inherited ira\b[\s,:-]*/i,
  /^brokerage(?:\s+account)?\b[\s,:-]*/i,
  /^(?:roth\s+|traditional\s+)?ira\b[\s,:-]*/i,
];

function squash(value) {
  return String(value || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ').trim();
}

function startsWithPhrase(text, phrase) {
  const head = text.slice(0, phrase.length);
  if (head.toLowerCase() !== phrase.toLowerCase()) return false;
  const next = text.charAt(phrase.length);
  return !next || /[\s,.:;/\-–—(]/.test(next);
}

export function houseAssetLeaf(raw) {
  const text = squash(raw);
  if (!text || !ARROW.test(text)) return text;
  const parts = text.split(/\s*[⇒➝→➔]\s*/).map((part) => part.trim()).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : text;
}

export function tickerFromHoldingName(asset) {
  const found = [...String(asset || '').matchAll(/\(([A-Z][A-Z0-9.]{0,8})\)/g)]
    .map((match) => canonicalTicker(match[1]))
    .filter(Boolean);
  return found.length ? found[found.length - 1] : null;
}

function onlyAccountLabel(text) {
  return /^(?:(?:roth|traditional|sep(?:arate)?|simple|inherited|solo)\s+)?(?:ira|401\s*(?:\(\s*k\s*\)|k)|403\s*(?:\(\s*b\s*\)|b)|457\s*(?:\(\s*b\s*\)|b)|brokerage(?:\s+account)?)(?:\s+#?\s*\d+)?$/i.test(squash(text));
}

function looksLikeSecurity(text) {
  const value = squash(text);
  if (!value || value.length < 3) return false;
  if (tickerFromHoldingName(value)) return true;
  if (/\b(?:common stock|ordinary shares|etf|fund|portfolio|index|cd|inc\.?|corp(?:oration)?|company|shares|bond|treasury|money market|checking|savings|adr|ads)\b/i.test(value)) {
    return true;
  }
  return value.split(' ').length >= 3 || value.length >= 14;
}

function issuerContinuation(custodian, rest) {
  if (!rest) return true;
  if (ISSUER_TAIL.test(rest)) return true;
  const firm = custodian.toLowerCase();
  if (firm.startsWith('fidelity') && /^(?:select|advisor|contra|freedom|zero|blue chip|puritan|otc|500|international index|mid cap|government|cash|series|limited term|total bond)\b/i.test(rest)) {
    return true;
  }
  if (firm.startsWith('vanguard') && /^(?:total|international|500|dividend|growth|value|small|mid|emerging|real estate|short|intermediate|long|target|ftse|tax|high|mega|extended|russell|information|consumer|health|financial|energy|s&p)/i.test(rest)) {
    return true;
  }
  if (firm.startsWith('tiaa') && /^(?:traditional|real estate|cref|lifecycle|retire)/i.test(rest)) return true;
  if (firm.startsWith('state farm') && /^(?:life|529|insurance|bank)/i.test(rest)) return true;
  if (firm.startsWith('schwab') && /^(?:corporation|intermediate|value|international|us|dividend|1000|total|money)/i.test(rest)) return true;
  return false;
}

function stripDashWrapper(text) {
  const match = text.match(DASH_WRAPPER);
  if (!match) return text;
  let rest = text.slice(match[0].length).trim();
  let changed = true;
  while (changed && rest) {
    changed = false;
    for (const bit of DASH_ACCOUNT_BITS) {
      const next = rest.replace(bit, '').trim();
      if (next !== rest) {
        rest = next;
        changed = true;
      }
    }
  }
  return looksLikeSecurity(rest) ? rest : text;
}

function stripCustodian(text) {
  for (const custodian of CUSTODIANS) {
    if (!startsWithPhrase(text, custodian)) continue;
    let rest = text.slice(custodian.length).replace(/^[\s,.:;\-–—]+/, '').trim();
    if (!rest || issuerContinuation(custodian, rest)) return text;
    if (onlyAccountLabel(rest) || /^\([A-Z][A-Z0-9.]{0,8}\)$/.test(rest)) return text;
    const nick = rest.match(ACCOUNT_NICKNAME);
    if (nick) rest = rest.slice(nick[0].length).trim();
    if (!rest || onlyAccountLabel(rest)) return text;
    if (looksLikeSecurity(rest) || ACCOUNT_LEAD.some((re) => re.test(rest)) || ACCOUNT_NICKNAME.test(rest)) {
      return rest;
    }
    // "Ascensus Trust BlackRock LifePath..." / "State Farm BlackRock..."
    if (/^[A-Z0-9]/.test(rest) && rest.split(' ').length >= 2) return rest;
  }
  return text;
}

function stripAccountLead(text) {
  for (const re of ACCOUNT_LEAD) {
    const match = text.match(re);
    if (!match) continue;
    const rest = text.slice(match[0].length).trim();
    if (looksLikeSecurity(rest)) return rest;
  }
  return text;
}

function stripPlanPrefix(text) {
  const match = text.match(/^(.{2,90}?)\b(?:401\s*(?:\(\s*k\s*\)|k)|403\s*(?:\(\s*b\s*\)|b))(?:\s+profit sharing(?:\s+plan)?)?\s+(.+)$/i);
  if (!match) return text;
  const rest = squash(match[2]);
  return looksLikeSecurity(rest) ? rest : text;
}

function stripOnce(text) {
  let next = stripDashWrapper(text);
  next = stripCustodian(next);
  next = stripAccountLead(next);
  next = stripPlanPrefix(next);
  return squash(next);
}

export function cleanHoldingName(raw) {
  let text = houseAssetLeaf(raw)
    .replace(/\s*\[[A-Z0-9]{2}\]\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return '';
  for (let i = 0; i < 6; i += 1) {
    const next = stripOnce(text);
    if (!next || next === text) break;
    text = next;
  }
  return text || houseAssetLeaf(raw) || squash(raw);
}

export function displayHoldingName(raw, ticker = null) {
  const cleaned = cleanHoldingName(raw);
  const symbol = canonicalTicker(ticker) || tickerFromHoldingName(cleaned);
  if (!symbol) return cleaned;
  const stripped = cleaned.replace(new RegExp(`\\s*\\(${symbol.replace('.', '\\.')}\\)\\s*$`, 'i'), '').trim();
  if (!stripped || /^\([^)]+\)$/.test(stripped)) return cleaned;
  return stripped;
}

export function formatHoldingLabel(ticker, name) {
  const symbol = canonicalTicker(ticker);
  const title = squash(name);
  if (symbol && title && title.toUpperCase() !== symbol) return `${symbol} · ${title}`;
  return symbol || title || 'Holding';
}

export function presentHoldingIdentity(row = {}) {
  const raw = row.asset || row.description || '';
  const ticker = canonicalTicker(row.ticker) || tickerFromHoldingName(raw) || tickerFromHoldingName(cleanHoldingName(raw));
  const name = displayHoldingName(raw, ticker);
  return {
    asset: name || cleanHoldingName(raw) || squash(raw) || 'Holding',
    ticker: ticker || null,
    label: formatHoldingLabel(ticker, name),
  };
}
