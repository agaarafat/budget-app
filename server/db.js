import { DatabaseSync } from 'node:sqlite'; // built into Node 22.13+ — no native build needed
import fs from 'node:fs';
import path from 'node:path';
import { SEED, UNITS, MIGRATIONS, INCOME_SOURCES } from './seed.js';
import * as general from './seed-general.js';
import { DATA_DIR } from './paths.js';

export { DATA_DIR };
fs.mkdirSync(DATA_DIR, { recursive: true });

// ---------- config.db : categories, items, units ----------
// Opens a database and adds a better-sqlite3-style transaction() helper.
function open(file) {
  const db = new DatabaseSync(path.join(DATA_DIR, file));
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
  db.transaction = (fn) => (...args) => {
    db.exec('BEGIN');
    try { const r = fn(...args); db.exec('COMMIT'); return r; }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  };
  return db;
}

export const configDb = open('config.db');

configDb.exec(`
  CREATE TABLE IF NOT EXISTS categories (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT NOT NULL UNIQUE COLLATE NOCASE,
    sort_order INTEGER NOT NULL DEFAULT 0,
    active     INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS items (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    category_id   INTEGER NOT NULL REFERENCES categories(id),
    name          TEXT NOT NULL COLLATE NOCASE,
    default_unit  TEXT,
    default_qty   REAL,
    default_price REAL,
    frequency     TEXT NOT NULL DEFAULT 'monthly' CHECK (frequency IN ('monthly','yearly','other')),
    active        INTEGER NOT NULL DEFAULT 1,
    UNIQUE (category_id, name)
  );
  CREATE TABLE IF NOT EXISTS units (
    name TEXT PRIMARY KEY COLLATE NOCASE
  );
`);

// The installed Windows version starts with a more general list (see installer/).
const starter = process.env.HB_STARTER === 'general' ? general : { SEED, UNITS, INCOME_SOURCES };
configDb.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, applied_at TEXT)');

// Seed only when empty, so your own edits are never overwritten.
if (configDb.prepare('SELECT COUNT(*) AS n FROM categories').get().n === 0) {
  const insCat = configDb.prepare('INSERT INTO categories (name, sort_order) VALUES (?, ?)');
  const insItem = configDb.prepare(`INSERT INTO items
    (category_id, name, default_unit, default_qty, default_price, frequency) VALUES (?, ?, ?, ?, ?, ?)`);
  const insUnit = configDb.prepare('INSERT OR IGNORE INTO units (name) VALUES (?)');
  configDb.transaction(() => {
    starter.SEED.forEach((cat, i) => {
      const { lastInsertRowid } = insCat.run(cat.name, (i + 1) * 10);
      for (const [name, unit, qty, price, freq] of cat.items) {
        insItem.run(lastInsertRowid, name, unit, qty, price, freq);
      }
    });
    starter.UNITS.forEach((u) => insUnit.run(u));
    // The general list already has what these one-time additions would add.
    for (const key of starter.INCLUDES ?? []) configDb.prepare("INSERT OR IGNORE INTO meta (key, applied_at) VALUES (?, datetime('now','localtime'))").run(key);
  })();
}

// The tax choice used the last time the item was bought, filled in the next time.
if (!configDb.prepare('PRAGMA table_info(items)').all().some((c) => c.name === 'default_tax')) {
  configDb.exec('ALTER TABLE items ADD COLUMN default_tax INTEGER NOT NULL DEFAULT 0');
}

