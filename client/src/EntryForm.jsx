import React, { useEffect, useMemo, useState } from 'react';
import { api, money, today, round2 } from './api.js';
import AccountSelect, { accountLabel } from './AccountSelect.jsx';
import { entryAmounts } from '../../shared/tax.js';
let seq = 0;
const blankRow = () => ({ key: ++seq, category_id: '', item_id: '', new_item_name: '', quantity: 1, unit: '', unit_price: '', taxable: false, note: '' });

export default function EntryForm({ config, reloadConfig, prefill, onPrefillUsed }) {
  const [date, setDate] = useState(today());
  const [period, setPeriod] = useState('monthly');
  const [account, setAccount] = useState(''); // chosen for every slip, never filled in, so it is not missed
  const [rows, setRows] = useState([blankRow()]);
  const [msg, setMsg] = useState(null);
  const [saving, setSaving] = useState(false);
  const [newCat, setNewCat] = useState(null); // row key currently adding a category

  // Rows sent over from the Shopping List tab.
  useEffect(() => {
    if (!prefill) return;
    setRows(prefill.rows.map((r) => ({ ...blankRow(), ...r })));
    if (prefill.period) setPeriod(prefill.period);
    setMsg({ type: 'ok', text: `Loaded ${prefill.rows.length} item(s) from your shopping list. Check the prices, then save.` });
    onPrefillUsed?.();
  }, [prefill]); // eslint-disable-line react-hooks/exhaustive-deps

  const itemsByCat = useMemo(() => {
    const m = {};
    config.items.forEach((i) => (m[i.category_id] ??= []).push(i));
    return m;
  }, [config.items]);

  const update = (key, patch) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const pickCategory = (row, value) => {
    if (value === '__new') { setNewCat(row.key); return; }
    update(row.key, { category_id: value, item_id: '', new_item_name: '' });
  };

  const pickItem = (row, value) => {
    if (value === 'other') return update(row.key, { item_id: 'other', new_item_name: '' });
    const it = config.items.find((i) => String(i.id) === value);
    update(row.key, {
      item_id: value,
      new_item_name: '',
      unit: it?.default_unit || row.unit,
      quantity: it?.default_qty ?? row.quantity,
      unit_price: it?.default_price ?? row.unit_price,
    });
  };

  const addCategory = async (row, name) => {
    if (!name.trim()) return setNewCat(null);
    try {
      const cat = await api.addCategory(name);
      await reloadConfig();
      update(row.key, { category_id: String(cat.id), item_id: '' });
    } catch (e) { setMsg({ type: 'error', text: e.message }); }
    setNewCat(null);
  };

  // Fill the form with every item from the monthly or yearly list.
  const loadList = (freq) => {
    const list = config.items.filter((i) => i.frequency === freq);
    const catOrder = Object.fromEntries(config.categories.map((c) => [c.id, c.sort_order]));
    list.sort((a, b) => (catOrder[a.category_id] - catOrder[b.category_id]) || a.name.localeCompare(b.name));
    const filled = list.map((it) => ({
      ...blankRow(), category_id: String(it.category_id), item_id: String(it.id),
      quantity: it.default_qty ?? 1, unit: it.default_unit || '', unit_price: it.default_price ?? '',
    }));
    const keep = rows.filter((r) => r.item_id);
    setRows([...keep, ...filled]);
    setPeriod(freq);
  };

  const amounts = (r) => entryAmounts(r.quantity, r.unit_price, r.taxable);
  const sum = (k) => round2(rows.reduce((s, r) => s + amounts(r)[k], 0));
  const grand = sum('total');

  const save = async () => {
    setMsg(null);
    const toSave = rows.filter((r) => r.category_id || r.item_id);
    if (!toSave.length) return setMsg({ type: 'error', text: 'Add at least one item.' });
    const paidFrom = config.accounts?.find((a) => String(a.id) === account);
    if (config.accounts?.length && !paidFrom) return setMsg({ type: 'error', text: 'Choose the account you paid from, at the top of the form.' });
    setSaving(true);
    try {
      const res = await api.saveEntries({
        entry_date: date, period, account_id: account,
        rows: toSave.map((r) => ({ ...r, unit_price: r.unit_price === '' ? 0 : r.unit_price })),
      });
      const extra = res.created_items.length ? ` Added to your item list: ${res.created_items.map((i) => i.name).join(', ')}.` : '';
      setMsg({ type: 'ok', text: `Saved ${res.saved} row(s), total ${money(grand)}${paidFrom ? `, paid from ${accountLabel(paidFrom)}` : ''}.${extra}` });
      setRows([blankRow()]);
      setAccount('');
      reloadConfig(); // saving also updates default prices and units, not just new items
    } catch (e) { setMsg({ type: 'error', text: e.message }); }
    setSaving(false);
  };

  return (
    <section className="card">
      <div className="toolbar">
        <label>Date <input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label>Period
          <select value={period} onChange={(e) => setPeriod(e.target.value)}>
            <option value="monthly">Monthly</option>
            <option value="yearly">Yearly</option>
          </select>
        </label>
        {config.accounts?.length > 0 && (
          <label>Paid from <AccountSelect label="Paid from" accounts={config.accounts} value={account} onChange={setAccount} /></label>
        )}
        <span className="spacer" />
        <button className="ghost" onClick={() => loadList('monthly')}>Load monthly list</button>
        <button className="ghost" onClick={() => loadList('yearly')}>Load yearly list</button>
      </div>

      <div className="table-wrap">
        <table className="entry">
          <thead>
            <tr>
              <th>#</th><th>Category</th><th>Item</th><th className="num">Qty</th><th>Unit</th>
              <th className="num">Price / unit</th><th title="GST 5% + QST 9.975%, added to the total">GST/QST</th><th className="num">Total</th><th>Note</th><th />
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.key}>
                <td className="muted">{i + 1}</td>
                <td>
                  {newCat === r.key ? (
                    <input autoFocus placeholder="New category name, then Enter"
                      onKeyDown={(e) => { if (e.key === 'Enter') addCategory(r, e.target.value); if (e.key === 'Escape') setNewCat(null); }}
                      onBlur={(e) => addCategory(r, e.target.value)} />
                  ) : (
                    <select value={r.category_id} onChange={(e) => pickCategory(r, e.target.value)}>
                      <option value="">Select category…</option>
                      {config.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      <option value="__new">+ New category…</option>
                    </select>
                  )}
                </td>
                <td>
                  <select value={r.item_id} disabled={!r.category_id} onChange={(e) => pickItem(r, e.target.value)}>
                    <option value="">Select item…</option>
                    {(itemsByCat[r.category_id] || []).map((it) => <option key={it.id} value={it.id}>{it.name}</option>)}
                    <option value="other">Other…</option>
                  </select>
                  {r.item_id === 'other' && (
                    <input className="other" autoFocus placeholder="New item name (saved to your list)"
                      value={r.new_item_name} onChange={(e) => update(r.key, { new_item_name: e.target.value })} />
                  )}
                  {r.item_id && (r.item_id === 'other' || !(config.budget_item_ids || []).includes(Number(r.item_id))) && (
                    <span className="outside-tag" title="Not in your budget plan; counted as spending outside the budget">outside budget</span>
                  )}
                </td>
                <td><input className="num" type="number" min="0" step="any" value={r.quantity}
                  onChange={(e) => update(r.key, { quantity: e.target.value })} /></td>
                <td>
                  <input list="units" className="unit" value={r.unit} placeholder="unit"
                    onChange={(e) => update(r.key, { unit: e.target.value })} />
                </td>
                <td><input className="num" type="number" min="0" step="0.01" value={r.unit_price} placeholder="0.00"
                  onChange={(e) => update(r.key, { unit_price: e.target.value })} /></td>
                <td className="tax">
                  <input type="checkbox" checked={r.taxable} aria-label={`GST/QST applies to row ${i + 1}`}
                    title="GST/QST applies to this item" onChange={(e) => update(r.key, { taxable: e.target.checked })} />
                  {r.taxable && <span className="muted">+{money(amounts(r).tax)}</span>}
                </td>
                <td className="num total">{money(amounts(r).total)}</td>
                <td><input value={r.note} placeholder="optional" onChange={(e) => update(r.key, { note: e.target.value })} /></td>
                <td>
                  <button className="icon" title="Remove row"
                    onClick={() => setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.key !== r.key) : [blankRow()]))}>✕</button>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            {rows.some((r) => r.taxable) && (
              <tr>
                <td colSpan={10} className="muted tax-sum">
                  Before tax {money(sum('subtotal'))} · GST (5%) {money(sum('gst'))} · QST (9.975%) {money(sum('qst'))}
                </td>
              </tr>
            )}
            <tr>
              <td colSpan={7}><button className="ghost" onClick={() => setRows((rs) => [...rs, blankRow()])}>+ Add row</button></td>
              <td className="num grand">{money(grand)}</td>
              <td colSpan={2} />
            </tr>
          </tfoot>
        </table>
      </div>
      <datalist id="units">{config.units.map((u) => <option key={u} value={u} />)}</datalist>

      {msg && <div className={`banner ${msg.type}`}>{msg.text}</div>}
      <div className="actions">
        <button className="ghost" onClick={() => { setRows([blankRow()]); setAccount(''); }}>Clear</button>
        <button className="primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save entries'}</button>
      </div>
    </section>
  );
}
