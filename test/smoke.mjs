import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CHROME =
  process.env.CHROME_PATH ||
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const ARTIFACTS = path.join(ROOT, 'test', 'artifacts');
const PORT = Number(process.env.TEST_PORT || 5199);

const results = [];
async function run(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
  } catch (e) {
    results.push({ name, ok: false, msg: e.message });
  }
}

async function main() {
  fs.mkdirSync(ARTIFACTS, { recursive: true });
  const server = await createServer({
    root: ROOT,
    logLevel: 'warn',
    server: { port: PORT, strictPort: true, host: '127.0.0.1' },
  });
  await server.listen();
  const url = `http://127.0.0.1:${PORT}/`;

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
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/favicon/i.test(m.text()))
      errors.push(`console.error: ${m.text()}`);
  });
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(`http ${r.status()}: ${r.url()}`);
  });
  page.on('requestfailed', (r) =>
    errors.push(`requestfailed: ${r.url()} ${r.failure()?.errorText}`)
  );

  let metrics = {};
  try {
    await page.goto(url, { waitUntil: 'load', timeout: 30000 });
    await page.waitForFunction('window.__house !== undefined', { timeout: 20000 });
    await page.evaluate(
      () =>
        new Promise((res) => {
          let n = 0;
          const tick = () => (++n > 5 ? res() : requestAnimationFrame(tick));
          requestAnimationFrame(tick);
        })
    );

    metrics = await page.evaluate(() => {
      const h = window.__house;
      const info = h.renderer.info;
      let meshes = 0;
      h.scene.traverse((o) => {
        if (o.isMesh) meshes++;
      });
      // 关闭阴影自动更新后单帧测量主渲染通道（跨版本可比）
      h.renderer.shadowMap.autoUpdate = false;
      h.renderer.info.autoReset = true;
      h.renderer.render(h.scene, h.camera);
      const mainCalls = h.renderer.info.render.calls;
      const mainTris = h.renderer.info.render.triangles;
      h.renderer.shadowMap.autoUpdate = true;
      return {
        canvasW: h.renderer.domElement.width,
        canvasH: h.renderer.domElement.height,
        calls: info.render.calls,
        triangles: info.render.triangles,
        mainCalls,
        mainTris,
        meshes,
        geometries: info.memory.geometries,
        textures: info.memory.textures,
        programs: info.programs?.length ?? 0,
        dist: Math.hypot(
          h.camera.position.x - h.TARGET[0],
          h.camera.position.y - h.TARGET[1],
          h.camera.position.z - h.TARGET[2]
        ),
        minDistance: h.controls.minDistance,
        maxDistance: h.controls.maxDistance === Infinity ? 'Infinity' : h.controls.maxDistance,
        minPolar: h.controls.minPolarAngle,
        maxPolar: h.controls.maxPolarAngle,
        webgl2: !!h.renderer.capabilities.isWebGL2,
      };
    });

    await run('无 JS / 控制台错误', () => {
      assert.deepEqual(errors, [], `发现错误:\n${errors.join('\n')}`);
    });

    await run('canvas 尺寸有效', () => {
      assert.ok(
        metrics.canvasW > 0 && metrics.canvasH > 0,
        `canvas=${metrics.canvasW}x${metrics.canvasH}`
      );
    });

    await run('渲染出几何体（draw calls > 0）', () => {
      assert.ok(metrics.calls > 0, `calls=${metrics.calls}`);
      assert.ok(metrics.triangles > 0, `triangles=${metrics.triangles}`);
    });

    await run('初始机位在外部中景（距别墅中心 40~55m）', () => {
      assert.ok(metrics.dist >= 40 && metrics.dist <= 55, `dist=${metrics.dist.toFixed(2)}`);
    });

    await run('相机没有任何距离 / 俯仰限制', () => {
      assert.equal(metrics.minDistance, 0, `minDistance=${metrics.minDistance}`);
      assert.equal(metrics.maxDistance, 'Infinity', `maxDistance=${metrics.maxDistance}`);
      assert.equal(metrics.minPolar, 0, `minPolarAngle=${metrics.minPolar}`);
      assert.equal(metrics.maxPolar, Math.PI, `maxPolarAngle=${metrics.maxPolar}`);
    });


    // 键盘旋转（等待条件而非固定时长，避免慢帧下的偶发失败）
    const camBefore = await page.evaluate(() => window.__house.camera.position.toArray());
    await page.keyboard.down('ArrowLeft');
    await page
      .waitForFunction(
        (b) => {
          const p = window.__house.camera.position;
          return Math.hypot(p.x - b[0], p.y - b[1], p.z - b[2]) > 0.05;
        },
        { timeout: 4000, polling: 100 },
        camBefore
      )
      .catch(() => {});
    await page.keyboard.up('ArrowLeft');
    await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))));
    const camAfter = await page.evaluate(() => window.__house.camera.position.toArray());
    const moved = Math.hypot(
      camAfter[0] - camBefore[0],
      camAfter[1] - camBefore[1],
      camAfter[2] - camBefore[2]
    );
    await run('键盘 ArrowLeft 旋转生效', () => {
      assert.ok(moved > 0.05, `位移=${moved.toFixed(3)}`);
    });

    // 滚轮：应让相机"沿视线前进"（无最近/最远限制，可以一直往前推）
    // 注意：初始机位在南侧（z≈-24）望向别墅（TARGET z=8），"推进"= 更接近别墅中心
    const wheelBefore = await page.evaluate(() => {
      const h = window.__house;
      const p = h.camera.position.toArray();
      const d = Math.hypot(p[0] - h.TARGET[0], p[1] - h.TARGET[1], p[2] - h.TARGET[2]);
      return { pos: p, dist: d };
    });
    let wheelInside = false;
    for (let i = 0; i < 40 && !wheelInside; i++) {
      await page.mouse.move(640, 420);
      await page.mouse.wheel({ deltaY: -400 });
      await page.evaluate(
        () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)))
      );
      wheelInside = await page.evaluate(() => {
        const p = window.__house.camera.position;
        return p.x > 0 && p.x < 20 && p.z > -1 && p.z < 17 && p.y > 0 && p.y < 9;
      });
    }
    const wheelAfter = await page.evaluate(() => {
      const h = window.__house;
      const p = h.camera.position.toArray();
      const d = Math.hypot(p[0] - h.TARGET[0], p[1] - h.TARGET[1], p[2] - h.TARGET[2]);
      return { pos: p, dist: d };
    });
    await run('滚轮缩放生效（且可以一直推向室内）', () => {
      const d = Math.hypot(
        wheelAfter.pos[0] - wheelBefore.pos[0],
        wheelAfter.pos[1] - wheelBefore.pos[1],
        wheelAfter.pos[2] - wheelBefore.pos[2]
      );
      assert.ok(d > 0.2, `位移=${d.toFixed(2)}`);
      assert.ok(
        wheelAfter.dist < wheelBefore.dist - 5,
        `沿视线推进不足 before_dist=${wheelBefore.dist.toFixed(2)} after_dist=${wheelAfter.dist.toFixed(2)}`
      );
    });

    // ── 自由飞行：无需切换模式，W 直接飞进建筑 ───────────────
    await page.keyboard.press('KeyR');
    await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))));
    const flyBefore = await page.evaluate(() => {
      const h = window.__house;
      return {
        pos: h.camera.position.toArray(),
        dist: h.camera.position.distanceTo(h.controls.target),
      };
    });
    await page.keyboard.down('KeyW');
    await page
      .waitForFunction(
        (b) => {
          const p = window.__house.camera.position;
          return Math.hypot(p.x - b[0], p.y - b[1], p.z - b[2]) > 1.5;
        },
        { timeout: 6000, polling: 100 },
        flyBefore.pos
      )
      .catch(() => {});
    await page.keyboard.up('KeyW');
    await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))));
    const flyAfter = await page.evaluate(() => {
      const h = window.__house;
      return {
        pos: h.camera.position.toArray(),
        dist: h.camera.position.distanceTo(h.controls.target),
      };
    });
    await run('W 是自由平移（锚点距离恒定，不受半径约束）', () => {
      const moved = Math.hypot(
        flyAfter.pos[0] - flyBefore.pos[0],
        flyAfter.pos[1] - flyBefore.pos[1],
        flyAfter.pos[2] - flyBefore.pos[2]
      );
      assert.ok(moved > 1.5, `位移=${moved.toFixed(2)}m`);
      assert.ok(
        Math.abs(flyAfter.dist - flyBefore.dist) < 0.5,
        `锚点距离 before=${flyBefore.dist.toFixed(2)} after=${flyAfter.dist.toFixed(2)}`
      );
    });

    // 从南侧贴着外墙出发，按 W 前进应能进入建筑内部（x∈0~20, z∈0~16, y∈0~9）
    await page.evaluate(() => {
      const h = window.__house;
      h.camera.position.set(10, 3.6, -6);
      h.controls.target.set(10, 3.6, -5);
      h.controls.update();
    });
    await page.keyboard.down('KeyW');
    await page
      .waitForFunction(
        () => {
          const p = window.__house.camera.position;
          return p.x > 0 && p.x < 20 && p.z > 0.4 && p.z < 16 && p.y > 0 && p.y < 9;
        },
        { timeout: 8000, polling: 100 }
      )
      .catch(() => {});
    await page.keyboard.up('KeyW');
    const inside = await page.evaluate(() => window.__house.camera.position.toArray());
    await run('可直接飞到建筑内部（无碰撞阻挡）', () => {
      assert.ok(
        inside[0] > 0 && inside[0] < 20 && inside[2] > 0.4 && inside[2] < 16 && inside[1] > 0 && inside[1] < 9,
        `相机位置=[${inside.map((v) => v.toFixed(2)).join(', ')}] 仍在室外`
      );
    });

    // 室内截图留档：站在一层朝西北角的楼梯井看（便于核对楼梯/楼板/栏杆）
    await page.evaluate(() => {
      const h = window.__house;
      h.camera.position.set(11.5, 2.3, 2.5);
      h.controls.target.set(3.5, 3.4, 14);
      h.controls.update();
    });
    await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))));
    await page.screenshot({ path: path.join(ARTIFACTS, 'interior.png') });

    // 纯鼠标路径：点「进屋」按钮应自动走进门厅（键盘/F 键之外的兜底入口）
    await page.keyboard.press('KeyR');
    await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))));
    await page.click('#mode-toggle');
    await page
      .waitForFunction(
        () => {
          const p = window.__house.camera.position;
          return p.x > 0 && p.x < 20 && p.z > 0.4 && p.z < 16 && p.y > 0 && p.y < 9;
        },
        { timeout: 8000, polling: 100 }
      )
      .catch(() => {});
    const viaButton = await page.evaluate(() => {
      const h = window.__house;
      return {
        pos: h.camera.position.toArray(),
        label: document.getElementById('mode-toggle').textContent.trim(),
      };
    });
    await run('点「进屋」按钮自动走进门厅（不依赖键盘）', () => {
      const [x, y, z] = viaButton.pos;
      assert.ok(x > 0 && x < 20 && z > 0.4 && z < 16 && y > 0 && y < 9, `相机位置=[${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}] 仍在室外`);
      assert.equal(viaButton.label, '出屋', `按钮文案=${viaButton.label}`);
    });
    await page.screenshot({ path: path.join(ARTIFACTS, 'entry.png') });

    // R 复位回开场机位
    await page.keyboard.press('KeyR');
    await page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res))));
    const reset = await page.evaluate(() => {
      const h = window.__house;
      const p = h.camera.position;
      return {
        inside: h.isInside(),
        dist: Math.hypot(p.x - h.TARGET[0], p.y - h.TARGET[1], p.z - h.TARGET[2]),
        label: document.getElementById('mode-toggle').textContent.trim(),
      };
    });
    await run('R 复位回开场机位（仍无距离限制）', () => {
      assert.ok(reset.dist >= 40 && reset.dist <= 55, `距别墅中心=${reset.dist.toFixed(2)}m`);
      assert.equal(reset.label, '进屋', `按钮文案=${reset.label}`);
      assert.equal(reset.inside, false, '状态仍标记为"屋内"');
    });

    const shot = path.join(ARTIFACTS, 'smoke.png');
    await page.screenshot({ path: shot });

    const stats = await page.evaluate(() => {
      const h = window.__house;
      h.renderer.render(h.scene, h.camera);
      const gl = h.renderer.getContext();
      const w = gl.drawingBufferWidth;
      const ht = gl.drawingBufferHeight;
      const px = new Uint8Array(w * ht * 4);
      gl.readPixels(0, 0, w, ht, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const vals = [];
      for (let y = 0; y < ht; y += 6) {
        for (let x = 0; x < w; x += 6) {
          const i = (y * w + x) * 4;
          vals.push(px[i], px[i + 1], px[i + 2]);
        }
      }
      const mean = vals.reduce((a, b) => a + b, 0) / vals.length;
      const variance = vals.reduce((a, b) => a + (b - mean) ** 2, 0) / vals.length;
      return { mean, variance };
    });
    await run('画面非纯色（方差 > 50）', () => {
      assert.ok(stats.variance > 50, `variance=${stats.variance.toFixed(1)}`);
    });
    console.log(
      `画面: 平均亮度=${stats.mean.toFixed(1)}  方差=${stats.variance.toFixed(1)}`
    );
    await run('画面亮度合理（20 < 均值 < 235）', () => {
      assert.ok(
        stats.mean > 20 && stats.mean < 235,
        `mean=${stats.mean.toFixed(1)}`
      );
    });

    console.log('\n── 指标 ─────────────────────────');
    console.log(
      `meshes=${metrics.meshes}  mainCalls=${metrics.mainCalls}  mainTris=${metrics.mainTris}  ` +
        `frameCalls(含阴影)=${metrics.calls}  geometries=${metrics.geometries}  textures=${metrics.textures}  programs=${metrics.programs}`
    );
    console.log(`相机距离=${metrics.dist.toFixed(2)}m  WebGL2=${metrics.webgl2}`);
    console.log(`截图: ${path.relative(ROOT, shot)}`);
  } finally {
    await browser.close();
    await server.close();
  }

  let failed = 0;
  console.log('\n── 测试结果 ─────────────────────');
  for (const r of results) {
    console.log(`[${r.ok ? 'PASS' : 'FAIL'}] ${r.name}`);
    if (r.msg) console.log(`      ${r.msg.replace(/\n/g, '\n      ')}`);
    if (!r.ok) failed++;
  }
  if (failed) {
    console.error(`\n${failed} 项失败`);
    process.exit(1);
  }
  console.log('\n全部通过');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
