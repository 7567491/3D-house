import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { furnishInterior } from './furnish.js';
import { buildGarden } from './garden.js';
import { loadModels } from './models3d.js';
import {
  makePlasterTexture,
  makeRoofTilesTexture,
  makeWoodTexture,
  makeGrassTexture,
  projectWorldUV,
} from './textures.js';

// 别墅尺寸（米）
const W = 20; // 东西向长
const D = 16; // 南北向深
const FLOOR_H = 3.5; // 每层层高
const TH = 0.2; // 楼板厚度
const WALL_T = 0.3; // 外墙厚度
const TOP = FLOOR_H * 3; // 墙体总高 9

// 楼梯井（贯通各层的竖向开洞）
const WELL = { x0: 0, x1: 6.2, z0: 12, z1: 16 };

// 一楼大门（南墙开洞，供外部全景飞入）
const DOOR = { cx: 10, w: 3.0, h: 2.4 };

const COLORS = {
  wall: 0xcfb98b, // 托斯卡纳暖土黄灰泥
  wallLower: 0xbfa87c,
  trim: 0xefe5cd,
  roof: 0x3d4854,
  frame: 0xe9dfc6,
  glass: 0xa9cfe4,
  lawn: 0x6d7d55,
  path: 0xbfb2a0,
  stone: 0xa2947d,
  wood: 0x5f4026,
};

function mat(color, roughness = 0.85, metalness = 0.05) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

