import React, { useEffect, useState } from 'react';
import { api, money, today, C } from './api.js';

export default function Savings() {
  const [goals, setGoals] = useState([]);
  const [history, setHistory] = useState([]);
  const [form, setForm] = useState({ name: '', target: '', target_date: '' });
  const [contrib, setContrib] = useState({}); // per goal: {amount, date, note}
  const [edit, setEdit] = useState(null);
  const [msg, setMsg] = useState(null);

  const load = async () => { setGoals(await api.goals()); setHistory(await api.contributions()); };
  useEffect(() => { load().catch((e) => setMsg({ type: 'error', text: e.message })); }, []);

  const run = async (fn, ok) => {
    try { await fn(); await load(); setMsg(ok ? { type: 'ok', text: ok } : null); }
    catch (e) { setMsg({ type: 'error', text: e.message }); }
  };

  const addGoal = () => run(async () => { await api.addGoal(form); setForm({ name: '', target: '', target_date: '' }); }, 'Goal created.');
  const addContrib = (g, sign) => {
    const c = contrib[g.id] || {};
    run(async () => {
      await api.addContribution({ goal_id: g.id, contrib_date: c.date || today(), amount: sign * Math.abs(Number(c.amount)), note: c.note });
      setContrib((x) => ({ ...x, [g.id]: {} }));
    }, sign > 0 ? `Added to ${g.name}.` : `Withdrew from ${g.name}.`);
  };

  const totalSaved = goals.reduce((s, g) => s + g.saved, 0);

  return (
    <>
      <section className="card">
        <h2>Savings goals</h2>
        <p className="muted small">Save toward things like Kurban, Zakat, vacation or school fees. With a target date, the app works out how much to put aside each month.</p>
        <div className="toolbar">
          <label>Goal name <input value={form.name} placeholder="e.g. Kurban 2027" onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          <label>Target amount <input className="num" type="number" min="0" step="0.01" value={form.target} onChange={(e) => setForm({ ...form, target: e.target.value })} /></label>
          <label>Target date (optional) <input type="date" value={form.target_date} onChange={(e) => setForm({ ...form, target_date: e.target.value })} /></label>
          <button className="primary" onClick={addGoal}>Add goal</button>
          <span className="spacer" />
          <div className="stat"><span>Total saved</span><strong>{money(totalSaved)}</strong></div>
        </div>
        {msg && <div className={`banner ${msg.type}`}>{msg.text}</div>}
      </section>

      <div className="goals">
        {goals.length === 0 && <div className="card muted">No goals yet.</div>}
        {goals.map((g) => {
          const c = contrib[g.id] || {};
          const setC = (k) => (e) => setContrib((x) => ({ ...x, [g.id]: { ...c, [k]: e.target.value } }));
          return (
            <section key={g.id} className="card goal">
              {edit?.id === g.id ? (
                <div className="toolbar">
                  <label>Name <input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></label>
                  <label>Target <input className="num" type="number" value={edit.target} onChange={(e) => setEdit({ ...edit, target: e.target.value })} /></label>
                  <label>Date <input type="date" value={edit.target_date || ''} onChange={(e) => setEdit({ ...edit, target_date: e.target.value })} /></label>
                  <button className="primary" onClick={() => run(async () => { await api.updateGoal(g.id, edit); setEdit(null); })}>Save</button>
                  <button className="ghost" onClick={() => setEdit(null)}>Cancel</button>
                </div>
              ) : (
                <div className="goalhead">
                  <h3>{g.name}</h3>
                  <span>
                    <button className="icon" title="Edit" onClick={() => setEdit({ ...g })}>✎</button>
                    <button className="icon" title="Remove" onClick={() => confirm(`Remove goal "${g.name}"? Its history is kept.`) && run(() => api.deleteGoal(g.id))}>✕</button>
                  </span>
                </div>
              )}
              <div className="big"><strong>{money(g.saved)}</strong> <span className="muted">of {money(g.target)}</span></div>
              <div className="track lg"><div style={{ width: `${g.pct}%`, background: C.saved }} /></div>
              <p className="small">
                {g.pct >= 100 ? <span className="good">✓ Goal reached</span> : <>{g.pct.toFixed(0)}% · {money(g.remaining)} to go</>}
                {g.target_date && g.pct < 100 && <> · save <strong>{money(g.per_month)}/month</strong> for {g.months_left} month(s) to reach it by {g.target_date}</>}
              </p>
              <div className="contrib">
                <input className="num" type="number" min="0" step="0.01" placeholder="Amount" value={c.amount || ''} onChange={setC('amount')} />
                <input type="date" value={c.date || today()} onChange={setC('date')} />
                <input placeholder="Note (optional)" value={c.note || ''} onChange={setC('note')} />
                <button className="primary" disabled={!Number(c.amount)} onClick={() => addContrib(g, 1)}>Add</button>
                <button className="ghost" disabled={!Number(c.amount)} onClick={() => addContrib(g, -1)}>Withdraw</button>
              </div>
              <details>
                <summary className="small muted">History ({history.filter((h) => h.goal_id === g.id).length})</summary>
                <table className="compact">
                  <tbody>
                    {history.filter((h) => h.goal_id === g.id).map((h) => (
                      <tr key={h.id}>
                        <td>{h.contrib_date}</td>
                        <td className={`num ${h.amount < 0 ? 'bad' : ''}`}>{money(h.amount)}</td>
                        <td className="muted">{h.note}</td>
                        <td><button className="icon" onClick={() => confirm('Delete this row?') && run(() => api.deleteContribution(h.id))}>✕</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </section>
          );
        })}
      </div>
    </>
  );
}
