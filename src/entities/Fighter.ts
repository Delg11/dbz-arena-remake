import type {
  FrameMeta,
  LoadedSpriteSheet,
  PassiveType,
  SpecialType,
  UltimateType,
} from "../assets/types";
import {
  dir8ToVector,
  isPointOnAnyRock,
  resolveCircleRectPush,
  vectorToDir8,
  type CardinalDir,
  type Dir8,
  type Elevation,
  type RockRect,
} from "../engine/Collision";
import type { InputReader } from "../engine/Input";
import type { SoundManager } from "../engine/SoundManager";
import type { NetFighterSnap } from "../net/PeerManager";
import {
  drawDebugOverlay,
  drawSpriteFrame,
  getWorldActionPoint,
  resolveDirection,
} from "../engine/SpriteRenderer";
import { Beam } from "./Beam";
import { Projectile } from "./Projectile";

export interface FighterControls {
  up: readonly string[];
  down: readonly string[];
  left: readonly string[];
  right: readonly string[];
  attack: readonly string[];
  special: readonly string[];
  fly: readonly string[];
  jump: readonly string[];
  transform: readonly string[];
  charge: readonly string[];
  teleport: readonly string[];
  guard: readonly string[];
  ultimate: readonly string[];
}

export interface FighterConfig {
  id: string;
  label: string;
  superLabel: string;
  portraitFrame: string;
  specialType: SpecialType;
  specialName: string;
  ultimateType: UltimateType;
  ultimateName: string;
  passiveType: PassiveType;
  maxHp: number;
  speedMult: number;
  powerMult: number;
  sheet: LoadedSpriteSheet;
  superSheet: LoadedSpriteSheet;
  basicProjectileSheet: LoadedSpriteSheet;
  beamSheet: LoadedSpriteSheet;
  chargeAuraSheet: LoadedSpriteSheet;
  energiaSheet: LoadedSpriteSheet;
  specialVoiceSfx: string;
  startX: number;
  startY: number;
  startDir: CardinalDir;
  controls: FighterControls;
  accentColor: string;
}

type FighterState =
  | "idle"
  | "walk"
  | "fly"
  | "attack"
  | "special"
  | "ultimate"
  | "transform"
  | "charge"
  | "guard"
  | "stun"
  | "ko";

export interface SpecialEffectEvent {
  type: "shield" | "guided_beam";
  fighter: Fighter;
  x: number;
  y: number;
  damage: number;
}

export interface UltimateEffectEvent {
  type: UltimateType;
  fighter: Fighter;
  x: number;
  y: number;
  aimDir: Dir8;
  damage: number;
}

export class Fighter {
  readonly id: string;
  readonly label: string;
  readonly superLabel: string;
  readonly portraitFrame: string;
  readonly specialType: SpecialType;
  readonly specialName: string;
  readonly ultimateType: UltimateType;
  readonly ultimateName: string;
  readonly passiveType: PassiveType;
  readonly maxHp: number;
  readonly speedMult: number;
  readonly powerMult: number;
  readonly sheet: LoadedSpriteSheet;
  readonly superSheet: LoadedSpriteSheet;
  readonly basicProjectileSheet: LoadedSpriteSheet;
  readonly beamSheet: LoadedSpriteSheet;
  readonly chargeAuraSheet: LoadedSpriteSheet;
  readonly energiaSheet: LoadedSpriteSheet;
  readonly specialVoiceSfx: string;
  readonly controls: FighterControls;
  readonly accentColor: string;
  readonly hitRadius = 14;
  readonly bodyRadius = 11;

  x: number;
  y: number;
  dir: CardinalDir;
  aimDir: Dir8;
  elevation: Elevation = 0;
  isFlying = false;
  onRock = false;
  isSuperSaiyan = false;
  isCharging = false;
  isGuarding = false;
  isDead = false;
  isGuiding = false;

  hp: number;
  ki = 40;
  readonly maxKi = 100;

  private state: FighterState = "idle";
  private animName = "Stopped";
  private frameIndex = 0;
  private animTimer = 0;
  private stateTimer = 0;
  private basicCooldown = 0;
  private specialCooldown = 0;
  private ultimateCooldown = 0;
  private teleportCooldown = 0;
  private transformCooldown = 0;
  private flySfxCooldown = 0;
  private chargeSfxCooldown = 0;
  private chargeAnimTimer = 0;
  private guardElapsed = 0;
  private stunTimer = 0;
  private hitFlashTimer = 0;
  private visualHeight = 0;
  private jumpZ = 0;
  private jumpVz = 0;
  private knockVx = 0;
  private knockVy = 0;
  private afterimage: { x: number; y: number; frameId: string; timer: number } | null =
    null;
  private pendingShot: "basic" | "special" | null = null;

