# 三层别墅 Web 展示（Three.js 自由飞行视角）

在网页中展示一栋完整外立面的三层别墅，支持鼠标与键盘完全自由地观察：拖拽/方向键转视角、
滚轮沿视线进退、WASD 自由飞行、EC 升降。**相机没有任何距离 / 俯仰限制**，打开即停在外部全景机位，
按 `W` 或点左下「进屋」即可径直飞进门厅。

## 运行

```bash
cd house
npm install
npm run dev
# 浏览器打开 Vite 输出的地址（默认 http://localhost:5173）
```

构建与预览：

```bash
npm run build     # 产物在 dist/（约 590KB，gzip ~150KB）
npm run preview
```

## 自动化测试

用系统 Chrome（headless + SwiftShader）跑端到端冒烟测试，无需额外下载浏览器：

```bash
npm test          # 起 Vite dev server → 无头渲染 → 断言 → 截图
```

校验项（13 条断言）：无 JS/控制台错误、canvas 有效、有实际绘制、初始机位在外部中景、
**相机没有任何距离/俯仰限制**、键盘旋转生效、滚轮可一路推进室内、`W` 是自由平移（锚点距离恒定）、
可直接飞到建筑内部、点「进屋」按钮自动走进门厅、`R` 复位、画面非纯色与亮度合理。
同时打印性能指标（mesh 数 / draw call / 三角形），并输出截图
`test/artifacts/smoke.png`（开场机位）、`interior.png`（一层楼梯井）、`entry.png`（门厅）。

- 依赖 `puppeteer-core`（用本机 Chrome，可用 `CHROME_PATH` 覆盖路径）。
- 端口默认 `5199`，可用 `TEST_PORT` 覆盖。

## 操作

| 操作 | 功能 |
| --- | --- |
| 鼠标拖拽 | 转视角（原地转头，锚点在相机前方 1m，不会绕别墅公转） |
| 滚轮 | 沿视线自由前进 / 后退（可一路推进室内，`zoomToCursor`） |
| `W` / `S` | 沿视线自由前进 / 后退（可**穿墙进屋**） |
| `A` / `D` | 左右平移 |
| `E` / `C` | 上升 / 下降 |
| `←` `→` | 左转 / 右转 |
| `↑` `↓` | 俯仰（抬高 / 压低视角） |
| `F` | 剖墙开关：面向屏幕的**当前层**外墙连同窗户**直接隐藏**（Sims 式 cutaway，原地切换不移动相机） |
| `1` / `2` / `3` / `0` 或顶部楼层按钮 | 楼层切换：显示到 1F / 2F / 3F（该层以下为实墙底座可见，该层以上 + 屋顶隐藏）/ `0` 恢复全景 |
| 左下「进屋」按钮 | 一键从大门走进门厅（再按一次回到开场机位） |
| `R` | 复位回开场机位 |
| `H` / 右下 `?` | 唤回操作提示 |

### 相机没有任何限制

`OrbitControls` 的 `minDistance = 0`、`maxDistance = Infinity`、`minPolarAngle = 0`、
`maxPolarAngle = π`，并且**每帧把目标点（视线锚点）重新贴到相机前方 1m**：
拖拽 = 原地转头，滚轮 / 键盘 = 自由平移，永远不会触发"半径约束"。
所以相机可以贴地飞、飞上屋顶、径直穿墙飞进室内，**不存在进不去的地方**。

### 楼层切换与剖墙（虚拟人生式视图）

- **楼层切换**：外墙 / 窗户 / 楼板 / 家具按层归入 `floor1` `floor2` `floor3` 与 `roof` 四个 `Group`；
  楼梯 / 栏杆按「通往上层」归组（1→2 楼的 U 形双跑 → 二楼组、2→3 楼的 U 形双跑 → 三楼组）。
  选第 `n` 层 = 显示 `1..n` 层
  （**下层作为实心底座可见**），隐藏 `n` 层以上与屋顶：`n=1` 只显示一楼（含楼梯、楼板在内的二、三楼
  **全部消失**）、`n=2` 显示一、二楼、`n=3` 显示一、二、三楼。勒脚、腰线等外部贯通结构始终显示。
