import { useEffect, useState } from 'react';
import { api } from '../api.js';
import DollarChart from './DollarChart.jsx';
import {
  TIMEFRAMES,
  filterSeries,
  formatBps,
  formatLevel,
  formatNumber,
  formatPct,
  formatSigned,
  prettyDate,
  regimeClass,
  signClass,
  thinSeries,
} from '../dollarFormat.js';

function Metric({ label, value, tone }) {
  return (
    <div>
      <span className="ptr-stat-n">{value}</span>
      <span className={tone || ''}>{label}</span>
    </div>
  );
}

function SeriesCard({ card, changeKind }) {
  if (!card) return null;
  return (
    <article className="nav-card liq-card">
      <div className="nav-card-top">
        <div>
          <div className="alert-sym">{card.label}</div>
          <div className="nav-models">{card.seriesId} · {card.source}{card.proxy ? ' · proxy' : ''}</div>
        </div>
        <div className="liq-level">{formatLevel(card)}</div>
      </div>
      <p className="nav-meta">As of {prettyDate(card.asOf)}</p>
      <div className="ptr-stats liq-stats">
        <Metric label="1-week" value={changeKind === 'em' ? formatBps(card.weekChangeBps) : formatPct(card.weekChangePct)} tone={signClass(card.weekChange)} />
        <Metric label="4-week" value={changeKind === 'em' ? formatBps(card.fourWeekChangeBps) : formatPct(card.fourWeekChangePct)} tone={signClass(card.fourWeekChange)} />
        <Metric label="YoY" value={formatPct(card.yoyPct)} tone={signClass(card.yoyPct)} />
      </div>
      <p className="nav-meta">
        Regime {card.regime || 'n/a'}.
        {card.ma200 != null ? ` 200-day average ${card.unit === 'usd' ? `$${formatNumber(card.ma200, 2)}` : formatNumber(card.ma200, card.unit === 'cad_per_usd' ? 4 : 2)}.` : ''}
      </p>
      {card.sourceNote && <p className="ptr-note">{card.sourceNote}</p>}
    </article>
  );
}

