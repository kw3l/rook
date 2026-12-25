// Renders assets/icon.png (256px) and assets/icon.ico (16-256px) from one drawing on a 16-unit grid, so its
// edges land on whole pixels at every size.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const svg = (n) => `<svg xmlns="http://www.w3.org/2000/svg" width="${n}" height="${n}" viewBox="0 0 16 16"><clipPath id="c"><rect width="16" height="16" rx="1.5"/></clipPath>
  <g clip-path="url(#c)"><rect width="16" height="16" fill="#131313"/><path fill="#ecebe6" d="M3 3h2v2h2V3h2v2h2V3h2v5h-2v8H5V8H3z"/></g></svg>`;
const SIZES = [16, 24, 32, 48, 64, 128, 256];

function ico(images) {
  const head = Buffer.alloc(6 + 16 * images.length);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let at = head.length;
  images.forEach(({ size, png }, i) => {
    const o = 6 + i * 16;
    head.writeUInt8(size % 256, o); head.writeUInt8(size % 256, o + 1);
    head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6);
    head.writeUInt32LE(png.length, o + 8); head.writeUInt32LE(at, o + 12);
    at += png.length;
  });
  return Buffer.concat([head, ...images.map((x) => x.png)]);
}

app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await w.loadURL('about:blank');
  const images = [];
  for (const size of SIZES) {
    const url = await w.webContents.executeJavaScript(`new Promise((ok, no) => { const i = new Image(); i.onerror = no; i.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = ${size}; c.getContext('2d').drawImage(i, 0, 0); ok(c.toDataURL()); };
      i.src = ${JSON.stringify('data:image/svg+xml,' + encodeURIComponent(svg(size)))}; })`);
    images.push({ size, png: Buffer.from(url.split(',')[1], 'base64') });
  }
  const dir = path.join(__dirname, '..', 'assets');
  fs.writeFileSync(path.join(dir, 'icon.png'), images.at(-1).png);
  fs.writeFileSync(path.join(dir, 'icon.ico'), ico(images));
  console.log('wrote icon.png and icon.ico');
  app.quit();
});
