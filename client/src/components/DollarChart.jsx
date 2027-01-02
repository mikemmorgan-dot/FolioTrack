import { useMemo, useState } from 'react';
import { prettyDate } from '../dollarFormat.js';

export default function DollarChart({
  points = [],
  overlay = [],
  refLine = null,
  refLabel = '2022 high',
  height = 180,
  label = 'Dollar chart',
  color = 'var(--green)',
  formatValue = (n) => String(n),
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
    if (refLine != null && Number.isFinite(refLine)) allVals.push(refLine);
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
  }, [series, overlayPts, refLine, H]);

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
        <strong>{formatValue(shown.value)}</strong>
        {overlayShown && <span className="muted">200-day {formatValue(overlayShown.value)}</span>}
        {refLine != null && <span className="muted">{refLabel} {formatValue(refLine)}</span>}
      </div>
      <svg
        className="linechart dollar-linechart"
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        role="img"
        aria-label={label}
        onPointerDown={pick}
        onPointerMove={(e) => { if (e.buttons) pick(e); }}
        onPointerLeave={() => setActive(null)}
      >
        {refLine != null && Number.isFinite(refLine) && (
          <line
            x1={padX}
            x2={W - padX}
            y1={geom.y(refLine)}
            y2={geom.y(refLine)}
            stroke="#E5A84B"
            strokeWidth="1.4"
            strokeDasharray="4 3"
            vectorEffect="non-scaling-stroke"
          />
        )}
        {geom.alignedOverlay.length >= 2 && (
          <path d={geom.overlayPath} fill="none" stroke="var(--text-2)" strokeWidth="1.6" opacity="0.55" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
        )}
        <path d={geom.path(series)} fill="none" stroke={color} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
        {active != null && (
          <circle cx={geom.x(active, series.length)} cy={geom.y(series[active].value)} r="3.4" fill={color} />
        )}
      </svg>
    </div>
  );
}
