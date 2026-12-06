import type {
  FighterRosterEntry,
  LoadedArenaSheet,
  LoadedSpriteSheet,
} from "../assets/types";
import { AIController } from "../engine/AIController";
import {
  circleIntersectsRect,
  type RockRect,
} from "../engine/Collision";
import type { Input, InputReader } from "../engine/Input";
import type { SoundManager } from "../engine/SoundManager";
import type { NetArenaSnapshot } from "../net/PeerManager";
import { drawSpriteFrame } from "../engine/SpriteRenderer";
import { Beam } from "../entities/Beam";
import {
  Fighter,
  type FighterControls,
  type SpecialEffectEvent,
  type UltimateEffectEvent,
} from "../entities/Fighter";
import {
  AreaEffect,
  GenkiOrb,
  GuidedReticle,
  ImpactSpark,
  Projectile,
  TransformationAura,
  type FloatingText,
} from "../entities/Projectile";
import type { GameMode } from "./SelectScene";

export interface ArenaHudState {
  isFlying: boolean;
  canTransform: boolean;
  isSuperSaiyan: boolean;
  hasWinner: boolean;
  isTournamentNext: boolean;
}

export interface FighterPack {
  meta: FighterRosterEntry;
  base: LoadedSpriteSheet;
  superForm: LoadedSpriteSheet;
  shot: LoadedSpriteSheet;
  beam: LoadedSpriteSheet;
}

export interface SceneAssets {
  arena: LoadedArenaSheet;
  arenaName: string;
  p1: FighterPack;
  p2: FighterPack;
  portraits: LoadedSpriteSheet;
  impacto: LoadedSpriteSheet;
  cargaMax: LoadedSpriteSheet;
  energia: LoadedSpriteSheet;
  poderAura: LoadedSpriteSheet;
  vegetaShield: LoadedSpriteSheet;
  raioEnergetico: LoadedSpriteSheet;
  explosao: LoadedSpriteSheet;
  tiroFalsoPiccolo: LoadedSpriteSheet;
  sound: SoundManager;
  mode: GameMode;
  remoteP2Input?: InputReader;
  onlineRole?: "host" | "guest";
  tournamentStage?: number;
  tournamentTotal?: number;
  aiDifficulty?: number;
  onRematch: () => void;
  onNextTournamentMatch?: () => void;
  onExitToSelect: () => void;
}

function backdropLayerPriority(name: string): number {
  const lower = name.toLowerCase();
  if (lower.includes("rock")) return 2;
  if (lower.includes("leaf") || lower.includes("cactus") || lower.includes("plant")) {
    return 1;
  }
  return 0;
}

interface BeamClash {
  b1: Beam;
  b2: Beam;
  x: number;
  y: number;
  balance: number;
  sparkTimer: number;
  elapsed: number;
  maxDuration: number;
}

export class ArenaScene {
  readonly width: number;
  readonly height: number;
  private readonly arenaCanvas: HTMLCanvasElement;
  private readonly rocks: RockRect[];
  private readonly fighters: [Fighter, Fighter];
  private readonly projectiles: Projectile[] = [];
  private readonly beams: Beam[] = [];
  private readonly sparks: ImpactSpark[] = [];
  private readonly auras: TransformationAura[] = [];
  private readonly areaEffects: AreaEffect[] = [];
  private readonly genkiOrbs: GenkiOrb[] = [];
  private readonly reticles: GuidedReticle[] = [];
  private readonly floatingTexts: FloatingText[] = [];
  private readonly portraitsSheet: LoadedSpriteSheet;
  private readonly impactoSheet: LoadedSpriteSheet;
  private readonly cargaMaxSheet: LoadedSpriteSheet;
  private readonly vegetaShieldSheet: LoadedSpriteSheet;
  private readonly raioEnergeticoSheet: LoadedSpriteSheet;
  private readonly explosaoSheet: LoadedSpriteSheet;
  private readonly tiroFalsoPiccoloSheet: LoadedSpriteSheet;
  private readonly sound: SoundManager;
  private readonly mode: GameMode;
  private readonly remoteP2Input?: InputReader;
  private readonly onlineRole?: "host" | "guest";
  private readonly ai: AIController;
  private readonly tournamentStage?: number;
  private readonly tournamentTotal?: number;
  private readonly onRematch: () => void;
  private readonly onNextTournamentMatch?: () => void;
  private readonly onExitToSelect: () => void;

  private debug = false;
  private clash: BeamClash | null = null;
  private clashHud: { balance: number; remainingRatio: number } | null = null;
  private latestNetSnap: NetArenaSnapshot | null = null;
  private winnerId: "p1" | "p2" | null = null;
  private winnerLabel: string | null = null;
  private hitStopTimer = 0;
  private shakeIntensity = 0;
  private camZoom = 1;
  private camX: number;
  private camY: number;

