import React, { useEffect, useRef, useState } from 'react';
import { api, money, today, round2 } from './api.js';
import AccountSelect from './AccountSelect.jsx';

const TYPES = { checking: 'Checking', savings: 'Savings', credit: 'Credit card', cash: 'Cash', other: 'Other' };
const KINDS = { spending: 'Spending', refund: 'Refund', income: 'Income', transfer: 'Transfer' };
const isCredit = (a) => a.type === 'credit';
// Credit cards are stored as a negative balance and shown as an amount owed.
const showBalance = (a, b) => (isCredit(a) && b ? `${money(Math.abs(b))} ${b < 0 ? 'owed' : 'in credit'}` : money(b));
const blankAccount = () => ({ name: '', type: 'checking', amount: '', start_date: today() });
const toForm = (a) => ({ name: a.name, type: a.type, amount: isCredit(a) ? -a.opening_balance + 0 : a.opening_balance, start_date: a.start_date });
const toAccount = (f) => ({ name: f.name, type: f.type, start_date: f.start_date, opening_balance: (Number(f.amount) || 0) * (f.type === 'credit' ? -1 : 1) + 0 });

export default function Accounts({ config, reloadConfig }) {
  const [list, setList] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [adding, setAdding] = useState(null); // the new account form, when open
  const [move, setMove] = useState({ from_account_id: '', to_account_id: '', amount: '', transfer_date: today(), note: '' });
  const [msg, setMsg] = useState(null);

  const load = async () => setList(await api.accounts());
  useEffect(() => { load().catch((e) => setMsg({ type: 'error', text: e.message })); }, []);
  const busy = useRef(false); // a double click must not record a transfer twice
  const run = async (fn, ok) => {
    if (busy.current) return;
    busy.current = true;
    try { await fn(); await load(); await reloadConfig(); setMsg(ok ? { type: 'ok', text: ok } : null); }
    catch (e) { setMsg({ type: 'error', text: e.message }); }
    busy.current = false;
  };

  if (openId) return <Statement id={openId} back={() => { setOpenId(null); setMsg(null); load(); }} reloadConfig={reloadConfig} />;
  if (!list) return msg ? <div className={`banner ${msg.type}`}>{msg.text}</div> : <div className="card muted">Loading…</div>;

  const open = list.filter((a) => a.active), closed = list.filter((a) => !a.active);
  const have = round2(open.filter((a) => !isCredit(a)).reduce((s, a) => s + a.balance, 0));
  const owed = round2(open.filter(isCredit).reduce((s, a) => s - a.balance, 0));
  const net = round2(have - owed);
  const setM = (k) => (e) => setMove({ ...move, [k]: e.target.value });

  return (
    <>
      <section className="card">
        <div className="panel-head">
          <h2>Accounts</h2>
          {!adding && <button className="primary" onClick={() => setAdding(blankAccount())}>+ Add account</button>}
        </div>
        <p className="muted small">Click an account to see its statement. Spending, income, refunds and transfers change the balance by themselves.</p>
        {adding && (
          <AccountForm form={adding} setForm={setAdding} onCancel={() => setAdding(null)} saveLabel="Add account"
            onSave={() => run(async () => { await api.addAccount(toAccount(adding)); setAdding(null); }, 'Account added.')} />
        )}
        {msg && <div className={`banner ${msg.type}`}>{msg.text}</div>}
        {open.length > 0 && (
          <div className="summary accounts-summary">
            <div className="stat"><span>Money you have</span><strong>{money(have)}</strong></div>
            <div className="stat"><span>Owed on credit cards</span><strong>{money(owed)}</strong></div>
            <div className="stat"><span>Total after what you owe</span><strong className={net < 0 ? 'bad' : ''}>{money(net)}</strong></div>
          </div>
        )}
        <div className="accounts">
          {!open.length && !adding && <p className="muted">No accounts yet. Add your checking account, savings account, credit card or cash to start.</p>}
          {open.map((a) => (
            <button key={a.id} className="account" onClick={() => setOpenId(a.id)}>
              <span className="muted small">{TYPES[a.type]}</span>
              <strong>{a.name}</strong>
              <span className={`big ${a.balance < 0 && !isCredit(a) ? 'bad' : ''}`}>{showBalance(a, a.balance)}</span>
            </button>
          ))}
        </div>
        {closed.length > 0 && (
          <details>
            <summary className="small muted">Closed accounts ({closed.length})</summary>
            {closed.map((a) => (
              <div key={a.id} className="closed-row"><span>{a.name} <span className="muted">· {TYPES[a.type]} · {showBalance(a, a.balance)}</span></span>
                <button className="link" onClick={() => setOpenId(a.id)}>Statement</button>
                <button className="link" onClick={() => run(() => api.updateAccount(a.id, { active: 1 }), `${a.name} is open again.`)}>Reopen</button></div>
            ))}
          </details>
        )}
      </section>

      {open.length > 1 && (
        <section className="card transfer">
          <h3>Transfer between accounts</h3>
          <p className="muted small">Moves money between your own accounts, such as checking to savings, or checking to a credit card to pay it. It does not count as spending or income.</p>
          <div className="toolbar">
            <label>From <AccountSelect label="Transfer from" accounts={config.accounts} value={move.from_account_id} onChange={(v) => setMove({ ...move, from_account_id: v })} /></label>
            <label>To <AccountSelect label="Transfer to" accounts={(config.accounts || []).filter((a) => String(a.id) !== move.from_account_id)}
              value={move.to_account_id === move.from_account_id ? '' : move.to_account_id} onChange={(v) => setMove({ ...move, to_account_id: v })} /></label>
            <label>Amount <input className="num" type="number" min="0" step="0.01" placeholder="0.00" value={move.amount} onChange={setM('amount')} /></label>
            <label>Date <input type="date" value={move.transfer_date} onChange={setM('transfer_date')} /></label>
            <label>Note <input value={move.note} placeholder="optional" onChange={setM('note')} /></label>
            <button className="primary" onClick={() => run(async () => { await api.addTransfer(move); setMove({ ...move, amount: '', note: '' }); }, `Transferred ${money(move.amount)}.`)}>Transfer</button>
          </div>
        </section>
      )}
    </>
  );
}

