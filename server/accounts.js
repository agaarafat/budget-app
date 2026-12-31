import { configDb, budgetDb } from './db.js';

const round2 = (n) => Math.round(((Number(n) || 0) + Number.EPSILON) * 100) / 100;
const clean = (s) => String(s ?? '').trim();
const bad = (msg) => Object.assign(new Error(msg), { status: 400 });
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
export const ACCOUNT_TYPES = ['checking', 'savings', 'credit', 'cash', 'other'];

// Balances are what the account is worth to you: money owed on a credit card is negative.
// opening_balance is the amount at the start of start_date, so anything dated earlier is
// already part of it and is left out of the balance.

export const activeAccounts = () => configDb.prepare('SELECT * FROM accounts WHERE active = 1 ORDER BY id').all();
export const accountNames = () => new Map(configDb.prepare('SELECT id, name FROM accounts').all().map((a) => [a.id, a.name]));

// The account for a new entry. Required as soon as the household has an account.
export function requireAccount(id) {
  const list = activeAccounts();
  if (!list.length) return null;
  const a = list.find((x) => String(x.id) === String(id ?? ''));
  if (!a) throw bad('Choose an account.');
  return a.id;
}
// The account for an edited entry. Entries from before accounts existed, or in a closed account, may stay as they are.
export const changeAccount = (id, current) => (String(id ?? '') === String(current ?? '') ? current : requireAccount(id));

