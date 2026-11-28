import fs from 'node:fs';
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';

const ROOT = '/Users/jazhang/Desktop/house';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = Number(process.env.TEST_PORT || 5207);
fs.mkdirSync('/tmp/canvas', { recursive: true });

const server = await createServer({ root: ROOT, logLevel: 'warn', server: { port: PORT, strictPort: true, host: '127.0.0.1' } });
await server.listen();
const browser = await puppeteer.launch({
  executablePath: CHROME, headless: true,
  args: ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--use-gl=angle', '--window-size=1280,800', '--hide-scrollbars'],
  defaultViewport: { width: 1280, height: 800, deviceScaleFactor: 1 },
});
const page = await browser.newPage();
page.on('pageerror', (e) => console.error('PAGEERROR', e.message));
await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: 'load', timeout: 30000 });
await page.waitForFunction('window.__house !== undefined', { timeout: 20000 });
await page.evaluate(() => new Promise((r) => setTimeout(r, 1500)));

const diag = await page.evaluate(() => {
  const q = (s) => document.querySelector(s);
  const cs = (s) => { const e = q(s); if (!e) return null; const c = getComputedStyle(e); const r = e.getBoundingClientRect(); return { cls: e.className, display: c.display, opacity: c.opacity, rect: [r.x, r.y, r.width, r.height].map((v) => Math.round(v)) }; };
  const cv = q('canvas');
  return {
    win: [innerWidth, innerHeight],
    canvas: cv ? [cv.clientWidth, cv.clientHeight, cv.width, cv.height] : null,
    bodyBg: getComputedStyle(document.body).backgroundColor,
    loading: cs('#loading'), hint: cs('#hint'), brand: cs('#brand'), help: cs('#help-toggle'), toggle: cs('#mode-toggle'),
  };
});
console.log('诊断:', JSON.stringify(diag, null, 1));

const shot = async (label, pos, look) => {
  await page.evaluate((pos, look) => {
    const h = window.__house;
    h.renderer.setAnimationLoop(null);
    h.camera.position.set(...pos);
    h.camera.lookAt(...look);
    h.camera.updateMatrixWorld(true);
    h.controls.target.set(look[0], look[1], look[2]);
    h.renderer.render(h.scene, h.camera);
  }, pos, look);
  await page.screenshot({ path: `/tmp/canvas/${label}-dom.png` });
  const dataUrl = await page.evaluate(() => window.__house.renderer.domElement.toDataURL('image/png'));
  fs.writeFileSync(`/tmp/canvas/${label}-canvas.png`, Buffer.from(dataUrl.split(',')[1], 'base64'));
  console.log(`${label}: 已保存`);
};

await shot('north', [10, 1.75, 2.7], [10, 1.75, 20]);
await shot('up', [10, 1.75, 2.7], [10, 6.0, 12]);
await shot('hall', [10, 1.75, 8.0], [3.0, 1.6, 9.0]);
await browser.close();
await server.close();
