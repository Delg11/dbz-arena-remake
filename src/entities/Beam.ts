import type { FrameMeta, LoadedSpriteSheet } from "../assets/types";
import {
  dir8ToVector,
  isCardinalDir,
  rayHitRectDistance,
  vectorToDir8,
  type Dir8,
  type Elevation,
  type RockRect,
} from "../engine/Collision";
import { drawSpriteFrame, resolveDirection } from "../engine/SpriteRenderer";

export class Beam {
  readonly ownerId: string;
  readonly sheet: LoadedSpriteSheet;
  readonly originX: number;
  readonly originY: number;
  dir: Dir8;
  readonly elevation: Elevation;
  readonly damage: number;
  readonly halfWidth = 18;

  alive = true;
  hasHit = false;
  inClash = false;
  hitPoint: { x: number; y: number } | null = null;

  private dx: number;
  private dy: number;
  private angle: number;
  private steered = false;
  private readonly arenaWidth: number;
  private readonly arenaHeight: number;
  private readonly rocks: readonly RockRect[];
  private length = 0;
  private maxLength: number;
  private blockedByRock = false;
  private rockImpactPending = false;
  private elapsed = 0;
  private readonly extendSpeed = 1350;
  private totalDuration = 0.65;
  private readonly fadeDuration = 0.16;

  constructor(params: {
    ownerId: string;
    sheet: LoadedSpriteSheet;
    originX: number;
    originY: number;
    dir: Dir8;
    elevation: Elevation;
    arenaWidth: number;
    arenaHeight: number;
    rocks: readonly RockRect[];
    damage?: number;
  }) {
    this.ownerId = params.ownerId;
    this.sheet = params.sheet;
    this.originX = params.originX;
    this.originY = params.originY;
    this.dir = params.dir;
    this.elevation = params.elevation;
    this.damage = params.damage ?? 25;
    this.arenaWidth = params.arenaWidth;
    this.arenaHeight = params.arenaHeight;
    this.rocks = params.rocks;

    const vec = dir8ToVector(params.dir);
    this.dx = vec.dx;
    this.dy = vec.dy;
    this.angle = Math.atan2(this.dy, this.dx);
    this.maxLength = this.computeMaxLength();
  }

  private computeMaxLength(): number {
    this.blockedByRock = false;
    const distX =
      Math.abs(this.dx) > 1e-6
        ? ((this.dx > 0 ? this.arenaWidth + 40 : -40) - this.originX) /
          this.dx
        : Infinity;
    const distY =
      Math.abs(this.dy) > 1e-6
        ? ((this.dy > 0 ? this.arenaHeight + 40 : -40) - this.originY) /
          this.dy
        : Infinity;
    let edgeDist = Math.max(80, Math.min(distX, distY));

    if (this.elevation === 0) {
      for (const rock of this.rocks) {
        if (rock.destroyed) continue;
        const hitDist = rayHitRectDistance(
          this.originX,
          this.originY,
          this.dx,
          this.dy,
          edgeDist,
          8,
          rock
        );
        if (hitDist !== null && hitDist < edgeDist) {
          edgeDist = Math.max(16, hitDist);
          this.blockedByRock = true;
        }
      }
    }
    return edgeDist;
  }

  get dirVec(): { dx: number; dy: number } {
    return { dx: this.dx, dy: this.dy };
  }

  get currentAngle(): number {
    return this.angle;
  }

  get wasSteered(): boolean {
    return this.steered;
  }

  get currentLength(): number {
    return this.length;
  }

  get lifeRatio(): number {
    return Math.min(1, this.elapsed / this.totalDuration);
  }

  get tipPoint(): { x: number; y: number } {
    return {
      x: this.originX + this.dx * this.length,
      y: this.originY + this.dy * this.length,
    };
  }

  steer(sx: number, sy: number, dt: number): void {
    if (!this.alive || this.inClash || this.hasHit || (sx === 0 && sy === 0)) {
      return;
    }
    const targetAngle = Math.atan2(sy, sx);
    const diff = Math.atan2(
      Math.sin(targetAngle - this.angle),
      Math.cos(targetAngle - this.angle)
    );
    if (Math.abs(diff) < 1e-3) return;

    const maxStep = 2.3 * dt;
    if (Math.abs(diff) <= maxStep) {
      this.angle = targetAngle;
    } else {
      this.angle += Math.sign(diff) * maxStep;
    }

    this.dx = Math.cos(this.angle);
    this.dy = Math.sin(this.angle);
    const snapX = Math.abs(this.dx) > 0.38 ? Math.sign(this.dx) : 0;
    const snapY = Math.abs(this.dy) > 0.38 ? Math.sign(this.dy) : 0;
    this.dir = vectorToDir8(snapX, snapY);
    this.steered = true;

    this.maxLength = this.computeMaxLength();
    this.length = Math.min(this.length, this.maxLength);
  }

