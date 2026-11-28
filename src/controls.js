export function createControls(camera, onLock, onUnlock) {
  camera.rotation.order = 'YXZ';
  const SENSITIVITY = 0.0021;
  const SPEED = 3.2;
  const RUN = 5.6;

  const keys = {};
  let locked = false;

  function setLocked(v) {
    locked = v;
    const sceneEl = document.getElementById('scene');
    sceneEl.classList.toggle('locked', v);
    document.getElementById('crosshair').classList.toggle('visible', v);
    if (v) onLock();
    else onUnlock();
  }

  document.addEventListener('mousemove', (e) => {
    if (!locked) return;
    camera.rotation.y -= e.movementX * SENSITIVITY;
    camera.rotation.x -= e.movementY * SENSITIVITY;
    camera.rotation.x = Math.max(-Math.PI / 2 + 0.01, Math.min(Math.PI / 2 - 0.01, camera.rotation.x));
  });

  document.addEventListener('keydown', (e) => {
    keys[e.code] = true;
  });
  document.addEventListener('keyup', (e) => {
    keys[e.code] = false;
  });

  document.addEventListener('pointerlockchange', () => {
    setLocked(document.pointerLockElement === document.body);
  });

  function lock() {
    document.body.requestPointerLock();
  }

  // 返回世界空间移动向量（已乘速度）
  function getMove() {
    let x = 0;
    let z = 0;
    const yaw = camera.rotation.y;
    // 相机前方向量（世界 xz 平面）
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);

    if (keys['KeyW'] || keys['ArrowUp']) { x += fx; z += fz; }
    if (keys['KeyS'] || keys['ArrowDown']) { x -= fx; z -= fz; }
    if (keys['KeyD'] || keys['ArrowRight']) { x += rx; z += rz; }
    if (keys['KeyA'] || keys['ArrowLeft']) { x -= rx; z -= rz; }

    const len = Math.hypot(x, z);
    if (len === 0) return { x: 0, z: 0 };
    x /= len;
    z /= len;
    const speed = keys['ShiftLeft'] || keys['ShiftRight'] ? RUN : SPEED;
    return { x: x * speed, z: z * speed };
  }

  return { lock, getMove };
}
