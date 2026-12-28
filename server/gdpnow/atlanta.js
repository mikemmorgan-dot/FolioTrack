// Parse the Atlanta Fed GDPNow HTML page. The live page embeds Highcharts
// arrays for the current quarter path and subcomponent contributions, plus
// the next scheduled update date. Blue Chip consensus is proprietary and is
// not published as a machine-readable series.

import { parseUsDate, quarterFromDate, round } from './parse.js';

const ARRAY_NAMES = [
  'forecastDates',
  'forecastQuarters',
  'pce',
  'bfi',
  'resid',
  'invent',
  'net_exp',
  'govt',
  'gdpForecast',
  'dataReleases',
];

function extractJsArray(html, name) {
  const re = new RegExp(`var\\s+${name}\\s*=\\s*`);
  const match = re.exec(html);
  if (!match) return null;
  const start = match.index + match[0].length;
  if (html[start] !== '[') return null;
  let depth = 0;
  let inStr = false;
  let esc = false;
  let quote = null;
  for (let i = start; i < html.length; i += 1) {
    const ch = html[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === quote) inStr = false;
      continue;
    }
    if (ch === '"' || ch === "'") {
      inStr = true;
      quote = ch;
      continue;
    }
    if (ch === '[') depth += 1;
    else if (ch === ']') {
      depth -= 1;
      if (depth === 0) {
        const raw = html.slice(start, i + 1);
        try {
          return JSON.parse(raw);
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

function firstMatch(html, re) {
  const match = re.exec(html);
  return match ? String(match[1] || '').trim() : null;
}

function num(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function parseAtlantaFedHtml(html) {
  const text = String(html || '');
  if (/captcha|access denied|bot check|please enable javascript/i.test(text.slice(0, 4000))
    && !/var\s+forecastDates\s*=/.test(text)) {
    throw new Error('Atlanta Fed GDPNow page was blocked');
  }
  if (!text || text.length < 200) {
    throw new Error('Atlanta Fed GDPNow page was empty');
  }

  const arrays = {};
  for (const name of ARRAY_NAMES) {
    arrays[name] = extractJsArray(text, name);
  }
  const lengths = ARRAY_NAMES.map((name) => (Array.isArray(arrays[name]) ? arrays[name].length : -1));
  const usable = lengths.every((n) => n > 0) && lengths.every((n) => n === lengths[0]);

  const headlinePct = num(firstMatch(text, /class="data-value">\s*([+-]?\d+(?:\.\d+)?)\s*%/i));
  const quarterText = firstMatch(text, /GDPNow Estimate for\s+(\d{4}:Q[1-4])/i)
    || firstMatch(text, /estimate for\s+(\d{4}:Q[1-4])/i);
  const updatedRaw = firstMatch(text, /Updated:<\/strong>\s*([^<]+)/i)
    || firstMatch(text, /Updated:\s*([^<\n]+)/i);
  const nextRaw = firstMatch(text, /Next update:<\/strong>\s*([^<]+)/i)
    || firstMatch(text, /Next update:\s*([^<\n]+)/i);

  const updatedAt = parseUsDate(updatedRaw);
  const nextUpdate = parseUsDate(nextRaw);

  let evolution = [];
  let contributions = null;
  let currentQuarter = null;
  let latest = null;
  let previous = null;

  if (usable) {
    const currentEnd = String(arrays.forecastQuarters[0] || '');
    const currentEndIso = parseUsDate(currentEnd);
    currentQuarter = currentEndIso ? quarterFromDate(currentEndIso) : null;
    for (let i = 0; i < arrays.forecastDates.length; i += 1) {
      if (String(arrays.forecastQuarters[i]) !== currentEnd) continue;
      const date = parseUsDate(arrays.forecastDates[i]);
      const gdp = num(arrays.gdpForecast[i]);
      if (!date || gdp == null) continue;
      const pce = num(arrays.pce[i]);
      const bfi = num(arrays.bfi[i]);
      const resid = num(arrays.resid[i]);
      const invent = num(arrays.invent[i]);
      const netExports = num(arrays.net_exp[i]);
      const government = num(arrays.govt[i]);
      const investment = (bfi != null && resid != null) ? round(bfi + resid, 4) : null;
      evolution.push({
        date,
        gdpNow: round(gdp, 4),
        release: String(arrays.dataReleases[i] || '').replace(/\s+/g, ' ').trim() || null,
        contributions: {
          pce: round(pce, 4),
          investment,
          government: round(government, 4),
          netExports: round(netExports, 4),
          inventories: round(invent, 4),
          businessFixedInvestment: round(bfi, 4),
          residential: round(resid, 4),
        },
      });
    }
    evolution.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    latest = evolution[evolution.length - 1] || null;
    previous = evolution.length >= 2 ? evolution[evolution.length - 2] : null;
    if (latest?.contributions) {
      contributions = {
        asOf: latest.date,
        quarter: currentQuarter?.label || null,
        parts: [
          { id: 'pce', label: 'PCE', value: latest.contributions.pce },
          { id: 'investment', label: 'Investment', value: latest.contributions.investment },
          { id: 'government', label: 'Government', value: latest.contributions.government },
          { id: 'netExports', label: 'Net Exports', value: latest.contributions.netExports },
          { id: 'inventories', label: 'Inventories', value: latest.contributions.inventories },
        ],
      };
    }
  }

  if (!usable && headlinePct == null && !nextUpdate) {
    throw new Error('Atlanta Fed GDPNow page did not contain a parseable forecast');
  }

  return {
    source: 'atlanta-fed-html',
    headlinePct,
    quarterCode: quarterText,
    quarter: currentQuarter,
    updatedAt,
    nextUpdate,
    nextUpdateLabel: nextRaw || null,
    updatedLabel: updatedRaw || null,
    evolution,
    latest,
    previous,
    contributions,
    blueChip: {
      available: false,
      note: 'Blue Chip consensus is proprietary and is not published as a machine-readable series on the Atlanta Fed page.',
    },
    arraysParsed: usable,
  };
}
