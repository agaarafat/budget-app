import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { configDb, budgetDb } from './db.js';
import { buildWorkbook } from './export.js';
import { registerAccounts, requireFunds, keepFunded, requireAccount, changeAccount, activeAccounts, accountNames, accountsWithBalance, listTransfers } from './accounts.js';
import { entryAmounts, qtyLeft, returnAmounts, roundBill, fitTax, taxesOf } from '../shared/tax.js';
import { registerLogin, getTaxes } from './settings.js';
import { registerBackup, backupError, backUpOnClose } from './backup.js';
import { registerFinance, budgetRows, budgetItems, budgetItemIds, goalsWithProgress } from './finance.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
app.use(express.json({ limit: '2mb' }));

const round2 = (n) => Math.round(((Number(n) || 0) + Number.EPSILON) * 100) / 100;
const clean = (s) => String(s ?? '').trim();
const wrap = (fn) => (req, res) => {
  try { fn(req, res); } catch (e) {
    const status = /UNIQUE/.test(e.message) ? 409 : e.status || 500;
    res.status(status).json({ error: /UNIQUE/.test(e.message) ? 'That name already exists.' : e.message });
  }
};
const bad = (msg) => Object.assign(new Error(msg), { status: 400 });

registerLogin(app, wrap); // first: every route below needs the login when it is on

// ---------------- Config: categories / items / units ----------------
app.get('/api/config', wrap((req, res) => {
  res.json({
    categories: configDb.prepare('SELECT * FROM categories WHERE active = 1 ORDER BY sort_order, name').all(),
    items: configDb.prepare('SELECT * FROM items WHERE active = 1 ORDER BY name').all(),
    units: configDb.prepare('SELECT name FROM units ORDER BY name').all().map((u) => u.name),
    budget_item_ids: [...budgetItemIds()],
    accounts: activeAccounts().map(({ id, name, type, start_date }) => ({ id, name, type, start_date })),
    backup_error: backupError(),
    taxes: getTaxes(),
  });
}));

app.post('/api/categories', wrap((req, res) => {
  const name = clean(req.body.name);
  if (!name) throw bad('Category name is required.');
  const existing = configDb.prepare('SELECT * FROM categories WHERE name = ?').get(name);
  if (existing) {
    configDb.prepare('UPDATE categories SET active = 1 WHERE id = ?').run(existing.id);
    return res.json({ ...existing, active: 1 });
  }
  const max = configDb.prepare('SELECT COALESCE(MAX(sort_order),0) AS m FROM categories').get().m;
  const { lastInsertRowid } = configDb.prepare('INSERT INTO categories (name, sort_order) VALUES (?, ?)').run(name, max + 10);
  res.status(201).json(configDb.prepare('SELECT * FROM categories WHERE id = ?').get(lastInsertRowid));
}));

app.put('/api/categories/:id', wrap((req, res) => {
  const name = clean(req.body.name);
  if (!name) throw bad('Category name is required.');
  configDb.prepare('UPDATE categories SET name = ? WHERE id = ?').run(name, req.params.id);
  res.json(configDb.prepare('SELECT * FROM categories WHERE id = ?').get(req.params.id));
}));

app.delete('/api/categories/:id', wrap((req, res) => {
  // Soft delete: hides it from the form; past entries keep their category name.
  configDb.prepare('UPDATE categories SET active = 0 WHERE id = ?').run(req.params.id);
  configDb.prepare('UPDATE items SET active = 0 WHERE category_id = ?').run(req.params.id);
  res.json({ ok: true });
}));

function upsertItem({ category_id, name, default_unit, default_qty, default_price, frequency }) {
  name = clean(name);
  if (!name) throw bad('Item name is required.');
  if (!configDb.prepare('SELECT 1 FROM categories WHERE id = ?').get(category_id)) throw bad('Unknown category.');
  const existing = configDb.prepare('SELECT * FROM items WHERE category_id = ? AND name = ?').get(category_id, name);
  if (existing) {
    configDb.prepare('UPDATE items SET active = 1 WHERE id = ?').run(existing.id);
    return { ...existing, active: 1 };
  }
  const { lastInsertRowid } = configDb.prepare(`INSERT INTO items
    (category_id, name, default_unit, default_qty, default_price, frequency) VALUES (?, ?, ?, ?, ?, ?)`)
    .run(category_id, name, default_unit || null, default_qty ?? null, default_price ?? null,
      ['monthly', 'yearly', 'other'].includes(frequency) ? frequency : 'other');
  return configDb.prepare('SELECT * FROM items WHERE id = ?').get(lastInsertRowid);
}

