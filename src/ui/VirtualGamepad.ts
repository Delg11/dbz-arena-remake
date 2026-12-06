import type { Input } from "../engine/Input";
import "./virtualGamepad.css";

export type GamepadSceneKind = "select" | "arena";

export interface VirtualGamepadState {
  scene: GamepadSceneKind;
  isMuted: boolean;
  isFlying: boolean;
  canTransform: boolean;
  isSuperSaiyan: boolean;
  hasWinner: boolean;
  isTournamentNext: boolean;
}

const DIAG_THRESHOLD = 0.3827; // sin(22.5 deg) for equal 45-deg 8-way slices
const FLY_TAP_MAX_MS = 300;
const DIR_CODES = ["KeyW", "KeyS", "KeyA", "KeyD"] as const;

type DirCode = (typeof DIR_CODES)[number];

interface StickGeometry {
  cx: number;
  cy: number;
  maxRadius: number;
}

function haptic(ms = 10): void {
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(ms);
    }
  } catch {
    // Ignore vibration errors on unsupported browsers
  }
}

export function detectMobileOrTouch(): boolean {
  if (typeof window === "undefined") return false;
  try {
    if (new URLSearchParams(window.location.search).get("gamepad") === "1") {
      return true;
    }
  } catch {
    // Ignore malformed query string
  }
  if (window.matchMedia?.("(pointer: coarse)").matches) {
    return true;
  }
  const hasTouch =
    typeof navigator !== "undefined" && (navigator.maxTouchPoints ?? 0) > 0;
  if (
    hasTouch &&
    (window.matchMedia?.("(hover: none)").matches ||
      Math.min(window.innerWidth, window.innerHeight) <= 900)
  ) {
    return true;
  }
  if (
    typeof navigator !== "undefined" &&
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)
  ) {
    return true;
  }
  return false;
}

export class VirtualGamepad {
  private readonly input: Input;
  private readonly root: HTMLDivElement;
  private readonly reopenBtn: HTMLButtonElement;
  private readonly stickBase: HTMLDivElement;
  private readonly stickKnob: HTMLDivElement;
  private readonly dirMarkers: Record<DirCode, HTMLSpanElement>;
  private readonly flyBtn: HTMLButtonElement;
  private readonly ssjBtn: HTMLButtonElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly rematchBtn: HTMLButtonElement;
  private readonly fullscreenBtn: HTMLButtonElement;
  private readonly selectButtons: HTMLElement[];
  private readonly arenaButtons: HTMLElement[];
  private readonly activeButtonPointers = new Map<HTMLButtonElement, Set<number>>();
  private readonly releaseHandlers: Array<() => void> = [];

  private enabled = false;
  private dismissedByUser = false;
  private stickPointerId: number | null = null;
  private stickGeom: StickGeometry | null = null;
  private activeDirs = new Set<DirCode>();

  private flyPointerId: number | null = null;
  private flyDownAt = 0;
  private flyUnlocking = false;
  private flyLatched = false;

  private lastState: VirtualGamepadState | null = null;
  private currentScene: GamepadSceneKind = "select";

