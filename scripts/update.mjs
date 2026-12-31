// Used by start.bat: switch to main and get the latest version from GitHub.
// If anything is in the way, it says so and leaves the code as it is, so the app still starts.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const git = (...args) => {
  // Never stop to ask for a password: starting the app must not hang.
  const r = spawnSync('git', args, { cwd: root, encoding: 'utf8', timeout: 30000, windowsHide: true,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' } });
  return { ok: r.status === 0, out: (r.stdout || '').trim(), err: (r.stderr || r.error?.message || '').trim() };
};
const skip = (why) => { console.log(`Update skipped: ${why} Starting the version you have.`); process.exit(0); };

const top = git('rev-parse', '--show-prefix');
if (!top.ok || top.out) skip('this folder was not downloaded with Git.');
if (git('status', '--porcelain', '--untracked-files=no').out) skip('there are unfinished code changes in this folder.');
if (!git('fetch', '--quiet', 'origin', 'main').ok) skip('GitHub could not be reached.');

const branch = git('branch', '--show-current').out;
if (branch !== 'main') {
  const r = git('switch', '--quiet', 'main');
  if (!r.ok) skip(`could not switch to main (${r.err.split('\n')[0]}).`);
  console.log(`Switched from ${branch || 'an older version'} to main. To start another branch, use: start.bat here`);
}
const before = git('rev-parse', 'HEAD').out;
if (!git('merge', '--ff-only', '--quiet', 'origin/main').ok) skip('main on this PC has changes that are not on GitHub.');
console.log(git('rev-parse', 'HEAD').out === before ? 'You have the latest version.' : `Updated to the latest version: ${git('log', '-1', '--format=%cd', '--date=short').out}.`);
