import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';

const ROOT = '/Users/jazhang/Desktop/house';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = Number(process.env.TEST_PORT || 5203);

const server = await createServer({
  root: ROOT,
  logLevel: 'warn',
  server: { port: PORT, strictPort: true, host: '127.0.0.1' },
});
await server.listen();
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  args: [
    '--headless=new', '--no-sandbox', '--disable-dev-shm-usage',
    '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-gl=angle',
    '--window-size=1280,800', '--hide-scrollbars',
  ],
  defaultViewport: { width: 1280, height: 800, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
page.on('pageerror', (e) => console.error('PAGEERROR', e.message));
await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'load', timeout: 30000 });
await page.waitForFunction('window.__house !== undefined', { timeout: 20000 });

await page.evaluate(() => {
  const h = window.__house;
  window.__meshes = [];
  h.scene.traverse((o) => { if (o.isMesh) window.__meshes.push(o); });
  h.renderer.setAnimationLoop(null);
  window.__grab = (px, py, pz, tx, ty, tz, step) => {
    const cam = h.camera;
    cam.position.set(px, py, pz);
    cam.lookAt(tx, ty, tz);
    cam.updateMatrixWorld(true);
    h.renderer.render(h.scene, cam);
    const src = h.renderer.domElement;
    const c = document.createElement('canvas');
    c.width = Math.floor(src.width / step);
    c.height = Math.floor(src.height / step);
    const g = c.getContext('2d');
    g.drawImage(src, 0, 0, c.width, c.height);
    const d = g.getImageData(0, 0, c.width, c.height).data;
    const out = new Array(d.length);
    for (let i = 0; i < d.length; i++) out[i] = d[i];
    return out;
  };
});

const STEP = 4;
async function flicker(label, cam, hide = []) {
  await page.evaluate((hide) => {
    window.__meshes.forEach((m, i) => { m.visible = !hide.includes(i); });
  }, hide);
  const a = await page.evaluate((c, s) => window.__grab(...c, s), cam, STEP);
  const b = await page.evaluate((c, s) => {
    const d = c.slice();
    d[0] += 0.025; d[1] += 0.006; d[2] += 0.02;
    return window.__grab(...d, s);
  }, cam, STEP);
  let n = 0, big = 0;
  const W = Math.floor(1280 / STEP), H = Math.floor(800 / STEP);
  for (let i = 0; i < a.length; i += 4) {
    const dr = Math.abs(a[i] - b[i]), dg = Math.abs(a[i + 1] - b[i + 1]), db = Math.abs(a[i + 2] - b[i + 2]);
    const m = Math.max(dr, dg, db);
    if (m > 12) n++;
    if (m > 60) big++;
  }
  const px = W * H;
  console.log(`${label.padEnd(34)} 抖动像素(>12)=${String(n).padStart(6)} (${(n / px * 100).toFixed(2)}%)  (>60)=${String(big).padStart(6)} (${(big / px * 100).toFixed(2)}%)`);
  return big;
}

// 站在室内，面朝各面内墙
const cams = {
  '面朝北内墙': [10, 1.7, 6.0, 10, 1.55, 15.85],
  '面朝西内墙': [6.0, 1.7, 8.0, 0.15, 1.55, 8.0],
  '面朝南内墙': [10, 1.7, 8.5, 10, 1.55, 0.15],
  '面朝东内墙': [14, 1.7, 8.0, 19.85, 1.55, 8.0],
  '一层看楼梯井': [11.5, 2.3, 2.5, 3.5, 3.4, 14],
};
for (const [name, cam] of Object.entries(cams)) {
  await flicker(name, cam);
  await flicker(name + ' [隐藏勒脚 #4-8]', cam, [4, 5, 6, 7, 8]);
  await flicker(name + ' [隐藏窗框 #23]', cam, [23]);
}

await browser.close();
await server.close();