// Savings goals, your budget plan, income sources
configDb.exec(`
  CREATE TABLE IF NOT EXISTS goals (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL UNIQUE COLLATE NOCASE,
    target      REAL NOT NULL DEFAULT 0,
    target_date TEXT,
    active      INTEGER NOT NULL DEFAULT 1
  );
  -- Your customised budget: the items you choose from the list, with planned qty and price.
  CREATE TABLE IF NOT EXISTS budget_items (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    item_id    INTEGER NOT NULL UNIQUE REFERENCES items(id),
    quantity   REAL NOT NULL DEFAULT 1,
    unit       TEXT,
    unit_price REAL NOT NULL DEFAULT 0,
    frequency  TEXT NOT NULL DEFAULT 'monthly' CHECK (frequency IN ('monthly','yearly','')),  -- '' = no frequency
    note       TEXT
  );
  -- Checking, savings, credit cards, cash. Money owed is negative.
  CREATE TABLE IF NOT EXISTS accounts (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    name            TEXT NOT NULL COLLATE NOCASE,
    type            TEXT NOT NULL,
    opening_balance REAL NOT NULL DEFAULT 0,  -- at the start of start_date
    start_date      TEXT NOT NULL,
    active          INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE IF NOT EXISTS income_sources (
    name TEXT PRIMARY KEY COLLATE NOCASE
  );
`);
// Budgets made before the frequency could be left empty: SQLite cannot change a CHECK, so copy the table.
if (!configDb.prepare("SELECT sql FROM sqlite_master WHERE name = 'budget_items'").get().sql.includes("'yearly','')")) {
  configDb.transaction(() => configDb.exec(`
    CREATE TABLE budget_items_new (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id    INTEGER NOT NULL UNIQUE REFERENCES items(id),
      quantity   REAL NOT NULL DEFAULT 1,
      unit       TEXT,
      unit_price REAL NOT NULL DEFAULT 0,
      frequency  TEXT NOT NULL DEFAULT 'monthly' CHECK (frequency IN ('monthly','yearly','')),
      note       TEXT
    );
    INSERT INTO budget_items_new (id, item_id, quantity, unit, unit_price, frequency, note)
      SELECT id, item_id, quantity, unit, unit_price, frequency, note FROM budget_items;
    DROP TABLE budget_items;
    ALTER TABLE budget_items_new RENAME TO budget_items;
  `))();
}
if (configDb.prepare('SELECT COUNT(*) AS n FROM income_sources').get().n === 0) {
  const ins = configDb.prepare('INSERT INTO income_sources (name) VALUES (?)');
  starter.INCOME_SOURCES.forEach((s) => ins.run(s));
}

// One-time additions (see MIGRATIONS in seed.js). Never overwrites or re-adds what you changed.
for (const m of MIGRATIONS) {
  if (configDb.prepare('SELECT 1 FROM meta WHERE key = ?').get(m.key)) continue;
  configDb.transaction(() => {
    const addUnit = configDb.prepare('INSERT OR IGNORE INTO units (name) VALUES (?)');
    (m.units || []).forEach((u) => addUnit.run(u));
    for (const r of m.renames || []) {
      // Rename only if the old name is still there and the new one isn't taken.
      const cat = configDb.prepare('SELECT id FROM categories WHERE name = ?').get(r.category);
      if (cat && !configDb.prepare('SELECT 1 FROM items WHERE category_id = ? AND name = ?').get(cat.id, r.to)) {
        configDb.prepare('UPDATE items SET name = ? WHERE category_id = ? AND name = ?').run(r.to, cat.id, r.from);
      }
    }
    for (const cat of m.categories) {
      let row = configDb.prepare('SELECT * FROM categories WHERE name = ?').get(cat.name);
      if (!row) {
        const after = cat.after && configDb.prepare('SELECT sort_order FROM categories WHERE name = ?').get(cat.after);
        const order = after ? after.sort_order + 5
          : configDb.prepare('SELECT COALESCE(MAX(sort_order),0) + 10 AS o FROM categories').get().o;
        const { lastInsertRowid } = configDb.prepare('INSERT INTO categories (name, sort_order) VALUES (?, ?)').run(cat.name, order);
        row = { id: lastInsertRowid };
      }
      const addItem = configDb.prepare(`INSERT OR IGNORE INTO items
        (category_id, name, default_unit, default_qty, default_price, frequency) VALUES (?, ?, ?, ?, ?, ?)`);
      // Skip names already used in any category, so nothing you added yourself is duplicated.
      const nameTaken = configDb.prepare('SELECT 1 FROM items WHERE name = ?');
      for (const [name, unit, qty, price, freq] of cat.items) {
        if (!nameTaken.get(name)) addItem.run(row.id, name, unit, qty, price, freq);
      }
    }
    configDb.prepare("INSERT INTO meta (key, applied_at) VALUES (?, datetime('now','localtime'))").run(m.key);
  })();
}

// ---------- budget.db : your entered expenses ----------
export const budgetDb = open('budget.db');

budgetDb.exec(`
  CREATE TABLE IF NOT EXISTS entries (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    entry_date    TEXT NOT NULL,              -- YYYY-MM-DD
    period        TEXT NOT NULL DEFAULT 'monthly',
    category_id   INTEGER,
    category_name TEXT NOT NULL,              -- snapshot, so history survives renames
    item_id       INTEGER,
    item_name     TEXT NOT NULL,
    quantity      REAL NOT NULL DEFAULT 0,
    unit          TEXT,
    unit_price    REAL NOT NULL DEFAULT 0,
    total         REAL NOT NULL DEFAULT 0,
    note          TEXT,
    created_at    TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE INDEX IF NOT EXISTS ix_entries_date ON entries(entry_date);

  CREATE TABLE IF NOT EXISTS income (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    income_date TEXT NOT NULL,
    source      TEXT NOT NULL,
    amount      REAL NOT NULL,
    note        TEXT,
    created_at  TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE INDEX IF NOT EXISTS ix_income_date ON income(income_date);

  -- Money put into (positive) or taken out of (negative) a savings goal
  CREATE TABLE IF NOT EXISTS contributions (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    goal_id      INTEGER NOT NULL,
    goal_name    TEXT NOT NULL,
    contrib_date TEXT NOT NULL,
    amount       REAL NOT NULL,
    note         TEXT,
    created_at   TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
  CREATE INDEX IF NOT EXISTS ix_contrib_date ON contributions(contrib_date);

  -- Money moved between two of your own accounts
  CREATE TABLE IF NOT EXISTS transfers (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    transfer_date   TEXT NOT NULL,
    from_account_id INTEGER NOT NULL,
    to_account_id   INTEGER NOT NULL,
    amount          REAL NOT NULL,
    note            TEXT,
    created_at      TEXT NOT NULL DEFAULT (datetime('now','localtime'))
  );
`);