  constructor(config: FighterConfig) {
    this.id = config.id;
    this.label = config.label;
    this.superLabel = config.superLabel;
    this.portraitFrame = config.portraitFrame;
    this.specialType = config.specialType;
    this.specialName = config.specialName;
    this.ultimateType = config.ultimateType;
    this.ultimateName = config.ultimateName;
    this.passiveType = config.passiveType;
    this.maxHp = config.maxHp;
    this.hp = config.maxHp;
    this.speedMult = config.speedMult;
    this.powerMult = config.powerMult;
    this.sheet = config.sheet;
    this.superSheet = config.superSheet;
    this.basicProjectileSheet = config.basicProjectileSheet;
    this.beamSheet = config.beamSheet;
    this.chargeAuraSheet = config.chargeAuraSheet;
    this.energiaSheet = config.energiaSheet;
    this.specialVoiceSfx = config.specialVoiceSfx;
    this.x = config.startX;
    this.y = config.startY;
    this.dir = config.startDir;
    this.aimDir = config.startDir;
    this.controls = config.controls;
    this.accentColor = config.accentColor;
  }

  private get activeSheet(): LoadedSpriteSheet {
    return this.isSuperSaiyan ? this.superSheet : this.sheet;
  }

  get isJumping(): boolean {
    return this.jumpZ > 0 || this.jumpVz > 0;
  }

  get isPerfectGuard(): boolean {
    return this.isGuarding && this.guardElapsed <= 0.18;
  }

  get canUseUltimate(): boolean {
    return !this.isDead && this.ki >= 75 && this.ultimateCooldown <= 0;
  }

  get isStunned(): boolean {
    return this.stunTimer > 0;
  }

  get effectivePowerMult(): number {
    let mult = this.powerMult * (this.isSuperSaiyan ? 1.45 : 1);
    if (this.passiveType === "zenkai" && this.hp < this.maxHp * 0.5) {
      mult *= 1.15;
    }
    if (this.passiveType === "rage" && this.hp < this.maxHp * 0.4) {
      mult *= 1.28;
    }
    return mult;
  }

  applyStun(duration: number): void {
    if (this.isDead) return;
    this.stunTimer = Math.max(this.stunTimer, duration);
    this.isCharging = false;
    this.isGuarding = false;
    this.isGuiding = false;
    this.state = "stun";
    this.setAnim("Stopped");
  }

  get renderY(): number {
    const h = this.visualHeight;
    const smooth = h * h * (3 - 2 * h);
    return this.y - 12 * smooth - this.jumpZ;
  }

  applyKnockback(vx: number, vy: number): void {
    const kbMult = this.passiveType === "tyrant" ? 0.65 : 1;
    this.knockVx += vx * kbMult;
    this.knockVy += vy * kbMult;
  }

  takeDamage(amount: number, knockX = 0, knockY = 0, unblockable = false): number {
    if (this.isDead) return 0;
    const mitigated =
      this.isGuarding && !unblockable ? Math.max(1, Math.round(amount * 0.3)) : amount;
    const knockScale = this.isGuarding && !unblockable ? 0.35 : 1;
    this.hp = Math.max(0, this.hp - mitigated);
    this.hitFlashTimer = 0.16;
    if (knockX !== 0 || knockY !== 0) {
      this.applyKnockback(knockX * knockScale, knockY * knockScale);
    }
    if (this.hp === 0) {
      this.isDead = true;
      this.isCharging = false;
      this.isGuarding = false;
      this.isFlying = false;
      this.isSuperSaiyan = false;
      this.isGuiding = false;
      this.stunTimer = 0;
      this.state = "ko";
      this.setAnim(
        this.activeSheet.data.animations["Disappearing"]
          ? "Disappearing"
          : "Stopped"
      );
    }
    return mitigated;
  }

