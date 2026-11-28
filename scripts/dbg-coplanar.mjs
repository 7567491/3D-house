import fs from 'node:fs';
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';

const ROOT = '/Users/jazhang/Desktop/house';
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = Number(process.env.TEST_PORT || 5201);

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

const out = await page.evaluate(() => {
  const scene = window.__house.scene;
  const QA = 1e-3;
  const r = (v) => Math.round(v / QA);
  const meshes = [];
  scene.traverse((o) => { if (o.isMesh) meshes.push(o); });

  // key -> { n, d, per-mesh 2D AABB (in plane basis) }
  const groups = new Map();
  const info = [];

  meshes.forEach((o, mi) => {
    const g = o.geometry;
    const pos = g.getAttribute('position');
    if (!pos) return;
    o.updateWorldMatrix(true, false);
    const e = o.matrixWorld.elements;
    const mat = o.material;
    info.push({
      i: mi,
      color: mat?.color ? '#' + mat.color.getHexString() : '?',
      opacity: mat?.opacity,
      map: !!mat?.map,
      tris: pos.count / 3,
    });
    const p = [0, 0, 0];
    const w = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
    for (let t = 0; t < pos.count; t += 3) {
      for (let k = 0; k < 3; k++) {
        const i = t + k;
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        w[k][0] = e[0] * x + e[4] * y + e[8] * z + e[12];
        w[k][1] = e[1] * x + e[5] * y + e[9] * z + e[13];
        w[k][2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      }
      const ux = w[1][0] - w[0][0], uy = w[1][1] - w[0][1], uz = w[1][2] - w[0][2];
      const vx = w[2][0] - w[0][0], vy = w[2][1] - w[0][1], vz = w[2][2] - w[0][2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      const len = Math.hypot(nx, ny, nz);
      if (len < 1e-9) continue;
      nx /= len; ny /= len; nz /= len;
      const d = nx * w[0][0] + ny * w[0][1] + nz * w[0][2];
      const key = `${r(nx)}|${r(ny)}|${r(nz)}|${r(d)}`;
      let grp = groups.get(key);
      if (!grp) {
        // 平面内基底
        const a = Math.abs(nx) < 0.9 ? [1, 0, 0] : [0, 1, 0];
        let bx = a[1] * nz - a[2] * ny, by = a[2] * nx - a[0] * nz, bz = a[0] * ny - a[1] * nx;
        const bl = Math.hypot(bx, by, bz) || 1;
        bx /= bl; by /= bl; bz /= bl;
        const cx = ny * bz - nz * by, cy = nz * bx - nx * bz, cz = nx * by - ny * bx;
        grp = { n: [nx, ny, nz], d, u: [bx, by, bz], v: [cx, cy, cz], boxes: new Map() };
        groups.set(key, grp);
      }
      // 三角形在平面内的 2D AABB
      let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
      for (let k = 0; k < 3; k++) {
        const pu = w[k][0] * grp.u[0] + w[k][1] * grp.u[1] + w[k][2] * grp.u[2];
        const pv = w[k][0] * grp.v[0] + w[k][1] * grp.v[1] + w[k][2] * grp.v[2];
        if (pu < minU) minU = pu;
        if (pu > maxU) maxU = pu;
        if (pv < minV) minV = pv;
        if (pv > maxV) maxV = pv;
      }
      let b = grp.boxes.get(mi);
      if (!b) { b = [minU, minV, maxU, maxV]; grp.boxes.set(mi, b); }
      else {
        b[0] = Math.min(b[0], minU); b[1] = Math.min(b[1], minV);
        b[2] = Math.max(b[2], maxU); b[3] = Math.max(b[3], maxV);
      }
    }
  });

  const hits = [];
  for (const grp of groups.values()) {
    const ms = [...grp.boxes.keys()];
    for (let a = 0; a < ms.length; a++) {
      for (let b = a + 1; b < ms.length; b++) {
        const A = grp.boxes.get(ms[a]);
        const B = grp.boxes.get(ms[b]);
        const ou = Math.min(A[2], B[2]) - Math.max(A[0], B[0]);
        const ov = Math.min(A[3], B[3]) - Math.max(A[1], B[1]);
        if (ou > 0.02 && ov > 0.02) {
          hits.push({
            n: grp.n.map((x) => +x.toFixed(2)),
            d: +grp.d.toFixed(3),
            i: [ms[a], ms[b]],
            colors: [info[ms[a]].color, info[ms[b]].color],
            overlap: +(ou * ov).toFixed(2),
            region: [+Math.max(A[0], B[0]).toFixed(2), +Math.max(A[1], B[1]).toFixed(2), +(Math.max(A[0], B[0]) + ou).toFixed(2), +(Math.max(A[1], B[1]) + ov).toFixed(2)],
          });
        }
      }
    }
  }
  hits.sort((p, q) => q.overlap - p.overlap);
  return { hits, infoOf: info };
});

const info = out.infoOf;
const fmt = (i) => `#${i} ${info[i].color}${info[i].map ? '(贴图)' : ''}${info[i].opacity < 1 ? ` op=${info[i].opacity}` : ''}`;
console.log(`共 ${out.hits.length} 组"同朝向共面且重叠"（z-fighting 候选）：\n`);
for (const h of out.hits) {
  console.log(
    `${fmt(h.i[0])}  ×  ${fmt(h.i[1])}\n   平面 n=[${h.n}] d=${h.d}  重叠≈${h.overlap} m²  区域=${JSON.stringify(h.region)}`
  );
}
fs.writeFileSync('/tmp/coplanar-hits.json', JSON.stringify(out, null, 2));
await browser.close();
await server.close();
