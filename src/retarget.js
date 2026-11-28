import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { retargetClip } from 'three/examples/jsm/utils/SkeletonUtils.js';

// 把外部「仅含动画」的 Mixamo 骨架 glb（骨骼名为 Hips/Spine/... 无前缀）
// 重定向到本项目 Soldier.glb 的 mixamorig 骨架上，输出可直接在 model 根上播放的 clip。
// 素材：mjc-xq/drive-home 的 mixamo-animation-library（Mixamo 动作转 glb）。
const loader = new GLTFLoader();

export async function loadRetargetedClip(targetSkin, url) {
  const gltf = await loader.loadAsync(url);
  const root = gltf.scene;
  const sourceClip = gltf.animations && gltf.animations[0];
  if (!sourceClip) throw new Error(`no animation clip in ${url}`);

  // 收集源骨架节点，包成一个真正的 Skeleton 供 retargetClip 使用
  const bones = [];
  root.traverse((o) => bones.push(o));
  root.skeleton = new THREE.Skeleton(bones);

  // target 骨名 → source 骨名：mixamorigHips ← Hips
  const names = {};
  for (const b of bones) names[`mixamorig${b.name}`] = b.name;

  const ws = new THREE.Vector3();
  targetSkin.getWorldScale(ws);

  const clip = retargetClip(targetSkin, root, sourceClip, {
    hip: 'Hips',
    names,
    scale: 1 / (ws.y || 1),
    // 只取旋转：Soldier 骨架根部带大位移（靠 skin bindMatrix 补偿），
    // 髋部位移轨道会破坏该偏移，因此忽略髋位移、身体位置由 person.js 控制。
    hipInfluence: new THREE.Vector3(0, 0, 0),
    useFirstFramePosition: false,
  });

  // retargetClip 输出 `.bones[<name>].quaternion` 形式的轨道（绑定到 SkinnedMesh），
  // 改名成 `<name>.quaternion`，即可与本项目原有 clip 一起绑到 model 根、共用同一个 mixer。
  clip.tracks = clip.tracks.filter((t) => !/\.position$/.test(t.name));
  for (const t of clip.tracks) {
    t.name = t.name.replace(/^\.bones\[(.+?)\]\./, '$1.');
  }
  clip.name = sourceClip.name || url;
  return clip;
}
