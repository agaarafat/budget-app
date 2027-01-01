import React, { useEffect, useMemo, useState } from 'react';
import { api, money, today, round2 } from './api.js';
import AccountSelect from './AccountSelect.jsx';
import RefundNoSlip from './RefundNoSlip.jsx';
import { refundFor, qtyLeft, taxLabel } from '../../shared/tax.js';

// Record money back for items on a saved slip. Shown under the spending form.
export default function Returns({ active, config, reloadConfig }) {
  const [noSlip, setNoSlip] = useState(false); // the purchase is not in the app
  const [entries, setEntries] = useState([]);
  const [find, setFind] = useState('');
  const [slipId, setSlipId] = useState('');
  const [date, setDate] = useState(today());
  const [qty, setQty] = useState({}); // quantity to return, by entry id
  const [note, setNote] = useState('');
  const [account, setAccount] = useState(''); // where the refund goes
  const [msg, setMsg] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try { setEntries((await api.entries({})).filter((e) => !e.return_of)); }
    catch (e) { setMsg({ type: 'error', text: e.message }); }
  };
  // config is reloaded after every save in the spending form, so new slips show up here too.
  useEffect(() => { if (active) load(); }, [active, config]); // eslint-disable-line react-hooks/exhaustive-deps

  // Slips that still have something to return, newest first.
  const slips = useMemo(() => {
    const m = new Map();
    entries.forEach((e) => { if (!m.has(e.slip_id)) m.set(e.slip_id, []); m.get(e.slip_id).push(e); });
    return [...m.entries()].filter(([, list]) => list.some((e) => qtyLeft(e) > 0)).map(([id, list]) => ({
      id: String(id), list,
      label: `${list[0].entry_date} · ${list.slice(0, 3).map((e) => e.item_name).join(', ')}${list.length > 3 ? `, +${list.length - 3} more` : ''} · ${money(list.reduce((s, e) => s + e.total, 0))}`,
      search: list.map((e) => `${e.entry_date} ${e.item_name} ${e.category_name} ${e.note || ''}`).join(' ').toLowerCase(),
    }));
  }, [entries]);
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = slips.filter((s) => s.id === slipId || words.every((w) => s.search.includes(w)));
  const slip = slips.find((s) => s.id === slipId);

  const chosen = (slip?.list || []).filter((e) => Number(qty[e.id]) > 0);
  const total = round2(chosen.reduce((s, e) => s + refundFor(e, qty[e.id]), 0));

  const pickSlip = (id) => {
    setSlipId(id); setQty({}); setMsg(null);
    // A refund usually goes back to the account that paid.
    const paid = slips.find((s) => s.id === id)?.list[0].account_id;
    setAccount(config.accounts?.some((a) => a.id === paid) ? String(paid) : config.accounts?.length === 1 ? String(config.accounts[0].id) : '');
  };

  const save = async () => {
    setMsg(null);
    if (!chosen.length) return setMsg({ type: 'error', text: 'Enter the quantity to return for at least one item.' });
    setSaving(true);
    try {
      const res = await api.saveReturn({ return_date: date, slip_id: slip.id, account_id: account, note, rows: chosen.map((e) => ({ entry_id: e.id, quantity: qty[e.id] })) });
      setSlipId(''); setQty({}); setNote(''); setFind('');
      setMsg({ type: 'ok', text: `Return saved. ${money(res.refund)} was taken off your spending.` });
      load();
    } catch (e) { setMsg({ type: 'error', text: e.message }); }
    setSaving(false);
  };

  return (
    <section className="card returns">
      <h3>Return an item</h3>
      <div className="seg">
        <button className={noSlip ? '' : 'on'} aria-pressed={!noSlip} onClick={() => setNoSlip(false)}>From a slip</button>
        <button className={noSlip ? 'on' : ''} aria-pressed={noSlip} onClick={() => setNoSlip(true)}>Refund without a slip</button>
      </div>
      {noSlip ? <RefundNoSlip config={config} reloadConfig={reloadConfig} /> : <>
      <p className="muted small">Choose the slip the item was bought on, then enter how many you returned. The refund lowers your spending on the refund date.</p>
      <div className="toolbar">
        <label>Refund date <input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label>Find a slip <input value={find} placeholder="item, category or date" onChange={(e) => setFind(e.target.value)} /></label>
        <label className="slip-pick">Slip
          <select value={slipId} onChange={(e) => pickSlip(e.target.value)}>
            <option value="">{shown.length ? 'Select slip…' : slips.length ? 'No matching slips' : 'No slips to return from yet'}</option>
            {shown.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </label>
      </div>

      {slip && (
        <>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Item</th><th className="num">Bought</th><th className="num">Can return</th><th>Unit</th>
                <th className="num">Price / unit</th><th className="num">Discount</th><th>GST/QST</th><th className="num">Return qty</th><th /><th className="num">Refund</th></tr></thead>
              <tbody>
                {slip.list.map((e) => {
                  const left = qtyLeft(e);
                  return (
                    <tr key={e.id}>
                      <td>{e.item_name}<span className="muted small"> · {e.category_name}</span></td>
                      <td className="num">{e.quantity}</td><td className="num">{left}</td><td>{e.unit}</td>
                      <td className="num">{money(e.unit_price)}</td><td className="num">{e.discount ? money(e.discount) : <span className="muted">–</span>}</td>
                      <td>{e.taxable ? taxLabel(e.taxable) : <span className="muted">–</span>}</td>
                      <td className="num"><input className="num" type="number" min="0" max={left} step="any" placeholder="0" disabled={!left}
                        aria-label={`Quantity of ${e.item_name} to return`} value={qty[e.id] ?? ''}
                        onChange={(ev) => setQty({ ...qty, [e.id]: ev.target.value })} /></td>
                      <td>{left > 0 ? <button className="link" onClick={() => setQty({ ...qty, [e.id]: String(left) })}>All</button>
                        : <span className="outside-tag">returned</span>}</td>
                      <td className="num total">{Number(qty[e.id]) > left ? <span className="bad">max {left}</span> : money(refundFor(e, qty[e.id]))}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot><tr><td colSpan={9} className="num">Total refund</td><td className="num grand">{money(total)}</td></tr></tfoot>
            </table>
          </div>
          <div className="toolbar return-end">
            {config.accounts?.length > 0 && (
              <label>Refund to <AccountSelect label="Refund to" accounts={config.accounts} value={account} onChange={setAccount} /></label>
            )}
            <label className="note">Note <input value={note} placeholder="optional" onChange={(e) => setNote(e.target.value)} /></label>
            <span className="spacer" />
            <button className="ghost" onClick={() => pickSlip('')}>Cancel</button>
            <button className="primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save return'}</button>
          </div>
        </>
      )}
      {msg && <div className={`banner ${msg.type}`}>{msg.text}</div>}
      </>}
    </section>
  );
}
