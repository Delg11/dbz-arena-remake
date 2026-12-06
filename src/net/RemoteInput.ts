import type { InputReader } from "../engine/Input";
import type { FighterControls } from "../entities/Fighter";

type ControlAction = keyof FighterControls;

const CONTROL_BITS: ReadonlyArray<{
  action: ControlAction;
  bit: number;
  p2Codes: readonly string[];
}> = [
  { action: "up", bit: 1 << 0, p2Codes: ["ArrowUp"] },
  { action: "down", bit: 1 << 1, p2Codes: ["ArrowDown"] },
  { action: "left", bit: 1 << 2, p2Codes: ["ArrowLeft"] },
  { action: "right", bit: 1 << 3, p2Codes: ["ArrowRight"] },
  { action: "attack", bit: 1 << 4, p2Codes: ["KeyU", "Numpad1", "Digit1"] },
  { action: "special", bit: 1 << 5, p2Codes: ["KeyI", "Numpad2", "Digit2"] },
  { action: "fly", bit: 1 << 6, p2Codes: ["KeyO", "Numpad3", "Digit3"] },
  { action: "jump", bit: 1 << 7, p2Codes: ["Enter", "Numpad5", "Digit5"] },
  { action: "transform", bit: 1 << 8, p2Codes: ["KeyP", "Numpad0", "Digit0"] },
  { action: "charge", bit: 1 << 9, p2Codes: ["ShiftRight", "Numpad4", "Digit4"] },
  { action: "teleport", bit: 1 << 10, p2Codes: ["KeyN", "Numpad6", "Digit6"] },
  { action: "guard", bit: 1 << 11, p2Codes: ["KeyH", "Numpad7", "Digit7"] },
  { action: "ultimate", bit: 1 << 12, p2Codes: ["KeyB", "Numpad8", "Digit8"] },
];

const CODE_TO_BIT = new Map<string, number>();
for (const entry of CONTROL_BITS) {
  for (const code of entry.p2Codes) {
    CODE_TO_BIT.set(code, entry.bit);
  }
}

export function encodeControlsMask(
  input: InputReader,
  controls: FighterControls
): number {
  let mask = 0;
  for (const entry of CONTROL_BITS) {
    if (input.isAnyDown(controls[entry.action])) {
      mask |= entry.bit;
    }
  }
  return mask;
}

export class RemoteInput implements InputReader {
  private currentMask = 0;
  private prevMask = 0;
  private lastReceivedMask = 0;
  private pressedLatch = 0;

  setMask(mask: number): void {
    const newlyPressed = mask & ~this.lastReceivedMask;
    this.pressedLatch |= newlyPressed;
    this.lastReceivedMask = mask;
    this.currentMask = mask;
  }

  reset(): void {
    this.currentMask = 0;
    this.prevMask = 0;
    this.lastReceivedMask = 0;
    this.pressedLatch = 0;
  }

  private codesToMask(codes: readonly string[]): number {
    let query = 0;
    for (const code of codes) {
      const bit = CODE_TO_BIT.get(code);
      if (bit !== undefined) query |= bit;
    }
    return query;
  }

  isAnyDown(codes: readonly string[]): boolean {
    const query = this.codesToMask(codes);
    return (this.currentMask & query) !== 0;
  }

  wasAnyPressed(codes: readonly string[]): boolean {
    const query = this.codesToMask(codes);
    const pressedBits = (this.currentMask & ~this.prevMask) | this.pressedLatch;
    return (pressedBits & query) !== 0;
  }

  endFrame(): void {
    this.prevMask = this.currentMask;
    this.pressedLatch = 0;
  }
}