// Everything that moved money in or out of an account, oldest first. A slip is one line.
function movements(account) {
  const names = accountNames();
  const slips = budgetDb.prepare(`SELECT MIN(id) AS id, entry_date AS date, SUM(total) AS total, COUNT(*) AS n,
      GROUP_CONCAT(item_name, char(31)) AS items, MAX(return_of IS NOT NULL) AS is_return, MIN(created_at) AS created_at, MIN(note) AS note
    FROM entries WHERE account_id = ? GROUP BY slip_id, entry_date`).all(account.id).map((r) => {
    const items = r.items.split('\u001f');
    return { ...r, kind: r.is_return ? 'refund' : 'spending', amount: -r.total,
      description: items.slice(0, 4).join(', ') + (items.length > 4 ? `, +${items.length - 4} more` : ''), note: r.n === 1 ? r.note : null };
  });
  const income = budgetDb.prepare('SELECT * FROM income WHERE account_id = ?').all(account.id)
    .map((r) => ({ ...r, kind: 'income', date: r.income_date, amount: r.amount, description: r.source }));
  const transfers = budgetDb.prepare('SELECT * FROM transfers WHERE from_account_id = ? OR to_account_id = ?').all(account.id, account.id)
    .map((r) => {
      const out = r.from_account_id === account.id;
      return { ...r, kind: 'transfer', date: r.transfer_date, amount: out ? -r.amount : r.amount,
        description: out ? `To ${names.get(r.to_account_id)}` : `From ${names.get(r.from_account_id)}` };
    });
  return [...slips, ...income, ...transfers]
    .map(({ id, kind, date, amount, description, note, created_at }) => ({ id, kind, date, amount: round2(amount), description, note, created_at }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(b.created_at) || a.id - b.id);
}

export function accountsWithBalance(all = false) {
  return configDb.prepare(`SELECT * FROM accounts ${all ? '' : 'WHERE active = 1'} ORDER BY id`).all().map((a) => {
    const moves = movements(a);
    return { ...a, movements: moves.length,
      balance: round2(moves.reduce((s, m) => (m.date >= a.start_date ? s + m.amount : s), a.opening_balance)) };
  });
}

// ---------- Only a credit card can go below zero ----------
const dollars = (n) => `${n < 0 ? '-' : ''}$${Math.abs(n).toFixed(2)}`;

// Check a payment before anything is saved. Payments dated before the start date do not change the balance.
export function requireFunds(accountId, date, amount) {
  const a = accountsWithBalance().find((x) => x.id === accountId);
  if (!a || a.type === 'credit' || date < a.start_date || round2(a.balance - amount) >= 0) return;
  throw bad(`Not enough money in ${a.name}: it has ${dollars(a.balance)} and this needs ${dollars(amount)}. Only a credit card can go below zero.`);
}

// Run a change and undo it if it takes an account below zero, or further below. An account that is
// already below zero can still be corrected.
export function keepFunded(db, change) {
  const limited = () => accountsWithBalance(true).filter((a) => a.type !== 'credit');
  return db.transaction(() => {
    const before = new Map(limited().map((a) => [a.id, a.balance]));
    const result = change();
    const short = limited().find((a) => a.balance < 0 && a.balance < (before.get(a.id) ?? 0));
    if (short) throw bad(`This would leave ${short.name} at ${dollars(short.balance)}. Only a credit card can go below zero.`);
    return result;
  })();
}

export const listTransfers = (from, to) => {
  const names = accountNames();
  return budgetDb.prepare('SELECT * FROM transfers WHERE transfer_date >= ? AND transfer_date <= ? ORDER BY transfer_date, id')
    .all(from || '0000', to || '9999').map((t) => ({ ...t, from_name: names.get(t.from_account_id), to_name: names.get(t.to_account_id) }));
};

export function registerAccounts(app, wrap) {
  const find = (id) => {
    const a = configDb.prepare('SELECT * FROM accounts WHERE id = ?').get(id);
    if (!a) throw bad('Account not found.');
    return a;
  };
  const validate = (b, id = 0) => {
    const name = clean(b.name);
    if (!name) throw bad('Account name is required.');
    if (!ACCOUNT_TYPES.includes(b.type)) throw bad('Choose an account type.');
    if (!Number.isFinite(Number(b.opening_balance ?? 0))) throw bad('The starting amount must be a number.');
    if (!isDate(b.start_date)) throw bad('Choose a start date.');
    if (b.active !== 0 && configDb.prepare('SELECT 1 FROM accounts WHERE name = ? AND active = 1 AND id <> ?').get(name, id)) throw bad('You already have an account with that name.');
    return [name, b.type, round2(b.opening_balance), b.start_date];
  };

  app.get('/api/accounts', wrap((req, res) => res.json(accountsWithBalance(true))));

  app.post('/api/accounts', wrap((req, res) => {
    const { lastInsertRowid } = keepFunded(configDb, () => configDb.prepare('INSERT INTO accounts (name, type, opening_balance, start_date) VALUES (?, ?, ?, ?)')
      .run(...validate({ ...req.body, active: 1 })));
    res.status(201).json(find(lastInsertRowid));
  }));

  app.put('/api/accounts/:id', wrap((req, res) => {
    const cur = find(req.params.id);
    const n = { ...cur, ...req.body };
    n.active = n.active ? 1 : 0;
    keepFunded(configDb, () => configDb.prepare('UPDATE accounts SET name = ?, type = ?, opening_balance = ?, start_date = ?, active = ? WHERE id = ?')
      .run(...validate(n, cur.id), n.active, cur.id));
    res.json(find(cur.id));
  }));

  // An account that was used is closed, so its history stays. An unused one is deleted.
  app.delete('/api/accounts/:id', wrap((req, res) => {
    const a = find(req.params.id);
    const used = movements(a).length > 0;
    configDb.prepare(used ? 'UPDATE accounts SET active = 0 WHERE id = ?' : 'DELETE FROM accounts WHERE id = ?').run(a.id);
    res.json({ ok: true, closed: used });
  }));

  app.get('/api/accounts/:id/statement', wrap((req, res) => {
    const a = find(req.params.id);
    const { from = '', to = '' } = req.query;
    const all = movements(a);
    const counted = all.filter((m) => m.date >= a.start_date);
    const opening = round2(counted.filter((m) => from && m.date < from).reduce((s, m) => s + m.amount, a.opening_balance));
    let balance = opening;
    const rows = counted.filter((m) => (!from || m.date >= from) && (!to || m.date <= to))
      .map((m) => ({ ...m, balance: (balance = round2(balance + m.amount)) }));
    const sum = (sign) => round2(rows.reduce((s, m) => (m.amount * sign > 0 ? s + Math.abs(m.amount) : s), 0));
    res.json({
      account: accountsWithBalance(true).find((x) => x.id === a.id),
      not_started: !!to && to < a.start_date, // the whole period is before the account's start date
      from, to, opening, broughtForward: !!from && from > a.start_date, rows, closing: balance,
      money_in: sum(1), money_out: sum(-1), before_start: all.length - counted.length,
    });
  }));

  // ---------- Transfers: money moved between your own accounts, never spending or income ----------
  app.post('/api/transfers', wrap((req, res) => {
    const { from_account_id, to_account_id, transfer_date, note } = req.body;
    if (!isDate(transfer_date)) throw bad('Choose a date.');
    const ids = new Map(activeAccounts().map((a) => [String(a.id), a.id]));
    const from = ids.get(String(from_account_id)), to = ids.get(String(to_account_id));
    if (!from || !to) throw bad('Choose the account to transfer from and the one to transfer to.');
    if (from === to) throw bad('Choose two different accounts.');
    const amount = round2(req.body.amount);
    if (!(amount > 0)) throw bad('The amount must be more than 0.');
    requireFunds(from, transfer_date, amount);
    const { lastInsertRowid } = budgetDb.prepare('INSERT INTO transfers (transfer_date, from_account_id, to_account_id, amount, note) VALUES (?, ?, ?, ?, ?)')
      .run(transfer_date, from, to, amount, clean(note) || null);
    res.status(201).json(budgetDb.prepare('SELECT * FROM transfers WHERE id = ?').get(lastInsertRowid));
  }));

  app.delete('/api/transfers/:id', wrap((req, res) => {
    keepFunded(budgetDb, () => budgetDb.prepare('DELETE FROM transfers WHERE id = ?').run(req.params.id));
    res.json({ ok: true });
  }));
}
