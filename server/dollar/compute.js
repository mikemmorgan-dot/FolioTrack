// Compute Dollar Tracker levels, lookback changes, regime reads, and charts.

import { latestOnOrBefore } from '../liquidity/parse.js';
import {
  BROAD_DOLLAR_FALLBACK_2022_HIGH,
  DXY_FALLBACK_2022_HIGH,
} from './series.js';

export const WEEK_DAYS = 7;
export const FOUR_WEEK_DAYS = 28;
export const YEAR_DAYS = 365;
export const MA_FAST = 50;
export const MA_SLOW = 200;
export const HIGH_52W_DAYS = 365;

function round(n, digits = 3) {
  if (n == null || !Number.isFinite(n)) return null;
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

function pctChange(curr, prev) {
  if (curr == null || prev == null || !Number.isFinite(curr) || !Number.isFinite(prev) || prev === 0) {
    return null;
  }
  return ((curr - prev) / Math.abs(prev)) * 100;
}

export function latestPoint(points) {
  return Array.isArray(points) && points.length ? points[points.length - 1] : null;
}

export function pointOnOrBeforeDaysAgo(points, days) {
  const curr = latestPoint(points);
  if (!curr) return null;
  const targetMs = Date.parse(`${curr.date}T00:00:00Z`) - days * 86400000;
  if (!Number.isFinite(targetMs)) return null;
  const target = new Date(targetMs).toISOString().slice(0, 10);
  return latestOnOrBefore(points, target);
}

export function movingAverageAt(points, window, index = null) {
  const rows = Array.isArray(points) ? points : [];
  const i = index == null ? rows.length - 1 : index;
  if (i < window - 1 || i >= rows.length) return null;
  let sum = 0;
  for (let n = i - window + 1; n <= i; n += 1) sum += rows[n].value;
  return sum / window;
}

export function highSince(points, startDate) {
  const rows = Array.isArray(points) ? points : [];
  let best = null;
  for (const row of rows) {
    if (startDate && row.date < startDate) continue;
    if (!best || row.value > best.value) best = row;
  }
  return best;
}

export function highInYear(points, year) {
  return highSince(
    (points || []).filter((row) => String(row.date).startsWith(String(year))),
    null,
  );
}

export function trailingHigh(points, days = HIGH_52W_DAYS, { excludeLatest = false } = {}) {
  const rows = Array.isArray(points) ? points : [];
  const curr = latestPoint(rows);
  if (!curr) return null;
  const window = excludeLatest ? rows.slice(0, -1) : rows;
  if (!window.length) return null;
  const startMs = Date.parse(`${curr.date}T00:00:00Z`) - days * 86400000;
  const start = new Date(startMs).toISOString().slice(0, 10);
  return highSince(window, start);
}

function lookbackChange(points, days) {
  const curr = latestPoint(points);
  const prev = pointOnOrBeforeDaysAgo(points, days);
  if (!curr || !prev || prev.date === curr.date) {
    return { change: null, changePct: null, fromDate: prev?.date || null, fromValue: prev?.value ?? null };
  }
  return {
    change: curr.value - prev.value,
    changePct: pctChange(curr.value, prev.value),
    fromDate: prev.date,
    fromValue: prev.value,
  };
}

export function dollarRegime(card) {
  if (!card) return 'Mixed';
  const week = card.weekChangePct;
  const four = card.fourWeekChangePct;
  const yoy = card.yoyPct;
  if (four != null && four >= 0.4 && (yoy == null || yoy >= 0)) return 'Rising';
  if (week != null && week >= 1.0) return 'Rising';
  if (four != null && four <= -0.4 && (yoy == null || yoy <= 0)) return 'Falling';
  if (week != null && week <= -1.0) return 'Falling';
  return 'Range-bound';
}

export function goldRegime(card) {
  if (!card) return 'Mixed';
  if (card.belowMa200 && ((card.yoyPct != null && card.yoyPct < 0) || (card.drawdownPct != null && card.drawdownPct <= -15))) {
    return 'Bear market';
  }
  if (card.belowMa200) return 'Below 200-day';
  if (card.yoyPct != null && card.yoyPct <= -10) return 'Correcting';
  if (card.aboveMa200 && card.yoyPct != null && card.yoyPct > 0) return 'Bull market';
  return 'Mixed';
}

export function cadRegime(card) {
  if (!card) return 'Mixed';
  if (card.breakout52w) return 'CAD weak, 52-week high';
  if (card.fourWeekChangePct != null && card.fourWeekChangePct >= 0.6) return 'CAD weakening';
  if (card.fourWeekChangePct != null && card.fourWeekChangePct <= -0.6) return 'CAD firming';
  return 'Range-bound';
}

export function emRegime(card) {
  if (!card) return 'Mixed';
  if (card.fourWeekChange != null && card.fourWeekChange >= 0.25) return 'Spreads widening';
  if (card.yoyChange != null && card.yoyChange >= 0.40) return 'Spreads wider YoY';
  if (card.fourWeekChange != null && card.fourWeekChange <= -0.15) return 'Spreads tightening';
  return 'Contained';
}

export function milkshakeRead({ dollar, gold, usdcad, emSpread }) {
  const flags = [];
  if (dollar?.regime === 'Rising') flags.push('Dollar rising');
  if (gold?.regime === 'Bear market' || gold?.belowMa200) flags.push('Gold under its 200-day average');
  if (usdcad?.regime === 'CAD weakening' || usdcad?.regime === 'CAD weak, 52-week high') flags.push('CAD weakening');
  if (emSpread?.regime === 'Spreads widening' || emSpread?.regime === 'Spreads wider YoY') flags.push('EM spreads wider');
  let regime = 'Quiet';
  if (flags.length >= 3) regime = 'Milkshake watch';
  else if (dollar?.regime === 'Rising') regime = 'Dollar bid';
  else if (dollar?.regime === 'Falling') regime = 'Dollar offered';
  else if (flags.length) regime = 'Mixed';
  return {
    regime,
    flags,
    note: 'Heuristic watch of dollar strength, gold trend, CAD, and EM spreads. This is a regime read, not a forecast.',
  };
}

function seriesCard({
  id,
  label,
  seriesId,
  source,
  sourceNote,
  proxy,
  unit,
  digits,
  points,
  extra = {},
}) {
  const curr = latestPoint(points);
  const week = lookbackChange(points, WEEK_DAYS);
  const four = lookbackChange(points, FOUR_WEEK_DAYS);
  const year = lookbackChange(points, YEAR_DAYS);
  const ma50 = movingAverageAt(points, MA_FAST);
  const ma200 = movingAverageAt(points, MA_SLOW);
  const high52 = trailingHigh(points, HIGH_52W_DAYS);
  const priorHigh52 = trailingHigh(points, HIGH_52W_DAYS, { excludeLatest: true });
  const value = curr ? round(curr.value, digits) : null;
  return {
    id,
    label,
    seriesId,
    source: source || null,
    sourceNote: sourceNote || null,
    proxy: Boolean(proxy),
    unit,
    value,
    asOf: curr?.date || null,
    weekChange: round(week.change, digits),
    weekChangePct: round(week.changePct, 2),
    fourWeekChange: round(four.change, digits),
    fourWeekChangePct: round(four.changePct, 2),
    yoyChange: round(year.change, digits),
    yoyPct: round(year.changePct, 2),
    ma50: round(ma50, digits),
    ma200: round(ma200, digits),
    high52w: high52 ? round(high52.value, digits) : null,
    high52wDate: high52?.date || null,
    priorHigh52w: priorHigh52 ? round(priorHigh52.value, digits) : null,
    priorHigh52wDate: priorHigh52?.date || null,
    aboveMa200: value != null && ma200 != null ? value > ma200 : null,
    belowMa200: value != null && ma200 != null ? value < ma200 : null,
    breakout52w: value != null && priorHigh52 ? value > priorHigh52.value : null,
    atOrAbove52wHigh: value != null && high52 ? value >= high52.value - 1e-9 : null,
    ...extra,
  };
}

function chartPoints(points, digits) {
  return (points || []).map((row) => ({ date: row.date, value: round(row.value, digits) }));
}

export function buildSnapshot({ dollar, gold, usdcad, fred } = {}) {
  const dollarPoints = dollar?.points || [];
  const goldPoints = gold?.points || [];
  const cadPoints = usdcad?.points || [];
  const emPoints = fred?.BAMLEMCBPIOAS?.points || [];
  const emFxPoints = fred?.DTWEXEMEGS?.points || [];
  const y10Points = fred?.DGS10?.points || [];

  const high2022 = highInYear(dollarPoints, 2022);
  const fallbackHigh = dollar?.kind === 'broad' ? BROAD_DOLLAR_FALLBACK_2022_HIGH : DXY_FALLBACK_2022_HIGH;
  const dollarCard = seriesCard({
    id: 'dollar',
    label: dollar?.label || 'US Dollar Index',
    seriesId: dollar?.seriesId || null,
    source: dollar?.source || null,
    sourceNote: dollar?.sourceNote || null,
    proxy: dollar?.proxy,
    unit: 'index',
    digits: 3,
    points: dollarPoints,
    extra: {
      kind: dollar?.kind || null,
      high2022: high2022 ? round(high2022.value, 3) : fallbackHigh,
      high2022Date: high2022?.date || (dollar?.kind === 'broad' ? '2022-09-26' : '2022-09-27'),
      high2022Source: high2022 ? 'computed' : 'fallback',
    },
  });
  dollarCard.regime = dollarRegime(dollarCard);
  dollarCard.above2022High = dollarCard.value != null && dollarCard.high2022 != null
    ? dollarCard.value > dollarCard.high2022
    : null;

  const goldCard = seriesCard({
    id: 'gold',
    label: gold?.label || 'Gold',
    seriesId: gold?.seriesId || null,
    source: gold?.source || null,
    sourceNote: gold?.sourceNote || null,
    proxy: gold?.proxy,
    unit: 'usd',
    digits: 2,
    points: goldPoints,
  });
  goldCard.drawdownPct = goldCard.value != null && goldCard.high52w
    ? round(((goldCard.value - goldCard.high52w) / goldCard.high52w) * 100, 2)
    : null;
  goldCard.regime = goldRegime(goldCard);

  const cadCard = seriesCard({
    id: 'usdcad',
    label: usdcad?.label || 'USD/CAD',
    seriesId: usdcad?.seriesId || null,
    source: usdcad?.source || null,
    sourceNote: usdcad?.sourceNote || null,
    proxy: usdcad?.proxy,
    unit: 'cad_per_usd',
    digits: 4,
    points: cadPoints,
  });
  cadCard.regime = cadRegime(cadCard);

  const emCard = seriesCard({
    id: 'emSpread',
    label: 'EM corporate OAS',
    seriesId: 'BAMLEMCBPIOAS',
    source: 'FRED',
    sourceNote: 'ICE BofA Emerging Markets Corporate Plus option-adjusted spread, in percent. FRED currently publishes about three years of this series.',
    proxy: false,
    unit: 'percent',
    digits: 2,
    points: emPoints,
  });
  emCard.fourWeekChangeBps = emCard.fourWeekChange != null ? round(emCard.fourWeekChange * 100, 1) : null;
  emCard.weekChangeBps = emCard.weekChange != null ? round(emCard.weekChange * 100, 1) : null;
  emCard.yoyChangeBps = emCard.yoyChange != null ? round(emCard.yoyChange * 100, 1) : null;
  emCard.regime = emRegime(emCard);

  const emFxCard = seriesCard({
    id: 'emFx',
    label: 'EM dollar index',
    seriesId: 'DTWEXEMEGS',
    source: 'FRED',
    sourceNote: 'FRED DTWEXEMEGS. A rising index means EM currencies are weaker against the US dollar.',
    proxy: false,
    unit: 'index',
    digits: 3,
    points: emFxPoints,
  });
  emFxCard.regime = dollarRegime(emFxCard);

  const y10Card = seriesCard({
    id: 'us10y',
    label: 'US 10-year yield',
    seriesId: 'DGS10',
    source: 'FRED',
    sourceNote: 'FRED DGS10, constant maturity yield in percent.',
    proxy: false,
    unit: 'percent',
    digits: 2,
    points: y10Points,
  });
  y10Card.regime = y10Card.fourWeekChange != null && y10Card.fourWeekChange >= 0.15
    ? 'Yields rising'
    : y10Card.fourWeekChange != null && y10Card.fourWeekChange <= -0.15
      ? 'Yields falling'
      : 'Range-bound';

  const milkshake = milkshakeRead({
    dollar: dollarCard,
    gold: goldCard,
    usdcad: cadCard,
    emSpread: emCard,
  });

  const asOf = dollarCard.asOf || cadCard.asOf || goldCard.asOf || emCard.asOf || y10Card.asOf || null;

  return {
    asOf,
    milkshake,
    dollar: dollarCard,
    gold: goldCard,
    usdcad: cadCard,
    emSpread: emCard,
    emFx: emFxCard,
    us10y: y10Card,
    series: {
      dollar: chartPoints(dollarPoints, 3),
      gold: chartPoints(goldPoints, 2),
      usdcad: chartPoints(cadPoints, 4),
      emSpread: chartPoints(emPoints, 2),
      emFx: chartPoints(emFxPoints, 3),
      us10y: chartPoints(y10Points, 2),
    },
  };
}
