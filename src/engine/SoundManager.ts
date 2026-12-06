export class SoundManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private readonly rawBuffers = new Map<string, ArrayBuffer>();
  private readonly decodedBuffers = new Map<string, AudioBuffer>();
  private bgmAudio: HTMLAudioElement | null = null;
  private bgmPlaying = false;
  private muted = false;

  get isMuted(): boolean {
    return this.muted;
  }

  get isBgmPlaying(): boolean {
    return this.bgmPlaying && this.bgmAudio !== null && !this.bgmAudio.paused;
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 1;
      this.masterGain.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  loadBgm(url: string, volume = 0.28): void {
    if (typeof Audio === "undefined") return;
    if (this.bgmAudio) {
      this.bgmAudio.pause();
    }
    const audio = new Audio(url);
    audio.loop = true;
    audio.preload = "auto";
    audio.volume = volume;
    audio.muted = this.muted;
    this.bgmAudio = audio;
    this.bgmPlaying = false;
  }

  async tryPlayBgm(): Promise<boolean> {
    if (!this.bgmAudio) return false;
    if (this.bgmPlaying && !this.bgmAudio.paused) return true;
    try {
      await this.bgmAudio.play();
      this.bgmPlaying = true;
      return true;
    } catch {
      this.bgmPlaying = false;
      return false;
    }
  }

  async preload(entries: Record<string, string>): Promise<void> {
    await Promise.all(
      Object.entries(entries).map(async ([key, url]) => {
        try {
          const response = await fetch(url);
          if (!response.ok) return;
          const bytes = await response.arrayBuffer();
          this.rawBuffers.set(key, bytes);
        } catch {
          // Audio failures must not block gameplay
        }
      })
    );
  }

  private async getDecoded(key: string): Promise<AudioBuffer | null> {
    const existing = this.decodedBuffers.get(key);
    if (existing) return existing;

    const ctx = this.ensureContext();
    const raw = this.rawBuffers.get(key);
    if (!ctx || !raw) return null;

    try {
      const decoded = await ctx.decodeAudioData(raw.slice(0));
      this.decodedBuffers.set(key, decoded);
      return decoded;
    } catch {
      return null;
    }
  }

  async unlock(): Promise<void> {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === "suspended") {
      try {
        await ctx.resume();
      } catch {
        // Ignore resume failure
      }
    }
    await this.tryPlayBgm();
  }

  playSfx(key: string, volume = 0.7): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || this.muted) return;
    if (ctx.state === "suspended") {
      void ctx.resume();
    }

    void this.getDecoded(key).then((buffer) => {
      if (!buffer || !this.ctx || !this.masterGain || this.muted) return;
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      const gain = this.ctx.createGain();
      gain.gain.value = volume;
      source.connect(gain);
      gain.connect(this.masterGain);
      source.start();
    });
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(
        this.muted ? 0 : 1,
        this.ctx.currentTime
      );
    }
    if (this.bgmAudio) {
      this.bgmAudio.muted = this.muted;
    }
    return this.muted;
  }
}
