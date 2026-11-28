import * as THREE from 'three';

function makeCanvas(size) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function rgb(hex) {
  return {
    r: (hex >> 16) & 255,
    g: (hex >> 8) & 255,
    b: hex & 255,
  };
}

function grain(ctx, size, amount, alpha = 1) {
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (Math.random() - 0.5) * amount;
    d[i] = Math.min(255, Math.max(0, d[i] + n * alpha));
    d[i + 1] = Math.min(255, Math.max(0, d[i + 1] + n * alpha));
    d[i + 2] = Math.min(255, Math.max(0, d[i + 2] + n * alpha));
  }
  ctx.putImageData(img, 0, 0);
}

function finish(canvas, { repeat = [1, 1], srgb = true } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 外墙：托斯卡纳灰泥（stucco）
// 关键不是"纯色 + 噪点"，而是**多尺度手抹斑块**：暖/冷交替的柔和色块叠加，
// 再补一层细颗粒，近看有抹刀层次的斑驳感，远看是暖米/土黄的整体色。
export function makePlasterTexture(base, size = 256) {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  const { r, g, b } = rgb(base);
  ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.fillRect(0, 0, size, size);

  const blob = (x, y, rad, tint, a) => {
    const grd = ctx.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, `rgba(${tint[0]},${tint[1]},${tint[2]},${a})`);
    grd.addColorStop(1, `rgba(${tint[0]},${tint[1]},${tint[2]},0)`);
    ctx.fillStyle = grd;
    ctx.beginPath();
    ctx.arc(x, y, rad, 0, Math.PI * 2);
    ctx.fill();
  };

  // 大斑块：暖黄提亮 / 暖褐压暗，模拟抹刀走过的色差
  for (let i = 0; i < 70; i++) {
    const warm = Math.random() > 0.45;
    blob(
      Math.random() * size,
      Math.random() * size,
      size * (0.09 + Math.random() * 0.2),
      warm ? [255, 240, 208] : [126, 102, 74],
      0.025 + Math.random() * 0.06
    );
  }
  // 小斑块：细部层次
  for (let i = 0; i < 160; i++) {
    const warm = Math.random() > 0.5;
    blob(
      Math.random() * size,
      Math.random() * size,
      size * (0.015 + Math.random() * 0.05),
      warm ? [255, 246, 224] : [138, 114, 84],
      0.03 + Math.random() * 0.07
    );
  }
  grain(ctx, size, 20);
  return finish(c, { repeat: [1, 1] });
}

// 屋面：横向瓦垄 + 交错竖缝 + 逐排明暗
export function makeRoofTilesTexture(base, size = 256) {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  const { r, g, b } = rgb(base);
  ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.fillRect(0, 0, size, size);

  const rows = 18;
  const rh = size / rows;
  const cols = 10;
  const cw = size / cols;
  for (let row = 0; row < rows; row++) {
    const y = row * rh;
    const shade = (Math.random() - 0.5) * 0.14;
    ctx.fillStyle =
      shade > 0
        ? `rgba(255,255,255,${shade})`
        : `rgba(0,0,0,${-shade})`;
    ctx.fillRect(0, y, size, rh);
    ctx.fillStyle = 'rgba(0,0,0,0.32)';
    ctx.fillRect(0, y + rh - 1.6, size, 1.6);
    const off = (row % 2) * (cw / 2);
    for (let col = -1; col <= cols; col++) {
      ctx.fillStyle = 'rgba(0,0,0,0.16)';
      ctx.fillRect(col * cw + off, y, 1.3, rh);
    }
  }
  grain(ctx, size, 10);
  return finish(c, { repeat: [6, 3] });
}

// 木门：竖向木纹
export function makeWoodTexture(base, size = 256) {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  const { r, g, b } = rgb(base);
  ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 70; i++) {
    const x = Math.random() * size;
    const w = Math.random() * 3.2 + 0.8;
    const a = Math.random() * 0.08;
    ctx.fillStyle = Math.random() > 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a * 0.6})`;
    ctx.fillRect(x, 0, w, size);
  }
  grain(ctx, size, 10);
  return finish(c, { repeat: [1, 1] });
}

// 按世界坐标重投影 UV（三平面近似）：
// 合批后的墙体由许多尺寸不同的盒体组成，各盒面 UV 都是 0~1，
// 直接贴图会在接缝处错位形成竖条纹；改用世界坐标可保持一致纹理尺度。
export function projectWorldUV(geometry, tile = 2) {
  const pos = geometry.attributes.position;
  const nor = geometry.attributes.normal;
  const uv = geometry.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const ax = Math.abs(nor.getX(i));
    const ay = Math.abs(nor.getY(i));
    const az = Math.abs(nor.getZ(i));
    let u;
    let v;
    if (ay >= ax && ay >= az) {
      u = pos.getX(i);
      v = pos.getZ(i);
    } else if (ax >= az) {
      u = pos.getZ(i);
      v = pos.getY(i);
    } else {
      u = pos.getX(i);
      v = pos.getY(i);
    }
    uv.setXY(i, u / tile, v / tile);
  }
  uv.needsUpdate = true;
  return geometry;
}

export function makeGrassTexture(base, size = 256) {
  const c = makeCanvas(size);
  const ctx = c.getContext('2d');
  const { r, g, b } = rgb(base);
  ctx.fillStyle = `rgb(${r},${g},${b})`;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 900; i++) {
    const light = Math.random();
    ctx.fillStyle =
      light > 0.5
        ? `rgba(${r + 26},${g + 30},${b + 18},${Math.random() * 0.35})`
        : `rgba(${Math.max(0, r - 22)},${Math.max(0, g - 20)},${Math.max(0, b - 16)},${Math.random() * 0.35})`;
    ctx.fillRect(Math.random() * size, Math.random() * size, Math.random() * 3 + 1, Math.random() * 3 + 1);
  }
  grain(ctx, size, 14);
  return finish(c, { repeat: [80, 80] });
}