app.post('/api/items', wrap((req, res) => res.status(201).json(upsertItem(req.body))));

app.put('/api/items/:id', wrap((req, res) => {
  const cur = configDb.prepare('SELECT * FROM items WHERE id = ?').get(req.params.id);
  if (!cur) throw bad('Item not found.');
  const next = { ...cur, ...req.body };
  next.name = clean(next.name);
  if (!next.name) throw bad('Item name is required.');
  if (!['monthly', 'yearly', 'other'].includes(next.frequency)) throw bad('Frequency must be monthly, yearly or other.');
  for (const k of ['default_qty', 'default_price']) {
    if (next[k] === '' || next[k] == null) next[k] = null;
    else if (!(Number(next[k]) >= 0)) throw bad('Default quantity and price must be positive numbers.');
    else next[k] = Number(next[k]);
  }
  configDb.prepare(`UPDATE items SET category_id=?, name=?, default_unit=?, default_qty=?, default_price=?, frequency=? WHERE id=?`)
    .run(next.category_id, next.name, next.default_unit || null,
      next.default_qty, next.default_price,
      next.frequency, cur.id);
  res.json(configDb.prepare('SELECT * FROM items WHERE id = ?').get(cur.id));
}));

app.delete('/api/items/:id', wrap((req, res) => {
  configDb.prepare('UPDATE items SET active = 0 WHERE id = ?').run(req.params.id);
  res.json({ ok: true });
}));

app.post('/api/units', wrap((req, res) => {
  const name = clean(req.body.name);
  if (!name) throw bad('Unit is required.');
  configDb.prepare('INSERT OR IGNORE INTO units (name) VALUES (?)').run(name);
  res.status(201).json({ name });
}));

// ---------------- Entries ----------------
function entryFilter(q) {
  const where = [], args = [];
  if (q.from) { where.push('entry_date >= ?'); args.push(q.from); }
  if (q.to) { where.push('entry_date <= ?'); args.push(q.to); }
  if (q.period) { where.push('period = ?'); args.push(q.period); }
  if (q.category) {
    // Match by id so entries saved before a rename are found too.
    const cat = configDb.prepare('SELECT id FROM categories WHERE name = ?').get(q.category);
    if (cat) { where.push('(category_id = ? OR (category_id IS NULL AND category_name = ?))'); args.push(cat.id, q.category); }
    else { where.push('category_name = ?'); args.push(q.category); }
  }
  return { sql: where.length ? 'WHERE ' + where.join(' AND ') : '', args };
}

// Adds what was already returned from a purchase, and for a return, the date it was bought.
const ENTRY_COLS = `*,
  (SELECT COALESCE(-SUM(x.quantity), 0) FROM entries x WHERE x.return_of = entries.id) AS returned_qty,
  (SELECT COALESCE(-SUM(x.total), 0) FROM entries x WHERE x.return_of = entries.id) AS refunded,
  (SELECT COALESCE(-SUM(x.discount), 0) FROM entries x WHERE x.return_of = entries.id) AS returned_discount,
  (SELECT COALESCE(-SUM(x.tax_waived), 0) FROM entries x WHERE x.return_of = entries.id) AS returned_waived,
  (SELECT COALESCE(-SUM(x.tax_saved), 0) FROM entries x WHERE x.return_of = entries.id) AS returned_tax_saved,
  (SELECT MIN(x.entry_date) FROM entries x WHERE x.return_of = entries.id) AS first_return,
  (SELECT p.entry_date FROM entries p WHERE p.id = entries.return_of) AS purchase_date`;
const getEntry = (id) => budgetDb.prepare(`SELECT ${ENTRY_COLS} FROM entries WHERE id = ?`).get(id);

export function listEntries(q = {}) {
  const f = entryFilter(q);
  // category_name stays as saved; current_category is today's name, used for grouping.
  const names = new Map(configDb.prepare('SELECT id, name FROM categories').all().map((c) => [c.id, c.name]));
  const accounts = accountNames();
  // slip_items is the size of the whole slip, even when the filter shows only part of it.
  return budgetDb.prepare(`SELECT ${ENTRY_COLS}, (SELECT COUNT(*) FROM entries s WHERE s.slip_id = entries.slip_id) AS slip_items
    FROM entries ${f.sql} ORDER BY entry_date DESC, id`).all(...f.args)
    .map((e) => ({ ...e, current_category: names.get(e.category_id) ?? e.category_name,
      account_name: accounts.get(e.account_id) ?? null }));
}

