import type { FrameMeta, LoadedSpriteSheet } from "../assets/types";
import {
  dir8ToVector,
  vectorToDir8,
  type Dir8,
  type Elevation,
} from "../engine/Collision";
import {
  drawDebugOverlay,
  drawSpriteFrame,
  resolveDirection,
} from "../engine/SpriteRenderer";

export class Projectile {
  ownerId: string;
  readonly kind: "basic" | "special";
  readonly damage: number;
  readonly radius: number;
  readonly sheet: LoadedSpriteSheet;
  dir: Dir8;
  readonly elevation: Elevation;
  readonly pierceRocks: boolean;
  readonly unblockable: boolean;
  readonly speed: number;
  vx: number;
  vy: number;

  x: number;
  y: number;
  alive = true;
  private state: "fly" | "fade" = "fly";
  private animName = "Stopped";
  private animTimer = 0;
  private frameIndex = 0;
  private age = 0;
  private readonly maxAge: number;
  private homingTarget?: { x: number; y: number; renderY: number; isDead: boolean };

  constructor(params: {
    ownerId: string;
    kind: "basic" | "special";
    sheet: LoadedSpriteSheet;
    x: number;
    y: number;
    dir: Dir8;
    elevation: Elevation;
    speed: number;
    damage: number;
    radius: number;
    maxAge: number;
    pierceRocks?: boolean;
    unblockable?: boolean;
    homingTarget?: { x: number; y: number; renderY: number; isDead: boolean };
  }) {
    this.ownerId = params.ownerId;
    this.kind = params.kind;
    this.sheet = params.sheet;
    this.x = params.x;
    this.y = params.y;
    this.dir = params.dir;
    this.elevation = params.elevation;
    this.speed = params.speed;
    this.pierceRocks = params.pierceRocks ?? false;
    this.unblockable = params.unblockable ?? false;
    this.homingTarget = params.homingTarget;
    const vec = dir8ToVector(params.dir);
    this.vx = vec.dx * params.speed;
    this.vy = vec.dy * params.speed;
    this.damage = params.damage;
    this.radius = params.radius;
    this.maxAge = params.maxAge;
  }

  reflect(newOwnerId: string): void {
    this.ownerId = newOwnerId;
    this.vx = -this.vx;
    this.vy = -this.vy;
    this.dir = vectorToDir8(this.vx, this.vy);
    this.homingTarget = undefined;
    this.age = 0;
  }

  triggerFade(): void {
    if (this.state === "fade") return;
    if (this.sheet.data.animations["Disappearing"]) {
      this.state = "fade";
      this.animName = "Disappearing";
      this.frameIndex = 0;
      this.animTimer = 0;
    } else {
      this.alive = false;
    }
  }

  get isHittable(): boolean {
    return this.alive && this.state === "fly";
  }

  update(dt: number, arenaWidth: number, arenaHeight: number): void {
    if (!this.alive) return;

    this.age += dt;
    if (this.state === "fly") {
      if (this.homingTarget && !this.homingTarget.isDead) {
        const tx = this.homingTarget.x - this.x;
        const ty = this.homingTarget.renderY - this.y;
        const dist = Math.hypot(tx, ty);
        if (dist > 4) {
          const desiredVx = (tx / dist) * this.speed;
          const desiredVy = (ty / dist) * this.speed;
          const steer = Math.min(1, 3.2 * dt);
          this.vx += (desiredVx - this.vx) * steer;
          this.vy += (desiredVy - this.vy) * steer;
          const vLen = Math.hypot(this.vx, this.vy) || 1;
          this.vx = (this.vx / vLen) * this.speed;
          this.vy = (this.vy / vLen) * this.speed;
          this.dir = vectorToDir8(this.vx, this.vy);
        }
      }

      this.x += this.vx * dt;
      this.y += this.vy * dt;
      if (
        this.age >= this.maxAge ||
        this.x < -64 ||
        this.x > arenaWidth + 64 ||
        this.y < -64 ||
        this.y > arenaHeight + 64
      ) {
        this.triggerFade();
      }
    }

    const anim = this.sheet.data.animations[this.animName];
    const resolved = resolveDirection(anim, this.dir);
    if (!resolved) {
      this.alive = false;
      return;
    }

    const frames = resolved.data.frames;
    if (frames.length <= 1) {
      if (this.state === "fade" && this.animTimer > 0.14) {
        this.alive = false;
      }
      this.animTimer += dt;
      return;
    }

    const fps = this.state === "fade" ? 18 : 12;
    this.animTimer += dt;
    while (this.animTimer >= 1 / fps) {
      this.animTimer -= 1 / fps;
      if (this.frameIndex + 1 < frames.length) {
        this.frameIndex += 1;
      } else if (this.state === "fade") {
        this.alive = false;
        return;
      } else {
        this.frameIndex = 0;
      }
    }
  }

