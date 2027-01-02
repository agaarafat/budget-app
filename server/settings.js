// Settings for this PC: the login and where backups go. Kept in data/settings.json, apart from the
// databases, so the password is never part of a backup and restoring one never changes the login.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR, configDb } from './db.js';
import { regionTaxes, customTaxes } from '../shared/tax.js';

const FILE = path.join(DATA_DIR, 'settings.json');
export const INSTALLED = !!process.env.HB_LAUNCHER; // started by the installed Windows app
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });
const clean = (s) => String(s ?? '').trim();

let settings = {};
if (fs.existsSync(FILE)) {
  try { settings = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch {
    // Do not quietly open an app that was password protected.
    console.error(INSTALLED
      ? '\nThe settings file cannot be read. In the Start menu, open "Reset Household Budget password".\nYour budget data is not affected.\n'
      : '\ndata/settings.json cannot be read. Run: node scripts/reset-login.mjs\nYour budget data is not affected.\n');
    process.exit(1);
  }
}
export const getSettings = () => settings;
export function saveSettings(changes) {
  const next = { ...settings, ...changes };
  fs.writeFileSync(`${FILE}.tmp`, JSON.stringify(next, null, 2));
  fs.renameSync(`${FILE}.tmp`, FILE);
  settings = next;
}

// ---------- login ----------
const COOKIE = 'hb_session';
const MIN_PASSWORD = 6;
const sessions = new Set(); // in memory, so every start of the app asks again
const hash = (password, salt) => crypto.scryptSync(String(password), salt, 64).toString('hex');
const login = () => settings.login ?? {};
const isProtected = () => !!login().protected;

function passwordOk(password) {
  const { salt, hash: saved } = login();
  return !!saved && crypto.timingSafeEqual(Buffer.from(hash(password ?? '', salt), 'hex'), Buffer.from(saved, 'hex'));
}

// After 5 wrong passwords in a row, wait 30 seconds.
let wrong = 0, blockedUntil = 0;
function guard(check, message, status) {
  if (Date.now() < blockedUntil) throw bad(`Too many wrong tries. Wait ${Math.ceil((blockedUntil - Date.now()) / 1000)} seconds.`, 429);
  if (check()) { wrong = 0; return; }
  if (++wrong >= 5) { wrong = 0; blockedUntil = Date.now() + 30000; }
  throw bad(message, status);
}

const tokenOf = (req) => (req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).find(([k]) => k === COOKIE)?.[1];
const signedIn = (req) => sessions.has(tokenOf(req));
function startSession(res) {
  const token = crypto.randomBytes(32).toString('hex');
  sessions.add(token);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: 'strict', path: '/' });
}

// ---------- user information (in config.db, so it is part of a backup) ----------
configDb.exec('CREATE TABLE IF NOT EXISTS profile (key TEXT PRIMARY KEY, value TEXT)');
const PROFILE = ['name', 'email', 'phone'];
const getProfile = () => {
  const saved = Object.fromEntries(configDb.prepare('SELECT key, value FROM profile').all().map((r) => [r.key, r.value]));
  return Object.fromEntries(PROFILE.map((k) => [k, saved[k] ?? '']));
};

// ---------- sales taxes for new purchases (in config.db too; read each time, as a restore can change them) ----------
const DEFAULT_TAX = { region: 'QC' };
export function getTaxes() {
  const saved = configDb.prepare("SELECT value FROM profile WHERE key = 'tax'").get()?.value;
  const t = saved ? JSON.parse(saved) : DEFAULT_TAX;
  return { region: t.region, ...(t.region === 'custom' ? t.taxes : regionTaxes(t.region)) };
}

// Must be registered before every other /api route.
export function registerLogin(app, wrap) {
  app.get('/api/session', wrap((req, res) => {
    const open = !isProtected() || signedIn(req);
    res.json({ protected: isProtected(), open, name: open ? getProfile().name || (isProtected() ? login().username : '') : '' });
  }));
  app.post('/api/login', wrap((req, res) => {
    if (!isProtected()) return res.json({ ok: true });
    const { username, password } = req.body;
    guard(() => { // always check the password, so the time taken does not tell which part was wrong
      const ok = passwordOk(password);
      return ok && clean(username).toLowerCase() === login().username.toLowerCase();
    }, 'Wrong username or password.', 401);
    startSession(res);
    res.json({ ok: true });
  }));
  app.post('/api/logout', wrap((req, res) => {
    sessions.delete(tokenOf(req));
    res.clearCookie(COOKIE, { path: '/' });
    res.json({ ok: true });
  }));

  app.use('/api', (req, res, next) => {
    if (!isProtected() || signedIn(req)) return next();
    res.status(401).json({ error: 'Please log in.', login: true });
  });

  app.get('/api/settings', wrap((req, res) => res.json({
    profile: getProfile(),
    taxes: getTaxes(),
    installed: INSTALLED,
    login: { username: login().username ?? '', protected: isProtected(), has_password: !!login().hash },
  })));

  app.put('/api/settings/profile', wrap((req, res) => {
    const p = Object.fromEntries(PROFILE.map((k) => [k, clean(req.body[k])]));
    if (p.email && !/^[^\s@]+@[^\s@]+$/.test(p.email)) throw bad('That email address does not look right.');
    const set = configDb.prepare('INSERT INTO profile (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
    configDb.transaction(() => PROFILE.forEach((k) => set.run(k, p[k])))();
    res.json(p);
  }));

  app.put('/api/settings/tax', wrap((req, res) => {
    const { region } = req.body;
    let value = { region };
    if (region === 'custom') {
      try { value = { region, taxes: customTaxes(req.body) }; } catch (e) { throw bad(e.message); }
    } else if (!regionTaxes(region)) throw bad('Choose a province or territory.');
    configDb.prepare("INSERT INTO profile (key, value) VALUES ('tax', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(JSON.stringify(value));
    res.json(getTaxes());
  }));

  app.put('/api/settings/login', wrap((req, res) => {
    const { current_password, new_password } = req.body;
    const username = clean(req.body.username);
    const cur = login();
    if (cur.hash) guard(() => passwordOk(current_password), 'The current password is wrong.', 400);
    if (!username) throw bad('Enter a username.');
    if (!cur.hash && !new_password) throw bad('Choose a password.');
    if (new_password && String(new_password).length < MIN_PASSWORD) throw bad(`The password needs at least ${MIN_PASSWORD} characters.`);
    const next = { ...cur, username, protected: !!req.body.protected };
    if (new_password) {
      next.salt = crypto.randomBytes(16).toString('hex');
      next.hash = hash(new_password, next.salt);
    }
    saveSettings({ login: next });
    sessions.clear(); // other browsers must log in again; this one stays logged in
    if (next.protected) startSession(res);
    res.json({ username, protected: next.protected, has_password: true });
  }));
}