  constructor(assets: SceneAssets) {
    this.width = assets.arena.data.width;
    this.height = assets.arena.data.height;
    this.camX = this.width / 2;
    this.camY = this.height / 2;
    this.portraitsSheet = assets.portraits;
    this.impactoSheet = assets.impacto;
    this.cargaMaxSheet = assets.cargaMax;
    this.vegetaShieldSheet = assets.vegetaShield;
    this.raioEnergeticoSheet = assets.raioEnergetico;
    this.explosaoSheet = assets.explosao;
    this.tiroFalsoPiccoloSheet = assets.tiroFalsoPiccolo;
    this.sound = assets.sound;
    this.mode = assets.mode;
    this.remoteP2Input = assets.remoteP2Input;
    this.onlineRole = assets.onlineRole;
    this.ai = new AIController(assets.aiDifficulty ?? 1.0);
    this.tournamentStage = assets.tournamentStage;
    this.tournamentTotal = assets.tournamentTotal;
    this.onRematch = assets.onRematch;
    this.onNextTournamentMatch = assets.onNextTournamentMatch;
    this.onExitToSelect = assets.onExitToSelect;
    this.rocks = this.extractRockRects(assets.arena);
    this.arenaCanvas = this.bakeArenaLayer(assets.arena);

    const p1 = new Fighter({
      id: "p1",
      label: `P1 ${assets.p1.meta.name}`,
      superLabel: assets.p1.meta.superLabel,
      portraitFrame: assets.p1.meta.portraitFrame,
      specialType: assets.p1.meta.specialType,
      specialName: assets.p1.meta.specialName,
      ultimateType: assets.p1.meta.ultimateType,
      ultimateName: assets.p1.meta.ultimateName,
      passiveType: assets.p1.meta.passiveType,
      maxHp: assets.p1.meta.maxHp,
      speedMult: assets.p1.meta.speedMult,
      powerMult: assets.p1.meta.powerMult,
      sheet: assets.p1.base,
      superSheet: assets.p1.superForm,
      basicProjectileSheet: assets.p1.shot,
      beamSheet: assets.p1.beam,
      chargeAuraSheet: assets.poderAura,
      energiaSheet: assets.energia,
      specialVoiceSfx: assets.p1.meta.voiceKey,
      startX: 280,
      startY: 384,
      startDir: 0,
      accentColor: assets.p1.meta.accentColor,
      controls: {
        up: ["KeyW"],
        down: ["KeyS"],
        left: ["KeyA"],
        right: ["KeyD"],
        attack: ["KeyJ"],
        special: ["KeyK"],
        fly: ["KeyL"],
        jump: ["Space"],
        transform: ["KeyQ", "KeyT"],
        charge: ["KeyC", "ShiftLeft"],
        teleport: ["KeyE"],
        guard: ["KeyF"],
        ultimate: ["KeyG"],
      },
    });

    const isCpu = !this.remoteP2Input && (this.mode === "1p" || this.mode === "tournament");
    const p2Tag = this.onlineRole
      ? this.onlineRole === "guest"
        ? "P2 (VOCE)"
        : "P2 (ONLINE)"
      : isCpu
        ? "CPU"
        : "P2";
    const p2 = new Fighter({
      id: "p2",
      label: `${p2Tag} ${assets.p2.meta.name}`,
      superLabel: assets.p2.meta.superLabel,
      portraitFrame: assets.p2.meta.portraitFrame,
      specialType: assets.p2.meta.specialType,
      specialName: assets.p2.meta.specialName,
      ultimateType: assets.p2.meta.ultimateType,
      ultimateName: assets.p2.meta.ultimateName,
      passiveType: assets.p2.meta.passiveType,
      maxHp: assets.p2.meta.maxHp,
      speedMult: assets.p2.meta.speedMult,
      powerMult: assets.p2.meta.powerMult,
      sheet: assets.p2.base,
      superSheet: assets.p2.superForm,
      basicProjectileSheet: assets.p2.shot,
      beamSheet: assets.p2.beam,
      chargeAuraSheet: assets.poderAura,
      energiaSheet: assets.energia,
      specialVoiceSfx: assets.p2.meta.voiceKey,
      startX: 780,
      startY: 350,
      startDir: 16,
      accentColor: assets.p2.meta.accentColor,
      controls: {
        up: ["ArrowUp"],
        down: ["ArrowDown"],
        left: ["ArrowLeft"],
        right: ["ArrowRight"],
        attack: ["KeyU", "Numpad1", "Digit1"],
        special: ["KeyI", "Numpad2", "Digit2"],
        fly: ["KeyO", "Numpad3", "Digit3"],
        jump: ["Enter", "Numpad5", "Digit5"],
        transform: ["KeyP", "Numpad0", "Digit0"],
        charge: ["ShiftRight", "Numpad4", "Digit4"],
        teleport: ["KeyN", "Numpad6", "Digit6"],
        guard: ["KeyH", "Numpad7", "Digit7"],
        ultimate: ["KeyB", "Numpad8", "Digit8"],
      },
    });

    this.fighters = [p1, p2];
  }

  private extractRockRects(arena: LoadedArenaSheet): RockRect[] {
    const rects: RockRect[] = [];
    for (const pl of arena.data.placements) {
      if (!pl.name.toLowerCase().includes("rock")) continue;
      const frame = arena.data.frames[pl.frameId];
      if (!frame) continue;
      const pad = pl.name.toLowerCase().includes("small") ? 4 : 6;
      const left = Math.round(pl.x - frame.hot_spot[0]) + pad;
      const top = Math.round(pl.y - frame.hot_spot[1]) + pad;
      const w = Math.max(8, frame.w - pad * 2);
      const h = Math.max(8, frame.h - pad * 2);
      rects.push({
        name: pl.name,
        x: left,
        y: top,
        w,
        h,
        hp: 45,
        destroyed: false,
      });
    }
    return rects;
  }

  private bakeArenaLayer(arena: LoadedArenaSheet): HTMLCanvasElement {
    const offscreen = document.createElement("canvas");
    offscreen.width = arena.data.width;
    offscreen.height = arena.data.height;
    const octx = offscreen.getContext("2d");
    if (!octx) {
      throw new Error("Could not create offscreen 2D context for arena");
    }
    octx.imageSmoothingEnabled = false;

    const tileId = arena.data.groundTile;
    if (tileId && arena.data.frames[tileId]) {
      const tile = arena.data.frames[tileId];
      for (let y = 0; y < arena.data.height; y += tile.h) {
        for (let x = 0; x < arena.data.width; x += tile.w) {
          octx.drawImage(
            arena.image,
            tile.x,
            tile.y,
            tile.w,
            tile.h,
            x,
            y,
            tile.w,
            tile.h
          );
        }
      }
    }

    const orderedPlacements = [...arena.data.placements].sort(
      (a, b) => backdropLayerPriority(a.name) - backdropLayerPriority(b.name)
    );

    for (const pl of orderedPlacements) {
      if (pl.name.toLowerCase().includes("rock")) continue;
      const frame = arena.data.frames[pl.frameId];
      if (!frame) continue;
      const drawX = Math.round(pl.x - frame.hot_spot[0]);
      const drawY = Math.round(pl.y - frame.hot_spot[1]);
      octx.drawImage(
        arena.image,
        frame.x,
        frame.y,
        frame.w,
        frame.h,
        drawX,
        drawY,
        frame.w,
        frame.h
      );
    }

    // Draw non-rock tiles onto arenaCanvas; rocks are rendered dynamically so they can shatter!
    return offscreen;
  }

  private stampCraterOnArena(rock: RockRect): void {
    const octx = this.arenaCanvas.getContext("2d");
    if (!octx) return;
    const cx = rock.x + rock.w / 2;
    const cy = rock.y + rock.h / 2;
    octx.save();
    octx.fillStyle = "rgba(38, 28, 20, 0.72)";
    octx.beginPath();
    octx.ellipse(cx, cy, rock.w * 0.42, rock.h * 0.36, 0, 0, Math.PI * 2);
    octx.fill();
    octx.strokeStyle = "rgba(18, 12, 8, 0.65)";
    octx.lineWidth = 2;
    octx.stroke();
    octx.restore();
  }

  private damageRock(rock: RockRect, amount: number): void {
    if (rock.destroyed) return;
    rock.hp -= amount;
    if (rock.hp <= 0) {
      rock.destroyed = true;
      this.stampCraterOnArena(rock);
      const cx = rock.x + rock.w / 2;
      const cy = rock.y + rock.h / 2;
      this.areaEffects.push(
        new AreaEffect({ sheet: this.explosaoSheet, x: cx, y: cy, scale: 0.7 })
      );
      this.sound.playSfx("explosion", 0.7);
      this.sound.playSfx("terremoto", 0.4);
      this.addShake(11);
    }
  }

  private addShake(amount: number): void {
    this.shakeIntensity = Math.min(18, Math.max(this.shakeIntensity, amount));
  }

  private addFloatingText(
    x: number,
    y: number,
    text: string,
    color = "#ffd43b"
  ): void {
    this.floatingTexts.push({
      x,
      y,
      vy: -34,
      text,
      color,
      timer: 0,
      maxTimer: 0.9,
    });
  }

  getLocalControls(): FighterControls {
    return this.fighters[0].controls;
  }

