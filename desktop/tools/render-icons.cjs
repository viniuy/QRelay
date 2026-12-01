// Draws QRelay's mark (the same SVG as Mark in src/ui/Icons.tsx) into the PNGs
// the desktop build needs: the app icon and the Microsoft Store tile images.
// Run from desktop/: npx electron tools/render-icons.cjs
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

app.commandLine.appendSwitch('force-device-scale-factor', '1');
app.disableHardwareAcceleration();

const INK = '#131614';
const PAPER = '#F3F4F0';
const KEY = '#E39A00';

const mark = `
  <rect x="1" y="1" width="32" height="32" rx="8" fill="${INK}"/>
  <g fill="none" stroke="${PAPER}" stroke-width="2">
    <rect x="7" y="7" width="8" height="8" rx="1.5"/>
    <rect x="19" y="7" width="8" height="8" rx="1.5"/>
    <rect x="7" y="19" width="8" height="8" rx="1.5"/>
  </g>
  <g fill="${PAPER}">
    <rect x="10" y="10" width="2" height="2"/>
    <rect x="22" y="10" width="2" height="2"/>
    <rect x="10" y="22" width="2" height="2"/>
  </g>
  <path d="M19.5 26.5 27 19M21.5 19H27v5.5" stroke="${KEY}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;

// The mark's square is 32 of 34 units. `fill` is the share of the image's
// shorter side the square takes up; Store tiles want some breathing room.
function svg(w, h, fill) {
  const side = Math.min(w, h) * fill * (34 / 32);
  const x = (w - side) / 2;
  const y = (h - side) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <svg x="${x}" y="${y}" width="${side}" height="${side}" viewBox="0 0 34 34">${mark}</svg></svg>`;
}

const here = path.join(__dirname, '..');
const OUT = [
  { file: 'icon.png', w: 1024, h: 1024, fill: 1 },
  { file: 'build/appx/StoreLogo.png', w: 50, h: 50, fill: 1 },
  { file: 'build/appx/Square44x44Logo.png', w: 44, h: 44, fill: 1 },
  { file: 'build/appx/Square150x150Logo.png', w: 150, h: 150, fill: 0.62 },
  { file: 'build/appx/Wide310x150Logo.png', w: 310, h: 150, fill: 0.62 },
  { file: 'build/appx/LargeTile.png', w: 310, h: 310, fill: 0.62 },
  { file: 'build/appx/SmallTile.png', w: 71, h: 71, fill: 0.7 },
  { file: 'build/store-listing-300.png', w: 300, h: 300, fill: 1 },
];

app.whenReady().then(async () => {
  // One window, big enough for every image; each SVG sits at the top-left and
  // only its own rectangle is captured.
  const win = new BrowserWindow({
    show: false,
    width: 1024,
    height: 1024,
    useContentSize: true,
    frame: false,
    transparent: true,
    webPreferences: { offscreen: true },
  });
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<html><body style="margin:0;background:transparent;overflow:hidden"><div id="s"></div></body></html>'));
  for (const o of OUT) {
    await win.webContents.executeJavaScript(`document.getElementById('s').innerHTML = ${JSON.stringify(svg(o.w, o.h, o.fill))}; new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))`);
    await new Promise((r) => setTimeout(r, 100));
    const img = await win.webContents.capturePage({ x: 0, y: 0, width: o.w, height: o.h });
    const dest = path.join(here, o.file);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, img.resize({ width: o.w, height: o.h, quality: 'best' }).toPNG());
    console.log(`${o.file} ${img.getSize().width}x${img.getSize().height}`);
  }
  app.quit();
});
