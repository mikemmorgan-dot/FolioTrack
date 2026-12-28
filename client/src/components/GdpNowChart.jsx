import { useMemo, useState } from 'react';
import { formatSaar, prettyDate } from '../gdpnowFormat.js';

function pathFrom(points, x, y, key) {
  let d = '';
  let started = false;
  points.forEach((p, i) => {
    if (p[key] == null) {
      started = false;
      return;
    }
    d += `${started ? 'L' : 'M'}${x(i, points.length).toFixed(1)},${y(p[key]).toFixed(1)}`;
    started = true;
  });
  return d;
}

export default function GdpNowChart({
  points = [],
  height = 190,
  label = 'GDPNow vs Actual Real GDP chart',
}) {
  const [active, setActive] = useState(null);
  const W = 340;
  const H = height;
  const padX = 6;
  const padTop = 10;
  const padBot = 18;

  const series = points.filter((p) => p && (p.gdpNow != null || p.bea != null));

  const geom = useMemo(() => {
    if (series.length < 2) return null;
    const allVals = [];
    for (const p of series) {
      if (p.gdpNow != null) allVals.push(p.gdpNow);
      if (p.bea != null) allVals.push(p.bea);
    }
    allVals.push(0);
    let min = Math.min(...allVals);
    let max = Math.max(...allVals);
    if (min === max) { min -= 1; max += 1; }
    const pad = (max - min) * 0.08;
    min -= pad;
    max += pad;
    const x = (i, n) => padX + (i / (n - 1)) * (W - padX * 2);
    const y = (v) => padTop + (1 - (v - min) / (max - min)) * (H - padTop - padBot);
    return {
      x,
      y,
      nowPath: pathFrom(series, x, y, 'gdpNow'),
      beaPath: pathFrom(series, x, y, 'bea'),
      zeroY: y(0),
    };
  }, [series, H]);

  if (!geom) return <div className="chart-empty">Not enough history yet to chart.</div>;

  const shown = active != null ? series[active] : series[series.length - 1];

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
        {shown.gdpNow != null && <strong>GDPNow {formatSaar(shown.gdpNow)}</strong>}
        {shown.bea != null && <span className="muted">BEA {formatSaar(shown.bea)}</span>}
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
        <line
          x1={padX}
          y1={geom.zeroY}
          x2={W - padX}
          y2={geom.zeroY}
          stroke="var(--text-3)"
          strokeDasharray="2 4"
          strokeWidth="1"
          opacity="0.7"
        />
        {geom.beaPath && (
          <path d={geom.beaPath} fill="none" stroke="#5aa7ff" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        )}
        {geom.nowPath && (
          <path d={geom.nowPath} fill="none" stroke="var(--green)" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
        )}
        {active != null && shown.gdpNow != null && (
          <circle cx={geom.x(active, series.length)} cy={geom.y(shown.gdpNow)} r="3.4" fill="var(--green)" />
        )}
      </svg>
    </div>
  );
}
