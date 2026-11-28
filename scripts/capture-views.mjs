import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';

const ROOT = '/Users/jazhang/Desktop/house';
const CHROME =
  process.env.CHROME_PATH ||
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const OUT = '/tmp/views';
const PORT = 5198;

fs.mkdirSync(OUT, { recursive: true });

const server = await createServer({
  root: ROOT,
  logLevel: 'error',
  server: { port: PORT, strictPort: true, host: '127.0.0.1' },
});
await server.listen();

const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: [
    '--headless=new',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--use-gl=angle',
    '--window-size=1280,800',
    '--hide-scrollbars',
  ],
  defaultViewport: { width: 1280, height: 800, deviceScaleFactor: 1 },
});

const page = await browser.newPage();
await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'load', timeout: 30000 });
await page.waitForFunction('window.__house !== undefined', { timeout: 20000 });

const views = [
  { name: '01-orbit-000', az: 0, r: 26, el: 12 },
  { name: '02-orbit-090', az: 90, r: 26, el: 12 },
  { name: '03-orbit-180', az: 180, r: 26, el: 12 },
  { name: '04-orbit-270', az: 270, r: 26, el: 12 },
  { name: '05-aerial', az: 45, r: 34, el: 30 },
  { name: '06-entrance', az: 180, r: 12, el: 5 },
  // 近景裁切：把细节放大给视觉模型看
  { name: '07-crop-windows', az: 180, r: 12, el: 4, clip: { x: 300, y: 90, width: 660, height: 660 } },
  { name: '08-crop-entry', az: 180, r: 8, el: 3, clip: { x: 300, y: 180, width: 680, height: 620 } },
];

await page.evaluate((v) => {
  const h = window.__house;
  h.controls.enableDamping = false;
  h.__views = v;
}, views);

for (const v of views) {
  await page.evaluate((v) => {
    const h = window.__house;
    const t = h.controls.target;
    const az = (v.az * Math.PI) / 180;
    const el = (v.el * Math.PI) / 180;
    const x = t.x + v.r * Math.cos(el) * Math.sin(az);
    const y = t.y + v.r * Math.sin(el);
    const z = t.z + v.r * Math.cos(el) * Math.cos(az);
    h.camera.position.set(x, y, z);
    h.camera.lookAt(t);
    h.controls.update();
    h.renderer.render(h.scene, h.camera);
  }, v);
  await page.evaluate(
    () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)))
  );
  await page.screenshot({
    path: path.join(OUT, v.name + '.png'),
    ...(v.clip ? { clip: v.clip } : {}),
  });
}

await browser.close();
await server.close();
console.log('captured ' + views.length + ' views to ' + OUT);
