import React, { useEffect, useMemo, useState } from 'react';
import { api, money } from './api.js';

let seq = 0;
const blankNew = () => ({ key: ++seq, category_id: '', item_id: '', new_item_name: '', quantity: 1, unit: '', unit_price: '', frequency: 'monthly' });
// Items bought now and then ('other' in the item list) have no frequency in the budget.
const budgetFrequency = (item) => (item?.frequency === 'other' ? '' : item?.frequency || 'monthly');
// Same rule as the server: amount = qty × price (to the cent); yearly = amount × 12 for monthly items;
// monthly = yearly ÷ 12. No frequency counts once in the year.
const amounts = (r) => {
  const a = Math.round(((Number(r.quantity) || 0) * (Number(r.unit_price) || 0) + Number.EPSILON) * 100) / 100;
  const y = r.frequency === 'monthly' ? a * 12 : a;
  return { m: y / 12, y };
};

export default function Budgets({ config, reloadConfig }) {
  const [plan, setPlan] = useState([]);
  const [newRows, setNewRows] = useState([]);
  const [picker, setPicker] = useState(false);
  const [msg, setMsg] = useState(null);

  const load = async () => setPlan(await api.budgetItems());
  useEffect(() => { load().catch((e) => setMsg({ type: 'error', text: e.message })); }, []);

  const run = async (fn, ok) => {
    try { const r = await fn(); if (Array.isArray(r)) setPlan(r); else await load(); await reloadConfig(); setMsg(ok ? { type: 'ok', text: ok } : null); }
    catch (e) { setMsg({ type: 'error', text: e.message }); }
  };

  const inPlan = useMemo(() => new Set(plan.map((p) => p.item_id)), [plan]);
  const groups = useMemo(() => {
    const g = new Map();
    plan.forEach((p) => { if (!g.has(p.category_name)) g.set(p.category_name, []); g.get(p.category_name).push(p); });
    return [...g.entries()];
  }, [plan]);
  // Monthly figures come from the server already split to the cent so they add up exactly.
  const totY = plan.reduce((s, p) => s + p.yearlyExact, 0);
  const totM = plan.reduce((s, p) => s + Math.round(p.monthly * 100), 0) / 100;

  // Inline edits of an existing budget line save straight away.
  const patch = (p, change) => {
    setPlan((xs) => xs.map((x) => (x.id === p.id ? { ...x, ...change, ...recalc({ ...x, ...change }) } : x)));
  };
  const recalc = (x) => { const a = amounts(x); return { monthly: a.m, yearly: a.y, yearlyExact: a.y }; };
  const persist = (p) => run(() => api.updateBudgetItem(p.id, p));

  // New rows (Add item)
  const upd = (key, change) => setNewRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...change } : r)));
  const pickItem = (r, value) => {
    if (value === 'other') return upd(r.key, { item_id: 'other' });
    const it = config.items.find((i) => String(i.id) === value);
    upd(r.key, { item_id: value, unit: it?.default_unit || '', quantity: it?.default_qty ?? 1,
      unit_price: it?.default_price ?? '', frequency: budgetFrequency(it) });
  };
  const saveNew = () => run(async () => {
    const rows = newRows.filter((r) => r.item_id);
    if (!rows.length) throw new Error('Choose at least one item.');
    const res = await api.addBudgetItems(rows);
    setNewRows([]);
    return res;
  }, 'Added to your budget.');

  return (
    <>
      <section className="card">
        <div className="toolbar">
          <div>
            <h2>My budget</h2>
            <p className="muted small" style={{ margin: 0, maxWidth: 640 }}>
              Pick the items you want to budget for and set the planned quantity and price. Anything you spend on an
              item that is not here counts as <strong>outside the budget</strong> on the dashboard.
              A monthly item counts 12× in the yearly budget; a yearly item counts 1/12 per month.
              Leave <strong>Every</strong> empty for things you buy now and then: they count once in the year.
            </p>
          </div>
          <span className="spacer" />
          <div className="stat"><span>Monthly budget</span><strong>{money(totM)}</strong></div>
          <div className="stat"><span>Yearly budget</span><strong>{money(totY)}</strong></div>
        </div>
        <div className="toolbar">
          <button className="primary" onClick={() => setNewRows((rs) => [...rs, blankNew()])}>+ Add item</button>
          <button className="ghost" onClick={() => setPicker(!picker)}>{picker ? 'Close list' : 'Add from item list…'}</button>
        </div>
        {msg && <div className={`banner ${msg.type}`}>{msg.text}</div>}

        {picker && <Picker config={config} inPlan={inPlan} onAdd={(rows) => run(async () => { const r = await api.addBudgetItems(rows); setPicker(false); return r; }, `Added ${rows.length} item(s) to your budget.`)} />}

        {newRows.length > 0 && (
          <div className="newrows">
            <table className="entry">
              <thead><tr><th>Category</th><th>Item</th><th className="num">Qty</th><th>Unit</th><th className="num">Price / unit</th><th>Every</th>
                <th className="num">Monthly</th><th className="num">Yearly</th><th /></tr></thead>
              <tbody>
                {newRows.map((r) => {
                  const a = amounts(r);
                  return (
                    <tr key={r.key}>
                      <td><select value={r.category_id} onChange={(e) => upd(r.key, { category_id: e.target.value, item_id: '' })}>
                        <option value="">Select category…</option>
                        {config.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </select></td>
                      <td>
                        <select value={r.item_id} disabled={!r.category_id} onChange={(e) => pickItem(r, e.target.value)}>
                          <option value="">Select item…</option>
                          {config.items.filter((i) => String(i.category_id) === String(r.category_id)).map((i) => (
                            <option key={i.id} value={i.id}>{i.name}{inPlan.has(i.id) ? ' (in budget – will update)' : ''}</option>
                          ))}
                          <option value="other">Other…</option>
                        </select>
                        {r.item_id === 'other' && <input className="other" autoFocus placeholder="New item name"
                          value={r.new_item_name} onChange={(e) => upd(r.key, { new_item_name: e.target.value })} />}
                      </td>
                      <td><input className="num" type="number" min="0" step="any" value={r.quantity} onChange={(e) => upd(r.key, { quantity: e.target.value })} /></td>
                      <td><input className="unit" list="units-b" value={r.unit} onChange={(e) => upd(r.key, { unit: e.target.value })} /></td>
                      <td><input className="num" type="number" min="0" step="0.01" value={r.unit_price} placeholder="0.00" onChange={(e) => upd(r.key, { unit_price: e.target.value })} /></td>
                      <td><Freq value={r.frequency} onChange={(e) => upd(r.key, { frequency: e.target.value })} /></td>
                      <td className="num total">{money(a.m)}</td><td className="num total">{money(a.y)}</td>
                      <td><button className="icon" onClick={() => setNewRows((rs) => rs.filter((x) => x.key !== r.key))}>✕</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div className="actions">
              <button className="ghost" onClick={() => setNewRows([])}>Cancel</button>
              <button className="primary" onClick={saveNew}>Add to budget</button>
            </div>
          </div>
        )}
      </section>

      <section className="card" style={{ marginTop: 16 }}>
        {plan.length === 0 ? (
          <p className="muted center">Your budget is empty. Use <strong>Add from item list…</strong> to pick several items at once, or <strong>+ Add item</strong>.</p>
        ) : (
          <div className="table-wrap"><table className="plan">
            <thead><tr><th>Item</th><th className="num">Qty</th><th>Unit</th><th className="num">Price / unit</th><th>Every</th>
              <th className="num">Monthly</th><th className="num">Yearly</th><th>Note</th><th /></tr></thead>
            {groups.map(([cat, rows]) => (
              <tbody key={cat}>
                <tr className="grp"><td colSpan={5}>{cat}</td>
                  <td className="num">{money(rows.reduce((s, r) => s + Math.round(r.monthly * 100), 0) / 100)}</td>
                  <td className="num">{money(rows.reduce((s, r) => s + r.yearlyExact, 0))}</td><td colSpan={2} /></tr>
                {rows.map((p) => (
                  <tr key={p.id}>
                    <td>{p.item_name}</td>
                    <td className="num"><input className="num" type="number" min="0" step="any" value={p.quantity}
                      onChange={(e) => patch(p, { quantity: e.target.value })} onBlur={() => persist(p)} /></td>
                    <td><input className="unit" list="units-b" value={p.unit || ''} onChange={(e) => patch(p, { unit: e.target.value })} onBlur={() => persist(p)} /></td>
                    <td className="num"><input className="num" type="number" min="0" step="0.01" value={p.unit_price}
                      onChange={(e) => patch(p, { unit_price: e.target.value })} onBlur={() => persist(p)} /></td>
                    <td><Freq value={p.frequency} onChange={(e) => { const n = { ...p, frequency: e.target.value }; patch(p, { frequency: e.target.value }); persist(n); }} /></td>
                    <td className="num total">{money(p.monthly)}</td>
                    <td className="num total">{money(p.yearly)}</td>
                    <td><input value={p.note || ''} placeholder="optional" onChange={(e) => patch(p, { note: e.target.value })} onBlur={() => persist(p)} /></td>
                    <td><button className="icon" title="Remove from budget"
                      onClick={() => confirm(`Remove "${p.item_name}" from your budget? It stays in your item list.`) && run(() => api.deleteBudgetItem(p.id))}>✕</button></td>
                  </tr>
                ))}
              </tbody>
            ))}
            <tfoot><tr><td colSpan={5}><strong>Total budget</strong></td>
              <td className="num grand">{money(totM)}</td><td className="num grand">{money(totY)}</td><td colSpan={2} /></tr></tfoot>
          </table></div>
        )}
        <p className="muted small">Changes save automatically when you leave a field.</p>
      </section>
      <datalist id="units-b">{config.units.map((u) => <option key={u} value={u} />)}</datalist>
    </>
  );
}

// Choose several items from the full list at once; they get each item's default qty, unit, price and frequency.
function Picker({ config, inPlan, onAdd }) {
  const [sel, setSel] = useState({});
  const cats = config.categories.map((c) => ({ ...c, items: config.items.filter((i) => i.category_id === c.id) })).filter((c) => c.items.length);
  const chosen = config.items.filter((i) => sel[i.id]);
  const toggleCat = (c, on) => setSel((s) => ({ ...s, ...Object.fromEntries(c.items.filter((i) => !inPlan.has(i.id)).map((i) => [i.id, on])) }));
  return (
    <div className="picker">
      <div className="shop-cols">
        {cats.map((c) => (
          <div key={c.id} className="shop-group">
            <h4>{c.name} <button className="link" onClick={() => toggleCat(c, !c.items.every((i) => inPlan.has(i.id) || sel[i.id]))}>all / none</button></h4>
            {c.items.map((i) => (
              <label key={i.id} className={`pick-item ${inPlan.has(i.id) ? 'muted' : ''}`}>
                <input type="checkbox" disabled={inPlan.has(i.id)} checked={inPlan.has(i.id) || !!sel[i.id]}
                  onChange={(e) => setSel((s) => ({ ...s, [i.id]: e.target.checked }))} />
                <span>{i.name}</span>
                <span className="muted small">{inPlan.has(i.id) ? 'in budget' : i.default_price != null ? money(i.default_price) : ''}</span>
              </label>
            ))}
          </div>
        ))}
      </div>
      <div className="actions">
        <span className="muted small">Items get their usual quantity and price. You can change them after adding.</span>
        <button className="primary" disabled={!chosen.length} onClick={() => onAdd(chosen.map((i) => ({
          item_id: i.id, quantity: i.default_qty ?? 1, unit: i.default_unit || '', unit_price: i.default_price ?? 0,
          frequency: budgetFrequency(i) })))}>
          Add {chosen.length || ''} selected item{chosen.length === 1 ? '' : 's'}
        </button>
      </div>
    </div>
  );
}

function Freq(props) {
  return <select aria-label="Every" {...props}><option value="" aria-label="No frequency" /><option value="monthly">month</option><option value="yearly">year</option></select>;
}