  constructor(input: Input) {
    this.input = input;

    this.root = document.createElement("div");
    this.root.id = "virtual-gamepad";
    this.root.setAttribute("aria-label", "Controle virtual");
    this.root.dataset.scene = "select";

    const utilityBar = document.createElement("div");
    utilityBar.className = "vg-utility-bar";

    const modeBtn = this.createUtilButton("MODO", "Tab", "select", "vg-util-select");
    const rivalBtn = this.createUtilButton("RIVAL", "ArrowRight", "select", "vg-util-select");
    const arenaBtn = this.createUtilButton("ARENA", "KeyE", "select", "vg-util-select");
    const fightBtn = this.createUtilButton("LUTAR", "Enter", "select", "vg-util-primary");

    const menuBtn = this.createUtilButton("MENU", "Escape", "arena", "vg-util-arena");
    this.rematchBtn = this.createUtilButton("REVANCHE", "KeyR", "arena", "vg-util-arena");

    this.muteBtn = this.createUtilButton("SOM", "KeyM", undefined, "vg-util-common");

    this.fullscreenBtn = document.createElement("button");
    this.fullscreenBtn.type = "button";
    this.fullscreenBtn.className = "vg-util-btn vg-util-common";
    this.fullscreenBtn.textContent = "TELA";
    if (typeof document.fullscreenEnabled === "boolean" && !document.fullscreenEnabled) {
      this.fullscreenBtn.hidden = true;
    }
    this.fullscreenBtn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      haptic(8);
      void this.toggleFullscreen();
    });

    const hideBtn = document.createElement("button");
    hideBtn.type = "button";
    hideBtn.className = "vg-util-btn vg-util-hide";
    hideBtn.textContent = "✕";
    hideBtn.title = "Ocultar controle virtual";
    hideBtn.setAttribute("aria-label", "Ocultar controle virtual");
    hideBtn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      haptic(8);
      this.dismissedByUser = true;
      this.setEnabled(false);
    });

    utilityBar.append(
      modeBtn,
      rivalBtn,
      arenaBtn,
      fightBtn,
      menuBtn,
      this.rematchBtn,
      this.muteBtn,
      this.fullscreenBtn,
      hideBtn
    );

    this.selectButtons = [modeBtn, rivalBtn, arenaBtn, fightBtn];
    this.arenaButtons = [menuBtn, this.rematchBtn];

    // Main controller deck
    const deck = document.createElement("div");
    deck.className = "vg-deck";

    // Left cluster: DEF / KI shoulders + Analog Stick
    const leftCluster = document.createElement("div");
    leftCluster.className = "vg-left";

    const leftShoulders = document.createElement("div");
    leftShoulders.className = "vg-shoulders";
    const defBtn = this.createHoldButton("DEF", "KeyF", "vg-btn-shoulder vg-btn-def", () => {
      this.unlatchFly();
    });
    const kiBtn = this.createHoldButton("KI", "KeyC", "vg-btn-shoulder vg-btn-ki", () => {
      this.unlatchFly();
    });
    leftShoulders.append(defBtn, kiBtn);

    const stickZone = document.createElement("div");
    stickZone.className = "vg-stick-zone";

    this.stickBase = document.createElement("div");
    this.stickBase.className = "vg-stick-base";

    const markerN = this.createDirMarker("vg-dir-n", "▲");
    const markerS = this.createDirMarker("vg-dir-s", "▼");
    const markerW = this.createDirMarker("vg-dir-w", "◀");
    const markerE = this.createDirMarker("vg-dir-e", "▶");
    this.dirMarkers = {
      KeyW: markerN,
      KeyS: markerS,
      KeyA: markerW,
      KeyD: markerE,
    };

    this.stickKnob = document.createElement("div");
    this.stickKnob.className = "vg-stick-knob";

    this.stickBase.append(markerN, markerS, markerW, markerE, this.stickKnob);
    stickZone.appendChild(this.stickBase);
    leftCluster.append(leftShoulders, stickZone);

    // Right cluster: VOAR / TP shoulders + 4-button Diamond
    const rightCluster = document.createElement("div");
    rightCluster.className = "vg-right";

    const rightShoulders = document.createElement("div");
    rightShoulders.className = "vg-shoulders";
    this.flyBtn = this.createFlyButton();
    const tpBtn = this.createHoldButton("TP", "KeyE", "vg-btn-shoulder vg-btn-tp");
    rightShoulders.append(this.flyBtn, tpBtn);

    const diamond = document.createElement("div");
    diamond.className = "vg-diamond";
    const espBtn = this.createHoldButton("ESP", "KeyK", "vg-btn-face vg-btn-esp");
    const atkBtn = this.createHoldButton("ATK", "KeyJ", "vg-btn-face vg-btn-atk");
    this.ssjBtn = this.createHoldButton("SSJ", "KeyQ", "vg-btn-face vg-btn-ssj");
    const jumpBtn = this.createHoldButton("PULO", "Space", "vg-btn-face vg-btn-jump");

    diamond.append(espBtn, atkBtn, this.ssjBtn, jumpBtn);
    rightCluster.append(rightShoulders, diamond);

    deck.append(leftCluster, rightCluster);
    this.root.append(utilityBar, deck);

    this.reopenBtn = document.createElement("button");
    this.reopenBtn.id = "vg-reopen-btn";
    this.reopenBtn.type = "button";
    this.reopenBtn.textContent = "🎮 Controle";
    this.reopenBtn.setAttribute("aria-label", "Abrir controle virtual");
    this.reopenBtn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      haptic(8);
      this.dismissedByUser = false;
      this.setEnabled(true);
    });

    document.body.append(this.root, this.reopenBtn);

    this.bindStickEvents();
    this.bindGlobalSafetyListeners();
    this.applySceneVisibility("select");

    if (detectMobileOrTouch()) {
      this.setEnabled(true);
    } else {
      this.syncReopenVisibility();
    }
  }

  private createDirMarker(className: string, symbol: string): HTMLSpanElement {
    const el = document.createElement("span");
    el.className = `vg-dir-marker ${className}`;
    el.textContent = symbol;
    return el;
  }

  private createUtilButton(
    label: string,
    code: string,
    scene: GamepadSceneKind | undefined,
    extraClass: string
  ): HTMLButtonElement {
    const btn = this.createHoldButton(label, code, `vg-util-btn ${extraClass}`);
    if (scene) {
      btn.dataset.scene = scene;
    }
    return btn;
  }

  private createHoldButton(
    label: string,
    code: string,
    className: string,
    onPress?: () => void
  ): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = className;
    btn.textContent = label;

    const pointers = new Set<number>();
    this.activeButtonPointers.set(btn, pointers);

    const releasePointer = (pointerId: number): void => {
      if (!pointers.delete(pointerId)) return;
      if (pointers.size === 0) {
        btn.classList.remove("is-pressed");
        this.input.setVirtualCode(code, false);
      }
    };

    const forceRelease = (): void => {
      if (pointers.size > 0) {
        pointers.clear();
        btn.classList.remove("is-pressed");
        this.input.setVirtualCode(code, false);
      }
    };
    this.releaseHandlers.push(forceRelease);

    btn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      try {
        btn.setPointerCapture(e.pointerId);
      } catch {
        // Ignore capture failure on synthetic events
      }
      const wasEmpty = pointers.size === 0;
      pointers.add(e.pointerId);
      if (wasEmpty) {
        btn.classList.add("is-pressed");
        onPress?.();
        this.input.setVirtualCode(code, true);
        haptic(10);
      }
    });

    btn.addEventListener("pointerup", (e) => releasePointer(e.pointerId));
    btn.addEventListener("pointercancel", (e) => releasePointer(e.pointerId));
    btn.addEventListener("lostpointercapture", (e) => releasePointer(e.pointerId));

    return btn;
  }

  private createFlyButton(): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "vg-btn-shoulder vg-btn-fly";
    btn.textContent = "VOAR";

    const resetFlyTouch = (): void => {
      this.flyPointerId = null;
      this.flyUnlocking = false;
      btn.classList.remove("is-pressed");
    };

    this.releaseHandlers.push(() => {
      resetFlyTouch();
      this.unlatchFly();
    });

    btn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      try {
        btn.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      this.flyPointerId = e.pointerId;
      btn.classList.add("is-pressed");
      haptic(10);

      if (this.flyLatched) {
        this.flyUnlocking = true;
        this.flyLatched = false;
        btn.classList.remove("is-latched");
      } else {
        this.flyUnlocking = false;
        this.flyDownAt = performance.now();
        this.input.setVirtualCode("KeyL", true);
      }
    });

    btn.addEventListener("pointerup", (e) => {
      if (e.pointerId !== this.flyPointerId) return;
      const elapsed = performance.now() - this.flyDownAt;
      const unlocking = this.flyUnlocking;
      resetFlyTouch();

      if (unlocking) {
        this.input.setVirtualCode("KeyL", false);
      } else if (elapsed < FLY_TAP_MAX_MS) {
        this.flyLatched = true;
        btn.classList.add("is-latched");
        this.input.setVirtualCode("KeyL", true);
      } else {
        this.input.setVirtualCode("KeyL", false);
      }
    });

    const onCancel = (e: PointerEvent): void => {
      if (e.pointerId !== this.flyPointerId) return;
      const unlocking = this.flyUnlocking;
      resetFlyTouch();
      if (unlocking || !this.flyLatched) {
        this.input.setVirtualCode("KeyL", false);
      }
    };

    btn.addEventListener("pointercancel", onCancel);
    btn.addEventListener("lostpointercapture", onCancel);

    return btn;
  }

  private unlatchFly(): void {
    if (!this.flyLatched) return;
    this.flyLatched = false;
    this.flyBtn.classList.remove("is-latched");
    if (this.flyPointerId === null) {
      this.input.setVirtualCode("KeyL", false);
    }
  }

  private bindStickEvents(): void {
    const updateStickFromPoint = (clientX: number, clientY: number): void => {
      if (!this.stickGeom) return;
      const { cx, cy, maxRadius } = this.stickGeom;
      const dx = clientX - cx;
      const dy = clientY - cy;
      const dist = Math.hypot(dx, dy);

      let clampedX = dx;
      let clampedY = dy;
      if (dist > maxRadius && dist > 0) {
        const scale = maxRadius / dist;
        clampedX = dx * scale;
        clampedY = dy * scale;
      }

      this.stickKnob.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${clampedY.toFixed(1)}px, 0)`;

      const nextDirs = new Set<DirCode>();
      const deadzone = maxRadius * 0.22;
      if (dist >= deadzone && dist > 0) {
        const nx = dx / dist;
        const ny = dy / dist;
        if (nx < -DIAG_THRESHOLD) nextDirs.add("KeyA");
        if (nx > DIAG_THRESHOLD) nextDirs.add("KeyD");
        if (ny < -DIAG_THRESHOLD) nextDirs.add("KeyW");
        if (ny > DIAG_THRESHOLD) nextDirs.add("KeyS");
      }

      let changed = false;
      for (const code of DIR_CODES) {
        const wasOn = this.activeDirs.has(code);
        const isOn = nextDirs.has(code);
        if (wasOn !== isOn) {
          this.input.setVirtualCode(code, isOn);
          this.dirMarkers[code].classList.toggle("is-active", isOn);
          if (isOn) changed = true;
        }
      }
      if (changed && this.activeDirs.size === 0) {
        haptic(6);
      }
      this.activeDirs = nextDirs;
    };

    const resetStick = (): void => {
      this.stickPointerId = null;
      this.stickGeom = null;
      this.stickKnob.classList.remove("is-active");
      this.stickKnob.style.transform = "translate3d(0px, 0px, 0px)";
      for (const code of DIR_CODES) {
        this.input.setVirtualCode(code, false);
        this.dirMarkers[code].classList.remove("is-active");
      }
      this.activeDirs.clear();
    };

    this.releaseHandlers.push(resetStick);

    this.stickBase.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      if (this.stickPointerId !== null) return;
      try {
        this.stickBase.setPointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
      const rect = this.stickBase.getBoundingClientRect();
      this.stickGeom = {
        cx: rect.left + rect.width / 2,
        cy: rect.top + rect.height / 2,
        maxRadius: Math.max(20, rect.width * 0.38),
      };
      this.stickPointerId = e.pointerId;
      this.stickKnob.classList.add("is-active");
      updateStickFromPoint(e.clientX, e.clientY);
    });

    this.stickBase.addEventListener("pointermove", (e) => {
      if (e.pointerId !== this.stickPointerId) return;
      e.preventDefault();
      updateStickFromPoint(e.clientX, e.clientY);
    });

    const handleStickEnd = (e: PointerEvent): void => {
      if (e.pointerId !== this.stickPointerId) return;
      resetStick();
    };

    this.stickBase.addEventListener("pointerup", handleStickEnd);
    this.stickBase.addEventListener("pointercancel", handleStickEnd);
    this.stickBase.addEventListener("lostpointercapture", handleStickEnd);
  }

  private bindGlobalSafetyListeners(): void {
    this.root.addEventListener("contextmenu", (e) => e.preventDefault());

    const onTouchActivate = (): void => {
      if (!this.enabled && !this.dismissedByUser) {
        this.setEnabled(true);
      }
    };
    window.addEventListener("touchstart", onTouchActivate, {
      passive: true,
      once: true,
    });

    window.addEventListener("blur", () => this.releaseAll());
    window.addEventListener("orientationchange", () => this.releaseAll());
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.releaseAll();
    });
    document.addEventListener("fullscreenchange", () => {
      const active = Boolean(document.fullscreenElement);
      this.fullscreenBtn.classList.toggle("is-active", active);
    });
  }

  private async toggleFullscreen(): Promise<void> {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen denial on browsers like iOS Safari
    }
  }

  private applySceneVisibility(scene: GamepadSceneKind): void {
    this.root.dataset.scene = scene;
    for (const el of this.selectButtons) {
      el.hidden = scene !== "select";
    }
    for (const el of this.arenaButtons) {
      el.hidden = scene !== "arena";
    }
  }

  private syncReopenVisibility(): void {
    const showReopen = !this.enabled && (this.dismissedByUser || detectMobileOrTouch());
    this.reopenBtn.classList.toggle("is-visible", showReopen);
  }

  get isEnabled(): boolean {
    return this.enabled;
  }

  setEnabled(enabled: boolean): void {
    if (this.enabled === enabled) {
      this.syncReopenVisibility();
      return;
    }
    this.enabled = enabled;
    if (!enabled) {
      this.releaseAll();
    }
    document.body.classList.toggle("mobile-gamepad-active", enabled);
    this.syncReopenVisibility();
  }

  toggle(): void {
    if (this.enabled) {
      this.dismissedByUser = true;
      this.setEnabled(false);
    } else {
      this.dismissedByUser = false;
      this.setEnabled(true);
    }
  }

  onSceneChange(scene: GamepadSceneKind): void {
    if (this.currentScene !== scene) {
      this.currentScene = scene;
      this.releaseAll();
      this.applySceneVisibility(scene);
    }
  }

  releaseAll(): void {
    for (const release of this.releaseHandlers) {
      release();
    }
    this.input.clearVirtual();
  }

  syncState(state: VirtualGamepadState): void {
    const prev = this.lastState;
    if (
      prev &&
      prev.scene === state.scene &&
      prev.isMuted === state.isMuted &&
      prev.isFlying === state.isFlying &&
      prev.canTransform === state.canTransform &&
      prev.isSuperSaiyan === state.isSuperSaiyan &&
      prev.hasWinner === state.hasWinner &&
      prev.isTournamentNext === state.isTournamentNext
    ) {
      return;
    }

    if (!prev || prev.scene !== state.scene) {
      this.applySceneVisibility(state.scene);
      this.unlatchFly();
    }

    if (prev && prev.isFlying && !state.isFlying) {
      this.unlatchFly();
    }

    if (!prev || prev.isMuted !== state.isMuted) {
      this.muteBtn.textContent = state.isMuted ? "MUDO" : "SOM";
      this.muteBtn.classList.toggle("is-muted", state.isMuted);
    }

    if (!prev || prev.canTransform !== state.canTransform) {
      this.ssjBtn.classList.toggle("is-ready", state.canTransform);
    }

    if (!prev || prev.isSuperSaiyan !== state.isSuperSaiyan) {
      this.ssjBtn.classList.toggle("is-super", state.isSuperSaiyan);
    }

    if (
      !prev ||
      prev.hasWinner !== state.hasWinner ||
      prev.isTournamentNext !== state.isTournamentNext
    ) {
      this.rematchBtn.textContent = state.isTournamentNext ? "PRÓXIMA" : "REVANCHE";
      this.rematchBtn.classList.toggle("is-highlight", state.hasWinner);
    }

    this.lastState = { ...state };
  }
}