app.get('/api/entries', wrap((req, res) => res.json(listEntries(req.query))));

// Checks the discount and waived tax of a purchase and returns them, with its taxes, ready for roundBill.
function checkPurchase(e, taxes, label = '') {
  const taxable = fitTax(e.taxable, taxes);
  const amount = (v, name) => {
    const n = Number(v || 0);
    if (!(n >= 0)) throw bad(`${label}${name} must be 0 or more.`);
    return round2(n);
  };
  const next = { ...e, ...taxes, taxable, discount: amount(e.discount, 'The discount'), tax_waived: taxable ? amount(e.tax_waived, 'The tax waived') : 0 };
  const { gross } = entryAmounts({ ...next, discount: 0 });
  if (next.discount > gross) throw bad(`${label}The discount cannot be more than the price ($${gross.toFixed(2)}).`);
  return next;
}
function checkWaived(e, label = '') {
  const a = entryAmounts(e);
  if (e.tax_waived > a.tax_waived) throw bad(`${label}The tax waived cannot be more than the tax ($${a.tax_waived.toFixed(2)}).`);
}

// Works out the tax of a slip again after one of its items changed. Items with a return stay as they are.
function roundSlip(slipId) {
  const rows = budgetDb.prepare(`SELECT ${ENTRY_COLS} FROM entries WHERE slip_id = ? AND return_of IS NULL ORDER BY id`).all(slipId);
  const locked = (e) => e.returned_qty > 0;
  const set = budgetDb.prepare('UPDATE entries SET gst_round = ?, qst_round = ?, tax_waived = ?, tax_saved = ?, total = ? WHERE id = ?');
  for (const e of roundBill(rows, locked)) {
    if (locked(e)) continue;
    const a = entryAmounts(e);
    set.run(e.gst_round, e.qst_round, a.tax_waived, a.tax_saved, a.total, e.id);
  }
}