  getHudState(): ArenaHudState {
    const localFighter =
      this.onlineRole === "guest" ? this.fighters[1] : this.fighters[0];
    return {
      isFlying: localFighter.isFlying,
      canTransform:
        (!localFighter.isSuperSaiyan &&
          !localFighter.isDead &&
          localFighter.ki >= localFighter.maxKi) ||
        (localFighter.isSuperSaiyan && localFighter.canUseUltimate),
      isSuperSaiyan: localFighter.isSuperSaiyan,
      hasWinner: this.winnerLabel !== null,
      isTournamentNext:
        this.winnerLabel !== null &&
        this.mode === "tournament" &&
        this.winnerId === "p1" &&
        Boolean(this.onNextTournamentMatch),
    };
  }

  exportNetState(): NetArenaSnapshot {
    const [p1, p2] = this.fighters;
    return {
      f: [p1.exportNetState(), p2.exportNetState()],
      beams: this.beams.map((b) => ({
        o: b.ownerId === "p1" ? "p1" : "p2",
        ox: Math.round(b.originX),
        oy: Math.round(b.originY),
        dir: b.dir,
        angle: Math.round(b.currentAngle * 1000) / 1000,
        el: b.elevation,
        len: Math.round(b.currentLength),
        clash: b.inClash,
        ste: b.wasSteered,
        ratio: Math.round(b.lifeRatio * 100) / 100,
      })),
      projs: this.projectiles.map((p) => ({
        o: p.ownerId === "p1" ? "p1" : "p2",
        x: Math.round(p.x),
        y: Math.round(p.y),
        dir: p.dir,
        el: p.elevation,
        kind: p.kind,
        dmg: p.damage,
      })),
      orbs: this.genkiOrbs.map((orb) => ({
        o: orb.ownerId === "p1" ? "p1" : "p2",
        kind: orb.kind,
        x: Math.round(orb.x),
        y: Math.round(orb.y),
        tx: Math.round(orb.targetX),
        ty: Math.round(orb.targetY),
        el: orb.elevation,
        rad: Math.round(orb.currentRadius),
        fly: orb.isFlying,
      })),
      rets: this.reticles.map((r) => ({
        o: r.ownerId === "p1" ? "p1" : "p2",
        kind: r.kind,
        x: Math.round(r.x),
        y: Math.round(r.y),
        el: r.elevation,
        rad: r.radius,
        prog: Math.round(r.progress * 100) / 100,
      })),
      rocks: this.rocks.map((r) => (r.destroyed ? 0 : r.hp)),
      clash: this.clash
        ? {
            x: Math.round(this.clash.x),
            y: Math.round(this.clash.y),
            bal: Math.round(this.clash.balance * 100) / 100,
            rem:
              Math.round(
                Math.max(0, 1 - this.clash.elapsed / this.clash.maxDuration) * 100
              ) / 100,
          }
        : null,
      winId: this.winnerId,
      winLbl: this.winnerLabel,
    };
  }

  applyNetState(snap: NetArenaSnapshot): void {
    this.latestNetSnap = snap;

    for (let i = 0; i < this.rocks.length && i < snap.rocks.length; i += 1) {
      const hp = snap.rocks[i];
      this.rocks[i].hp = hp;
      this.rocks[i].destroyed = hp <= 0;
    }

    const [p1, p2] = this.fighters;
    this.beams.length = 0;
    for (const bs of snap.beams) {
      const caster = bs.o === "p1" ? p1 : p2;
      const beam = new Beam({
        ownerId: bs.o,
        sheet: caster.beamSheet,
        originX: bs.ox,
        originY: bs.oy,
        dir: bs.dir,
        elevation: bs.el,
        arenaWidth: this.width,
        arenaHeight: this.height,
        rocks: this.rocks,
      });
      beam.applyNetSnapshot({
        angle: bs.angle,
        dir: bs.dir,
        length: bs.len,
        inClash: bs.clash,
        steered: bs.ste,
        lifeRatio: bs.ratio,
      });
      this.beams.push(beam);
    }

    this.projectiles.length = 0;
    for (const ps of snap.projs) {
      const caster = ps.o === "p1" ? p1 : p2;
      this.projectiles.push(
        new Projectile({
          ownerId: ps.o,
          kind: ps.kind,
          sheet: caster.basicProjectileSheet,
          x: ps.x,
          y: ps.y,
          dir: ps.dir,
          elevation: ps.el,
          speed: 0,
          damage: ps.dmg,
          radius: 10,
          maxAge: 1,
        })
      );
    }

    this.genkiOrbs.length = 0;
    for (const os of snap.orbs) {
      const orb = new GenkiOrb({
        ownerId: os.o,
        kind: os.kind,
        x: os.x,
        y: os.y,
        targetX: os.tx,
        targetY: os.ty,
        elevation: os.el,
        damage: 0,
        maxRadius: Math.max(12, os.rad),
      });
      orb.applyNetRadius(os.rad);
      this.genkiOrbs.push(orb);
    }

    this.reticles.length = 0;
    for (const rs of snap.rets) {
      const ret = new GuidedReticle({
        ownerId: rs.o,
        kind: rs.kind,
        x: rs.x,
        y: rs.y,
        elevation: rs.el,
        damage: 0,
        radius: rs.rad,
      });
      ret.applyNetProgress(rs.prog);
      this.reticles.push(ret);
    }

    this.clashHud = snap.clash
      ? { balance: snap.clash.bal, remainingRatio: snap.clash.rem }
      : null;

    if (snap.winLbl && !this.winnerLabel) {
      this.sound.playSfx("morte", 0.8);
      this.sound.loadBgm("./assets/audio/vitoria.mp3", 0.3);
      void this.sound.tryPlayBgm();
    }
    this.winnerId = snap.winId;
    this.winnerLabel = snap.winLbl;
  }

