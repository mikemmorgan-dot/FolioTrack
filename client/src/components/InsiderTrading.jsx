import { useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import {
  SIDES,
  WINDOWS,
  detectClusterBuys,
  filterTrades,
  formatPrice,
  formatShares,
  formatUsd,
  prettyDate,
  RANK_SORTS,
  rankTickerActivity,
  rollupByHolding,
  signalClass,
  summarizeTrades,
} from '../insiderFormat.js';

function ChipRow({ options, value, onChange, label }) {
  return (
    <div className="segmented ptr-chips" role="group" aria-label={label}>
      {options.map((opt) => (
        <button
          key={opt.id || 'all'}
          type="button"
          className={value === opt.id ? 'on' : ''}
          aria-pressed={value === opt.id}
          onClick={() => onChange(opt.id)}
        >{opt.label}</button>
      ))}
    </div>
  );
}

function TradeCard({ item }) {
  const buy = item.side === 'buy';
  return (
    <article className="ptr-card">
      <div className="ptr-line">
        <span className="ptr-side">{item.ticker}</span>
        <span className={`pill ${buy ? 'green' : 'amber'}`}>{buy ? 'Buy' : 'Sell'}</span>
      </div>
      <div className="ptr-meta">{item.companyName}</div>
      <div className="ins-value">{formatUsd(item.totalValue)}</div>
      <div className="ptr-meta">
        {formatShares(item.shares)} shares at {formatPrice(item.pricePerShare)} weighted avg
      </div>
      <div className="ptr-who ins-insider">{item.insiderName}</div>
      <div className="ptr-meta">{item.role}</div>
      <div className="ptr-tags">
        {item.is10b51 && <span className="pill amber">10b5-1</span>}
        {(item.models || []).map((model) => (
          <span key={model.key || model} className="pill neutral">{model.name || model}</span>
        ))}
      </div>
      <div className="ptr-meta">Traded {prettyDate(item.transactionDate)} · filed {prettyDate(item.filingDate)}</div>
      {item.filingUrl && (
        <a className="ptr-link" href={item.filingUrl} target="_blank" rel="noreferrer">Form 4</a>
      )}
    </article>
  );
}

export default function InsiderTrading({ onClose }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [windowId, setWindowId] = useState('90D');
  const [side, setSide] = useState('all');
  const [model, setModel] = useState('');
  const [hide10b51, setHide10b51] = useState(false);
  const [q, setQ] = useState('');
  const [ticker, setTicker] = useState('');
  const [view, setView] = useState('trades');
  const [rankSort, setRankSort] = useState('activity');

  async function load() {
    const body = await api.insiders();
    setData(body);
    return body;
  }

  useEffect(() => {
    let cancel = false;
    let timer = null;
    setLoading(true);
    load()
      .then((body) => {
        if (cancel) return;
        setLoading(false);
        if (body.refreshing || (!body.fetchedAt && !(body.trades || []).length)) {
          const poll = async () => {
            if (cancel) return;
            try {
              const next = await load();
              if (!next.refreshing) return;
            } catch (e) {
              if (!cancel) setErr(e.message);
            }
            timer = setTimeout(poll, 1500);
          };
          timer = setTimeout(poll, 1500);
        }
      })
      .catch((e) => { if (!cancel) { setErr(e.message); setLoading(false); } });
    return () => { cancel = true; if (timer) clearTimeout(timer); };
  }, []);

  async function refresh() {
    if (refreshing) return;
    setRefreshing(true);
    setErr(null);
    try {
      await api.refreshInsiders();
      const deadline = Date.now() + 180000;
      let latest = null;
      while (Date.now() < deadline) {
        await new Promise((r) => setTimeout(r, 1200));
        latest = await api.insiderStatus();
        const body = await load();
        if (!latest.running && !latest.refreshing && !body.refreshing) break;
      }
    } catch (e) {
      setErr(e.message);
    } finally {
      setRefreshing(false);
    }
  }

  const asOf = data?.fetchedAt ? String(data.fetchedAt).slice(0, 10) : null;
  const modelFiltered = useMemo(() => filterTrades(data?.trades, {
    window: windowId, side, model, hide10b51, q, ticker, asOf,
  }), [data, windowId, side, model, hide10b51, q, ticker, asOf]);
  const summaryBase = useMemo(() => filterTrades(data?.trades, {
    window: windowId, model, hide10b51, asOf,
  }), [data, windowId, model, hide10b51, asOf]);
  const summary = summarizeTrades(summaryBase);
  const tickerRanks = useMemo(
    () => rankTickerActivity(modelFiltered, { sort: rankSort }),
    [modelFiltered, rankSort],
  );
  const rankMax = tickerRanks.reduce((max, row) => Math.max(max, row.activityValue), 0);
  const clusters = detectClusterBuys(
    filterTrades(data?.trades, { window: '30D', model, hide10b51, asOf }),
    { asOf },
  );
  const holdingsForRollup = (data?.coverage?.tracked || []).filter((row) => {
    if (!model) return true;
    return (row.models || []).some((m) => m.key === model);
  });
  const rollup = rollupByHolding(
    filterTrades(data?.trades, { window: windowId, model, hide10b51, asOf }),
    holdingsForRollup,
  );
  const modelOptions = [
    { id: '', label: 'All models' },
    ...((data?.models || []).map((m) => ({ id: m.key, label: m.name }))),
  ];

  function openTicker(symbol) {
    setTicker(symbol);
    setView('trades');
  }

  return (
    <div className="editor">
      <header className="editor-bar">
        <button type="button" className="ed-cancel" onClick={onClose}>Done</button>
        <span className="ed-title">Insider Trading</span>
        <button type="button" className="ed-save" disabled={refreshing} onClick={refresh}>
          {refreshing ? '...' : 'Refresh'}
        </button>
      </header>
      <div className="editor-body">
        {err && <div className="banner">{err}</div>}
        {loading && !data && <p className="ed-hint">Loading Form 4 filings...</p>}
        {data && (
          <>
            <p className="ed-hint">
              Open-market insider buys and sells from SEC Form 4 filings for stocks currently held in your FolioTrack models.
              Grants, option exercises, tax withholding, and gifts are left out.
            </p>
            <p className="ed-hint">{data.coverage?.line}</p>
            {data.stale && data.staleNote && (
              <div className="data-warn" role="status"><span>{data.staleNote}</span></div>
            )}
            {(data.refreshing || refreshing) && (
              <p className="ed-hint">Refreshing SEC Form 4 filings in the background.</p>
            )}

            <ChipRow label="Timeframe" options={WINDOWS} value={windowId} onChange={setWindowId} />

            <article className="nav-card ins-rank">
              <div className="liq-kicker">Most active holdings</div>
              <p className="ptr-note">
                Ranked open-market totals for the selected window and filters. Sold, bought, net, trades, and distinct insiders.
              </p>
              <ChipRow label="Rank holdings by" options={RANK_SORTS} value={rankSort} onChange={setRankSort} />
              {tickerRanks.length === 0 && (
                <p className="ed-hint">No open-market Form 4 trades match this window.</p>
              )}
              {tickerRanks.map((row, index) => {
                const width = rankMax > 0 ? Math.max(6, Math.round((row.activityValue / rankMax) * 100)) : 0;
                const sellShare = row.activityValue > 0 ? (row.sellValue / row.activityValue) * 100 : 0;
                return (
                  <button
                    key={row.ticker}
                    type="button"
                    className="ins-rank-row"
                    onClick={() => openTicker(row.ticker)}
                  >
                    <span className="ins-rank-top">
                      <span className="ins-rank-name">
                        <span className="ins-rank-n">{index + 1}</span>
                        <span className="ptr-rank-ticker">{row.ticker}</span>
                      </span>
                      <span className={`ptr-rank-amt ${row.netValue >= 0 ? 'pos' : 'neg'}`}>
                        {formatUsd(row.netValue, { signed: true })}
                      </span>
                    </span>
                    <span className="ptr-meta">{row.companyName}</span>
                    <span className="ptr-meta">
                      Sold {formatUsd(row.sellValue)} · Bought {formatUsd(row.buyValue)}
                    </span>
                    <span className="ptr-meta">
                      {row.tradeCount} trade{row.tradeCount === 1 ? '' : 's'} · {row.insiderCount} insider{row.insiderCount === 1 ? '' : 's'}
                    </span>
                    <span className="ins-rank-bar" aria-hidden="true">
                      <span className="ins-rank-bar-fill" style={{ width: `${width}%` }}>
                        <span className="ins-rank-bar-sell" style={{ width: `${sellShare}%` }} />
                      </span>
                    </span>
                  </button>
                );
              })}
            </article>

            <div className="ins-summary">
              <article className="nav-card">
                <div className="liq-kicker">Open-market buys</div>
                <div className="ins-hero pos">{formatUsd(summary.buyValue)}</div>
                <div className="nav-models">{summary.buyCount} trade{summary.buyCount === 1 ? '' : 's'}</div>
              </article>
              <article className="nav-card">
                <div className="liq-kicker">Open-market sells</div>
                <div className="ins-hero neg">{formatUsd(summary.sellValue)}</div>
                <div className="nav-models">{summary.sellCount} trade{summary.sellCount === 1 ? '' : 's'}</div>
              </article>
              <article className="nav-card ins-span">
                <div className="nav-card-top">
                  <div>
                    <div className="liq-kicker">Net insider flow</div>
                    <div className={`ins-hero ${summary.netValue >= 0 ? 'pos' : 'neg'}`}>{formatUsd(summary.netValue, { signed: true })}</div>
                  </div>
                  <span className={`pill ${signalClass(summary.signal)}`}>{summary.signal}</span>
                </div>
              </article>
            </div>

            {clusters.length > 0 && (
              <article className="nav-card ins-cluster">
                <div className="liq-kicker">Cluster buys</div>
                <p className="ptr-note">Two or more distinct insiders bought the same held ticker within 30 days.</p>
                {clusters.map((row) => (
                  <button key={row.ticker} type="button" className="ptr-rank" onClick={() => openTicker(row.ticker)}>
                    <span className="ptr-rank-top">
                      <span className="ptr-rank-ticker">{row.ticker}</span>
                      <span className="ptr-rank-amt pos">{formatUsd(row.buyValue)}</span>
                    </span>
                    <span className="ptr-meta">{row.insiderCount} insiders · {row.companyName}</span>
                  </button>
                ))}
              </article>
            )}

            <ChipRow label="Side" options={SIDES} value={side} onChange={setSide} />
            <ChipRow label="Model" options={modelOptions} value={model} onChange={setModel} />
            <button
              type="button"
              className={`ptr-held${hide10b51 ? ' on' : ''}`}
              aria-pressed={hide10b51}
              onClick={() => setHide10b51((v) => !v)}
            >
              {hide10b51 ? 'Hiding 10b5-1 planned sales' : 'Hide 10b5-1 planned sales'}
            </button>
            <label className="field">
              <span>Search ticker or insider</span>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="AAPL or Cook" />
            </label>
            {ticker && (
              <button type="button" className="ptr-held on" onClick={() => setTicker('')}>
                Filtered to {ticker}. Clear
              </button>
            )}

            <ChipRow
              label="Insider view"
              options={[{ id: 'trades', label: 'Recent Trades' }, { id: 'holdings', label: 'By Holding' }]}
              value={view}
              onChange={setView}
            />

            {view === 'trades' && (
              <>
                <div className="ed-section">Recent Trades</div>
                {modelFiltered.length === 0 && (
                  <p className="ed-hint">No open-market Form 4 trades match this window.</p>
                )}
                {modelFiltered.map((item) => <TradeCard key={item.id} item={item} />)}
              </>
            )}

            {view === 'holdings' && (
              <>
                <div className="ed-section">By Holding</div>
                {rollup.map((row) => (
                  <button
                    key={row.ticker}
                    type="button"
                    className="ptr-rank"
                    onClick={() => openTicker(row.ticker)}
                  >
                    <span className="ptr-rank-top">
                      <span className="ptr-rank-ticker">{row.ticker}</span>
                      <span className={`ptr-rank-amt ${row.netValue >= 0 ? 'pos' : 'neg'}`}>{formatUsd(row.netValue, { signed: true })}</span>
                    </span>
                    <span className="ptr-meta">{row.companyName}</span>
                    <span className="ptr-meta">
                      Buys {formatUsd(row.buyValue)} · Sells {formatUsd(row.sellValue)}
                    </span>
                    <span className="ptr-meta">
                      {row.distinctBuyers} buyer{row.distinctBuyers === 1 ? '' : 's'} · {row.distinctSellers} seller{row.distinctSellers === 1 ? '' : 's'}
                      {row.latestDate ? ` · latest ${prettyDate(row.latestDate)}` : ' · no trades in this window'}
                    </span>
                    {(row.models || []).length > 0 && (
                      <span className="ptr-meta">{row.models.map((m) => m.name).join(', ')}</span>
                    )}
                  </button>
                ))}
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}
