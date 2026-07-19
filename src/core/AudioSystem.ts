/**
 * Lightweight procedural audio — no external assets required.
 * Birds / gun / hit / zombie / footsteps via Web Audio API.
 */
export class AudioSystem {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private ambient: GainNode | null = null;
  private ambientTimer: number | null = null;
  private volume = 0.7;
  private enabled = true;

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.master) this.master.gain.value = this.volume;
  }

  async ensure(): Promise<void> {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') await this.ctx.resume();
      return;
    }
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    this.master.gain.value = this.volume;
    this.master.connect(this.ctx.destination);
    this.ambient = this.ctx.createGain();
    this.ambient.gain.value = 0.25;
    this.ambient.connect(this.master);
  }

  startAmbient(): void {
    if (!this.enabled) return;
    void this.ensure().then(() => {
      if (this.ambientTimer !== null) return;
      this.scheduleBird();
      this.ambientTimer = window.setInterval(() => this.scheduleBird(), 2800 + Math.random() * 2200);
    });
  }

  stopAmbient(): void {
    if (this.ambientTimer !== null) {
      clearInterval(this.ambientTimer);
      this.ambientTimer = null;
    }
  }

  playGunshot(kind: 'pistol' | 'shotgun' | 'smg' = 'pistol'): void {
    if (kind === 'shotgun') {
      void this.noiseBurst(0.12, 0.45, 900, 80, 'lowpass');
      void this.noiseBurst(0.08, 0.3, 1600, 100, 'highpass');
    } else if (kind === 'smg') {
      void this.noiseBurst(0.045, 0.22, 2200, 140, 'highpass');
    } else {
      void this.noiseBurst(0.07, 0.32, 1800, 120, 'highpass');
    }
  }

  playHit(): void {
    void this.tone(180, 0.08, 'sawtooth', 0.2);
  }

  playDamage(): void {
    void this.tone(90, 0.18, 'square', 0.18);
  }

  playZombieGrowl(): void {
    void this.tone(70 + Math.random() * 40, 0.25, 'sawtooth', 0.12);
  }

  playZombieDeath(): void {
    void this.tone(55, 0.35, 'sawtooth', 0.16);
  }

  playFootstep(running: boolean): void {
    void this.noiseBurst(running ? 0.04 : 0.055, running ? 0.12 : 0.08, 900, 400, 'bandpass');
  }

  private async tone(
    freq: number,
    duration: number,
    type: OscillatorType,
    gain: number,
  ): Promise<void> {
    if (!this.enabled) return;
    await this.ensure();
    if (!this.ctx || !this.master) return;

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freq * 0.5), t + duration);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(g);
    g.connect(this.master);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  private async noiseBurst(
    duration: number,
    gain: number,
    freq: number,
    q: number,
    filterType: BiquadFilterType,
  ): Promise<void> {
    if (!this.enabled) return;
    await this.ensure();
    if (!this.ctx || !this.master) return;

    const t = this.ctx.currentTime;
    const bufferSize = Math.floor(this.ctx.sampleRate * duration);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / bufferSize);
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.value = freq;
    filter.Q.value = q / 100;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.master);
    src.start(t);
  }

  private scheduleBird(): void {
    if (!this.ctx || !this.ambient || !this.enabled) return;
    const t = this.ctx.currentTime + Math.random() * 0.4;
    const base = 1800 + Math.random() * 1400;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(base, t);
    osc.frequency.exponentialRampToValueAtTime(base * (1.1 + Math.random() * 0.3), t + 0.08);
    osc.frequency.exponentialRampToValueAtTime(base * 0.85, t + 0.18);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    osc.connect(g);
    g.connect(this.ambient);
    osc.start(t);
    osc.stop(t + 0.25);
  }
}
