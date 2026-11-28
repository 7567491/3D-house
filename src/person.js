import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { loadRetargetedClip } from './retarget.js';

const GROUND_Y = 0.18;   // 一层地面顶面标高
const WALK_SPEED = 1.2;  // 米/秒（匹配 Walk 动画步频，避免滑步）

// 一楼开阔大厅的巡逻路径（闭合矩形，避开楼梯井/家具/门洞/沙发）
const PATH = [
  new THREE.Vector3(8, 0, 3.5),
  new THREE.Vector3(16.5, 0, 3.5),
  new THREE.Vector3(16.5, 0, 6.5),
  new THREE.Vector3(8, 0, 6.5),
];

// 客厅沙发（villa.js 三人沙发：中心 (14.5, 8.0)，坐面顶 ≈ 0.67，靠背在北侧 → 面向 −z）
const SOFA = {
  stand: new THREE.Vector3(14.5, GROUND_Y, 7.0),   // 沙发前站立点
  sit: new THREE.Vector3(14.5, -0.18, 8.0),        // 落座点（y 使脚正好踩地）
  faceStand: Math.PI,                              // 站立时朝 +z（面向沙发）
  faceSit: 0,                                      // 落座后朝 −z（面向电视）
};
const SIT_FADE = 0.7;    // 落座/起身过渡时长
const SIT_DWELL = 7.0;   // 坐着停留时长

// 外部 Mixamo 动作（仅动画骨架 glb，运行时重定向到 Soldier 骨架）
const EXTERNAL = {
  SitStill: 'models/anim/Sitting_Still_In_A_Chair.glb',
  SitDown: 'models/anim/Standing_To_Sitting_Transition.glb',
  StandUp: 'models/anim/Sitting_To_Standing.glb',
  Sleep: 'models/anim/Laying_Asleep_On_A_Bed.glb',
};

// 程序化坐姿兜底（外部 clip 加载失败时用）：大腿抬平、小腿垂下。
const LEG_QUATS = [
  'mixamorigLeftUpLeg', 'mixamorigRightUpLeg', 'mixamorigLeftLeg', 'mixamorigRightLeg',
];
const SIT_Q = [0.70711, 0, 0, 0.70711];

function makeSitClip(idle) {
  const clip = idle.clone();
  clip.name = 'SitFallback';
  clip.tracks = clip.tracks.filter(
    (t) => !/(UpLeg|Leg|Foot|ToeBase)\.(quaternion|position)/.test(t.name),
  );
  for (const n of LEG_QUATS) {
    clip.tracks.push(new THREE.QuaternionKeyframeTrack(`${n}.quaternion`, [0, 0.001], [...SIT_Q, ...SIT_Q]));
  }
  return clip;
}

