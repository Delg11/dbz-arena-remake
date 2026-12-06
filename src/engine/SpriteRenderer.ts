import type {
  AnimationData,
  AnimationDirectionData,
  FrameMeta,
  LoadedSpriteSheet,
} from "../assets/types";

export interface WorldPoint {
  x: number;
  y: number;
}

export function resolveDirection(
  anim: AnimationData | undefined,
  desiredDir: number
): { dir: number; data: AnimationDirectionData } | null {
  if (!anim) return null;
  const exact = anim.directions[String(desiredDir)];
  if (exact && exact.frames.length > 0) {
    return { dir: desiredDir, data: exact };
  }

  const keys = Object.keys(anim.directions);
  if (keys.length === 0) return null;

  let bestDir = Number(keys[0]);
  let bestDist = Infinity;
  for (const key of keys) {
    const candidate = Number(key);
    const data = anim.directions[key];
    if (!data || data.frames.length === 0) continue;
    const rawDiff = Math.abs(candidate - desiredDir) % 32;
    const dist = Math.min(rawDiff, 32 - rawDiff);
    if (dist < bestDist) {
      bestDist = dist;
      bestDir = candidate;
    }
  }

  const chosen = anim.directions[String(bestDir)];
  return chosen && chosen.frames.length > 0 ? { dir: bestDir, data: chosen } : null;
}

export function getWorldActionPoint(
  frame: FrameMeta,
  worldX: number,
  worldY: number
): WorldPoint {
  return {
    x: worldX - frame.hot_spot[0] + frame.action_point[0],
    y: worldY - frame.hot_spot[1] + frame.action_point[1],
  };
}

export function drawSpriteFrame(
  ctx: CanvasRenderingContext2D,
  sheet: LoadedSpriteSheet,
  frameId: string,
  worldX: number,
  worldY: number,
  scale = 1
): FrameMeta | null {
  const frame = sheet.data.frames[frameId];
  if (!frame) return null;

  const drawX = Math.round(worldX - frame.hot_spot[0] * scale);
  const drawY = Math.round(worldY - frame.hot_spot[1] * scale);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    sheet.image,
    frame.x,
    frame.y,
    frame.w,
    frame.h,
    drawX,
    drawY,
    Math.round(frame.w * scale),
    Math.round(frame.h * scale)
  );
  return frame;
}

function drawCrosshair(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  size = 4
): void {
  const rx = Math.round(x);
  const ry = Math.round(y);
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(rx - size, ry + 0.5);
  ctx.lineTo(rx + size + 1, ry + 0.5);
  ctx.moveTo(rx + 0.5, ry - size);
  ctx.lineTo(rx + 0.5, ry + size + 1);
  ctx.stroke();
}

export function drawDebugOverlay(
  ctx: CanvasRenderingContext2D,
  frame: FrameMeta,
  worldX: number,
  worldY: number,
  label: string,
  scale = 1
): void {
  const left = Math.round(worldX - frame.hot_spot[0] * scale);
  const top = Math.round(worldY - frame.hot_spot[1] * scale);
  const w = Math.round(frame.w * scale);
  const h = Math.round(frame.h * scale);

  ctx.save();
  ctx.strokeStyle = "rgba(255, 214, 102, 0.85)";
  ctx.lineWidth = 1;
  ctx.strokeRect(left + 0.5, top + 0.5, Math.max(1, w - 1), Math.max(1, h - 1));

  // Red crosshair at hot_spot (worldX, worldY)
  drawCrosshair(ctx, worldX, worldY, "#ff4d4f", 5);

  // Cyan crosshair at action_point
  const apX = worldX - frame.hot_spot[0] * scale + frame.action_point[0] * scale;
  const apY = worldY - frame.hot_spot[1] * scale + frame.action_point[1] * scale;
  drawCrosshair(ctx, apX, apY, "#38e8ff", 4);

  ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
  const textWidth = ctx.measureText(label).width;
  const tagX = Math.max(4, Math.round(worldX - textWidth / 2 - 4));
  const tagY = Math.max(16, top - 6);
  ctx.fillStyle = "rgba(10, 14, 20, 0.85)";
  ctx.fillRect(tagX, tagY - 11, textWidth + 8, 14);
  ctx.fillStyle = "#f0f6fc";
  ctx.fillText(label, tagX + 4, tagY);
  ctx.restore();
}