  private setAnim(name: string): void {
    const anims = this.activeSheet.data.animations;
    const resolvedName = anims[name]
      ? name
      : anims["Jumping"] && (name === "User_1" || name === "attack")
        ? "Jumping"
        : "Stopped";
    if (this.animName !== resolvedName) {
      this.animName = resolvedName;
      this.frameIndex = 0;
      this.animTimer = 0;
    }
  }

  private getCurrentFrameMeta(): { frameId: string; frame: FrameMeta } | null {
    const sheet = this.activeSheet;
    const anim =
      sheet.data.animations[this.animName] ?? sheet.data.animations["Stopped"];
    const resolved = resolveDirection(anim, this.dir);
    if (!resolved) return null;
    const idx = Math.min(this.frameIndex, resolved.data.frames.length - 1);
    const frameId = resolved.data.frames[idx];
    const frame = sheet.data.frames[frameId];
    return frame ? { frameId, frame } : null;
  }

  update(
    dt: number,
    input: InputReader,
    opponent: Fighter,
    arenaWidth: number,
    arenaHeight: number,
    rocks: readonly RockRect[],
    sound: SoundManager,
    homingSheet: LoadedSpriteSheet,
    spawnProjectile: (proj: Projectile) => void,
    spawnBeam: (beam: Beam) => void,
    spawnAura: (fighter: Fighter) => void,
    onMeleeHit: (x: number, y: number, dmg: number) => void,
    onSpecialEffect: (evt: SpecialEffectEvent) => void,
    onUltimateEffect: (evt: UltimateEffectEvent) => void
  ): void {
    this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
    if (this.afterimage) {
      this.afterimage.timer -= dt;
      if (this.afterimage.timer <= 0) this.afterimage = null;
    }

    if (Math.abs(this.knockVx) > 1 || Math.abs(this.knockVy) > 1) {
      this.x += this.knockVx * dt;
      this.y += this.knockVy * dt;
      this.knockVx *= Math.pow(0.002, dt);
      this.knockVy *= Math.pow(0.002, dt);
    } else {
      this.knockVx = 0;
      this.knockVy = 0;
    }

    if (this.isDead) {
      this.jumpZ = Math.max(0, this.jumpZ - 360 * dt);
      this.visualHeight = Math.max(0, this.visualHeight - 3.5 * dt);
      this.elevation = 0;
      this.x = Math.max(24, Math.min(arenaWidth - 24, this.x));
      this.y = Math.max(56, Math.min(arenaHeight - 24, this.y));
      return;
    }

    this.basicCooldown = Math.max(0, this.basicCooldown - dt);
    this.specialCooldown = Math.max(0, this.specialCooldown - dt);
    this.ultimateCooldown = Math.max(0, this.ultimateCooldown - dt);
    this.teleportCooldown = Math.max(0, this.teleportCooldown - dt);
    this.transformCooldown = Math.max(0, this.transformCooldown - dt);
    this.flySfxCooldown = Math.max(0, this.flySfxCooldown - dt);
    this.chargeSfxCooldown = Math.max(0, this.chargeSfxCooldown - dt);

    if (this.passiveType === "regen" && this.hp < this.maxHp) {
      this.hp = Math.min(this.maxHp, this.hp + 2.2 * dt);
    }

    if (this.stunTimer > 0) {
      this.stunTimer = Math.max(0, this.stunTimer - dt);
      if (this.stunTimer === 0 && this.state === "stun") {
        this.state = "idle";
      }
      this.advanceAnimation(dt);
      return;
    }

    const wasFlying = this.isFlying;
    const prevElevation = this.elevation;
    const wantsFly = input.isAnyDown(this.controls.fly) && this.ki > 5;
    if (wantsFly) {
      if (!this.isFlying && this.flySfxCooldown <= 0) {
        sound.playSfx("pulo", 0.55);
        this.flySfxCooldown = 0.35;
      }
      this.isFlying = true;
      this.jumpVz = 0;
      this.jumpZ = Math.max(0, this.jumpZ - 260 * dt);
      this.elevation = 1;
      this.ki = Math.max(0, this.ki - 18 * dt);
    } else {
      this.isFlying = false;
      if (this.isSuperSaiyan) {
        this.ki = Math.max(0, this.ki - 10 * dt);
        if (this.ki <= 0) {
          this.isSuperSaiyan = false;
          this.transformCooldown = 4.0;
          this.setAnim("Stopped");
        }
      } else {
        this.ki = Math.min(this.maxKi, this.ki + 3 * dt);
      }

      if (this.isJumping) {
        this.jumpZ += this.jumpVz * dt;
        this.jumpVz -= 720 * dt;
        if (this.jumpZ <= 0) {
          this.jumpZ = 0;
          this.jumpVz = 0;
        }
      }

      this.onRock = isPointOnAnyRock(this.x, this.y, rocks);
      if (this.jumpZ > 16) {
        this.elevation = 1;
      } else if (prevElevation === 1 && this.onRock && !this.isJumping) {
        this.elevation = 1;
      } else {
        if (prevElevation === 1 && !wasFlying && !this.onRock && !this.isJumping) {
          this.visualHeight = Math.max(this.visualHeight, 0.7);
        }
        this.elevation = 0;
      }
    }

    this.isCharging = false;
    this.isGuarding = false;

    if (
      this.state === "attack" ||
      this.state === "special" ||
      this.state === "ultimate" ||
      this.state === "transform"
    ) {
      this.stateTimer -= dt;
      if (this.pendingShot !== null) {
        const shotKind = this.pendingShot;
        this.pendingShot = null;
        this.fireShot(
          shotKind,
          opponent,
          arenaWidth,
          arenaHeight,
          rocks,
          sound,
          homingSheet,
          spawnProjectile,
          spawnBeam,
          onSpecialEffect
        );
      }
      if (this.stateTimer <= 0) {
        this.state = "idle";
      }
    }

    if (
      !this.isGuiding &&
      this.state !== "attack" &&
      this.state !== "special" &&
      this.state !== "ultimate" &&
      this.state !== "transform"
    ) {
      if (
        input.wasAnyPressed(this.controls.teleport) &&
        this.teleportCooldown <= 0 &&
        this.ki >= 15 &&
        !opponent.isDead
      ) {
        const cur = this.getCurrentFrameMeta();
        if (cur) {
          this.afterimage = {
            x: this.x,
            y: this.renderY,
            frameId: cur.frameId,
            timer: 0.22,
          };
        }
        this.ki -= 15;
        this.teleportCooldown = this.passiveType === "agile_tp" ? 0.5 : 0.85;
        const oppVec = dir8ToVector(opponent.aimDir);
        this.x = Math.max(
          28,
          Math.min(arenaWidth - 28, opponent.x - oppVec.dx * 36)
        );
        this.y = Math.max(
          60,
          Math.min(arenaHeight - 28, opponent.y - oppVec.dy * 36)
        );
        this.elevation = opponent.elevation;
        this.aimDir = vectorToDir8(opponent.x - this.x, opponent.y - this.y);
        this.dir =
          Math.abs(opponent.x - this.x) >= Math.abs(opponent.y - this.y)
            ? opponent.x >= this.x
              ? 0
              : 16
            : opponent.y < this.y
              ? 8
              : 24;
        sound.playSfx("pulo", 0.7);
      }

      // Super Special (Ultimate): dedicated Ultimate button OR pressing Transform while already SSJ
      const wantsUltimate =
        input.wasAnyPressed(this.controls.ultimate) ||
        (this.isSuperSaiyan &&
          input.wasAnyPressed(this.controls.transform) &&
          this.canUseUltimate);

      if (wantsUltimate && this.canUseUltimate) {
        this.ki -= 75;
        this.ultimateCooldown = 5.0;
        this.state = "ultimate";
        this.stateTimer = 0.75;
        this.setAnim(
          this.activeSheet.data.animations["User_1"] ? "User_1" : "Jumping"
        );
        sound.playSfx(this.specialVoiceSfx, 0.85);
        sound.playSfx("aura", 0.75);
        const prideBonus = this.passiveType === "pride" ? 1.12 : 1;
        onUltimateEffect({
          type: this.ultimateType,
          fighter: this,
          x: this.x,
          y: this.renderY,
          aimDir: this.aimDir,
          damage: Math.round(42 * this.effectivePowerMult * prideBonus),
        });
      } else if (input.wasAnyPressed(this.controls.transform)) {
        if (
          !this.isSuperSaiyan &&
          this.ki >= this.maxKi &&
          this.transformCooldown <= 0
        ) {
          this.isSuperSaiyan = true;
          this.state = "transform";
          this.stateTimer = 0.5;
          this.setAnim("Stopped");
          sound.playSfx("aura", 0.7);
          sound.playSfx("electrix", 0.65);
          spawnAura(this);
        } else if (this.isSuperSaiyan) {
          this.isSuperSaiyan = false;
          this.transformCooldown = 2.0;
          this.setAnim("Stopped");
        }
      }

      if (this.state !== "transform" && this.state !== "ultimate") {
        if (
          input.wasAnyPressed(this.controls.jump) &&
          !this.isJumping &&
          !this.isFlying
        ) {
          this.jumpVz = 335;
          this.jumpZ = 1;
          sound.playSfx("pulo", 0.6);
        }

        let mx = 0;
        let my = 0;
        if (input.isAnyDown(this.controls.left)) mx -= 1;
        if (input.isAnyDown(this.controls.right)) mx += 1;
        if (input.isAnyDown(this.controls.up)) my -= 1;
        if (input.isAnyDown(this.controls.down)) my += 1;

        const wantsGuard = input.isAnyDown(this.controls.guard) && !this.isFlying;
        const wantsCharge =
          input.isAnyDown(this.controls.charge) &&
          mx === 0 &&
          my === 0 &&
          !this.isFlying &&
          !this.isJumping &&
          !wantsGuard;

        if (wantsGuard) {
          this.isGuarding = true;
          this.guardElapsed += dt;
          this.state = "guard";
          this.setAnim("Stopped");
        } else {
          this.guardElapsed = 0;
        }

        if (wantsCharge) {
          this.isCharging = true;
          this.state = "charge";
          this.setAnim("Stopped");
          const chargeRate = this.passiveType === "fast_ki" ? 77 : 55;
          this.ki = Math.min(this.maxKi, this.ki + chargeRate * dt);
          this.chargeAnimTimer += dt;
          if (this.chargeSfxCooldown <= 0) {
            sound.playSfx("aura", 0.6);
            this.chargeSfxCooldown = 0.75;
          }
        } else if (!wantsGuard && (mx !== 0 || my !== 0)) {
          this.aimDir = vectorToDir8(mx, my);
          if (Math.abs(mx) >= Math.abs(my)) {
            this.dir = mx > 0 ? 0 : 16;
          } else {
            this.dir = my < 0 ? 8 : 24;
          }

          const len = Math.hypot(mx, my);
          const ssjMult = this.isSuperSaiyan ? 1.25 : 1;
          const rageSpeed =
            this.passiveType === "rage" && this.hp < this.maxHp * 0.4 ? 1.14 : 1;
          const baseSpeed = this.isFlying ? 235 : 135;
          const speed = baseSpeed * this.speedMult * ssjMult * rageSpeed;
          this.x += (mx / len) * speed * dt;
          this.y += (my / len) * speed * dt;

          this.state = this.isFlying ? "fly" : "walk";
          this.setAnim(
            this.isJumping
              ? "Jumping"
              : this.isFlying
                ? "Stand_up"
                : "Walking"
          );
        } else if (!wantsGuard) {
          this.state = this.isFlying ? "fly" : "idle";
          this.setAnim(
            this.isJumping
              ? "Jumping"
              : this.isFlying
                ? "Stand_up"
                : "Stopped"
          );
        }

        if (
          !wantsGuard &&
          input.wasAnyPressed(this.controls.special) &&
          this.specialCooldown <= 0 &&
          this.ki >= 30
        ) {
          this.isCharging = false;
          this.ki -= 30;
          this.specialCooldown = 0.9;
          this.state = "special";
          this.stateTimer =
            this.specialType === "shield" || this.specialType === "death_beam"
              ? 0.42
              : 0.65;
          this.setAnim(
            this.activeSheet.data.animations["User_1"] ? "User_1" : "Jumping"
          );
          this.pendingShot = "special";
        } else if (
          !wantsGuard &&
          input.wasAnyPressed(this.controls.attack) &&
          this.basicCooldown <= 0
        ) {
          this.isCharging = false;
          const distToOpp = Math.hypot(opponent.x - this.x, opponent.y - this.y);
          if (
            !opponent.isDead &&
            distToOpp <= 36 &&
            opponent.elevation === this.elevation
          ) {
            this.basicCooldown = 0.24;
            this.state = "attack";
            this.stateTimer = 0.16;
            this.setAnim("Jumping");
            const kLen = Math.max(1, distToOpp);
            const kx = ((opponent.x - this.x) / kLen) * 260;
            const ky = ((opponent.y - this.y) / kLen) * 260;
            const martialMult = this.passiveType === "martial" ? 1.25 : 1;
            const dmg = Math.round(
              (this.isSuperSaiyan ? 18 : 12) *
                this.effectivePowerMult *
                martialMult
            );
            const dealt = opponent.takeDamage(dmg, kx, ky);
            sound.playSfx("damage", 0.75);
            onMeleeHit(
              (this.x + opponent.x) / 2,
              (this.renderY + opponent.renderY) / 2,
              dealt
            );
          } else if (this.ki >= 8) {
            this.ki -= 8;
            this.basicCooldown = 0.24;
            this.state = "attack";
            this.stateTimer = 0.18;
            this.setAnim("Jumping");
            this.pendingShot = "basic";
          }
        }
      }
    }

    const marginX = 24;
    const marginTop = 56;
    const marginBottom = 24;
    this.x = Math.max(marginX, Math.min(arenaWidth - marginX, this.x));
    this.y = Math.max(marginTop, Math.min(arenaHeight - marginBottom, this.y));

    if (!this.isFlying && !this.onRock) {
      for (let pass = 0; pass < 2; pass += 1) {
        for (const rock of rocks) {
          if (rock.destroyed) continue;
          const pushed = resolveCircleRectPush(
            this.x,
            this.y,
            this.bodyRadius,
            rock
          );
          if (pushed) {
            this.x = pushed.x;
            this.y = pushed.y;
          }
        }
      }
      this.onRock = false;
    } else {
      this.onRock = isPointOnAnyRock(this.x, this.y, rocks);
    }

    const targetVisualHeight = this.isFlying ? 1 : 0;
    if (this.visualHeight < targetVisualHeight) {
      this.visualHeight = Math.min(
        targetVisualHeight,
        this.visualHeight + 4.8 * dt
      );
    } else if (this.visualHeight > targetVisualHeight) {
      this.visualHeight = Math.max(
        targetVisualHeight,
        this.visualHeight - 3.0 * dt
      );
    }

    this.advanceAnimation(dt);
  }

