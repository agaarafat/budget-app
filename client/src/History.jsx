import React, { useEffect, useMemo, useState } from 'react';
import { api, money } from './api.js';

const now = new Date();
const ym = (d) => d.toLocaleDateString('en-CA').slice(0, 7);
const firstOfYear = `${now.getFullYear()}-01-01`;
const lastOfYear = `${now.getFullYear()}-12-31`;

export default function History({ config }) {
  const [filters, setFilters] = useState({ from: firstOfYear, to: lastOfYear, period: '', category: '' });
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);

  const load = async () => {
    try { setRows(await api.entries(filters)); setError(''); } catch (e) { setError(e.message); }
  };
  useEffect(() => { load(); }, [filters]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value }));
  const quick = (from, to) => setFilters((f) => ({ ...f, from, to }));
  const thisMonth = () => {
    const m = ym(now);
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0).toLocaleDateString('en-CA');
    quick(`${m}-01`, end);
  };

  const total = rows.reduce((s, r) => s + r.total, 0);
  const byCat = useMemo(() => {
    const m = {};
    rows.forEach((r) => (m[r.current_category] = (m[r.current_category] || 0) + r.total));
    return Object.entries(m).sort((a, b) => b[1] - a[1]);
  }, [rows]);

  const remove = async (id) => {
    if (!confirm('Delete this entry?')) return;
    await api.deleteEntry(id); load();
  };
  const saveEdit = async () => {
    try { await api.updateEntry(editing.id, editing); setEditing(null); load(); }
    catch (e) { setError(e.message); }
  };

  return (
    <section className="card">
      <div className="toolbar">
        <label>From <input type="date" value={filters.from} onChange={set('from')} /></label>
        <label>To <input type="date" value={filters.to} onChange={set('to')} /></label>
        <label>Period
          <select value={filters.period} onChange={set('period')}>
            <option value="">All</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option>
          </select>
        </label>
        <label>Category
          <select value={filters.category} onChange={set('category')}>
            <option value="">All</option>
            {config.categories.map((c) => <option key={c.id} value={c.name}>{c.name}</option>)}
          </select>
        </label>
        <button className="ghost" onClick={thisMonth}>This month</button>
        <button className="ghost" onClick={() => quick(firstOfYear, lastOfYear)}>This year</button>
        <button className="ghost" onClick={() => quick('', '')}>All time</button>
        <span className="spacer" />
        <a className="button primary" href={api.exportUrl(filters)}>Export to Excel</a>
      </div>

      {error && <div className="banner error">{error}</div>}

      <div className="summary">
        <div className="stat"><span>Total</span><strong>{money(total)}</strong></div>
        <div className="stat"><span>Rows</span><strong>{rows.length}</strong></div>
        <div className="cats">
          {byCat.map(([c, v]) => (
            <div key={c} className="catbar">
              <span>{c}</span>
              <div className="bar"><div style={{ width: `${total ? (v / total) * 100 : 0}%` }} /></div>
              <span className="num">{money(v)}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Date</th><th>Period</th><th>Category</th><th>Item</th><th className="num">Qty</th><th>Unit</th>
              <th className="num">Price / unit</th><th className="num">Total</th><th>Note</th><th /></tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={10} className="muted center">No entries for this filter.</td></tr>}
            {rows.map((r) => editing?.id === r.id ? (
              <tr key={r.id} className="editing">
                <td><input type="date" value={editing.entry_date} onChange={(e) => setEditing({ ...editing, entry_date: e.target.value })} /></td>
                <td><select value={editing.period} onChange={(e) => setEditing({ ...editing, period: e.target.value })}>
                  <option value="monthly">monthly</option><option value="yearly">yearly</option></select></td>
                <td>{r.category_name}</td><td>{r.item_name}</td>
                <td><input className="num" type="number" step="any" value={editing.quantity} onChange={(e) => setEditing({ ...editing, quantity: e.target.value })} /></td>
                <td><input className="unit" list="units-h" value={editing.unit || ''} onChange={(e) => setEditing({ ...editing, unit: e.target.value })} /></td>
                <td><input className="num" type="number" step="0.01" value={editing.unit_price} onChange={(e) => setEditing({ ...editing, unit_price: e.target.value })} /></td>
                <td className="num">{money(editing.quantity * editing.unit_price)}</td>
                <td><input value={editing.note || ''} onChange={(e) => setEditing({ ...editing, note: e.target.value })} /></td>
                <td className="nowrap"><button className="icon" onClick={saveEdit} title="Save">✓</button>
                  <button className="icon" onClick={() => setEditing(null)} title="Cancel">↺</button></td>
              </tr>
            ) : (
              <tr key={r.id}>
                <td>{r.entry_date}</td><td>{r.period}</td><td>{r.category_name}</td><td>{r.item_name}</td>
                <td className="num">{r.quantity}</td><td>{r.unit}</td>
                <td className="num">{money(r.unit_price)}</td><td className="num total">{money(r.total)}</td>
                <td className="muted">{r.note}</td>
                <td className="nowrap"><button className="icon" onClick={() => setEditing({ ...r })} title="Edit">✎</button>
                  <button className="icon" onClick={() => remove(r.id)} title="Delete">✕</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <datalist id="units-h">{config.units.map((u) => <option key={u} value={u} />)}</datalist>
    </section>
  );
}
