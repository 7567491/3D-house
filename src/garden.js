import * as THREE from 'three';

// 庭院元素（程序化生成）：车道/车位/车/花坛/绿篱/乔木/围栏/大门/泳池/户外设施。
// 坐标：南 z<0（门外），北 z>16（后院），西 x<0，东 x>20。
export function buildGarden(ctx) {
  const { addBox, root, W, D } = ctx;

  const C = {
    wood: 0x8a6a4a, woodDark: 0x5f4026, stone: 0xa2947d, stoneDark: 0x8a7a66,
    path: 0xbfb2a0, leaf: 0x5a7a4a, leafDark: 0x4a6a3a, leaf2: 0x6d8a52,
    trunk: 0x6a4a2f, water: 0x5aa8c8, waterDeep: 0x3a88a8, white: 0xe9e2d4,
    brass: 0xc9a227, metal: 0x7a7d80, carBody: 0x5a6a7a, carGlass: 0x2a3a44, tire: 0x2a2a2a,
  };
  const mat = (c, r = 0.9) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: 0.03 });
  const box = (w, h, d, x, y, z, c, opts = {}) =>
    addBox(w, h, d, x, y, z, c, { noCollider: true, material: mat(c, opts.r ?? 0.9), ...opts }, root);
  const grp = (parent) => { const g = new THREE.Group(); parent.add(g); return g; };

  // ── 绿篱（矮灌木带） ─────────────────────
  function hedge(x0, z0, x1, z1) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const horiz = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    box(horiz ? len : 0.5, 1.0, horiz ? 0.5 : len, cx, 0.5, cz, C.leafDark, { r: 0.95 });
  }
  // 围栏段（栏杆 + 立柱）
  function fence(x0, z0, x1, z1) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const horiz = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    const n = Math.max(1, Math.round(len / 2));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      box(0.1, 1.1, 0.1, x0 + (x1 - x0) * t, 0.55, z0 + (z1 - z0) * t, C.woodDark);
    }
    box(horiz ? len : 0.06, 0.08, horiz ? 0.06 : len, cx, 0.95, cz, C.wood);
    box(horiz ? len : 0.06, 0.08, horiz ? 0.06 : len, cx, 0.5, cz, C.wood);
  }
  // 遮阳伞
  function umbrella(x, z) {
    const g = grp(root);
    g.position.set(x, 0, z);
    box(0.08, 2.4, 0.08, 0, 1.2, 0, C.metal, { r: 0.5 });
    box(2.6, 0.12, 2.6, 0, 2.45, 0, mat(0xe0d8c0, 0.85));
    box(1.6, 0.12, 1.6, 0, 2.6, 0, mat(0xe0d8c0, 0.85));
    return g;
  }
  // 户外躺椅
  function lounger(x, z, rotY) {
    const g = grp(root);
    g.position.set(x, 0, z);
    g.rotation.y = rotY;
    box(0.7, 0.12, 1.7, 0, 0.3, 0, C.wood, { r: 0.8 });
    box(0.7, 0.7, 0.12, 0, 0.55, -0.8, C.wood, { r: 0.8 });
    box(0.66, 0.06, 1.6, 0, 0.38, 0, mat(0xd8cbb0, 0.9));
    return g;
  }

  // ════════ 1. 入户车道与停车 ════════
  // 入户路（大门 x=10 向南延伸）
  box(3.0, 0.16, 14, 10, 0.02, -7, C.path);
  // 弧形车道（南侧 z≈-10 ~ -14 横带）
  box(26, 0.16, 5, 10, 0.01, -12, mat(0x9a948a, 1));
  // 车道南端延伸穿过围栏大门（z=-14 → -18），供车辆进出
  box(26, 0.16, 4, 10, 0.01, -16, mat(0x9a948a, 1));
  // 停车位 ×2（东南侧）
  for (const px of [16, 19]) {
    box(2.5, 0.17, 5, px, 0.02, -11, mat(0x8a857c, 1));
  }
  // （家用轿车由 models3d 的 Kenney sedan.glb 提供）

  // ════════ 2. 绿化与花丛 ════════
  // （乔木/小树/棕榈/灌木/草/花坛箱/庭院灯/轿车：统一由 models3d 的真实模型提供，
  //   Kenney CC0 低模单文件 .glb，8~32KB/个）
  // 建筑四周绿篱（留门口）
  hedge(0.5, -1.2, 8, -1.2);      // 南墙西段
  hedge(12, -1.2, 19.5, -1.2);    // 南墙东段
  hedge(-1.2, 1, -1.2, 15);       // 西墙
  hedge(21.2, 1, 21.2, 15);       // 东墙

  // ════════ 3. 围栏与大门 ════════
  // 前院围栏（z=-14 一线，留门口 x=10 缺口）
  fence(0, -14, 8.2, -14);
  fence(11.8, -14, 20, -14);
  // 庭院大门（对开铁艺，正对入户路；两扇加宽至 1.75m，几乎关拢）
  const gate = grp(root);
  box(0.08, 1.2, 1.75, 9.075, 0.6, -14, C.metal, { r: 0.4 });
  box(0.08, 1.2, 1.75, 10.925, 0.6, -14, C.metal, { r: 0.4 });
  // （门柱/庭院灯由 models3d 的 street_lamp 提供）
  // 信箱（挂门柱外侧，邮递员可及）
  box(0.4, 0.3, 0.3, 11.8, 1.1, -14.2, C.metal, { r: 0.4 });
  box(0.08, 1.0, 0.08, 11.8, 0.5, -14.2, C.woodDark);

  // ════════ 4. 后院泳池与休闲区 ════════
  // 泳池（8×4m，浅蓝水面 + 深色池体）
  box(8.4, 0.5, 4.4, 10, 0.25, 20, C.stone);              // 池沿
  box(8, 0.45, 4, 10, 0.28, 20, mat(C.waterDeep, 0.6));   // 池体
  box(8, 0.06, 4, 10, 0.5, 20, mat(C.water, 0.1));        // 水面
  // 池边平台
  box(12, 0.18, 8, 10, 0.09, 20, mat(0xcbb89a, 0.9));
  // 躺椅 + 遮阳伞（移出泳池，置于池北平台）
  lounger(6, 23, 0);
  lounger(10, 23, 0);
  lounger(14, 23, 0);
  umbrella(8, 23);
  // 户外淋浴（池西平台）
  box(0.1, 2.2, 0.1, 4.2, 1.1, 22, C.metal, { r: 0.4 });
  box(0.3, 0.15, 0.3, 4.2, 2.2, 22, C.metal, { r: 0.4 });
  // （泳池边盆栽由 models3d 的 potted_plant 提供）

  // ════════ 5. 侧院其他 ════════
  // 烧烤台（西侧院，移出室内）
  box(1.2, 0.9, 0.6, -2.5, 0.45, 10, C.stoneDark);
  box(1.2, 0.15, 0.6, -2.5, 0.95, 10, mat(0x3a3a3a, 0.5));
  // 户外桌椅 + 遮阳伞（东侧院，移出室内）
  table5(22.5, 12);
  umbrella(22.5, 12);
  // 工具房（西北后园，移出室内）
  box(2.2, 2.2, 2.0, -2.5, 1.1, 18, C.woodDark);
  box(2.4, 0.3, 2.2, -2.5, 2.35, 18, C.stone);
  box(0.7, 1.7, 0.06, -2.5, 0.85, 17.0, C.wood, { r: 0.85 });
  // 菜园/花圃（西北后园）
  for (let i = 0; i < 3; i++) {
    box(0.8, 0.3, 2.5, 1 + i * 1.1, 0.15, 19, mat(0x6a5a42, 1));
    for (let j = 0; j < 4; j++) box(0.3, 0.25, 0.3, 1 + i * 1.1, 0.4, 18 + j * 0.7, mat(C.leaf2, 0.95));
  }

  function table5(x, z) {
    box(1.2, 0.06, 1.2, x, 0.72, z, C.wood);
    box(0.08, 0.72, 0.08, x, 0.36, z, C.metal, { r: 0.5 });
    for (const [dx, dz] of [[-0.8, 0], [0.8, 0], [0, -0.8], [0, 0.8]]) {
      box(0.45, 0.05, 0.45, x + dx, 0.45, z + dz, C.wood);
      box(0.05, 0.45, 0.05, x + dx, 0.22, z + dz, C.metal, { r: 0.5 });
    }
  }

  return {};
}