- **剖墙（cutaway）**：外墙与窗户均按「层 × 面」各拆成 **12 个 mesh**。开启后每帧按相机方位判断
  （`z<0` 南、`z>16` 北、`x<0` 西、`x>20` 东），把**当前查看层**面向屏幕的那面墙**连同其窗户**
  `visible` 设为 `false`（**直接隐藏**，非半透明）；**下层墙体保持可见（实墙）**。显隐切换只改
  `visible`，无需重编译材质。

## 技术栈

- Three.js `0.186`（WebGL 渲染）
- `OrbitControls`（拖拽旋转 + 滚轮缩放 + 阻尼 + `zoomToCursor`）
- 天空：`Sky`（Preetham 大气散射）+ `PMREMGenerator` 生成 IBL 环境贴图
- 色调映射：`ACESFilmicToneMapping`
- Vite（开发服务器 / 打包）
- `puppeteer-core`（headless 端到端测试）

## 目录结构

```
house/
├── index.html          # 入口页面
├── design.md           # 装修设计方案（1/2/3 楼家具 + 风格 + 庭院布局）
├── package.json        # 依赖与脚本
├── vite.config.js
├── public/
│   └── models/
│       ├── Soldier.glb       # 巡逻小人模型（three.js 官方示例，自带 Idle/Walk/Run 动画）
│       ├── furniture/        # 室内真实家具（Poly Haven CC0 glTF 1k，24 件，40MB）
│       └── kenney/           # 庭院树/花/灌木/草/石/轿车（Kenney CC0 低模 .glb，34 件，944KB）
├── src/
│   ├── main.js         # 程序入口：相机控制（无限制自由飞行 + 键盘 + 一键进屋）
│   ├── scene.js        # 场景/相机/天空/光照/环境贴图
│   ├── villa.js        # 别墅外观与室内几何体构建（窗户/楼梯合批、敞开的双扇门）
│   ├── models3d.js     # 真实家具模型清单 + 统一加载（按层归组、缩放落地、遮挡隐藏）
│   ├── furnish.js      # 室内程序化补充件（无真实模型的：落地灯/地毯/厨房/卫浴等）
│   ├── garden.js       # 庭院（车道/车位/车/绿篱/乔木/围栏/泳池/户外设施）
│   ├── person.js       # 巡逻小人：加载 Soldier.glb + Walk 动画 + 沿闭合路径走动
│   └── style.css
├── test/
│   ├── smoke.mjs       # headless 冒烟测试
│   └── artifacts/      # 测试截图产物（smoke / interior / entry）
├── scripts/
│   ├── see.mjs         # 用视觉模型「看」截图（glm-5.3-flash 等）
│   └── capture-views.mjs  # 多机位截图到 /tmp/views
└── references/         # 本地参考仓库（见「本地参考仓库」章节，可整目录删除）
    ├── three.js/
    ├── camera-controls/
    ├── drei/
    └── react-three-rapier/
```

> 说明：`src/controls.js`、`src/physics.js`、`src/stairs.js` 为早期「第一人称 + Rapier 物理
> 游历」实现，当前 `main.js` 未接入，文件保留备用。

## 别墅外观

尺寸：`W=20`（东西）× `D=16`（南北），层高 `FLOOR_H=3.5`，共三层（墙高 10.5m），楼板厚 `TH=0.2`，
外墙厚 `WALL_T=0.3`。外观包含：

- 四面外墙 + 一楼基座分色 + 层间腰线
- 逐层排布的外窗（窗框 + 玻璃 + 十字窗棂）
- 南侧一楼大门（门洞 + **向室内敞开的双扇木门**，门洞可通行）+ 门廊雨棚、立柱、台阶
- 二层南向阳台（栏杆）
- 双坡屋顶 + 山墙 + 屋脊 + 烟囱 + 檐口
- 草坪场地与入户小径

室内（相机可飞入查看）：一层地面整块铺满、二/三层楼板（含贯通楼梯井开洞）、
**每层一组 U 形双跑楼梯**（下跑贴西壁北向、平台靠北、上跑贴东壁南向，每跑 9~10 级、
踏步高 ≤18cm 符合住宅规范，含休息平台）+ 斜扶手 + 楼梯井防护栏杆、简易家具。

## 光照

**朝向约定**：建筑坐北朝南，入口大门位于**正南立面**。场景中 **南 = −z**（`S` 面在 `z=0`，
外法线 `(0,0,-1)`），北 = +z，东 = +x，西 = −x。

