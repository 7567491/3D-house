import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

// 统一的真实模型清单（Poly Haven CC0 glTF），按层归组加载放置。
// 每项：name=资产名，floor=所在层（0/1/2 室内，'garden' 庭院），pos=[x,z] 目标中心，
//       size=[w,h,d] 目标占位尺寸（统一缩放不超过），rotY=朝向，yOff=底部相对楼面抬升。
const M = Math.PI / 2, PI = Math.PI;
const DEFS = [
  // ════ 一层（楼面 y=0.18） ════
  // 客厅
  { name: 'ArmChair_01', floor: 0, pos: [11.5, 6.5], size: [0.95, 1.0, 0.95], rotY: -0.7 }, // 单人沙发椅（斜对茶几围合）
  { name: 'CoffeeTable_01', floor: 0, pos: [14.5, 4.6], size: [1.1, 0.5, 0.7] }, // 茶几（对正沙发）
  { name: 'modern_wooden_cabinet', floor: 0, pos: [14.5, 2.0], size: [1.8, 0.6, 0.5], rotY: PI }, // 电视柜
  { name: 'Television_01', floor: 0, pos: [14.5, 2.0], size: [1.3, 0.8, 0.15], yOff: 0.62, rotY: PI }, // 电视（放柜上，底缘略高于柜面）
  // 餐厅
  { name: 'dining_table', floor: 0, pos: [7, 5], size: [1.8, 0.8, 0.95] }, // 餐桌
  { name: 'dining_chair_02', floor: 0, pos: [6, 4.2], size: [0.45, 0.95, 0.5], rotY: 0 }, // 餐椅
  { name: 'dining_chair_02', floor: 0, pos: [6.9, 4.2], size: [0.45, 0.95, 0.5], rotY: 0 },
  { name: 'dining_chair_02', floor: 0, pos: [7.8, 4.2], size: [0.45, 0.95, 0.5], rotY: 0 },
  { name: 'dining_chair_02', floor: 0, pos: [6, 5.8], size: [0.45, 0.95, 0.5], rotY: PI },
  { name: 'dining_chair_02', floor: 0, pos: [6.9, 5.8], size: [0.45, 0.95, 0.5], rotY: PI },
  { name: 'dining_chair_02', floor: 0, pos: [7.8, 5.8], size: [0.45, 0.95, 0.5], rotY: PI },
  { name: 'painted_wooden_cabinet', floor: 0, pos: [0.55, 5.5], size: [1.6, 1.6, 0.55], rotY: M }, // 餐边柜（贴西墙）
  { name: 'Chandelier_01', floor: 0, pos: [7, 5], size: [0.8, 1.0, 0.8], yOff: 1.6 }, // 餐厅吊灯（悬于餐桌上方 ~0.8m）
  // 门厅
  { name: 'modern_wooden_cabinet', floor: 0, pos: [12.1, 1.0], size: [1.2, 1.3, 0.5], rotY: M }, // 玄关柜
  { name: 'ornate_mirror_01', floor: 0, pos: [12.1, 2.3], size: [0.7, 1.6, 0.12], rotY: M }, // 穿衣镜
  // 厨房（灶台，西墙，南移至楼梯井外）
  { name: 'electric_stove', floor: 0, pos: [0.7, 10], size: [0.65, 0.95, 0.65], rotY: M }, // 灶台

  // ════ 二层（楼面 y=3.6） ════
  // 主卧
  { name: 'GothicBed_01', floor: 1, pos: [15, 6], size: [2.0, 1.4, 2.2], rotY: PI }, // 双人床（床头靠北）
  { name: 'ClassicNightstand_01', floor: 1, pos: [13.2, 6.9], size: [0.55, 0.6, 0.45] }, // 床头柜（贴床头）
  { name: 'ClassicNightstand_01', floor: 1, pos: [16.8, 6.9], size: [0.55, 0.6, 0.45] },
  { name: 'painted_wooden_cabinet_02', floor: 1, pos: [19.45, 6], size: [1.8, 2.3, 0.6], rotY: -M }, // 大衣柜（贴东墙）
  // 次卧
  { name: 'old_bed_frame', floor: 1, pos: [15, 14.6], size: [1.6, 0.9, 2.1], rotY: 0 }, // 床（床头靠北墙，避开北窗 x13/17）
  { name: 'ClassicNightstand_01', floor: 1, pos: [13.9, 15.0], size: [0.55, 0.6, 0.45] }, // 床头柜（贴床头）
  { name: 'painted_wooden_cabinet_02', floor: 1, pos: [19.45, 9.5], size: [1.4, 2.0, 0.55], rotY: -M }, // 小衣柜（贴东墙，避东窗 z8/13）
  // 书房
  { name: 'SchoolDesk_01', floor: 1, pos: [9.5, 4.5], size: [1.6, 0.8, 0.7], rotY: 0 }, // 大书桌
  { name: 'SchoolChair_01', floor: 1, pos: [9.5, 5.5], size: [0.45, 0.9, 0.5], rotY: PI },
  { name: 'Shelf_01', floor: 1, pos: [0.55, 6.5], size: [2.4, 2.2, 0.4], rotY: M }, // 整面书柜（贴西墙）

  // ════ 三层（楼面 y=7.1） ════
  { name: 'old_bed_frame', floor: 2, pos: [18.9, 5.5], size: [1.3, 0.9, 1.9], rotY: -M }, // 儿童床（床头靠东墙，避东窗 z3/8）
  { name: 'SchoolDesk_01', floor: 2, pos: [14, 3.2], size: [0.9, 0.75, 0.5], rotY: 0 }, // 小书桌
  { name: 'mid_century_lounge_chair', floor: 2, pos: [8, 7], size: [0.9, 0.85, 0.9], rotY: 0.4 }, // 懒人沙发
  { name: 'mid_century_lounge_chair', floor: 2, pos: [10, 8], size: [0.9, 0.85, 0.9], rotY: -0.4 }, // 懒人沙发 2
  { name: 'sofa_02', floor: 2, pos: [16, 13], size: [1.8, 0.95, 0.95], rotY: PI }, // 客房沙发床
  { name: 'Shelf_01', floor: 2, pos: [14.5, 15.65], size: [1.6, 1.8, 0.4], rotY: PI }, // 客房置物架（贴北墙避窗）

  // ════ 庭院（地面 y=0） ════
  // 树/灌木/车：Kenney CC0 低模（单文件 .glb 自带贴图，8~32KB/个）
  //   Poly Haven 的树模型 .bin 达数百 MB，不适合 web 加载，故改用 Kenney
  // —— 乔木（前院 6 + 后院 3 + 侧院 2，品种多样）——
  { name: 'tree_oak', path: 'models/kenney/tree_oak.glb', floor: 'garden', pos: [2, -5], size: [4.5, 8, 4.5] },
  { name: 'tree_pineTallA_detailed', path: 'models/kenney/tree_pineTallA_detailed.glb', floor: 'garden', pos: [18, -5], size: [4, 9, 4] },
  { name: 'tree_fat', path: 'models/kenney/tree_fat.glb', floor: 'garden', pos: [0.5, -9], size: [4.2, 7, 4.2] },
  { name: 'tree_tall', path: 'models/kenney/tree_tall.glb', floor: 'garden', pos: [19.5, -9], size: [3.5, 9, 3.5] },
  { name: 'tree_thin', path: 'models/kenney/tree_thin.glb', floor: 'garden', pos: [4, -16], size: [3, 8, 3] },
  { name: 'tree_default', path: 'models/kenney/tree_default.glb', floor: 'garden', pos: [16, -16], size: [4, 7, 4] },
  { name: 'tree_detailed', path: 'models/kenney/tree_detailed.glb', floor: 'garden', pos: [2, 19], size: [5, 9, 5] },
  { name: 'tree_oak', path: 'models/kenney/tree_oak.glb', floor: 'garden', pos: [18, 19], size: [4.5, 8, 4.5] },
  { name: 'tree_tall', path: 'models/kenney/tree_tall.glb', floor: 'garden', pos: [11, 25], size: [3.5, 9, 3.5] },
  { name: 'tree_simple', path: 'models/kenney/tree_simple.glb', floor: 'garden', pos: [-3, 8], size: [2.6, 5, 2.6] },
  { name: 'tree_cone', path: 'models/kenney/tree_cone.glb', floor: 'garden', pos: [22, 8], size: [2.6, 5, 2.6] },
  // —— 泳池边棕榈 ×4 ——
  { name: 'tree_palm', path: 'models/kenney/tree_palm.glb', floor: 'garden', pos: [5.8, 17.5], size: [2.4, 5, 2.4] },
  { name: 'tree_palmDetailedTall', path: 'models/kenney/tree_palmDetailedTall.glb', floor: 'garden', pos: [14.2, 17.5], size: [2.6, 5.5, 2.6] },
  { name: 'tree_palm', path: 'models/kenney/tree_palm.glb', floor: 'garden', pos: [5.8, 22.5], size: [2.4, 5, 2.4] },
  { name: 'tree_palmDetailedTall', path: 'models/kenney/tree_palmDetailedTall.glb', floor: 'garden', pos: [14.2, 22.5], size: [2.6, 5.5, 2.6] },
  // —— 沿入户路两侧花丛（红/黄/紫交错）——
  ...[
    [8.0, -2.5], [11.6, -2.5], [8.2, -4.5], [11.8, -4.5],
    [8.0, -6.5], [11.6, -6.5], [8.2, -8.5], [11.8, -8.5],
  ].map(([x, z], i) => {
    const f = ['flower_redA', 'flower_yellowA', 'flower_purpleA'][i % 3];
    return { name: f, path: `models/kenney/${f}.glb`, floor: 'garden', pos: [x, z], size: [0.6, 0.6, 0.6] };
  }),
  // —— 灌木丛（移出室内，贴勒脚外 1m）——
  { name: 'plant_bushLarge', path: 'models/kenney/plant_bushLarge.glb', floor: 'garden', pos: [6.5, -2], size: [1.4, 1.4, 1.4] },
  { name: 'plant_bushLarge', path: 'models/kenney/plant_bushLarge.glb', floor: 'garden', pos: [13.5, -2], size: [1.4, 1.4, 1.4] },
  { name: 'plant_bush', path: 'models/kenney/plant_bush.glb', floor: 'garden', pos: [-1.2, 6], size: [1.2, 1.2, 1.2] },
  { name: 'plant_bushDetailed', path: 'models/kenney/plant_bushDetailed.glb', floor: 'garden', pos: [21.2, 6], size: [1.3, 1.3, 1.3] },
  { name: 'plant_bushSmall', path: 'models/kenney/plant_bushSmall.glb', floor: 'garden', pos: [-1.2, 14], size: [1.0, 1.0, 1.0] },
  { name: 'plant_bushSmall', path: 'models/kenney/plant_bushSmall.glb', floor: 'garden', pos: [21.2, 14], size: [1.0, 1.0, 1.0] },
  { name: 'plant_bushLarge', path: 'models/kenney/plant_bushLarge.glb', floor: 'garden', pos: [8, 25], size: [1.4, 1.4, 1.4] },
  { name: 'plant_bushLarge', path: 'models/kenney/plant_bushLarge.glb', floor: 'garden', pos: [14, 25], size: [1.4, 1.4, 1.4] },
  // —— 草丛 ——
  { name: 'grass_large', path: 'models/kenney/grass_large.glb', floor: 'garden', pos: [3, -7], size: [1.6, 1.6, 1.6] },
  { name: 'grass_large', path: 'models/kenney/grass_large.glb', floor: 'garden', pos: [17, -7], size: [1.6, 1.6, 1.6] },
  { name: 'grass', path: 'models/kenney/grass.glb', floor: 'garden', pos: [6, -9], size: [1.2, 1.2, 1.2] },
  { name: 'grass', path: 'models/kenney/grass.glb', floor: 'garden', pos: [14, -9], size: [1.2, 1.2, 1.2] },
  { name: 'grass_large', path: 'models/kenney/grass_large.glb', floor: 'garden', pos: [5, 20], size: [1.6, 1.6, 1.6] },
  { name: 'grass_large', path: 'models/kenney/grass_large.glb', floor: 'garden', pos: [15, 20], size: [1.6, 1.6, 1.6] },
  { name: 'grass_leafs', path: 'models/kenney/grass_leafs.glb', floor: 'garden', pos: [3, 23], size: [1.2, 1.2, 1.2] },
  // —— 景观石 ——
  { name: 'rock_largeA', path: 'models/kenney/rock_largeA.glb', floor: 'garden', pos: [4, -7], size: [1.6, 1.0, 1.6] },
  { name: 'rock_largeD', path: 'models/kenney/rock_largeD.glb', floor: 'garden', pos: [16, -7], size: [1.6, 1.0, 1.6] },
  { name: 'rock_smallA', path: 'models/kenney/rock_smallA.glb', floor: 'garden', pos: [7, -8], size: [0.7, 0.5, 0.7] },
  { name: 'rock_smallA', path: 'models/kenney/rock_smallA.glb', floor: 'garden', pos: [13, -8], size: [0.7, 0.5, 0.7] },
  { name: 'rock_smallFlatA', path: 'models/kenney/rock_smallFlatA.glb', floor: 'garden', pos: [-2, 14], size: [0.9, 0.4, 0.9] },
  { name: 'rock_tallA', path: 'models/kenney/rock_tallA.glb', floor: 'garden', pos: [1, 21], size: [1.0, 1.6, 1.0] },
  { name: 'rock_smallA', path: 'models/kenney/rock_smallA.glb', floor: 'garden', pos: [22, 20], size: [0.7, 0.5, 0.7] },
  // —— 蘑菇（角落点缀）——
  { name: 'mushroom_red', path: 'models/kenney/mushroom_red.glb', floor: 'garden', pos: [19, 21.5], size: [0.6, 0.6, 0.6] },
  { name: 'mushroom_red', path: 'models/kenney/mushroom_red.glb', floor: 'garden', pos: [2.5, 22.5], size: [0.6, 0.6, 0.6] },
  // —— 大门两侧花坛箱（前移至绿篱内侧，避免与绿篱带重叠）——
  { name: 'planter_box_01', floor: 'garden', pos: [6, -0.7], size: [2.0, 0.6, 0.9] },
  { name: 'planter_box_01', floor: 'garden', pos: [14, -0.7], size: [2.0, 0.6, 0.9] },
  // —— 庭院灯（门柱旁）——
  { name: 'street_lamp_01', floor: 'garden', pos: [8.2, -13.2], size: [0.4, 3.2, 0.4] },
  { name: 'street_lamp_01', floor: 'garden', pos: [11.8, -13.2], size: [0.4, 3.2, 0.4] },
  // —— 家用轿车（停入单个车位，车头朝南）——
  { name: 'sedan', path: 'models/kenney/sedan.glb', floor: 'garden', pos: [16, -11], size: [4.6, 1.6, 2.0], rotY: PI },
];

