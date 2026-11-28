import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';

const ROOT = '/Users/jazhang/Desktop/house';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = Number(process.env.TEST_PORT || 5206);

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

const column = async (label, pos, look) => {
  const rows = await page.evaluate(async (pos, look) => {
    const THREE = await import('/node_modules/three/build/three.module.js');
    const h = window.__house;
    const cam = h.camera;
    cam.position.set(...pos);
    cam.lookAt(...look);
    cam.updateMatrixWorld(true);
    const meshes = [];
    h.scene.traverse((o) => { if (o.isMesh) meshes.push(o); });
    const idx = new Map(meshes.map((m, i) => [m, i]));
    const rc = new THREE.Raycaster();
    const out = [];
    for (let k = 0; k <= 16; k++) {
      const v = 1 - (k / 16) * 2; // NDC y: +1 顶 → -1 底
      rc.setFromCamera(new THREE.Vector2(0.001, v), cam);
      const hit = rc.intersectObjects(meshes, false)[0];
      if (!hit) { out.push(`y=${v.toFixed(2)}  —— 天空/无命中`); continue; }
      const m = hit.object.material;
      const mm = Array.isArray(m) ? m[hit.face?.materialIndex ?? 0] : m;
      const gi = hit.face ? hit.face.materialIndex : -1;
      out.push(`y=${v.toFixed(2)}  #${idx.get(hit.object)} ${mm?.color ? '#' + mm.color.getHexString() : '?'}${mm?.map ? '+贴图' : ''} 槽${gi} 距离${hit.distance.toFixed(1)}m`);
    }
    return out;
  }, pos, look);
  console.log(`\n${label}  ${JSON.stringify(pos)} → ${JSON.stringify(look)}`);
  console.log(rows.join('\n'));
};

await column('大厅中部朝北看', [10, 1.75, 2.7], [10, 1.75, 20]);
await column('抬头看天花板', [10, 1.75, 2.7], [10, 6.0, 12]);
await column('低头看地板', [10, 1.75, 8.0], [10, -4.0, 9.0]);
await browser.close();
await server.close();
