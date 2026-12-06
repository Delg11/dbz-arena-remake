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

export class GenkiOrb {
  readonly ownerId: string;
  readonly kind: "genki_dama" | "supernova";
  readonly damage: number;
  readonly blastRadius: number;
  readonly elevation: Elevation;

  x: number;
  y: number;
  targetX: number;
  targetY: number;
  alive = true;

  private phase: "charge" | "fly" = "charge";
  private chargeElapsed = 0;
  private readonly chargeDuration: number;
  private readonly speed: number;
  private radius = 10;
  private readonly maxRadius: number;
  private pulse = 0;
  private readonly getCasterPos?: () => { x: number; y: number };

  constructor(params: {
    ownerId: string;
    kind: "genki_dama" | "supernova";
    x: number;
    y: number;
    targetX: number;
    targetY: number;
    elevation: Elevation;
    damage: number;
    blastRadius?: number;
    chargeDuration?: number;
    speed?: number;
    maxRadius?: number;
    getCasterPos?: () => { x: number; y: number };
  }) {
    this.ownerId = params.ownerId;
    this.kind = params.kind;
    this.x = params.x;
    this.y = params.y;
    this.targetX = params.targetX;
    this.targetY = params.targetY;
    this.elevation = params.elevation;
    this.damage = params.damage;
    this.blastRadius = params.blastRadius ?? 108;
    this.chargeDuration = params.chargeDuration ?? 0.75;
    this.speed = params.speed ?? 235;
    this.maxRadius = params.maxRadius ?? 42;
    this.getCasterPos = params.getCasterPos;
  }

  get currentRadius(): number {
    return this.radius;
  }

  applyNetRadius(radius: number): void {
    this.radius = radius;
    this.pulse += 0.25;
  }

  get isFlying(): boolean {
    return this.phase === "fly";
  }

  update(dt: number, arenaWidth: number, arenaHeight: number): "none" | "detonate" {
    if (!this.alive) return "none";
    this.pulse += dt * 12;

    if (this.phase === "charge") {
      this.chargeElapsed += dt;
      if (this.getCasterPos) {
        const pos = this.getCasterPos();
        this.x = pos.x;
        this.y = pos.y - 44;
      }
      const p = Math.min(1, this.chargeElapsed / this.chargeDuration);
      this.radius = 10 + (this.maxRadius - 10) * p;
      if (p >= 1) {
        this.phase = "fly";
      }
      return "none";
    }

    const dx = this.targetX - this.x;
    const dy = this.targetY - this.y;
    const dist = Math.hypot(dx, dy);
    const step = this.speed * dt;
    if (dist <= step + 8) {
      this.x = this.targetX;
      this.y = this.targetY;
      this.alive = false;
      return "detonate";
    }
    this.x += (dx / dist) * step;
    this.y += (dy / dist) * step;

    if (
      this.x < -80 ||
      this.x > arenaWidth + 80 ||
      this.y < -80 ||
      this.y > arenaHeight + 80
    ) {
      this.alive = false;
      return "detonate";
    }
    return "none";
  }

  render(ctx: CanvasRenderingContext2D): void {
    if (!this.alive) return;
    const r = this.radius + Math.sin(this.pulse) * 2.5;
    const isGenki = this.kind === "genki_dama";
    const outerColor = isGenki ? "rgba(56, 189, 248, 0.35)" : "rgba(255, 107, 53, 0.38)";
    const midColor = isGenki ? "rgba(125, 211, 252, 0.78)" : "rgba(255, 169, 77, 0.82)";
    const coreColor = isGenki ? "#f0f9ff" : "#fff4e6";

    ctx.save();
    ctx.fillStyle = outerColor;
    ctx.beginPath();
    ctx.arc(this.x, this.y, r * 1.32, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = midColor;
    ctx.beginPath();
    ctx.arc(this.x, this.y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = coreColor;
    ctx.beginPath();
    ctx.arc(this.x, this.y, r * 0.62, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = isGenki ? "#e0f2fe" : "#ffd8a8";
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i += 1) {
      const ang = this.pulse * 0.45 + (i * Math.PI) / 2;
      const sx = this.x + Math.cos(ang) * (r * 1.15);
      const sy = this.y + Math.sin(ang) * (r * 1.15);
      ctx.beginPath();
      ctx.arc(sx, sy, 3, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }
}

export class GuidedReticle {
  readonly ownerId: string;
  readonly kind: "death_beam" | "supernova";
  readonly damage: number;
  readonly radius: number;
  readonly elevation: Elevation;
  readonly duration: number;

  x: number;
  y: number;
  elapsed = 0;
  alive = true;

  private readonly speed = 215;

  constructor(params: {
    ownerId: string;
    kind: "death_beam" | "supernova";
    x: number;
    y: number;
    elevation: Elevation;
    damage: number;
    radius: number;
    duration?: number;
  }) {
    this.ownerId = params.ownerId;
    this.kind = params.kind;
    this.x = params.x;
    this.y = params.y;
    this.elevation = params.elevation;
    this.damage = params.damage;
    this.radius = params.radius;
    this.duration = params.duration ?? 1.8;
  }

  get progress(): number {
    return Math.min(1, this.elapsed / this.duration);
  }

  applyNetProgress(progress: number): void {
    this.elapsed = progress * this.duration;
  }

  update(
    dt: number,
    steerX: number,
    steerY: number,
    arenaWidth: number,
    arenaHeight: number,
    triggerNow: boolean
  ): boolean {
    if (!this.alive) return false;
    this.elapsed += dt;

    if (steerX !== 0 || steerY !== 0) {
      const len = Math.hypot(steerX, steerY) || 1;
      this.x += (steerX / len) * this.speed * dt;
      this.y += (steerY / len) * this.speed * dt;
      this.x = Math.max(24, Math.min(arenaWidth - 24, this.x));
      this.y = Math.max(56, Math.min(arenaHeight - 24, this.y));
    }

    if (this.elapsed >= this.duration || (triggerNow && this.elapsed >= 0.35)) {
      this.alive = false;
      return true;
    }
    return false;
  }

  render(ctx: CanvasRenderingContext2D): void {
    if (!this.alive) return;
    const p = this.progress;
    const isSuper = this.kind === "supernova";
    const color = isSuper ? "#ff922b" : "#e599f7";
    const fill = isSuper ? "rgba(255, 107, 53, 0.22)" : "rgba(229, 153, 247, 0.2)";

    ctx.save();
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
    ctx.fill();

    // Outer shrinking ring showing exact blast area
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
    ctx.stroke();

    const innerR = Math.max(4, this.radius * (1 - p));
    ctx.strokeStyle = "#ffd43b";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(this.x, this.y, innerR, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * (1 - p));
    ctx.stroke();

    // Crosshair
    ctx.beginPath();
    ctx.moveTo(this.x - 10, this.y);
    ctx.lineTo(this.x + 10, this.y);
    ctx.moveTo(this.x, this.y - 10);
    ctx.lineTo(this.x, this.y + 10);
    ctx.stroke();

    ctx.font = "bold 11px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.fillStyle = "#fff";
    ctx.fillText(isSuper ? "SUPERNOVA" : "ALVO GUIADO", this.x, this.y - this.radius - 6);
    ctx.restore();
  }
}

export interface FloatingText {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  timer: number;
  maxTimer: number;
}
