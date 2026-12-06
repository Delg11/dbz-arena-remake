export type Elevation = 0 | 1;
export type CardinalDir = 0 | 8 | 16 | 24;
export type Dir8 = 0 | 4 | 8 | 12 | 16 | 20 | 24 | 28;

export interface RockRect {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  destroyed: boolean;
}

const DIAG = Math.SQRT1_2;

export function dir8ToVector(dir: Dir8): { dx: number; dy: number } {
  switch (dir) {
    case 0:
      return { dx: 1, dy: 0 };
    case 4:
      return { dx: DIAG, dy: -DIAG };
    case 8:
      return { dx: 0, dy: -1 };
    case 12:
      return { dx: -DIAG, dy: -DIAG };
    case 16:
      return { dx: -1, dy: 0 };
    case 20:
      return { dx: -DIAG, dy: DIAG };
    case 24:
      return { dx: 0, dy: 1 };
    case 28:
      return { dx: DIAG, dy: DIAG };
  }
}

export function vectorToDir8(mx: number, my: number): Dir8 {
  if (mx > 0 && my < 0) return 4;
  if (mx < 0 && my < 0) return 12;
  if (mx < 0 && my > 0) return 20;
  if (mx > 0 && my > 0) return 28;
  if (mx > 0) return 0;
  if (my < 0) return 8;
  if (mx < 0) return 16;
  return 24;
}

export function isCardinalDir(dir: Dir8): dir is CardinalDir {
  return dir === 0 || dir === 8 || dir === 16 || dir === 24;
}

export function pointInRect(x: number, y: number, rect: RockRect): boolean {
  return (
    x >= rect.x &&
    x <= rect.x + rect.w &&
    y >= rect.y &&
    y <= rect.y + rect.h
  );
}

export function isPointOnAnyRock(
  x: number,
  y: number,
  rocks: readonly RockRect[]
): boolean {
  for (const rock of rocks) {
    if (!rock.destroyed && pointInRect(x, y, rock)) return true;
  }
  return false;
}

export function circleIntersectsRect(
  cx: number,
  cy: number,
  r: number,
  rect: RockRect
): boolean {
  const nearestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const nearestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - nearestX;
  const dy = cy - nearestY;
  return dx * dx + dy * dy <= r * r;
}

export function resolveCircleRectPush(
  cx: number,
  cy: number,
  r: number,
  rect: RockRect
): { x: number; y: number } | null {
  const nearestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const nearestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - nearestX;
  const dy = cy - nearestY;
  const distSq = dx * dx + dy * dy;

  if (distSq >= r * r) {
    return null;
  }

  if (distSq > 0.0001) {
    const dist = Math.sqrt(distSq);
    const overlap = r - dist;
    return {
      x: cx + (dx / dist) * overlap,
      y: cy + (dy / dist) * overlap,
    };
  }

  // Center is inside rect: push out along shallowest axis
  const leftPen = cx - rect.x;
  const rightPen = rect.x + rect.w - cx;
  const topPen = cy - rect.y;
  const bottomPen = rect.y + rect.h - cy;
  const minPen = Math.min(leftPen, rightPen, topPen, bottomPen);

  if (minPen === leftPen) return { x: rect.x - r, y: cy };
  if (minPen === rightPen) return { x: rect.x + rect.w + r, y: cy };
  if (minPen === topPen) return { x: cx, y: rect.y - r };
  return { x: cx, y: rect.y + rect.h + r };
}

export function rayHitRectDistance(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  maxDist: number,
  pad: number,
  rect: RockRect
): number | null {
  const minX = rect.x - pad;
  const maxX = rect.x + rect.w + pad;
  const minY = rect.y - pad;
  const maxY = rect.y + rect.h + pad;

  let tMin = 0;
  let tMax = maxDist;

  if (Math.abs(dx) < 1e-6) {
    if (ox < minX || ox > maxX) return null;
  } else {
    const invDx = 1 / dx;
    let t1 = (minX - ox) * invDx;
    let t2 = (maxX - ox) * invDx;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  if (Math.abs(dy) < 1e-6) {
    if (oy < minY || oy > maxY) return null;
  } else {
    const invDy = 1 / dy;
    let t1 = (minY - oy) * invDy;
    let t2 = (maxY - oy) * invDy;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    tMin = Math.max(tMin, t1);
    tMax = Math.min(tMax, t2);
    if (tMin > tMax) return null;
  }

  return tMin >= 0 && tMin <= maxDist ? tMin : null;
}
