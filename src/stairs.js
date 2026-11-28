// 生成一段楼梯斜坡（Ramp），返回斜坡几何描述（用于视觉 + 碰撞体 + 跨层辅助）
// rise: 竖直落差；run: 水平长度；dir: +1 沿 +x 上升，-1 沿 -x 上升
export function buildStairs({ startX, startY, startZ, dir, rise = 3, run = 4.5, width = 3, thick = 0.3 }) {
  const x0 = startX; // 低端水平位置
  const x1 = startX + dir * run; // 高端水平位置（dir=-1 时 x1<x0）
  return {
    size: [Math.hypot(run, rise), thick, width],
    position: [startX + run / 2, startY + rise / 2, startZ],
    rotationZ: dir > 0 ? Math.atan2(rise, run) : -Math.atan2(rise, run),
    ramp: {
      x0, x1, // 低端→高端水平范围
      y0: startY, // 低端高度
      y1: startY + rise, // 高端高度
      z0: startZ - width / 2,
      z1: startZ + width / 2,
      rising: dir > 0,
    },
  };
}

// 计算斜坡在水平 x 处的顶面高度（线性插值）
export function rampHeightAt(ramp, x) {
  const t = Math.max(0, Math.min(1, (x - ramp.x0) / (ramp.x1 - ramp.x0)));
  return ramp.y0 + t * (ramp.y1 - ramp.y0);
}
