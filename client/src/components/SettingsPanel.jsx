import { useEffect, useState } from 'react';
import { api, BASIS, setBasis, money } from '../api.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function formatWhen(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString('en-CA', {
    timeZone: 'America/Toronto',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function formatPx(n, ccy) {
  if (n == null || !Number.isFinite(Number(n))) return '—';
  const num = Number(n).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return ccy ? `${num} ${ccy}` : num;
}

function formatDd(dd) {
  if (dd == null || !Number.isFinite(Number(dd))) return '—';
  const pct = Number(dd) * 100;
  return `${pct.toFixed(1)}%`;
}

function modelNames(models) {
  const names = (models || []).map((m) => m.name || m.key).filter(Boolean);
  return names.length ? names.join(', ') : '—';
}

function formatRetryClock(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'America/Toronto',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);
  const hh = parts.find((p) => p.type === 'hour')?.value;
  const mm = parts.find((p) => p.type === 'minute')?.value;
  if (hh == null || mm == null) return null;
  return `${hh}:${mm}`;
}

function formatSkippedHops(hops) {
  if (!hops?.length) return '';
  const bits = hops.map((h) => {
    const when = h.cooldownUntil ? formatRetryClock(h.cooldownUntil) : null;
    const name = h.provider || 'provider';
    return when ? `${name} until ${when}` : name;
  });
  return `Skipped while cooling down: ${bits.join(', ')}.`;
}

function formatRefreshLine(row) {
  if (row?.line) return row.line;
  const symbol = row?.symbol || '—';
  const asOf = row?.priceAsOf || row?.lastClose || '—';
  const hops = formatSkippedHops(row?.skippedHops);
  if (row?.status === 'updated') {
    const base = `${symbol}: updated (as of ${asOf})`;
    return hops ? `${base}. ${hops}` : base;
  }
  if (row?.status === 'unchanged') {
    const base = `${symbol}: already current (as of ${asOf})`;
    return hops ? `${base}. ${hops}` : base;
  }
  if (row?.status === 'skipped') return `${symbol}: skipped — ${row.error || 'cap'}`;
  if (row?.status === 'cooldown' || row?.retryAfter) {
    const why = row.reasonText || row.error || 'Waiting after a recent miss';
    const when = row.retryAfterLabel || formatRetryClock(row.retryAfter);
    const retry = when ? ` — retry after ${when}` : '';
    const base = `${symbol}: ${why}${retry}`;
    return hops ? `${base}. ${hops}` : base;
  }
  const fail = `${symbol}: failed — ${row?.error || 'unknown'}`;
  return hops ? `${fail}. ${hops}` : fail;
}

