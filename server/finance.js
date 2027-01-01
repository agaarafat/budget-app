// Budgets, income, savings goals and the dashboard.
import { configDb, budgetDb } from './db.js';
import { requireAccount, changeAccount, accountNames, keepFunded } from './accounts.js';

const round2 = (n) => Math.round(((Number(n) || 0) + Number.EPSILON) * 100) / 100;
const clean = (s) => String(s ?? '').trim();
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const bad = (msg) => Object.assign(new Error(msg), { status: 400 });

// ---------- Budget = the items you picked, with planned quantity × price ----------
// A monthly item counts 12× in the yearly budget; a yearly item counts 1/12 in the monthly budget.
// An item with no frequency ('') is counted once in the year, like a yearly item.
const budgetFrequency = (f) => (['monthly', 'yearly', ''].includes(f) ? f : 'monthly');
export function budgetItems() {
  const rows = configDb.prepare(`
    SELECT b.*, i.name AS item_name, i.category_id, c.name AS category_name, c.sort_order
    FROM budget_items b
    JOIN items i ON i.id = b.item_id AND i.active = 1
    JOIN categories c ON c.id = i.category_id AND c.active = 1
    ORDER BY c.sort_order, i.name`).all()
    .map((r) => {
      const amount = round2(r.quantity * r.unit_price);
      const yearlyExact = r.frequency === 'monthly' ? amount * 12 : amount;
      return { ...r, amount, yearlyExact, yearly: round2(yearlyExact) };
    });
  return allocateMonthly(rows);
}

// Monthly amounts in whole cents that always add up to the monthly total (yearly ÷ 12):
// round each item down to the cent, then give the leftover cents to the items with the
// largest remainders. So items, categories and the total never disagree by a cent.
function allocateMonthly(rows) {
  const exact = rows.map((r) => (r.yearlyExact * 100) / 12);
  const floors = exact.map((x) => Math.floor(x + 1e-9));
  let left = Math.round((rows.reduce((s, r) => s + r.yearlyExact, 0) * 100) / 12) - floors.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => [x - floors[i], i]).sort((a, b) => b[0] - a[0]);
  for (const [, i] of order) { if (left <= 0) break; floors[i] += 1; left -= 1; }
  return rows.map((r, i) => ({ ...r, monthly: floors[i] / 100 }));
}

// Category budgets, summed from the chosen items (exact, then rounded once).
// Only categories that have budget items appear.
export function budgetRows() {
  const by = new Map();
  for (const b of budgetItems()) {
    const c = by.get(b.category_id) || { category_id: b.category_id, name: b.category_name, sort_order: b.sort_order, yearlyExact: 0, items: 0 };
    c.yearlyExact += b.yearlyExact; c.monthlyCents = (c.monthlyCents || 0) + Math.round(b.monthly * 100); c.items += 1;
    by.set(b.category_id, c);
  }
  return [...by.values()].map((c) => ({ ...c, monthly: c.monthlyCents / 100, yearly: round2(c.yearlyExact) }));
}

// Same rule as budgetItems(): removed items and categories no longer count as budgeted.
export const budgetItemIds = () => new Set(budgetItems().map((b) => b.item_id));

function goalsWithProgress() {
  const saved = Object.fromEntries(budgetDb.prepare(
    'SELECT goal_id, SUM(amount) AS s FROM contributions GROUP BY goal_id').all().map((r) => [r.goal_id, r.s]));
  const today = new Date();
  return configDb.prepare('SELECT * FROM goals WHERE active = 1 ORDER BY target_date IS NULL, target_date, name').all()
    .map((g) => {
      const s = round2(saved[g.id] || 0);
      const remaining = Math.max(0, round2(g.target - s));
      let months_left = null, per_month = null;
      if (g.target_date) {
        const d = new Date(g.target_date + 'T00:00:00');
        months_left = Math.max(1, (d.getFullYear() - today.getFullYear()) * 12 + d.getMonth() - today.getMonth() + 1);
        per_month = round2(remaining / months_left);
      }
      return { ...g, saved: s, remaining, pct: g.target > 0 ? Math.max(0, Math.min(100, (s / g.target) * 100)) : 0, months_left, per_month };
    });
}

function sumBy(db, table, dateCol, amountCol, from, to, extra = '') {
  return db.prepare(`SELECT COALESCE(SUM(${amountCol}),0) AS s FROM ${table} WHERE ${dateCol} BETWEEN ? AND ? ${extra}`).get(from, to).s;
}

