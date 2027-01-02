// Forgot the password? This removes the login. Budget data and backup settings are kept.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from '../server/paths.js';

const file = path.join(DATA_DIR, 'settings.json');
if (!fs.existsSync(file)) { console.log('No login is set up.'); process.exit(0); }
let settings = {};
try { settings = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { console.log('The settings file was damaged, so the backup settings must be set again too.'); }
delete settings.login;
fs.writeFileSync(file, JSON.stringify(settings, null, 2));
console.log('The login was removed. Close the app if it is open, start it again and set a new password in Settings.');
