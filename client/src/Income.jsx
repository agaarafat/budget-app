import React, { useEffect, useMemo, useState } from 'react';
import { api, money, today } from './api.js';
import AccountSelect, { useAccount } from './AccountSelect.jsx';

let seq = 0;
const blank = () => ({ key: ++seq, income_date: today(), source: '', amount: '', note: '' });
const y = new Date().getFullYear();

export default function Income({ active = true, config = {} }) {
  const accounts = config.accounts || [];
  const [account, setAccount] = useAccount(config, 'income'); // used for rows without their own choice
  const [rows, setRows] = useState([blank()]);
  const [sources, setSources] = useState([]);
  const [list, setList] = useState([]);
  const [filter, setFilter] = useState({ from: `${y}-01-01`, to: `${y}-12-31` });
  const [msg, setMsg] = useState(null);
  const [edit, setEdit] = useState(null);

  const load = async () => {
    setList(await api.income(filter));
    setSources(await api.incomeSources());
  };
  useEffect(() => { if (active) load().catch((e) => setMsg({ type: 'error', text: e.message })); }, [filter, active]); // eslint-disable-line

  const update = (key, patch) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const save = async () => {
    try {
      const r = await api.saveIncome(rows.map((r) => ({ ...r, account_id: r.account_id ?? account })));
      setMsg({ type: 'ok', text: `Saved ${r.saved} income row(s).` });
      setRows([blank()]); load();
    } catch (e) { setMsg({ type: 'error', text: e.message }); }
  };
  const saveEdit = async () => {
    try { await api.updateIncome(edit.id, edit); setEdit(null); load(); }
    catch (e) { setMsg({ type: 'error', text: e.message }); }
  };

  const remove = async (id) => {
    if (!confirm('Delete this income row?')) return;
    try { await api.deleteIncome(id); setMsg(null); load(); } catch (e) { setMsg({ type: 'error', text: e.message }); }
  };

  const total = list.reduce((s, r) => s + r.amount, 0);
  const bySource = useMemo(() => {
    const m = {};
    list.forEach((r) => (m[r.source] = (m[r.source] || 0) + r.amount));
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  }, [list]);

  return (
    <>
      <section className="card">
        <h2>Add income</h2>
        <p className="muted small">Salary, Uber, rent received, benefits… Type a new source and it is remembered for next time.</p>
        <table className="entry">
          <thead><tr><th>Date</th><th>Source</th><th className="num">Amount</th>{accounts.length > 0 && <th>Paid into</th>}<th>Note</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td><input type="date" value={r.income_date} onChange={(e) => update(r.key, { income_date: e.target.value })} /></td>
                <td><input list="income-sources" placeholder="Select or type…" value={r.source} onChange={(e) => update(r.key, { source: e.target.value })} /></td>
                <td className="num"><input className="num" type="number" min="0" step="0.01" placeholder="0.00" value={r.amount} onChange={(e) => update(r.key, { amount: e.target.value })} /></td>
                {accounts.length > 0 && <td><AccountSelect label="Paid into" accounts={accounts} value={r.account_id ?? account}
                  onChange={(v) => { update(r.key, { account_id: v }); if (v) setAccount(v); }} /></td>}
                <td><input placeholder="optional" value={r.note} onChange={(e) => update(r.key, { note: e.target.value })} /></td>
                <td><button className="icon" onClick={() => setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.key !== r.key) : [blank()]))}>✕</button></td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr>
            <td colSpan={2}><button className="ghost" onClick={() => setRows((rs) => [...rs, blank()])}>+ Add row</button></td>
            <td className="num grand">{money(rows.reduce((s, r) => s + (Number(r.amount) || 0), 0))}</td><td colSpan={accounts.length ? 3 : 2} />
          </tr></tfoot>
        </table>
        <datalist id="income-sources">{sources.map((s) => <option key={s} value={s} />)}</datalist>
        {msg && <div className={`banner ${msg.type}`}>{msg.text}</div>}
        <div className="actions"><button className="primary" onClick={save}>Save income</button></div>
      </section>

      <section className="card" style={{ marginTop: 16 }}>
        <div className="toolbar">
          <label>From <input type="date" value={filter.from} onChange={(e) => setFilter({ ...filter, from: e.target.value })} /></label>
          <label>To <input type="date" value={filter.to} onChange={(e) => setFilter({ ...filter, to: e.target.value })} /></label>
          <span className="spacer" />
          <div className="stat"><span>Total income</span><strong>{money(total)}</strong></div>
        </div>
        {bySource.length > 0 && (
          <p className="muted">{bySource.map(([s, v]) => `${s}: ${money(v)}`).join('  ·  ')}</p>
        )}
        <div className="table-wrap"><table>
          <thead><tr><th>Date</th><th>Source</th><th className="num">Amount</th><th>Account</th><th>Note</th><th /></tr></thead>
          <tbody>
            {list.length === 0 && <tr><td colSpan={6} className="muted center">No income in this period.</td></tr>}
            {list.map((r) => edit?.id === r.id ? (
              <tr key={r.id} className="editing">
                <td><input type="date" value={edit.income_date} onChange={(e) => setEdit({ ...edit, income_date: e.target.value })} /></td>
                <td><input list="income-sources" value={edit.source} onChange={(e) => setEdit({ ...edit, source: e.target.value })} /></td>
                <td className="num"><input className="num" type="number" step="0.01" value={edit.amount} onChange={(e) => setEdit({ ...edit, amount: e.target.value })} /></td>
                <td><AccountSelect accounts={accounts} value={edit.account_id} current={{ id: r.account_id, name: r.account_name }} onChange={(v) => setEdit({ ...edit, account_id: v })} /></td>
                <td><input value={edit.note || ''} onChange={(e) => setEdit({ ...edit, note: e.target.value })} /></td>
                <td className="nowrap"><button className="icon" onClick={saveEdit}>✓</button><button className="icon" onClick={() => setEdit(null)}>↺</button></td>
              </tr>
            ) : (
              <tr key={r.id}>
                <td>{r.income_date}</td><td>{r.source}</td><td className="num total">{money(r.amount)}</td><td>{r.account_name}</td><td className="muted">{r.note}</td>
                <td className="nowrap">
                  <button className="icon" title="Edit" onClick={() => setEdit({ ...r })}>✎</button>
                  <button className="icon" title="Delete" onClick={() => remove(r.id)}>✕</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table></div>
      </section>
    </>
  );
}