// Save a whole form at once. Rows with item_id === 'other' create the item in config first.
app.post('/api/entries', wrap((req, res) => {
  const { entry_date, period = 'monthly', rows } = req.body;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(entry_date || '')) throw bad('A valid date is required.');
  if (!Array.isArray(rows) || rows.length === 0) throw bad('Add at least one row.');
  const taxes = taxesOf(getTaxes());
  const account = requireAccount(req.body.account_id); // one account pays the whole slip

  const getCat = configDb.prepare('SELECT * FROM categories WHERE id = ?');
  const getItem = configDb.prepare('SELECT * FROM items WHERE id = ?');
  const addUnit = configDb.prepare('INSERT OR IGNORE INTO units (name) VALUES (?)');
  const ins = budgetDb.prepare(`INSERT INTO entries
    (entry_date, period, category_id, category_name, item_id, item_name, quantity, unit, unit_price, taxable, discount, tax_waived, tax_saved, gst_round, qst_round, total, note, account_id, gst_name, gst_rate, qst_name, qst_rate)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);

  // Validate + resolve everything before writing anything.
  const prepared = rows.map((r, i) => {
    const cat = getCat.get(r.category_id);
    if (!cat) throw bad(`Row ${i + 1}: choose a category.`);
    let item;
    if (r.item_id === 'other') {
      if (!clean(r.new_item_name)) throw bad(`Row ${i + 1}: type the new item name.`);
      item = { pending: true, name: clean(r.new_item_name) };
    } else {
      item = getItem.get(r.item_id);
      if (!item) throw bad(`Row ${i + 1}: choose an item.`);
    }
    const qty = Number(r.quantity), price = Number(r.unit_price);
    const label = `Row ${i + 1} (${item.name})`;
    if (!(qty > 0)) throw bad(`${label}: quantity must be more than 0.`);
    if (!(price > 0)) throw bad(`${label}: enter the price you paid.`);
    return { r, cat, item, qty, price, label: `${label}: `, e: checkPurchase({ ...r, quantity: qty, unit_price: price }, taxes, `${label}: `) };
  });
  // The tax is worked out on the whole bill, like the store does.
  roundBill(prepared.map((p) => p.e)).forEach((e, i) => {
    checkWaived(e, prepared[i].label);
    Object.assign(prepared[i], { e, a: entryAmounts(e) });
  });
  requireFunds(account, entry_date, round2(prepared.reduce((s, p) => s + p.a.total, 0)));

  const created = [];
  configDb.transaction(() => {
    for (const p of prepared) {
      if (p.item.pending) {
        p.item = upsertItem({
          category_id: p.cat.id, name: p.item.name, default_unit: p.r.unit,
          default_qty: p.qty, default_price: p.price, frequency: period,
        });
        created.push(p.item);
      }
      if (clean(p.r.unit)) addUnit.run(clean(p.r.unit));
    }
  })();

  // Remember the last price paid so the form and shopping list estimates stay current —
  // only when it was bought in the item's usual unit (a monthly electricity bill must not
  // replace the yearly electricity amount).
  const setPrice = configDb.prepare('UPDATE items SET default_price = ? WHERE id = ?');
  const setTax = configDb.prepare('UPDATE items SET default_tax = ? WHERE id = ?');
  const setUnitPrice = configDb.prepare('UPDATE items SET default_price = ?, default_unit = ? WHERE id = ?');
  configDb.transaction(() => {
    for (const p of prepared) {
      if (!p.item?.id) continue;
      setTax.run(p.e.taxable, p.item.id);
      const unit = clean(p.r.unit);
      const usual = clean(p.item.default_unit);
      if (!usual && unit) setUnitPrice.run(round2(p.price), unit, p.item.id);
      else if (usual.toLowerCase() === unit.toLowerCase()) setPrice.run(round2(p.price), p.item.id);
    }
  })();

  const ids = [];
  budgetDb.transaction(() => {
    for (const p of prepared) {
      const { lastInsertRowid } = ins.run(entry_date, period, p.cat.id, p.cat.name, p.item.id, p.item.name,
        p.qty, clean(p.r.unit) || null, round2(p.price), p.e.taxable, p.a.discount, p.a.tax_waived,
        p.a.tax_saved, p.e.gst_round, p.e.qst_round, p.a.total, clean(p.r.note) || null, account,
        taxes.gst_name, taxes.gst_rate, taxes.qst_name, taxes.qst_rate);
      ids.push(lastInsertRowid);
    }
    // Everything saved together is one slip.
    const setSlip = budgetDb.prepare('UPDATE entries SET slip_id = ? WHERE id = ?');
    ids.forEach((id) => setSlip.run(ids[0], id));
  })();
  res.status(201).json({ saved: ids.length, created_items: created });
}));

// Return items from one slip. Each return is saved as its own slip on the refund date, linked to
// the purchase, with a negative quantity and total so every spending total goes down.
app.post('/api/returns', wrap((req, res) => {
  const { return_date, slip_id, note, rows } = req.body;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(return_date || '')) throw bad('A valid refund date is required.');
  if (!Array.isArray(rows) || rows.length === 0) throw bad('Choose at least one item to return.');
  const account = requireAccount(req.body.account_id); // where the money came back to
  const seen = new Set();
  const prepared = rows.map((r) => {
    const e = getEntry(r.entry_id);
    if (!e || e.return_of || String(e.slip_id) !== String(slip_id)) throw bad('Choose items from the selected slip.');
    if (seen.has(e.id)) throw bad(`${e.item_name} is listed twice.`);
    seen.add(e.id);
    const quantity = Number(r.quantity), left = qtyLeft(e);
    if (!(quantity > 0)) throw bad(`${e.item_name}: quantity to return must be more than 0.`);
    if (quantity > left) throw bad(`${e.item_name}: only ${left} left to return.`);
    if (return_date < e.entry_date) throw bad(`The refund date cannot be before the purchase (${e.entry_date}).`);
    return { e, quantity, back: returnAmounts(e, quantity) };
  });
  // Returning all of an item at once also gives back the cent that made its bill add up.
  const roundBack = (e, quantity) => (quantity >= e.quantity ? [-e.gst_round, -e.qst_round] : [0, 0]);
  const ins = budgetDb.prepare(`INSERT INTO entries
    (entry_date, period, category_id, category_name, item_id, item_name, quantity, unit, unit_price, taxable, discount, tax_waived, tax_saved, gst_round, qst_round, total, note, return_of, account_id, gst_name, gst_rate, qst_name, qst_rate)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  budgetDb.transaction(() => {
    const ids = prepared.map(({ e, quantity, back }) => ins.run(return_date, e.period, e.category_id, e.category_name,
      e.item_id, e.item_name, -quantity, e.unit, e.unit_price, e.taxable,
      -back.discount, -back.tax_waived, -back.tax_saved, ...roundBack(e, quantity), -back.total, clean(note) || null, e.id, account,
      e.gst_name, e.gst_rate, e.qst_name, e.qst_rate).lastInsertRowid);
    const setSlip = budgetDb.prepare('UPDATE entries SET slip_id = ? WHERE id = ?');
    ids.forEach((id) => setSlip.run(ids[0], id));
  })();
  res.status(201).json({ saved: prepared.length, refund: round2(prepared.reduce((s, p) => s + p.back.total, 0)) });
}));

