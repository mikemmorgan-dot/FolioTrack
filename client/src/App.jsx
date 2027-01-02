import { useEffect, useRef, useState } from 'react';
import { api, applyHoldingPrices } from './api.js';
import Hero from './components/Hero.jsx';
import EditModel from './components/EditModel.jsx';
import ClassifyPanel from './components/ClassifyPanel.jsx';
import SettingsPanel from './components/SettingsPanel.jsx';
import PricesPanel from './components/PricesPanel.jsx';
import { IconMenu, IconSearch, IconOverview, IconPerf, IconRisk, IconHoldings, IconGeo, IconMix, IconCompare } from './components/icons.jsx';
import OverviewTab from './components/tabs/OverviewTab.jsx';
import PerformanceTab from './components/tabs/PerformanceTab.jsx';
import RiskTab from './components/tabs/RiskTab.jsx';
import HoldingsTab from './components/tabs/HoldingsTab.jsx';
import GeoSectorTab from './components/tabs/GeoSectorTab.jsx';
import AllocationTab from './components/tabs/AllocationTab.jsx';
import CompareTab from './components/tabs/CompareTab.jsx';
import PoliticianTrades from './components/PoliticianTrades.jsx';
import LiquidityTracker from './components/LiquidityTracker.jsx';
import InsiderTrading from './components/InsiderTrading.jsx';
import GdpNowTracker from './components/GdpNowTracker.jsx';
import DollarTracker from './components/DollarTracker.jsx';

export const RISK_COLORS = { 1: '#4FC3F7', 2: '#35C9A8', 3: '#E5C044', 4: '#F0913E', 5: '#F0655B' };
export const RISK_LABELS = { 1: 'Conservative', 2: 'Balanced', 3: 'Balanced Growth', 4: 'Growth', 5: 'Aggressive' };

const VIEWS = [
  { id: 'overview', label: 'Overview', Icon: IconOverview, C: OverviewTab },
  { id: 'performance', label: 'Perf', Icon: IconPerf, C: PerformanceTab },
  { id: 'risk', label: 'Risk', Icon: IconRisk, C: RiskTab },
  { id: 'holdings', label: 'Holdings', Icon: IconHoldings, C: HoldingsTab },
  { id: 'geosector', label: 'Geo', Icon: IconGeo, C: GeoSectorTab },
  { id: 'allocation', label: 'Mix', Icon: IconMix, C: AllocationTab },
  { id: 'compare', label: 'Compare', Icon: IconCompare, C: CompareTab },
];