- `Sky`（Preetham 大气散射）作为背景天空，太阳方向与平行光一致
- **太阳**：`sunDir = (0.5, 0.7, -0.5)` → 正南偏东 **45°**、仰角 **45°**，因此**南立面（入口）与东立面受光**，
  北/西立面为暗面，地面阴影朝向西北且方向一致
- `PMREMGenerator` 由天空生成 IBL 环境贴图（`scene.environment`，`environmentIntensity 0.35`），
  玻璃/金属有真实反射
- 半球光 + 环境光（仅做轻微补充；半球光**地面色用暖灰 `0x8b8172`**，避免草绿把室内天花板/朝下面染绿）
- 带阴影的太阳光（目标对准别墅中心，`normalBias` 消痤疮，`3072²` 阴影贴图）+ 补光
- `ACESFilmicToneMapping`（exposure 0.5）
- 雾 `Fog(0xcfe0f0, 45, 240)`：远处地面淡入地平线天色，消除"地面/天空硬边"
- 玻璃：`MeshPhysicalMaterial` + `transparent/opacity 0.25` 淡蓝天光染色 + `clearcoat`，
  兼顾"能透出室内"与"有玻璃质感"（**注意**：alpha 混合会把反射一并乘上 opacity，
  所以半透明玻璃无法同时获得强反射；若要强反射需改用 `transmission` 并承担额外渲染通道）

## 改进记录（对照 `references/` 逐步优化，每步均过自动化测试）

