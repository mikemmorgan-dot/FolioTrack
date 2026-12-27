// Liquidity alert email copy. Uses the existing Resend sender.

import { escapeHtml, FOLIOTRACK_URL } from '../alerts/email.js';
import { TRIGGER_BIG_MOVE, TRIGGER_REGIME_SHIFT } from './alerts.js';

function oneLine(value) {
  return String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
}

function fmtB(n) {
  if (n == null || !Number.isFinite(Number(n))) return 'n/a';
  const v = Number(n);
  const sign = v > 0 ? '+' : '';
  return `${sign}${v.toFixed(1)}B`;
}

function fmtPct(n) {
  if (n == null || !Number.isFinite(Number(n))) return 'n/a';
  const v = Number(n);
  const sign = v > 0 ? '+' : '';
  return `${sign}${v.toFixed(2)}%`;
}

function fmtLevel(n) {
  if (n == null || !Number.isFinite(Number(n))) return 'n/a';
  const v = Number(n);
  if (Math.abs(v) >= 1000) return `$${(v / 1000).toFixed(2)}T`;
  return `$${v.toFixed(1)}B`;
}

function reasonText(reason) {
  if (reason === 'crossed_above_ma') return 'Net liquidity crossed above its 13-week moving average';
  if (reason === 'crossed_below_ma') return 'Net liquidity crossed below its 13-week moving average';
  if (reason === 'yoy_turned_positive') return 'Year over year net liquidity growth turned positive';
  if (reason === 'yoy_turned_negative') return 'Year over year net liquidity growth turned negative';
  return reason;
}

export function buildLiquidityAlertEmail(triggers, snapshot, { appUrl = FOLIOTRACK_URL } = {}) {
  const list = Array.isArray(triggers) ? triggers : [];
  const asOf = snapshot?.asOf || list[0]?.asOf || 'n/a';
  const net = snapshot?.net || {};
  const kinds = list.map((row) => row.type);
  const hasBig = kinds.includes(TRIGGER_BIG_MOVE);
  const hasRegime = kinds.includes(TRIGGER_REGIME_SHIFT);
  let subject = 'FolioTrack liquidity alert';
  if (hasBig && hasRegime) subject = `FolioTrack liquidity alert: big move and regime shift as of ${asOf}`;
  else if (hasBig) subject = `FolioTrack liquidity alert: big weekly move as of ${asOf}`;
  else if (hasRegime) subject = `FolioTrack liquidity alert: regime shift as of ${asOf}`;

  const lines = [
    'FolioTrack liquidity alert',
    '',
    `Fed Net Liquidity: ${fmtLevel(net.valueB)} as of ${asOf}`,
    `Regime: ${net.regime || 'n/a'}`,
    `1-week change: ${fmtB(net.weekChangeB)} (${fmtPct(net.weekChangePct)})`,
    `13-week average: ${fmtLevel(net.ma13B)}`,
    `Year over year: ${fmtPct(net.yoyPct)}`,
    '',
  ];

  for (const row of list) {
    if (row.type === TRIGGER_BIG_MOVE) {
      lines.push('Big weekly move');
      lines.push(`Weekly change: ${fmtB(row.changeB)} (${fmtPct(row.changePct)})`);
      lines.push(`Thresholds: ${Number(row.thresholdBillions).toFixed(1)}B or ${Number(row.thresholdPct).toFixed(1)}%`);
      lines.push('');
    }
    if (row.type === TRIGGER_REGIME_SHIFT) {
      lines.push('Regime shift');
      for (const reason of row.reasons || []) lines.push(reasonText(reason));
      lines.push('');
    }
  }

  const drivers = snapshot?.drivers?.sentences || [];
  if (drivers.length) {
    lines.push('Weekly drivers');
    for (const sentence of drivers) lines.push(sentence);
    lines.push('');
  }

  lines.push('Fed assets up adds liquidity. TGA up drains liquidity. Reverse repo up drains liquidity.');
  lines.push('');
  lines.push(appUrl);

  const text = lines.join('\n');
  const htmlItems = list.map((row) => {
    if (row.type === TRIGGER_BIG_MOVE) {
      return `<li>Big weekly move: ${escapeHtml(fmtB(row.changeB))} (${escapeHtml(fmtPct(row.changePct))})</li>`;
    }
    const reasons = (row.reasons || []).map(reasonText).join('; ');
    return `<li>Regime shift: ${escapeHtml(reasons)}</li>`;
  }).join('');
  const driverHtml = drivers.map((s) => `<li>${escapeHtml(s)}</li>`).join('');
  const html = `<!DOCTYPE html>
<html><body style="font-family:sans-serif;color:#111;line-height:1.45">
<h2 style="margin:0 0 12px">FolioTrack liquidity alert</h2>
<p style="margin:0 0 8px">Fed Net Liquidity: <strong>${escapeHtml(fmtLevel(net.valueB))}</strong> as of ${escapeHtml(asOf)}</p>
<ul>
<li>Regime: ${escapeHtml(net.regime || 'n/a')}</li>
<li>1-week change: ${escapeHtml(fmtB(net.weekChangeB))} (${escapeHtml(fmtPct(net.weekChangePct))})</li>
<li>13-week average: ${escapeHtml(fmtLevel(net.ma13B))}</li>
<li>Year over year: ${escapeHtml(fmtPct(net.yoyPct))}</li>
${htmlItems}
</ul>
${driverHtml ? `<p>Weekly drivers</p><ul>${driverHtml}</ul>` : ''}
<p>Fed assets up adds liquidity. TGA up drains liquidity. Reverse repo up drains liquidity.</p>
<p><a href="${escapeHtml(appUrl)}">Open FolioTrack</a></p>
</body></html>`;

  return { subject: oneLine(subject), text, html };
}
