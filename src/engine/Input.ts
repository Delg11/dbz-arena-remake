const PREVENT_DEFAULT_CODES = new Set([
  "F1",
  "Tab",
  "Space",
  "Enter",
  "Escape",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
]);

export interface InputReader {
  isAnyDown(codes: readonly string[]): boolean;
  wasAnyPressed(codes: readonly string[]): boolean;
}

const P1_PAD_MAP = {
  up: "KeyW",
  down: "KeyS",
  left: "KeyA",
  right: "KeyD",
  jump: "Space",
  attack: "KeyJ",
  special: "KeyK",
  transform: "KeyQ",
  guard: "KeyF",
  fly: "KeyL",
  charge: "KeyC",
  teleport: "KeyE",
  confirm: "Enter",
};

const P2_PAD_MAP = {
  up: "ArrowUp",
  down: "ArrowDown",
  left: "ArrowLeft",
  right: "ArrowRight",
  jump: "Numpad5",
  attack: "KeyU",
  special: "KeyI",
  transform: "KeyP",
  guard: "KeyH",
  fly: "KeyO",
  charge: "ShiftRight",
  teleport: "KeyN",
  confirm: "Enter",
};

export class Input implements InputReader {
  private readonly down = new Set<string>();
  private readonly pressed = new Set<string>();
  private readonly padDown = new Set<string>();
  private readonly prevPadDown = new Set<string>();
  private readonly virtualDown = new Set<string>();
  private readonly virtualPressed = new Set<string>();

  constructor(target: Window = window) {
    target.addEventListener("keydown", this.handleKeyDown);
    target.addEventListener("keyup", this.handleKeyUp);
    target.addEventListener("blur", this.handleBlur);
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    const tag = (event.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA") return;
    if (PREVENT_DEFAULT_CODES.has(event.code)) {
      event.preventDefault();
    }
    if (!this.down.has(event.code)) {
      this.pressed.add(event.code);
    }
    this.down.add(event.code);
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    this.down.delete(event.code);
  };

  private handleBlur = (): void => {
    this.down.clear();
    this.pressed.clear();
    this.padDown.clear();
    this.prevPadDown.clear();
    this.virtualDown.clear();
    this.virtualPressed.clear();
  };

  setVirtualCode(code: string, active: boolean): void {
    if (active) {
      if (!this.virtualDown.has(code)) {
        this.virtualPressed.add(code);
      }
      this.virtualDown.add(code);
    } else {
      this.virtualDown.delete(code);
    }
  }

  clearVirtual(): void {
    this.virtualDown.clear();
    this.virtualPressed.clear();
  }

  pollGamepads(): void {
    this.prevPadDown.clear();
    for (const c of this.padDown) this.prevPadDown.add(c);
    this.padDown.clear();

    if (typeof navigator === "undefined" || !navigator.getGamepads) return;
    const pads = navigator.getGamepads();
    const active = [pads[0], pads[1]];

    active.forEach((pad, idx) => {
      if (!pad) return;
      const map = idx === 0 ? P1_PAD_MAP : P2_PAD_MAP;
      const dead = 0.35;
      const ax = pad.axes[0] ?? 0;
      const ay = pad.axes[1] ?? 0;

      if (ax < -dead || pad.buttons[14]?.pressed) this.padDown.add(map.left);
      if (ax > dead || pad.buttons[15]?.pressed) this.padDown.add(map.right);
      if (ay < -dead || pad.buttons[12]?.pressed) this.padDown.add(map.up);
      if (ay > dead || pad.buttons[13]?.pressed) this.padDown.add(map.down);

      if (pad.buttons[0]?.pressed) this.padDown.add(map.jump);
      if (pad.buttons[2]?.pressed || pad.buttons[1]?.pressed) {
        this.padDown.add(map.attack);
      }
      if (pad.buttons[3]?.pressed) this.padDown.add(map.special);
      if (pad.buttons[4]?.pressed) this.padDown.add(map.guard);
      if (pad.buttons[5]?.pressed) this.padDown.add(map.fly);
      if ((pad.buttons[6]?.value ?? 0) > 0.35) this.padDown.add(map.charge);
      if ((pad.buttons[7]?.value ?? 0) > 0.35) this.padDown.add(map.teleport);
      if (pad.buttons[8]?.pressed) this.padDown.add(map.transform);
      if (pad.buttons[9]?.pressed) this.padDown.add(map.confirm);
    });
  }

  isDown(code: string): boolean {
    return (
      this.down.has(code) ||
      this.padDown.has(code) ||
      this.virtualDown.has(code)
    );
  }

  isAnyDown(codes: readonly string[]): boolean {
    for (const code of codes) {
      if (
        this.down.has(code) ||
        this.padDown.has(code) ||
        this.virtualDown.has(code)
      ) {
        return true;
      }
    }
    return false;
  }

  wasPressed(code: string): boolean {
    return (
      this.pressed.has(code) ||
      this.virtualPressed.has(code) ||
      (this.padDown.has(code) && !this.prevPadDown.has(code))
    );
  }

  wasAnyPressed(codes: readonly string[]): boolean {
    for (const code of codes) {
      if (
        this.pressed.has(code) ||
        this.virtualPressed.has(code) ||
        (this.padDown.has(code) && !this.prevPadDown.has(code))
      ) {
        return true;
      }
    }
    return false;
  }

  endFrame(): void {
    this.pressed.clear();
    this.virtualPressed.clear();
  }
}