| # | 改进 | 结果 |
| --- | --- | --- |
| 1 | three `0.160` → `0.186`；开启 `zoomToCursor`；修复 Vite 误扫 `references/**.html` | 滚轮朝光标缩放；dev 启动不再刷屏报错 |
| 2 | `scene.js` 引入 `Sky` + `PMREM` 环境贴图 + `ACESFilmicToneMapping` + 阴影 `normalBias` | 天空与环境反射更真实；亮度/对比经断言校验 |
| 3 | `villa.js` 窗户用 `BufferGeometryUtils.mergeGeometries` 合批 | mesh **244 → 70**、draw call **244 → 70**、geometries **243 → 69**；三角形与像素级不变 |
| 4 | 外墙改**真洞口**：按窗洞/门洞切分墙段 + 过梁/窗下墙，四面墙合批为 1 mesh | 窗户"嵌在墙里"，不再贴片 |
| 5 | 新增 `src/textures.js`：程序化 `CanvasTexture`（灰泥/屋瓦/木纹/草皮） | 摆脱"纯色塑料块"，近景有材质 |
| 6 | 合批墙体改用**世界坐标三平面 UV 重投影**（`projectWorldUV`） | 消除墙段接缝处的**竖向条纹**（各段 UV 均为 0~1 导致） |
| 7 | 太阳改**正南偏东 45°/仰角 45°**；默认机位改**西南 45° 望大门**、约 46m 外、压低机位 | 受光面正对镜头、更多天空；方差 406 → **2848** |
| 8 | **相机去掉全部限制**：`minDistance 0` / `maxDistance Infinity` / `minPolar 0` / `maxPolar π`，并把视线锚点每帧重贴到相机前方 1m | 拖拽=原地转头、滚轮/键盘=自由平移，可**径直穿墙飞进室内** |
| 9 | 入口双扇木门改**向室内敞开**（`rotY ±1.48`），把手移到门扇自由边；新增左下「**进屋**」按钮（纯鼠标一键进门厅） | 门洞通透、无键盘也能进屋；像素探针确认门扇不遮挡 |
| 10 | 楼梯改**实体踏步**（10 级 × 2 段，合批 2 个 mesh）+ 斜扶手；楼梯井补**防护栏杆** | 修掉"楼梯穿模/悬空"，井口不再能直接掉下去 |
| 11 | 一层地面改**整块铺满**（不留井口），二/三层才留井；`FLOOR_TOP` 统一楼面标高 | 室内不再从楼板缝里露出草地绿 |
| 12 | 修**天花板发绿**：半球光地面色 `0x5b6b4a`(草绿) → `0x8b8172`；朝下材质降 `envMapIntensity` | 顶部不再被草绿环境光染绿（像素探针验证） |
| 13 | 修 **headless 掉帧"慢动作"**：缓动与飞行位移改用真实耗时（`min(raw, 0.25)`） | swiftshader 下 1.7fps 也能按预期速度移动，测试不再假失败 |
| 14 | 一楼客厅新增**程序化三人布艺沙发**（箱体组合：4 木腿 + 底座 + 靠背 + 扶手 ×2 + 坐垫 ×3 + 靠垫 ×2），面朝南大门 | 摆脱"蓝 box 充沙发"；风格与现有程序化家具一致，零外部下载 |
| 15 | 新增**巡逻小人**：加载 `Soldier.glb`（three.js 官方示例，自带 Idle/Walk/Run 动画）在一楼大厅沿闭合路径匀速走动，`AnimationMixer` 播 Walk 动画、脚底贴地、面向移动方向 | 房间"活"起来；模型/动画经 `gh-proxy.com` 镜像下载（github 直连被墙） |
| 16 | 新增**虚拟人生式视图**：`F` 原地切剖墙（面向屏幕的当前层**外墙连同窗户直接隐藏**）、`1/2/3/0` + 顶部按钮楼层切换；外墙与窗户由合批重构为**按层×面各 12 个独立 mesh**，楼板/家具/屋顶按层归组、楼梯按「通往上层」归组 | 可只看某一层（下层实墙底座）、可剖开当前层看室内；`buildVilla` 返回 `floors`/`walls`/`windows` 供视图控制 |
| 17 | 一楼 5 件 box 家具升级为**真实模型**（Poly Haven CC0：床头柜/边柜/沙发/木桌/书架，glTF 1k 分离格式 + 贴图），`GLTFLoader` 异步加载、按 bounding box 统一缩放进原 box 占位后落地，就位后隐藏对应 box | 摆脱"纯色长方体看不出是什么"；5 件共 5.7MB，25 个请求全 200 无错误 |
| 18 | 按 `design.md` 落地整套方案：大门改**朝外开**（真实建筑疏散习惯）；新增 `furnish.js`（1/2/3 层室内家具，暖木+亚麻托斯卡纳风格，按层归组）与 `garden.js`（车道/车位/轿车/花坛/绿篱/乔木/围栏/泳池/户外设施） | 场景从"空房子"变为可居住的完整庭院别墅；程序化生成、零外部下载 |
| 19 | 家具**全面换成真实模型**：新增 `models3d.js` 统一清单（Poly Haven 24 件 glTF / 35 个实例：沙发椅·茶几·电视柜·电视·餐桌·餐椅·吊灯·玄关柜·穿衣镜·灶台·床·床头柜·衣柜·书桌·办公椅·书柜·懒人沙发·沙发床·花坛箱·盆栽·街灯），按层归组、缩放落地；早期 box 家具全部移除，`furnish.js` 只保留无真实模型的补充件 | 摆脱"积木感"；模型共 40MB，135 个带贴图 mesh，0 个 404。**树模型除外**：Poly Haven 树 `.bin` 达 58~560MB，不适合 web 加载，树木仍走程序化生成 |
| 20 | 庭院**树/棕榈/灌木/草/轿车换成 Kenney CC0 低模**（`public/models/kenney/`，13 件单文件 `.glb` 自带贴图，**共 724KB**：tree_oak/pine/detailed/simple/cone/palm、plant_bushLarge、grass_large、sedan）；`garden.js` 移除程序化 tree/bush/car | 树上从"几百 MB 的 Poly Haven 高模"改为"16~32KB 低模"，性能友好、造型自然；轿车不再靠 box 拼 |
| 21 | 庭院**绿化丰富化**：从 Nature Kit 增补 21 个品种（tree_fat/tall/thin/default、棕榈 ×2 变体、花 red/yellow/purple、灌木 ×4、草 ×3、景观石 ×5、蘑菇），庭院布置从 11 棵稀疏树扩到 **11 乔木 + 4 棕榈 + 12 花丛 + 8 灌木 + 7 草丛 + 7 景石 + 2 蘑菇** | 院子从"几棵稀疏树"变为层次丰富的花园；总计 34 件模型 944KB，409 mesh，0 个 404 |
| 22 | 进入 **1/2/3 楼层模式时隐藏庭院所有树木/植物**：`loadModels` 给 `tree_*`/`plant_*`/`grass*`/`flower_*`/`mushroom_*` 打 `userData.hideOnFloor` 标记，`setFloor` 切换时按标记显隐（加载时若已在楼层模式则直接隐藏） | 看楼层剖面时不再被庭院植物遮挡视线；实测全景 44 可见→1F/2F 全隐藏→回全景恢复 |
| 23 | **按 design1.md 评审整改**：楼梯改每层 **U 形双跑**（踏步高 34cm → ≤18cm、加休息平台）；删 5 件挡窗/悬浮的 legacy 家具；修厨房地柜穿楼梯踏步、3F 边几穿懒人沙发、电视陷柜等穿模；庭院物品移出室内（烧烤台/工具房/户外桌椅/树/灌木/石）、躺椅与遮阳伞移出泳池、乔木/景石移出车道；删重复入户路(z-fighting)；靠墙家具贴墙、床头柜归位；**新增 1F 客卫 + 3F 卫浴 + 2F 卫浴隔墙**（上下对齐便于排水）；车道前延穿大门供车进出、大门扇加宽、信箱外挂；`vite.config` 限制 `server.fs.allow` 防误扫桌面、`open:false` 适配无头测试 | 消除全部穿模/悬空/泡水/室内长树；全宅每层均有卫生间；1F 沙发视距 6m→4m；`npm test` 13 项全过 |

