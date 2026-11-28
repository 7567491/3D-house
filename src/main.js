import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createScene } from './scene.js';
import { buildVilla } from './villa.js';
import { createPerson } from './person.js';

const hint = document.getElementById('hint');
const helpToggle = document.getElementById('help-toggle');
const modeToggle = document.getElementById('mode-toggle');
const loading = document.getElementById('loading');

// 别墅中心（相机环绕的目标点）
const TARGET = [10, 5.2, 8];

const KEY_ROT_SPEED = 1.6; // 方向键 / A·D 转头速度（弧度/秒）
const FLY_SPEED = 12; // 自由飞行平移速度（米/秒）
const LOOK_AHEAD = 1; // 视线锚点距离：锚在相机前方 1m，拖拽=原地转头，不做任何半径约束
const INITIAL_POS = [42.5, 10.8, -24.5];

function init() {
  const { renderer, scene, camera } = createScene();

  // 楼层模式标志（提前定义：供 buildVilla 异步加载庭院树模型时判断是否隐藏）
  let currentFloor = 0; // 0=全景，1/2/3=显示到该层
  const villa = buildVilla({ isFloorMode: () => currentFloor !== 0 });
  const { root } = villa;
  const floors = villa.floors;
  const walls = villa.walls;
  const windows = villa.windows;
  scene.add(root);

  // 巡逻小人：在一楼大厅沿闭合路径走动（Soldier.glb 走路动画）
  const person = createPerson(scene);

  // ── 楼层切换（虚拟人生式「只看某层」） ────────────────────
  // 选第 N 层：显示 1..N 层（下层作为实心底座可见），隐藏 N 层以上与屋顶
  function setFloor(n) {
    currentFloor = n;
    floors.floor1.visible = true;
    floors.floor2.visible = n === 0 || n >= 2;
    floors.floor3.visible = n === 0 || n >= 3;
    floors.roof.visible = n === 0;
    // 进入楼层模式（1/2/3）时隐藏庭院所有树木/植物
    scene.traverse((o) => {
      if (o.userData.hideOnFloor) o.visible = n === 0;
    });
    document.querySelectorAll('.floor-btn').forEach((b) => {
      b.classList.toggle('active', Number(b.dataset.floor) === n);
    });
    applyCutaway(); // 当前层变化后，重新应用剖墙
  }

  // ── 剖墙（面向屏幕的当前层外墙连同窗户直接隐藏，下层始终实墙可见） ──
  const BOUNDS = { X: 20, Z: 16 }; // 建筑东西/南北尺寸
  let cutaway = false;
  function applyCutaway() {
    const p = camera.position;
    const dim = {
      S: p.z < 0,
      N: p.z > BOUNDS.Z,
      E: p.x > BOUNDS.X,
      W: p.x < 0,
    };
    for (let l = 0; l < 3; l++) {
      // 只有「当前查看层」面向相机的墙/窗才隐藏，下层保持可见（实墙）
      const isTop = currentFloor === 0 || currentFloor - 1 === l;
      for (const side in walls) {
        const hide = cutaway && isTop && dim[side];
        const wall = walls[side][l];
        if (wall) wall.visible = !hide;
        const win = windows[side][l];
        if (win) {
          win.frame.visible = !hide;
          win.glass.visible = !hide;
        }
      }
    }
  }
  function toggleCutaway() {
    cutaway = !cutaway;
    applyCutaway();
  }

  // 完全自由的相机：没有任何距离 / 俯仰 / 高度限制，
  // 可以直接穿墙飞到室内、贴地飞、飞上屋顶，想去哪去哪。
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.enablePan = false;
  controls.rotateSpeed = 0.6;
  controls.zoomSpeed = 0.9;
  controls.zoomToCursor = true; // 滚轮朝鼠标位置缩放（three r169+ 支持）
  controls.minDistance = 0; // 不限制最近距离（0 = 可以贴到视点）
  controls.maxDistance = Infinity; // 不限制最远距离
  controls.minPolarAngle = 0; // 不限制俯仰（可正俯视 / 正仰视）
  controls.maxPolarAngle = Math.PI;

  // 初始机位：大门(正南)方向偏东 45° 斜看，距建筑约 46m。
  // 视线锚点始终贴在相机前方 LOOK_AHEAD(1m)：拖拽 = 原地转头，滚轮/键盘 = 自由平移，
  // 于是 OrbitControls 永远算不出"半径约束"，相机想去哪就去哪。
  const ANCHOR = new THREE.Vector3();
  function anchorTarget() {
    camera.getWorldDirection(ANCHOR);
    controls.target.copy(camera.position).addScaledVector(ANCHOR, LOOK_AHEAD);
  }
  function anchorToVilla() {
    ANCHOR.set(
      TARGET[0] - camera.position.x,
      TARGET[1] - camera.position.y,
      TARGET[2] - camera.position.z
    ).normalize();
    controls.target.copy(camera.position).addScaledVector(ANCHOR, LOOK_AHEAD);
    controls.update();
  }
  camera.position.set(INITIAL_POS[0], INITIAL_POS[1], INITIAL_POS[2]);
  anchorToVilla();

  // 「进屋 / 出屋」按钮的文案状态（只影响提示，不构成任何移动限制）
  let inside = false;
  const setInside = (v) => {
    inside = v;
    if (modeToggle) {
      modeToggle.textContent = v ? '出屋' : '进屋';
      modeToggle.classList.toggle('fly', v);
    }
  };
  setInside(false);

  function resetView() {
    tween = null;
    camera.position.set(INITIAL_POS[0], INITIAL_POS[1], INITIAL_POS[2]);
    setInside(false);
    anchorToVilla();
  }

  // 一键进屋：从南门外自动走进门厅（纯鼠标路径，不依赖键盘）
  const DOOR = { out: [10, 1.75, -6.5], in: [10, 1.75, 4.0] };
  let tween = null;
  function walkIn() {
    camera.position.set(DOOR.out[0], DOOR.out[1], DOOR.out[2]);
    controls.target.set(10, 1.75, 12);
    tween = {
      from: camera.position.clone(),
      to: new THREE.Vector3(DOOR.in[0], DOOR.in[1], DOOR.in[2]),
      t: 0,
      dur: 1.6,
    };
    setInside(true);
    controls.update();
  }

  // ── 键盘控制 ────────────────────────────────────────────
  // 方向键 / A·D：左右转；方向键上·下：俯仰
  // W·S：前进后退（沿视线靠近/远离别墅）；E·C：上升下降
  const HANDLED = new Set([
    'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown',
    'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyC',
  ]);
  const keys = {};
  window.addEventListener('keydown', (e) => {
    if (HANDLED.has(e.code)) {
      keys[e.code] = true;
      e.preventDefault();
    }
  });
  window.addEventListener('keyup', (e) => {
    if (HANDLED.has(e.code)) keys[e.code] = false;
  });

  const sph = new THREE.Spherical();
  const offset = new THREE.Vector3();
  const FWD = new THREE.Vector3();
  const RIGHT = new THREE.Vector3();
  const DELTA = new THREE.Vector3();

  // 自由飞行：相机与视线锚点**一起平移**，不存在任何半径/高度约束 ——
  // W/S 沿视线飞、A/D 左右平移、E/C 升降、方向键/A·D 转视线。
  // 因为没有任何距离夹取，可以直接穿墙飞进室内、贴地飞、飞上屋顶。
  function applyKeys(dt, freeDt = dt) {
    const yaw =
      (keys.ArrowLeft ? 1 : 0) - (keys.ArrowRight ? 1 : 0);
    const pitch = (keys.ArrowUp ? 1 : 0) - (keys.ArrowDown ? 1 : 0);
    const fwdAxis = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
    const strafe = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
    const up = (keys.KeyE ? 1 : 0) - (keys.KeyC ? 1 : 0);

    if (fwdAxis || strafe || up) {
      camera.getWorldDirection(FWD);
      RIGHT.crossVectors(FWD, camera.up).normalize();
      DELTA.set(0, 0, 0);
      if (fwdAxis) DELTA.addScaledVector(FWD, fwdAxis * FLY_SPEED * freeDt);
      if (strafe) DELTA.addScaledVector(RIGHT, strafe * FLY_SPEED * freeDt);
      if (up) DELTA.y += up * FLY_SPEED * freeDt;
      camera.position.add(DELTA);
      controls.target.add(DELTA); // 同步移动：视线方向不变、无半径约束
    }

    if (yaw || pitch) {
      offset.copy(camera.position).sub(controls.target);
      sph.setFromVector3(offset);
      if (yaw) sph.theta -= yaw * KEY_ROT_SPEED * freeDt;
      if (pitch) sph.phi -= pitch * KEY_ROT_SPEED * freeDt;
      offset.setFromSpherical(sph).add(controls.target);
      camera.position.copy(offset);
    }
  }

  // 操作提示：首次 8s 后淡出；按 H 或点右下角按钮可随时唤回
  let hintTimer = setTimeout(() => hint.classList.add('hidden'), 8000);
  const toggleHint = () => {
    clearTimeout(hintTimer);
    hint.classList.toggle('hidden');
    if (!hint.classList.contains('hidden')) {
      hintTimer = setTimeout(() => hint.classList.add('hidden'), 6000);
    }
  };
  helpToggle?.addEventListener('click', toggleHint);
  modeToggle?.addEventListener('click', () => {
    if (inside) resetView();
    else walkIn();
  });
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyH') toggleHint();
    if (e.code === 'KeyF') toggleCutaway(); // 原地切换剖墙（半透明）
    if (e.code === 'KeyR') resetView();
    if (e.code === 'Digit1') setFloor(1);
    if (e.code === 'Digit2') setFloor(2);
    if (e.code === 'Digit3') setFloor(3);
    if (e.code === 'Digit0') setFloor(0);
  });

  // 楼层按钮点击
  document.querySelectorAll('.floor-btn').forEach((btn) => {
    btn.addEventListener('click', () => setFloor(Number(btn.dataset.floor)));
  });

  // 测试钩子（自动化测试读取渲染/相机状态用）
  window.__house = {
    renderer, scene, camera, controls, TARGET,
    isInside: () => inside,
    resetView,
    walkIn,
    setFloor,
    toggleCutaway,
    isCutaway: () => cutaway,
    floors,
    walls,
    windows,
    person,
  };

  let last = performance.now();
  let firstFrame = true;
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    const raw = (now - last) / 1000;
    const dt = Math.min(raw, 0.05); // 键盘/物理用：限步长保证稳定
    last = now;

    applyKeys(dt, Math.min(raw, 0.25)); // 漫游用真实耗时，掉帧也不会变成"慢动作"
    person.update(dt);
    applyCutaway(); // 面向屏幕的墙半透明（仅在 cutaway 开启时生效）
    if (tween) {
      // 缓动用真实耗时，掉帧时也不会变成"慢动作"
      tween.t += Math.min(raw, 0.25);
      const k = Math.min(1, tween.t / tween.dur);
      const e = k * k * (3 - 2 * k); // smoothstep
      const prev = camera.position.clone();
      camera.position.lerpVectors(tween.from, tween.to, e);
      controls.target.add(camera.position.clone().sub(prev)); // 目标点跟随，视线不跳
      if (k >= 1) tween = null;
    }
    controls.update();
    anchorTarget(); // 每帧把锚点重新贴到相机前方 1m：滚轮可以无限往前推，不会卡在锚点上

    // 按钮文案跟随实际位置（飞进/飞出建筑自动切换）
    const p = camera.position;
    const inHouse = Math.abs(p.x - 10) < 10 && Math.abs(p.z - 8) < 8 && p.y > 0 && p.y < 9;
    if (inHouse !== inside) setInside(inHouse);

    renderer.render(scene, camera);

    if (firstFrame) {
      firstFrame = false;
      loading?.classList.add('done');
      setTimeout(() => loading?.remove(), 700);
    }
  });
}

init();