// Money back for a purchase that is not in the app. Saved as a return of 1 with the whole amount, tax
// included. The item's usual price and tax stay as they are.
app.post('/api/refunds', wrap((req, res) => {
  const { return_date, category_id, item_id, note } = req.body;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(return_date || '')) throw bad('A valid refund date is required.');
  const cat = configDb.prepare('SELECT * FROM categories WHERE id = ?').get(category_id ?? null);
  if (!cat) throw bad('Choose a category.');
  const name = clean(req.body.new_item_name);
  let item = item_id === 'other' ? null : configDb.prepare('SELECT * FROM items WHERE id = ? AND category_id = ?').get(item_id ?? null, cat.id);
  if (item_id === 'other' ? !name : !item) throw bad(item_id === 'other' ? 'Type the new item name.' : 'Choose an item.');
  const amount = round2(req.body.amount);
  if (!(amount > 0)) throw bad('Enter the amount you got back.');
  const account = requireAccount(req.body.account_id);
  item ??= upsertItem({ category_id: cat.id, name, frequency: 'other' });
  budgetDb.transaction(() => {
    const { lastInsertRowid: id } = budgetDb.prepare(`INSERT INTO entries
      (entry_date, period, category_id, category_name, item_id, item_name, quantity, unit_price, total, note, return_of, account_id)
      VALUES (?, 'monthly', ?, ?, ?, ?, -1, ?, ?, ?, -1, ?)`)
      .run(return_date, cat.id, cat.name, item.id, item.name, amount, -amount, clean(note) || null, account);
    budgetDb.prepare('UPDATE entries SET slip_id = id WHERE id = ?').run(id);
  })();
  res.status(201).json({ refund: amount });
}));

app.put('/api/entries/:id', wrap((req, res) => {
  const cur = getEntry(req.params.id);
  if (!cur) throw bad('Entry not found.');
  const n = { ...cur, ...req.body };
  const account = changeAccount(n.account_id, cur.account_id);
  if (cur.return_of) {
    // The amounts of a return come from its purchase, so only the date, account and note can change.
    if (!/^\d{4}-\d{2}-\d{2}$/.test(n.entry_date || '')) throw bad('A valid date is required.');
    if (n.entry_date < cur.purchase_date) throw bad(`The refund date cannot be before the purchase (${cur.purchase_date}).`);
    keepFunded(budgetDb, () => budgetDb.prepare('UPDATE entries SET entry_date = ?, note = ?, account_id = ? WHERE id = ?')
      .run(n.entry_date, clean(n.note) || null, account, cur.id));
    return res.json(getEntry(cur.id));
  }
  const qty = Number(n.quantity), price = round2(n.unit_price);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(n.entry_date || '')) throw bad('A valid date is required.');
  if (!(qty > 0) || !(Number(n.unit_price) > 0)) throw bad('Quantity and price must be more than 0.');
  const e = checkPurchase({ ...n, quantity: qty, unit_price: price, gst_round: cur.gst_round, qst_round: cur.qst_round }, taxesOf(cur));
  const changed = qty !== cur.quantity || price !== cur.unit_price || e.taxable !== cur.taxable || e.discount !== cur.discount || e.tax_waived !== cur.tax_waived;
  if (cur.returned_qty > 0) {
    if (changed) {
      throw bad('This item has a return. Delete the return first to change the quantity, price, discount or tax.');
    }
    if (n.entry_date > cur.first_return) throw bad(`The purchase date cannot be after its return (${cur.first_return}).`);
  }
  if (changed) {
    const others = budgetDb.prepare(`SELECT ${ENTRY_COLS} FROM entries WHERE slip_id = ? AND return_of IS NULL AND id <> ?`).all(cur.slip_id, cur.id);
    Object.assign(e, roundBill([e, ...others], (x) => x.returned_qty > 0)[0]);
    checkWaived(e);
  }
  const a = changed ? entryAmounts(e) : cur;
  keepFunded(budgetDb, () => {
    budgetDb.prepare(`UPDATE entries SET entry_date=?, period=?, quantity=?, unit=?, unit_price=?, taxable=?, discount=?, tax_waived=?, tax_saved=?, total=?, note=?, account_id=? WHERE id=?`)
    .run(n.entry_date, n.period === 'yearly' ? 'yearly' : 'monthly', qty, clean(n.unit) || null, price,
      e.taxable, e.discount, a.tax_waived, a.tax_saved, a.total, clean(n.note) || null, account, cur.id);
    if (changed) roundSlip(cur.slip_id);
  });
  res.json(budgetDb.prepare('SELECT * FROM entries WHERE id = ?').get(cur.id));
}));