function range(year, month) {
  if (month) {
    const m = String(month).padStart(2, '0');
    const last = new Date(year, Number(month), 0).getDate();
    return [`${year}-${m}-01`, `${year}-${m}-${last}`];
  }
  return [`${year}-01-01`, `${year}-12-31`];
}

function totals(year, month) {
  const [from, to] = range(year, month);
  const income = sumBy(budgetDb, 'income', 'income_date', 'amount', from, to);
  const spent = sumBy(budgetDb, 'entries', 'entry_date', 'total', from, to);
  const saved = sumBy(budgetDb, 'contributions', 'contrib_date', 'amount', from, to);
  // Already left out of spent, so these are for information only.
  const discount = round2(sumBy(budgetDb, 'entries', 'entry_date', 'discount', from, to));
  const taxWaived = round2(sumBy(budgetDb, 'entries', 'entry_date', 'tax_saved', from, to));
  return { income: round2(income), spent: round2(spent), saved: round2(saved), net: round2(income - spent - saved),
    discount, taxWaived, notPaid: round2(discount + taxWaived) };
}

export function registerFinance(app, wrap, { upsertItem }) {
  // ---------- Budget planner ----------
  app.get('/api/budget-items', wrap((req, res) => res.json(budgetItems())));

  // Add one or more items to the budget. item_id 'other' creates a new item in the list first.
  // Adding an item that is already in the budget updates its plan instead of duplicating it.
  app.post('/api/budget-items', wrap((req, res) => {
    const rows = Array.isArray(req.body.rows) ? req.body.rows : [req.body];
    const getItem = configDb.prepare('SELECT * FROM items WHERE id = ? AND active = 1');
    const prepared = rows.map((r, i) => {
      const quantity = Number(r.quantity ?? 1), unit_price = Number(r.unit_price || 0);
      if (!(quantity >= 0) || !(unit_price >= 0)) throw bad(`Row ${i + 1}: quantity and price must be numbers.`);
      const frequency = budgetFrequency(r.frequency);
      if (r.item_id === 'other') {
        if (!clean(r.new_item_name)) throw bad(`Row ${i + 1}: type the new item name.`);
        if (!r.category_id) throw bad(`Row ${i + 1}: choose a category.`);
        return { r, quantity, unit_price, frequency, pending: true };
      }
      const item = getItem.get(r.item_id);
      if (!item) throw bad(`Row ${i + 1}: choose an item.`);
      return { r, quantity, unit_price, frequency, item };
    });
    const up = configDb.prepare(`INSERT INTO budget_items (item_id, quantity, unit, unit_price, frequency, note)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(item_id) DO UPDATE SET quantity = excluded.quantity, unit = excluded.unit,
        unit_price = excluded.unit_price, frequency = excluded.frequency, note = excluded.note`);
    configDb.transaction(() => {
      for (const p of prepared) {
        if (p.pending) p.item = upsertItem({ category_id: p.r.category_id, name: p.r.new_item_name,
          default_unit: p.r.unit, default_qty: p.quantity, default_price: p.unit_price || null, frequency: p.frequency });
        up.run(p.item.id, p.quantity, clean(p.r.unit) || p.item.default_unit || null, round2(p.unit_price), p.frequency, clean(p.r.note) || null);
        if (clean(p.r.unit)) configDb.prepare('INSERT OR IGNORE INTO units (name) VALUES (?)').run(clean(p.r.unit));
      }
    })();
    res.status(201).json(budgetItems());
  }));

  app.put('/api/budget-items/:id', wrap((req, res) => {
    const cur = configDb.prepare('SELECT * FROM budget_items WHERE id = ?').get(req.params.id);
    if (!cur) throw bad('Budget item not found.');
    const n = { ...cur, ...req.body };
    const quantity = Number(n.quantity), unit_price = Number(n.unit_price || 0);
    if (!(quantity >= 0) || !(unit_price >= 0)) throw bad('Quantity and price must be numbers.');
    configDb.prepare('UPDATE budget_items SET quantity=?, unit=?, unit_price=?, frequency=?, note=? WHERE id=?')
      .run(quantity, clean(n.unit) || null, round2(unit_price), budgetFrequency(n.frequency), clean(n.note) || null, cur.id);
    res.json(budgetItems());
  }));

  app.delete('/api/budget-items/:id', wrap((req, res) => {
    configDb.prepare('DELETE FROM budget_items WHERE id = ?').run(req.params.id);
    res.json(budgetItems());
  }));

  // ---------- Income ----------
  app.get('/api/income', wrap((req, res) => {
    const where = [], args = [];
    if (req.query.from) { where.push('income_date >= ?'); args.push(req.query.from); }
    if (req.query.to) { where.push('income_date <= ?'); args.push(req.query.to); }
    if (req.query.source) { where.push('source = ?'); args.push(req.query.source); }
    const sql = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const names = accountNames();
    res.json(budgetDb.prepare(`SELECT * FROM income ${sql} ORDER BY income_date DESC, id DESC`).all(...args)
      .map((r) => ({ ...r, account_name: names.get(r.account_id) ?? null })));
  }));

  app.get('/api/income-sources', wrap((req, res) =>
    res.json(configDb.prepare('SELECT name FROM income_sources ORDER BY name').all().map((r) => r.name))));

  app.post('/api/income', wrap((req, res) => {
    const rows = Array.isArray(req.body.rows) ? req.body.rows : [req.body];
    const prepared = rows.filter((r) => clean(r.source) || r.amount).map((r, i) => {
      if (!isDate(r.income_date)) throw bad(`Row ${i + 1}: choose a date.`);
      if (!clean(r.source)) throw bad(`Row ${i + 1}: choose or type a source.`);
      const amount = Number(r.amount);
      if (!(amount > 0)) throw bad(`Row ${i + 1}: amount must be more than 0.`);
      return { ...r, source: clean(r.source), amount: round2(amount), account: requireAccount(r.account_id) };
    });
    if (!prepared.length) throw bad('Add at least one income row.');
    const addSrc = configDb.prepare('INSERT OR IGNORE INTO income_sources (name) VALUES (?)');
    prepared.forEach((r) => addSrc.run(r.source));
    const ins = budgetDb.prepare('INSERT INTO income (income_date, source, amount, note, account_id) VALUES (?, ?, ?, ?, ?)');
    budgetDb.transaction(() => prepared.forEach((r) => ins.run(r.income_date, r.source, r.amount, clean(r.note) || null, r.account)))();
    res.status(201).json({ saved: prepared.length });
  }));

  app.put('/api/income/:id', wrap((req, res) => {
    const cur = budgetDb.prepare('SELECT * FROM income WHERE id = ?').get(req.params.id);
    if (!cur) throw bad('Income row not found.');
    const n = { ...cur, ...req.body };
    if (!isDate(n.income_date) || !clean(n.source) || !(Number(n.amount) > 0)) throw bad('Date, source and a positive amount are required.');
    const account = changeAccount(n.account_id, cur.account_id);
    keepFunded(budgetDb, () => budgetDb.prepare('UPDATE income SET income_date=?, source=?, amount=?, note=?, account_id=? WHERE id=?')
      .run(n.income_date, clean(n.source), round2(n.amount), clean(n.note) || null, account, cur.id));
    configDb.prepare('INSERT OR IGNORE INTO income_sources (name) VALUES (?)').run(clean(n.source));
    res.json(budgetDb.prepare('SELECT * FROM income WHERE id = ?').get(cur.id));
  }));

  app.delete('/api/income/:id', wrap((req, res) => {
    keepFunded(budgetDb, () => budgetDb.prepare('DELETE FROM income WHERE id = ?').run(req.params.id));
    res.json({ ok: true });
  }));

  // ---------- Savings goals ----------
  app.get('/api/goals', wrap((req, res) => res.json(goalsWithProgress())));

  app.post('/api/goals', wrap((req, res) => {
    const name = clean(req.body.name);
    if (!name) throw bad('Goal name is required.');
    if (!(Number(req.body.target) > 0)) throw bad('Target amount must be more than 0.');
    const td = isDate(req.body.target_date) ? req.body.target_date : null;
    const existing = configDb.prepare('SELECT * FROM goals WHERE name = ?').get(name);
    if (existing) {
      configDb.prepare('UPDATE goals SET active = 1, target = ?, target_date = ? WHERE id = ?').run(round2(req.body.target), td, existing.id);
    } else {
      configDb.prepare('INSERT INTO goals (name, target, target_date) VALUES (?, ?, ?)').run(name, round2(req.body.target), td);
    }
    res.status(201).json(goalsWithProgress());
  }));

  app.put('/api/goals/:id', wrap((req, res) => {
    const cur = configDb.prepare('SELECT * FROM goals WHERE id = ?').get(req.params.id);
    if (!cur) throw bad('Goal not found.');
    const n = { ...cur, ...req.body };
    if (!clean(n.name) || !(Number(n.target) > 0)) throw bad('Name and a positive target are required.');
    configDb.prepare('UPDATE goals SET name=?, target=?, target_date=? WHERE id=?')
      .run(clean(n.name), round2(n.target), isDate(n.target_date) ? n.target_date : null, cur.id);
    budgetDb.prepare('UPDATE contributions SET goal_name = ? WHERE goal_id = ?').run(clean(n.name), cur.id);
    res.json(goalsWithProgress());
  }));

  app.delete('/api/goals/:id', wrap((req, res) => {
    configDb.prepare('UPDATE goals SET active = 0 WHERE id = ?').run(req.params.id);
    res.json({ ok: true });
  }));

  app.get('/api/contributions', wrap((req, res) => {
    const args = [], where = [];
    if (req.query.goal_id) { where.push('goal_id = ?'); args.push(req.query.goal_id); }
    if (req.query.from) { where.push('contrib_date >= ?'); args.push(req.query.from); }
    if (req.query.to) { where.push('contrib_date <= ?'); args.push(req.query.to); }
    const sql = where.length ? 'WHERE ' + where.join(' AND ') : '';
    res.json(budgetDb.prepare(`SELECT * FROM contributions ${sql} ORDER BY contrib_date DESC, id DESC`).all(...args));
  }));

  app.post('/api/contributions', wrap((req, res) => {
    const goal = configDb.prepare('SELECT * FROM goals WHERE id = ? AND active = 1').get(req.body.goal_id);
    if (!goal) throw bad('Choose a goal.');
    if (!isDate(req.body.contrib_date)) throw bad('Choose a date.');
    const amount = round2(req.body.amount);
    if (!amount) throw bad('Amount is required (use a negative number to withdraw).');
    if (amount < 0) {
      const bal = budgetDb.prepare('SELECT COALESCE(SUM(amount),0) AS s FROM contributions WHERE goal_id = ?').get(goal.id).s;
      if (round2(bal + amount) < 0) throw bad(`You can withdraw at most $${round2(bal).toFixed(2)} from ${goal.name}.`);
    }
    budgetDb.prepare('INSERT INTO contributions (goal_id, goal_name, contrib_date, amount, note) VALUES (?, ?, ?, ?, ?)')
      .run(goal.id, goal.name, req.body.contrib_date, round2(amount), clean(req.body.note) || null);
    res.status(201).json(goalsWithProgress());
  }));

  app.delete('/api/contributions/:id', wrap((req, res) => {
    budgetDb.prepare('DELETE FROM contributions WHERE id = ?').run(req.params.id);
    res.json(goalsWithProgress());
  }));

  // ---------- Dashboard ----------
  // ?year=2026            -> yearly view, compared with the yearly budget
  // ?year=2026&month=12   -> monthly view, compared with the monthly budget
  app.get('/api/dashboard', wrap((req, res) => {
    const year = Number(req.query.year) || new Date().getFullYear();
    const month = req.query.month ? Number(req.query.month) : null;
    const [from, to] = range(year, month);

    const months = Array.from({ length: 12 }, (_, i) => ({ month: i + 1, ...totals(year, i + 1) }));

    const scope = totals(year, month);
    const prev = month ? totals(month === 1 ? year - 1 : year, month === 1 ? 12 : month - 1) : totals(year - 1, null);

    // Split spending into items that are in your budget and items outside it.
    const plan = budgetItems();
    const inBudget = new Set(plan.map((b) => b.item_id));
    const catOfItem = Object.fromEntries(plan.map((b) => [b.item_id, b.category_name.toLowerCase()]));
    const spendRows = budgetDb.prepare(`SELECT category_name, item_id, item_name, SUM(total) AS s FROM entries
      WHERE entry_date BETWEEN ? AND ? GROUP BY category_name, item_id, item_name`).all(from, to);
    const budgetedByItem = {}, budgetedByCat = {}, outsideByItem = [];
    for (const r of spendRows) {
      if (r.item_id != null && inBudget.has(r.item_id)) {
        budgetedByItem[r.item_id] = (budgetedByItem[r.item_id] || 0) + r.s;
        const k = catOfItem[r.item_id];
        budgetedByCat[k] = (budgetedByCat[k] || 0) + r.s;
      } else if (round2(r.s) !== 0) { // below zero when a refund is larger than the spending
        outsideByItem.push({ item_name: r.item_name, category_name: r.category_name, total: round2(r.s) });
      }
    }
    outsideByItem.sort((a, b) => b.total - a.total);

    const categories = budgetRows().map((b) => ({
      name: b.name,
      spent: round2(budgetedByCat[b.name.toLowerCase()] || 0),
      budget: month ? b.monthly : b.yearly,
    })).sort((a, b) => b.budget - a.budget);

    const items = plan.map((b) => ({
      item_name: b.item_name, category_name: b.category_name,
      budget: month ? b.monthly : b.yearly, spent: round2(budgetedByItem[b.item_id] || 0),
    }));

    // Budget vs ALL expenses (inside + outside the budget), per month and for the year.
    // Work from the exact yearly total so 12 months of budget add up to the yearly budget exactly.
    const yearlyExact = plan.reduce((s, b) => s + b.yearlyExact, 0);
    const monthlyBudget = round2(yearlyExact / 12);
    const yearlyBudget = round2(yearlyExact);
    const nowD = new Date();
    const monthsElapsed = year < nowD.getFullYear() ? 12 : year > nowD.getFullYear() ? 0 : nowD.getMonth() + 1;
    let runningExact = 0;
    for (const m of months) {
      m.budget = monthlyBudget;
      m.gap = round2(yearlyExact / 12 - m.spent);
      // Months that have not happened yet don't count toward the running gap.
      if (m.month <= monthsElapsed) { runningExact += yearlyExact / 12 - m.spent; m.runningGap = round2(runningExact); } else m.runningGap = null;
    }
    const yearSpent = round2(months.reduce((s, m) => s + m.spent, 0));
    const spentToDate = round2(months.slice(0, monthsElapsed).reduce((s, m) => s + m.spent, 0));
    const budgetToDate = round2((yearlyExact * monthsElapsed) / 12);
    const gaps = {
      monthlyBudget, yearlyBudget,
      month: month ? { budget: monthlyBudget, spent: months[month - 1].spent, gap: months[month - 1].gap } : null,
      year: { budget: yearlyBudget, spent: yearSpent, gap: round2(yearlyExact - yearSpent),
        monthsElapsed, budgetToDate, spentToDate, gapToDate: round2((yearlyExact * monthsElapsed) / 12 - spentToDate) },
    };

    // Discounts and waived tax added up since January, and since the first entry.
    let notPaidSoFar = 0;
    for (const m of months) { notPaidSoFar = round2(notPaidSoFar + m.notPaid); m.notPaidSoFar = notPaidSoFar; }
    const notPaidAllTime = round2(budgetDb.prepare('SELECT COALESCE(SUM(discount + tax_saved), 0) AS s FROM entries').get().s);

    const budgetTotal = month ? monthlyBudget : yearlyBudget;
    const budgetedSpent = round2(categories.reduce((s, c) => s + c.spent, 0));
    const outsideSpent = round2(outsideByItem.reduce((s, r) => s + r.total, 0));

    const topItems = budgetDb.prepare(`SELECT item_name, category_name, SUM(total) AS total, COUNT(*) AS n
      FROM entries WHERE entry_date BETWEEN ? AND ? GROUP BY item_name, category_name HAVING SUM(total) > 0.004 ORDER BY total DESC LIMIT 8`).all(from, to)
      .map((r) => ({ ...r, total: round2(r.total) }));

    const incomeBySource = budgetDb.prepare(`SELECT source, SUM(amount) AS total FROM income
      WHERE income_date BETWEEN ? AND ? GROUP BY source ORDER BY total DESC`).all(from, to)
      .map((r) => ({ ...r, total: round2(r.total) }));

    const years = [...new Set([
      new Date().getFullYear(),
      ...budgetDb.prepare(`SELECT DISTINCT substr(entry_date,1,4) AS y FROM entries
        UNION SELECT DISTINCT substr(income_date,1,4) FROM income
        UNION SELECT DISTINCT substr(contrib_date,1,4) FROM contributions`).all().map((r) => Number(r.y)),
    ])].sort((a, b) => b - a);

    res.json({
      year, month, from, to, years,
      totals: { ...scope, budget: budgetTotal, budgetedSpent, outsideSpent,
        notPaidYear: notPaidSoFar, notPaidAllTime,
        savingsRate: scope.income > 0 ? round2((scope.saved / scope.income) * 100) : null },
      previous: prev,
      gaps, months, categories, budgetItems: items, outsideItems: outsideByItem.filter((r) => r.total > 0).slice(0, 10),
      topItems, incomeBySource, goals: goalsWithProgress(),
    });
  }));
}

export { goalsWithProgress };