  applyNetSnapshot(params: {
    angle: number;
    dir: Dir8;
    length: number;
    inClash: boolean;
    steered: boolean;
    lifeRatio: number;
  }): void {
    this.angle = params.angle;
    this.dx = Math.cos(params.angle);
    this.dy = Math.sin(params.angle);
    this.dir = params.dir;
    this.length = params.length;
    this.maxLength = Math.max(params.length, this.maxLength);
    this.inClash = params.inClash;
    this.steered = params.steered;
    this.elapsed = params.lifeRatio * this.totalDuration;
    this.alive = true;
  }

  setClashLength(pointX: number, pointY: number): void {
    this.inClash = true;
    this.blockedByRock = false;
    this.rockImpactPending = false;
    const dist = Math.max(
      20,
      (pointX - this.originX) * this.dx + (pointY - this.originY) * this.dy
    );
    this.length = dist;
    this.maxLength = dist;
    this.totalDuration = Math.min(3.5, Math.max(this.totalDuration, this.elapsed + 0.35));
  }

  releaseClashWin(): void {
    this.inClash = false;
    this.maxLength = Math.max(this.maxLength, 900);
    this.totalDuration = this.elapsed + 0.45;
  }

  private getFlareAhead(originFrame: FrameMeta, renderDir: Dir8): number {
    switch (renderDir) {
      case 0:
        return Math.max(8, originFrame.w - originFrame.hot_spot[0]);
      case 16:
        return Math.max(8, originFrame.hot_spot[0]);
      case 8:
        return Math.max(8, originFrame.hot_spot[1]);
      case 24:
        return Math.max(8, originFrame.h - originFrame.hot_spot[1]);
      default:
        return Math.max(8, originFrame.w - originFrame.hot_spot[0]);
    }
  }

  update(dt: number): void {
    if (!this.alive) return;
    this.elapsed += dt;
    if (!this.inClash) {
      const prevLength = this.length;
      this.length = Math.min(this.maxLength, this.length + this.extendSpeed * dt);

      if (
        this.blockedByRock &&
        !this.hasHit &&
        prevLength < this.maxLength &&
        this.length >= this.maxLength
      ) {
        this.rockImpactPending = true;
        this.blockedByRock = false;
      }
    }

    if (this.elapsed >= this.totalDuration) {
      this.alive = false;
    }
  }

  consumeRockImpact(): { x: number; y: number } | null {
    if (!this.rockImpactPending) return null;
    this.rockImpactPending = false;
    return this.tipPoint;
  }

  checkTargetHit(
    targetX: number,
    targetY: number,
    targetRadius: number,
    targetElevation: Elevation
  ): boolean {
    if (this.hasHit || this.inClash || !this.alive || targetElevation !== this.elevation) {
      return false;
    }

    const rx = targetX - this.originX;
    const ry = targetY - this.originY;
    const forward = rx * this.dx + ry * this.dy;
    const lateral = Math.abs(rx * -this.dy + ry * this.dx);

    if (
      forward >= -targetRadius &&
      forward <= this.length + targetRadius &&
      lateral <= this.halfWidth + targetRadius
    ) {
      this.hasHit = true;
      this.blockedByRock = false;
      this.rockImpactPending = false;
      const clampedDist = Math.max(24, forward);
      this.maxLength = clampedDist;
      this.length = Math.min(this.length, clampedDist);
      this.hitPoint = {
        x: this.originX + this.dx * clampedDist,
        y: this.originY + this.dy * clampedDist,
      };
      return true;
    }
    return false;
  }

