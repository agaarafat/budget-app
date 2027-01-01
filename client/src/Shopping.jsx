import React, { useMemo, useState, useEffect } from 'react';
import { money } from './api.js';

// Ticks are remembered in the browser between visits (per list).
const KEY = 'shopping-ticks-v1';
const loadTicks = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };

export default function Shopping({ config, sendToEntry }) {
  const [freq, setFreq] = useState('monthly');
  const [ticks, setTicks] = useState(loadTicks);
  const [qty, setQty] = useState({}); // overrides of default quantity for this trip

  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(ticks)); } catch { /* ignore */ } }, [ticks]);

  const groups = useMemo(() => {
    const cats = config.categories.map((c) => ({
      ...c, items: config.items.filter((i) => i.category_id === c.id && (freq === 'all' || i.frequency === freq)),
    }));
    return cats.filter((c) => c.items.length);
  }, [config, freq]);

  const t = ticks[freq] || {};
  const toggle = (id) => setTicks((x) => ({ ...x, [freq]: { ...t, [id]: !t[id] } }));
  const allItems = groups.flatMap((g) => g.items);
  const q = (it) => qty[it.id] ?? it.default_qty ?? 1;
  const est = (list) => list.reduce((s, it) => s + (it.default_price != null ? q(it) * it.default_price : 0), 0);
  const ticked = allItems.filter((it) => t[it.id]);
  const unpriced = allItems.filter((it) => it.default_price == null).length;

  const send = (list) => sendToEntry(list.map((it) => ({
    category_id: String(it.category_id), item_id: String(it.id), quantity: q(it),
    unit: it.default_unit || '', unit_price: it.default_price ?? '', taxable: it.default_tax ?? 0,
  })), freq === 'yearly' ? 'yearly' : 'monthly');

  return (
    <section className="card shopping">
      <div className="toolbar no-print">
        <div className="seg">
          {[['monthly', 'Monthly list'], ['yearly', 'Yearly list'], ['all', 'Everything']].map(([k, l]) => (
            <button key={k} className={freq === k ? 'on' : ''} onClick={() => setFreq(k)}>{l}</button>
          ))}
        </div>
        <span className="spacer" />
        <button className="ghost" onClick={() => setTicks((x) => ({ ...x, [freq]: {} }))}>Untick all</button>
        <button className="ghost" onClick={() => window.print()}>🖨 Print</button>
        <button className="primary" disabled={!ticked.length} onClick={() => send(ticked)}>
          Record {ticked.length || ''} bought item{ticked.length === 1 ? '' : 's'} →
        </button>
      </div>

      <div className="print-only"><h2>Shopping list ({freq}) · {new Date().toLocaleDateString('en-CA')}</h2></div>

      <div className="shop-summary">
        <span>{allItems.length} items · estimated <strong>{money(est(allItems))}</strong></span>
        <span className="no-print"> · ticked {ticked.length} ({money(est(ticked))})</span>
        {unpriced > 0 && <span className="muted small"> · {unpriced} item(s) have no default price yet (set them in Items &amp; Categories)</span>}
      </div>

      <div className="shop-cols">
        {groups.map((g) => (
          <div key={g.id} className="shop-group">
            <h4>{g.name}</h4>
            {g.items.map((it) => (
              <label key={it.id} className={`shop-item ${t[it.id] ? 'done' : ''}`}>
                <input type="checkbox" checked={!!t[it.id]} onChange={() => toggle(it.id)} />
                <span className="box print-only">☐</span>
                <span className="s-name">{it.name}</span>
                <input className="num s-qty no-print" type="number" min="0" step="any" value={q(it)}
                  onChange={(e) => setQty({ ...qty, [it.id]: e.target.value })} />
                <span className="print-only">{q(it)}</span>
                <span className="s-unit">{it.default_unit}</span>
                <span className="s-price muted">{it.default_price != null ? money(q(it) * it.default_price) : ''}</span>
              </label>
            ))}
          </div>
        ))}
      </div>
      <p className="muted small no-print">
        Tick items as you buy them, then press <strong>Record bought items</strong> to open them in the Spending form with quantities and prices filled in.
      </p>
    </section>
  );
}
