import React, { Fragment, useEffect, useMemo, useState } from 'react';
import { api, money } from './api.js';
import AccountSelect from './AccountSelect.jsx';
import { entryAmounts, roundBill, taxChoices, taxesOf, taxLabel } from '../../shared/tax.js';

const now = new Date();
const ym = (d) => d.toLocaleDateString('en-CA').slice(0, 7);
const firstOfYear = `${now.getFullYear()}-01-01`;
const lastOfYear = `${now.getFullYear()}-12-31`;

export default function History({ config }) {
  const [filters, setFilters] = useState({ from: firstOfYear, to: lastOfYear, period: '', category: '' });
  const [rows, setRows] = useState([]);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(null);
  const [fullList, setFullList] = useState(false); // false = slips, true = every entry
  const [open, setOpen] = useState({}); // expanded slips, by slip id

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

  // Entries saved together form one slip.
  const slips = useMemo(() => {
    const m = new Map();
    rows.forEach((r) => { if (!m.has(r.slip_id)) m.set(r.slip_id, []); m.get(r.slip_id).push(r); });
    return [...m.entries()].map(([id, list]) => {
      const dates = list.map((r) => r.entry_date).sort();
      const [first, last] = [dates[0], dates[dates.length - 1]];
      return {
        id, list, size: list[0].slip_items, isReturn: !!list[0].return_of,
        date: first === last ? first : `${first} to ${last}`,
        period: list.every((r) => r.period === list[0].period) ? list[0].period : 'mixed',
        names: list.slice(0, 4).map((r) => r.item_name).join(', ') + (list.length > 4 ? `, +${list.length - 4} more` : ''),
        total: list.reduce((s, r) => s + r.total, 0),
        account: list.every((r) => r.account_id === list[0].account_id) ? list[0].account_name : 'mixed',
      };
    });
  }, [rows]);
  const toggle = (id) => setOpen((o) => ({ ...o, [id]: !o[id] }));

  const remove = async (id) => {
    if (!confirm('Delete this entry?')) return;
    try { await api.deleteEntry(id); load(); } catch (e) { setError(e.message); }
  };
  const saveEdit = async () => {
    try { await api.updateEntry(editing.id, editing); setEditing(null); load(); }
    catch (e) { setError(e.message); }
  };

  // The amounts of a return, or of a purchase with a return, stay as they are.
  const locked = (r) => !!r.return_of || r.returned_qty > 0;
  // Total of the entry being edited, with the tax worked out on its whole slip as the server does.
  const editTotal = () => {
    const slip = rows.filter((r) => r.slip_id === editing.slip_id && !r.return_of).map((r) => (r.id === editing.id ? editing : r));
    return entryAmounts(roundBill(slip, locked).find((r) => r.id === editing.id)).total;
  };
  const tag = (r) => (r.return_of ? <span className="outside-tag" title={r.purchase_date ? `Bought ${r.purchase_date}` : 'Refund without a slip'}>return</span>
    : r.returned_qty > 0 && <span className="outside-tag">{r.returned_qty >= r.quantity ? 'returned' : `${r.returned_qty} returned`}</span>);

  // One entry row, used by the full list and inside an expanded slip.
  const entryRow = (r, cls = '') => (editing?.id === r.id ? (
    <tr key={r.id} className={`editing ${cls}`}>
      <td><input type="date" value={editing.entry_date} onChange={(e) => setEditing({ ...editing, entry_date: e.target.value })} /></td>
      <td><select value={editing.period} disabled={!!r.return_of} onChange={(e) => setEditing({ ...editing, period: e.target.value })}>
        <option value="monthly">monthly</option><option value="yearly">yearly</option></select></td>
      <td>{r.category_name}</td><td>{r.item_name} {tag(r)}</td>
      <td><input className="num" type="number" step="any" disabled={locked(r)} value={editing.quantity} onChange={(e) => setEditing({ ...editing, quantity: e.target.value })} /></td>
      <td><input className="unit" list="units-h" disabled={!!r.return_of} value={editing.unit || ''} onChange={(e) => setEditing({ ...editing, unit: e.target.value })} /></td>
      <td><input className="num" type="number" step="0.01" disabled={locked(r)} value={editing.unit_price} onChange={(e) => setEditing({ ...editing, unit_price: e.target.value })} /></td>
      <td><input className="num" type="number" min="0" step="0.01" disabled={locked(r)} aria-label="Discount" value={editing.discount} onChange={(e) => setEditing({ ...editing, discount: e.target.value })} /></td>
      <td className="tax"><select disabled={locked(r)} aria-label="Tax charged" value={editing.taxable}
        onChange={(e) => setEditing({ ...editing, taxable: Number(e.target.value) })}>
        {taxChoices(taxesOf(r)).map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select>
        {editing.taxable > 0 && <label className="muted">Other tax waived <input className="num" type="number" min="0" step="0.01" disabled={locked(r)}
          value={editing.tax_waived} onChange={(e) => setEditing({ ...editing, tax_waived: e.target.value })} /></label>}</td>
      <td className="num">{money(locked(r) ? r.total : editTotal())}</td>
      <td><AccountSelect accounts={config.accounts} value={editing.account_id} current={{ id: r.account_id, name: r.account_name }}
        onChange={(v) => setEditing({ ...editing, account_id: v })} /></td>
      <td><input value={editing.note || ''} onChange={(e) => setEditing({ ...editing, note: e.target.value })} /></td>
      <td className="nowrap"><button className="icon" onClick={saveEdit} title="Save">✓</button>
        <button className="icon" onClick={() => setEditing(null)} title="Cancel">↺</button></td>
    </tr>
  ) : (
    <tr key={r.id} className={cls}>
      <td>{r.entry_date}</td><td>{r.period}</td><td>{r.category_name}</td><td>{r.item_name} {tag(r)}</td>
      <td className="num">{r.quantity}</td><td>{r.unit}</td>
      <td className="num">{money(r.unit_price)}</td>
      <td className="num">{r.discount ? money(r.discount) : <span className="muted">–</span>}</td>
      <td className="num" title={taxLabel(r)}>{r.taxable ? money(entryAmounts(r).tax) : <span className="muted">–</span>}
        {r.tax_saved !== 0 && <div className="muted small nowrap">{money(r.tax_saved)} waived</div>}</td>
      <td className="num total">{money(r.total)}</td>
      <td>{r.account_name}</td><td className="muted">{r.note}</td>
      <td className="nowrap"><button className="icon" onClick={() => setEditing({ ...r })} title="Edit">✎</button>
        <button className="icon" onClick={() => remove(r.id)} title="Delete">✕</button></td>
    </tr>
  ));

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
        <button className="ghost" onClick={() => setFullList(!fullList)}>{fullList ? 'Slips' : 'Display full list'}</button>
        <a className="button primary" href={api.exportUrl(filters)}>Export to Excel</a>
      </div>

      {error && <div className="banner error">{error}</div>}

      <div className="summary">
        <div className="stat"><span>Total</span><strong>{money(total)}</strong></div>
        <div className="stat"><span>Slips</span><strong>{slips.length}</strong></div>
        <div className="stat"><span>Rows</span><strong>{rows.length}</strong></div>
        <div className="cats">
          {byCat.map(([c, v]) => (
            <div key={c} className="catbar">
              <span>{c}</span>
              <div className="bar"><div style={{ width: `${total > 0 ? Math.max(0, Math.min(100, (v / total) * 100)) : 0}%` }} /></div>
              <span className="num">{money(v)}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Date</th><th>Period</th><th>Category</th><th>Item</th><th className="num">Qty</th><th>Unit</th>
              <th className="num">Price / unit</th><th className="num">Discount</th><th className="num">Tax</th><th className="num">Total</th><th>Account</th><th>Note</th><th /></tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={13} className="muted center">No entries for this filter.</td></tr>}
            {fullList ? rows.map((r) => entryRow(r)) : slips.map((s) => (
              <Fragment key={s.id}>
                <tr className={`slip ${open[s.id] ? 'open' : ''}`} onClick={() => toggle(s.id)}>
                  <td><button aria-expanded={!!open[s.id]} title={open[s.id] ? 'Collapse slip' : 'Expand slip'}>
                    <span className="arrow">{open[s.id] ? '▾' : '▸'}</span>{s.date}</button></td>
                  <td>{s.period}</td>
                  <td colSpan={7}><strong>{s.isReturn && 'Return: '}{s.list.length < s.size ? `${s.list.length} of ${s.size} items` : `${s.size} item${s.size === 1 ? '' : 's'}`}</strong>
                    <span className="muted"> · {s.names}</span></td>
                  <td className="num total">{money(s.total)}</td><td>{s.account}</td>
                  <td colSpan={2} />
                </tr>
                {open[s.id] && s.list.map((r) => entryRow(r, 'slip-item'))}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <datalist id="units-h">{config.units.map((u) => <option key={u} value={u} />)}</datalist>
    </section>
  );
}