  private fireShot(
    kind: "basic" | "special",
    opponent: Fighter,
    arenaWidth: number,
    arenaHeight: number,
    rocks: readonly RockRect[],
    sound: SoundManager,
    homingSheet: LoadedSpriteSheet,
    spawnProjectile: (proj: Projectile) => void,
    spawnBeam: (beam: Beam) => void,
    onSpecialEffect: (evt: SpecialEffectEvent) => void
  ): void {
    const current = this.getCurrentFrameMeta();
    const ry = this.renderY;
    const basePt = current
      ? getWorldActionPoint(current.frame, this.x, ry)
      : { x: this.x, y: ry };
    const aimVec = dir8ToVector(this.aimDir);
    const forwardPad = kind === "basic" ? 8 : 6;
    const spawnPt = {
      x: basePt.x + aimVec.dx * forwardPad,
      y: basePt.y + aimVec.dy * forwardPad,
    };
    const dmgMult = this.effectivePowerMult;
    const specialPrideMult = this.passiveType === "pride" ? 1.12 : 1;

    if (kind === "basic") {
      sound.playSfx("tiro", 0.55);
      spawnProjectile(
        new Projectile({
          ownerId: this.id,
          kind: "basic",
          sheet: this.basicProjectileSheet,
          x: spawnPt.x,
          y: spawnPt.y,
          dir: this.aimDir,
          elevation: this.elevation,
          speed: this.isSuperSaiyan ? 410 : 360,
          damage: Math.round(10 * dmgMult),
          radius: 12,
          maxAge: 2.2,
        })
      );
      return;
    }

    sound.playSfx(this.specialVoiceSfx, 0.72);
    sound.playSfx("flash", 0.7);
    const spMult = dmgMult * specialPrideMult;

    switch (this.specialType) {
      case "shield": {
        onSpecialEffect({
          type: "shield",
          fighter: this,
          x: this.x,
          y: ry,
          damage: Math.round(26 * spMult),
        });
        break;
      }
      case "death_beam": {
        const tx = opponent.isDead ? this.x + aimVec.dx * 160 : opponent.x + 52;
        const ty = opponent.isDead ? ry + aimVec.dy * 160 : opponent.renderY;
        onSpecialEffect({
          type: "guided_beam",
          fighter: this,
          x: Math.max(40, Math.min(arenaWidth - 40, tx)),
          y: Math.max(64, Math.min(arenaHeight - 40, ty)),
          damage: Math.round(24 * spMult),
        });
        break;
      }
      case "homing": {
        const dirs: Dir8[] = [
          this.aimDir,
          (((this.aimDir + 4) % 32) as Dir8),
          (((this.aimDir + 28) % 32) as Dir8),
        ];
        for (const d of dirs) {
          spawnProjectile(
            new Projectile({
              ownerId: this.id,
              kind: "special",
              sheet: homingSheet,
              x: spawnPt.x,
              y: spawnPt.y,
              dir: d,
              elevation: this.elevation,
              speed: 250,
              damage: Math.round(11 * spMult),
              radius: 12,
              maxAge: 3.0,
              homingTarget: opponent,
            })
          );
        }
        break;
      }
      case "kienzan": {
        spawnProjectile(
          new Projectile({
            ownerId: this.id,
            kind: "special",
            sheet: this.basicProjectileSheet,
            x: spawnPt.x,
            y: spawnPt.y,
            dir: this.aimDir,
            elevation: this.elevation,
            speed: 440,
            damage: Math.round(28 * spMult),
            radius: 16,
            maxAge: 2.2,
            pierceRocks: true,
            unblockable: true,
          })
        );
        break;
      }
      case "kikoho": {
        this.applyKnockback(aimVec.dx * 140, aimVec.dy * 140);
        spawnBeam(
          new Beam({
            ownerId: this.id,
            sheet: this.beamSheet,
            originX: spawnPt.x,
            originY: spawnPt.y,
            dir: this.aimDir,
            elevation: this.elevation,
            arenaWidth,
            arenaHeight,
            rocks,
            damage: Math.round(32 * spMult),
          })
        );
        break;
      }
      case "kamehameha":
      case "masenko":
      case "burning":
      default: {
        spawnBeam(
          new Beam({
            ownerId: this.id,
            sheet: this.beamSheet,
            originX: spawnPt.x,
            originY: spawnPt.y,
            dir: this.aimDir,
            elevation: this.elevation,
            arenaWidth,
            arenaHeight,
            rocks,
            damage: Math.round(25 * spMult),
          })
        );
        break;
      }
    }
  }