// 统一加载：GLTFLoader 加载每个模型，按 bounding box 缩放进目标尺寸、落地、按层归组。
export function loadModels(ctx) {
  const { floorOf, root, FLOOR_TOP, isFloorMode } = ctx;
  const loader = new GLTFLoader();
  let loaded = 0, failed = 0;
  const total = DEFS.length;

  for (const def of DEFS) {
    const target = def.floor === 'garden' ? root : floorOf(def.floor);
    const floorY = def.floor === 'garden' ? 0 : FLOOR_TOP[def.floor];
    const url = def.path || `models/furniture/${def.name}/${def.name}_1k.gltf`;
    loader.load(
      url,
      (gltf) => {
        const model = gltf.scene;
        // 树/棕榈/灌木/草/花/蘑菇：进入 1/2/3 楼层模式时隐藏（main.js 的 setFloor 控制）
        if (/^(tree_|plant_|grass|flower_|mushroom_)/.test(def.name)) {
          model.userData.hideOnFloor = true;
          if (isFloorMode && isFloorMode()) model.visible = false; // 加载时若已在楼层模式则直接隐藏
        }
        model.traverse((o) => {
          if (o.isMesh) {
            o.castShadow = true;
            o.receiveShadow = true;
          }
        });
        // 统一缩放：放进目标 box（保持比例，取三向最小缩放）
        const bbox = new THREE.Box3().setFromObject(model);
        const size = bbox.getSize(new THREE.Vector3());
        const scale = Math.min(def.size[0] / size.x, def.size[1] / size.y, def.size[2] / size.z);
        model.scale.setScalar(scale);
        // 落地：底部贴楼面/地面 + yOff，水平居中到 pos
        bbox.setFromObject(model);
        const center = bbox.getCenter(new THREE.Vector3());
        model.position.set(
          def.pos[0] - center.x,
          floorY - bbox.min.y + (def.yOff || 0),
          def.pos[1] - center.z
        );
        if (def.rotY) model.rotation.y = def.rotY;
        target.add(model);
        loaded++;
      },
      undefined,
      (err) => {
        failed++;
        console.error(`加载模型失败 ${def.name}:`, err);
      }
    );
  }

  return {
    get loaded() { return loaded; },
    get failed() { return failed; },
    total,
  };
}
