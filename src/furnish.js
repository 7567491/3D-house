import * as THREE from 'three';

// 室内「程序化补充件」：Poly Haven 没有对应真实模型的家具/装置，
// 用 box 组合补齐（托斯卡纳暖木 + 亚麻风格）。有真实模型的家具统一在 models3d.js 加载。
// 摆放坐标遵循 design.md；y 一律从「该层楼面标高」起算。
export function furnishInterior(ctx) {
  const { addBox, FLOOR_TOP, floorOf } = ctx;

  const C = {
    wood: 0x8a6a4a, woodDark: 0x5f4026, woodLight: 0xb08a5e,
    fabric: 0xd6c6aa, fabric2: 0xbfae96, green: 0x93a086,
    white: 0xe9e2d4, brass: 0xc9a227, metal: 0x9a9c9c, gray: 0x8a8f8a,
  };
  const mat = (c, r = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: 0.05 });
  const fabricMat = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.95, metalness: 0, emissive: new THREE.Color(c).multiplyScalar(0.3) });
  const box = (w, h, d, x, y, z, c, target, opts = {}) =>
    addBox(w, h, d, x, y, z, c, { noCollider: true, material: typeof c === 'number' ? mat(c) : c, ...opts }, target);
  const grp = (parent) => { const g = new THREE.Group(); parent.add(g); return g; };

  // 落地灯（底座 + 灯杆 + 灯罩）
  function floorLamp(x, z, target) {
    const g = grp(target);
    box(0.3, 0.03, 0.3, x, 0.015, z, mat(C.metal, 0.5), g);
    box(0.04, 1.5, 0.04, x, 0.75, z, mat(C.metal, 0.5), g);
    box(0.4, 0.3, 0.4, x, 1.6, z, mat(C.fabric, 0.9), g);
    return g;
  }
  // 简易小桌（桌面 + 4 腿）
  function table(x, z, w, d, h, target, c = C.wood) {
    const g = grp(target);
    box(w, 0.06, d, x, h - 0.03, z, c, g);
    for (const [dx, dz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]])
      box(0.07, h - 0.06, 0.07, x + dx * (w / 2 - 0.09), (h - 0.06) / 2, z + dz * (d / 2 - 0.09), C.woodDark, g);
    return g;
  }

  // ════════ 一层 ════════
  const g1 = grp(floorOf(0)); g1.position.y = FLOOR_TOP[0];

  // 客厅（真实沙发/茶几/电视柜由 models3d 提供，此处补落地灯/边几/地毯，随沙发南移对齐）
  floorLamp(16.5, 7.5, g1);
  box(0.4, 0.45, 0.4, 16.3, 0.22, 6.8, mat(C.wood), g1);           // 边几
  box(2.4, 0.02, 3.0, 14.5, 0.011, 4.8, fabricMat(0xb8ac96), g1); // 地毯

  // 厨房（西南角 L 型橱柜；灶台由 models3d 的 electric_stove 提供）
  // 地柜缩短至 z≤12，避开西北楼梯井（井口 x0~6.2、z12~16，踏步从此起）
  const k1 = grp(g1);
  box(0.6, 0.9, 4, 0.6, 0.45, 10, mat(C.white), k1);               // 西墙地柜（z8~12）
  box(0.62, 0.04, 4.02, 0.6, 0.92, 10, mat(0xd8d2c4, 0.6), k1);   // 台面
  box(0.5, 0.7, 4, 0.62, 2.4, 10, mat(C.woodLight), k1);           // 西墙吊柜
  box(0.5, 0.04, 0.8, 0.62, 0.9, 9, mat(0xbfc4c4, 0.4), k1);       // 水槽
  box(0.9, 1.9, 0.7, 1.8, 0.95, 11.4, mat(0xd8d8d8, 0.4), g1);     // 冰箱（南移至厨房区，避开楼梯井）
  box(0.7, 1.5, 0.4, 3.5, 0.75, 11.6, mat(C.wood), g1);            // 小家电柜（南移避开楼梯井）

  // 门厅补充（玄关柜/穿衣镜由 models3d 提供）
  box(0.9, 0.4, 0.4, 8.0, 0.2, 1.0, fabricMat(C.fabric), g1);      // 换鞋凳
  box(0.8, 0.05, 0.05, 7.6, 1.6, 1.8, mat(C.brass, 0.4), g1);      // 挂钩排

  // 一层客卫（西南角 x0.6~2.6、z0.6~2.2，避开西窗 z≥2.25；东墙南端留门洞）
  box(0.12, 2.4, 1.2, 2.6, 1.2, 1.6, mat(C.fabric2), g1);          // 东墙 z1.0~2.2（门洞 z0.6~1.0）
  box(2.0, 2.4, 0.12, 1.6, 1.2, 2.2, mat(C.fabric2), g1);          // 北墙 x0.6~2.6
  box(0.45, 0.4, 0.6, 1.0, 0.4, 1.7, mat(C.white), g1);            // 马桶
  box(0.5, 0.8, 0.4, 2.1, 0.4, 0.9, mat(C.white), g1);             // 洗手台

  // ════════ 二层 ════════
  const g2 = grp(floorOf(1)); g2.position.y = FLOOR_TOP[1];

  // 主卧补充（床/床头柜/大衣柜由 models3d 提供）
  table(12.1, 3.0, 1.0, 0.45, 0.72, g2, C.wood);                   // 梳妆台（避开南窗）
  box(0.5, 0.5, 0.06, 12.1, 1.3, 3.1, mat(0xcfe0ea, 0.1), g2);    // 梳妆镜
  box(1.5, 0.4, 0.45, 15, 0.2, 3.8, fabricMat(C.fabric2), g2);    // 床尾凳

  // 书房补充（书桌/椅/书柜由 models3d 提供）
  floorLamp(11, 6, g2);

  // 卫浴（西北角，Poly Haven 无卫浴模型，全部程序化；全部置于楼梯井(z>12)之外）
  box(1.0, 0.8, 0.5, 1.0, 0.4, 10, mat(C.white), g2);              // 洗手台
  box(0.8, 0.6, 0.04, 1.0, 1.4, 10.2, mat(0xcfe0ea, 0.1), g2);    // 镜
  box(0.45, 0.45, 0.6, 3.5, 0.4, 9.5, mat(C.white), g2);           // 马桶（避开西窗 z=8）
  box(0.05, 1.9, 1.0, 4.5, 0.95, 11, mat(0xbcd9ef, 0.1), g2);     // 淋浴玻璃
  box(0.5, 1.2, 0.4, 2.0, 0.6, 11.5, mat(C.woodLight), g2);        // 置物柜（移出楼梯井）
  // 卫浴隔墙（西侧 x1~6、z8~12 围合；东墙 x6、南墙 z8，南墙东侧留门洞 x5~6）
  box(0.12, 2.4, 4, 6.0, 1.2, 10, mat(C.fabric2), g2);             // 东墙 z8~12
  box(4, 2.4, 0.12, 3.0, 1.2, 8.0, mat(C.fabric2), g2);            // 南墙 x1~5（门洞 x5~6）

  // ════════ 三层 ════════
  const g3 = grp(floorOf(2)); g3.position.y = FLOOR_TOP[2];

  // 儿童房补充（床/书桌由 models3d 提供）
  box(1.0, 0.9, 0.4, 13.5, 0.45, 4, mat(C.fabric2), g3);           // 玩具收纳柜
  box(1.5, 0.02, 2.0, 15.5, 0.011, 6.8, fabricMat(0xc8b890), g3); // 爬行垫（避开床底）

  // 娱乐室补充（懒人沙发由 models3d 提供）
  box(2.4, 1.4, 0.08, 8, 1.6, 15.6, mat(0xf0f0f0, 0.7), g3);      // 投影幕布（贴北墙）
  box(0.5, 0.7, 0.5, 9, 0.35, 7.5, mat(C.wood), g3);               // 边几/零食柜（两懒人沙发之间）
  box(0.9, 1.0, 0.4, 11, 0.5, 4, mat(C.gray, 0.7), g3);            // 健身器材

  // 客房/储藏补充（沙发床/置物架由 models3d 提供）
  box(0.5, 0.4, 0.4, 14.2, 0.2, 15, fabricMat(C.fabric), g3);      // 收纳箱
  box(0.5, 0.4, 0.4, 14.9, 0.2, 15, fabricMat(C.fabric2), g3);

  // 三层卫浴（与二层上下对齐，便于排水立管贯通；西侧 x1~6、z8~12）
  box(0.12, 2.4, 4, 6.0, 1.2, 10, mat(C.fabric2), g3);             // 东墙 z8~12
  box(4, 2.4, 0.12, 3.0, 1.2, 8.0, mat(C.fabric2), g3);            // 南墙 x1~5（门洞 x5~6）
  box(0.45, 0.45, 0.6, 3.5, 0.4, 9.5, mat(C.white), g3);           // 马桶
  box(1.0, 0.8, 0.5, 1.0, 0.4, 10, mat(C.white), g3);              // 洗手台
  box(0.8, 0.6, 0.04, 1.0, 1.4, 10.2, mat(0xcfe0ea, 0.1), g3);    // 镜

  return {};
}