### 视觉/交互 P0 改进（对照多机位截图评审）

| 项 | 改动 | 结果 |
| --- | --- | --- |
| 相机 | fov 72 → 50，默认机位改西南 **45° 望大门**、距建筑约 46m | 透视畸变减轻，大门正对镜头，画面留出更多天空 |
| 光照 | 主光改**正南偏东 45°/仰角 45°**、降曝光/环境补光/半球光、收紧阴影范围 | 南（入口）+东立面受光、北/西为暗面，画面方差 406 → **2848** |
| 窗户 | 修玻璃与窗框**共面 z-fighting**；统一四分格 + 加窗台 | 消除"网点杂点/破面" |
| 门 | 修正入口双扇木门 + 门把手 + 门槛；二层阳台补**落地门**（深色门扇） | 入口与阳台功能自洽 |
| 勒脚 | 原同色基座改**石质勒脚/台基**（避开门口） | 建筑"落地"，不再悬浮 |
| 烟囱 | 加高 + 压顶，置于坡面 | 轮廓更完整 |
| HUD | 品牌栏、加载态遮罩、可唤回操作提示（`H` 键 / 右下 `?` 按钮）、token 化配色与响应式 | 不再"只有一行字" |
| **Bug 修复** | `style.css` **从未被 index.html 引入**（样式一直没生效）→ 补 `<link>` | 构建产物新增 `index-*.css` |

> 视觉回归流程：`npm test` 出图 → `node scripts/capture-views.mjs` 出 8 张多机位图（含 2 张裁切近景）
> → `node scripts/see.mjs <图...>` 让视觉模型描述/挑错 → 改 → 复测。
> `see.mjs` 支持 `--brief`/`--brief-file`/`--prompt`/`--no-brief`，并内置**场景设定 brief**
> （朝向、材质、光照、期望效果），多图一起喂可显著提高判断准确度。
> `npm run see` 默认用 `glm-5.3-flash`（aka 端点实测支持读图），可用 `VISION_MODEL=qwen3-5-9b` 换模型交叉验证。
> **经验**：视觉模型对"玻璃是否透明/阴影朝向"这类判断**不可靠且互相矛盾**，最终须以
> 像素级探针（隐藏某物体对比像素差）或人工核对 `test/artifacts/smoke.png` 为准。

> 测试指标（`npm test` 打印）：meshes / mainCalls / mainTris / 画面平均亮度 / 方差。

## 后续可扩展

