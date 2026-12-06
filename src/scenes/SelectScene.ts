import type {
  FighterRosterEntry,
  LoadedSpriteSheet,
  RosterData,
} from "../assets/types";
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
  "1p": "1P VS CPU",
  tournament: "TORNEIO (7 LUTAS)",
  "2p": "2P LOCAL",
};

function drawSlantedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  skew = 12
): void {
  ctx.beginPath();
  ctx.moveTo(x + skew, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w - skew, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
}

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
  private elapsed = 0;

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

  update(dt: number, input: Input): void {
    this.elapsed += dt;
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

  private renderBackground(ctx: CanvasRenderingContext2D): void {
    const bg = ctx.createLinearGradient(0, 0, 0, this.height);
    bg.addColorStop(0, "#070b16");
    bg.addColorStop(0.55, "#111936");
    bg.addColorStop(1, "#090c16");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, this.width, this.height);

    // Subtle opposing P1 (orange) vs P2 (cyan) radial glows
    const p1Glow = ctx.createRadialGradient(220, 260, 20, 220, 260, 340);
    p1Glow.addColorStop(0, "rgba(255, 145, 28, 0.2)");
    p1Glow.addColorStop(1, "rgba(255, 145, 28, 0)");
    ctx.fillStyle = p1Glow;
    ctx.fillRect(0, 0, this.width, this.height);

    const p2Glow = ctx.createRadialGradient(804, 260, 20, 804, 260, 340);
    p2Glow.addColorStop(0, "rgba(56, 189, 248, 0.2)");
    p2Glow.addColorStop(1, "rgba(56, 189, 248, 0)");
    ctx.fillStyle = p2Glow;
    ctx.fillRect(0, 0, this.width, this.height);

    // Diagonal arcade speed streaks
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.035)";
    ctx.lineWidth = 2;
    for (let i = -4; i < 16; i += 1) {
      const offset = ((this.elapsed * 32) % 90) + i * 90;
      ctx.beginPath();
      ctx.moveTo(offset, 0);
      ctx.lineTo(offset - 220, this.height);
      ctx.stroke();
    }

    // Perspective horizon grid at bottom half
    const horizonY = 432;
    ctx.strokeStyle = "rgba(76, 201, 240, 0.08)";
    ctx.lineWidth = 1;
    for (let r = 0; r <= 7; r += 1) {
      const t = r / 7;
      const y = horizonY + t * t * (this.height - horizonY);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.width, y);
      ctx.stroke();
    }
    for (let c = -6; c <= 6; c += 1) {
      ctx.beginPath();
      ctx.moveTo(this.width / 2 + c * 68, horizonY);
      ctx.lineTo(this.width / 2 + c * 170, this.height);
      ctx.stroke();
    }

    // Rising Ki motes
    for (let i = 0; i < 18; i += 1) {
      const px = ((i * 173 + 60) % (this.width - 40)) + 20;
      const speed = 22 + (i % 5) * 9;
      const py =
        this.height - (((this.elapsed * speed + i * 95) % (this.height + 40)) - 20);
      const radius = 1.5 + (i % 3) * 0.8;
      ctx.fillStyle =
        i % 2 === 0 ? "rgba(255, 212, 59, 0.28)" : "rgba(56, 189, 248, 0.25)";
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private renderHeader(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.fillStyle = "rgba(8, 12, 22, 0.85)";
    ctx.fillRect(0, 0, this.width, 114);
    ctx.fillStyle = "#ffd43b";
    ctx.fillRect(0, 112, this.width, 2);

    // Side info badges: Arena & Tournament Wins
    drawSlantedRect(ctx, 20, 16, 236, 36, 10);
    ctx.fillStyle = "rgba(22, 31, 54, 0.92)";
    ctx.fill();
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = "left";
    ctx.fillStyle = "#7dd3fc";
    ctx.font = "bold 10px ui-monospace, monospace";
    ctx.fillText("ARENA [Q/E]", 34, 30);
    ctx.fillStyle = "#f0f6fc";
    ctx.font = "bold 13px system-ui, sans-serif";
    ctx.fillText(this.roster.arenas[this.arenaIndex].name.toUpperCase(), 34, 46);

    drawSlantedRect(ctx, this.width - 256, 16, 236, 36, 10);
    ctx.fillStyle = "rgba(22, 31, 54, 0.92)";
    ctx.fill();
    ctx.strokeStyle = "#ffd43b";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.textAlign = "right";
    ctx.fillStyle = "#ffd43b";
    ctx.font = "bold 10px ui-monospace, monospace";
    ctx.fillText("CAMPEONATOS", this.width - 34, 30);
    ctx.fillStyle = "#f0f6fc";
    ctx.font = "bold 13px system-ui, sans-serif";
    ctx.fillText(`${this.tournamentWins} VENCIDO(S)`, this.width - 34, 46);

    // Center DBZ arcade title
    const titleGrad = ctx.createLinearGradient(0, 14, 0, 48);
    titleGrad.addColorStop(0, "#fff3bf");
    titleGrad.addColorStop(0.5, "#ffd43b");
    titleGrad.addColorStop(1, "#ff6b1a");
    ctx.textAlign = "center";
    ctx.font = "italic 900 32px system-ui, sans-serif";
    ctx.lineWidth = 5;
    ctx.strokeStyle = "#080c16";
    ctx.strokeText("DRAGON BALL Z", this.width / 2, 42);
    ctx.fillStyle = titleGrad;
    ctx.fillText("DRAGON BALL Z", this.width / 2, 42);

    drawSlantedRect(ctx, this.width / 2 - 84, 48, 168, 18, 8);
    ctx.fillStyle = "#e63946";
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.font = "bold 11px ui-monospace, monospace";
    ctx.fillText("ARENA REMAKE", this.width / 2, 61);

    // Mode tabs bar
    const tabW = 166;
    const tabGap = 12;
    const totalTabsW = tabW * MODES.length + tabGap * (MODES.length - 1);
    const tabsX = (this.width - totalTabsW) / 2;

    MODES.forEach((m, idx) => {
      const tx = tabsX + idx * (tabW + tabGap);
      const ty = 74;
      const active = m === this.mode;
      drawSlantedRect(ctx, tx, ty, tabW, 28, 10);
      ctx.fillStyle = active ? "#ffd43b" : "rgba(22, 31, 54, 0.85)";
      ctx.fill();
      ctx.strokeStyle = active ? "#fff3bf" : "#334155";
      ctx.lineWidth = active ? 2 : 1;
      ctx.stroke();

      ctx.fillStyle = active ? "#0b1020" : "#cbd5e1";
      ctx.font = "bold 12px ui-monospace, monospace";
      ctx.fillText(MODE_LABELS[m], tx + tabW / 2, ty + 18);
    });

    ctx.fillStyle = "#94a3b8";
    ctx.font = "10px ui-monospace, monospace";
    ctx.fillText("[TAB] ALTERNAR MODO", this.width / 2, 109);
    ctx.restore();
  }

  private renderFighterPanel(
    ctx: CanvasRenderingContext2D,
    fighter: FighterRosterEntry,
    x: number,
    y: number,
    w: number,
    h: number,
    tag: string,
    accent: string
  ): void {
    ctx.save();
    drawSlantedRect(ctx, x, y, w, h, 16);
    const panelGrad = ctx.createLinearGradient(x, y, x, y + h);
    panelGrad.addColorStop(0, "rgba(18, 27, 50, 0.94)");
    panelGrad.addColorStop(1, "rgba(10, 15, 30, 0.96)");
    ctx.fillStyle = panelGrad;
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Top tag banner
    drawSlantedRect(ctx, x + 16, y - 10, 118, 24, 8);
    ctx.fillStyle = accent;
    ctx.fill();
    ctx.textAlign = "center";
    ctx.fillStyle = "#080c16";
    ctx.font = "900 13px ui-monospace, monospace";
    ctx.fillText(tag, x + 75, y + 6);

    // Enlarged portrait pedestal
    const portX = x + 24;
    const portY = y + 26;
    const portBoxW = 148;
    const portBoxH = 160;

    const aura = ctx.createRadialGradient(
      portX + portBoxW / 2,
      portY + portBoxH / 2,
      10,
      portX + portBoxW / 2,
      portY + portBoxH / 2,
      86
    );
    aura.addColorStop(0, `${accent}55`);
    aura.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = aura;
    ctx.fillRect(portX - 8, portY - 8, portBoxW + 16, portBoxH + 16);

    drawSlantedRect(ctx, portX, portY, portBoxW, portBoxH, 10);
    ctx.fillStyle = "rgba(8, 12, 24, 0.78)";
    ctx.fill();
    ctx.strokeStyle = `${accent}99`;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const pFrame = this.portraits.data.frames[fighter.portraitFrame];
    if (pFrame) {
      const scale = Math.min(
        2.1,
        (portBoxW - 18) / Math.max(1, pFrame.w),
        (portBoxH - 18) / Math.max(1, pFrame.h)
      );
      drawSpriteFrame(
        ctx,
        this.portraits,
        fighter.portraitFrame,
        portX + (portBoxW - pFrame.w * scale) / 2 + pFrame.hot_spot[0] * scale,
        portY + (portBoxH - pFrame.h * scale) / 2 + pFrame.hot_spot[1] * scale,
        scale
      );
    }

    // Fighter title + super form badge
    const infoX = portX + portBoxW + 18;
    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    ctx.font = "italic 900 25px system-ui, sans-serif";
    ctx.fillText(fighter.name.toUpperCase(), infoX, y + 52);

    drawSlantedRect(ctx, infoX, y + 60, 114, 20, 7);
    ctx.fillStyle = "rgba(255, 212, 59, 0.16)";
    ctx.fill();
    ctx.strokeStyle = "#ffd43b";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = "#ffd43b";
    ctx.font = "bold 10px ui-monospace, monospace";
    ctx.fillText(`FORMA: ${fighter.superLabel}`, infoX + 10, y + 73);

    // Segmented arcade stat bars
    const stats: Array<[string, number, string]> = [
      ["VIDA", (fighter.maxHp - 85) / 35, "#38d399"],
      ["VEL", (fighter.speedMult - 0.9) / 0.22, "#38bdf8"],
      ["PODER", (fighter.powerMult - 0.95) / 0.2, "#ffd43b"],
    ];
    stats.forEach(([label, ratio, color], idx) => {
      const sy = y + 96 + idx * 28;
      ctx.fillStyle = "#94a3b8";
      ctx.font = "bold 10px ui-monospace, monospace";
      ctx.fillText(label, infoX, sy + 11);

      const segments = 8;
      const filled = Math.max(
        1,
        Math.min(segments, Math.round(Math.max(0.15, Math.min(1, ratio)) * segments))
      );
      for (let s = 0; s < segments; s += 1) {
        const sx = infoX + 46 + s * 22;
        drawSlantedRect(ctx, sx, sy, 18, 12, 4);
        ctx.fillStyle = s < filled ? color : "rgba(30, 41, 59, 0.85)";
        ctx.fill();
      }
    });

    // Bottom move-set strip inside showcase
    const stripY = y + 196;
    drawSlantedRect(ctx, x + 20, stripY, w - 48, 72, 10);
    ctx.fillStyle = "rgba(7, 11, 22, 0.72)";
    ctx.fill();
    ctx.strokeStyle = "rgba(148, 163, 184, 0.25)";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = "#cbd5e1";
    ctx.font = "11px ui-monospace, monospace";
    ctx.fillText(`PASSIVA  : ${fighter.passiveLabel}`, x + 36, stripY + 21);
    ctx.fillStyle = "#7dd3fc";
    ctx.fillText(`ESPECIAL : ${fighter.specialName}`, x + 36, stripY + 41);
    ctx.fillStyle = "#ffd43b";
    ctx.fillText(`ULTIMATE : ${fighter.ultimateName}`, x + 36, stripY + 61);
    ctx.restore();
  }

  private renderTournamentPanel(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number
  ): void {
    ctx.save();
    drawSlantedRect(ctx, x, y, w, h, 16);
    const panelGrad = ctx.createLinearGradient(x, y, x, y + h);
    panelGrad.addColorStop(0, "rgba(30, 20, 56, 0.94)");
    panelGrad.addColorStop(1, "rgba(12, 14, 30, 0.96)");
    ctx.fillStyle = panelGrad;
    ctx.fill();
    ctx.strokeStyle = "#a855f7";
    ctx.lineWidth = 2.5;
    ctx.stroke();

    drawSlantedRect(ctx, x + 16, y - 10, 170, 24, 8);
    ctx.fillStyle = "#a855f7";
    ctx.fill();
    ctx.textAlign = "center";
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 13px ui-monospace, monospace";
    ctx.fillText("MODO TORNEIO", x + 101, y + 6);

    ctx.fillStyle = "#ffd43b";
    ctx.font = "italic 900 24px system-ui, sans-serif";
    ctx.fillText("7 DESAFIOS CONSECUTIVOS", x + w / 2, y + 68);

    ctx.fillStyle = "#e2e8f0";
    ctx.font = "13px ui-monospace, monospace";
    ctx.fillText("Derrote todos os guerreiros Z em sequencia.", x + w / 2, y + 114);
    ctx.fillText("A dificuldade aumenta a cada rodada.", x + w / 2, y + 140);

    drawSlantedRect(ctx, x + 44, y + 174, w - 88, 66, 10);
    ctx.fillStyle = "rgba(126, 34, 206, 0.25)";
    ctx.fill();
    ctx.strokeStyle = "#e879f9";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = "#f0abfc";
    ctx.font = "bold 12px ui-monospace, monospace";
    ctx.fillText("CHEFE FINAL DA ARENA", x + w / 2, y + 199);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 18px system-ui, sans-serif";
    ctx.fillText("FREEZA  ·  SUPERNOVA", x + w / 2, y + 225);
    ctx.restore();
  }

  private renderVsEmblem(ctx: CanvasRenderingContext2D): void {
    const cx = this.width / 2;
    const cy = 272;
    const pulse = 1 + Math.sin(this.elapsed * 4.5) * 0.05;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(pulse, pulse);

    const glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 56);
    glow.addColorStop(0, "rgba(255, 212, 59, 0.7)");
    glow.addColorStop(0.6, "rgba(255, 107, 26, 0.22)");
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 56, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#0b1020";
    ctx.strokeStyle = "#ffd43b";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 32, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "italic 900 30px system-ui, sans-serif";
    ctx.lineWidth = 5;
    ctx.strokeStyle = "#080c16";
    ctx.strokeText("VS", 0, 2);
    ctx.fillStyle = "#ffd43b";
    ctx.fillText("VS", 0, 2);
    ctx.restore();
  }

  private renderRosterGrid(ctx: CanvasRenderingContext2D): void {
    const cardW = 178;
    const cardH = 104;
    const gapX = 16;
    const gapY = 14;
    const gridW = cardW * 4 + gapX * 3;
    const startX = (this.width - gridW) / 2;
    const startY = 436;
    const pulse = 0.65 + 0.35 * Math.sin(this.elapsed * 6);

    this.roster.fighters.forEach((f, i) => {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const x = startX + col * (cardW + gapX);
      const y = startY + row * (cardH + gapY);

      const isP1 = i === this.p1Index;
      const isP2 = this.mode !== "tournament" && i === this.p2Index;

      ctx.save();
      drawSlantedRect(ctx, x, y, cardW, cardH, 10);
      ctx.fillStyle =
        isP1 || isP2 ? "rgba(24, 36, 66, 0.96)" : "rgba(14, 20, 38, 0.88)";
      ctx.fill();

      if (isP1 && isP2) {
        ctx.strokeStyle = "#ffd43b";
        ctx.lineWidth = 3.5;
        ctx.globalAlpha = pulse;
        ctx.stroke();
        ctx.globalAlpha = 1;
      } else if (isP1) {
        ctx.strokeStyle = "#ff9f1c";
        ctx.lineWidth = 3.5;
        ctx.stroke();
      } else if (isP2) {
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 3.5;
        ctx.stroke();
      } else {
        ctx.strokeStyle = "#2b3954";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      const frame = this.portraits.data.frames[f.portraitFrame];
      if (frame) {
        const scale = Math.min(
          1.05,
          (cardW - 26) / Math.max(1, frame.w),
          (cardH - 34) / Math.max(1, frame.h)
        );
        drawSpriteFrame(
          ctx,
          this.portraits,
          f.portraitFrame,
          x + (cardW - frame.w * scale) / 2 + frame.hot_spot[0] * scale,
          y + 4 + (cardH - 30 - frame.h * scale) / 2 + frame.hot_spot[1] * scale,
          scale
        );
      }

      // Nameplate at card bottom
      ctx.fillStyle = "rgba(8, 12, 22, 0.88)";
      ctx.fillRect(x + 6, y + cardH - 25, cardW - 16, 20);
      ctx.fillStyle = isP1 || isP2 ? "#ffffff" : "#cbd5e1";
      ctx.font = "bold 13px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(f.name.toUpperCase(), x + cardW / 2, y + cardH - 10);

      if (isP1) {
        drawSlantedRect(ctx, x + 6, y + 6, 34, 18, 4);
        ctx.fillStyle = "#ff9f1c";
        ctx.fill();
        ctx.fillStyle = "#080c16";
        ctx.font = "900 11px ui-monospace, monospace";
        ctx.fillText("P1", x + 23, y + 19);
      }
      if (isP2) {
        drawSlantedRect(ctx, x + cardW - 48, y + 6, 40, 18, 4);
        ctx.fillStyle = "#38bdf8";
        ctx.fill();
        ctx.fillStyle = "#080c16";
        ctx.font = "900 11px ui-monospace, monospace";
        ctx.fillText(this.mode === "1p" ? "CPU" : "P2", x + cardW - 28, y + 19);
      }
      ctx.restore();
    });
  }

  private renderFooter(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    const btnW = 470;
    const btnH = 38;
    const btnX = (this.width - btnW) / 2;
    const btnY = 678;
    const glow = 0.72 + 0.28 * Math.sin(this.elapsed * 5);

    drawSlantedRect(ctx, btnX, btnY, btnW, btnH, 12);
    ctx.fillStyle = this.starting
      ? "rgba(255, 212, 59, 0.22)"
      : `rgba(56, 211, 153, ${0.18 * glow})`;
    ctx.fill();
    ctx.strokeStyle = this.starting ? "#ffd43b" : "#38d399";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.fillStyle = this.starting ? "#ffd43b" : "#8ce99a";
    ctx.font = "900 16px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText(
      this.starting
        ? "CARREGANDO ARENA..."
        : "ENTER / ESPACO / START PARA LUTAR!",
      this.width / 2,
      btnY + 24
    );

    ctx.fillStyle = "#94a3b8";
    ctx.font = "12px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText(
      "P1: WASD · P2: Setas · Tab: Modo · Q/E: Arena · M: Som · Gamepads USB/BT",
      this.width / 2,
      742
    );
    ctx.restore();
  }

  render(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.imageSmoothingEnabled = false;

    this.renderBackground(ctx);
    this.renderHeader(ctx);

    const p1 = this.roster.fighters[this.p1Index];
    const p2 = this.roster.fighters[this.p2Index];

    this.renderFighterPanel(ctx, p1, 34, 134, 432, 282, "PLAYER 1", "#ff9f1c");
    if (this.mode === "tournament") {
      this.renderTournamentPanel(ctx, 558, 134, 432, 282);
    } else {
      this.renderFighterPanel(
        ctx,
        p2,
        558,
        134,
        432,
        282,
        this.mode === "1p" ? "CPU" : "PLAYER 2",
        "#38bdf8"
      );
    }

    this.renderVsEmblem(ctx);
    this.renderRosterGrid(ctx);
    this.renderFooter(ctx);

    ctx.restore();
  }
}
