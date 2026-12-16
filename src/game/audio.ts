// Procedural Web Audio API sound effects & Android haptic controller

class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private hapticsEnabled = true;

  // Continuous flight loop nodes
  private thrustSource: AudioBufferSourceNode | null = null;
  private thrustFilter: BiquadFilterNode | null = null;
  private thrustGain: GainNode | null = null;
  private windSource: AudioBufferSourceNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private flightLoopActive = false;

  public unlock(): void {
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioCtx) return;
        this.ctx = new AudioCtx();
        this.noiseBuffer = this.createNoiseBuffer(this.ctx, 2.0);
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
    } catch {
      // Ignore audio init errors in restricted environments
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) {
      this.stopFlightLoop();
    }
  }

  public setHaptics(enabled: boolean): void {
    this.hapticsEnabled = enabled;
  }

  public vibrate(pattern: number | number[]): void {
    if (!this.hapticsEnabled) return;
    try {
      navigator.vibrate?.(pattern);
    } catch {
      // Ignore when unsupported
    }
  }

  private createNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      // Blend white + brownian for rich rocket/explosion roar
      last = (last + 0.08 * white) / 1.08;
      data[i] = white * 0.65 + last * 1.8;
    }
    return buffer;
  }

  public startFlightLoop(): void {
    if (this.muted || !this.ctx || !this.noiseBuffer || this.flightLoopActive) return;
    try {
      const now = this.ctx.currentTime;

      const thrustSrc = this.ctx.createBufferSource();
      thrustSrc.buffer = this.noiseBuffer;
      thrustSrc.loop = true;

      const thrustFilter = this.ctx.createBiquadFilter();
      thrustFilter.type = 'lowpass';
      thrustFilter.frequency.setValueAtTime(520, now);
      thrustFilter.Q.setValueAtTime(1.8, now);

      const thrustGain = this.ctx.createGain();
      thrustGain.gain.setValueAtTime(0.001, now);
      thrustGain.gain.exponentialRampToValueAtTime(0.24, now + 0.14);

      thrustSrc.connect(thrustFilter);
      thrustFilter.connect(thrustGain);
      thrustGain.connect(this.ctx.destination);
      thrustSrc.start(now);

      const windSrc = this.ctx.createBufferSource();
      windSrc.buffer = this.noiseBuffer;
      windSrc.loop = true;

      const windFilter = this.ctx.createBiquadFilter();
      windFilter.type = 'bandpass';
      windFilter.frequency.setValueAtTime(900, now);
      windFilter.Q.setValueAtTime(1.1, now);

      const windGain = this.ctx.createGain();
      windGain.gain.setValueAtTime(0.001, now);

      windSrc.connect(windFilter);
      windFilter.connect(windGain);
      windGain.connect(this.ctx.destination);
      windSrc.start(now);

      this.thrustSource = thrustSrc;
      this.thrustFilter = thrustFilter;
      this.thrustGain = thrustGain;
      this.windSource = windSrc;
      this.windFilter = windFilter;
      this.windGain = windGain;
      this.flightLoopActive = true;
    } catch {
      // Ignore
    }
  }

  public updateFlightLoop(
    speed: number,
    hasFuel: boolean,
    underwater: boolean,
    shudder = 0,
    stalling = false,
  ): void {
    if (!this.flightLoopActive || !this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const speedNorm = Math.min(1, speed / 260);
    const rattle = shudder > 0.1 ? (Math.sin(now * 58) * 0.5 + 0.5) * shudder : 0;

    if (this.thrustGain && this.thrustFilter) {
      const targetGain = hasFuel
        ? (underwater ? 0.14 : 0.21 + rattle * 0.06)
        : 0.0001;
      const targetFreq = underwater
        ? 190
        : 360 + speedNorm * 650 - rattle * 110;
      this.thrustGain.gain.setTargetAtTime(targetGain, now, 0.05);
      this.thrustFilter.frequency.setTargetAtTime(targetFreq, now, 0.05);
    }

    if (this.windGain && this.windFilter) {
      const windLevel = underwater
        ? 0.09
        : 0.03 + speedNorm * 0.12 + (stalling ? 0.09 : shudder * 0.05);
      const windFreq = underwater
        ? 260
        : stalling
          ? 340 + rattle * 180
          : 620 + speedNorm * 1300;
      this.windGain.gain.setTargetAtTime(windLevel, now, 0.06);
      this.windFilter.frequency.setTargetAtTime(windFreq, now, 0.06);
    }
  }

  public stopFlightLoop(): void {
    if (!this.flightLoopActive) return;
    try {
      this.thrustSource?.stop();
      this.windSource?.stop();
    } catch {
      // Ignore
    }
    this.thrustSource = null;
    this.thrustFilter = null;
    this.thrustGain = null;
    this.windSource = null;
    this.windFilter = null;
    this.windGain = null;
    this.flightLoopActive = false;
  }

  public playLaunchIgnition(): void {
    this.vibrate([35, 25, 55]);
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // Low punch oscillator
    const osc = this.ctx.createOscillator();
    const oscGain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(115, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.45);
    oscGain.gain.setValueAtTime(0.28, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
    osc.connect(oscGain);
    oscGain.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.5);

    // Ignition noise whoosh
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(320, now);
    filter.frequency.exponentialRampToValueAtTime(1400, now + 0.3);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.68);
  }

  public playExplosion(isWater = false, heavy = false): void {
    this.stopFlightLoop();
    this.vibrate(heavy ? [90, 35, 130] : [75, 30, 65]);
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // 1. Sub-bass shockwave thump
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(heavy ? 110 : 88, now);
    sub.frequency.exponentialRampToValueAtTime(22, now + (heavy ? 0.85 : 0.62));
    subGain.gain.setValueAtTime(heavy ? 0.55 : 0.42, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 0.9 : 0.68));
    sub.connect(subGain);
    subGain.connect(this.ctx.destination);
    sub.start(now);
    sub.stop(now + 0.92);

    // 2. Fiery detonation blast roar
    const blast = this.ctx.createBufferSource();
    blast.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = isWater ? 'bandpass' : 'lowpass';
    filter.frequency.setValueAtTime(isWater ? 1600 : 1250, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + (heavy ? 1.2 : 0.85));
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(heavy ? 0.5 : 0.38, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (heavy ? 1.3 : 0.95));
    blast.connect(filter);
    filter.connect(gain);
    gain.connect(this.ctx.destination);
    blast.start(now);
    blast.stop(now + 1.35);
  }

  public playUpgradeBolt(): void {
    this.vibrate(18);
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const freqs = [340, 510, 760];
    freqs.forEach((f, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      const t0 = now + idx * 0.045;
      osc.frequency.setValueAtTime(f, t0);
      g.gain.setValueAtTime(0.14, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.14);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.16);
    });
  }

  public playJettison(): void {
    this.vibrate([25, 20, 40]);
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.22);
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.26);
  }

  public playSplashDive(): void {
    this.vibrate(25);
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1150, now);
    filter.frequency.exponentialRampToValueAtTime(220, now + 0.38);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.44);
  }

  /**
   * Bright upward water breach spray + air surge when surfacing out of the ocean.
   */
  public playWaterBreach(): void {
    this.vibrate(20);
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(280, now);
    filter.frequency.exponentialRampToValueAtTime(1750, now + 0.28);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.38);
  }

  /**
   * Hot-rocket-in-water steam hiss + bubbling quench when landing in water (no explosion!).
   */
  public playWaterFizzle(): void {
    this.stopFlightLoop();
    this.vibrate([22, 35, 18]);
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // 1. Sizzling high-frequency steam quench hiss
    const hiss = this.ctx.createBufferSource();
    hiss.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'bandpass';
    hp.Q.setValueAtTime(1.6, now);
    hp.frequency.setValueAtTime(2600, now);
    hp.frequency.exponentialRampToValueAtTime(620, now + 0.92);
    const hg = this.ctx.createGain();
    hg.gain.setValueAtTime(0.001, now);
    hg.gain.linearRampToValueAtTime(0.28, now + 0.06);
    hg.gain.exponentialRampToValueAtTime(0.001, now + 0.96);
    hiss.connect(hp);
    hp.connect(hg);
    hg.connect(this.ctx.destination);
    hiss.start(now);
    hiss.stop(now + 1.0);

    // 2. Submerged bubbling bloop decay
    const bloops = [0.08, 0.24, 0.44, 0.66];
    bloops.forEach((delay, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      const t0 = now + delay;
      const baseF = 180 + idx * 35;
      osc.frequency.setValueAtTime(baseF, t0);
      osc.frequency.exponentialRampToValueAtTime(baseF * 1.9, t0 + 0.09);
      g.gain.setValueAtTime(0.09, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.11);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.12);
    });
  }

  public playRadarBeep(): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1180, now);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playTick(pitchFactor = 1): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(620 * pitchFactor, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.035);
    g.gain.setValueAtTime(0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  public playRewardFanfare(): void {
    this.vibrate([25, 30, 50]);
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const t = now + idx * 0.07;
      osc.frequency.setValueAtTime(n, t);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }

  /**
   * Rule 3: Mechanical valve cutoff clunk + whistling glide air cue when fuel reaches 0.
   */
  public playFuelCutoff(): void {
    this.vibrate([22, 18]);
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;

    // 1. Mechanical valve clunk
    const clunk = this.ctx.createOscillator();
    const clunkGain = this.ctx.createGain();
    clunk.type = 'triangle';
    clunk.frequency.setValueAtTime(165, now);
    clunk.frequency.exponentialRampToValueAtTime(48, now + 0.14);
    clunkGain.gain.setValueAtTime(0.32, now);
    clunkGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    clunk.connect(clunkGain);
    clunkGain.connect(this.ctx.destination);
    clunk.start(now);
    clunk.stop(now + 0.18);

    // 2. High wind whistle glide transition
    const whistle = this.ctx.createBufferSource();
    whistle.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.Q.setValueAtTime(6.5, now);
    bp.frequency.setValueAtTime(1450, now + 0.05);
    bp.frequency.exponentialRampToValueAtTime(780, now + 0.68);
    const wg = this.ctx.createGain();
    wg.gain.setValueAtTime(0.001, now);
    wg.gain.linearRampToValueAtTime(0.14, now + 0.12);
    wg.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
    whistle.connect(bp);
    bp.connect(wg);
    wg.connect(this.ctx.destination);
    whistle.start(now);
    whistle.stop(now + 0.75);
  }

  /**
   * Rule 3: Metallic scrape & dirt grind during shallow-angle 0.35s ground skid.
   */
  public playSkidGrind(): void {
    this.vibrate(24);
    if (this.muted || !this.ctx || !this.noiseBuffer) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(720, now);
    bp.frequency.linearRampToValueAtTime(380, now + 0.32);
    bp.Q.setValueAtTime(2.2, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.34);
    src.connect(bp);
    bp.connect(g);
    g.connect(this.ctx.destination);
    src.start(now);
    src.stop(now + 0.36);
  }

  /**
   * Rule 2: Ascending turbine ignition spool tick during the 1.2s hold-to-aim fill.
   */
  public playSpoolTick(progress: number): void {
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(260 + Math.min(1, progress) * 580, now);
    g.gain.setValueAtTime(0.075, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  /**
   * Rule 4: Bright golden arpeggio chime for 10-tier showcase spin evolution.
   */
  public playShowcaseChime(): void {
    this.vibrate([20, 25, 35, 25, 65]);
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const notes = [587.33, 739.99, 880, 1174.66, 1479.98];
    notes.forEach((freq, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
      const t0 = now + idx * 0.075;
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.15, t0);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.38);
      osc.connect(g);
      g.connect(this.ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.4);
    });
  }

  /**
   * Warm hydraulic servo hum as launch rail elevates from MENU_IDLE into READY_TO_AIM.
   */
  public playHydraulicElevate(): void {
    this.vibrate(15);
    if (this.muted || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(95, now);
    osc.frequency.linearRampToValueAtTime(165, now + 0.55);

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(340, now);

    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.09, now + 0.12);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.62);

    osc.connect(lp);
    lp.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.65);
  }
}

export const soundEngine = new SoundEngine();