export function createPerson(scene) {
  const group = new THREE.Group();
  scene.add(group);

  let mixer = null;
  let ready = false;
  let seg = 0;
  let t = 0;
  let lap = 0;

  let state = 'patrol';   // patrol | approach | sit | stand
  let stateT = 0;
  let from = { pos: new THREE.Vector3(), rotY: 0 };
  let to = { pos: new THREE.Vector3(), rotY: 0 };

  const actions = {};
  let current = null;

  function fadeTo(action, dur) {
    if (!action || current === action) return;
    action.reset().setEffectiveWeight(1).fadeIn(dur).play();
    if (current) current.fadeOut(dur);
    current = action;
  }

  const loader = new GLTFLoader();
  loader.load('models/Soldier.glb', async (gltf) => {
    const model = gltf.scene;

    // 落地：把模型包围盒底部对齐 group 原点（脚底贴地）
    const box = new THREE.Box3().setFromObject(model);
    model.position.y = -box.min.y;
    model.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    group.add(model);
    model.updateMatrixWorld(true);

    mixer = new THREE.AnimationMixer(model);
    // Soldier.glb 动画顺序：0=Idle, 1=Run, 2=TPose, 3=Walk
    actions.Idle = mixer.clipAction(gltf.animations[0] ?? gltf.animations[3]);
    actions.Walk = mixer.clipAction(gltf.animations[3] ?? gltf.animations[1]);

    // 找到蒙皮网格作为重定向目标
    let skin = null;
    model.traverse((o) => {
      if (o.isSkinnedMesh && !skin) skin = o;
    });

    // 载入外部 Mixamo 动作并重定向（失败则回退程序化坐姿）
    if (skin) {
      for (const [key, url] of Object.entries(EXTERNAL)) {
        try {
          const clip = await loadRetargetedClip(skin, url);
          actions[key] = mixer.clipAction(clip);
        } catch (e) {
          console.warn(`[person] retarget ${key} 失败：${e.message}`);
        }
      }
    }
    if (!actions.SitStill && gltf.animations[0]) {
      actions.SitStill = mixer.clipAction(makeSitClip(gltf.animations[0]));
    }
    for (const k of ['SitDown', 'StandUp']) {
      if (actions[k]) {
        actions[k].setLoop(THREE.LoopOnce, 1);
        actions[k].clampWhenFinished = true;
      }
    }

    actions.Walk.play();
    current = actions.Walk;
    ready = true;
  });

  function enterSit() {
    from.pos.copy(group.position);
    from.rotY = group.rotation.y;
    to.pos.copy(SOFA.sit);
    to.rotY = SOFA.faceSit;
    state = 'sit';
    stateT = 0;
    fadeTo(actions.SitStill ?? actions.Idle, SIT_FADE);
  }

  function enterStand() {
    from.pos.copy(group.position);
    from.rotY = group.rotation.y;
    to.pos.copy(SOFA.stand);
    to.rotY = SOFA.faceStand;
    state = 'stand';
    stateT = 0;
    fadeTo(actions.StandUp ?? actions.Walk, SIT_FADE);
  }

  function faceDir(dx, dz) {
    if (dx || dz) group.rotation.y = Math.atan2(-dx, -dz);
  }

  function update(dt) {
    if (!ready) return;

    mixer.update(Math.min(dt, 0.05));
    const step = WALK_SPEED * dt;

    if (state === 'patrol') {
      const a = PATH[seg];
      const b = PATH[(seg + 1) % PATH.length];
      t += dt / (a.distanceTo(b) / WALK_SPEED);
      while (t >= 1) {
        t -= 1;
        seg = (seg + 1) % PATH.length;
        if (seg === 0) lap += 1;
      }
      const a2 = PATH[seg];
      const b2 = PATH[(seg + 1) % PATH.length];
      group.position.y = GROUND_Y;
      group.position.x = a2.x + (b2.x - a2.x) * t;
      group.position.z = a2.z + (b2.z - a2.z) * t;
      faceDir(b2.x - a2.x, b2.z - a2.z);

      if (lap >= 1) {
        lap = 0;
        state = 'approach';
      }
      return;
    }

    if (state === 'approach') {
      const dx = SOFA.stand.x - group.position.x;
      const dz = SOFA.stand.z - group.position.z;
      const dist = Math.hypot(dx, dz);
      group.position.y = GROUND_Y;
      if (dist <= step) {
        group.position.set(SOFA.stand.x, GROUND_Y, SOFA.stand.z);
        group.rotation.y = SOFA.faceStand;
        enterSit();
      } else {
        group.position.x += (dx / dist) * step;
        group.position.z += (dz / dist) * step;
        faceDir(dx, dz);
      }
      return;
    }

    if (state === 'sit' || state === 'stand') {
      stateT += dt;
      const k = Math.min(1, stateT / SIT_FADE);
      const e = k * k * (3 - 2 * k);
      group.position.lerpVectors(from.pos, to.pos, e);
      let dr = to.rotY - from.rotY;
      while (dr > Math.PI) dr -= Math.PI * 2;
      while (dr < -Math.PI) dr += Math.PI * 2;
      group.rotation.y = from.rotY + dr * e;

      if (state === 'sit' && k >= 1 && stateT >= SIT_FADE + SIT_DWELL) enterStand();
      else if (state === 'stand' && k >= 1) {
        state = 'patrol';
        seg = 0;
        t = 0;
        fadeTo(actions.Walk, SIT_FADE);
      }
    }
  }

  return {
    update,
    get ready() {
      return ready;
    },
    get state() {
      return state;
    },
    get actions() {
      return actions;
    },
    group,
  };
}