- 点击交互（门/灯/音效）
- 小人走楼梯上二楼（复用 `physics.js` 的 `stairRamps` 阶梯辅助，或把巡逻路径扩到楼板标高）
- 切换第一人称室内游历（复用 `controls.js` / `physics.js`；楼梯改用 Rapier `KinematicCharacterController`）
- 替换为真实 GLB 模型（家具资产来源与接入方式见「[`references/` 资产盘点](#references-资产盘点是否可拿来即用)」）
- 用 camera-controls 的 `fitToBox` 做「一键框景 / 聚焦房间」
- 合批剩余装饰件（腰线/栏杆）进一步降 draw call
- 移动端触控 / 虚拟摇杆

## 本地参考仓库（`references/`）

已把「优先动手」的三个方向拉到本地，供离线查阅与对照实现。**与 `node_modules` 无关，删除整目录不影响构建。**
外网 github.com 不通时经国内镜像 `gh-proxy.com`（前缀式代理）拉取。

| 目录 | 对应参考 | 重点关注文件 | 大小 | 来源 / 版本 |
| --- | --- | --- | --- | --- |
| `references/three.js/` | three.js 官方 controls / panorama 示例 | `examples/jsm/controls/OrbitControls.js`、`PointerLockControls.js`、`FirstPersonControls.js`、`FlyControls.js`；`examples/webgl_panorama_equirectangular.html`、`examples/misc_controls_orbit.html`；`src/` 核心源码 | 18M | `mrdoob/three.js@e27dfa9`（`dev`，**稀疏克隆**：`src` + `examples/jsm/{controls,loaders,utils}` + `examples/` 顶层示例 html） |
| `references/camera-controls/` | yomotsu/camera-controls | `src/`（`setLookAt`、屏幕空间平移、`fitToBox`、阻尼/平滑） | 1.5M | `yomotsu/camera-controls@c516011`（`dev`） |
| `references/drei/` | pmndrs/drei | `src/core/`（`Sky`、`Environment`、`Bounds`、`Html`）、`src/web/`（`useKeyboardControls`） | 49M | `pmndrs/drei@bf6f4ad`（`master`） |
| `references/react-three-rapier/` | pmndrs/react-three-rapier | `packages/react-three-rapier/src/`（RigidBody / Collider 胶囊、楼梯贴坡） | 1.9M | `pmndrs/react-three-rapier@ae5c3fe`（`main`） |

> three.js 为稀疏克隆，示例所依赖的模型/贴图等资源未下载（示例 html 本身已包含，可直接阅读源码）；
> 如需完整仓库：`git -C references/three.js sparse-checkout disable`。
> 更新：`git -C references/<name> pull`（均经镜像克隆，remote 已指向 `gh-proxy.com`，可直接 pull）。

### `references/` 资产盘点（是否可"拿来即用"）

**结论：里面没有任何家具模型。** 全目录扫描后，唯一的模型文件是：

| 路径 | 内容 |
| --- | --- |
| `references/drei/.storybook/public/{archer,ybot,LittlestTokyo,gelatinous_cube,dflat,suzanne}.glb`、`cerberus.obj`、`suzanne/*.fbx`、`suzanne-high-poly.gltf` | 角色 / 演示模型 |
| `references/react-three-rapier/demo/src/models/{map,plinko,bendy,objects,offset-torus,susanne}.glb` | 物理演示刚体 |
| `references/camera-controls/examples/rubber-duck.glb` | 橡皮鸭 |

`references/three.js` 是稀疏克隆（只有 `src` + 部分 `examples/jsm`），**无任何贴图/模型资产**，全仓库唯一二进制是 `icon.png`；其示例资产在独立的 `three.js-assets` 仓库，示例 html 自身内含所需资源。

**可直接取用的非家具资产**（都在 `references/drei/.storybook/public/`）：

| 资产 | 路径 | 可用途 |
| --- | --- | --- |
| 2K PBR 石材贴图集（diff / nor_gl / rough / ao） | `textures/grassy_cobble/grassy_cobblestone_*_2k.jpg` | 入户小径、露台、勒脚 |
| 地板法线 / 粗糙度（1024²） | `normal_floor.jpeg`、`roughness_floor.jpeg` | 室内楼板、门廊地面 |
| 叶片贴图 | `textures/other/leaves.jpg` | 场地植被 |
| 6 面环境 cubemap（灰调棚拍感，非天空） | `cube/{px,nx,py,ny,pz,nz}.png` | 廉价环境反射（替代 PMREM） |
| **本地 Draco 解码器** | `draco-gltf/draco_decoder.wasm`、`draco_wasm_wrapper.js` | 离线加载压缩 glTF（无需 CDN） |
| 字体 / 音效 / matcap | `fonts/`、`sounds/`、`matcap-1.png`、`matcap-2.png` | HUD、点击音效、材质预览 |

**家具只能自行获取**，三条路：

- **A. 下载 CC0 家具 glTF（推荐）**：KhronosGroup `glTF-Sample-Assets`、Poly Haven（models 分类）、
  Kenney Furniture Kit、Quaternius、Sketchfab 筛 CC0。放 `public/models/`，挑 4~8 件（沙发/床/餐桌椅/柜/灯）即可撑场景。
- **B. 程序化生成（零下载、最可控、性能最好）**：现有 14 件家具是纯 box，升级为圆角盒 + 木/布材质 + 组合件
  （沙发 = 底座 + 靠背 + 两扶手；床 = 床架 + 床垫 + 枕头）。
- **C. 用现成 glb 充数**：不合适（均为角色 / 物理演示件）。

**接入要点（A 路线）**：

```js
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

const draco = new DRACOLoader().setDecoderPath('/draco/'); // 用上表那份解码器：拷进 public/draco/
const loader = new GLTFLoader().setDRACOLoader(draco);
const { scene: sofa } = await loader.loadAsync('/models/sofa.glb');
sofa.traverse((o) => {
  if (o.isMesh) {
    o.castShadow = true;
    o.receiveShadow = true;
  }
});
```

- 复用同一件家具用 `SkeletonUtils.clone()`（有骨骼/蒙皮时必需，否则材质与骨架会串）。
- **性能红线**：当前 `meshes=80 / mainCalls=81 / mainTris=6100`。一件真实家具常在 5k~50k 三角面，
  加 5 件即显著抬升指标；`test/smoke.mjs` 的断言区间与 headless swiftshader 下的等待时间需相应放宽。

## 参考项目（值得借鉴的开源实现）

按「可直接借鉴 → 灵感来源」排序（星数为量级）：

### 最贴近本项目（外部看房 + 相机/键盘控制）
- **mrdoob/three.js**（~100k）— 官方 `examples/jsm/controls/`：`OrbitControls`、`PointerLockControls`、
  `FirstPersonControls`、`FlyControls`；以及 `webgl_panorama_equirectangular`（360 全景）。
  本项目相机控制即基于此，建议优先精读这些示例。
- **yomotsu/camera-controls**（~1.5k）— 比 OrbitControls 更强：平滑过渡、`setLookAt`、屏幕空间平移、
  触摸手势、fitToBox；适合做「一键切室内 / 聚焦某房间」。
- **pmndrs/react-three-fiber** + **drei**（~27k / ~8k）— 声明式 Three.js；drei 的 `Sky`、`Environment`、
  `Html`、`Bounds`、`useKeyboardControls` 正好对应天空/光照/键盘控制。配套 **@react-three/rapier** 是
  Rapier 的 React 封装（与本项目物理引擎一致）。

### 户型 / 家装（想升级为「设计器」方向）
- **furnishup/blueprint3d**（~4k）— 2D 平面图 ↔ 3D 房间、拖拽摆放家具、墙体开洞，家装类经典参考架构。
- **gkjohnson/three-gpu-pathtracer**（~2k）— GPU 路径追踪，做照片级渲染截图。
- **google/model-viewer**（~7k）— 嵌入式 GLB/USDZ 展示器，替换模型后可直接用其相机/环境/AR。

### 全景真实看房（对应「全景图」需求）
- **Pannellum**（~2k）、**photo-sphere-viewer.js**（~2.5k）、**Google Marzipano**（~4k）—
  成熟 360° 全景看房：热点跳转、分屏、陀螺仪。
- **sparkjsdev/spark**、**mkkellogg/GaussianSplats3D**（~2k）、**antimatter15/splat** —
  高斯泼溅（GS）渲染，适合把真实房屋扫描/航拍做成可漫游场景，视觉最接近实拍。

### 多房间 / 社交漫游架构
- **mozilla/hubs**（~5k）— 基于 Three.js 的多房间 3D 空间、进出房间、语音与化身，房间切换与资源加载的组织值得借鉴。
- **playcanvas/engine**（~10k）、**BabylonJS/Babylon.js**（~23k）— 另一套 Web 3D 引擎，PBR/物理示例丰富，可横向对比。
- **aframevr/aframe**（~16k）— 声明式 WebXR，做 VR 进门体验很省事。

### 第一人称 + 物理（本项目 `physics.js` 方向）
- **dimforge/rapier**（~4k）官方 demo、**pmndrs/use-cannon**（~2k）— 胶囊角色、楼梯贴坡、射线检测参考。
- **gkjohnson/three-mesh-bvh**（~2.5k）— 加速射线/碰撞查询，室内导航与拾取交互必备。

> 若只选 3 个立刻动手：**three.js 官方 controls/panorama 示例**、**camera-controls**、
> **drei + @react-three/rapier**。三者均已拉取到本地 `references/`（详见上文「本地参考仓库」）。

