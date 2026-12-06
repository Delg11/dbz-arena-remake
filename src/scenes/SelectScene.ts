import type { LoadedSpriteSheet, RosterData } from "../assets/types";
import type { Input } from "../engine/Input";
import type { SoundManager } from "../engine/SoundManager";
import { drawSpriteFrame } from "../engine/SpriteRenderer";

export type GameMode = "1p" | "2p" | "tournament";

export interface MatchSelection {
  p1Index: number;
  p2Index: number;
  arenaIndex: number;
  mode: GameMode;
}

const MODES: GameMode[] = ["1p", "tournament", "2p"];
const MODE_LABELS: Record<GameMode, string> = {
  "1p": "1P vs CPU",
  tournament: "TORNEIO (7 Lutas)",
  "2p": "2P LOCAL",
};

const SPECIAL_NAMES: Record<string, string> = {
  kamehameha: "Kamehameha",
  masenko: "Masenko",
  kienzan: "Kienzan (Perfura)",
  homing: "Teleguiado x3",
  kikoho: "Kikoho",
  burning: "Burning Attack",
  shield: "Campo de Forca",
  death_beam: "Raio Energetico",
};

export class SelectScene {
  readonly width = 1024;
  readonly height = 768;
  private readonly roster: RosterData;
  private readonly portraits: LoadedSpriteSheet;
  private readonly sound: SoundManager;
  private readonly onConfirm: (sel: MatchSelection) => void;
  private readonly tournamentWins: number;

  private p1Index = 0;
  private p2Index = 1;
  private arenaIndex = 0;
  private mode: GameMode = "1p";
  private starting = false;

  constructor(params: {
    roster: RosterData;
    portraits: LoadedSpriteSheet;
    sound: SoundManager;
    tournamentWins: number;
    initial?: MatchSelection;
    onConfirm: (sel: MatchSelection) => void;
  }) {
    this.roster = params.roster;
    this.portraits = params.portraits;
    this.sound = params.sound;
    this.tournamentWins = params.tournamentWins;
    this.onConfirm = params.onConfirm;
    if (params.initial) {
      this.p1Index = params.initial.p1Index;
      this.p2Index = params.initial.p2Index;
      this.arenaIndex = params.initial.arenaIndex;
      this.mode = params.initial.mode;
    }
  }

  private moveGrid(idx: number, dx: number, dy: number): number {
    const cols = 4;
    const total = this.roster.fighters.length;
    const col = ((idx % cols) + dx + cols) % cols;
    const row = (Math.floor(idx / cols) + dy + 2) % 2;
    return (row * cols + col) % total;
  }

  update(_dt: number, input: Input): void {
    if (this.starting) return;

    if (input.wasPressed("KeyM")) {
      this.sound.toggleMute();
    }
    if (input.wasPressed("Tab")) {
      const next = (MODES.indexOf(this.mode) + 1) % MODES.length;
      this.mode = MODES[next];
      this.sound.playSfx("select", 0.55);
    }
    if (
      input.wasPressed("KeyQ") ||
      input.wasPressed("KeyE") ||
      input.wasPressed("Digit1") ||
      input.wasPressed("Digit2")
    ) {
      this.arenaIndex = (this.arenaIndex + 1) % this.roster.arenas.length;
      this.sound.playSfx("select", 0.55);
    }

    let p1Moved = false;
    if (input.wasPressed("KeyA")) {
      this.p1Index = this.moveGrid(this.p1Index, -1, 0);
      p1Moved = true;
    }
    if (input.wasPressed("KeyD")) {
      this.p1Index = this.moveGrid(this.p1Index, 1, 0);
      p1Moved = true;
    }
    if (input.wasPressed("KeyW")) {
      this.p1Index = this.moveGrid(this.p1Index, 0, -1);
      p1Moved = true;
    }
    if (input.wasPressed("KeyS")) {
      this.p1Index = this.moveGrid(this.p1Index, 0, 1);
      p1Moved = true;
    }
    if (p1Moved) this.sound.playSfx("select", 0.55);

    if (this.mode !== "tournament") {
      let p2Moved = false;
      if (input.wasPressed("ArrowLeft")) {
        this.p2Index = this.moveGrid(this.p2Index, -1, 0);
        p2Moved = true;
      }
      if (input.wasPressed("ArrowRight")) {
        this.p2Index = this.moveGrid(this.p2Index, 1, 0);
        p2Moved = true;
      }
      if (input.wasPressed("ArrowUp")) {
        this.p2Index = this.moveGrid(this.p2Index, 0, -1);
        p2Moved = true;
      }
      if (input.wasPressed("ArrowDown")) {
        this.p2Index = this.moveGrid(this.p2Index, 0, 1);
        p2Moved = true;
      }
      if (p2Moved) this.sound.playSfx("select", 0.55);
    }

    if (
      input.wasPressed("Enter") ||
      input.wasPressed("Space") ||
      input.wasPressed("KeyJ")
    ) {
      this.starting = true;
      this.sound.playSfx("decision", 0.75);
      this.onConfirm({
        p1Index: this.p1Index,
        p2Index: this.p2Index,
        arenaIndex: this.arenaIndex,
        mode: this.mode,
      });
    }
  }

