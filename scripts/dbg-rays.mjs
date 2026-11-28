import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';

const ROOT = '/Users/jazhang/Desktop/house';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = Number(process.env.TEST_PORT || 5205);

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

const rayScan = () => page.evaluate(async () => {
  const THREE = await import('/node_modules/three/build/three.module.js');
  const h = window.__house;
  const cam = h.camera;
  cam.updateMatrixWorld(true);
  const meshes = [];
  h.scene.traverse((o) => { if (o.isMesh) meshes.push(o); });
  const idx = new Map(meshes.map((m, i) => [m, i]));
  const rc = new THREE.Raycaster();
  const hist = new Map();
  let sky = 0, n = 0;
  const g = 9;
  for (let a = 0; a < g; a++) {
    for (let b = 0; b < g; b++) {
      const x = ((a + 0.5) / g) * 2 - 1;
      const y = 1 - ((b + 0.5) / g) * 2;
      rc.setFromCamera(new THREE.Vector2(x, y), cam);
      const hits = rc.intersectObjects(meshes, false);
      n++;
      if (!hits.length) { sky++; continue; }
      const i = idx.get(hits[0].object);
      const mat = hits[0].object.material;
      const key = `#${i} ${mat?.color ? '#' + mat.color.getHexString() : '?'}`;
      const e = hist.get(key) || { c: 0, minD: Infinity, maxD: 0 };
      e.c++;
      e.minD = Math.min(e.minD, hits[0].distance);
      e.maxD = Math.max(e.maxD, hits[0].distance);
      hist.set(key, e);
    }
  }
  const p = cam.position;
  return {
    pos: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)],
    inside: h.isInside(),
    sky, n,
    top: [...hist.entries()]
      .sort((a, b) => b[1].c - a[1].c)
      .slice(0, 6)
      .map(([k, v]) => `${k} ×${v.c} (${(100 * v.c / n).toFixed(0)}%, 距离 ${v.minD.toFixed(1)}~${v.maxD.toFixed(1)}m)`),
  };
});

const show = async (label) => console.log(label.padEnd(12), JSON.stringify(await rayScan(), null, 1).replace(/\n\s*/g, ' '));

await show('01-open');
await page.click('#mode-toggle');
await new Promise((r) => setTimeout(r, 2600));
await show('02-btn');
await page.keyboard.down('KeyW');
await new Promise((r) => setTimeout(r, 2000));
await page.keyboard.up('KeyW');
await new Promise((r) => setTimeout(r, 300));
await show('03-w');
await page.keyboard.down('ArrowLeft');
await new Promise((r) => setTimeout(r, 600));
await page.keyboard.up('ArrowLeft');
await new Promise((r) => setTimeout(r, 300));
await show('04-turn');
await browser.close();
await server.close();
