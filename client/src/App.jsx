import React, { useEffect, useState, useCallback } from 'react';
import { api } from './api.js';
import Dashboard from './Dashboard.jsx';
import EntryForm from './EntryForm.jsx';
import Returns from './Returns.jsx';
import Accounts from './Accounts.jsx';
import Income from './Income.jsx';
import Savings from './Savings.jsx';
import Budgets from './Budgets.jsx';
import Shopping from './Shopping.jsx';
import History from './History.jsx';
import Settings from './Settings.jsx';

const TABS = [
  ['dashboard', 'Dashboard'],
  ['accounts', 'Accounts'],
  ['entry', 'Spending'],
  ['income', 'Income'],
  ['savings', 'Savings'],
  ['budgets', 'Budgets'],
  ['shopping', 'Shopping List'],
  ['history', 'History & Export'],
  ['settings', 'Items & Categories'],
];

export default function App() {
  const [tab, setTab] = useState('dashboard');
  const [config, setConfig] = useState({ categories: [], items: [], units: [], accounts: [] });
  const [error, setError] = useState('');
  const [prefill, setPrefill] = useState(null); // rows sent from the shopping list to the spending form

  const reload = useCallback(async () => {
    try { setConfig(await api.config()); setError(''); }
    catch (e) { setError('Cannot reach the server. Is it running? ' + e.message); }
  }, []);

  useEffect(() => { reload(); }, [reload]);

  const sendToEntry = (rows, period) => { setPrefill({ rows, period, at: Date.now() }); setTab('entry'); };

  return (
    <div className="app">
      <header>
        <h1>Household Budget <span className="ver">v2.0</span></h1>
        <nav>
          {TABS.map(([k, label]) => (
            <button key={k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{label}</button>
          ))}
        </nav>
      </header>
      {error && <div className="banner error">{error}</div>}
      <main>
        {tab === 'dashboard' && <Dashboard goTo={setTab} />}
        {/* Kept mounted (just hidden) so rows you have typed but not saved are not lost when you switch tabs. */}
        <div hidden={tab !== 'entry'}>
          <EntryForm config={config} reloadConfig={reload} prefill={prefill} onPrefillUsed={() => setPrefill(null)} />
          <Returns active={tab === 'entry'} config={config} />
        </div>
        <div hidden={tab !== 'income'}><Income active={tab === 'income'} config={config} /></div>
        {tab === 'accounts' && <Accounts config={config} reloadConfig={reload} />}
        {tab === 'savings' && <Savings />}
        {tab === 'budgets' && <Budgets config={config} reloadConfig={reload} />}
        {tab === 'shopping' && <Shopping config={config} sendToEntry={sendToEntry} />}
        {tab === 'history' && <History config={config} />}
        {tab === 'settings' && <Settings config={config} reload={reload} />}
      </main>
    </div>
  );
}