function formatDuration(ms) {
  if (ms == null || !Number.isFinite(Number(ms))) return null;
  const n = Math.max(0, Number(ms));
  if (n < 1000) return `${Math.round(n)}ms`;
  const s = n / 1000;
  if (s < 10) return `${s.toFixed(1)}s`;
  const rounded = Math.round(s);
  if (rounded < 60) return `${rounded}s`;
  const m = Math.floor(rounded / 60);
  const rem = rounded % 60;
  return `${m}m ${rem}s`;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default function SettingsPanel({ onClose, onSaved, onAlertCount }) {
  const [basis, setBasisInput] = useState(String(BASIS));
  const [threshold, setThreshold] = useState('20');
  const [email, setEmail] = useState('');
  const [enabled, setEnabled] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [loadErr, setLoadErr] = useState(null);
  const [status, setStatus] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState(null);
  const [checking, setChecking] = useState(false);
  const [checkMsg, setCheckMsg] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshMsg, setRefreshMsg] = useState(null);
  const [refreshResults, setRefreshResults] = useState(null);
  const [testing, setTesting] = useState(false);
  const [testMsg, setTestMsg] = useState(null);
  const [ptrSettings, setPtrSettings] = useState(null);
  const [ptrNote, setPtrNote] = useState('');
  const [liqSettings, setLiqSettings] = useState(null);
  const [liqStatus, setLiqStatus] = useState(null);
  const [liqNote, setLiqNote] = useState('');
  const [liqBillions, setLiqBillions] = useState('150');
  const [liqPct, setLiqPct] = useState('2.5');
  const [dolSettings, setDolSettings] = useState(null);
  const [dolStatus, setDolStatus] = useState(null);
  const [dolNote, setDolNote] = useState('');
  const [dolHigh, setDolHigh] = useState('0');
  const [dolWeekly, setDolWeekly] = useState('2');
  const [dolEm, setDolEm] = useState('25');
  const [dolGold, setDolGold] = useState('15');

  useEffect(() => {
    api.politicianSettings().then(setPtrSettings).catch(() => {});
    api.liquiditySettings().then((s) => {
      setLiqSettings(s);
      if (s?.bigMoveBillions != null) setLiqBillions(String(s.bigMoveBillions));
      if (s?.bigMovePct != null) setLiqPct(String(s.bigMovePct));
    }).catch(() => {});
    api.liquidityStatus().then(setLiqStatus).catch(() => {});
    api.dollarSettings().then((s) => {
      setDolSettings(s);
      if (s?.dxyHighLevel != null) setDolHigh(String(s.dxyHighLevel));
      if (s?.weeklyMovePct != null) setDolWeekly(String(s.weeklyMovePct));
      if (s?.emSpreadWidenBps != null) setDolEm(String(s.emSpreadWidenBps));
      if (s?.goldDrawdownPct != null) setDolGold(String(s.goldDrawdownPct));
    }).catch(() => {});
    api.dollarStatus().then(setDolStatus).catch(() => {});
  }, []);

  async function savePtr(patch) {
    try {
      setPtrSettings(await api.savePoliticianSettings(patch));
      setPtrNote('Saved');
    } catch (e) {
      setPtrNote(e.message);
    }
  }

  async function saveLiq(patch) {
    try {
      const next = await api.saveLiquiditySettings(patch);
      setLiqSettings(next);
      if (next?.bigMoveBillions != null) setLiqBillions(String(next.bigMoveBillions));
      if (next?.bigMovePct != null) setLiqPct(String(next.bigMovePct));
      setLiqNote('Saved');
      api.liquidityStatus().then(setLiqStatus).catch(() => {});
    } catch (e) {
      setLiqNote(e.message);
    }
  }

  async function saveDol(patch) {
    try {
      const next = await api.saveDollarSettings(patch);
      setDolSettings(next);
      if (next?.dxyHighLevel != null) setDolHigh(String(next.dxyHighLevel));
      if (next?.weeklyMovePct != null) setDolWeekly(String(next.weeklyMovePct));
      if (next?.emSpreadWidenBps != null) setDolEm(String(next.emSpreadWidenBps));
      if (next?.goldDrawdownPct != null) setDolGold(String(next.goldDrawdownPct));
      setDolNote('Saved');
      api.dollarStatus().then(setDolStatus).catch(() => {});
    } catch (e) {
      setDolNote(e.message);
    }
  }

  const basisN = Number(basis);
  const thresholdN = Number(threshold);
  const basisValid = Number.isFinite(basisN) && basisN > 0;
  const thresholdValid = Number.isFinite(thresholdN) && thresholdN >= 1 && thresholdN <= 90;
  const emailValid = EMAIL_RE.test(email.trim());
  const alertValid = thresholdValid && emailValid;
  const formValid = basisValid && alertValid;

  function applyPayload(payload) {
    setStatus(payload);
    const s = payload?.settings || {};
    if (s.alertThreshold != null) setThreshold(String(s.alertThreshold));
    if (s.alertEmail) setEmail(s.alertEmail);
    if (typeof s.alertEnabled === 'boolean') setEnabled(s.alertEnabled);
    if (onAlertCount) onAlertCount(payload?.activeCount || 0);
  }

  function reload() {
    return api.alerts().then(applyPayload);
  }

  async function waitForRun(runId) {
    const deadline = Date.now() + 120000;
    while (Date.now() < deadline) {
      const st = await api.alertStatus();
      const finished = !st.running && (runId == null || (st.finishedRunId || 0) >= runId);
      if (finished) return st;
      await sleep(500);
    }
    throw new Error('Check is still running. It will finish in the background.');
  }

  function applyRun(st) {
    const summary = st?.lastResult || {};
    const formatted = formatRefreshSummary(summary);
    if (formatted) {
      setRefreshMsg(formatted.headline);
      setRefreshResults(formatted.lines);
    }
    if (summary.ok === false) {
      setCheckMsg(st?.lastError || summary.error || 'Check failed');
      return summary;
    }
    const pending = summary.pending ? `, ${summary.pending} email pending` : '';
    const err = st?.lastError ? ` Error: ${st.lastError}` : '';
    setCheckMsg(`Checked ${summary.evaluated ?? 0} holdings. ${summary.active ?? 0} breached${pending}.${err}`);
    return summary;
  }

  function formatRefreshSummary(summary) {
    const r = summary?.refresh;
    if (!r) return null;
    const lines = (r.results || []).map((row, i) => ({
      key: `${row.symbol || 'row'}-${row.status || ''}-${i}`,
      text: formatRefreshLine(row),
    }));
    return {
      headline: `Refreshed ${r.updated ?? 0} updated, ${r.failed ?? 0} failed, ${r.skipped ?? 0} skipped (cap ${r.cap ?? '—'}).`,
      lines,
    };
  }

  useEffect(() => {
    let cancel = false;
    api.alerts()
      .then((payload) => { if (!cancel) applyPayload(payload); })
      .catch((e) => { if (!cancel) setLoadErr(e.message); })
      .finally(() => { if (!cancel) setLoaded(true); });
    const timer = setInterval(() => {
      if (!cancel) api.alerts().then((payload) => { if (!cancel) applyPayload(payload); }).catch(() => {});
    }, 15000);
    return () => {
      cancel = true;
      clearInterval(timer);
    };
  }, []);

  async function persistAlerts() {
    if (!alertValid) throw new Error('Fix the threshold and email before continuing');
    if (basisValid) setBasis(basisN);
    await api.saveAlertSettings({
      alertThreshold: thresholdN,
      alertEmail: email.trim(),
      alertEnabled: enabled,
    });
    onSaved?.();
  }

  async function save() {
    if (!formValid || saving) return;
    setSaving(true);
    setSaveMsg(null);
    try {
      await persistAlerts();
      await reload();
      setSaveMsg('Saved');
    } catch (e) {
      setSaveMsg(e.message);
    } finally {
      setSaving(false);
    }
  }

  async function checkNow() {
    if (checking || refreshing) return;
    setChecking(true);
    setCheckMsg(null);
    setRefreshMsg(null);
    setRefreshResults(null);
    try {
      if (alertValid) await persistAlerts();
      const ack = await api.runAlerts();
      const st = await waitForRun(ack.runId);
      applyRun(st);
      await reload();
    } catch (e) {
      setCheckMsg(e.message);
    } finally {
      setChecking(false);
    }
  }

  async function refreshPricesNow() {
    if (checking || refreshing) return;
    setRefreshing(true);
    setRefreshMsg(null);
    setRefreshResults(null);
    setCheckMsg(null);
    try {
      if (alertValid) await persistAlerts();
      const ack = await api.refreshAlertPrices();
      const st = await waitForRun(ack.runId);
      const summary = applyRun(st);
      if (!summary?.refresh) {
        setRefreshMsg(st?.lastError || 'Refresh finished.');
      }
      await reload();
    } catch (e) {
      setRefreshMsg(e.message);
    } finally {
      setRefreshing(false);
    }
  }

  async function sendTest() {
    if (testing || !alertValid) return;
    setTesting(true);
    setTestMsg(null);
    try {
      await persistAlerts();
      const result = await api.testAlertEmail();
      if (result.ok) setTestMsg({ ok: true, text: 'Test email sent.' });
      else setTestMsg({ ok: false, text: result.error || 'Email failed' });
      await reload();
    } catch (e) {
      setTestMsg({ ok: false, text: e.message });
    } finally {
      setTesting(false);
    }
  }

  const active = status?.active || [];
  const history = status?.history || [];

  return (
    <div className="editor">
      <header className="editor-bar">
        <button type="button" className="ed-cancel" onClick={onClose}>Done</button>
        <span className="ed-title">Settings</span>
        <button type="button" className="ed-save" disabled={!formValid || saving} onClick={save}>{saving ? 'Saving…' : 'Save'}</button>
      </header>

      <div className="editor-body">
        <div className="ed-section">Display</div>
        <label className="field"><span>Modelled portfolio value</span>
          <input type="number" inputMode="decimal" min="1" step="1000" value={basis}
            onChange={(e) => setBasisInput(e.target.value)} placeholder="e.g. 1000000" />
        </label>
        <p className="ed-hint">
          Every model is displayed as if this amount were invested — holdings show as weight × this value.
          It’s a display preference only (models store target weights, not dollars), saved on this device.
          {basisValid && ` Currently: ${money(basisN)}.`}
        </p>

        <div className="ed-section">Price drop alerts</div>
        {loadErr && <div className="banner">Couldn’t load alert settings — {loadErr}</div>}
        {loaded && status?.checkStale && (
          <div className="banner alert-stale" role="status">
            No successful alert check in over 2 hours. The free server sleeps when it is idle, so price alerts are not being watched. Confirm the keep-alive and alert cron jobs are still enabled.
          </div>
        )}
        <div className="switch-row">
          <div>
            <div className="switch-label">Alerts {enabled ? 'on' : 'off'}</div>
            <p className="ed-hint">When off, breaches are still tracked. Email waits until you turn alerts back on.</p>
          </div>
          <button type="button" role="switch" aria-checked={enabled} aria-label="Price drop alerts"
            className={`switch${enabled ? ' on' : ''}`} onClick={() => setEnabled((v) => !v)}>
            <span />
          </button>
        </div>

        <label className="field"><span>Drawdown threshold (%)</span>
          <input type="number" inputMode="decimal" min="1" max="90" step="0.5" value={threshold}
            onChange={(e) => setThreshold(e.target.value)} />
        </label>
        {!thresholdValid && <p className="field-error">Threshold must be between 1 and 90.</p>}
        <p className="ed-hint">
          A holding alerts when its price is this far below the 52-week high. It clears only after it climbs back by an extra 2 percentage points, so a small bounce doesn’t flap the alert.
        </p>

        <label className="field"><span>Alert email</span>
          <input type="email" inputMode="email" autoComplete="email" value={email}
            onChange={(e) => setEmail(e.target.value)} placeholder="mikemmorgan@gmail.com" />
        </label>
        {email.length > 0 && !emailValid && <p className="field-error">Enter a valid email.</p>}
        <p className="ed-hint">
          One email per holding when it first breaches. It is not resent while the holding stays breached. Delivery uses the Resend HTTPS API from the server (not SMTP). The free onboarding sender can only deliver to the Resend account owner.
        </p>
        {!loaded && <p className="ed-hint">Loading saved settings…</p>}
        {loaded && status && !status.emailConfigured && (
          <div className="data-warn">
            <span>Email is not configured on the server. Breaches are saved as “pending - email not configured” and retried on the next check.</span>
          </div>
        )}
        {saveMsg && <p className={saveMsg === 'Saved' ? 'save-ok' : 'field-error'}>{saveMsg}</p>}

        <div className="alert-actions">
          <button type="button" className="rp-run" disabled={checking || refreshing} onClick={checkNow}>
            {checking ? 'Checking…' : 'Check now'}
          </button>
          <button type="button" className="rp-run alert-secondary" disabled={checking || refreshing} onClick={refreshPricesNow}>
            {refreshing ? 'Refreshing…' : 'Refresh prices now'}
          </button>
          <button type="button" className="rp-run alert-secondary" disabled={testing || !alertValid} onClick={sendTest}>
            {testing ? 'Sending…' : 'Send test email'}
          </button>
        </div>
        {checkMsg && <p className="ed-hint">{checkMsg}</p>}
        {refreshMsg && <p className="ed-hint">{refreshMsg}</p>}
        {refreshResults?.length > 0 && (
          <ul className="ed-hint" style={{ marginTop: 0, paddingLeft: '1.2rem' }}>
            {refreshResults.map((line) => <li key={line.key}>{line.text}</li>)}
          </ul>
        )}
        {testMsg && (
          <div className={testMsg.ok ? 'save-ok' : 'data-warn'}>
            <span>{testMsg.ok ? testMsg.text : testMsg.text}</span>
          </div>
        )}

        <div className="ed-section">Breached now</div>
        <p className="ed-hint">
          Last check: {status?.lastCheckAt ? formatWhen(status.lastCheckAt) : 'not yet'}
          {status?.lastCheckDurationMs != null ? `, ${formatDuration(status.lastCheckDurationMs)}` : ''}
          {status?.lastCheckError ? `. Error: ${status.lastCheckError}` : '.'}
          {status?.checkRunning ? ' A check is running now.' : ''}
        </p>
        {active.length === 0 && <p className="ed-hint">No holdings are through the drawdown threshold.</p>}
        <div className="nav-list">
          {active.map((a) => (
            <article key={a.instrumentId} className="nav-card alert-card">
              <div className="nav-card-top">
                <div>
                  <div className="alert-sym">{a.symbol}</div>
                  <div className="nav-models">{a.name}</div>
                </div>
                <div className="alert-dd neg">{formatDd(a.currentDrawdown)}</div>
              </div>
              <p className="alert-basis">{a.basisLabel}</p>
              <p className="nav-meta">
                High {formatPx(a.referencePrice, a.currency)} on {a.referenceDate || '—'}
                {' · '}now {formatPx(a.currentPrice, a.currency)}
                {' · '}Price as of {a.priceAsOf || '—'}
              </p>
              <p className="nav-models">Held in {modelNames(a.models)}</p>
              <p className="nav-meta">
                {a.lastNotifiedAt
                  ? `Notified ${formatWhen(a.lastNotifiedAt)}`
                  : `Email pending${a.notifyDetail ? ` — ${a.notifyDetail}` : ''}`}
              </p>
              {(a.stale || a.lastEvalNote === 'Data stale' || a.notifyDetail === 'breach pending fresh data') && (
                <div className="data-warn">
                  <span>
                    Data stale — Price as of {a.priceAsOf || '—'} is more than 5 days old.
                    {a.notifyDetail === 'breach pending fresh data'
                      ? ' Breach pending fresh data; no new email until a newer close is cached.'
                      : ' Drawdown will not trigger a new breach email until a newer close is cached.'}
                  </span>
                </div>
              )}
              {a.lastEvalNote && a.lastEvalNote !== 'Data stale' && <p className="nav-models">{a.lastEvalNote}</p>}
            </article>
          ))}
        </div>

        <div className="ed-section">Recent alerts</div>
        {history.length === 0 && <p className="ed-hint">No alert history yet.</p>}
        <div className="nav-list">
          {history.map((h) => (
            <article key={h.id} className="nav-card">
              <div className="nav-card-top">
                <div>
                  <div className="alert-sym">{h.symbol}</div>
                  <div className="nav-models">{h.kind}{h.detail ? ` — ${h.detail}` : ''}</div>
                </div>
                <div className="nav-meta">{formatWhen(h.at)}</div>
              </div>
              {h.drawdown != null && <p className="nav-meta">Drawdown {formatDd(h.drawdown)}</p>}
            </article>
          ))}
        </div>

        <div className="ed-section">Politician trade alerts</div>
        <p className="ed-hint">
          One email per refresh when a new disclosed trade is stored. It goes to the alert email above. The first backfill does not mail the history. Spouse, joint, and child trades are included and labeled.
        </p>
        <div className="switch-row">
          <div>
            <div className="switch-label">Trade alerts {ptrSettings?.politicianAlertsEnabled === false ? 'off' : 'on'}</div>
          </div>
          <button type="button" role="switch" aria-label="Politician trade alerts"
            aria-checked={ptrSettings?.politicianAlertsEnabled !== false}
            className={`switch${ptrSettings?.politicianAlertsEnabled !== false ? ' on' : ''}`}
            onClick={() => savePtr({ politicianAlertsEnabled: ptrSettings?.politicianAlertsEnabled === false })}
          ><span /></button>
        </div>
        <div className="switch-row">
          <div>
            <div className="switch-label">Held tickers only</div>
            <p className="ed-hint">Limit the digest to tickers in the current version of your models.</p>
          </div>
          <button type="button" role="switch" aria-label="Held tickers only"
            aria-checked={ptrSettings?.politicianAlertsHeldOnly === true}
            className={`switch${ptrSettings?.politicianAlertsHeldOnly ? ' on' : ''}`}
            onClick={() => savePtr({ politicianAlertsHeldOnly: !ptrSettings?.politicianAlertsHeldOnly })}
          ><span /></button>
        </div>
        {ptrNote && <p className="ed-hint">{ptrNote}</p>}

        <div className="ed-section">Liquidity alerts</div>
        <p className="ed-hint">
          Emails go to the alert email above when weekly Fed Net Liquidity moves by the dollar or percent threshold, or when the regime shifts. A regime shift is a cross of the 13-week average, or a year over year growth sign flip. Each weekly WALCL release sends at most one email per trigger type.
        </p>
        <div className="switch-row">
          <div>
            <div className="switch-label">Liquidity alerts {liqSettings?.liquidityAlertsEnabled === false ? 'off' : 'on'}</div>
          </div>
          <button type="button" role="switch" aria-label="Liquidity alerts"
            aria-checked={liqSettings?.liquidityAlertsEnabled !== false}
            className={`switch${liqSettings?.liquidityAlertsEnabled !== false ? ' on' : ''}`}
            onClick={() => saveLiq({ liquidityAlertsEnabled: liqSettings?.liquidityAlertsEnabled === false })}
          ><span /></button>
        </div>
        <div className="switch-row">
          <div>
            <div className="switch-label">Big weekly move</div>
            <p className="ed-hint">Alert when the weekly change is at least the billion or percent threshold.</p>
          </div>
          <button type="button" role="switch" aria-label="Big weekly move"
            aria-checked={liqSettings?.bigMoveEnabled !== false}
            className={`switch${liqSettings?.bigMoveEnabled !== false ? ' on' : ''}`}
            onClick={() => saveLiq({ bigMoveEnabled: liqSettings?.bigMoveEnabled === false })}
          ><span /></button>
        </div>
        <label className="field"><span>Weekly move threshold ($B)</span>
          <input type="number" inputMode="decimal" min="1" max="2000" step="1" value={liqBillions}
            onChange={(e) => setLiqBillions(e.target.value)}
            onBlur={() => saveLiq({ bigMoveBillions: Number(liqBillions) })} />
        </label>
        <label className="field"><span>Weekly move threshold (%)</span>
          <input type="number" inputMode="decimal" min="0.1" max="50" step="0.1" value={liqPct}
            onChange={(e) => setLiqPct(e.target.value)}
            onBlur={() => saveLiq({ bigMovePct: Number(liqPct) })} />
        </label>
        <div className="switch-row">
          <div>
            <div className="switch-label">Regime shift</div>
            <p className="ed-hint">Alert when net liquidity crosses its 13-week average, or when year over year growth flips sign.</p>
          </div>
          <button type="button" role="switch" aria-label="Regime shift"
            aria-checked={liqSettings?.regimeShiftEnabled !== false}
            className={`switch${liqSettings?.regimeShiftEnabled !== false ? ' on' : ''}`}
            onClick={() => saveLiq({ regimeShiftEnabled: liqSettings?.regimeShiftEnabled === false })}
          ><span /></button>
        </div>
        <p className="ed-hint">
          Last checked: {liqStatus?.lastCheckedAt ? formatWhen(liqStatus.lastCheckedAt) : 'not yet'}.
          Last alert sent: {liqStatus?.lastAlertSentAt ? formatWhen(liqStatus.lastAlertSentAt) : 'none'}.
          {liqStatus?.lastAlertError ? ` Last email error: ${liqStatus.lastAlertError}.` : ''}
        </p>
        {liqNote && <p className="ed-hint">{liqNote}</p>}

        <div className="ed-section">Dollar alerts</div>
        <p className="ed-hint">
          Emails go to the alert email above when the dollar index closes above its 2022 high, the dollar makes a big weekly move, USD/CAD breaks its trailing 52-week high, EM corporate spreads widen sharply, or gold breaks down. A condition emails once and stays quiet until it clears. The weekly move can email again on a later observation date.
        </p>
        <div className="switch-row">
          <div>
            <div className="switch-label">Dollar alerts {dolSettings?.dollarAlertsEnabled === false ? 'off' : 'on'}</div>
          </div>
          <button type="button" role="switch" aria-label="Dollar alerts"
            aria-checked={dolSettings?.dollarAlertsEnabled !== false}
            className={`switch${dolSettings?.dollarAlertsEnabled !== false ? ' on' : ''}`}
            onClick={() => saveDol({ dollarAlertsEnabled: dolSettings?.dollarAlertsEnabled === false })}
          ><span /></button>
        </div>
        <div className="switch-row">
          <div>
            <div className="switch-label">2022 high close</div>
            <p className="ed-hint">Alert when the shown dollar index closes above its 2022 high. Leave the threshold at 0 to use the series high, about 114 for DXY.</p>
          </div>
          <button type="button" role="switch" aria-label="2022 high close"
            aria-checked={dolSettings?.dxyHighEnabled !== false}
            className={`switch${dolSettings?.dxyHighEnabled !== false ? ' on' : ''}`}
            onClick={() => saveDol({ dxyHighEnabled: dolSettings?.dxyHighEnabled === false })}
          ><span /></button>
        </div>
        <label className="field"><span>2022 high threshold (0 = series high)</span>
          <input type="number" inputMode="decimal" min="0" max="250" step="0.01" value={dolHigh}
            onChange={(e) => setDolHigh(e.target.value)}
            onBlur={() => saveDol({ dxyHighLevel: Number(dolHigh) })} />
        </label>
        <div className="switch-row">
          <div>
            <div className="switch-label">Big weekly dollar move</div>
            <p className="ed-hint">Alert when the 1-week change is at least this percent, up or down.</p>
          </div>
          <button type="button" role="switch" aria-label="Big weekly dollar move"
            aria-checked={dolSettings?.weeklyMoveEnabled !== false}
            className={`switch${dolSettings?.weeklyMoveEnabled !== false ? ' on' : ''}`}
            onClick={() => saveDol({ weeklyMoveEnabled: dolSettings?.weeklyMoveEnabled === false })}
          ><span /></button>
        </div>
        <label className="field"><span>Weekly dollar move threshold (%)</span>
          <input type="number" inputMode="decimal" min="0.1" max="50" step="0.1" value={dolWeekly}
            onChange={(e) => setDolWeekly(e.target.value)}
            onBlur={() => saveDol({ weeklyMovePct: Number(dolWeekly) })} />
        </label>
        <div className="switch-row">
          <div>
            <div className="switch-label">USD/CAD 52-week breakout</div>
            <p className="ed-hint">Alert when USD/CAD closes above its trailing 52-week high, which is a weaker CAD.</p>
          </div>
          <button type="button" role="switch" aria-label="USD/CAD 52-week breakout"
            aria-checked={dolSettings?.usdcadBreakoutEnabled !== false}
            className={`switch${dolSettings?.usdcadBreakoutEnabled !== false ? ' on' : ''}`}
            onClick={() => saveDol({ usdcadBreakoutEnabled: dolSettings?.usdcadBreakoutEnabled === false })}
          ><span /></button>
        </div>
        <div className="switch-row">
          <div>
            <div className="switch-label">EM spread stress</div>
            <p className="ed-hint">Alert when the EM corporate OAS widens by at least this many basis points over 4 weeks.</p>
          </div>
          <button type="button" role="switch" aria-label="EM spread stress"
            aria-checked={dolSettings?.emStressEnabled !== false}
            className={`switch${dolSettings?.emStressEnabled !== false ? ' on' : ''}`}
            onClick={() => saveDol({ emStressEnabled: dolSettings?.emStressEnabled === false })}
          ><span /></button>
        </div>
        <label className="field"><span>EM spread widening (bp, 4-week)</span>
          <input type="number" inputMode="decimal" min="1" max="500" step="1" value={dolEm}
            onChange={(e) => setDolEm(e.target.value)}
            onBlur={() => saveDol({ emSpreadWidenBps: Number(dolEm) })} />
        </label>
        <div className="switch-row">
          <div>
            <div className="switch-label">Gold breakdown</div>
            <p className="ed-hint">Alert when gold closes below its 200-day average, or falls at least this percent from its 52-week high.</p>
          </div>
          <button type="button" role="switch" aria-label="Gold breakdown"
            aria-checked={dolSettings?.goldBreakdownEnabled !== false}
            className={`switch${dolSettings?.goldBreakdownEnabled !== false ? ' on' : ''}`}
            onClick={() => saveDol({ goldBreakdownEnabled: dolSettings?.goldBreakdownEnabled === false })}
          ><span /></button>
        </div>
        <label className="field"><span>Gold drawdown threshold (%)</span>
          <input type="number" inputMode="decimal" min="1" max="80" step="1" value={dolGold}
            onChange={(e) => setDolGold(e.target.value)}
            onBlur={() => saveDol({ goldDrawdownPct: Number(dolGold) })} />
        </label>
        <p className="ed-hint">
          Last checked: {dolStatus?.lastCheckedAt ? formatWhen(dolStatus.lastCheckedAt) : 'not yet'}.
          Last alert sent: {dolStatus?.lastAlertSentAt ? formatWhen(dolStatus.lastAlertSentAt) : 'none'}.
          {dolStatus?.lastAlertError ? ` Last email error: ${dolStatus.lastAlertError}.` : ''}
        </p>
        {dolNote && <p className="ed-hint">{dolNote}</p>}
      </div>
    </div>
  );
}
