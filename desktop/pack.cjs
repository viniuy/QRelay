// Builds release/QRelay: Electron's own electron.exe, byte for byte, with the
// app in resources/app. electron-builder rewrites the exe (name, icon, version
// info), which gives it a hash Smart App Control has never seen, so Windows
// blocks it. The untouched exe keeps Electron's reputation and is allowed.
// Renaming the file is fine: reputation follows the file's contents, not its name.
const fs = require('node:fs');
const path = require('node:path');

const here = __dirname;
const dist = path.join(here, 'node_modules', 'electron', 'dist');
const out = path.join(here, 'release', 'QRelay');
const appDir = path.join(out, 'resources', 'app');

if (!fs.existsSync(path.join(here, 'web', 'index.html'))) {
  console.error('desktop/web is missing. Run `npm run desktop:web` from the project root first.');
  process.exit(1);
}

fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(dist, out, { recursive: true });
fs.renameSync(path.join(out, 'electron.exe'), path.join(out, 'QRelay.exe'));
fs.rmSync(path.join(out, 'resources', 'default_app.asar'), { force: true });

fs.mkdirSync(appDir, { recursive: true });
for (const f of ['main.cjs', 'preload.cjs', 'icon.png']) fs.copyFileSync(path.join(here, f), path.join(appDir, f));
fs.cpSync(path.join(here, 'web'), path.join(appDir, 'web'), { recursive: true });

const pkg = JSON.parse(fs.readFileSync(path.join(here, 'package.json'), 'utf8'));
fs.writeFileSync(
  path.join(appDir, 'package.json'),
  JSON.stringify({ name: pkg.name, productName: pkg.productName, version: pkg.version, main: pkg.main }, null, 2),
);

console.log(`Built ${path.relative(process.cwd(), out)}\\QRelay.exe`);