  render(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.imageSmoothingEnabled = false;

    const grad = ctx.createLinearGradient(0, 0, 0, this.height);
    grad.addColorStop(0, "#0b1220");
    grad.addColorStop(1, "#18122b");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.textAlign = "center";
    ctx.fillStyle = "#ffd43b";
    ctx.font = "bold 34px system-ui, sans-serif";
    ctx.fillText("DRAGON BALL Z - ARENA", this.width / 2, 62);

    ctx.fillStyle = "#a5b4fc";
    ctx.font = "14px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText(
      `Modo: ${MODE_LABELS[this.mode]} [Tab]  |  Arena: ${this.roster.arenas[this.arenaIndex].name} [Q/E]  |  Torneios Vencidos: ${this.tournamentWins}`,
      this.width / 2,
      98
    );

    const cardW = 148;
    const cardH = 166;
    const gap = 24;
    const gridW = cardW * 4 + gap * 3;
    const startX = (this.width - gridW) / 2;
    const startY = 136;

    this.roster.fighters.forEach((f, i) => {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const x = startX + col * (cardW + gap);
      const y = startY + row * (cardH + gap);

      const isP1 = i === this.p1Index;
      const isP2 = this.mode !== "tournament" && i === this.p2Index;

      ctx.fillStyle = "rgba(18, 25, 42, 0.9)";
      ctx.fillRect(x, y, cardW, cardH);

      if (isP1 && isP2) {
        ctx.strokeStyle = "#ffd43b";
        ctx.lineWidth = 4;
        ctx.strokeRect(x, y, cardW, cardH);
      } else if (isP1) {
        ctx.strokeStyle = "#ff9f1c";
        ctx.lineWidth = 4;
        ctx.strokeRect(x, y, cardW, cardH);
      } else if (isP2) {
        ctx.strokeStyle = "#4cc9f0";
        ctx.lineWidth = 4;
        ctx.strokeRect(x, y, cardW, cardH);
      } else {
        ctx.strokeStyle = "#2b3545";
        ctx.lineWidth = 2;
        ctx.strokeRect(x, y, cardW, cardH);
      }

      const frame = this.portraits.data.frames[f.portraitFrame];
      if (frame) {
        drawSpriteFrame(
          ctx,
          this.portraits,
          f.portraitFrame,
          x + cardW / 2 + frame.hot_spot[0] - frame.w / 2,
          y + 18 + frame.hot_spot[1],
          1.3
        );
      }

      ctx.fillStyle = "#f0f6fc";
      ctx.font = "bold 15px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(f.name, x + cardW / 2, y + 144);

      ctx.fillStyle = "#8b949e";
      ctx.font = "11px ui-monospace, monospace";
      ctx.fillText(SPECIAL_NAMES[f.specialType] ?? f.specialType, x + cardW / 2, y + 160);

      if (isP1) {
        ctx.fillStyle = "#ff9f1c";
        ctx.font = "bold 12px ui-monospace, monospace";
        ctx.textAlign = "left";
        ctx.fillText("P1", x + 8, y + 18);
      }
      if (isP2) {
        ctx.fillStyle = "#4cc9f0";
        ctx.font = "bold 12px ui-monospace, monospace";
        ctx.textAlign = "right";
        ctx.fillText(this.mode === "1p" ? "CPU" : "P2", x + cardW - 8, y + 18);
      }
    });

