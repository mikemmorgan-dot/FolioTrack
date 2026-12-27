import { useMemo, useState } from 'react';
import { formatBillions, prettyDate } from '../liquidityFormat.js';

export default function LiquidityChart({
  points = [],
  overlay = [],
  height = 180,
  label = 'Liquidity chart',
  color = 'var(--green)',
}) {
  const [active, setActive] = useState(null);
  const W = 340;
  const H = height;
  const padX = 6;
  const padTop = 10;
  const padBot = 18;

  const series = points.filter((p) => p && p.value != null);
  const overlayPts = overlay.filter((p) => p && p.value != null);

  const geom = useMemo(() => {
    if (series.length < 2) return null;
    const allVals = [...series.map((p) => p.value), ...overlayPts.map((p) => p.value)];
    let min = Math.min(...allVals);
    let max = Math.max(...allVals);
    if (min === max) { min -= 1; max += 1; }
    const pad = (max - min) * 0.08;
    min -= pad;
    max += pad;
    const x = (i, n) => padX + (i / (n - 1)) * (W - padX * 2);
    const y = (v) => padTop + (1 - (v - min) / (max - min)) * (H - padTop - padBot);
    const path = (arr) => arr.map((p, i) => `${i ? 'L' : 'M'}${x(i, arr.length).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
    const overlayByDate = new Map(overlayPts.map((p) => [p.date, p.value]));
    const alignedOverlay = series
      .map((p, i) => (overlayByDate.has(p.date) ? { i, value: overlayByDate.get(p.date) } : null))
      .filter(Boolean);
    const overlayPath = alignedOverlay
      .map((p, n) => `${n ? 'L' : 'M'}${x(p.i, series.length).toFixed(1)},${y(p.value).toFixed(1)}`)
      .join(' ');
    return { x, y, path, overlayPath, alignedOverlay, min, max };
  }, [series, overlayPts, H]);

  if (!geom) return <div className="chart-empty">Not enough history yet to chart.</div>;

  const shown = active != null ? series[active] : series[series.length - 1];
  const overlayShown = overlayPts.find((p) => p.date === shown.date);

  function pick(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    const clientX = event.touches?.[0]?.clientX ?? event.clientX;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const idx = Math.round(ratio * (series.length - 1));
    setActive(idx);
  }

  return (
    <div className="liq-chart">
      <div className="liq-chart-readout">
        <span>{prettyDate(shown.date)}</span>
        <strong>{formatBillions(shown.value)}</strong>
        {overlayShown && <span className="muted">13w avg {formatBillions(overlayShown.value)}</span>}
      </div>
      <svg
        className="linechart"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={label}
        onPointerDown={pick}
        onPointerMove={(e) => { if (e.buttons) pick(e); }}
        onPointerLeave={() => setActive(null)}
      >
        {geom.alignedOverlay.length >= 2 && (
          <path d={geom.overlayPath} fill="none" stroke="var(--text-2)" strokeWidth="1.6" opacity="0.55" strokeLinejoin="round" />
        )}
        <path d={geom.path(series)} fill="none" stroke={color} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
        {active != null && (
          <circle cx={geom.x(active, series.length)} cy={geom.y(series[active].value)} r="3.4" fill={color} />
        )}
      </svg>
    </div>
  );
}