  update(dt: number, input: Input): void {
    if (input.wasPressed("F1")) this.debug = !this.debug;
    if (input.wasPressed("KeyM")) this.sound.toggleMute();
    if (input.wasPressed("Escape")) {
      this.onExitToSelect();
      return;
    }

    if (this.winnerLabel) {
      if (
        this.mode === "tournament" &&
        this.winnerId === "p1" &&
        this.onNextTournamentMatch &&
        (input.wasPressed("Enter") || input.wasPressed("Space") || input.wasPressed("KeyR"))
      ) {
        this.onNextTournamentMatch();
        return;
      }
      if (input.wasPressed("KeyR")) {
        this.onRematch();
        return;
      }
    }

    this.shakeIntensity *= Math.pow(0.002, dt);
    if (this.shakeIntensity < 0.2) this.shakeIntensity = 0;

    if (this.hitStopTimer > 0) {
      this.hitStopTimer -= dt;
      return;
    }

    const [p1, p2] = this.fighters;
    if (this.onlineRole === "guest") {
      if (this.latestNetSnap) {
        p1.applyNetState(this.latestNetSnap.f[0], dt);
        p2.applyNetState(this.latestNetSnap.f[1], dt);
      }
      this.updateCamera(dt, p1, p2);
      return;
    }

    const isCpu = !this.remoteP2Input && (this.mode === "1p" || this.mode === "tournament");
    if (isCpu) {
      this.ai.update(
        dt,
        p2,
        p1,
        p2.controls,
        this.projectiles,
        this.clash !== null
      );
    }

    const spawnProj = (proj: Projectile): void => {
      this.projectiles.push(proj);
    };
    const spawnBeam = (beam: Beam): void => {
      this.beams.push(beam);
    };
    const spawnAura = (fighter: Fighter): void => {
      this.addShake(5);
      this.auras.push(
        new TransformationAura(this.cargaMaxSheet, () => ({
          x: fighter.x,
          y: fighter.renderY,
        }))
      );
    };
    const onMeleeHit = (x: number, y: number, dmg: number): void => {
      this.hitStopTimer = 0.045;
      this.addShake(6);
      this.sparks.push(new ImpactSpark(this.impactoSheet, x, y));
      if (dmg > 0) this.addFloatingText(x, y - 14, `-${dmg}`, "#ffd43b");
    };
    const onSpecialEffect = (evt: SpecialEffectEvent): void => {
      const target = evt.fighter.id === "p1" ? p2 : p1;
      if (evt.type === "shield") {
        this.areaEffects.push(
          new AreaEffect({
            sheet: this.vegetaShieldSheet,
            x: evt.x,
            y: evt.y,
            scale: 1.0,
            fps: 16,
          })
        );
        this.addShake(8);
        for (const p of this.projectiles) {
          if (p.ownerId !== evt.fighter.id && Math.hypot(p.x - evt.x, p.y - evt.y) <= 78) {
            p.triggerFade();
          }
        }
        if (!target.isDead && target.elevation === evt.fighter.elevation) {
          const dist = Math.hypot(target.x - evt.x, target.renderY - evt.y);
          if (dist <= 78) {
            const len = Math.max(1, dist);
            const dealt = target.takeDamage(
              evt.damage,
              ((target.x - evt.x) / len) * 320,
              ((target.renderY - evt.y) / len) * 320
            );
            this.sound.playSfx("explosion", 0.7);
            this.hitStopTimer = 0.05;
            if (dealt > 0) this.addFloatingText(target.x, target.renderY - 16, `-${dealt}`, "#74c0fc");
          }
        }
        for (const rock of this.rocks) {
          if (evt.fighter.elevation === 0 && circleIntersectsRect(evt.x, evt.y, 70, rock)) {
            this.damageRock(rock, 45);
          }
        }
      } else if (evt.type === "guided_beam") {
        // Balanced Freeza special: spawn a guided ground reticle steered for 1.8s
        evt.fighter.isGuiding = true;
        this.reticles.push(
          new GuidedReticle({
            ownerId: evt.fighter.id,
            kind: "death_beam",
            x: evt.x,
            y: evt.y,
            elevation: evt.fighter.elevation,
            damage: evt.damage,
            radius: 44,
            duration: 1.8,
          })
        );
        this.addFloatingText(evt.x, evt.y - 38, "GUIE O ALVO!", "#e599f7");
      }
    };

    const onUltimateEffect = (evt: UltimateEffectEvent): void => {
      const caster = evt.fighter;
      const target = caster.id === "p1" ? p2 : p1;
      this.addFloatingText(
        caster.x,
        caster.renderY - 28,
        `${caster.ultimateName.toUpperCase()}!`,
        "#ffd43b"
      );
      this.addShake(10);

      switch (evt.type) {
        case "genki_dama": {
          this.genkiOrbs.push(
            new GenkiOrb({
              ownerId: caster.id,
              kind: "genki_dama",
              x: caster.x,
              y: caster.renderY - 44,
              targetX: target.isDead ? caster.x + 180 : target.x,
              targetY: target.isDead ? caster.y : target.renderY,
              elevation: caster.elevation,
              damage: evt.damage + 8,
              blastRadius: 112,
              chargeDuration: 0.75,
              speed: 245,
              getCasterPos: () => ({ x: caster.x, y: caster.renderY }),
            })
          );
          break;
        }
        case "supernova": {
          caster.isGuiding = true;
          this.reticles.push(
            new GuidedReticle({
              ownerId: caster.id,
              kind: "supernova",
              x: Math.max(48, Math.min(this.width - 48, target.x + 60)),
              y: Math.max(64, Math.min(this.height - 48, target.renderY)),
              elevation: caster.elevation,
              damage: evt.damage + 6,
              radius: 78,
              duration: 1.8,
            })
          );
          break;
        }
        case "final_explosion": {
          this.areaEffects.push(
            new AreaEffect({ sheet: this.vegetaShieldSheet, x: evt.x, y: evt.y, scale: 1.6, fps: 14 })
          );
          this.areaEffects.push(
            new AreaEffect({ sheet: this.explosaoSheet, x: evt.x, y: evt.y, scale: 1.25, fps: 16 })
          );
          this.sound.playSfx("explosion", 0.85);
          this.sound.playSfx("terremoto", 0.65);
          if (!target.isDead && Math.hypot(target.x - evt.x, target.renderY - evt.y) <= 135) {
            const dealt = target.takeDamage(evt.damage, 0, -240, true);
            if (dealt > 0) this.addFloatingText(target.x, target.renderY - 18, `-${dealt}`, "#ff6b6b");
          }
          for (const rock of this.rocks) {
            if (circleIntersectsRect(evt.x, evt.y, 130, rock)) this.damageRock(rock, 90);
          }
          break;
        }
        case "taiyoken_kienzan": {
          if (!target.isDead && Math.hypot(target.x - evt.x, target.renderY - evt.y) <= 165) {
            target.applyStun(1.5);
            this.addFloatingText(target.x, target.renderY - 22, "CEGO!", "#fff3bf");
          }
          for (const offset of [-4, 0, 4]) {
            const d = (((evt.aimDir + offset + 32) % 32) as typeof evt.aimDir);
            this.projectiles.push(
              new Projectile({
                ownerId: caster.id,
                kind: "special",
                sheet: caster.basicProjectileSheet,
                x: evt.x,
                y: evt.y,
                dir: d,
                elevation: caster.elevation,
                speed: 450,
                damage: Math.round(evt.damage * 0.48),
                radius: 16,
                maxAge: 2.2,
                pierceRocks: true,
                unblockable: true,
              })
            );
          }
          break;
        }
        case "makankosappo":
        case "shin_kikoho":
        case "super_masenko":
        case "heat_dome":
        default: {
          this.beams.push(
            new Beam({
              ownerId: caster.id,
              sheet: caster.beamSheet,
              originX: evt.x,
              originY: evt.y,
              dir: evt.aimDir,
              elevation: caster.elevation,
              arenaWidth: this.width,
              arenaHeight: this.height,
              rocks: this.rocks,
              damage: evt.damage,
            })
          );
          if (evt.type === "heat_dome") {
            this.areaEffects.push(
              new AreaEffect({ sheet: this.explosaoSheet, x: evt.x, y: evt.y, scale: 0.9, fps: 18 })
            );
          }
          break;
        }
      }
    };

    p1.update(
      dt,
      input,
      p2,
      this.width,
      this.height,
      this.rocks,
      this.sound,
      this.tiroFalsoPiccoloSheet,
      spawnProj,
      spawnBeam,
      spawnAura,
      onMeleeHit,
      onSpecialEffect,
      onUltimateEffect
    );
    p2.update(
      dt,
      isCpu ? this.ai : (this.remoteP2Input ?? input),
      p1,
      this.width,
      this.height,
      this.rocks,
      this.sound,
      this.tiroFalsoPiccoloSheet,
      spawnProj,
      spawnBeam,
      spawnAura,
      onMeleeHit,
      onSpecialEffect,
      onUltimateEffect
    );

    // Projectiles (with Perfect Deflect & Destructible Rocks)
    for (const proj of this.projectiles) {
      proj.update(dt, this.width, this.height);
      if (!proj.isHittable) continue;

      let consumed = false;
      for (const target of this.fighters) {
        if (target.id === proj.ownerId || target.isDead) continue;
        if (target.elevation !== proj.elevation) continue;
        const dist = Math.hypot(target.x - proj.x, target.renderY - proj.y);
        if (dist <= target.hitRadius + proj.radius) {
          if (target.isPerfectGuard && !proj.unblockable) {
            proj.reflect(target.id);
            this.sound.playSfx("select", 0.8);
            this.sparks.push(new ImpactSpark(this.impactoSheet, proj.x, proj.y));
            this.addFloatingText(target.x, target.renderY - 18, "PARRY!", "#38e8ff");
            consumed = true;
            break;
          }
          const kLen = Math.max(1, Math.hypot(proj.vx, proj.vy));
          const dealt = target.takeDamage(
            proj.damage,
            (proj.vx / kLen) * 90,
            (proj.vy / kLen) * 90,
            proj.unblockable
          );
          if (dealt > 0) this.addFloatingText(target.x, target.renderY - 14, `-${dealt}`, "#ff8787");
          proj.triggerFade();
          this.sound.playSfx("acerto", 0.65);
          this.addShake(3.5);
          this.sparks.push(new ImpactSpark(this.impactoSheet, proj.x, proj.y));
          consumed = true;
          break;
        }
      }

      if (!consumed && proj.elevation === 0 && !proj.pierceRocks) {
        for (const rock of this.rocks) {
          if (rock.destroyed) continue;
          if (circleIntersectsRect(proj.x, proj.y, 6, rock)) {
            proj.triggerFade();
            this.sound.playSfx("acerto", 0.45);
            this.sparks.push(new ImpactSpark(this.impactoSheet, proj.x, proj.y));
            this.damageRock(rock, proj.damage);
            break;
          }
        }
      }
    }

    // Beam Clash detection & resolution
    if (!this.clash && this.beams.length >= 2) {
      for (let i = 0; i < this.beams.length; i += 1) {
        const a = this.beams[i];
        if (!a.alive || a.hasHit || a.inClash) continue;
        for (let j = i + 1; j < this.beams.length; j += 1) {
          const b = this.beams[j];
          if (!b.alive || b.hasHit || b.inClash) continue;
          if (a.ownerId === b.ownerId || a.elevation !== b.elevation) continue;
          const dot = a.dirVec.dx * b.dirVec.dx + a.dirVec.dy * b.dirVec.dy;
          if (dot > -0.5) continue;
          const distTips = Math.hypot(
            a.tipPoint.x - b.tipPoint.x,
            a.tipPoint.y - b.tipPoint.y
          );
          if (distTips <= 42) {
            const mx = (a.tipPoint.x + b.tipPoint.x) / 2;
            const my = (a.tipPoint.y + b.tipPoint.y) / 2;
            const b1 = a.ownerId === "p1" ? a : b;
            const b2 = b1 === a ? b : a;
            b1.setClashLength(mx, my);
            b2.setClashLength(mx, my);
            this.clash = {
              b1,
              b2,
              x: mx,
              y: my,
              balance: 0,
              sparkTimer: 0,
              elapsed: 0,
              maxDuration: 2.6,
            };
            this.clashHud = { balance: 0, remainingRatio: 1 };
            this.sound.playSfx("terremoto", 0.55);
            this.addShake(10);
            break;
          }
        }
        if (this.clash) break;
      }
    }

    if (this.clash) {
      const c = this.clash;
      if (!c.b1.alive || !c.b2.alive) {
        this.clash = null;
        this.clashHud = null;
      } else {
        c.elapsed += dt;
        if (
          input.wasAnyPressed(p1.controls.attack) ||
          input.wasAnyPressed(p1.controls.special)
        ) {
          c.balance += p1.isSuperSaiyan ? 0.16 : 0.11;
        }
        const p2Reader = isCpu ? this.ai : (this.remoteP2Input ?? input);
        if (
          p2Reader.wasAnyPressed(p2.controls.attack) ||
          p2Reader.wasAnyPressed(p2.controls.special)
        ) {
          c.balance -= p2.isSuperSaiyan ? 0.16 : 0.11;
        }
        c.balance +=
          ((p1.isSuperSaiyan ? 0.25 : 0) - (p2.isSuperSaiyan ? 0.25 : 0)) * dt;
        c.balance = Math.max(-1, Math.min(1, c.balance));

        const t = (c.balance + 1) / 2;
        c.x = c.b1.originX + (c.b2.originX - c.b1.originX) * (0.2 + 0.6 * t);
        c.y = c.b1.originY + (c.b2.originY - c.b1.originY) * (0.2 + 0.6 * t);
        c.b1.setClashLength(c.x, c.y);
        c.b2.setClashLength(c.x, c.y);

        this.clashHud = {
          balance: c.balance,
          remainingRatio: Math.max(0, 1 - c.elapsed / c.maxDuration),
        };

        this.addShake(5);
        c.sparkTimer -= dt;
        if (c.sparkTimer <= 0) {
          c.sparkTimer = 0.08;
          this.sparks.push(new ImpactSpark(this.impactoSheet, c.x, c.y));
        }

        if (Math.abs(c.balance) >= 0.92 || c.elapsed >= c.maxDuration) {
          if (c.elapsed >= c.maxDuration && Math.abs(c.balance) < 0.12) {
            c.b1.alive = false;
            c.b2.alive = false;
            this.addFloatingText(c.x, c.y - 20, "EMPATE!", "#ffd43b");
          } else if (c.balance >= 0) {
            c.b2.alive = false;
            c.b1.releaseClashWin();
          } else {
            c.b1.alive = false;
            c.b2.releaseClashWin();
          }
          this.areaEffects.push(
            new AreaEffect({
              sheet: this.explosaoSheet,
              x: c.x,
              y: c.y,
              scale: 1.0,
              fps: 18,
            })
          );
          this.sound.playSfx("explosion", 0.85);
          this.addShake(14);
          this.hitStopTimer = 0.06;
          this.clash = null;
          this.clashHud = null;
        }
      }
    } else {
      this.clashHud = null;
    }

    for (const beam of this.beams) {
      if (!beam.inClash && !beam.hasHit && beam.alive) {
        const owner = beam.ownerId === "p1" ? p1 : p2;
        let sx = 0;
        let sy = 0;
        if (isCpu && owner.id === "p2") {
          if (p1.x > owner.x + 12) sx += 1;
          if (p1.x < owner.x - 12) sx -= 1;
          if (p1.renderY > owner.renderY + 12) sy += 1;
          if (p1.renderY < owner.renderY - 12) sy -= 1;
        } else {
          const reader = owner.id === "p1" ? input : (this.remoteP2Input ?? input);
          if (reader.isAnyDown(owner.controls.left)) sx -= 1;
          if (reader.isAnyDown(owner.controls.right)) sx += 1;
          if (reader.isAnyDown(owner.controls.up)) sy -= 1;
          if (reader.isAnyDown(owner.controls.down)) sy += 1;
        }
        if (sx !== 0 || sy !== 0) {
          beam.steer(sx, sy, dt);
          owner.aimDir = beam.dir;
        }
      }
      beam.update(dt);
      const rockHit = beam.consumeRockImpact();
      if (rockHit) {
        this.sound.playSfx("explosion", 0.55);
        this.addShake(6);
        this.sparks.push(
          new ImpactSpark(this.impactoSheet, rockHit.x, rockHit.y)
        );
        for (const rock of this.rocks) {
          if (!rock.destroyed && circleIntersectsRect(rockHit.x, rockHit.y, 18, rock)) {
            this.damageRock(rock, 45);
          }
        }
      }
      if (beam.hasHit || beam.inClash || !beam.alive) continue;
      for (const target of this.fighters) {
        if (target.id === beam.ownerId || target.isDead) continue;
        if (
          beam.checkTargetHit(
            target.x,
            target.renderY,
            target.hitRadius,
            target.elevation
          )
        ) {
          const dealt = target.takeDamage(
            beam.damage,
            beam.dirVec.dx * 220,
            beam.dirVec.dy * 220
          );
          if (dealt > 0) this.addFloatingText(target.x, target.renderY - 18, `-${dealt}`, "#ff6b6b");
          this.sound.playSfx("explosion", 0.75);
          this.hitStopTimer = 0.05;
          this.addShake(11);
          const pt = beam.hitPoint ?? beam.tipPoint;
          this.sparks.push(new ImpactSpark(this.impactoSheet, pt.x, pt.y));
          break;
        }
      }
    }

    // Guided ground reticles (Freeza's balanced Death Beam & Supernova)
    for (const ret of this.reticles) {
      const owner = ret.ownerId === "p1" ? p1 : p2;
      const target = ret.ownerId === "p1" ? p2 : p1;
      let sx = 0;
      let sy = 0;
      let detonateNow = false;
      if (isCpu && owner.id === "p2") {
        if (target.x > ret.x + 8) sx += 1;
        if (target.x < ret.x - 8) sx -= 1;
        if (target.renderY > ret.y + 8) sy += 1;
        if (target.renderY < ret.y - 8) sy -= 1;
      } else {
        const reader = owner.id === "p1" ? input : (this.remoteP2Input ?? input);
        if (reader.isAnyDown(owner.controls.left)) sx -= 1;
        if (reader.isAnyDown(owner.controls.right)) sx += 1;
        if (reader.isAnyDown(owner.controls.up)) sy -= 1;
        if (reader.isAnyDown(owner.controls.down)) sy += 1;
        detonateNow =
          reader.wasAnyPressed(owner.controls.special) ||
          reader.wasAnyPressed(owner.controls.ultimate);
      }

      if (ret.update(dt, sx, sy, this.width, this.height, detonateNow)) {
        owner.isGuiding = false;
        if (ret.kind === "supernova") {
          this.genkiOrbs.push(
            new GenkiOrb({
              ownerId: owner.id,
              kind: "supernova",
              x: owner.x,
              y: owner.renderY - 40,
              targetX: ret.x,
              targetY: ret.y,
              elevation: ret.elevation,
              damage: ret.damage,
              blastRadius: ret.radius,
              chargeDuration: 0.25,
              speed: 320,
            })
          );
        } else {
          this.areaEffects.push(
            new AreaEffect({
              sheet: this.raioEnergeticoSheet,
              x: ret.x,
              y: ret.y,
              scale: 0.6,
              fps: 22,
            })
          );
          this.sound.playSfx("explosion", 0.75);
          this.addShake(10);
          if (!target.isDead && target.elevation === ret.elevation) {
            const dist = Math.hypot(target.x - ret.x, target.renderY - ret.y);
            if (dist <= ret.radius + target.hitRadius) {
              const dealt = target.takeDamage(ret.damage, 0, -140);
              if (dealt > 0) this.addFloatingText(target.x, target.renderY - 18, `-${dealt}`, "#e599f7");
              this.hitStopTimer = 0.05;
            }
          }
          for (const rock of this.rocks) {
            if (!rock.destroyed && ret.elevation === 0 && circleIntersectsRect(ret.x, ret.y, ret.radius, rock)) {
              this.damageRock(rock, 45);
            }
          }
        }
      }
    }

    // Genki Dama / Supernova Orbs
    for (const orb of this.genkiOrbs) {
      const res = orb.update(dt, this.width, this.height);
      const target = orb.ownerId === "p1" ? p2 : p1;
      const hitOpp =
        orb.isFlying &&
        !target.isDead &&
        Math.hypot(target.x - orb.x, target.renderY - orb.y) <=
          orb.currentRadius + target.hitRadius;

      if (res === "detonate" || hitOpp) {
        orb.alive = false;
        this.areaEffects.push(
          new AreaEffect({ sheet: this.explosaoSheet, x: orb.x, y: orb.y, scale: 1.3, fps: 16 })
        );
        this.sound.playSfx("explosion", 0.9);
        this.sound.playSfx("terremoto", 0.65);
        this.addShake(16);
        this.hitStopTimer = 0.06;
        if (!target.isDead && Math.hypot(target.x - orb.x, target.renderY - orb.y) <= orb.blastRadius) {
          const dealt = target.takeDamage(orb.damage, 0, -240, true);
          if (dealt > 0) this.addFloatingText(target.x, target.renderY - 20, `-${dealt}`, "#ffd43b");
        }
        for (const rock of this.rocks) {
          if (!rock.destroyed && circleIntersectsRect(orb.x, orb.y, orb.blastRadius, rock)) {
            this.damageRock(rock, 90);
          }
        }
      }
    }

    for (const spark of this.sparks) spark.update(dt);
    for (const aura of this.auras) aura.update(dt);
    for (const eff of this.areaEffects) eff.update(dt);
    for (let i = this.floatingTexts.length - 1; i >= 0; i -= 1) {
      const ft = this.floatingTexts[i];
      ft.timer += dt;
      ft.y += ft.vy * dt;
      if (ft.timer >= ft.maxTimer) this.floatingTexts.splice(i, 1);
    }

    for (let i = this.projectiles.length - 1; i >= 0; i -= 1) {
      if (!this.projectiles[i].alive) this.projectiles.splice(i, 1);
    }
    for (let i = this.beams.length - 1; i >= 0; i -= 1) {
      if (!this.beams[i].alive) this.beams.splice(i, 1);
    }
    for (let i = this.sparks.length - 1; i >= 0; i -= 1) {
      if (!this.sparks[i].alive) this.sparks.splice(i, 1);
    }
    for (let i = this.auras.length - 1; i >= 0; i -= 1) {
      if (!this.auras[i].alive) this.auras.splice(i, 1);
    }
    for (let i = this.areaEffects.length - 1; i >= 0; i -= 1) {
      if (!this.areaEffects[i].alive) this.areaEffects.splice(i, 1);
    }
    for (let i = this.genkiOrbs.length - 1; i >= 0; i -= 1) {
      if (!this.genkiOrbs[i].alive) this.genkiOrbs.splice(i, 1);
    }
    for (let i = this.reticles.length - 1; i >= 0; i -= 1) {
      if (!this.reticles[i].alive) this.reticles.splice(i, 1);
    }

    if (!this.winnerLabel) {
      if (p1.isDead || p2.isDead) {
        this.winnerId = p1.isDead ? "p2" : "p1";
        this.winnerLabel = p1.isDead ? p2.label : p1.label;
        this.sound.playSfx("morte", 0.8);
        this.addShake(14);
        this.sound.loadBgm("./assets/audio/vitoria.mp3", 0.3);
        void this.sound.tryPlayBgm();
      }
    }

    this.updateCamera(dt, p1, p2);
  }

