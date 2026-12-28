import React, { useState } from 'react';
import { api, money } from './api.js';

export default function Settings({ config, reload }) {
  const [newCat, setNewCat] = useState('');
  const [newUnit, setNewUnit] = useState('');
  const [draft, setDraft] = useState({}); // per-category new item drafts
  const [edit, setEdit] = useState(null);
  const [msg, setMsg] = useState(null);

  const run = async (fn, ok) => {
    try { await fn(); await reload(); setMsg(ok ? { type: 'ok', text: ok } : null); }
    catch (e) { setMsg({ type: 'error', text: e.message }); }
  };

  const addItem = (catId) => {
    const d = draft[catId] || {};
    run(async () => {
      await api.addItem({ category_id: catId, name: d.name, default_unit: d.unit, default_qty: d.qty === '' ? null : d.qty ?? 1,
        default_price: d.price === '' || d.price == null ? null : d.price, frequency: d.frequency || 'monthly' });
      setDraft((x) => ({ ...x, [catId]: {} }));
    }, `Added ${d.name}.`);
  };

  return (
    <section className="card settings">
      <div className="toolbar">
        <label>New category <input value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="e.g. Health" /></label>
        <button className="primary" onClick={() => run(async () => { await api.addCategory(newCat); setNewCat(''); }, 'Category added.')}>Add category</button>
        <span className="spacer" />
        <label>New unit <input className="unit" value={newUnit} onChange={(e) => setNewUnit(e.target.value)} placeholder="e.g. lb" /></label>
        <button className="ghost" onClick={() => run(async () => { await api.addUnit(newUnit); setNewUnit(''); }, 'Unit added.')}>Add unit</button>
      </div>
      {msg && <div className={`banner ${msg.type}`}>{msg.text}</div>}
      <p className="muted small">Default qty, unit and price fill in automatically when you pick the item on the entry form. Frequency decides which list "Load monthly / yearly list" uses.</p>

      {config.categories.map((c) => {
        const items = config.items.filter((i) => i.category_id === c.id);
        const d = draft[c.id] || {};
        const setD = (k) => (e) => setDraft((x) => ({ ...x, [c.id]: { ...d, [k]: e.target.value } }));
        return (
          <details key={c.id} className="cat">
            <summary>
              <strong>{c.name}</strong> <span className="muted">{items.length} items</span>
              <span className="spacer" />
              <button className="icon" title="Rename" onClick={(e) => { e.preventDefault();
                const n = prompt('Rename category', c.name); if (n) run(() => api.renameCategory(c.id, n)); }}>✎</button>
              <button className="icon" title="Remove" onClick={(e) => { e.preventDefault();
                if (confirm(`Remove "${c.name}" and its items from the form? Past entries are kept.`)) run(() => api.deleteCategory(c.id)); }}>✕</button>
            </summary>
            <table>
              <thead><tr><th>Item</th><th>Frequency</th><th className="num">Default qty</th><th>Unit</th><th className="num">Default price</th><th /></tr></thead>
              <tbody>
                {items.map((it) => edit?.id === it.id ? (
                  <tr key={it.id} className="editing">
                    <td><input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></td>
                    <td><Freq value={edit.frequency} onChange={(e) => setEdit({ ...edit, frequency: e.target.value })} /></td>
                    <td><input className="num" type="number" step="any" value={edit.default_qty ?? ''} onChange={(e) => setEdit({ ...edit, default_qty: e.target.value })} /></td>
                    <td><input className="unit" list="units-s" value={edit.default_unit ?? ''} onChange={(e) => setEdit({ ...edit, default_unit: e.target.value })} /></td>
                    <td><input className="num" type="number" step="0.01" value={edit.default_price ?? ''} onChange={(e) => setEdit({ ...edit, default_price: e.target.value })} /></td>
                    <td className="nowrap">
                      <button className="icon" onClick={() => run(async () => { await api.updateItem(it.id, edit); setEdit(null); })}>✓</button>
                      <button className="icon" onClick={() => setEdit(null)}>↺</button>
                    </td>
                  </tr>
                ) : (
                  <tr key={it.id}>
                    <td>{it.name}</td><td>{it.frequency}</td><td className="num">{it.default_qty ?? ''}</td>
                    <td>{it.default_unit}</td><td className="num">{it.default_price != null ? money(it.default_price) : ''}</td>
                    <td className="nowrap">
                      <button className="icon" onClick={() => setEdit({ ...it })} title="Edit">✎</button>
                      <button className="icon" title="Remove" onClick={() => confirm(`Remove "${it.name}"?`) && run(() => api.deleteItem(it.id))}>✕</button>
                    </td>
                  </tr>
                ))}
                <tr className="add">
                  <td><input placeholder="New item" value={d.name || ''} onChange={setD('name')} /></td>
                  <td><Freq value={d.frequency || 'monthly'} onChange={setD('frequency')} /></td>
                  <td><input className="num" type="number" step="any" placeholder="1" value={d.qty ?? ''} onChange={setD('qty')} /></td>
                  <td><input className="unit" list="units-s" value={d.unit || ''} onChange={setD('unit')} /></td>
                  <td><input className="num" type="number" step="0.01" value={d.price ?? ''} onChange={setD('price')} /></td>
                  <td><button className="ghost" disabled={!d.name} onClick={() => addItem(c.id)}>Add</button></td>
                </tr>
              </tbody>
            </table>
          </details>
        );
      })}
      <datalist id="units-s">{config.units.map((u) => <option key={u} value={u} />)}</datalist>
    </section>
  );
}

function Freq(props) {
  return (
    <select {...props}>
      <option value="monthly">monthly</option><option value="yearly">yearly</option><option value="other">other</option>
    </select>
  );
}