function AccountForm({ form, setForm, onSave, onCancel, saveLabel }) {
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const credit = form.type === 'credit';
  return (
    <div className="account-form">
      <div className="toolbar">
        <label>Name <input autoFocus value={form.name} placeholder={credit ? 'e.g. Visa' : 'e.g. Everyday account'} onChange={set('name')} /></label>
        <label>Type <select value={form.type} onChange={set('type')}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label>{credit ? 'Amount you owe' : 'Starting amount'} <input className="num" type="number" step="0.01" placeholder="0.00" value={form.amount} onChange={set('amount')} /></label>
        <label>Start date <input type="date" value={form.start_date} onChange={set('start_date')} /></label>
        <button className="primary" onClick={onSave}>{saveLabel}</button>
        <button className="ghost" onClick={onCancel}>Cancel</button>
      </div>
      <p className="muted small">Enter the amount at the beginning of the start date. Entries dated before it are already part of that amount, so they do not change the balance.</p>
    </div>
  );
}

const pad = (n) => String(n).padStart(2, '0');
const monthRange = (d) => [`${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`,
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())}`];

function Statement({ id, back, reloadConfig }) {
  const now = new Date();
  const [range, setRange] = useState(monthRange(now));
  const [s, setS] = useState(null);
  const [edit, setEdit] = useState(null);
  const [error, setError] = useState('');

  const load = async () => {
    try { setS(await api.statement(id, { from: range[0], to: range[1] })); setError(''); } catch (e) { setError(e.message); }
  };
  useEffect(() => { load(); }, [id, range]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (fn, then = load) => {
    try { await fn(); await reloadConfig(); await then(); } catch (e) { setError(e.message); }
  };
  if (!s) return error ? <div className="banner error">{error}</div> : <div className="card muted">Loading…</div>;

  const a = s.account;
  const close = () => confirm(a.movements ? `Close "${a.name}"? Its history is kept and you can reopen it later.` : `Delete "${a.name}"? It has no entries.`)
    && run(() => api.closeAccount(a.id), back);

  return (
    <section className="card">
      <button className="link" onClick={back}>← All accounts</button>
      <div className="panel-head">
        <div><h2>{a.name}</h2><span className="muted small">{TYPES[a.type]}{!a.active && ' · closed'}</span></div>
        <span>
          <button className="ghost" onClick={() => setEdit(toForm(a))}>Edit account</button>{' '}
          {!!a.active && <button className="ghost" onClick={close}>{a.movements ? 'Close account' : 'Delete account'}</button>}
        </span>
      </div>
      {edit && <AccountForm form={edit} setForm={setEdit} saveLabel="Save" onCancel={() => setEdit(null)}
        onSave={() => run(async () => { await api.updateAccount(a.id, toAccount(edit)); setEdit(null); })} />}
      {error && <div className="banner error">{error}</div>}

      <div className="summary accounts-summary">
        <div className="stat"><span>Balance</span><strong className={a.balance < 0 && !isCredit(a) ? 'bad' : ''}>{showBalance(a, a.balance)}</strong></div>
        <div className="stat"><span>{isCredit(a) ? 'Payments and refunds' : 'Money in'}, this period</span><strong>{money(s.money_in)}</strong></div>
        <div className="stat"><span>{isCredit(a) ? 'Charges' : 'Money out'}, this period</span><strong>{money(s.money_out)}</strong></div>
      </div>

      <div className="toolbar">
        <label>From <input type="date" value={range[0]} onChange={(e) => setRange([e.target.value, range[1]])} /></label>
        <label>To <input type="date" value={range[1]} onChange={(e) => setRange([range[0], e.target.value])} /></label>
        <button className="ghost" onClick={() => setRange(monthRange(now))}>This month</button>
        <button className="ghost" onClick={() => setRange(monthRange(new Date(now.getFullYear(), now.getMonth() - 1, 1)))}>Last month</button>
        <button className="ghost" onClick={() => setRange([`${now.getFullYear()}-01-01`, `${now.getFullYear()}-12-31`])}>This year</button>
        <button className="ghost" onClick={() => setRange(['', ''])}>All time</button>
      </div>

      <div className="table-wrap">
        <table>
          <thead><tr><th>Date</th><th>Type</th><th>Details</th><th>Note</th><th className="num">{isCredit(a) ? 'Payment / refund' : 'Money in'}</th>
            <th className="num">{isCredit(a) ? 'Charge' : 'Money out'}</th><th className="num">Balance</th><th /></tr></thead>
          {s.not_started ? (
            <tbody><tr><td colSpan={8} className="muted center">This account starts on {a.start_date}, after these dates.</td></tr></tbody>
          ) : (
          <tbody>
            <tr className="statement-edge"><td>{s.broughtForward ? s.from : a.start_date}</td>
              <td colSpan={5}>{s.broughtForward ? 'Balance brought forward' : 'Starting amount'}</td>
              <td className="num">{showBalance(a, s.opening)}</td><td /></tr>
            {s.rows.map((r) => (
              <tr key={`${r.kind}-${r.id}`}>
                <td>{r.date}</td><td>{KINDS[r.kind]}</td><td>{r.description}</td><td className="muted">{r.note}</td>
                <td className="num">{r.amount > 0 && money(r.amount)}</td><td className="num">{r.amount < 0 && money(-r.amount)}</td>
                <td className="num">{showBalance(a, r.balance)}</td>
                <td>{r.kind === 'transfer' && <button className="icon" title="Delete transfer"
                  onClick={() => confirm('Delete this transfer? Both accounts are updated.') && run(() => api.deleteTransfer(r.id))}>✕</button>}</td>
              </tr>
            ))}
            {s.rows.length === 0 && <tr><td colSpan={8} className="muted center">Nothing in this period.</td></tr>}
            <tr className="statement-edge"><td>{s.to}</td><td colSpan={3}>Closing balance</td>
              <td className="num">{money(s.money_in)}</td><td className="num">{money(s.money_out)}</td>
              <td className="num">{showBalance(a, s.closing)}</td><td /></tr>
          </tbody>
          )}
        </table>
      </div>
      <p className="muted small">Each spending slip is one line. Change spending in History &amp; Export, and income in Income.
        {s.before_start > 0 && ` ${s.before_start} earlier line(s) dated before ${a.start_date} are not listed: they are already part of the starting amount.`}</p>
    </section>
  );
}
