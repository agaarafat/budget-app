import React, { useEffect, useState } from 'react';
import { api } from './api.js';
import { TAX_REGIONS, regionTaxes, percent } from '../../shared/tax.js';

const Message = ({ m }) => (m ? <div className={`banner ${m.error ? 'error' : 'ok'}`} role={m.error ? 'alert' : 'status'}>{m.error || m.ok}</div> : null);

// Runs an action and shows its result in the same card.
function useAction() {
  const [m, setM] = useState(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn) => {
    setBusy(true); setM(null);
    try { setM({ ok: await fn() }); } catch (e) { setM({ error: e.message }); } finally { setBusy(false); }
  };
  return { m, busy, run };
}

export default function AppSettings({ onSession, reloadConfig }) {
  const [settings, setSettings] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { api.settings().then(setSettings).catch((e) => setError(e.message)); }, []);
  if (error) return <div className="banner error">{error}</div>;
  if (!settings) return null;
  return (
    <div className="settings">
      <Profile initial={settings.profile} onSession={onSession} />
      <Taxes initial={settings.taxes} reloadConfig={reloadConfig} />
      <LoginSettings initial={settings.login} installed={settings.installed} onSession={onSession} />
      <Backup />
    </div>
  );
}

function Profile({ initial, onSession }) {
  const [p, setP] = useState(initial);
  const { m, busy, run } = useAction();
  const field = (key, label, type = 'text') => (
    <label>{label}<input type={type} value={p[key]} onChange={(e) => setP({ ...p, [key]: e.target.value })} /></label>
  );
  return (
    <form className="card" onSubmit={(e) => { e.preventDefault(); run(async () => { setP(await api.saveProfile(p)); onSession(); return 'User information saved.'; }); }}>
      <h2>User information</h2>
      <p className="muted">Optional. It stays in your own data and backups.</p>
      <div className="fields">{field('name', 'Name')}{field('email', 'Email', 'email')}{field('phone', 'Phone', 'tel')}</div>
      <Message m={m} />
      <div className="actions"><button className="primary" disabled={busy}>Save information</button></div>
    </form>
  );
}

const taxText = (t) => `${t.gst_name} ${percent(t.gst_rate)}${t.qst_rate ? ` + ${t.qst_name} ${percent(t.qst_rate)}` : ''}`;

function Taxes({ initial, reloadConfig }) {
  const own = initial.region === 'custom';
  const pct = (r) => (r ? String(Number((r * 100).toFixed(3))) : '');
  const [f, setF] = useState({ region: initial.region, name1: own ? initial.gst_name : '', rate1: own ? pct(initial.gst_rate) : '',
    name2: own ? initial.qst_name : '', rate2: own ? pct(initial.qst_rate) : '' });
  const { m, busy, run } = useAction();
  const set = (key) => (e) => setF({ ...f, [key]: e.target.value });
  const submit = (e) => {
    e.preventDefault();
    run(async () => { const t = await api.saveTaxes(f); await reloadConfig(); return `Saved. New purchases use ${taxText(t)}.`; });
  };
  return (
    <form className="card" onSubmit={submit}>
      <h2>Sales tax</h2>
      <p className="muted">Choose where you shop. Only new purchases use the change: what you already saved keeps the tax it was charged.</p>
      <div className="fields">
        <label>Province or territory
          <select value={f.region} onChange={set('region')}>
            {TAX_REGIONS.map(([id, name]) => <option key={id} value={id}>{name} ({taxText(regionTaxes(id))})</option>)}
            <option value="custom">Other (enter the taxes)</option>
          </select></label>
        {f.region === 'custom' && <>
          <label>First tax<input placeholder="Name, such as VAT" maxLength={12} value={f.name1} onChange={set('name1')} /></label>
          <label>First tax rate (%)<input type="number" min="0" max="50" step="0.001" value={f.rate1} onChange={set('rate1')} /></label>
          <label>Second tax (optional)<input maxLength={12} value={f.name2} onChange={set('name2')} /></label>
          <label>Second tax rate (%)<input type="number" min="0" max="50" step="0.001" value={f.rate2} onChange={set('rate2')} /></label>
        </>}
      </div>
      <Message m={m} />
      <div className="actions"><button className="primary" disabled={busy}>Save sales tax</button></div>
    </form>
  );
}