  getCurrentFrameId(): string | null {
    const anim = this.sheet.data.animations[this.animName];
    const resolved = resolveDirection(anim, this.dir);
    if (!resolved) return null;
    const idx = Math.min(this.frameIndex, resolved.data.frames.length - 1);
    return resolved.data.frames[idx] ?? null;
  }

  render(ctx: CanvasRenderingContext2D, debug: boolean): void {
    if (!this.alive) return;
    const frameId = this.getCurrentFrameId();
    if (!frameId) return;
    const frame: FrameMeta | null = drawSpriteFrame(
      ctx,
      this.sheet,
      frameId,
      this.x,
      this.y
    );
    if (debug && frame) {
      drawDebugOverlay(
        ctx,
        frame,
        this.x,
        this.y,
        `${this.kind} Lv.${this.elevation} d${this.dir} #${frameId}`
      );
    }
  }
}

export class ImpactSpark {
  readonly sheet: LoadedSpriteSheet;
  readonly x: number;
  readonly y: number;
  alive = true;
  private timer = 0;
  private frameIndex = 0;

  constructor(sheet: LoadedSpriteSheet, x: number, y: number) {
    this.sheet = sheet;
    this.x = x;
    this.y = y;
  }

  update(dt: number): void {
    if (!this.alive) return;
    const anim = this.sheet.data.animations["Stopped"];
    const resolved = resolveDirection(anim, 0);
    if (!resolved) {
      this.alive = false;
      return;
    }
    this.timer += dt;
    const step = 1 / 20;
    while (this.timer >= step) {
      this.timer -= step;
      this.frameIndex += 1;
      if (this.frameIndex >= resolved.data.frames.length) {
        this.alive = false;
        return;
      }
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    if (!this.alive) return;
    const anim = this.sheet.data.animations["Stopped"];
    const resolved = resolveDirection(anim, 0);
    if (!resolved) return;
    const frameId = resolved.data.frames[this.frameIndex];
    if (frameId) {
      drawSpriteFrame(ctx, this.sheet, frameId, this.x, this.y);
    }
  }
}

export class TransformationAura {
  readonly sheet: LoadedSpriteSheet;
  readonly getPosition: () => { x: number; y: number };
  alive = true;
  private timer = 0;
  private frameIndex = 0;
  private readonly scale = 0.45;

  constructor(
    sheet: LoadedSpriteSheet,
    getPosition: () => { x: number; y: number }
  ) {
    this.sheet = sheet;
    this.getPosition = getPosition;
  }

  update(dt: number): void {
    if (!this.alive) return;
    const anim = this.sheet.data.animations["Stopped"];
    const resolved = resolveDirection(anim, 0);
    if (!resolved) {
      this.alive = false;
      return;
    }
    this.timer += dt;
    const step = 1 / 18;
    while (this.timer >= step) {
      this.timer -= step;
      this.frameIndex += 1;
      if (this.frameIndex >= resolved.data.frames.length) {
        this.alive = false;
        return;
      }
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    if (!this.alive) return;
    const anim = this.sheet.data.animations["Stopped"];
    const resolved = resolveDirection(anim, 0);
    if (!resolved) return;
    const frameId = resolved.data.frames[this.frameIndex];
    if (frameId) {
      const pos = this.getPosition();
      ctx.save();
      ctx.globalAlpha = 0.85;
      drawSpriteFrame(ctx, this.sheet, frameId, pos.x, pos.y, this.scale);
      ctx.restore();
    }
  }
}

export class AreaEffect {
  readonly sheet: LoadedSpriteSheet;
  readonly animName: string;
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly fps: number;
  alive = true;
  private timer = 0;
  private frameIndex = 0;

  constructor(params: {
    sheet: LoadedSpriteSheet;
    animName?: string;
    x: number;
    y: number;
    scale?: number;
    fps?: number;
  }) {
    this.sheet = params.sheet;
    this.animName =
      params.animName ??
      (params.sheet.data.animations["Stopped"] ? "Stopped" : "Disappearing");
    this.x = params.x;
    this.y = params.y;
    this.scale = params.scale ?? 0.75;
    this.fps = params.fps ?? 18;
  }

  update(dt: number): void {
    if (!this.alive) return;
    const anim = this.sheet.data.animations[this.animName];
    const resolved = resolveDirection(anim, 0);
    if (!resolved) {
      this.alive = false;
      return;
    }
    this.timer += dt;
    while (this.timer >= 1 / this.fps) {
      this.timer -= 1 / this.fps;
      this.frameIndex += 1;
      if (this.frameIndex >= resolved.data.frames.length) {
        this.alive = false;
        return;
      }
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    if (!this.alive) return;
    const anim = this.sheet.data.animations[this.animName];
    const resolved = resolveDirection(anim, 0);
    if (!resolved) return;
    const frameId = resolved.data.frames[this.frameIndex];
    if (frameId) {
      ctx.save();
      ctx.globalAlpha = 0.9;
      drawSpriteFrame(ctx, this.sheet, frameId, this.x, this.y, this.scale);
      ctx.restore();
    }
  }
}