  render(ctx: CanvasRenderingContext2D, debug: boolean): void {
    if (!this.alive) return;

    const cardinal = isCardinalDir(this.dir) && !this.steered;
    const spriteDir: Dir8 = cardinal ? this.dir : 0;

    const stopped = resolveDirection(
      this.sheet.data.animations["Stopped"],
      spriteDir
    );
    if (!stopped) return;

    const originFrameId = stopped.data.frames[0];
    const segFrameId = stopped.data.frames[1] ?? stopped.data.frames[0];
    const originFrame = this.sheet.data.frames[originFrameId];
    const segFrame = this.sheet.data.frames[segFrameId];
    if (!originFrame || !segFrame) return;

    const remaining = this.totalDuration - this.elapsed;
    const alpha =
      remaining < this.fadeDuration
        ? Math.max(0, remaining / this.fadeDuration)
        : 1;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.imageSmoothingEnabled = false;

    const startDist = Math.max(12, this.getFlareAhead(originFrame, spriteDir) - 10);
    const beamSpan = Math.max(0, this.length - startDist);
    const burst = resolveDirection(
      this.sheet.data.animations["Disappearing"],
      spriteDir
    );

    if (cardinal) {
      drawSpriteFrame(ctx, this.sheet, originFrameId, this.originX, this.originY);

      if (beamSpan > 0) {
        if (this.dir === 0 || this.dir === 16) {
          const step = Math.max(1, segFrame.w);
          const drawY = Math.round(this.originY - segFrame.hot_spot[1]);
          let covered = 0;
          while (covered < beamSpan) {
            const pieceW = Math.min(step, Math.ceil(beamSpan - covered));
            const sx =
              this.dir === 0
                ? segFrame.x
                : segFrame.x + (segFrame.w - pieceW);
            const dx =
              this.dir === 0
                ? Math.round(this.originX + startDist + covered)
                : Math.round(this.originX - startDist - covered - pieceW);
            ctx.drawImage(
              this.sheet.image,
              sx,
              segFrame.y,
              pieceW,
              segFrame.h,
              dx,
              drawY,
              pieceW,
              segFrame.h
            );
            covered += pieceW;
          }
        } else {
          const step = Math.max(1, segFrame.h);
          const drawX = Math.round(this.originX - segFrame.hot_spot[0]);
          let covered = 0;
          while (covered < beamSpan) {
            const pieceH = Math.min(step, Math.ceil(beamSpan - covered));
            const sy =
              this.dir === 24
                ? segFrame.y
                : segFrame.y + (segFrame.h - pieceH);
            const dy =
              this.dir === 24
                ? Math.round(this.originY + startDist + covered)
                : Math.round(this.originY - startDist - covered - pieceH);
            ctx.drawImage(
              this.sheet.image,
              segFrame.x,
              sy,
              segFrame.w,
              pieceH,
              drawX,
              dy,
              segFrame.w,
              pieceH
            );
            covered += pieceH;
          }
        }
      }

      if (burst && burst.data.frames[0] && this.length > 16) {
        const tip = this.tipPoint;
        drawSpriteFrame(ctx, this.sheet, burst.data.frames[0], tip.x, tip.y);
      }
    } else {
      ctx.translate(Math.round(this.originX), Math.round(this.originY));
      ctx.rotate(Math.atan2(this.dy, this.dx));

      drawSpriteFrame(ctx, this.sheet, originFrameId, 0, 0);

      if (beamSpan > 0) {
        const step = Math.max(1, segFrame.w);
        const drawY = Math.round(-segFrame.hot_spot[1]);
        let covered = 0;
        while (covered < beamSpan) {
          const pieceW = Math.min(step, Math.ceil(beamSpan - covered));
          ctx.drawImage(
            this.sheet.image,
            segFrame.x,
            segFrame.y,
            pieceW,
            segFrame.h,
            Math.round(startDist + covered),
            drawY,
            pieceW,
            segFrame.h
          );
          covered += pieceW;
        }
      }

      if (burst && burst.data.frames[0] && this.length > 16) {
        drawSpriteFrame(ctx, this.sheet, burst.data.frames[0], this.length, 0);
      }
    }

    ctx.restore();

    if (debug) {
      this.renderDebug(ctx, this.tipPoint);
    }
  }

  private renderDebug(
    ctx: CanvasRenderingContext2D,
    tip: { x: number; y: number }
  ): void {
    ctx.save();
    ctx.strokeStyle = "rgba(255, 214, 102, 0.9)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(this.originX, this.originY);
    ctx.lineTo(tip.x, tip.y);
    ctx.stroke();

    ctx.fillStyle = "#ff4d4f";
    ctx.fillRect(Math.round(this.originX) - 3, Math.round(this.originY) - 3, 6, 6);
    ctx.fillStyle = "#38e8ff";
    ctx.fillRect(Math.round(tip.x) - 3, Math.round(tip.y) - 3, 6, 6);

    ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillStyle = "rgba(10, 14, 20, 0.85)";
    const label = `beam Lv.${this.elevation} d${this.dir}`;
    const w = ctx.measureText(label).width;
    ctx.fillRect(Math.round(tip.x - w / 2 - 4), Math.round(tip.y - 22), w + 8, 14);
    ctx.fillStyle = "#f0f6fc";
    ctx.fillText(label, Math.round(tip.x - w / 2), Math.round(tip.y - 11));
    ctx.restore();
  }
}