function LoginSettings({ initial, installed, onSession }) {
  const [saved, setSaved] = useState(initial);
  const [f, setF] = useState({ username: initial.username, protected: initial.protected, current: '', next: '', repeat: '' });
  const { m, busy, run } = useAction();
  const set = (key) => (e) => setF({ ...f, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const submit = (e) => {
    e.preventDefault();
    run(async () => {
      if (f.next !== f.repeat) throw new Error('The two new passwords are not the same.');
      const r = await api.saveLogin({ username: f.username, protected: f.protected, current_password: f.current, new_password: f.next });
      setSaved(r);
      setF({ username: r.username, protected: r.protected, current: '', next: '', repeat: '' });
      onSession();
      return r.protected ? 'Saved. The app now asks for your username and password.' : 'Saved. The app opens without a password.';
    });
  };
  return (
    <form className="card" onSubmit={submit}>
      <h2>Username and password</h2>
      <label className="check">
        <input type="checkbox" checked={f.protected} onChange={set('protected')} />
        Password protect this app
      </label>
      <p className="muted small">{saved.protected ? 'On: the app asks for the username and password each time it starts.' : 'Off: anyone using this PC can open the app.'}</p>
      <div className="fields">
        <label>Username<input autoComplete="username" value={f.username} onChange={set('username')} /></label>
        {saved.has_password && <label>Current password<input type="password" autoComplete="current-password" value={f.current} onChange={set('current')} /></label>}
        <label>{saved.has_password ? 'New password (empty keeps the current one)' : 'Password (at least 6 characters)'}
          <input type="password" autoComplete="new-password" value={f.next} onChange={set('next')} /></label>
        <label>Repeat {saved.has_password ? 'new ' : ''}password<input type="password" autoComplete="new-password" value={f.repeat} onChange={set('repeat')} /></label>
      </div>
      <p className="muted small">This keeps others out of the app. It does not encrypt the data files on this PC or in your backups. If you forget the password, {installed ? 'open “Reset Household Budget password” in the Windows Start menu' : 'see the README'}.</p>
      <Message m={m} />
      <div className="actions"><button className="primary" disabled={busy}>Save login</button></div>
    </form>
  );
}

function Backup() {
  const [b, setB] = useState(null);
  const [f, setF] = useState(null);
  const { m, busy, run } = useAction();
  const show = (s) => { setB(s); setF({ provider: s.provider, folder: s.provider === 'other' ? s.folder : '', auto: s.auto }); };
  useEffect(() => { run(async () => { show(await api.backup()); return ''; }); }, []);
  if (!b) return <div className="card"><h2>Cloud backup</h2><Message m={m?.error ? m : null} /></div>;

  const cloud = b.clouds.find((c) => c.id === f.provider);
  const changed = f.provider !== b.provider || f.auto !== b.auto || (f.provider === 'other' && f.folder.trim() !== b.folder);
  const restore = (x) => {
    if (!window.confirm(`Replace everything in the app with the backup from ${x.at}?\n\nYour current data is backed up first.`)) return;
    run(async () => {
      const r = await api.restoreBackup(x.id);
      window.alert(`Restored the backup from ${r.at}.\nThe data you had before is in the backup from ${r.before}.`);
      window.location.reload();
      return '';
    });
  };
  return (
    <div className="card wide">
      <h2>Cloud backup</h2>
      <p className="muted">Saves all your data and settings lists (spending, income, accounts, budgets, savings, categories, items and user information) in your cloud folder. The cloud app on this PC then uploads it. Your password is not included.</p>
      <form onSubmit={(e) => { e.preventDefault(); run(async () => { show(await api.saveBackup(f)); return f.auto ? 'Saved, and your data is backed up.' : 'Backup settings saved.'; }); }}>
        <div className="toolbar">
          <label>Save backups to
            <select value={f.provider} onChange={(e) => setF({ ...f, provider: e.target.value, auto: e.target.value ? f.auto : false })}>
              <option value="">Not set up</option>
              {b.clouds.map((c) => <option key={c.id} value={c.id} disabled={!c.path}>{c.name}{c.path ? '' : ' (not found on this PC)'}</option>)}
              <option value="other">Another folder</option>
            </select>
          </label>
          {f.provider === 'other' && (
            <label className="folder">Folder<input placeholder="D:\Backups" value={f.folder} onChange={(e) => setF({ ...f, folder: e.target.value })} /></label>
          )}
          <label className="check">
            <input type="checkbox" disabled={!f.provider} checked={f.auto} onChange={(e) => setF({ ...f, auto: e.target.checked })} />
            Back up automatically
          </label>
          <button className="primary" disabled={busy || !changed}>Save backup settings</button>
          <span className="spacer" />
          <button type="button" className="ghost" disabled={busy || !b.folder || changed}
            onClick={() => run(async () => { const r = await api.backUpNow(); show(r.status); return r.saved ? `Backed up at ${r.at}.` : `Nothing has changed since the last backup (${r.at}).`; })}>Back up now</button>
        </div>
      </form>
      {cloud?.path && <p className="muted small">Folder: {cloud.path}\{b.subfolder}</p>}
      <p className="muted small">Automatic backups run when the app starts and a minute or two after you change something. To use Google Drive or Dropbox, install its desktop app and sign in. Check the cloud app's icon to see that uploads are finished.</p>
      {b.error && !m?.error && <div className="banner error">The last backup failed: {b.error}</div>}
      <Message m={m?.ok || m?.error ? m : null} />
      <h3 className="restore-head">Restore from backup</h3>
      <p className="muted">{b.folder
        ? 'Choose a backup to bring back everything as it was then. Your current data is backed up first, so you can undo it.'
        : 'Choose where backups are saved above and save the settings. The backups in that folder are then listed here, also on a new PC.'}</p>
      {b.folder && (b.backups.length ? (
        <div className="table-wrap backups">
          <table className="compact">
            <thead><tr><th>Backup</th><th className="num">Spending rows</th><th className="num">Income rows</th><th className="num">Accounts</th><th /></tr></thead>
            <tbody>{b.backups.map((x) => (
              <tr key={x.id}><td>{x.at}</td><td className="num">{x.entries}</td><td className="num">{x.income}</td><td className="num">{x.accounts}</td>
                <td className="num"><button className="ghost" disabled={busy} onClick={() => restore(x)}>Restore</button></td></tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p className="muted">No backups yet.</p>)}
    </div>
  );
}
