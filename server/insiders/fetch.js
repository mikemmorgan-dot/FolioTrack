// Polite SEC EDGAR HTTP. Sequential callers should wait on the shared throttle.

import {
  SEC_ARCHIVES_BASE,
  SEC_MIN_INTERVAL_MS,
  SEC_SUBMISSIONS_BASE,
  SEC_TICKERS_URL,
  SEC_TIMEOUT_MS,
  SEC_USER_AGENT,
} from './config.js';
import { cikNumber, padCik, parseCompanyTickers } from './cik.js';
import { rawPrimaryDocument } from './parse.js';

let lastRequestAt = 0;
let chain = Promise.resolve();

export function resetSecThrottle() {
  lastRequestAt = 0;
  chain = Promise.resolve();
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function throttleSec(minIntervalMs = SEC_MIN_INTERVAL_MS) {
  const run = chain.then(async () => {
    const wait = Math.max(0, minIntervalMs - (Date.now() - lastRequestAt));
    if (wait) await sleep(wait);
    lastRequestAt = Date.now();
  });
  chain = run.catch(() => {});
  return run;
}

export function secHeaders(accept) {
  return {
    'User-Agent': SEC_USER_AGENT,
    Accept: accept || 'application/json, application/xml, text/xml, */*',
  };
}

export async function secGet(url, {
  fetchImpl = globalThis.fetch,
  timeoutMs = SEC_TIMEOUT_MS,
  accept,
  throttle = true,
  minIntervalMs = SEC_MIN_INTERVAL_MS,
} = {}) {
  if (throttle) await throttleSec(minIntervalMs);
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  let res;
  try {
    res = await fetchImpl(url, {
      headers: secHeaders(accept),
      signal: ctrl?.signal,
    });
  } catch (e) {
    const err = new Error(e?.name === 'AbortError' ? `SEC request timed out: ${url}` : (e?.message || `SEC request failed: ${url}`));
    err.cause = e;
    throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
  const text = typeof res?.text === 'function' ? await res.text() : '';
  if (!res?.ok) {
    const err = new Error(`SEC HTTP ${res?.status || 'error'} for ${url}`);
    err.status = res?.status;
    throw err;
  }
  return { text, status: res.status, url };
}

export async function fetchCompanyTickers(opts = {}) {
  const { text } = await secGet(SEC_TICKERS_URL, { ...opts, accept: 'application/json' });
  let payload;
  try {
    payload = JSON.parse(text);
  } catch {
    throw new Error('SEC company_tickers.json was not JSON');
  }
  return parseCompanyTickers(payload);
}

export function submissionsUrl(cik) {
  const padded = padCik(cik);
  if (!padded) throw new Error('CIK is required');
  return `${SEC_SUBMISSIONS_BASE}/CIK${padded}.json`;
}

export function form4XmlUrl(cik, accessionNumber, primaryDocument) {
  const cikNum = cikNumber(cik);
  const nodash = String(accessionNumber || '').replace(/-/g, '');
  const doc = rawPrimaryDocument(primaryDocument);
  if (!cikNum || !nodash || !doc) return null;
  return `${SEC_ARCHIVES_BASE}/${cikNum}/${nodash}/${doc}`;
}

export async function fetchSubmissions(cik, opts = {}) {
  const { text } = await secGet(submissionsUrl(cik), { ...opts, accept: 'application/json' });
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`SEC submissions for CIK ${padCik(cik)} were not JSON`);
  }
}

export function listRecentForm4s(submissions, { sinceDate } = {}) {
  const recent = submissions?.filings?.recent || {};
  const forms = recent.form || [];
  const out = [];
  for (let i = 0; i < forms.length; i += 1) {
    const form = String(forms[i] || '');
    if (form !== '4' && form !== '4/A') continue;
    const filingDate = String(recent.filingDate?.[i] || '').slice(0, 10);
    if (sinceDate && filingDate && filingDate < sinceDate) continue;
    const accessionNumber = recent.accessionNumber?.[i];
    const primaryDocument = recent.primaryDocument?.[i];
    if (!accessionNumber || !primaryDocument) continue;
    out.push({
      accessionNumber,
      filingDate,
      reportDate: String(recent.reportDate?.[i] || '').slice(0, 10) || null,
      form,
      primaryDocument,
    });
  }
  return out;
}

export async function fetchForm4Xml(cik, filing, opts = {}) {
  const url = form4XmlUrl(cik, filing.accessionNumber, filing.primaryDocument);
  if (!url) throw new Error(`Could not build Form 4 URL for ${filing.accessionNumber}`);
  const { text } = await secGet(url, { ...opts, accept: 'application/xml, text/xml, */*' });
  return { xml: text, url };
}