  private advanceAnimation(dt: number): void {
    const sheet = this.activeSheet;
    const anim =
      sheet.data.animations[this.animName] ?? sheet.data.animations["Stopped"];
    const resolved = resolveDirection(anim, this.dir);
    if (!resolved || resolved.data.frames.length <= 1) return;

    const fps = this.state === "walk" ? 9 : 10;
    this.animTimer += dt;
    while (this.animTimer >= 1 / fps) {
      this.animTimer -= 1 / fps;
      this.frameIndex = (this.frameIndex + 1) % resolved.data.frames.length;
    }
  }

  exportNetState(): NetFighterSnap {
    return {
      x: Math.round(this.x * 10) / 10,
      y: Math.round(this.y * 10) / 10,
      dir: this.dir,
      aimDir: this.aimDir,
      elev: this.elevation,
      hp: Math.round(this.hp),
      ki: Math.round(this.ki * 10) / 10,
      fly: this.isFlying,
      ss: this.isSuperSaiyan,
      dead: this.isDead,
      stun: Math.round(this.stunTimer * 100) / 100,
      guard: this.isGuarding,
      charge: this.isCharging,
      guiding: this.isGuiding,
      state: this.state,
      anim: this.animName,
      fi: this.frameIndex,
      jz: Math.round(this.jumpZ * 10) / 10,
      vh: Math.round(this.visualHeight * 10) / 10,
    };
  }

