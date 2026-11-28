import * as RAPIER from '@dimforge/rapier3d-compat';
import { rampHeightAt } from './stairs.js';

const GRAVITY = -9.81;
const PLAYER_RADIUS = 0.4;
const PLAYER_HALF = 0.9;
const EYE_OFFSET = 1.6;

let initialized = false;

export async function createPhysics(colliders, stairRamps = []) {
  if (!initialized) {
    await RAPIER.init();
    initialized = true;
  }

  const world = new RAPIER.World({ x: 0, y: GRAVITY, z: 0 });

  // 静态碰撞体（墙壁、楼板、楼梯、家具）
  for (const c of colliders) {
    const rot = c.rotation || [0, 0, 0];
    // 仅支持绕 z 轴旋转（楼梯斜坡）；由欧拉角构造四元数
    const half = rot[2] / 2;
    const quat = new RAPIER.Quaternion(0, 0, Math.sin(half), Math.cos(half));
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed().setTranslation(...c.position).setRotation(quat)
    );
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(c.size[0] / 2, c.size[1] / 2, c.size[2] / 2).setFriction(c.friction ?? 0.7),
      body
    );
  }

  // 玩家：dynamic capsule
  const playerBody = world.createRigidBody(
    RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(12, 1.0, 8)
      .setRotation({ x: 0, y: 0, z: 0, w: 1 })
      .lockRotations()
  );
  world.createCollider(
    RAPIER.ColliderDesc.capsule(PLAYER_HALF, PLAYER_RADIUS).setFriction(0.9),
    playerBody
  );

  // 施加水平移动，y 交给重力（走楼梯时自然上下）
  function setHorizontalVelocity({ x, z }) {
    const v = playerBody.linvel();
    playerBody.setLinvel({ x, y: v.y, z }, true);
  }

  // 楼梯辅助：玩家进入某段斜坡范围、且脚底处于该斜坡的高度区间时，将脚底贴合到坡面
  // （确定性跨层，不受物理爬坡限制；高度区间过滤避免干扰下层地面的玩家）
  const FOOT = PLAYER_HALF + PLAYER_RADIUS; // 玩家脚底到刚体中心的距离
  const MAX_CLIMB = 5.0;
  function applyStairAssist(dt) {
    const p = playerBody.translation();
    const feet = p.y - FOOT;
    let target = null;
    for (const r of stairRamps) {
      const inX = p.x >= Math.min(r.x0, r.x1) && p.x <= Math.max(r.x0, r.x1);
      const inZ = p.z >= r.z0 && p.z <= r.z1;
      const inBand = feet >= Math.min(r.y0, r.y1) - 0.1 && feet <= Math.max(r.y0, r.y1) + 0.4;
      if (inX && inZ && inBand) {
        const h = rampHeightAt(r, p.x);
        const diff = feet - h; // 正=脚在坡面上方
        if (diff < -0.02 || diff <= 0.35) {
          target = h + FOOT;
        }
        break;
      }
    }
    if (target === null) return;
    const v = playerBody.linvel();
    const vy = (target - p.y) / Math.max(dt, 1e-3);
    playerBody.setLinvel({ x: v.x, y: Math.max(-MAX_CLIMB, Math.min(vy, MAX_CLIMB)), z: v.z }, true);
  }

  return {
    world,
    playerBody,
    EYE_OFFSET,
    getPosition() {
      const t = playerBody.translation();
      return { x: t.x, y: t.y, z: t.z };
    },
    setHorizontalVelocity,
    step(dt) {
      applyStairAssist(dt);
      world.timestep = Math.min(dt, 1 / 30);
      world.step();
    },
  };
}
