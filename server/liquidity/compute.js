// Align weekly WALCL Wednesdays with TGA and reverse repo, then compute
// Fed Net Liquidity, the 13-week moving average, YoY, regime, and drivers.
//
// netLiquidityB = (WALCL / 1000) - (WTREGEN / 1000) - RRPONTSYD
// Fed assets up adds liquidity. TGA up drains liquidity. RRP up drains liquidity.

import { latestOnOrBefore } from './parse.js';
import { toBillions } from './series.js';

export const MA_WEEKS = 13;
export const YOY_WEEKS = 52;
export const NEUTRAL_BAND = 0.001;

function pctChange(curr, prev) {
  if (curr == null || prev == null || !Number.isFinite(curr) || !Number.isFinite(prev) || prev === 0) {
    return null;
  }
  return ((curr - prev) / Math.abs(prev)) * 100;
}

function round(n, digits = 3) {
  if (n == null || !Number.isFinite(n)) return null;
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

export function movingAverage(values, window = MA_WEEKS) {
  const out = [];
  let sum = 0;
  for (let i = 0; i < values.length; i += 1) {
    sum += values[i];
    if (i >= window) sum -= values[i - window];
    out.push(i >= window - 1 ? sum / window : null);
  }
  return out;
}

export function regimeFor(netB, ma13B) {
  if (netB == null || ma13B == null || !Number.isFinite(netB) || !Number.isFinite(ma13B) || ma13B === 0) {
    return 'Neutral';
  }
  const gap = (netB - ma13B) / Math.abs(ma13B);
  if (Math.abs(gap) <= NEUTRAL_BAND) return 'Neutral';
  return netB > ma13B ? 'Expanding' : 'Contracting';
}

export function alignWeekly({ walcl = [], tga = [], rrp = [] } = {}) {
  const weekly = [];
  for (const row of walcl) {
    const tgaRow = latestOnOrBefore(tga, row.date);
    const rrpRow = latestOnOrBefore(rrp, row.date);
    if (!tgaRow || !rrpRow) continue;
    const walclB = toBillions(row.value, 'millions');
    const tgaB = toBillions(tgaRow.value, 'millions');
    const rrpB = toBillions(rrpRow.value, 'billions');
    if (walclB == null || tgaB == null || rrpB == null) continue;
    weekly.push({
      date: row.date,
      walclB,
      tgaB,
      rrpB,
      netB: walclB - tgaB - rrpB,
      tgaDate: tgaRow.date,
      rrpDate: rrpRow.date,
    });
  }
  const nets = weekly.map((row) => row.netB);
  const mas = movingAverage(nets, MA_WEEKS);
  return weekly.map((row, i) => {
    const yoyPrev = i >= YOY_WEEKS ? weekly[i - YOY_WEEKS] : null;
    return {
      ...row,
      ma13B: mas[i],
      yoyPct: yoyPrev ? pctChange(row.netB, yoyPrev.netB) : null,
    };
  });
}

function changeVs(curr, prev, field) {
  if (!curr || !prev) return { changeB: null, changePct: null };
  const changeB = curr[field] - prev[field];
  return { changeB, changePct: pctChange(curr[field], prev[field]) };
}

function latestPoint(points) {
  return Array.isArray(points) && points.length ? points[points.length - 1] : null;
}

function priorPoint(points, steps = 1) {
  if (!Array.isArray(points) || points.length <= steps) return null;
  return points[points.length - 1 - steps];
}

function componentFromWeekly(weekly, field, dateField, label, seriesId) {
  const curr = latestPoint(weekly);
  const prev = priorPoint(weekly, 1);
  if (!curr) {
    return {
      seriesId,
      label,
      valueB: null,
      asOf: null,
      changeB: null,
      changePct: null,
    };
  }
  const chg = changeVs(curr, prev, field);
  return {
    seriesId,
    label,
    valueB: round(curr[field]),
    asOf: dateField ? curr[dateField] : curr.date,
    changeB: round(chg.changeB),
    changePct: round(chg.changePct, 2),
  };
}

function m2Summary(points) {
  const curr = latestPoint(points);
  const prev = priorPoint(points, 1);
  const yearAgo = priorPoint(points, 12);
  if (!curr) {
    return {
      seriesId: 'M2SL',
      label: 'M2',
      valueB: null,
      valueT: null,
      asOf: null,
      momChangeB: null,
      momChangePct: null,
      yoyPct: null,
    };
  }
  const valueB = toBillions(curr.value, 'billions');
  const mom = prev ? valueB - toBillions(prev.value, 'billions') : null;
  return {
    seriesId: 'M2SL',
    label: 'M2',
    valueB: round(valueB),
    valueT: round(valueB / 1000, 3),
    asOf: curr.date,
    momChangeB: round(mom),
    momChangePct: prev ? round(pctChange(valueB, toBillions(prev.value, 'billions')), 2) : null,
    yoyPct: yearAgo ? round(pctChange(valueB, toBillions(yearAgo.value, 'billions')), 2) : null,
  };
}

function driverSentence(name, changeB, { upAdds }) {
  if (changeB == null || !Number.isFinite(changeB)) {
    return `${name} change is unavailable for this week.`;
  }
  const abs = Math.abs(changeB);
  const amount = `$${abs.toFixed(1)}B`;
  if (Math.abs(changeB) < 0.05) {
    return `${name} was little changed (${amount}).`;
  }
  const rose = changeB > 0;
  const added = upAdds ? rose : !rose;
  const verb = rose ? 'rose' : 'fell';
  const effect = added ? 'added liquidity' : 'drained liquidity';
  return `${name} ${verb} ${amount}, which ${effect}.`;
}

export function weeklyDrivers(weekly) {
  const curr = latestPoint(weekly);
  const prev = priorPoint(weekly, 1);
  if (!curr || !prev) {
    return {
      asOf: curr?.date || null,
      netChangeB: null,
      sentences: ['Not enough weekly history to explain the latest move.'],
      parts: [],
    };
  }
  const dAssets = curr.walclB - prev.walclB;
  const dTga = curr.tgaB - prev.tgaB;
  const dRrp = curr.rrpB - prev.rrpB;
  const impactAssets = dAssets;
  const impactTga = -dTga;
  const impactRrp = -dRrp;
  const netChangeB = curr.netB - prev.netB;
  const netVerb = netChangeB > 0.05 ? 'rose' : netChangeB < -0.05 ? 'fell' : 'was little changed';
  const netLine = netVerb === 'was little changed'
    ? `Net liquidity was little changed this week (${netChangeB >= 0 ? '+' : ''}${netChangeB.toFixed(1)}B).`
    : `Net liquidity ${netVerb} $${Math.abs(netChangeB).toFixed(1)}B this week.`;

  return {
    asOf: curr.date,
    netChangeB: round(netChangeB),
    sentences: [
      driverSentence('Fed assets', dAssets, { upAdds: true }),
      driverSentence('The Treasury General Account', dTga, { upAdds: false }),
      driverSentence('Overnight reverse repo', dRrp, { upAdds: false }),
      netLine,
    ],
    parts: [
      {
        id: 'walcl',
        label: 'Fed assets',
        changeB: round(dAssets),
        impactB: round(impactAssets),
        convention: 'Fed assets up adds liquidity',
      },
      {
        id: 'tga',
        label: 'TGA',
        changeB: round(dTga),
        impactB: round(impactTga),
        convention: 'TGA up drains liquidity',
      },
      {
        id: 'rrp',
        label: 'Reverse repo',
        changeB: round(dRrp),
        impactB: round(impactRrp),
        convention: 'RRP up drains liquidity',
      },
    ],
  };
}

export function seriesForChart(points, unit) {
  return (points || []).map((row) => ({
    date: row.date,
    value: round(toBillions(row.value, unit)),
  })).filter((row) => row.value != null);
}

export function buildSnapshot(seriesMap = {}) {
  const walcl = seriesMap.WALCL?.points || [];
  const tga = seriesMap.WTREGEN?.points || [];
  const rrp = seriesMap.RRPONTSYD?.points || [];
  const m2 = seriesMap.M2SL?.points || [];
  const weekly = alignWeekly({ walcl, tga, rrp });
  const curr = latestPoint(weekly);
  const prev1 = priorPoint(weekly, 1);
  const prev4 = priorPoint(weekly, 4);
  const week = changeVs(curr, prev1, 'netB');
  const four = changeVs(curr, prev4, 'netB');
  const rrpLatest = latestPoint(rrp);
  const rrpPrev = priorPoint(rrp, 1);

  const net = curr ? {
    valueB: round(curr.netB),
    valueT: round(curr.netB / 1000, 3),
    asOf: curr.date,
    weekChangeB: round(week.changeB),
    weekChangePct: round(week.changePct, 2),
    fourWeekChangeB: round(four.changeB),
    fourWeekChangePct: round(four.changePct, 2),
    yoyPct: round(curr.yoyPct, 2),
    ma13B: round(curr.ma13B),
    regime: regimeFor(curr.netB, curr.ma13B),
  } : null;

  return {
    asOf: curr?.date || null,
    weekly,
    net,
    drivers: weeklyDrivers(weekly),
    components: {
      walcl: componentFromWeekly(weekly, 'walclB', 'date', 'Fed Assets', 'WALCL'),
      tga: componentFromWeekly(weekly, 'tgaB', 'tgaDate', 'TGA', 'WTREGEN'),
      rrp: rrpLatest ? {
        seriesId: 'RRPONTSYD',
        label: 'Reverse Repo',
        valueB: round(toBillions(rrpLatest.value, 'billions')),
        asOf: rrpLatest.date,
        changeB: rrpPrev ? round(toBillions(rrpLatest.value, 'billions') - toBillions(rrpPrev.value, 'billions')) : null,
        changePct: rrpPrev ? round(pctChange(rrpLatest.value, rrpPrev.value), 2) : null,
      } : {
        seriesId: 'RRPONTSYD',
        label: 'Reverse Repo',
        valueB: null,
        asOf: null,
        changeB: null,
        changePct: null,
      },
      m2: m2Summary(m2),
    },
    series: {
      net: weekly.map((row) => ({ date: row.date, value: round(row.netB), ma13: round(row.ma13B) })),
      walcl: weekly.map((row) => ({ date: row.date, value: round(row.walclB) })),
      tga: weekly.map((row) => ({ date: row.date, value: round(row.tgaB) })),
      rrp: seriesForChart(rrp, 'billions'),
      m2: seriesForChart(m2, 'billions'),
    },
  };
}