  private updateCamera(dt: number, p1: Fighter, p2: Fighter): void {
    const dist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
    const targetZoom = Math.max(1, Math.min(1.32, 1.38 - dist / 1450));
    this.camZoom += (targetZoom - this.camZoom) * Math.min(1, 4.5 * dt);

    const midX = (p1.x + p2.x) / 2;
    const midY = (p1.y + p2.y) / 2;
    const halfViewW = this.width / (2 * this.camZoom);
    const halfViewH = this.height / (2 * this.camZoom);
    const clampedX = Math.max(halfViewW, Math.min(this.width - halfViewW, midX));
    const clampedY = Math.max(halfViewH, Math.min(this.height - halfViewH, midY));
    this.camX += (clampedX - this.camX) * Math.min(1, 6 * dt);
    this.camY += (clampedY - this.camY) * Math.min(1, 6 * dt);
  }

  private renderRocks(ctx: CanvasRenderingContext2D, arena: LoadedArenaSheet): void {
    // Kept unused placeholder replaced by direct rock snapshot in constructor
    void ctx;
    void arena;
  }

  private readonly rockPlacements: Array<{
    rect: RockRect;
    sx: number;
    sy: number;
    sw: number;
    sh: number;
    dx: number;
    dy: number;
  }> = [];
  private arenaImageRef: HTMLImageElement | null = null;