export default function App() {
  const [models, setModels] = useState([]);
  const [selected, setSelected] = useState(null);
  const [model, setModel] = useState(null);
  const [view, setView] = useState('overview');
  const [editing, setEditing] = useState(false);
  const [editWeights, setEditWeights] = useState(null);
  const [classifying, setClassifying] = useState(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [pricesOpen, setPricesOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // Bumped when a display setting (e.g. the modelled basis) changes, so tabs
  // re-render with the new value without a data refetch.
  const [, setSettingsRev] = useState(0);
  const [err, setErr] = useState(null);
  const [loading, setLoading] = useState(true);
  const [alertCount, setAlertCount] = useState(0);
  const [tradesOpen, setTradesOpen] = useState(false);
  const [liquidityOpen, setLiquidityOpen] = useState(false);
  const [insidersOpen, setInsidersOpen] = useState(false);
  const [gdpNowOpen, setGdpNowOpen] = useState(false);
  const [dollarOpen, setDollarOpen] = useState(false);
  const [tradeTicker, setTradeTicker] = useState('');
  const [tradeBadges, setTradeBadges] = useState({});

  const refreshAlerts = () => api.alerts().then((a) => setAlertCount(a.activeCount || 0)).catch(() => {});
  const refreshTradeBadges = () => api.politicianHeld().then((b) => setTradeBadges(b.bySymbol || {})).catch(() => {});

  useEffect(() => {
    api.models()
      .then((m) => { setModels(m); setSelected((s) => s || m[0]?.key || null); })
      .catch((e) => setErr(e.message));
    refreshAlerts();
    refreshTradeBadges();
  }, []);

  // Bumped on every load so an in-flight GET for model A cannot overwrite
  // model B after a fast pill switch (or apply A's late quotes onto B).
  const loadSeq = useRef(0);

  const loadModel = (key) => {
    const seq = ++loadSeq.current;
    setLoading(true);
    setErr(null);
    return api.model(key)
      .then((m) => {
        if (seq !== loadSeq.current) return;
        setModel(m);
        setLoading(false);
        const needsQuotes = (m.holdings || []).some((h) => h.source === 'auto' && h.price == null);
        if (!needsQuotes) return;
        return api.modelQuotes(key)
          .then((q) => {
            if (seq !== loadSeq.current) return;
            setModel((prev) => applyHoldingPrices(prev, q));
          })
          .catch(() => { /* prices stay n/a; the book is already on screen */ });
      })
      .catch((e) => {
        if (seq !== loadSeq.current) return;
        setErr(e.message);
        setLoading(false);
      });
  };

  useEffect(() => { if (selected) loadModel(selected); }, [selected]);

  const refreshCounts = () => api.models().then(setModels).catch(() => {});

  const riskRank = models.find((m) => m.key === selected)?.riskRank;
  const Active = VIEWS.find((v) => v.id === view).C;
  const isCompare = view === 'compare';
  // `model` updates asynchronously after `selected` changes — without this
  // guard, switching models and acting quickly (tapping the FAB before the
  // fetch resolves) rendered the PREVIOUS model's data inside a screen
  // already labeled with the new model's name/pills, which could save one
  // model's holdings over another's.
  const modelReady = model && model.key === selected;

  return (
    <div className={`app${isCompare ? ' compare-mode' : ''}`}>
      <header className="topbar">
        <button className="icon-btn" aria-label={alertCount > 0 ? `Menu, ${alertCount} price alert${alertCount === 1 ? '' : 's'} active` : 'Menu'} aria-haspopup="menu" aria-expanded={menuOpen}
          onClick={() => { setMenuOpen((o) => !o); if (!menuOpen) refreshAlerts(); }}><IconMenu />{alertCount > 0 && <span className="alert-badge" />}</button>
        <h1>Model Portfolios</h1>
        <button className="icon-btn" aria-label="Search"><IconSearch /></button>
      </header>

      {!isCompare && (
        <nav className="model-pills" aria-label="Select model">
          {models.map((m) => (
            <button
              key={m.key}
              className={`model-pill${m.key === selected ? ' active' : ''}`}
              style={{ '--pill-c': RISK_COLORS[m.riskRank] }}
              onClick={() => setSelected(m.key)}
            >
              <span className="dot" />{m.name}
            </button>
          ))}
        </nav>
      )}

      {menuOpen && (
        <>
          <button type="button" className="app-menu-backdrop" aria-label="Close menu" onClick={() => setMenuOpen(false)} />
          <div className="app-menu" role="menu">
            <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); setTradeTicker(''); setTradesOpen(true); }}>Politician trades</button>
            <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); setLiquidityOpen(true); }}>Liquidity Tracker</button>
            <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); setInsidersOpen(true); }}>Insider Trading</button>
            <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); setGdpNowOpen(true); }}>GDPNow Tracker</button>
            <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); setDollarOpen(true); }}>Dollar Tracker</button>
            <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); setPricesOpen(true); }}>Prices</button>
            <button type="button" role="menuitem" onClick={() => { setMenuOpen(false); setSettingsOpen(true); }}>
              Settings
              {alertCount > 0 && <span className="menu-alert-dot" aria-label={`${alertCount} breached`} />}
            </button>
          </div>
        </>
      )}

      {err && !isCompare && <div className="banner">Couldn’t load — {err}</div>}
      {!isCompare && (loading || !modelReady) && <div className="loading">Loading…</div>}

      {isCompare && (
        <div className="content">
          <CompareTab />
        </div>
      )}

      {!isCompare && modelReady && (
        <>
          <Hero model={model} riskRank={riskRank} />
          <div className="content">
            <Active model={model} goto={setView} riskRank={riskRank}
              tradeBadges={tradeBadges}
              onEdit={() => { setEditWeights(null); setEditing(true); }}
              onClassify={setClassifying}
              onOptimizeApply={(weights) => { setEditWeights(weights); setEditing(true); }}
              onUpdatePrices={() => setPricesOpen(true)}
              onOpenTrades={(ticker) => { setTradeTicker(ticker || ''); setTradesOpen(true); }}
            />
          </div>
          <button className="fab" aria-label="Edit model" onClick={() => { setEditWeights(null); setEditing(true); }}>+</button>
        </>
      )}

      <nav className="bottom-nav nav-wide" aria-label="Views">
        {VIEWS.map((v) => {
          const active = v.id === view;
          return (
            <button key={v.id} className={`nav-btn${active ? ' active' : ''}`} onClick={() => setView(v.id)} aria-current={active}>
              <v.Icon />
              <span>{v.label}</span>
            </button>
          );
        })}
      </nav>

      {editing && modelReady && (
        <EditModel
          model={model}
          initialWeights={editWeights}
          onClose={() => { setEditing(false); setEditWeights(null); }}
          onSaved={async () => { setEditing(false); setEditWeights(null); await loadModel(selected); refreshCounts(); }}
        />
      )}

      {classifying && (
        <ClassifyPanel
          instrument={classifying}
          modelKey={model?.key}
          onClose={() => setClassifying(null)}
          onSaved={async () => { setClassifying(null); await loadModel(selected); }}
        />
      )}

      {settingsOpen && (
        <SettingsPanel
          onClose={() => { setSettingsOpen(false); refreshAlerts(); }}
          onSaved={() => setSettingsRev((r) => r + 1)}
          onAlertCount={setAlertCount}
        />
      )}

      {tradesOpen && (
        <PoliticianTrades
          initialTicker={tradeTicker}
          onClose={() => { setTradesOpen(false); refreshTradeBadges(); }}
        />
      )}

      {liquidityOpen && (
        <LiquidityTracker onClose={() => setLiquidityOpen(false)} />
      )}

      {insidersOpen && (
        <InsiderTrading onClose={() => setInsidersOpen(false)} />
      )}

      {gdpNowOpen && (
        <GdpNowTracker onClose={() => setGdpNowOpen(false)} />
      )}

      {dollarOpen && (
        <DollarTracker onClose={() => setDollarOpen(false)} />
      )}

      {pricesOpen && (
        <PricesPanel
          onClose={() => setPricesOpen(false)}
          onSaved={async () => { setPricesOpen(false); if (selected) await loadModel(selected); }}
          onChanged={async () => { if (selected) await loadModel(selected); }}
        />
      )}
    </div>
  );
}
