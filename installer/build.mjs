// Builds installer/out/HouseholdBudgetSetup.exe for Windows. Usage: npm run installer
// Only the program's own folders are copied, never the data folder. The tools it needs are downloaded
// once to installer/.cache and checked against the SHA-256 below; nothing is installed on this PC.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const NODE = { version: '24.19.0', sha: '3602f2bb1a10f2cbab4c36886218a33c1ab3db87290e73b033c46c77147d0237' };
const INNO = { version: '6.7.4', sha: 'a549929319f9120716677c685535ca4671e4b937b5fdc87e2585f32d8eb30e8c' };

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const [cache, stage, out] = ['.cache', '.stage', 'out'].map((d) => path.join(here, d));
const app = path.join(stage, 'app');
const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));

const run = (cmd, args, opts = {}) => new Promise((done, fail) => {
  const p = spawn(cmd, args, { cwd: root, windowsHide: true, ...opts });
  let text = '';
  for (const s of [p.stdout, p.stderr]) s.on('data', (d) => { text += d; });
  p.on('error', fail);
  p.on('close', (code) => (code ? fail(new Error(`${path.basename(cmd)} failed (${code}):\n${text}`)) : done(text)));
});
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
async function download(url, file, want) {
  const to = path.join(cache, file);
  if (fs.existsSync(to) && sha(to) === want) return to;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  fs.writeFileSync(`${to}.tmp`, Buffer.from(await r.arrayBuffer()));
  if (sha(`${to}.tmp`) !== want) throw new Error(`${url} does not have the expected SHA-256.`);
  fs.renameSync(`${to}.tmp`, to);
  return to;
}

async function inno() {
  const dir = path.join(cache, `inno-${INNO.version}`);
  const iscc = path.join(dir, 'ISCC.exe');
  if (!fs.existsSync(iscc)) {
    const setup = await download(`https://github.com/jrsoftware/issrc/releases/download/is-${INNO.version.replaceAll('.', '_')}/innosetup-${INNO.version}.exe`, 'innosetup.exe', INNO.sha);
    await run(setup, ['/PORTABLE=1', '/CURRENTUSER', '/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', '/NOICONS', `/DIR=${dir}`]);
  }
  return iscc;
}
async function node() {
  const exe = await download(`https://nodejs.org/dist/v${NODE.version}/win-x64/node.exe`, `node-${NODE.version}.exe`, NODE.sha);
  fs.copyFileSync(exe, path.join(app, 'node.exe'));
  const license = path.join(cache, `node-${NODE.version}-LICENSE.txt`);
  if (!fs.existsSync(license)) {
    const r = await fetch(`https://raw.githubusercontent.com/nodejs/node/v${NODE.version}/LICENSE`);
    if (!r.ok) throw new Error(`Node.js license: ${r.status}`);
    fs.writeFileSync(license, await r.text());
  }
  fs.copyFileSync(license, path.join(app, 'node-LICENSE.txt'));
}
async function packages() {
  for (const f of ['package.json', 'package-lock.json']) fs.copyFileSync(path.join(root, f), path.join(app, f));
  await run(process.execPath, [npmCli(), 'ci', '--omit=dev', '--no-audit', '--no-fund', '--ignore-scripts'], { cwd: app });
}
const npmCli = () => process.env.npm_execpath ?? path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
const launcher = () => run(path.join(process.env.WINDIR, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe'),
  ['/nologo', '/target:winexe', '/optimize+', '/warnaserror+', `/win32icon:${path.join(here, 'app.ico')}`,
    '/r:System.Windows.Forms.dll', '/r:System.Drawing.dll', `/out:${path.join(stage, 'Household Budget.exe')}`, path.join(here, 'Launcher.cs')]);

fs.rmSync(stage, { recursive: true, force: true });
for (const d of [cache, out, path.join(app, 'scripts')]) fs.mkdirSync(d, { recursive: true });
for (const d of ['server', 'shared']) fs.cpSync(path.join(root, d), path.join(app, d), { recursive: true });
fs.copyFileSync(path.join(root, 'scripts', 'reset-login.mjs'), path.join(app, 'scripts', 'reset-login.mjs'));

console.log('Preparing the files...');
const [iscc] = await Promise.all([inno(), node(), packages(), launcher(),
  run(process.execPath, [path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--outDir', path.join(app, 'client', 'dist')])]);

// Nobody's data may ever end up in the installer.
const own = fs.readdirSync(stage, { recursive: true }).filter((f) => !f.includes('node_modules'));
const bad = own.filter((f) => /\.(db|db-wal|db-shm|xlsx|env|log)$|settings\.json$|(^|[\\/])data([\\/]|$)/i.test(f));
if (bad.length) throw new Error(`These files must not be in the installer: ${bad.join(', ')}`);

// Start the packaged app once with no data, with its own Node.js, to be sure it works.
console.log('Testing the packaged app...');
const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'hb-build-'));
try {
  await new Promise((done, fail) => {
    const p = spawn(path.join(app, 'node.exe'), ['--disable-warning=ExperimentalWarning', path.join(app, 'server', 'index.js')],
      { cwd: app, windowsHide: true, env: { ...process.env, HB_DATA_DIR: empty, HB_STARTER: 'general', HB_LAUNCHER: '1', PORT: '47899' } });
    let text = '', ok = false;
    const timer = setTimeout(() => p.kill(), 30000);
    p.stderr.on('data', (d) => { text += d; });
    p.stdout.on('data', async () => {
      try {
        const get = async (u) => { const r = await fetch(`http://127.0.0.1:47899${u}`); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r; };
        const c = await (await get('/api/config')).json();
        ok = c.categories.length > 0 && c.accounts.length === 0 && (await (await get('/api/entries')).json()).length === 0
          && (await (await get('/')).text()).includes('id="root"');
      } catch (e) { text += e.message; }
      p.stdin.end();
    });
    p.on('close', () => { clearTimeout(timer); if (ok) done(); else fail(new Error(`The packaged app does not work.\n${text}`)); });
  });
} finally { fs.rmSync(empty, { recursive: true, force: true }); }

console.log('Making the installer...');
await run(iscc, ['/Qp', `/DVersion=${version}`, `/DStage=${stage}`, `/DOut=${out}`, path.join(here, 'setup.iss')]);
fs.rmSync(stage, { recursive: true, force: true });
const exe = path.join(out, 'HouseholdBudgetSetup.exe');
console.log(`Done: ${exe} (version ${version}, ${(fs.statSync(exe).size / 1048576).toFixed(0)} MB)`);
