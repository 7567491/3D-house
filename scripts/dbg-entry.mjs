import fs from 'node:fs';
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';

const ROOT = '/Users/jazhang/Desktop/house';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = Number(process.env.TEST_PORT || 5204);
const OUT = '/tmp/entry';
fs.mkdirSync(OUT, { recursive: true });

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
const errors = [];
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'load', timeout: 30000 });
await page.waitForFunction('window.__house !== undefined', { timeout: 20000 });
await page.evaluate(() => new Promise((r) => { const t = () => r(); requestAnimationFrame(() => requestAnimationFrame(t)); }));

const state = async (label) => {
  const s = await page.evaluate(() => {
    const h = window.__house;
    const p = h.camera.position;
    const d = new (p.constructor)();
    h.camera.getWorldDirection(d);
    return {
      pos: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)],
      dir: [+d.x.toFixed(2), +d.y.toFixed(2), +d.z.toFixed(2)],
      distToTarget: +p.distanceTo(h.controls.target).toFixed(2),
      inside: h.isInside(),
      label: document.getElementById('mode-toggle').textContent.trim(),
      // 视线与北/南/东/西各内墙的交点（判断到底在看哪儿）
      minDist: h.controls.minDistance, maxDist: h.controls.maxDistance,
    };
  });
  const file = `${OUT}/${label}.png`;
  await page.screenshot({ path: file });
  console.log(label.padEnd(14), JSON.stringify(s), '->', file);
  return s;
};

// 1) 开场
await state('01-open');

// 2) 点「进屋」按钮
await page.click('#mode-toggle');
await new Promise((r) => setTimeout(r, 2600));
await state('02-btn');

// 3) 按住 W 2 秒
await page.keyboard.down('KeyW');
await new Promise((r) => setTimeout(r, 2000));
await page.keyboard.up('KeyW');
await new Promise((r) => setTimeout(r, 300));
await state('03-w');

// 4) 转视角看内墙（ArrowLeft 1 秒）
await page.keyboard.down('ArrowLeft');
await new Promise((r) => setTimeout(r, 600));
await page.keyboard.up('ArrowLeft');
await new Promise((r) => setTimeout(r, 300));
await state('04-turn');

console.log('\n错误:', errors.length ? errors : '无');
await browser.close();
await server.close();
