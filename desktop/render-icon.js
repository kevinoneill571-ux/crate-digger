// Build helper: draws icon.svg into a 1024x1024 PNG with a see-through background.
// Run with the Electron inside the app: Electron render-icon.js <in.svg> <out.png>
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const [src, out] = process.argv.slice(-2);
app.dock && app.dock.hide();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1024, height: 1024, show: false, transparent: true, frame: false,
    useContentSize: true, webPreferences: { offscreen: true } });
  win.webContents.setFrameRate(1);
  const svg = fs.readFileSync(path.resolve(src), 'utf8');
  const html = '<html><body style="margin:0;background:transparent">' + svg.replace('<svg ', '<svg style="display:block;width:1024px;height:1024px" ') + '</body></html>';
  await win.loadURL('data:text/html;base64,' + Buffer.from(html).toString('base64'));
  await new Promise((r) => setTimeout(r, 400));
  let img = await win.webContents.capturePage();
  if (img.getSize().width !== 1024) img = img.resize({ width: 1024, height: 1024, quality: 'best' });
  fs.writeFileSync(path.resolve(out), img.toPNG());
  app.quit();
});