  private ensureRockSprites(arena: LoadedArenaSheet): void {
    if (this.arenaImageRef) return;
    this.arenaImageRef = arena.image;
    let rIdx = 0;
    for (const pl of arena.data.placements) {
      if (!pl.name.toLowerCase().includes("rock")) continue;
      const frame = arena.data.frames[pl.frameId];
      const rect = this.rocks[rIdx];
      rIdx += 1;
      if (!frame || !rect) continue;
      this.rockPlacements.push({
        rect,
        sx: frame.x,
        sy: frame.y,
        sw: frame.w,
        sh: frame.h,
        dx: Math.round(pl.x - frame.hot_spot[0]),
        dy: Math.round(pl.y - frame.hot_spot[1]),
      });
    }
  }

  render(ctx: CanvasRenderingContext2D, arenaSheet?: LoadedArenaSheet): void {
    if (arenaSheet) this.ensureRockSprites(arenaSheet);
    void this.renderRocks;

    ctx.save();
    ctx.imageSmoothingEnabled = false;

    const shakeX =
      this.shakeIntensity > 0 ? (Math.random() - 0.5) * 2 * this.shakeIntensity : 0;
    const shakeY =
      this.shakeIntensity > 0 ? (Math.random() - 0.5) * 2 * this.shakeIntensity : 0;

    ctx.translate(this.width / 2 + shakeX, this.height / 2 + shakeY);
    ctx.scale(this.camZoom, this.camZoom);
    ctx.translate(-this.camX, -this.camY);

    ctx.drawImage(this.arenaCanvas, 0, 0);

    if (this.arenaImageRef) {
      for (const rp of this.rockPlacements) {
        if (rp.rect.destroyed) continue;
        ctx.drawImage(
          this.arenaImageRef,
          rp.sx,
          rp.sy,
          rp.sw,
          rp.sh,
          rp.dx,
          rp.dy,
          rp.sw,
          rp.sh
        );
      }
    }

    if (this.debug) {
      this.renderRockDebug(ctx);
    }

    const sortedFighters = [...this.fighters].sort((a, b) => a.y - b.y);

    for (const fighter of sortedFighters) {
      if (fighter.elevation === 0) fighter.render(ctx, this.debug);
    }
    for (const beam of this.beams) {
      if (beam.elevation === 0) beam.render(ctx, this.debug);
    }
    for (const proj of this.projectiles) {
      if (proj.elevation === 0) proj.render(ctx, this.debug);
    }

    for (const fighter of sortedFighters) {
      if (fighter.elevation === 1) fighter.render(ctx, this.debug);
    }
    for (const beam of this.beams) {
      if (beam.elevation === 1) beam.render(ctx, this.debug);
    }
    for (const proj of this.projectiles) {
      if (proj.elevation === 1) proj.render(ctx, this.debug);
    }

    for (const ret of this.reticles) ret.render(ctx);
    for (const eff of this.areaEffects) eff.render(ctx);
    for (const orb of this.genkiOrbs) orb.render(ctx);
    for (const aura of this.auras) aura.render(ctx);
    for (const spark of this.sparks) spark.render(ctx);

    for (const ft of this.floatingTexts) {
      const alpha = Math.max(0, 1 - ft.timer / ft.maxTimer);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = "bold 13px ui-monospace, monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = "#000";
      ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }

    ctx.restore();

    this.renderHud(ctx);
  }

