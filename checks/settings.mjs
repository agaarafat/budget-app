// Checks the login, user information, backup and restore. Uses a temporary folder as the cloud.
// Run it only in a separate copy, never on your real data. Usage: node checks/settings.mjs http://localhost:3001
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const B = process.argv[2] + '/api';
let cookie = '', fails = 0;
const call = async (m, u, b, c = cookie) => {
  const r = await fetch(B + u, { method: m, headers: { 'content-type': 'application/json', cookie: c }, body: b ? JSON.stringify(b) : undefined });
  const set = r.headers.get('set-cookie');
  if (set && c === cookie) cookie = set.split(';')[0];
  return { status: r.status, set, body: await r.json().catch(() => ({})) };
};
const ok = (name, pass, info = '') => { if (!pass) fails++; console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}${pass ? '' : ' ' + JSON.stringify(info)}`); };
const is = async (name, want, ...a) => { const r = await call(...a); ok(`${name} (${want})`, r.status === want, r); return r; };

// ---- login ----
let r = await is('open without a login at first', 200, 'GET', '/config');
await is('protecting without a password is refused', 400, 'PUT', '/settings/login', { username: 'sam', protected: true });
await is('protecting without a username is refused', 400, 'PUT', '/settings/login', { username: ' ', new_password: 'secret1', protected: true });
await is('a short password is refused', 400, 'PUT', '/settings/login', { username: 'sam', new_password: '12345', protected: true });
await is('user information is saved', 200, 'PUT', '/settings/profile', { name: 'Sam Test', email: 'sam@example.com', phone: '' });
await is('a wrong email is refused', 400, 'PUT', '/settings/profile', { name: 'x', email: 'nope' });
r = await is('protection turned on', 200, 'PUT', '/settings/login', { username: 'Sam', new_password: 'secret1', protected: true });
ok('session cookie is hidden from scripts and other sites', /HttpOnly/i.test(r.set) && /SameSite=Strict/i.test(r.set), r.set);
await is('this browser stays logged in', 200, 'GET', '/config');
for (const [m, u] of [['GET', '/config'], ['GET', '/entries'], ['GET', '/accounts'], ['GET', '/dashboard'], ['GET', '/export'], ['GET', '/settings'], ['GET', '/backup'], ['POST', '/backup'], ['POST', '/backup/restore'], ['PUT', '/settings/login'], ['DELETE', '/entries/1'], ['GET', '/CONFIG']]) {
  await is(`${m} ${u} without logging in`, 401, m, u, m === 'GET' ? undefined : {}, 'hb_session=wrong');
}
r = await call('GET', '/session', undefined, 'x=1');
ok('the login page does not reveal the name', r.body.protected && !r.body.open && !r.body.name, r.body);
await is('wrong password', 401, 'POST', '/login', { username: 'sam', password: 'nope' }, 'x=1');
await is('wrong username', 401, 'POST', '/login', { username: 'bob', password: 'secret1' }, 'x=1');
r = await is('correct login, username in any case', 200, 'POST', '/login', { username: 'SAM', password: 'secret1' }, 'x=1');
await is('turning protection off needs the password', 400, 'PUT', '/settings/login', { username: 'sam', protected: false });
const other = r.set.split(';')[0];
await is('password changed', 200, 'PUT', '/settings/login', { username: 'sam', current_password: 'secret1', new_password: 'secret2', protected: true });
await is('other browsers are logged out by a password change', 401, 'GET', '/config', undefined, other);
await is('old password no longer works', 401, 'POST', '/login', { username: 'sam', password: 'secret1' }, 'x=1');
await is('new password works', 200, 'POST', '/login', { username: 'sam', password: 'secret2' }, 'x=1');
const mine = cookie;
await is('log out', 200, 'POST', '/logout');
await is('after logging out', 401, 'GET', '/config', undefined, mine);
await is('log in again', 200, 'POST', '/login', { username: 'sam', password: 'secret2' });

// ---- backup and restore ----
const cloud = fs.mkdtempSync(path.join(os.tmpdir(), 'hb-cloud-'));
await is('backup before choosing a folder', 400, 'POST', '/backup');
await is('a folder that does not exist', 400, 'PUT', '/backup', { provider: 'other', folder: path.join(cloud, 'no') });
await is('a relative path', 400, 'PUT', '/backup', { provider: 'other', folder: 'data' });
await is("the app's own folder", 400, 'PUT', '/backup', { provider: 'other', folder: path.resolve('server') });
await is('automatic without a folder', 400, 'PUT', '/backup', { provider: '', auto: true });
await is('folder saved', 200, 'PUT', '/backup', { provider: 'other', folder: cloud, auto: false });

const dump = async () => JSON.stringify(await Promise.all(['/config', '/entries', '/income', '/accounts', '/goals', '/budget-items', '/contributions', '/settings'].map(async (u) => (await call('GET', u)).body)));
const cfg = (await call('GET', '/config')).body, it = cfg.items[0];
const acc = (await is('account added', 201, 'POST', '/accounts', { name: 'Backup Test', type: 'checking', opening_balance: 500, start_date: '2030-01-01' })).body;
const buy = (q) => ({ entry_date: '2030-01-05', period: 'monthly', account_id: acc.id, rows: [{ category_id: it.category_id, item_id: it.id, quantity: q, unit: it.default_unit, unit_price: 10, taxable: true }] });
await is('spending added', 201, 'POST', '/entries', buy(2));
const before = await dump();
r = await is('backup made', 200, 'POST', '/backup');
const first = r.body.id;
ok('backup is new', r.body.saved === true, r.body);
r = await is('second backup with no changes', 200, 'POST', '/backup');
ok('nothing new is saved when nothing changed', r.body.saved === false && r.body.status.backups.length === 1, r.body);
const root = path.join(cloud, 'Household Budget Backups');
const files = fs.readdirSync(path.join(root, first)).sort().join();
ok('backup has both databases and no login file', files === 'backup.json,budget.db,config.db', files);

await is('a later change', 201, 'POST', '/entries', buy(5));
await is('an item renamed', 200, 'PUT', `/items/${it.id}`, { name: 'Renamed by mistake' });
await is('a category removed', 200, 'DELETE', `/categories/${cfg.categories[3].id}`);
await is('user information changed', 200, 'PUT', '/settings/profile', { name: 'Someone else', email: '', phone: '' });
const changed = await dump();
await is('a made-up backup name', 400, 'POST', '/backup/restore', { id: '../../x' });
await is('restore', 200, 'POST', '/backup/restore', { id: first });
ok('everything is as it was at the backup', (await dump()) === before);
await is('still logged in after a restore', 200, 'GET', '/config');
r = (await call('GET', '/backup')).body;
ok('the data before the restore was backed up', r.backups.length === 2, r.backups);
const undo = r.backups.find((b) => b.id !== first).id;
await is('undo the restore', 200, 'POST', '/backup/restore', { id: undo });
ok('the undo brings the later changes back', (await dump()) === changed);
await is('saving still works after a restore', 201, 'POST', '/entries', buy(1));

const now = await dump();
fs.appendFileSync(path.join(root, first, 'budget.db'), 'x');
await is('a damaged backup is refused', 400, 'POST', '/backup/restore', { id: first });
fs.rmSync(path.join(root, first, 'backup.json'));
await is('an incomplete backup is refused', 400, 'POST', '/backup/restore', { id: first });
ok('refused restores change nothing', (await dump()) === now);
fs.mkdirSync(path.join(root, 'my own folder'));
for (let d = 1; d <= 75; d++) for (const t of ['080000', '200000']) { // old backups: two a day for 75 days
  const day = new Date(Date.UTC(2020, 0, d)).toISOString().slice(0, 10), dir = path.join(root, `backup-${day}-${t}`);
  fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, 'backup.json'), JSON.stringify({ at: day }));
}
r = (await is('backup with many old ones', 200, 'POST', '/backup')).body.status.backups;
const old = r.filter((b) => b.id.startsWith('backup-2020'));
ok('old backups: the last of each day is kept, up to 60 days', new Set(r.map((b) => b.id.slice(0, 17))).size === 60 && old.filter((b) => b.id.endsWith('080000')).length <= 5, r.length);
ok('other folders are left alone', fs.existsSync(path.join(root, 'my own folder')));

await is('backup turned off', 200, 'PUT', '/backup', { provider: '', auto: false });
await is('protection turned off', 200, 'PUT', '/settings/login', { username: 'sam', current_password: 'secret2', protected: false });
await is('open again without logging in', 200, 'GET', '/config', undefined, 'x=1');
await is('changing the login still needs the password', 400, 'PUT', '/settings/login', { username: 'eve', new_password: 'secret9', protected: true }, 'x=1');
for (let i = 0; i < 4; i++) await call('PUT', '/settings/login', { username: 'eve', new_password: 'secret9', protected: true }, 'x=1');
await is('too many wrong tries', 429, 'PUT', '/settings/login', { username: 'sam', current_password: 'secret2', protected: false });

fs.rmSync(cloud, { recursive: true, force: true });
console.log(fails ? `\n${fails} CHECK(S) FAILED` : '\nALL CHECKS PASSED');
process.exit(fails ? 1 : 0);
