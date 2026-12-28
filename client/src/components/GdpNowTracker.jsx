import { useEffect, useState } from 'react';
import { api } from '../api.js';
import GdpNowChart from './GdpNowChart.jsx';
import {
  TIMEFRAMES,
  alignChartSeries,
  filterSeries,
  formatPp,
  formatSaar,
  prettyDate,
  regimeClass,
  signClass,
} from '../gdpnowFormat.js';

function Metric({ label, value, tone }) {
  return (
    <div>
      <span className="ptr-stat-n">{value}</span>
      <span className={tone || ''}>{label}</span>
    </div>
  );
}

export default function GdpNowTracker({ onClose }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [timeframe, setTimeframe] = useState('3Y');

  function load() {
    setLoading(true);
    setErr(null);
    return api.gdpnow()
      .then(setData)
      .catch((e) => setErr(e.message))
      .finally(() => setLoading(false));
  }

  useEffect(() => { load(); }, []);

  async function refresh() {
    if (refreshing) return;
    setRefreshing(true);
    setErr(null);
    try {
      setData(await api.refreshGdpNow());
    } catch (e) {
      setErr(e.message);
    } finally {
      setRefreshing(false);
    }
  }

  const current = data?.current;
  const asOf = data?.asOf;
  const nowSeries = filterSeries(data?.series?.gdpNow, timeframe, current?.quarterDate || asOf);
  const beaSeries = filterSeries(data?.series?.bea, timeframe, current?.quarterDate || asOf);
  const chartPoints = alignChartSeries(nowSeries, beaSeries);
  const recent = [...(data?.quarters || [])].slice(-8).reverse();
  const contribParts = data?.contributions?.parts || [];
  const evolution = [...(data?.evolution || [])].slice(-8).reverse();

  return (
    <div className="editor">
      <header className="editor-bar">
        <button type="button" className="ed-cancel" onClick={onClose}>Done</button>
        <span className="ed-title">GDPNow Tracker</span>
        <button type="button" className="ed-save" disabled={refreshing} onClick={refresh}>
          {refreshing ? '...' : 'Refresh'}
        </button>
      </header>
      <div className="editor-body">
        {err && <div className="banner">{err}</div>}
        {loading && !data && <p className="ed-hint">Loading GDPNow...</p>}
        {data && (
          <>
            <p className="ed-hint">
              Atlanta Fed GDPNow is a running estimate of real GDP growth for the current quarter, in seasonally adjusted annualized percent.
              As of {prettyDate(asOf)}.
              {data.fetchedAt ? ` Cached ${prettyDate(String(data.fetchedAt).slice(0, 10))}.` : ''}
            </p>
            <p className="ed-hint">{data.sourceNote}</p>
            {data.stale && data.staleNote && (
              <div className="data-warn" role="status"><span>{data.staleNote}</span></div>
            )}

            <article className="nav-card liq-hero">
              <div className="nav-card-top">
                <div>
                  <div className="liq-kicker">{current?.quarter || 'Current quarter'} GDPNow</div>
                  <div className="liq-hero-value">{formatSaar(current?.value)}</div>
                  <div className="nav-models">Real GDP growth, SAAR</div>
                </div>
                <span className={`pill ${regimeClass(current?.regime)}`}>
                  {current?.regime || 'n/a'}
                </span>
              </div>
              <div className="ptr-stats liq-stats">
                <Metric
                  label={current?.changeLabel || 'Change'}
                  value={formatPp(current?.change)}
                  tone={signClass(current?.change)}
                />
                <Metric
                  label={data.bea ? `${data.bea.quarter} BEA actual` : 'Latest BEA actual'}
                  value={data.bea ? `${data.bea.quarter}: ${formatSaar(data.bea.value)}` : 'n/a'}
                  tone={signClass(data.bea?.value)}
                />
                <Metric
                  label="Next update"
                  value={data.nextUpdate ? prettyDate(data.nextUpdate) : 'n/a'}
                />
              </div>
              <p className="nav-meta">
                As of {prettyDate(asOf)}
                {data.fetchedAt ? `. Cached ${prettyDate(String(data.fetchedAt).slice(0, 10))}` : ''}
              </p>
            </article>

            <div className="ed-section">Subcomponent drivers</div>
            {contribParts.length > 0 ? (
              <>
                <p className="ptr-note">
                  Latest Atlanta Fed contributions to {data.contributions.quarter || current?.quarter} GDPNow, in percentage points.
                  Investment is fixed investment. Inventories are shown separately.
                </p>
                <div className="nav-list">
                  {contribParts.map((part) => (
                    <article key={part.id} className="nav-card">
                      <div className="nav-card-top">
                        <div className="alert-sym">{part.label}</div>
                        <div className={`liq-level ${signClass(part.value)}`}>{formatPp(part.value)}</div>
                      </div>
                    </article>
                  ))}
                </div>
              </>
            ) : (
              <p className="ptr-note">
                Atlanta Fed subcomponent contributions are unavailable right now. Headline figures use FRED GDPNOW and FRED A191RL1Q225SBEA only.
              </p>
            )}

            {evolution.length > 0 && (
              <>
                <div className="ed-section">Intra-quarter evolution</div>
                <p className="ptr-note">Recent Atlanta Fed GDPNow updates for the current quarter.</p>
                <div className="nav-list">
                  {evolution.map((row) => (
                    <article key={row.date} className="nav-card">
                      <div className="nav-card-top">
                        <div>
                          <div className="alert-sym">{prettyDate(row.date)}</div>
                          <div className="nav-models">{row.release || 'GDPNow update'}</div>
                        </div>
                        <div className="liq-level">{formatSaar(row.gdpNow)}</div>
                      </div>
                    </article>
                  ))}
                </div>
              </>
            )}

            {data.blueChip?.note && (
              <p className="ptr-note">{data.blueChip.note}</p>
            )}

            <div className="ed-section">GDPNow vs Actual Real GDP</div>
            <div className="segmented ptr-chips" role="group" aria-label="Chart timeframe">
              {TIMEFRAMES.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={timeframe === opt.id ? 'on' : ''}
                  aria-pressed={timeframe === opt.id}
                  onClick={() => setTimeframe(opt.id)}
                >{opt.label}</button>
              ))}
            </div>
            <article className="nav-card">
              <div className="chart-legend">
                <span className="leg"><span className="ln" />GDPNow</span>
                <span className="leg"><span className="ln gdp-bea-ln" />BEA actual</span>
              </div>
              <GdpNowChart points={chartPoints} />
            </article>

            <div className="ed-section">Recent quarters</div>
            <div className="gdp-table" role="table" aria-label="Recent quarters comparison">
              <div className="gdp-table-head" role="row">
                <span>Quarter</span>
                <span>GDPNow</span>
                <span>BEA Actual</span>
                <span>Difference</span>
              </div>
              {recent.map((row) => (
                <div key={row.date} className={`gdp-table-row${row.pending ? ' pending' : ''}`} role="row">
                  <span>
                    {row.quarter}
                    {row.pending ? <em> in progress</em> : null}
                  </span>
                  <span>{formatSaar(row.gdpNow)}</span>
                  <span>{row.pending ? 'Pending' : formatSaar(row.beaActual)}</span>
                  <span className={signClass(row.difference)}>{row.pending ? 'n/a' : formatPp(row.difference)}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