  private renderRockDebug(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.strokeStyle = "rgba(255, 146, 43, 0.9)";
    ctx.fillStyle = "rgba(255, 146, 43, 0.14)";
    ctx.lineWidth = 1;
    ctx.font = "10px ui-monospace, SFMono-Regular, Menlo, monospace";
    for (const rock of this.rocks) {
      if (rock.destroyed) continue;
      ctx.fillRect(rock.x, rock.y, rock.w, rock.h);
      ctx.strokeRect(rock.x + 0.5, rock.y + 0.5, rock.w - 1, rock.h - 1);
      ctx.fillStyle = "#ffa94d";
      ctx.fillText(`Lv.1 (${rock.hp})`, rock.x + 3, rock.y + 11);
      ctx.fillStyle = "rgba(255, 146, 43, 0.14)";
    }
    ctx.restore();
  }

  private renderHud(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.fillStyle = "rgba(8, 11, 18, 0.78)";
    ctx.fillRect(10, 8, 336, 48);
    ctx.fillRect(this.width - 346, 8, 336, 48);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
    ctx.lineWidth = 1;
    ctx.strokeRect(10.5, 8.5, 335, 47);
    ctx.strokeRect(this.width - 345.5, 8.5, 335, 47);

    this.drawFighterBar(ctx, this.fighters[0], 16, 13, false);
    this.drawFighterBar(ctx, this.fighters[1], this.width - 340, 13, true);

    ctx.font = "11px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(8, 11, 18, 0.72)";
    ctx.fillRect(this.width / 2 - 96, 10, 192, 20);
    if (this.tournamentStage !== undefined && this.tournamentTotal !== undefined) {
      ctx.fillStyle = "#ffd43b";
      ctx.fillText(
        `TORNEIO ${this.tournamentStage}/${this.tournamentTotal} | [M] Som`,
        this.width / 2,
        24
      );
    } else if (this.sound.isMuted) {
      ctx.fillStyle = "#ff6b6b";
      ctx.fillText("Som: OFF [M] | Esc: Menu", this.width / 2, 24);
    } else if (this.sound.isBgmPlaying) {
      ctx.fillStyle = "#8ce99a";
      ctx.fillText("Som: ON [M] | Esc: Menu", this.width / 2, 24);
    } else {
      ctx.fillStyle = "#ffd166";
      ctx.fillText("Clique [M] | Esc: Menu", this.width / 2, 24);
    }

    if (this.clashHud) {
      const boxW = 360;
      const boxX = this.width / 2 - boxW / 2;
      ctx.fillStyle = "rgba(10, 14, 22, 0.88)";
      ctx.fillRect(boxX, 56, boxW, 38);
      ctx.strokeStyle = "#ffd43b";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(boxX + 0.5, 56.5, boxW - 1, 37);

      ctx.fillStyle = "#ffd43b";
      ctx.font = "bold 12px ui-monospace, monospace";
      ctx.fillText(
        "CHOQUE DE PODERES! APERTE ATAQUE!",
        this.width / 2,
        71
      );

      const barW = 320;
      const barX = this.width / 2 - barW / 2;
      const barY = 78;
      ctx.fillStyle = "#1c2333";
      ctx.fillRect(barX, barY, barW, 8);
      const p1Ratio = Math.max(0.05, Math.min(0.95, (this.clashHud.balance + 1) / 2));
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(barX, barY, Math.round(barW * p1Ratio), 8);
      ctx.fillStyle = "#ff6b6b";
      ctx.fillRect(
        barX + Math.round(barW * p1Ratio),
        barY,
        barW - Math.round(barW * p1Ratio),
        8
      );
      ctx.fillStyle = "#ffd43b";
      ctx.fillRect(
        barX,
        barY + 10,
        Math.round(barW * this.clashHud.remainingRatio),
        2
      );
    }

    if (this.debug) {
      ctx.font = "12px ui-monospace, SFMono-Regular, Menlo, monospace";
      ctx.fillStyle = "rgba(8, 11, 18, 0.82)";
      ctx.fillRect(this.width / 2 - 175, 34, 350, 22);
      ctx.fillStyle = "#ffd166";
      ctx.fillText(
        "DEBUG [F1] | red=hot_spot | cyan=action | orange=rock Lv.1",
        this.width / 2,
        49
      );
    }

    if (this.winnerLabel) {
      ctx.fillStyle = "rgba(8, 11, 18, 0.82)";
      ctx.fillRect(this.width / 2 - 230, this.height / 2 - 68, 460, 136);
      ctx.strokeStyle = "#ffd43b";
      ctx.lineWidth = 3;
      ctx.strokeRect(this.width / 2 - 230, this.height / 2 - 68, 460, 136);
      ctx.fillStyle = "#ffd43b";
      ctx.font = "bold 28px system-ui, sans-serif";
      const isChamp =
        this.mode === "tournament" &&
        this.winnerId === "p1" &&
        !this.onNextTournamentMatch;
      ctx.fillText(
        isChamp ? "CAMPEAO DO TORNEIO!" : `${this.winnerLabel} VENCEU!`,
        this.width / 2,
        this.height / 2 - 14
      );
      ctx.fillStyle = "#e6edf3";
      ctx.font = "15px ui-monospace, SFMono-Regular, Menlo, monospace";
      const hint =
        this.mode === "tournament" &&
        this.winnerId === "p1" &&
        this.onNextTournamentMatch
          ? "[Enter / R] Proxima Luta   |   [Esc] Menu"
          : "[R] Revanche   |   [Esc] Selecao de Personagens";
      ctx.fillText(hint, this.width / 2, this.height / 2 + 32);
    }
    ctx.restore();
  }

