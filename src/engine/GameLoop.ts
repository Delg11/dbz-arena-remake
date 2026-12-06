export class GameLoop {
  private readonly fixedDt: number;
  private readonly maxFrameTime = 0.1;
  private accumulator = 0;
  private lastTimestamp = 0;
  private rafId: number | null = null;
  private readonly onUpdate: (dt: number) => void;
  private readonly onRender: () => void;

  constructor(
    fps: number,
    onUpdate: (dt: number) => void,
    onRender: () => void
  ) {
    this.fixedDt = 1 / fps;
    this.onUpdate = onUpdate;
    this.onRender = onRender;
  }

  start(): void {
    if (this.rafId !== null) return;
    this.lastTimestamp = performance.now();
    const tick = (now: number): void => {
      const elapsed = Math.min(
        (now - this.lastTimestamp) / 1000,
        this.maxFrameTime
      );
      this.lastTimestamp = now;
      this.accumulator += elapsed;

      while (this.accumulator >= this.fixedDt) {
        this.onUpdate(this.fixedDt);
        this.accumulator -= this.fixedDt;
      }

      this.onRender();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }
}