app.delete('/api/entries/:id', wrap((req, res) => {
  const cur = getEntry(req.params.id);
  if (cur?.returned_qty > 0) throw bad('This item has a return. Delete the return first.');
  keepFunded(budgetDb, () => {
    budgetDb.prepare('DELETE FROM entries WHERE id = ?').run(req.params.id);
    if (cur && !cur.return_of) roundSlip(cur.slip_id);
  });
  res.json({ ok: true });
}));

registerFinance(app, wrap, { upsertItem });
registerAccounts(app, wrap);
registerBackup(app, wrap);

// ---------------- Excel export ----------------
app.get('/api/export', async (req, res) => {
  try {
    const inBudget = budgetItemIds();
    const entries = listEntries(req.query).reverse()
      .map((e) => ({ ...e, in_budget: e.item_id != null && inBudget.has(e.item_id) ? 'Yes' : 'No' }));
    const cats = configDb.prepare('SELECT * FROM categories WHERE active = 1 ORDER BY sort_order').all();
    const items = configDb.prepare(`SELECT i.*, c.name AS category_name FROM items i
      JOIN categories c ON c.id = i.category_id WHERE i.active = 1 AND c.active = 1
      ORDER BY c.sort_order, i.name`).all();
    const q = req.query;
    const dateWhere = (col) => {
      const w = [], a = [];
      if (q.from) { w.push(`${col} >= ?`); a.push(q.from); }
      if (q.to) { w.push(`${col} <= ?`); a.push(q.to); }
      return [w.length ? 'WHERE ' + w.join(' AND ') : '', a];
    };
    const [iw, ia] = dateWhere('income_date');
    const income = budgetDb.prepare(`SELECT * FROM income ${iw} ORDER BY income_date, id`).all(...ia)
      .map((r) => ({ ...r, account_name: accountNames().get(r.account_id) }));
    const [cw, ca] = dateWhere('contrib_date');
    const contributions = budgetDb.prepare(`SELECT * FROM contributions ${cw} ORDER BY contrib_date, id`).all(...ca);
    const wb = buildWorkbook({ entries, cats, items, filters: q, income, contributions,
      budgets: budgetRows(), budgetItems: budgetItems(), goals: goalsWithProgress(),
      accounts: accountsWithBalance(true), transfers: listTransfers(q.from, q.to), taxes: getTaxes() });
    const stamp = new Date().toLocaleDateString('en-CA'); // local date, not UTC
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="household-budget-${stamp}.xlsx"`);
    await wb.xlsx.write(res);
    res.end();
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ---------------- Serve built client ----------------
const dist = path.resolve(__dirname, '..', 'client', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api).*/, (req, res) => res.sendFile(path.join(dist, 'index.html')));
}

const PORT = process.env.PORT || 3001;
const server = app.listen(PORT, '127.0.0.1', () => {
  console.log(`Household Budget v2.1 running at http://localhost:${PORT}`);
});
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error(`\nPort ${PORT} is already in use. Another copy of the app (maybe the old version) is still running.`);
    console.error('Close that window or press Ctrl+C in it, then start again.\n');
    process.exit(1);
  }
  throw e;
});

// Started by the installed Windows app: stop when it closes, even if it was ended by force.
if (process.env.HB_LAUNCHER) {
  process.stdin.resume();
  process.stdin.on('close', () => {
    backUpOnClose();
    for (const db of [configDb, budgetDb]) try { db.close(); } catch { /* already closed */ }
    process.exit(0);
  });
}
