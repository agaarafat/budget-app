// Backups to a folder that OneDrive, Google Drive, Dropbox or another cloud app uploads.
// Each backup is a dated folder with budget.db, config.db and backup.json. backup.json is written
// last, so a backup without it is incomplete and is not listed.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { DATA_DIR, configDb, budgetDb } from './db.js';
import { getSettings, saveSettings } from './settings.js';

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FOLDER = 'Household Budget Backups';
const NAME = /^backup-(\d{4}-\d{2}-\d{2})-\d{6}(-\d+)?$/;
const DBS = { 'budget.db': budgetDb, 'config.db': configDb };
const CHECK_MS = Number(process.env.BACKUP_CHECK_MS) || 60000;
const bad = (msg) => Object.assign(new Error(msg), { status: 400 });
const pad = (n) => String(n).padStart(2, '0');
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const sha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

// Cloud folders found on this PC.
function clouds() {
  const home = os.homedir(), env = process.env;
  const drives = process.platform === 'win32' ? [...'DEFGHIJKLMNOPQRSTUVWXYZ'].map((l) => `${l}:\\`) : [];
  const find = (...paths) => paths.find((p) => p && isDir(p)) ?? null;
  return [
    { id: 'onedrive', name: 'OneDrive', path: find(env.OneDriveConsumer, env.OneDrive, path.join(home, 'OneDrive')) },
    { id: 'googledrive', name: 'Google Drive', path: find(...[...drives, home].flatMap((d) => [path.join(d, 'My Drive'), path.join(d, 'Mon Drive')])) },
    { id: 'dropbox', name: 'Dropbox', path: find(path.join(home, 'Dropbox')) },
    { id: 'thispc', name: 'This PC (Documents folder)', path: find(path.join(home, 'Documents')) },
  ];
}

const conf = () => ({ provider: '', folder: '', auto: false, last: null, ...getSettings().backup });
const save = (changes) => saveSettings({ backup: { ...conf(), ...changes } });
let lastError = '';
export const backupError = () => (conf().auto ? lastError : '');

function target() {
  const { folder } = conf();
  if (!folder) throw bad('Choose where to save backups first.');
  if (!isDir(folder)) throw bad(`The folder ${folder} was not found. Is the cloud app running?`);
  return path.join(folder, FOLDER);
}

function listBackups() {
  const { folder } = conf();
  const root = folder && path.join(folder, FOLDER);
  if (!root || !isDir(root)) return [];
  return fs.readdirSync(root).filter((n) => NAME.test(n)).sort((a, b) => b.localeCompare(a, 'en', { numeric: true })).flatMap((id) => {
    try { return [{ id, ...JSON.parse(fs.readFileSync(path.join(root, id, 'backup.json'), 'utf8')) }]; } catch { return []; }
  });
}

// Keeps the newest 10 backups, and the last one of each of the newest 60 days that have one.
function prune(root) {
  const all = listBackups();
  const days = new Map();
  for (const b of all) { const d = NAME.exec(b.id)[1]; if (!days.has(d)) days.set(d, b.id); }
  const keep = new Set([...all.slice(0, 10).map((b) => b.id), ...[...days.values()].slice(0, 60)]);
  for (const b of all) if (!keep.has(b.id)) fs.rmSync(path.join(root, b.id), { recursive: true, force: true });
}

