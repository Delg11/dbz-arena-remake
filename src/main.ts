import { loadArenaSheet, loadSpriteSheet } from "./assets/loader";
import type {
  LoadedArenaSheet,
  LoadedSpriteSheet,
  RosterData,
} from "./assets/types";
import { GameLoop } from "./engine/GameLoop";
import { Input } from "./engine/Input";
import { SoundManager } from "./engine/SoundManager";
import { ArenaScene, type FighterPack } from "./scenes/ArenaScene";
import { SelectScene, type MatchSelection } from "./scenes/SelectScene";
import { VirtualGamepad } from "./ui/VirtualGamepad";

interface ActiveScene {
  update(dt: number, input: Input): void;
  render(ctx: CanvasRenderingContext2D, arenaSheet?: LoadedArenaSheet): void;
}

const WINS_STORAGE_KEY = "dbz_arena_wins";

function loadWins(): number {
  try {
    return Number(localStorage.getItem(WINS_STORAGE_KEY) || "0") || 0;
  } catch {
    return 0;
  }
}

function saveWins(wins: number): void {
  try {
    localStorage.setItem(WINS_STORAGE_KEY, String(wins));
  } catch {
    // Ignore storage errors
  }
}

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById("game") as HTMLCanvasElement | null;
  if (!canvas) throw new Error("Canvas #game not found");
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("2D rendering context unavailable");

  ctx.imageSmoothingEnabled = false;
  ctx.fillStyle = "#0d1016";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = "#e6edf3";
  ctx.font = "16px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.textAlign = "center";
  ctx.fillText(
    "Carregando elenco e audio de DBZ Arena...",
    canvas.width / 2,
    canvas.height / 2
  );

  const sound = new SoundManager();
  sound.loadBgm("./assets/audio/escolha.mp3", 0.28);
  void sound.tryPlayBgm();

  const unlockAudio = (): void => {
    void sound.unlock().then(() => {
      if (sound.isBgmPlaying) {
        window.removeEventListener("keydown", unlockAudio);
        window.removeEventListener("pointerdown", unlockAudio);
        window.removeEventListener("touchstart", unlockAudio);
      }
    });
  };
  window.addEventListener("keydown", unlockAudio);
  window.addEventListener("pointerdown", unlockAudio);
  window.addEventListener("touchstart", unlockAudio, { passive: true });

  const rosterRes = await fetch("./assets/roster.json");
  if (!rosterRes.ok) throw new Error("Failed to load roster.json");
  const roster = (await rosterRes.json()) as RosterData;

  const [
    portraits,
    impacto,
    cargaMax,
    energia,
    poderAura,
    vegetaShield,
    raioEnergetico,
    explosao,
    tiroFalsoPiccolo,
  ] = await Promise.all([
    loadSpriteSheet("./assets/portraits_sheet.json"),
    loadSpriteSheet("./assets/impacto_sheet.json"),
    loadSpriteSheet("./assets/carga_max_sheet.json"),
    loadSpriteSheet("./assets/energia_sheet.json"),
    loadSpriteSheet("./assets/poder_aura_sheet.json"),
    loadSpriteSheet("./assets/vegeta_shield_sheet.json"),
    loadSpriteSheet("./assets/raio_energetico_sheet.json"),
    loadSpriteSheet("./assets/explosao_sheet.json"),
    loadSpriteSheet("./assets/tiro_falso_piccolo_sheet.json"),
    sound.preload({
      tiro: "./assets/audio/Tiro1.wav",
      flash: "./assets/audio/Flash.wav",
      acerto: "./assets/audio/Acerto2.wav",
      explosion: "./assets/audio/Explosion.wav",
      pulo: "./assets/audio/Pulo.wav",
      aura: "./assets/audio/Aura.wav",
      electrix: "./assets/audio/ELECTRIX.WAV",
      damage: "./assets/audio/Damage.wav",
      morte: "./assets/audio/morte.wav",
      select: "./assets/audio/Select.wav",
      decision: "./assets/audio/Decision.wav",
      terremoto: "./assets/audio/Terremoto.wav",
      voice_goku: "./assets/audio/gokutens1.wav",
      voice_gohan: "./assets/audio/gohan1.wav",
      voice_kuririn: "./assets/audio/kur1.wav",
      voice_piccolo: "./assets/audio/picollo2.wav",
      voice_tenshinhan: "./assets/audio/tenshin2.wav",
      voice_trunks: "./assets/audio/trunks1.wav",
      voice_vegeta: "./assets/audio/vegeta2.wav",
      voice_freeza: "./assets/audio/freeza2.wav",
    }),
  ]);

  const sheetCache = new Map<string, Promise<LoadedSpriteSheet>>();
  const arenaCache = new Map<string, Promise<LoadedArenaSheet>>();

  const getSheet = (file: string): Promise<LoadedSpriteSheet> => {
    let p = sheetCache.get(file);
    if (!p) {
      p = loadSpriteSheet(`./assets/${file}`);
      sheetCache.set(file, p);
    }
    return p;
  };

  const getArena = (file: string): Promise<LoadedArenaSheet> => {
    let p = arenaCache.get(file);
    if (!p) {
      p = loadArenaSheet(`./assets/${file}`);
      arenaCache.set(file, p);
    }
    return p;
  };

  const loadFighterPack = async (idx: number): Promise<FighterPack> => {
    const meta = roster.fighters[idx];
    const [base, superForm, shot, beam] = await Promise.all([
      getSheet(meta.baseSheet),
      getSheet(meta.superSheet),
      getSheet(meta.shotSheet),
      getSheet(meta.beamSheet),
    ]);
    return { meta, base, superForm, shot, beam };
  };

  const input = new Input(window);
  const virtualGamepad = new VirtualGamepad(input);
  const toggleGamepadBtn = document.getElementById("toggle-virtual-gamepad");
  toggleGamepadBtn?.addEventListener("click", () => {
    virtualGamepad.toggle();
  });

  let lastSelection: MatchSelection = {
    p1Index: 0,
    p2Index: 1,
    arenaIndex: 0,
    mode: "1p",
  };
  let tournamentWins = loadWins();
  let activeScene: ActiveScene;
  let activeArena: ArenaScene | null = null;
  let currentArenaSheet: LoadedArenaSheet | undefined;

  const openSelect = (): void => {
    currentArenaSheet = undefined;
    activeArena = null;
    virtualGamepad.onSceneChange("select");
    sound.loadBgm("./assets/audio/escolha.mp3", 0.28);
    void sound.tryPlayBgm();
    activeScene = new SelectScene({
      roster,
      portraits,
      sound,
      tournamentWins,
      initial: lastSelection,
      onConfirm: (sel) => {
        lastSelection = sel;
        if (sel.mode === "tournament") {
          const freezaIdx = roster.fighters.findIndex((f) => f.id === "freeza");
          const others = roster.fighters
            .map((_, i) => i)
            .filter((i) => i !== sel.p1Index && i !== freezaIdx);
          const queue =
            freezaIdx >= 0 && freezaIdx !== sel.p1Index
              ? [...others, freezaIdx]
              : others;
          void runTournamentMatch(sel, queue, 0);
        } else {
          void startMatch(sel);
        }
      },
    });
  };

  const runTournamentMatch = async (
    sel: MatchSelection,
    queue: number[],
    stageIdx: number
  ): Promise<void> => {
    const oppIdx = queue[stageIdx];
    const arenaIdx = stageIdx % roster.arenas.length;
    const arenaMeta = roster.arenas[arenaIdx];
    const [arena, p1, p2] = await Promise.all([
      getArena(arenaMeta.sheet),
      loadFighterPack(sel.p1Index),
      loadFighterPack(oppIdx),
    ]);
    currentArenaSheet = arena;
    canvas.width = arena.data.width;
    canvas.height = arena.data.height;
    const isBoss = p2.meta.id === "freeza" && stageIdx === queue.length - 1;
    sound.loadBgm(isBoss ? "./assets/audio/Freeza.mp3" : arenaMeta.bgm, 0.28);
    void sound.tryPlayBgm();

    const hasNext = stageIdx + 1 < queue.length;
    if (!hasNext) {
      // Award tournament win count upon reaching/winning final if user advances
    }

    activeArena = new ArenaScene({
      arena,
      arenaName: arenaMeta.name,
      p1,
      p2,
      portraits,
      impacto,
      cargaMax,
      energia,
      poderAura,
      vegetaShield,
      raioEnergetico,
      explosao,
      tiroFalsoPiccolo,
      sound,
      mode: "tournament",
      tournamentStage: stageIdx + 1,
      tournamentTotal: queue.length,
      aiDifficulty: 0.7 + stageIdx * 0.1,
      onRematch: () => {
        void runTournamentMatch(sel, queue, stageIdx);
      },
      onNextTournamentMatch: hasNext
        ? () => {
            void runTournamentMatch(sel, queue, stageIdx + 1);
          }
        : () => {
            tournamentWins += 1;
            saveWins(tournamentWins);
            openSelect();
          },
      onExitToSelect: () => {
        if (!hasNext) {
          tournamentWins += 1;
          saveWins(tournamentWins);
        }
        openSelect();
      },
    });
    activeScene = activeArena;
    virtualGamepad.onSceneChange("arena");
  };

  const startMatch = async (sel: MatchSelection): Promise<void> => {
    const arenaMeta = roster.arenas[sel.arenaIndex];
    const [arena, p1, p2] = await Promise.all([
      getArena(arenaMeta.sheet),
      loadFighterPack(sel.p1Index),
      loadFighterPack(sel.p2Index),
    ]);
    currentArenaSheet = arena;
    canvas.width = arena.data.width;
    canvas.height = arena.data.height;
    sound.loadBgm(arenaMeta.bgm, 0.28);
    void sound.tryPlayBgm();

    activeArena = new ArenaScene({
      arena,
      arenaName: arenaMeta.name,
      p1,
      p2,
      portraits,
      impacto,
      cargaMax,
      energia,
      poderAura,
      vegetaShield,
      raioEnergetico,
      explosao,
      tiroFalsoPiccolo,
      sound,
      mode: sel.mode,
      onRematch: () => {
        void startMatch(sel);
      },
      onExitToSelect: openSelect,
    });
    activeScene = activeArena;
    virtualGamepad.onSceneChange("arena");
  };

  openSelect();

  const loop = new GameLoop(
    60,
    (dt) => {
      input.pollGamepads();
      activeScene.update(dt, input);
      input.endFrame();
      const hud = activeArena?.getHudState();
      virtualGamepad.syncState({
        scene: activeArena ? "arena" : "select",
        isMuted: sound.isMuted,
        isFlying: hud?.isFlying ?? false,
        canTransform: hud?.canTransform ?? false,
        isSuperSaiyan: hud?.isSuperSaiyan ?? false,
        hasWinner: hud?.hasWinner ?? false,
        isTournamentNext: hud?.isTournamentNext ?? false,
      });
    },
    () => {
      activeScene.render(ctx, currentArenaSheet);
    }
  );
  loop.start();
}

bootstrap().catch((err) => {
  console.error("Failed to start DBZ Arena prototype:", err);
  const canvas = document.getElementById("game") as HTMLCanvasElement | null;
  const ctx = canvas?.getContext("2d");
  if (canvas && ctx) {
    ctx.fillStyle = "#1a1016";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#ff6b6b";
    ctx.font = "bold 18px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.textAlign = "center";
    ctx.fillText(
      "Erro ao iniciar DBZ Arena:",
      canvas.width / 2,
      canvas.height / 2 - 14
    );
    ctx.fillStyle = "#f0f6fc";
    ctx.font = "14px ui-monospace, SFMono-Regular, Menlo, monospace";
    ctx.fillText(
      err instanceof Error ? err.message : String(err),
      canvas.width / 2,
      canvas.height / 2 + 14
    );
  }
});