export function buildVilla({ isFloorMode } = {}) {
  const root = new THREE.Group();
  const colliders = [];

  // 楼层分组（供「只看某层」隐藏）与墙面/窗户引用（供「朝向屏幕的墙直接隐藏」）
  const floor1 = new THREE.Group();
  const floor2 = new THREE.Group();
  const floor3 = new THREE.Group();
  const roofG = new THREE.Group();
  root.add(floor1, floor2, floor3, roofG);
  const wallMesh = { S: [null, null, null], N: [null, null, null], E: [null, null, null], W: [null, null, null] };
  const windowMesh = { S: [null, null, null], N: [null, null, null], E: [null, null, null], W: [null, null, null] };
  const floorOf = (l) => (l === 0 ? floor1 : l === 1 ? floor2 : floor3);

  const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);

  // ── 程序化材质（无外部贴图资源） ─────────────────────────
  const plasterTex = makePlasterTexture(COLORS.wall);
  const roofTex = makeRoofTilesTexture(COLORS.roof);
  const woodTex = makeWoodTexture(COLORS.wood);
  const grassTex = makeGrassTexture(COLORS.lawn);
  const stoneTex = makePlasterTexture(COLORS.stone);
  stoneTex.repeat.set(1, 1);
  plasterTex.repeat.set(1, 1);

  const wallMat = new THREE.MeshStandardMaterial({ map: plasterTex, roughness: 0.88, metalness: 0, emissive: 0x2a2318, emissiveIntensity: 1 });
  const roofMat = new THREE.MeshStandardMaterial({ map: roofTex, roughness: 0.68, metalness: 0 });
  const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.72, metalness: 0 });
  const grassMat = new THREE.MeshStandardMaterial({ map: grassTex, roughness: 1, metalness: 0 });
  const stoneMat = new THREE.MeshStandardMaterial({ map: stoneTex, roughness: 0.95, metalness: 0 });
  const pathMat = new THREE.MeshStandardMaterial({ color: COLORS.path, roughness: 1, metalness: 0 });
  const floorMat = new THREE.MeshStandardMaterial({ color: 0x9a9c8e, roughness: 0.95, metalness: 0, emissive: 0x2e281f, emissiveIntensity: 1 });

  // 带旋转/材质的网格
  const addMesh = (w, h, d, x, y, z, material, { castShadow = true, rotX = 0, rotY = 0, rotZ = 0, receive = true, uvTile = 0 } = {}, target = root) => {
    const geo = box(w, h, d);
    let px = x;
    let py = y;
    let pz = z;
    if (uvTile > 0 && rotX === 0 && rotY === 0 && rotZ === 0) {
      geo.translate(x, y, z);
      projectWorldUV(geo, uvTile);
      px = py = pz = 0;
    }
    const m = new THREE.Mesh(geo, material);
    m.position.set(px, py, pz);
    m.rotation.set(rotX, rotY, rotZ);
    m.castShadow = castShadow;
    m.receiveShadow = receive;
    target.add(m);
    return m;
  };

  // 便捷盒体（可带碰撞）
  const addBox = (w, h, d, x, y, z, color, { friction = 0.7, castShadow = true, rotZ = 0, noCollider = false, roughness = 0.85, metalness = 0.05, material = null, uvTile = 0 } = {}, target = root) => {
    const m = addMesh(w, h, d, x, y, z, material || mat(color, roughness, metalness), { castShadow, rotZ, uvTile }, target);
    if (!noCollider) colliders.push({ size: [w, h, d], position: [x, y, z], friction, rotation: [0, 0, rotZ] });
    return m;
  };

  // ── 场地：草坪 + 入户小径 ─────────────────────────────────
  addBox(240, 0.14, 240, W / 2, 0.0, D / 2, COLORS.lawn, { material: grassMat });

  // ── 地面（一层实心） ─────────────────────────────────────
  addBox(W, 0.1, D, W / 2, 0.02, D / 2, 0x8a8f7d, { material: floorMat });

  // ── 外墙：按层×面切分（真实窗洞/门洞，玻璃才能透明） ───────
  const holes = { S: [], N: [], E: [], W: [] };
  const wallGeos = { S: [[], [], []], N: [[], [], []], E: [[], [], []], W: [[], [], []] };
  const addWallSeg = (side, level, w, h, d, x, y, z) => {
    const g = box(w, h, d);
    g.translate(x, y, z);
    wallGeos[side][level].push(g);
    colliders.push({ size: [w, h, d], position: [x, y, z], friction: 0.7, rotation: [0, 0, 0] });
  };

  // 沿墙方向切分墙体：洞口之间为实体段，洞口上下为过梁 / 窗下墙
  // level：本层墙体只在 [level*FLOOR_H, (level+1)*FLOOR_H] 范围内切，洞口裁剪到该层
  const buildWall = (side, span, coord, hs, level) => {
    const yBot = level * FLOOR_H;
    const yTop = (level + 1) * FLOOR_H;
    const bounds = [0, span, ...hs.flatMap((h) => [h.a0, h.a1])]
      .filter((v) => v > -1e-4 && v < span + 1e-4)
      .sort((p, q) => p - q);
    for (let i = 0; i < bounds.length - 1; i++) {
      const a0 = bounds[i];
      const a1 = bounds[i + 1];
      const len = a1 - a0;
      if (len < 1e-4) continue;
      const mid = (a0 + a1) / 2;
      const iv = hs
        .filter((h) => h.a0 < mid && h.a1 > mid)
        .map((h) => [Math.max(h.y0, yBot), Math.min(h.y1, yTop)])
        .filter(([y0, y1]) => y1 > y0)
        .sort((p, q) => p[0] - q[0]);
      const emit = (y0, y1) => {
        const h = y1 - y0;
        if (h < 1e-4) return;
        const ca = (a0 + a1) / 2;
        const cy = (y0 + y1) / 2;
        if (side === 'S' || side === 'N') addWallSeg(side, level, len, h, WALL_T, ca, cy, coord);
        else addWallSeg(side, level, WALL_T, h, len, coord, cy, ca);
      };
      let y = yBot;
      for (const [y0, y1] of iv) {
        if (y0 > y) emit(y, y0);
        y = Math.max(y, y1);
      }
      if (y < yTop) emit(y, yTop);
    }
  };

  // 石质勒脚 / 台基（视觉分色，让建筑"落地"）
  // ⚠ 内侧面必须**埋进墙体内部**（不要和墙内表面共面）：两者共面会 z-fighting，
  //   在室内表现为墙脚下半截"马赛克闪烁"。这里勒脚从墙内 0.1m 处向外伸出 0.4m。
  const baseH = 0.72;
  const BASE_OUT = 0.4; // 外墙外表面之外再伸出多少
  const BASE_IN = 0.1; // 埋进墙体内侧多少（>0 才能避免共面）
  const baseDepth = WALL_T + BASE_OUT - BASE_IN; // 0.6
  const baseZ = -(WALL_T / 2 + BASE_OUT) + baseDepth / 2; // -0.25：南侧勒脚中心 z
  const baseMat = { noCollider: true, roughness: 0.96, uvTile: 2 };
  const baseSeg = (x0, x1, z, depth) =>
    addBox(x1 - x0, baseH, depth, (x0 + x1) / 2, baseH / 2, z, COLORS.stone, baseMat);
  baseSeg(0, DOOR.cx - DOOR.w / 2 - 0.15, baseZ, baseDepth);
  baseSeg(DOOR.cx + DOOR.w / 2 + 0.15, W, baseZ, baseDepth);
  baseSeg(0, W, D - baseZ, baseDepth);
  addBox(baseDepth, baseH, D + 0.5, baseZ, baseH / 2, D / 2, COLORS.stone, baseMat);
  addBox(baseDepth, baseH, D + 0.5, W - baseZ, baseH / 2, D / 2, COLORS.stone, baseMat);

  // ── 每层楼板（留楼梯井开洞） ─────────────────────────────
  // 楼板是盒体：朝上是木地板，朝下是顶棚（刷白灰泥）。上下若共用同一材质，
  // 朝下的面会照到环境贴图下半球的天底(偏橄榄绿)，天花板发绿、像"室外的天空"，
  // 加上地板是纯棕褐色，从室内看整个空间会被误判成室外。
  const floorTopTex = woodTex.clone();
  floorTopTex.needsUpdate = true;
  floorTopTex.repeat.set(1, 1);
  const floorTopMat = new THREE.MeshStandardMaterial({ map: floorTopTex, color: 0xd9b98c, roughness: 0.82, metalness: 0, emissive: 0x3a2a1a, emissiveIntensity: 1, envMapIntensity: 0.12 });
  const ceilMat = new THREE.MeshStandardMaterial({ color: 0xe9e2d4, roughness: 0.97, metalness: 0, emissive: 0x4a453b, emissiveIntensity: 1, envMapIntensity: 0.08 });
  const slabEdgeMat = new THREE.MeshStandardMaterial({ color: 0xb08a5e, roughness: 0.9, metalness: 0, emissive: 0x241a10, emissiveIntensity: 1, envMapIntensity: 0.1 });
  // BoxGeometry 材质槽顺序：+X, -X, +Y, -Y, +Z, -Z
  const floorMats = [slabEdgeMat, slabEdgeMat, floorTopMat, ceilMat, slabEdgeMat, slabEdgeMat];
  const addFloor = (w, h, d, x, y, z, target = root) =>
    addBox(w, h, d, x, y, z, 0xa8875c, { material: floorMats, uvTile: 2 }, target);
  const makeFloor = (y, target = root) => {
    addFloor(W, TH, WELL.z0, W / 2, y, WELL.z0 / 2, target);
    addFloor(W - WELL.x1, TH, D - WELL.z0, (W + WELL.x1) / 2, y, (WELL.z0 + D) / 2, target);
  };
  // 一层地面：铺满整个室内（楼梯从一层地面起步，一层不需要留井口，
  // 否则井口下方会露出草地材质的场地板，飞进室内看是一块突兀的绿色）
  const FLOOR_TOP = [0.18, FLOOR_H + 0.1, FLOOR_H * 2 + 0.1];
  addFloor(W, TH, D, W / 2, FLOOR_TOP[0] - TH / 2, D / 2, floor1);
  makeFloor(FLOOR_TOP[1] - TH / 2, floor2);
  makeFloor(FLOOR_TOP[2] - TH / 2, floor3);

  // ── 层间腰线（外观线条）：一、二层之间的归二楼，二、三层之间的归三楼，
  // 「只看某层」时其上层的腰线也随之隐藏
  const addBand = (y, color, target = root) => {
    addBox(W + 0.5, 0.28, 0.5, W / 2, y, -0.22, color, { noCollider: true }, target);
    addBox(W + 0.5, 0.28, 0.5, W / 2, y, D + 0.22, color, { noCollider: true }, target);
    addBox(0.5, 0.28, D + 0.5, -0.22, y, D / 2, color, { noCollider: true }, target);
    addBox(0.5, 0.28, D + 0.5, W + 0.22, y, D / 2, color, { noCollider: true }, target);
  };
  addBand(FLOOR_H, COLORS.trim, floor2);
  addBand(FLOOR_H * 2, COLORS.trim, floor3);

  // ── 窗户：真实洞口 + 透明玻璃 + 边框式窗框 ───────────────
  const frameMat = mat(COLORS.frame, 0.55);
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0xbcd9ef, // 淡蓝天光染色，让玻璃在任何角度都能"被看见"
    metalness: 0,
    roughness: 0.08,
    transparent: true,
    opacity: 0.25, // 玻璃自身(淡蓝染色)只占 1/4，其余透出室内，保证通透
    ior: 1.5,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    envMapIntensity: 2.2,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const frameGeos = { S: [[], [], []], N: [[], [], []], E: [[], [], []], W: [[], [], []] };
  const glassGeos = { S: [[], [], []], N: [[], [], []], E: [[], [], []], W: [[], [], []] };

  const CONF = {
    S: { horiz: true, plane: 0, out: -1 },
    N: { horiz: true, plane: D, out: 1 },
    W: { horiz: false, plane: 0, out: -1 },
    E: { horiz: false, plane: W, out: 1 },
  };

  const addWindow = (side, along, cy, ww = 1.5, wh = 1.7, level = 0) => {
    const bd = 0.22; // 窗框宽
    const fw = ww + bd * 2;
    const fh = wh + bd * 2;
    holes[side].push({ a0: along - fw / 2, a1: along + fw / 2, y0: cy - fh / 2, y1: cy + fh / 2 });

    const cfg = CONF[side];
    const put = (lenAlong, height, depth, aOff, dz, dy, arr) => {
      const da = along + aOff;
      const dd = cfg.plane + cfg.out * dz;
      const yy = cy + dy;
      const g = cfg.horiz ? box(lenAlong, height, depth) : box(depth, height, lenAlong);
      g.translate(cfg.horiz ? da : dd, yy, cfg.horiz ? dd : da);
      arr.push(g);
    };

    const hw = ww / 2;
    const hh = wh / 2;
    const F = frameGeos[side][level];
    const G = glassGeos[side][level];
    // 边框：上 / 下（带外挑窗台）/ 左 / 右
    put(fw, bd, 0.16, 0, 0.08, hh + bd / 2, F);
    put(fw + 0.24, bd, 0.34, 0, 0.06, -(hh + bd / 2), F);
    put(bd, fh, 0.16, -(hw + bd / 2), 0.08, 0, F);
    put(bd, fh, 0.16, hw + bd / 2, 0.08, 0, F);
    // 十字窗棂
    put(0.06, wh, 0.12, 0, 0.04, 0, F);
    put(ww, 0.06, 0.12, 0, 0.04, 0, F);
    // 玻璃（居中，可透视室内）
    put(ww, wh, 0.03, 0, 0, 0, G);
  };

  // 每层窗户中心高度（相对各层楼面标高，随 FLOOR_H 变化）
  const floorY = [FLOOR_TOP[0] + 1.72, FLOOR_TOP[1] + 1.65, FLOOR_TOP[2] + 1.5];
  const sAlong = [
    [3.2, 6.6, 13.4, 16.8],
    [3.2, 6.6, 13.4, 16.8], // 2F 中间 x=10 为阳台门（下方单独添加）
    [3.2, 6.6, 10, 13.4, 16.8],
  ];
  const zAlong = [3, 8, 13];
  const nAlong = [3, 7, 13, 17];

  for (let i = 0; i < 3; i++) {
    const cy = floorY[i];
    for (const x of sAlong[i]) addWindow('S', x, cy, 1.5, 1.7, i);
    for (const x of nAlong) addWindow('N', x, cy, 1.5, 1.7, i);
    for (const z of zAlong) addWindow('W', z, cy, 1.5, 1.7, i);
    for (const z of zAlong) addWindow('E', z, cy, 1.5, 1.7, i);
  }

  // 二层南向阳台的落地门（门洞中心 = 二层楼面 + 1.4m）
  addWindow('S', DOOR.cx, FLOOR_TOP[1] + 1.4, 1.5, 2.28, 1);

  // 一楼大门洞口
  holes.S.push({ a0: DOOR.cx - DOOR.w / 2, a1: DOOR.cx + DOOR.w / 2, y0: 0, y1: DOOR.h });

  // 生成四面墙体（每层每面独立，供楼层隐藏 / 墙面半透明）
  for (let l = 0; l < 3; l++) {
    buildWall('S', W, 0, holes.S, l);
    buildWall('N', W, D, holes.N, l);
    buildWall('W', D, 0, holes.W, l);
    buildWall('E', D, W, holes.E, l);
  }

  // 合批：每层每面墙一个 Mesh（独立材质）；每层每面窗框/玻璃各一个 Mesh
  for (let l = 0; l < 3; l++) {
    const fg = floorOf(l);
    for (const side of ['S', 'N', 'E', 'W']) {
      const geo = mergeGeometries(wallGeos[side][l]);
      projectWorldUV(geo, 2.2);
      const m = new THREE.Mesh(geo, wallMat.clone());
      m.castShadow = true;
      m.receiveShadow = true;
      fg.add(m);
      wallMesh[side][l] = m;

      const fm = new THREE.Mesh(mergeGeometries(frameGeos[side][l]), frameMat);
      fm.castShadow = true;
      fm.receiveShadow = true;
      fg.add(fm);
      const gm = new THREE.Mesh(mergeGeometries(glassGeos[side][l]), glassMat);
      gm.castShadow = true;
      gm.receiveShadow = true;
      fg.add(gm);
      windowMesh[side][l] = { frame: fm, glass: gm };
    }
  }

  // ── 一楼大门 + 门廊（全部归一层） ──────────────────────
  addBox(0.25, DOOR.h + 0.3, 0.6, DOOR.cx - DOOR.w / 2 - 0.05, (DOOR.h + 0.3) / 2, -0.05, COLORS.trim, { noCollider: true }, floor1);
  addBox(0.25, DOOR.h + 0.3, 0.6, DOOR.cx + DOOR.w / 2 + 0.05, (DOOR.h + 0.3) / 2, -0.05, COLORS.trim, { noCollider: true }, floor1);
  addBox(DOOR.w + 0.6, 0.25, 0.6, DOOR.cx, DOOR.h + 0.12, -0.05, COLORS.trim, { noCollider: true }, floor1);
  // 门廊雨棚 + 立柱
  addBox(4.6, 0.25, 1.8, DOOR.cx, DOOR.h + 0.5, -0.9, COLORS.roof, { noCollider: true, material: roofMat }, floor1);
  addBox(0.24, DOOR.h + 0.4, 0.24, DOOR.cx - 1.9, (DOOR.h + 0.4) / 2, -1.6, COLORS.trim, { noCollider: true }, floor1);
  addBox(0.24, DOOR.h + 0.4, 0.24, DOOR.cx + 1.9, (DOOR.h + 0.4) / 2, -1.6, COLORS.trim, { noCollider: true }, floor1);
  // 台阶（勒脚前方）
  addBox(3.6, 0.16, 0.9, DOOR.cx, 0.08, -1.0, COLORS.stone, { noCollider: true, material: stoneMat }, floor1);
  addBox(4.0, 0.08, 0.8, DOOR.cx, 0.04, -1.6, COLORS.stone, { noCollider: true, material: stoneMat }, floor1);
  // 门槛
  addBox(DOOR.w, 0.16, 0.7, DOOR.cx, 0.08, -0.32, COLORS.stone, { noCollider: true, material: stoneMat }, floor1);
  // 双扇木门：向室外敞开（绕 Y 轴铰接在两侧门框上，门扇朝南 -z 摆出），
  // 符合真实建筑「外开门」的疏散习惯；门洞保持通透，才能真的走/飞进屋里
  const LEAF_ANG = 1.48; // ≈85°
  const LEAF_W = DOOR.w / 2 - 0.12;
  const cosA = Math.cos(LEAF_ANG);
  const sinA = Math.sin(LEAF_ANG);
  addMesh(LEAF_W, DOOR.h - 0.12, 0.1, DOOR.cx - DOOR.w / 2 - 0.12 + (LEAF_W / 2) * cosA, (DOOR.h - 0.12) / 2, 0.06 - (LEAF_W / 2) * sinA, woodMat, { rotY: LEAF_ANG }, floor1);
  addMesh(LEAF_W, DOOR.h - 0.12, 0.1, DOOR.cx + DOOR.w / 2 + 0.12 - (LEAF_W / 2) * cosA, (DOOR.h - 0.12) / 2, 0.06 - (LEAF_W / 2) * sinA, woodMat, { rotY: -LEAF_ANG }, floor1);
  // 门把手（装在敞开后门扇的自由边，朝室外伸出）
  addBox(0.06, 0.06, 0.18, DOOR.cx - DOOR.w / 2 + 0.02, 1.05, -1.3, 0xc9a227, { noCollider: true, roughness: 0.3, metalness: 0.85 }, floor1);
  addBox(0.06, 0.06, 0.18, DOOR.cx + DOOR.w / 2 - 0.02, 1.05, -1.3, 0xc9a227, { noCollider: true, roughness: 0.3, metalness: 0.85 }, floor1);

  // ── 二层南向阳台（归二层） ─────────────────────────────
  // 阳台落地门的深色木门扇（区别于窗），门扇中心 = 二层楼面 + 1.45m
  addBox(0.7, 2.4, 0.06, DOOR.cx - 0.38, FLOOR_TOP[1] + 1.45, -0.1, COLORS.wood, { noCollider: true, material: woodMat }, floor2);
  addBox(0.7, 2.4, 0.06, DOOR.cx + 0.38, FLOOR_TOP[1] + 1.45, -0.1, COLORS.wood, { noCollider: true, material: woodMat }, floor2);
  addBox(8, 0.25, 1.7, DOOR.cx, FLOOR_H + 0.15, -0.9, COLORS.stone, { noCollider: true, material: stoneMat }, floor2);
  addBox(8.2, 0.12, 0.12, DOOR.cx, FLOOR_H + 1.05, -1.7, COLORS.trim, { noCollider: true }, floor2);
  for (let x = 6.2; x <= 13.8; x += 0.76) {
    addBox(0.07, 0.9, 0.07, x, FLOOR_H + 0.6, -1.7, COLORS.trim, { noCollider: true, castShadow: false }, floor2);
  }
  for (const z of [-1.7, -0.15]) {
    addBox(0.12, 0.12, 1.7, 6.1, FLOOR_H + 1.05, -0.9, COLORS.trim, { noCollider: true }, floor2);
    addBox(0.12, 0.12, 1.7, 13.9, FLOOR_H + 1.05, -0.9, COLORS.trim, { noCollider: true }, floor2);
  }

  // ── 屋顶：檐口 + 双坡屋面 + 山墙 + 屋脊（归屋顶组） ────────
  addBox(W + 1.4, 0.3, D + 1.4, W / 2, TOP + 0.15, D / 2, COLORS.roof, { noCollider: true, roughness: 0.7, metalness: 0 }, roofG);
  const rise = 2.6;
  const halfSpan = W / 2;
  const slope = Math.hypot(halfSpan, rise);
  const roofAng = Math.atan2(rise, halfSpan);
  const roofZ = D + 1.4;
  addMesh(slope, 0.26, roofZ, W / 2 - halfSpan / 2, TOP + 0.3 + rise / 2, D / 2, roofMat, { rotZ: roofAng }, roofG);
  addMesh(slope, 0.26, roofZ, W / 2 + halfSpan / 2, TOP + 0.3 + rise / 2, D / 2, roofMat, { rotZ: -roofAng }, roofG);
  addBox(0.5, 0.32, roofZ, W / 2, TOP + 0.3 + rise, D / 2, COLORS.roof, { noCollider: true, roughness: 0.68, metalness: 0 }, roofG);
  // 山墙（三角形）
  const triShape = new THREE.Shape();
  triShape.moveTo(-halfSpan, 0);
  triShape.lineTo(halfSpan, 0);
  triShape.lineTo(0, rise);
  triShape.lineTo(-halfSpan, 0);
  const triGeo = new THREE.ExtrudeGeometry(triShape, { depth: 0.2, bevelEnabled: false });
  for (const z of [0.1, D - 0.3]) {
    const gm = new THREE.Mesh(triGeo, mat(COLORS.wall, 0.9));
    gm.position.set(W / 2, TOP + 0.3, z);
    gm.castShadow = true;
    gm.receiveShadow = true;
    roofG.add(gm);
  }
  // 烟囱（加高并置于坡面上，形成轮廓）；位置跟随 TOP
  addBox(1.1, 3.4, 1.1, 13.5, TOP + 3.3, 6, COLORS.stone, { noCollider: true, material: stoneMat }, roofG);
  addBox(1.45, 0.32, 1.45, 13.5, TOP + 5.1, 6, COLORS.roof, { noCollider: true, material: roofMat }, roofG);

  // ── 楼梯：每层一组 U 形双跑（踏步高 ≤18cm），在西北楼梯井内 ──
  // 井口 x0~6.2、z12~16。下跑贴西壁北向上升 → 平台靠北 → 上跑贴东壁南向上升；
  // 两层楼梯上下叠放共用同一井口。踏步高 = 层高差(3.42m)/19 级 ≈ 0.18m，符合住宅规范。
  const TREAD = 0.26;                 // 踏面深（米）
  const STEPS_LOW = 10, STEPS_HIGH = 9;
  const SH = (FLOOR_H - 0.1) / (STEPS_LOW + STEPS_HIGH); // (3.6-0.18)/19 ≈ 0.18
  const BW = 1.6;                      // 每跑净宽
  const RUN_LOW_X = 0.3 + BW / 2;      // 下跑中心 x（贴西壁，x0.3~1.9）
  const RUN_HIGH_X = 5.9 - BW / 2;     // 上跑中心 x（贴东壁，x4.3~5.9）
  const PLAT_Z0 = 14.6;                // 平台南缘（下跑顶端）
  const PLAT_Z1 = WELL.z1 - 0.15;      // 平台北缘（贴北墙）
  const stepGeos = [[], []];
  const railGeos = [[], []];
  // 生成一层双跑：从 y0 升到 y1，归入第 fi 组（0=1→2楼, 1=2→3楼）
  const buildDoubleRun = (fi, y0, y1) => {
    const sh = (y1 - y0) / (STEPS_LOW + STEPS_HIGH);
    const platTop = y0 + STEPS_LOW * sh; // 平台标高（≈ 层高一半）
    // 下跑（贴西壁，沿 +z 北向上升，从井口南缘到平台）
    for (let i = 0; i < STEPS_LOW; i++) {
      const g = box(BW - 0.02, sh * (i + 1), TREAD - 0.02);
      g.translate(RUN_LOW_X, y0 + (sh * (i + 1)) / 2, WELL.z0 + TREAD * (i + 0.5));
      stepGeos[fi].push(g);
    }
    // 平台（贯通井宽，落在下跑顶端，作为上跑起步）
    const plat = box(5.9 - 0.3, 0.2, PLAT_Z1 - PLAT_Z0);
    plat.translate((0.3 + 5.9) / 2, platTop - 0.1, (PLAT_Z0 + PLAT_Z1) / 2);
    stepGeos[fi].push(plat);
    // 上跑（贴东壁，沿 -z 南向上升，从平台到上一层）
    for (let j = 0; j < STEPS_HIGH; j++) {
      const g = box(BW - 0.02, sh * (j + 1), TREAD - 0.02);
      g.translate(RUN_HIGH_X, platTop + (sh * (j + 1)) / 2, PLAT_Z1 - TREAD * (j + 0.5));
      stepGeos[fi].push(g);
    }
    // 扶手：下跑沿 x=0.3 与 x=1.9；上跑沿 x=4.3 与 x=5.9（斜扶手杆 + 立柱）
    const railRun = (xEdge, zFrom, zTo, yBase, riseH) => {
      const ang = Math.atan2(riseH, zTo - zFrom);
      const len = Math.hypot(zTo - zFrom, riseH);
      const g = box(0.06, 0.07, len);
      g.rotateX(ang);
      g.translate(xEdge, yBase + riseH / 2 + 0.95, (zFrom + zTo) / 2);
      railGeos[fi].push(g);
      for (const t of [0.04, 0.5, 0.96]) {
        const p = box(0.06, 1, 0.06);
        p.translate(xEdge, yBase + riseH * t + 0.5, zFrom + (zTo - zFrom) * t);
        railGeos[fi].push(p);
      }
    };
    railRun(0.3, WELL.z0, PLAT_Z0, y0, platTop - y0);                      // 下跑西缘
    railRun(RUN_LOW_X + BW / 2, WELL.z0, PLAT_Z0, y0, platTop - y0);       // 下跑东缘 x1.9
    railRun(4.3, PLAT_Z1, PLAT_Z1 - STEPS_HIGH * TREAD, platTop, y1 - platTop);  // 上跑西缘
    railRun(5.9, PLAT_Z1, PLAT_Z1 - STEPS_HIGH * TREAD, platTop, y1 - platTop);  // 上跑东缘
    // 平台西缘护栏（防止从平台西侧跌入井道）
    const pg = box(0.07, 1, PLAT_Z1 - PLAT_Z0);
    pg.translate(1.9, platTop + 0.5, (PLAT_Z0 + PLAT_Z1) / 2);
    railGeos[fi].push(pg);
  };
  buildDoubleRun(0, FLOOR_TOP[0], FLOOR_TOP[1]); // 1→2 楼 → 归二楼组
  buildDoubleRun(1, FLOOR_TOP[1], FLOOR_TOP[2]); // 2→3 楼 → 归三楼组

  // 井口防护栏杆：东边整段 + 南边（x4.0~6.2 留作上跑到达口，不设栏）
  const wellRails = [[], []];
  const railSeg = (a0, a1, az, bz, ft, arr) => {
    const len = Math.hypot(a1 - a0, bz - az);
    const horiz = Math.abs(a1 - a0) >= Math.abs(bz - az);
    for (const h of [1.0, 0.55]) {
      const g = horiz ? box(len, 0.07, 0.07) : box(0.07, 0.07, len);
      g.translate((a0 + a1) / 2, ft + h, (az + bz) / 2);
      arr.push(g);
    }
    const n = Math.max(1, Math.round(len / 0.9));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const p = box(0.07, 1, 0.07);
      p.translate(a0 + (a1 - a0) * t, ft + 0.5, az + (bz - az) * t);
      arr.push(p);
    }
  };
  [FLOOR_TOP[1], FLOOR_TOP[2]].forEach((ft, fi) => {
    railSeg(WELL.x1, WELL.x1, WELL.z0, WELL.z1, ft, wellRails[fi]); // 东边 z12→16
    railSeg(WELL.x0, 4.0, WELL.z0, WELL.z0, ft, wellRails[fi]);     // 南边 x0→4.0
  });

  // 分段合批并按层归组
  [floor2, floor3].forEach((target, fi) => {
    const sm = new THREE.Mesh(mergeGeometries(stepGeos[fi]), mat(0xbfae8f, 0.85));
    sm.castShadow = true;
    sm.receiveShadow = true;
    target.add(sm);
    const rm = new THREE.Mesh(mergeGeometries([...railGeos[fi], ...wellRails[fi]]), mat(0x6a5a45, 0.5, 0.25));
    rm.castShadow = true;
    target.add(rm);
  });

  // 各层家具：早期简易 box 家具已移除，改由以下两部分提供 ——
  //   真实模型家具 → models3d.js（Poly Haven CC0 glTF，异步加载）
  //   程序化补充件 → furnish.js（落地灯/地毯/厨房/卫浴等无对应真实模型的件）

  // ── 客厅三人布艺沙发（程序化组合件，放客厅中部靠东、面朝南大门） ──
  (() => {
    const GY = FLOOR_TOP[0]; // 一层地面顶面
    const cx = 14.5, cz = 6.0; // 客厅中部靠东（南移拉近电视，视距 6m→4m）
    const sofaMat = (c, roughness = 0.92) =>
      new THREE.MeshStandardMaterial({ color: c, roughness, emissive: new THREE.Color(c).multiplyScalar(0.3) });
    const FABRIC = 0xbfae96;   // 暖米灰布艺（底座/靠背/扶手）
    const CUSHION = 0xd6c6aa;  // 浅米坐垫
    const PILLOW = 0x8b7d6b;   // 略深靠垫

    const W = 2.2, D = 0.92, armW = 0.18;
    const sx = W / 2 - armW;         // 座位箱半宽（两扶手之间的内宽）
    const legH = 0.13;               // 木腿高
    const seatBoxH = 0.24;           // 底座厚
    const bot = GY + legH;           // 底座下沿
    const seatTop = bot + seatBoxH;  // 底座顶（坐垫底）
    const cushionH = 0.12;           // 坐垫厚

    // 4 条木腿
    for (const [lx, lz] of [
      [cx - sx + 0.1, cz - D / 2 + 0.1],
      [cx + sx - 0.1, cz - D / 2 + 0.1],
      [cx - sx + 0.1, cz + D / 2 - 0.1],
      [cx + sx - 0.1, cz + D / 2 - 0.1],
    ]) {
      addBox(0.08, legH, 0.08, lx, GY + legH / 2, lz, COLORS.wood, { noCollider: true, material: woodMat }, floor1);
    }

    // 底座（座位箱）
    addBox(2 * sx, seatBoxH, D, cx, bot + seatBoxH / 2, cz, FABRIC, { material: sofaMat(FABRIC) }, floor1);

    // 靠背（北侧 +z），贴底座后缘
    const backT = 0.16, backH = 0.55;
    addBox(2 * sx, backH, backT, cx, seatTop + backH / 2, cz + D / 2 - backT / 2, FABRIC, { material: sofaMat(FABRIC) }, floor1);

    // 两扶手（左右），贴底座两侧
    const armH = 0.26;
    for (const s of [-1, 1]) {
      addBox(armW, armH, D, cx + s * (W / 2 - armW / 2), seatTop + armH / 2, cz, FABRIC, { material: sofaMat(FABRIC) }, floor1);
    }

    // 3 段坐垫（铺满座位区）
    const padSpan = 2 * sx - 0.04;
    const padW = padSpan / 3;
    for (let i = 0; i < 3; i++) {
      addBox(padW - 0.02, cushionH, D - 0.08, cx - padSpan / 2 + padW * (i + 0.5), seatTop + cushionH / 2, cz, CUSHION, { noCollider: true, material: sofaMat(CUSHION) }, floor1);
    }

    // 2 个靠垫（贴靠背前侧，斜靠观感）
    const pillowH = 0.46;
    for (const px of [cx - 0.55, cx + 0.55]) {
      addBox(0.88, pillowH, 0.16, px, seatTop + cushionH + pillowH / 2 - 0.04, cz + D / 2 - backT - 0.08, PILLOW, { noCollider: true, material: sofaMat(PILLOW) }, floor1);
    }
  })();

  // ── 按 design.md 布置室内家具（1/2/3 层）与庭院 ──
  furnishInterior({ addBox, FLOOR_TOP, floorOf });
  buildGarden({ addBox, root, W, D });

  // ── 真实模型家具（Poly Haven glTF，统一在 models3d.js 定义清单并异步加载） ──
  loadModels({ floorOf, root, FLOOR_TOP, isFloorMode });

  return {
    root,
    colliders,
    stairRamps: [],
    floors: { floor1, floor2, floor3, roof: roofG },
    walls: wallMesh,
    windows: windowMesh,
  };
}
