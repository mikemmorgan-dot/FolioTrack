import { useEffect, useState } from 'react';
import { api } from '../api.js';
import LiquidityChart from './LiquidityChart.jsx';
import {
  TIMEFRAMES,
  filterSeries,
  formatBillions,
  formatPct,
  prettyDate,
  signClass,
  thinSeries,
} from '../liquidityFormat.js';

function Metric({ label, value, tone }) {
  return (
    <div>
      <span className="ptr-stat-n">{value}</span>
      <span className={tone || ''}>{label}</span>
    </div>
  );
}

function ComponentCard({ title, seriesId, row, changeLabel = '1-week change' }) {
  return (
    <article className="nav-card liq-card">
      <div className="nav-card-top">
        <div>
          <div className="alert-sym">{title}</div>
          <div className="nav-models">{seriesId}</div>
        </div>
        <div className="liq-level">{formatBillions(row?.valueB)}</div>
      </div>
      <p className="nav-meta">As of {prettyDate(row?.asOf)}</p>
      <p className={`nav-meta ${signClass(row?.changeB)}`}>
        {changeLabel} {formatBillions(row?.changeB, { signed: true })}
        {row?.changePct != null ? ` (${formatPct(row.changePct)})` : ''}
      </p>
    </article>
  );
}

export default function LiquidityTracker({ onClose }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [timeframe, setTimeframe] = useState('1Y');

  function load() {
    setLoading(true);
    setErr(null);
    return api.liquidity()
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
      setData(await api.refreshLiquidity());
    } catch (e) {
      setErr(e.message);
    } finally {
      setRefreshing(false);
    }
  }

  const net = data?.net;
  const asOf = data?.asOf;
  const netSeries = thinSeries(filterSeries(data?.series?.net, timeframe, asOf));
  const overlay = netSeries.filter((p) => p.ma13 != null).map((p) => ({ date: p.date, value: p.ma13 }));
  const walcl = thinSeries(filterSeries(data?.series?.walcl, timeframe, asOf));
  const tga = thinSeries(filterSeries(data?.series?.tga, timeframe, asOf));
  const rrp = thinSeries(filterSeries(data?.series?.rrp, timeframe, asOf));
  const m2 = thinSeries(filterSeries(data?.series?.m2, timeframe, asOf));

  return (
    <div className="editor">
      <header className="editor-bar">
        <button type="button" className="ed-cancel" onClick={onClose}>Done</button>
        <span className="ed-title">Liquidity Tracker</span>
        <button type="button" className="ed-save" disabled={refreshing} onClick={refresh}>
          {refreshing ? '...' : 'Refresh'}
        </button>
      </header>
      <div className="editor-body">
        {err && <div className="banner">{err}</div>}
        {loading && !data && <p className="ed-hint">Loading Fed liquidity...</p>}
        {data && (
          <>
            <p className="ed-hint">
              Fed Net Liquidity is Fed assets minus the Treasury General Account minus overnight reverse repo.
              As of {prettyDate(asOf)}.
              {data.fetchedAt ? ` Cached ${prettyDate(String(data.fetchedAt).slice(0, 10))}.` : ''}
            </p>
            {data.stale && data.staleNote && (
              <div className="data-warn" role="status"><span>{data.staleNote}</span></div>
            )}
            <p className="ed-hint">
              Alerts {data.alerts?.enabled === false ? 'off' : 'on'}.
              Last checked {data.alerts?.lastCheckedAt ? prettyDate(String(data.alerts.lastCheckedAt).slice(0, 10)) : 'not yet'}.
              Last alert sent {data.alerts?.lastAlertSentAt ? prettyDate(String(data.alerts.lastAlertSentAt).slice(0, 10)) : 'none'}.
            </p>

            <article className="nav-card liq-hero">
              <div className="nav-card-top">
                <div>
                  <div className="liq-kicker">Fed Net Liquidity</div>
                  <div className="liq-hero-value">{formatBillions(net?.valueB)}</div>
                  <div className="nav-models">As of {prettyDate(net?.asOf)}</div>
                </div>
                <span className={`pill ${net?.regime === 'Expanding' ? 'green' : net?.regime === 'Contracting' ? 'amber' : 'neutral'}`}>
                  {net?.regime || 'Neutral'}
                </span>
              </div>
              <div className="ptr-stats liq-stats">
                <Metric label="1-week" value={`${formatBillions(net?.weekChangeB, { signed: true })} ${formatPct(net?.weekChangePct)}`} tone={signClass(net?.weekChangeB)} />
                <Metric label="4-week" value={`${formatBillions(net?.fourWeekChangeB, { signed: true })} ${formatPct(net?.fourWeekChangePct)}`} tone={signClass(net?.fourWeekChangeB)} />
                <Metric label="YoY" value={formatPct(net?.yoyPct)} tone={signClass(net?.yoyPct)} />
              </div>
              <p className="nav-meta">13-week average {formatBillions(net?.ma13B)}</p>
            </article>

            <div className="ed-section">Weekly drivers</div>
            <p className="ptr-note">
              Fed assets up adds liquidity. TGA up drains liquidity. Reverse repo up drains liquidity.
            </p>
            {(data.drivers?.sentences || []).map((sentence) => (
              <p key={sentence} className="ptr-note">{sentence}</p>
            ))}
            <div className="nav-list">
              {(data.drivers?.parts || []).map((part) => (
                <article key={part.id} className="nav-card">
                  <div className="nav-card-top">
                    <div>
                      <div className="alert-sym">{part.label}</div>
                      <div className="nav-models">{part.convention}</div>
                    </div>
                    <div className={`liq-level ${signClass(part.impactB)}`}>
                      {formatBillions(part.impactB, { signed: true })}
                    </div>
                  </div>
                  <p className="nav-meta">Series change {formatBillions(part.changeB, { signed: true })}</p>
                </article>
              ))}
            </div>

            <div className="ed-section">Components</div>
            <div className="nav-list">
              <ComponentCard title="Fed Assets" seriesId="WALCL" row={data.components?.walcl} />
              <ComponentCard title="TGA" seriesId="WTREGEN" row={data.components?.tga} />
              <ComponentCard title="Reverse Repo" seriesId="RRPONTSYD" row={data.components?.rrp} changeLabel="Latest daily change" />
              <article className="nav-card liq-card">
                <div className="nav-card-top">
                  <div>
                    <div className="alert-sym">M2</div>
                    <div className="nav-models">M2SL</div>
                  </div>
                  <div className="liq-level">{formatBillions(data.components?.m2?.valueB)}</div>
                </div>
                <p className="nav-meta">As of {prettyDate(data.components?.m2?.asOf)}</p>
                <p className={`nav-meta ${signClass(data.components?.m2?.momChangeB)}`}>
                  Month over month {formatBillions(data.components?.m2?.momChangeB, { signed: true })}
                  {data.components?.m2?.momChangePct != null ? ` (${formatPct(data.components.m2.momChangePct)})` : ''}
                </p>
                <p className={`nav-meta ${signClass(data.components?.m2?.yoyPct)}`}>
                  Year over year {formatPct(data.components?.m2?.yoyPct)}
                </p>
              </article>
            </div>

            <div className="ed-section">Charts</div>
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
              <div className="alert-sym">Fed Net Liquidity</div>
              <div className="chart-legend">
                <span className="leg"><span className="ln" />Net liquidity</span>
                <span className="leg"><span className="ln muted-ln" />13-week average</span>
              </div>
              <LiquidityChart points={netSeries} overlay={overlay} label="Fed Net Liquidity chart" />
            </article>
            <article className="nav-card">
              <div className="alert-sym">Fed Assets</div>
              <LiquidityChart points={walcl} label="Fed Assets chart" />
            </article>
            <article className="nav-card">
              <div className="alert-sym">TGA</div>
              <LiquidityChart points={tga} label="TGA chart" color="var(--text)" />
            </article>
            <article className="nav-card">
              <div className="alert-sym">Reverse Repo</div>
              <LiquidityChart points={rrp} label="Reverse Repo chart" color="#5aa7ff" />
            </article>
            <article className="nav-card">
              <div className="alert-sym">M2</div>
              <LiquidityChart points={m2} label="M2 chart" color="#E5A84B" />
            </article>
          </>
        )}
      </div>
    </div>
  );
}
