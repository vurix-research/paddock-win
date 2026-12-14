// Builds the app icons from build/icon.svg (the approved logo: paddock-icon_red-on-black.svg from the brand kit; never redraw it), rendered by Electron without a screen.
// Outputs: build/icon.png (1024 px, source for .icns / .ico) and build/icons/<N>x<N>.png for Linux.
// Usage: node prueba/icono.js
const path = require('path');
const fs = require('fs');
if (!process.versions.electron) {
  const { spawnSync } = require('child_process');
  // Re-launch under Electron (the node binary cannot render the SVG).
  const r = spawnSync(require('electron'), [__filename, '--ozone-platform=headless', '--ozone-override-screen-size=1200,1200'], { stdio: ['ignore', 'inherit', 'ignore'], timeout: 60000 });
  process.exit(r.status === null ? 1 : r.status);
}
const { app, BrowserWindow } = require('electron');
const RAIZ = path.join(__dirname, '..');
const TAMANOS = [16, 24, 32, 48, 64, 128, 256, 512, 1024];
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1024, height: 1024, show: true, frame: false, transparent: true, useContentSize: true });
  const svg = fs.readFileSync(path.join(RAIZ, 'build', 'icon.svg'), 'utf8').replace(/width="\d+" height="\d+"/, 'width="1024" height="1024"');
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(`<html><body style="margin:0;background:transparent">${svg}</body></html>`));
  await new Promise((ok) => setTimeout(ok, 500));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: 1024, height: 1024 });
  fs.mkdirSync(path.join(RAIZ, 'build', 'icons'), { recursive: true });
  for (const n of TAMANOS) {
    const png = (n === 1024 ? img : img.resize({ width: n, height: n, quality: 'best' })).toPNG();
    fs.writeFileSync(path.join(RAIZ, 'build', 'icons', `${n}x${n}.png`), png);
  }
  fs.copyFileSync(path.join(RAIZ, 'build', 'icons', '1024x1024.png'), path.join(RAIZ, 'build', 'icon.png'));
  console.log('build/icon.png + build/icons/', TAMANOS.join(' '), img.getSize());
  app.exit(0);
});