  applyNetState(snap: NetFighterSnap, dt: number): void {
    const dist = Math.hypot(snap.x - this.x, snap.y - this.y);
    if (dist > 90) {
      this.x = snap.x;
      this.y = snap.y;
    } else {
      const k = Math.min(1, 24 * dt);
      this.x += (snap.x - this.x) * k;
      this.y += (snap.y - this.y) * k;
    }
    this.dir = snap.dir;
    this.aimDir = snap.aimDir;
    this.elevation = snap.elev;
    this.hp = snap.hp;
    this.ki = snap.ki;
    this.isFlying = snap.fly;
    this.isSuperSaiyan = snap.ss;
    this.isDead = snap.dead;
    this.stunTimer = snap.stun;
    this.isGuarding = snap.guard;
    this.isCharging = snap.charge;
    this.isGuiding = snap.guiding;
    this.state = snap.state as FighterState;
    this.animName = snap.anim;
    this.frameIndex = snap.fi;
    this.jumpZ = snap.jz;
    this.visualHeight = snap.vh;
    if (this.isCharging) {
      this.chargeAnimTimer += dt;
    }
  }

  render(ctx: CanvasRenderingContext2D, debug: boolean): void {
    if (this.afterimage) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, this.afterimage.timer / 0.22) * 0.55;
      drawSpriteFrame(
        ctx,
        this.activeSheet,
        this.afterimage.frameId,
        this.afterimage.x,
        this.afterimage.y
      );
      ctx.restore();
    }

    const current = this.getCurrentFrameMeta();
    if (!current) return;

    const h = this.visualHeight;
    const smooth = h * h * (3 - 2 * h);
    const drawY = this.y - 12 * smooth - this.jumpZ;
    const jumpRatio = Math.min(1, this.jumpZ / 80);
    const shadowOffsetY = 8 + 10 * smooth;
    const shadowRx = (8 + 2 * smooth) * (1 - 0.35 * jumpRatio);
    const shadowRy = (3.5 + 1 * smooth) * (1 - 0.35 * jumpRatio);
    const shadowAlpha = (0.36 - 0.14 * smooth) * (1 - 0.45 * jumpRatio);

    ctx.save();
    ctx.fillStyle = `rgba(0, 0, 0, ${shadowAlpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(
      Math.round(this.x),
      Math.round(this.y + shadowOffsetY),
      shadowRx,
      shadowRy,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();
    ctx.restore();

    if (this.isCharging && !this.isDead) {
      const auraAnim = resolveDirection(
        this.chargeAuraSheet.data.animations["Stopped"],
        0
      );
      if (auraAnim) {
        const auraIdx =
          Math.floor(this.chargeAnimTimer * 12) % auraAnim.data.frames.length;
        const auraFrameId = auraAnim.data.frames[auraIdx];
        if (auraFrameId) {
          ctx.save();
          ctx.globalAlpha = 0.85;
          drawSpriteFrame(
            ctx,
            this.chargeAuraSheet,
            auraFrameId,
            this.x,
            drawY - 4,
            this.isSuperSaiyan ? 0.34 : 0.28
          );
          ctx.restore();
        }
      }

      if (this.ki >= 70) {
        const engAnim = resolveDirection(
          this.energiaSheet.data.animations["Stopped"],
          0
        );
        if (engAnim) {
          const engIdx =
            Math.floor(this.chargeAnimTimer * 14) % engAnim.data.frames.length;
          const engFrameId = engAnim.data.frames[engIdx];
          if (engFrameId) {
            ctx.save();
            ctx.globalAlpha = 0.55;
            drawSpriteFrame(
              ctx,
              this.energiaSheet,
              engFrameId,
              this.x,
              drawY - 2,
              0.7
            );
            ctx.restore();
          }
        }
      }
    }

    if (this.hitFlashTimer > 0 && Math.floor(this.hitFlashTimer * 40) % 2 === 0) {
      ctx.save();
      ctx.globalAlpha = 0.45;
      drawSpriteFrame(ctx, this.activeSheet, current.frameId, this.x, drawY);
      ctx.restore();
    } else {
      drawSpriteFrame(ctx, this.activeSheet, current.frameId, this.x, drawY);
    }

    if (this.isGuarding && !this.isDead) {
      ctx.save();
      ctx.strokeStyle = this.isPerfectGuard
        ? "rgba(255, 230, 102, 0.95)"
        : "rgba(56, 232, 255, 0.8)";
      ctx.fillStyle = this.isPerfectGuard
        ? "rgba(255, 230, 102, 0.22)"
        : "rgba(56, 232, 255, 0.14)";
      ctx.lineWidth = this.isPerfectGuard ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.arc(Math.round(this.x), Math.round(drawY), 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    if (debug) {
      drawDebugOverlay(
        ctx,
        current.frame,
        this.x,
        drawY,
        `${this.label}${this.isSuperSaiyan ? ` ${this.superLabel}` : ""} | Lv.${this.elevation}${this.onRock ? "(rock)" : ""} aim=d${this.aimDir}`
      );
    }
  }
}