// The account each entry was paid from or into. Empty for entries saved before accounts existed.
for (const table of ['entries', 'income']) {
  if (!budgetDb.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === 'account_id')) {
    budgetDb.exec(`ALTER TABLE ${table} ADD COLUMN account_id INTEGER`);
  }
  budgetDb.exec(`CREATE INDEX IF NOT EXISTS ix_${table}_account ON ${table}(account_id)`);
}

// Above 0 = tax applies. The entry's total includes the tax; unit_price stays before tax.
if (!budgetDb.prepare('PRAGMA table_info(entries)').all().some((c) => c.name === 'taxable')) {
  budgetDb.exec('ALTER TABLE entries ADD COLUMN taxable INTEGER NOT NULL DEFAULT 0');
}

// taxable says which taxes were charged (see TAX_CHOICES in shared/tax.js). discount is taken off before
// tax, tax_waived is extra tax taken off, and tax_saved is all the tax that was not charged.
// All three are negative on a return.
for (const col of ['discount', 'tax_waived', 'tax_saved']) {
  if (!budgetDb.prepare('PRAGMA table_info(entries)').all().some((c) => c.name === col)) {
    budgetDb.exec(`ALTER TABLE entries ADD COLUMN ${col} REAL NOT NULL DEFAULT 0`);
  }
}

// The names and rates of the taxes when the entry was saved, so changing the setting later does not
// change past entries. Entries from before the setting existed were all in Quebec.
for (const col of ["gst_name TEXT NOT NULL DEFAULT 'GST'", 'gst_rate REAL NOT NULL DEFAULT 0.05', "qst_name TEXT NOT NULL DEFAULT 'QST'", 'qst_rate REAL NOT NULL DEFAULT 0.09975']) {
  if (!budgetDb.prepare('PRAGMA table_info(entries)').all().some((c) => c.name === col.split(' ')[0])) {
    budgetDb.exec(`ALTER TABLE entries ADD COLUMN ${col}`);
  }
}

// The cent added to or taken off a tax so the slip's items add up to the tax on the whole bill.
for (const col of ['gst_round', 'qst_round']) {
  if (!budgetDb.prepare('PRAGMA table_info(entries)').all().some((c) => c.name === col)) {
    budgetDb.exec(`ALTER TABLE entries ADD COLUMN ${col} REAL NOT NULL DEFAULT 0`);
  }
}

// A return is an entry with a negative quantity and total; return_of is the id of the purchase,
// or -1 for a refund without a slip, whose purchase is not in the app.
if (!budgetDb.prepare('PRAGMA table_info(entries)').all().some((c) => c.name === 'return_of')) {
  budgetDb.exec('ALTER TABLE entries ADD COLUMN return_of INTEGER');
}
budgetDb.exec('CREATE INDEX IF NOT EXISTS ix_entries_return ON entries(return_of)');

// Entries saved together share a slip_id (the id of the first entry in that save).
if (!budgetDb.prepare('PRAGMA table_info(entries)').all().some((c) => c.name === 'slip_id')) {
  budgetDb.exec('ALTER TABLE entries ADD COLUMN slip_id INTEGER');
}
budgetDb.exec('CREATE INDEX IF NOT EXISTS ix_entries_slip ON entries(slip_id)');

// Entries saved before slips existed: rows from one save were written within a second of each other.
const noSlip = budgetDb.prepare("SELECT id, strftime('%s', created_at) AS t FROM entries WHERE slip_id IS NULL ORDER BY id").all();
if (noSlip.length) {
  const setSlip = budgetDb.prepare('UPDATE entries SET slip_id = ? WHERE id = ?');
  budgetDb.transaction(() => {
    let slip = null, prev = null;
    for (const e of noSlip) {
      const gap = Number(e.t) - prev;
      if (slip === null || gap < 0 || gap > 1) slip = e.id;
      setSlip.run(slip, e.id);
      prev = Number(e.t);
    }
  })();
}
