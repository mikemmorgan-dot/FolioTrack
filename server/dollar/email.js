// Dollar Tracker alert email copy. Uses the existing Resend sender.

import { escapeHtml, FOLIOTRACK_URL } from '../alerts/email.js';
import {
  TRIGGER_DXY_HIGH,
  TRIGGER_EM_STRESS,
  TRIGGER_GOLD_BREAKDOWN,
  TRIGGER_USDCAD_BREAKOUT,
  TRIGGER_WEEKLY_MOVE,
} from './alerts.js';

function oneLine(value) {
  return String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
}

function fmt(n, digits = 2) {
  if (n == null || !Number.isFinite(Number(n))) return 'n/a';
  return Number(n).toFixed(digits);
}

function fmtPct(n) {
  if (n == null || !Number.isFinite(Number(n))) return 'n/a';
  const v = Number(n);
  const sign = v > 0 ? '+' : '';
  return `${sign}${v.toFixed(2)}%`;
}

function triggerTitle(type) {
  if (type === TRIGGER_DXY_HIGH) return 'Dollar index close above its 2022 high';
  if (type === TRIGGER_WEEKLY_MOVE) return 'Big weekly dollar move';
  if (type === TRIGGER_USDCAD_BREAKOUT) return 'USD/CAD close above its trailing 52-week high';
  if (type === TRIGGER_EM_STRESS) return 'EM corporate spreads widened sharply';
  if (type === TRIGGER_GOLD_BREAKDOWN) return 'Gold breakdown';
  return type;
}

function triggerLines(row) {
  if (row.type === TRIGGER_DXY_HIGH) {
    return [
      `${row.label || 'Dollar index'} (${row.seriesId || 'n/a'}): ${fmt(row.value, 3)}`,
      `Threshold: ${fmt(row.threshold, 3)} (2022 high${row.high2022Date ? ` on ${row.high2022Date}` : ''})`,
    ];
  }
  if (row.type === TRIGGER_WEEKLY_MOVE) {
    return [
      `${row.label || 'Dollar index'} weekly change: ${fmtPct(row.weekChangePct)}`,
      `Threshold: ${fmt(row.thresholdPct, 2)}%`,
    ];
  }
  if (row.type === TRIGGER_USDCAD_BREAKOUT) {
    return [
      `USD/CAD: ${fmt(row.value, 4)}`,
      `Prior 52-week high: ${fmt(row.priorHigh52w, 4)}${row.priorHigh52wDate ? ` on ${row.priorHigh52wDate}` : ''}`,
    ];
  }
  if (row.type === TRIGGER_EM_STRESS) {
    return [
      `EM corporate OAS: ${fmt(row.value, 2)}%`,
      `4-week widening: ${fmt(row.fourWeekChangeBps, 1)} bp`,
      `Threshold: ${fmt(row.thresholdBps, 1)} bp`,
    ];
  }
  const reasons = [];
  if ((row.reasons || []).includes('below_ma200')) reasons.push(`below 200-day average ${fmt(row.ma200, 2)}`);
  if ((row.reasons || []).includes('drawdown')) {
    reasons.push(`drawdown ${fmtPct(row.drawdownPct)} from 52-week high ${fmt(row.high52w, 2)}`);
  }
  return [
    `${row.label || 'Gold'}: ${fmt(row.value, 2)}`,
    reasons.join('; ') || 'Gold breakdown',
    `Drawdown threshold: ${fmt(row.thresholdPct, 1)}%`,
  ];
}

export function buildDollarAlertEmail(triggers, snapshot, { appUrl = FOLIOTRACK_URL } = {}) {
  const list = Array.isArray(triggers) ? triggers : [];
  const asOf = snapshot?.asOf || list[0]?.asOf || 'n/a';
  const dollar = snapshot?.dollar || {};
  const titles = list.map((row) => triggerTitle(row.type));
  const subject = titles.length === 1
    ? `FolioTrack dollar alert: ${titles[0]} as of ${asOf}`
    : `FolioTrack dollar alert: ${titles.length} triggers as of ${asOf}`;

  const lines = [
    'FolioTrack dollar milkshake alert',
    '',
    `${dollar.label || 'Dollar index'}: ${fmt(dollar.value, 3)} as of ${dollar.asOf || asOf}`,
    `Series: ${dollar.seriesId || 'n/a'} (${dollar.source || 'n/a'})`,
    `Regime: ${dollar.regime || 'n/a'}`,
    `Watch: ${snapshot?.milkshake?.regime || 'n/a'}`,
    `1-week change: ${fmtPct(dollar.weekChangePct)}`,
    `4-week change: ${fmtPct(dollar.fourWeekChangePct)}`,
    `Year over year: ${fmtPct(dollar.yoyPct)}`,
    '',
  ];

  for (const row of list) {
    lines.push(triggerTitle(row.type));
    for (const line of triggerLines(row)) lines.push(line);
    lines.push(`As of: ${row.asOf || asOf}`);
    lines.push('');
  }

  if (dollar.sourceNote) {
    lines.push(dollar.sourceNote);
    lines.push('');
  }
  lines.push('This is a watch alert, not a forecast.');
  lines.push('');
  lines.push(appUrl);

  const htmlItems = list.map((row) => {
    const detail = triggerLines(row).map((line) => escapeHtml(line)).join('; ');
    return `<li><strong>${escapeHtml(triggerTitle(row.type))}</strong>: ${detail}</li>`;
  }).join('');

  const html = `<!DOCTYPE html>
<html><body style="font-family:sans-serif;color:#111;line-height:1.45">
<h2 style="margin:0 0 12px">FolioTrack dollar milkshake alert</h2>
<p style="margin:0 0 8px">${escapeHtml(dollar.label || 'Dollar index')}: <strong>${escapeHtml(fmt(dollar.value, 3))}</strong> as of ${escapeHtml(dollar.asOf || asOf)}</p>
<ul>
<li>Series: ${escapeHtml(dollar.seriesId || 'n/a')} (${escapeHtml(dollar.source || 'n/a')})</li>
<li>Regime: ${escapeHtml(dollar.regime || 'n/a')}</li>
<li>Watch: ${escapeHtml(snapshot?.milkshake?.regime || 'n/a')}</li>
<li>1-week change: ${escapeHtml(fmtPct(dollar.weekChangePct))}</li>
<li>4-week change: ${escapeHtml(fmtPct(dollar.fourWeekChangePct))}</li>
<li>Year over year: ${escapeHtml(fmtPct(dollar.yoyPct))}</li>
${htmlItems}
</ul>
${dollar.sourceNote ? `<p>${escapeHtml(dollar.sourceNote)}</p>` : ''}
<p>This is a watch alert, not a forecast.</p>
<p><a href="${escapeHtml(appUrl)}">Open FolioTrack</a></p>
</body></html>`;

  return { subject: oneLine(subject), text: lines.join('\n'), html };
}
