import React, { useState } from 'react';
import { api, money, today } from './api.js';
import AccountSelect, { accountLabel } from './AccountSelect.jsx';

const blank = { category_id: '', item_id: '', new_item_name: '', amount: '', note: '' };

// Money back for something whose purchase is not in the app, such as one from before you started using it.
export default function RefundNoSlip({ config, reloadConfig }) {
  const [date, setDate] = useState(today());
  const [f, setF] = useState(blank);
  const [account, setAccount] = useState('');
  const [msg, setMsg] = useState(null);
  const [saving, setSaving] = useState(false);
  const set = (patch) => setF((x) => ({ ...x, ...patch }));
  const into = config.accounts?.find((a) => String(a.id) === account);
  const early = into && date && date < into.start_date;

  const save = async () => {
    setMsg(null);
    setSaving(true);
    try {
      const res = await api.saveRefund({ ...f, return_date: date, account_id: account });
      setF(blank);
      setAccount('');
      setMsg({ type: 'ok', text: `Refund saved. ${money(res.refund)} was taken off your spending${into && !early ? ` and added to ${accountLabel(into)}` : ''}.` });
      reloadConfig();
    } catch (e) { setMsg({ type: 'error', text: e.message }); }
    setSaving(false);
  };

  return (
    <>
      <p className="muted small">For a purchase that is not in the app, such as one from last year. Enter the full amount you got back, with tax. It lowers your spending on the refund date.</p>
      <div className="toolbar">
        <label>Refund date <input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label>Category
          <select value={f.category_id} onChange={(e) => set({ category_id: e.target.value, item_id: '', new_item_name: '' })}>
            <option value="">Select category…</option>
            {config.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <label>Item
          <select value={f.item_id} disabled={!f.category_id} onChange={(e) => set({ item_id: e.target.value, new_item_name: '' })}>
            <option value="">Select item…</option>
            {config.items.filter((i) => String(i.category_id) === f.category_id).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            <option value="other">Other…</option>
          </select>
        </label>
        {f.item_id === 'other' && (
          <label>New item name <input value={f.new_item_name} placeholder="saved to your list" onChange={(e) => set({ new_item_name: e.target.value })} /></label>
        )}
        <label>Amount you got back <input className="num" type="number" min="0" step="0.01" placeholder="0.00" value={f.amount} onChange={(e) => set({ amount: e.target.value })} /></label>
        {config.accounts?.length > 0 && (
          <label>Refund to <AccountSelect label="Refund to" accounts={config.accounts} value={account} onChange={setAccount} /></label>
        )}
        <label>Note <input value={f.note} placeholder="optional" onChange={(e) => set({ note: e.target.value })} /></label>
        <span className="spacer" />
        <button className="primary" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save refund'}</button>
      </div>
      {early && (
        <div className="banner info">{into.name} starts on {into.start_date}, so a refund before that date does not change its balance. It should already be in the starting amount.</div>
      )}
      {msg && <div className={`banner ${msg.type}`}>{msg.text}</div>}
    </>
  );
}