  private drawFighterBar(
    ctx: CanvasRenderingContext2D,
    fighter: Fighter,
    x: number,
    y: number,
    alignRight: boolean
  ): void {
    const portW = 36;
    const portH = 38;
    const portX = alignRight ? x + 324 - portW : x;
    const barX = alignRight ? x : x + portW + 8;
    const barW = 280;

    // Portrait box
    ctx.fillStyle = "#121826";
    ctx.fillRect(portX, y, portW, portH);
    const pFrame = this.portraitsSheet.data.frames[fighter.portraitFrame];
    if (pFrame) {
      drawSpriteFrame(
        ctx,
        this.portraitsSheet,
        fighter.portraitFrame,
        portX + portW / 2 + (pFrame.hot_spot[0] - pFrame.w / 2) * 0.45,
        y + 3 + pFrame.hot_spot[1] * 0.45,
        0.45
      );
    }
    ctx.strokeStyle = fighter.isSuperSaiyan ? "#ffd43b" : fighter.accentColor;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(portX + 0.5, y + 0.5, portW - 1, portH - 1);

    ctx.font = "bold 12px system-ui, sans-serif";
    ctx.fillStyle = fighter.isSuperSaiyan ? "#ffe047" : fighter.accentColor;
    ctx.textAlign = alignRight ? "right" : "left";
    const statusTag = fighter.isSuperSaiyan
      ? ` [${fighter.superLabel}]`
      : fighter.ki >= fighter.maxKi
        ? " [KI MAX]"
        : fighter.canUseUltimate
          ? " [ULT]"
          : "";
    const nvLabel = fighter.elevation === 1 ? "NV 1" : "NV 0";
    ctx.fillText(
      `${fighter.label}${statusTag} · ${nvLabel}`,
      alignRight ? barX + barW : barX,
      y + 10
    );

    const hpRatio = fighter.hp / fighter.maxHp;
    ctx.fillStyle = "#222938";
    ctx.fillRect(barX, y + 15, barW, 9);
    ctx.fillStyle = hpRatio > 0.35 ? "#38d399" : "#ff5c5c";
    const hpW = Math.round(barW * hpRatio);
    ctx.fillRect(alignRight ? barX + barW - hpW : barX, y + 15, hpW, 9);

    const kiRatio = fighter.ki / fighter.maxKi;
    ctx.fillStyle = "#19202d";
    ctx.fillRect(barX, y + 27, barW, 6);
    ctx.fillStyle = fighter.isSuperSaiyan
      ? "#ffd43b"
      : fighter.canUseUltimate
        ? "#ffa94d"
        : "#38bdf8";
    const kiW = Math.round(barW * kiRatio);
    ctx.fillRect(alignRight ? barX + barW - kiW : barX, y + 27, kiW, 6);
  }
}
