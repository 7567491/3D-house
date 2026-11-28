import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';

export function createScene() {
  const canvas = document.getElementById('scene');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  // 影视级色调映射，高光更柔和、暗部更自然
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.5;

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(
    50,
    window.innerWidth / window.innerHeight,
    0.1,
    400
  );

  // 太阳方向（平行光与天空共用）：偏南偏西、约 37° 高度角
  // 使南立面受光、东立面背光，形成清晰的明暗对比
  const sunDir = new THREE.Vector3(0.5, 0.7, -0.5).normalize(); // 南偏东 45°、仰角 45°：大门(南面)与东立面受光

  // ── 天空（Preetham 大气散射模型） ─────────────────────────
  const sky = new Sky();
  sky.scale.setScalar(40000);
  const skyU = sky.material.uniforms;
  skyU.turbidity.value = 1.2;
  skyU.rayleigh.value = 0.42;
  skyU.mieCoefficient.value = 0.003;
  skyU.mieDirectionalG.value = 0.8;
  skyU.sunPosition.value.copy(sunDir);
  // r186 的 Sky 自带云层，默认覆盖率 0.4 会把天空糊成白色 —— 只留少量薄云
  skyU.cloudCoverage.value = 0.06;
  skyU.cloudDensity.value = 0.6;
  skyU.cloudElevation.value = 0.5;
  skyU.cloudScale.value = 0.0002;

  // 用天空生成 IBL 环境贴图：玻璃/金属材质获得真实反射与环境光
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.add(sky);
  const envRT = pmrem.fromScene(envScene, 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = 0.35; // 压低环境补光，让阴影更实
  pmrem.dispose();
  scene.add(sky); // 移回主场景作为背景天空

  scene.fog = new THREE.Fog(0xcfe0f0, 45, 240);

  // ── 光照 ─────────────────────────────────────────────────
  // 已有环境贴图提供环境光，半球/环境光只做轻微补充
  // 半球光的"地面反照"用暖灰而非草绿：朝下的面（室内天花板、檐下）只吃这一项时
  // 才不会发绿
  const hemi = new THREE.HemisphereLight(0xbcd8ff, 0x8b8172, 0.03);
  scene.add(hemi);

  const ambient = new THREE.AmbientLight(0xffffff, 0.015);
  scene.add(ambient);

  const sun = new THREE.DirectionalLight(0xfff2dc, 3.7);
  sun.position.copy(sunDir).multiplyScalar(70);
  sun.castShadow = true;
  sun.shadow.mapSize.set(3072, 3072);
  sun.shadow.camera.left = -18;
  sun.shadow.camera.right = 18;
  sun.shadow.camera.top = 18;
  sun.shadow.camera.bottom = -18;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 140;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02; // 消除斜面上的阴影痤疮
  const sunTarget = new THREE.Object3D();
  sunTarget.position.set(10, 4.5, 8);
  scene.add(sunTarget);
  sun.target = sunTarget;
  scene.add(sun);

  const fill = new THREE.DirectionalLight(0x88aaff, 0.06);
  fill.position.set(-25, 12, 20);
  scene.add(fill);

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  return { renderer, scene, camera };
}