function check(file) {
  const db = new DatabaseSync(file, { readOnly: true });
  try { if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok') throw new Error('damaged'); }
  finally { db.close(); }
}

const changes = () => Object.values(DBS).reduce((s, db) => s + db.prepare('SELECT total_changes() AS n').get().n, 0);
let savedChanges = -1;

function backUp() {
  const seen = changes();
  const root = target();
  const work = fs.mkdtempSync(path.join(DATA_DIR, 'backup-tmp-'));
  try {
    // VACUUM INTO makes a complete copy, including changes still in the -wal file.
    const files = {};
    for (const [name, db] of Object.entries(DBS)) {
      const tmp = path.join(work, name);
      db.prepare('VACUUM INTO ?').run(tmp);
      check(tmp);
      files[name] = sha(tmp);
    }
    const all = Object.values(files).join();
    const { last } = conf();
    if (last?.hash === all && fs.existsSync(path.join(root, last.id, 'backup.json'))) {
      savedChanges = seen; lastError = '';
      return { saved: false, id: last.id, at: last.at };
    }
    const d = new Date();
    const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const base = `backup-${date}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
    let id = base;
    for (let n = 2; fs.existsSync(path.join(root, id)); n++) id = `${base}-${n}`;
    const dir = path.join(root, id);
    const at = `${date} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    const n = (db, table, where = '') => db.prepare(`SELECT COUNT(*) AS n FROM ${table} ${where}`).get().n;
    fs.mkdirSync(dir, { recursive: true });
    for (const name of Object.keys(files)) {
      fs.copyFileSync(path.join(work, name), path.join(dir, name));
      if (sha(path.join(dir, name)) !== files[name]) throw new Error(`${name} was not copied correctly.`);
    }
    fs.writeFileSync(path.join(dir, 'backup.json'), JSON.stringify({ at, files,
      entries: n(budgetDb, 'entries'), income: n(budgetDb, 'income'), accounts: n(configDb, 'accounts', 'WHERE active = 1') }, null, 2));
    save({ last: { id, at, hash: all } });
    savedChanges = seen; lastError = '';
    try { prune(root); } catch (e) { console.error(`Old backups could not be removed: ${e.message}`); }
    return { saved: true, id, at };
  } catch (e) {
    lastError = e.message;
    throw e;
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
}

// Replaces what is in the open databases, so the app does not need to restart.
function restore(id) {
  if (!NAME.test(id || '')) throw bad('Choose a backup.');
  const dir = path.join(target(), id);
  const work = fs.mkdtempSync(path.join(DATA_DIR, 'restore-tmp-'));
  const attached = [];
  try {
    let info;
    try { info = JSON.parse(fs.readFileSync(path.join(dir, 'backup.json'), 'utf8')); } catch { throw bad('That backup was not found or is incomplete.'); }
    for (const name of Object.keys(DBS)) {
      const tmp = path.join(work, name);
      try { fs.copyFileSync(path.join(dir, name), tmp); } catch (e) { throw bad(`${name} could not be read from that backup: ${e.message}`); }
      if (sha(tmp) !== info.files?.[name]) throw bad('That backup is damaged or not fully downloaded. Nothing was changed.');
      check(tmp);
    }
    const before = backUp(); // so a restore can be undone

    const tables = (db, schema) => db.prepare(`SELECT name FROM ${schema}.sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`).all().map((t) => t.name);
    const columns = (db, schema, t) => db.prepare(`PRAGMA ${schema}.table_info("${t}")`).all().map((c) => c.name);
    for (const [name, db] of Object.entries(DBS)) {
      db.exec('PRAGMA foreign_keys = OFF');
      attached.push(db);
      db.prepare('ATTACH ? AS src').run(path.join(work, name));
      const own = tables(db, 'main');
      if (tables(db, 'src').some((t) => !own.includes(t))) throw bad('That backup was made by a newer version of the app. Update the app first.');
    }
    // Both databases change together or not at all.
    try {
      for (const db of attached) db.exec('BEGIN IMMEDIATE');
      for (const db of attached) {
        const from = tables(db, 'src');
        for (const t of tables(db, 'main')) {
          db.exec(`DELETE FROM main."${t}"`);
          if (!from.includes(t)) continue;
          const src = columns(db, 'src', t);
          const cols = columns(db, 'main', t).filter((c) => src.includes(c)).map((c) => `"${c}"`).join(', ');
          db.exec(`INSERT INTO main."${t}" (${cols}) SELECT ${cols} FROM src."${t}"`);
        }
      }
      for (const db of attached) db.exec('COMMIT');
    } catch (e) {
      for (const db of attached) try { db.exec('ROLLBACK'); } catch { /* not started */ }
      throw e;
    }
    return { ok: true, at: info.at, before: before.at };
  } finally {
    for (const db of attached) {
      try { db.exec('DETACH src'); } catch { /* not attached */ }
      db.exec('PRAGMA foreign_keys = ON');
    }
    fs.rmSync(work, { recursive: true, force: true });
  }
}

// Automatic: when the app starts, then once changes have settled for a minute.
let previous = -1;
function autoBackUp() {
  if (!conf().auto) return;
  const now = changes();
  const settled = now === previous;
  previous = now;
  if (now === savedChanges || (!settled && savedChanges !== -1)) return;
  const hadError = lastError;
  try { backUp(); } catch (e) { lastError = e.message; if (e.message !== hadError) console.error(`Automatic backup failed: ${e.message}`); }
}

// Saves the last changes when the installed app is closed.
export function backUpOnClose() {
  if (!conf().auto || changes() === savedChanges) return;
  try { backUp(); } catch (e) { console.error(`Backup on closing failed: ${e.message}`); }
}

const status = () => {
  const { provider, folder, auto, last } = conf();
  return { provider, folder, auto, last: last && { at: last.at }, error: lastError, clouds: clouds(), subfolder: FOLDER, backups: listBackups() };
};

export function registerBackup(app, wrap) {
  app.get('/api/backup', wrap((req, res) => res.json(status())));

  app.put('/api/backup', wrap((req, res) => {
    const { provider, auto } = req.body;
    let folder = '';
    if (provider === 'other') {
      folder = String(req.body.folder ?? '').trim().replace(/^"(.*)"$/, '$1');
      if (!path.isAbsolute(folder)) throw bad('Enter the full path of the folder, for example D:\\Backups.');
      folder = path.resolve(folder);
      if (!isDir(folder)) throw bad(`The folder ${folder} was not found.`);
    } else if (provider) {
      const cloud = clouds().find((c) => c.id === provider);
      if (!cloud) throw bad('Choose where to save backups.');
      if (!cloud.path) throw bad(`${cloud.name} was not found on this PC. Install its desktop app and sign in first.`);
      folder = cloud.path;
    }
    if (!folder && auto) throw bad('Choose where to save backups first.');
    // The app's own folder is a public code repository.
    for (const own of folder ? [APP_DIR, DATA_DIR] : []) {
      const rel = path.relative(fs.realpathSync(own), fs.realpathSync(folder));
      if (rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel))) throw bad('Choose a folder outside the app.');
    }
    if (folder) {
      try { fs.mkdirSync(path.join(folder, FOLDER), { recursive: true }); fs.accessSync(path.join(folder, FOLDER), fs.constants.W_OK); }
      catch (e) { throw bad(`Backups cannot be saved there: ${e.message}`); }
    }
    lastError = '';
    save({ provider: folder ? provider : '', folder, auto: !!auto, ...(folder !== conf().folder && { last: null }) });
    if (auto) backUp();
    res.json(status());
  }));

  app.post('/api/backup', wrap((req, res) => res.json({ ...backUp(), status: status() })));
  app.post('/api/backup/restore', wrap((req, res) => res.json(restore(req.body.id))));

  autoBackUp();
  setInterval(autoBackUp, CHECK_MS).unref();
}