export default function DollarTracker({ onClose }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [timeframe, setTimeframe] = useState('1Y');

  function load() {
    setLoading(true);
    setErr(null);
    return api.dollar()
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
      setData(await api.refreshDollar());
    } catch (e) {
      setErr(e.message);
    } finally {
      setRefreshing(false);
    }
  }

  const dollar = data?.dollar;
  const asOf = data?.asOf;
  const dollarSeries = thinSeries(filterSeries(data?.series?.dollar, timeframe, dollar?.asOf || asOf));
  const goldSeries = thinSeries(filterSeries(data?.series?.gold, timeframe, data?.gold?.asOf || asOf));
  const cadSeries = thinSeries(filterSeries(data?.series?.usdcad, timeframe, data?.usdcad?.asOf || asOf));
  const emSeries = thinSeries(filterSeries(data?.series?.emSpread, timeframe, data?.emSpread?.asOf || asOf));
  const emFxSeries = thinSeries(filterSeries(data?.series?.emFx, timeframe, data?.emFx?.asOf || asOf));
  const y10Series = thinSeries(filterSeries(data?.series?.us10y, timeframe, data?.us10y?.asOf || asOf));

  return (
    <div className="editor">
      <header className="editor-bar">
        <button type="button" className="ed-cancel" onClick={onClose}>Done</button>
        <span className="ed-title">Dollar Tracker</span>
        <button type="button" className="ed-save" disabled={refreshing} onClick={refresh}>
          {refreshing ? '...' : 'Refresh'}
        </button>
      </header>
      <div className="editor-body">
        {err && <div className="banner">{err}</div>}
        {loading && !data && <p className="ed-hint">Loading dollar markets...</p>}
        {data && (
          <>
            <p className="ed-hint">
              Watch for a dollar milkshake tape: capital crowding into the US dollar, gold in a long bear market, CAD weaker, and EM or weak sovereign credit under stress.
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
                  <div className="liq-kicker">{dollar?.label || 'Dollar index'}</div>
                  <div className="liq-hero-value">{formatLevel(dollar)}</div>
                  <div className="nav-models">
                    {dollar?.seriesId || 'n/a'} · {dollar?.source || 'n/a'}
                    {dollar?.proxy ? ' · proxy for DXY' : ''}
                    {' · '}As of {prettyDate(dollar?.asOf)}
                  </div>
                </div>
                <span className={`pill ${regimeClass(data.milkshake?.regime)}`}>
                  {data.milkshake?.regime || dollar?.regime || 'Mixed'}
                </span>
              </div>
              <div className="ptr-stats liq-stats">
                <Metric label="1-week" value={`${formatSigned(dollar?.weekChange, 2)} ${formatPct(dollar?.weekChangePct)}`} tone={signClass(dollar?.weekChange)} />
                <Metric label="4-week" value={`${formatSigned(dollar?.fourWeekChange, 2)} ${formatPct(dollar?.fourWeekChangePct)}`} tone={signClass(dollar?.fourWeekChange)} />
                <Metric label="YoY" value={formatPct(dollar?.yoyPct)} tone={signClass(dollar?.yoyPct)} />
              </div>
              <p className="nav-meta">
                Trend {dollar?.regime || 'n/a'}.
                2022 high {formatNumber(dollar?.high2022, 2)}
                {dollar?.high2022Date ? ` on ${prettyDate(dollar.high2022Date)}` : ''}.
              </p>
              {dollar?.sourceNote && <p className="ptr-note">{dollar.sourceNote}</p>}
              {(data.milkshake?.flags || []).length > 0 && (
                <p className="ptr-note">{data.milkshake.flags.join('. ')}.</p>
              )}
              {data.milkshake?.note && <p className="ptr-note">{data.milkshake.note}</p>}
            </article>

            <div className="ed-section">Cross-asset tape</div>
            <p className="ptr-note">
              USD/CAD up means CAD is weaker. EM corporate OAS up means credit stress is rising. Gold below its 200-day average is the long bear-market check.
            </p>
            <div className="nav-list">
              <SeriesCard card={data.usdcad} />
              <SeriesCard card={data.gold} />
              <SeriesCard card={data.emSpread} changeKind="em" />
              <SeriesCard card={data.emFx} />
              <SeriesCard card={data.us10y} />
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
              <div className="alert-sym">{dollar?.label || 'Dollar index'}</div>
              <div className="chart-legend">
                <span className="leg"><span className="ln" />Close</span>
                <span className="leg"><span className="ln muted-ln" />2022 high</span>
              </div>
              <DollarChart
                points={dollarSeries}
                refLine={dollar?.high2022}
                refLabel="2022 high"
                label="Dollar index chart"
                formatValue={(n) => formatNumber(n, 2)}
              />
            </article>
            <article className="nav-card">
              <div className="alert-sym">USD/CAD</div>
              <DollarChart
                points={cadSeries}
                label="USD/CAD chart"
                color="#5aa7ff"
                formatValue={(n) => formatNumber(n, 4)}
              />
            </article>
            <article className="nav-card">
              <div className="alert-sym">{data.gold?.label || 'Gold'}</div>
              <DollarChart
                points={goldSeries}
                label="Gold chart"
                color="#E5A84B"
                formatValue={(n) => `$${formatNumber(n, 0)}`}
              />
            </article>
            <article className="nav-card">
              <div className="alert-sym">EM corporate OAS</div>
              <DollarChart
                points={emSeries}
                label="EM corporate OAS chart"
                color="var(--text)"
                formatValue={(n) => `${formatNumber(n, 2)}%`}
              />
            </article>
            <article className="nav-card">
              <div className="alert-sym">EM dollar index</div>
              <DollarChart
                points={emFxSeries}
                label="EM dollar index chart"
                formatValue={(n) => formatNumber(n, 2)}
              />
            </article>
            <article className="nav-card">
              <div className="alert-sym">US 10-year yield</div>
              <DollarChart
                points={y10Series}
                label="US 10-year yield chart"
                color="#F0913E"
                formatValue={(n) => `${formatNumber(n, 2)}%`}
              />
            </article>
          </>
        )}
      </div>
    </div>
  );
}