    const p1 = this.roster.fighters[this.p1Index];
    const p2 = this.roster.fighters[this.p2Index];

    const drawCard = (
      f: typeof p1,
      x: number,
      y: number,
      w: number,
      tag: string,
      color: string
    ): void => {
      ctx.fillStyle = "rgba(14, 20, 34, 0.92)";
      ctx.fillRect(x, y, w, 118);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, w, 118);

      ctx.textAlign = "left";
      ctx.fillStyle = color;
      ctx.font = "bold 16px system-ui, sans-serif";
      ctx.fillText(`${tag}: ${f.name}`, x + 12, y + 22);

      // Mini stat bars (HP / VEL / POD)
      const stats: Array<[string, number, string]> = [
        ["HP", (f.maxHp - 85) / 35, "#38d399"],
        ["VEL", (f.speedMult - 0.9) / 0.22, "#38bdf8"],
        ["POD", (f.powerMult - 0.95) / 0.2, "#ffd43b"],
      ];
      stats.forEach(([lbl, ratio, col], idx) => {
        const bx = x + 12 + idx * 124;
        const by = y + 32;
        ctx.fillStyle = "#8b949e";
        ctx.font = "10px ui-monospace, monospace";
        ctx.fillText(lbl, bx, by + 8);
        ctx.fillStyle = "#1e2738";
        ctx.fillRect(bx + 26, by + 1, 86, 7);
        ctx.fillStyle = col;
        ctx.fillRect(
          bx + 26,
          by + 1,
          Math.max(8, Math.min(86, Math.round(86 * ratio))),
          7
        );
      });

      ctx.fillStyle = "#c9d1d9";
      ctx.font = "11px ui-monospace, monospace";
      ctx.fillText(`Passiva: ${f.passiveLabel}`, x + 12, y + 64);
      ctx.fillStyle = "#74c0fc";
      ctx.fillText(`Especial: ${f.specialName}`, x + 12, y + 84);
      ctx.fillStyle = "#ffd43b";
      ctx.fillText(`Super Esp: ${f.ultimateName}`, x + 12, y + 104);
    };

    drawCard(p1, 102, 502, 390, "P1", "#ff9f1c");
    if (this.mode === "tournament") {
      ctx.fillStyle = "rgba(14, 20, 34, 0.92)";
      ctx.fillRect(532, 502, 390, 118);
      ctx.strokeStyle = "#4cc9f0";
      ctx.lineWidth = 2;
      ctx.strokeRect(532, 502, 390, 118);
      ctx.textAlign = "center";
      ctx.fillStyle = "#4cc9f0";
      ctx.font = "bold 16px system-ui, sans-serif";
      ctx.fillText("MODO TORNEIO (7 LUTAS)", 727, 536);
      ctx.fillStyle = "#c9d1d9";
      ctx.font = "12px ui-monospace, monospace";
      ctx.fillText("Enfrente todos os guerreiros em sequencia", 727, 566);
      ctx.fillStyle = "#e599f7";
      ctx.fillText("Chefe Final: Freeza (Supernova)", 727, 592);
    } else {
      drawCard(
        p2,
        532,
        502,
        390,
        this.mode === "1p" ? "CPU" : "P2",
        "#4cc9f0"
      );
    }

    ctx.textAlign = "center";
    ctx.fillStyle = this.starting ? "#ffd43b" : "#38d399";
    ctx.font = "bold 18px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText(
      this.starting
        ? "CARREGANDO ARENA..."
        : "ENTER / ESPACO / START (Gamepad) para Lutar!",
      this.width / 2,
      658
    );

    ctx.fillStyle = "#8b949e";
    ctx.font = "13px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText(
      "P1: WASD | P2: Setas | Tab: Modo | Q/E: Arena | M: Som | Suporte a 1-2 Gamepads USB/BT",
      this.width / 2,
      692
    );

    ctx.restore();
  }
}
