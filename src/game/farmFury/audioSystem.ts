import type { FarmGiftTier, FarmWinner } from './types';

/**
 * 100% Web Audio API procedural henhouse soundscape for "Fúria na Granja: Herói vs. Vilão".
 * Strictly focused on authentic barn & coop acoustics:
 * - Subtle cozy night barn room tone & distant gentle hen murmurs
 * - Wooden-plank player footsteps synced to walking stride
 * - Soft eggshell-into-wicker basket taps (1-by-1)
 * - Expressive organic hen clucks ("cacarejos"), wing rustles, and soft egg thuds
 * - Organic barn-tool foley (wooden wheelbarrow creak, straw broom on wood planks, brisk footsteps)
 * - Natural rooster crow ("cocoricó") for victory/milestones — zero arcade synths or external sounds.
 */
class FarmFuryAudioEngine {
  private ctx: AudioContext | null = null;
  private masterOutput: AudioNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private lastBasketSoundMs = 0;
  private lastFootstepMs = 0;
  private lastVillainActionMs = 0;
  private lastHeroActionMs = 0;
  private visibilityBound = false;
  private footToggle = false;

  // Ambient night barn nodes
  private ambienceDesired = false;
  private ambienceRunning = false;
  private ambienceSource: AudioBufferSourceNode | null = null;
  private ambienceGain: GainNode | null = null;
  private ambientMurmurTimer: number | null = null;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(next: boolean): void {
    this.muted = next;
    if (this.ambienceGain && this.ctx) {
      this.ambienceGain.gain.setTargetAtTime(next ? 0.0001 : 0.018, this.ctx.currentTime, 0.12);
    }
    if (!next && this.ambienceDesired && !this.ambienceRunning) {
      this.startBarnAmbience();
    }
  }

  public unlock(): void {
    const ctx = this.ensureContext();
    if (ctx && ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    if (!this.muted && this.ambienceDesired && !this.ambienceRunning) {
      this.startBarnAmbience();
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
        // Mobile-safe master bus: soft dynamics compressor prevents speaker clipping during gift storms
        const masterGain = this.ctx.createGain();
        masterGain.gain.value = 0.9;
        if (typeof this.ctx.createDynamicsCompressor === 'function') {
          const comp = this.ctx.createDynamicsCompressor();
          comp.threshold.value = -14;
          comp.knee.value = 18;
          comp.ratio.value = 6;
          comp.attack.value = 0.005;
          comp.release.value = 0.14;
          comp.connect(masterGain);
          masterGain.connect(this.ctx.destination);
          this.masterOutput = comp;
        } else {
          masterGain.connect(this.ctx.destination);
          this.masterOutput = masterGain;
        }
        if (!this.visibilityBound && typeof document !== 'undefined') {
          this.visibilityBound = true;
          document.addEventListener('visibilitychange', () => {
            if (!this.ctx) return;
            if (document.hidden) {
              if (this.ctx.state === 'running') {
                void this.ctx.suspend().catch(() => {});
              }
            } else if (!this.muted && this.ctx.state === 'suspended') {
              void this.ctx.resume().catch(() => {});
            }
          });
        }
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended' && (typeof document === 'undefined' || !document.hidden)) {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private getDestination(ctx: AudioContext): AudioNode {
    return this.masterOutput ?? ctx.destination;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const length = Math.floor(ctx.sampleRate * 2.0);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i += 1) {
      const white = Math.random() * 2 - 1;
      // Gently pink/warm-tilted noise for realistic wood, straw, and feather acoustics
      lastOut = (lastOut + 0.08 * white) / 1.08;
      data[i] = Math.max(-1, Math.min(1, white * 0.45 + lastOut * 2.4));
    }
    this.noiseBuffer = buffer;
    return buffer;
  }

  /**
   * Starts subtle cozy night henhouse ambience (soft wooden barn interior air + occasional gentle hen murmurs).
   */
  public startBarnAmbience(): void {
    if (typeof window === 'undefined') return;
    this.ambienceDesired = true;
    if (this.ambienceRunning) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    this.ambienceRunning = true;
    const source = ctx.createBufferSource();
    source.buffer = this.getNoiseBuffer(ctx);
    source.loop = true;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(220, ctx.currentTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(this.muted ? 0.0001 : 0.018, ctx.currentTime);

    source.connect(lowpass);
    lowpass.connect(gain);
    gain.connect(this.getDestination(ctx));
    source.start();

    this.ambienceSource = source;
    this.ambienceGain = gain;

    const scheduleNextMurmur = () => {
      if (!this.ambienceRunning) return;
      const delayMs = 3400 + Math.random() * 4200;
      this.ambientMurmurTimer = window.setTimeout(() => {
        if (!this.ambienceRunning) return;
        if (!this.muted && this.ctx && this.ctx.state === 'running') {
          this.playSoftCoopMurmur();
        }
        scheduleNextMurmur();
      }, delayMs);
    };
    scheduleNextMurmur();
  }

  public stopBarnAmbience(): void {
    this.ambienceDesired = false;
    this.ambienceRunning = false;
    if (this.ambientMurmurTimer !== null) {
      window.clearTimeout(this.ambientMurmurTimer);
      this.ambientMurmurTimer = null;
    }
    try {
      this.ambienceSource?.stop();
    } catch {
      // Already stopped
    }
    try {
      this.ambienceSource?.disconnect();
    } catch {
      // Already disconnected
    }
    try {
      this.ambienceGain?.disconnect();
    } catch {
      // Already disconnected
    }
    this.ambienceSource = null;
    this.ambienceGain = null;
  }

  /**
   * Very quiet, sleepy hen murmur from inside the straw nests.
   */
  private playSoftCoopMurmur(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = Math.random() > 0.45 ? 2 : 1;
    for (let i = 0; i < notes; i += 1) {
      const t = now + i * 0.14;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      const base = 240 + Math.random() * 55;
      osc.frequency.setValueAtTime(base, t);
      osc.frequency.exponentialRampToValueAtTime(base * 1.22, t + 0.045);
      osc.frequency.exponentialRampToValueAtTime(base * 0.84, t + 0.11);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(760, t);
      filter.Q.setValueAtTime(4.5, t);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.028, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.getDestination(ctx));
      osc.start(t);
      osc.stop(t + 0.13);
    }
  }

  /**
   * Authentic wooden-plank boot footstep inside the barn (alternating left/right weight + plank grain).
   */
  public playFootstep(): void {
    const nowMs = Date.now();
    if (nowMs - this.lastFootstepMs < 190) return;
    this.lastFootstepMs = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.footToggle = !this.footToggle;
    const stepPitch = this.footToggle ? 1.0 : 0.91;

    // 1. Hollow wooden plank boot thud
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(106 * stepPitch, now);
    thud.frequency.exponentialRampToValueAtTime(44 * stepPitch, now + 0.068);
    thudGain.gain.setValueAtTime(0.0001, now);
    thudGain.gain.linearRampToValueAtTime(0.11, now + 0.008);
    thudGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
    thud.connect(thudGain);
    thudGain.connect(this.getDestination(ctx));
    thud.start(now);
    thud.stop(now + 0.085);

    // 2. Dry wood/straw sole scuff
    const scuff = ctx.createBufferSource();
    scuff.buffer = this.getNoiseBuffer(ctx);
    const scuffFilter = ctx.createBiquadFilter();
    const scuffGain = ctx.createGain();
    scuffFilter.type = 'bandpass';
    scuffFilter.frequency.setValueAtTime(680 * stepPitch, now);
    scuffFilter.Q.setValueAtTime(1.5, now);
    scuffGain.gain.setValueAtTime(0.0001, now);
    scuffGain.gain.linearRampToValueAtTime(0.065, now + 0.012);
    scuffGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
    scuff.connect(scuffFilter);
    scuffFilter.connect(scuffGain);
    scuffGain.connect(this.getDestination(ctx));
    scuff.start(now);
    scuff.stop(now + 0.075);
  }

  /**
   * Soft organic feather wing-flutter as hens step out of their straw nests.
   */
  public playWingBurst(chickenCount: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const flaps = Math.min(6, 2 + Math.ceil(chickenCount * 0.5));
    for (let i = 0; i < flaps; i += 1) {
      const t = now + i * 0.058;
      const noise = ctx.createBufferSource();
      noise.buffer = this.getNoiseBuffer(ctx);
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(380 + i * 48, t);
      filter.Q.setValueAtTime(1.4, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.095, t + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.078);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.getDestination(ctx));
      noise.start(t);
      noise.stop(t + 0.09);
    }
  }

  /**
   * Soft organic eggshell-into-wicker basket tap (1-by-1 natural pickup foley — no arcade chimes).
   */
  public playBasketCollect(_count = 1): void {
    const nowMs = Date.now();
    if (nowMs - this.lastBasketSoundMs < 75) return;
    this.lastBasketSoundMs = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 1. Delicate hollow eggshell tap
    const tap = ctx.createOscillator();
    const tapGain = ctx.createGain();
    tap.type = 'sine';
    const f = 820 + Math.random() * 140;
    tap.frequency.setValueAtTime(f, now);
    tap.frequency.exponentialRampToValueAtTime(f * 0.52, now + 0.032);
    tapGain.gain.setValueAtTime(0.0001, now);
    tapGain.gain.linearRampToValueAtTime(0.065, now + 0.004);
    tapGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);
    tap.connect(tapGain);
    tapGain.connect(this.getDestination(ctx));
    tap.start(now);
    tap.stop(now + 0.044);

    // 2. Dry woven-wicker basket settle rustle
    const wicker = ctx.createBufferSource();
    wicker.buffer = this.getNoiseBuffer(ctx);
    const wFilter = ctx.createBiquadFilter();
    const wGain = ctx.createGain();
    wFilter.type = 'bandpass';
    wFilter.frequency.setValueAtTime(1150, now);
    wFilter.Q.setValueAtTime(2.4, now);
    wGain.gain.setValueAtTime(0.0001, now);
    wGain.gain.linearRampToValueAtTime(0.045, now + 0.008);
    wGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.048);
    wicker.connect(wFilter);
    wFilter.connect(wGain);
    wGain.connect(this.getDestination(ctx));
    wicker.start(now);
    wicker.stop(now + 0.055);
  }

  /**
   * Villain Action: authentic hen clucks ("cacarejos"), wing rustles, and soft organic egg thuds on planks.
   */
  public playVillainAction(tier: FarmGiftTier, comboMultiplier = 1, dispatchedCount = 2): void {
    const nowMs = Date.now();
    if (nowMs - this.lastVillainActionMs < 120) return;
    this.lastVillainActionMs = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    this.playWingBurst(dispatchedCount);

    const now = ctx.currentTime;
    const pitchMod = 1 + Math.min(0.16, (comboMultiplier - 1) * 0.06);

    // Organic formant cacarejos ("có-có-có!")
    const cluckCount = tier >= 5 ? 7 : tier === 4 ? 6 : tier === 3 ? 4 : tier === 2 ? 3 : 2;
    const baseFreq = tier >= 4 ? 320 : 390;
    for (let i = 0; i < cluckCount; i += 1) {
      const t = now + i * (tier >= 3 ? 0.078 : 0.095);
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      const startF = (baseFreq + (i % 2 === 0 ? 95 : -28) + Math.random() * 24) * pitchMod;
      osc.frequency.setValueAtTime(startF, t);
      osc.frequency.exponentialRampToValueAtTime(startF * 1.48, t + 0.032);
      osc.frequency.exponentialRampToValueAtTime(startF * 0.68, t + 0.09);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1060 * pitchMod, t);
      filter.Q.setValueAtTime(4.0, t);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(tier >= 4 ? 0.16 : 0.12, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.105);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.getDestination(ctx));
      osc.start(t);
      osc.stop(t + 0.115);
    }

    // Soft natural egg-drop taps on wooden barn floor
    const eggDrops = tier >= 5 ? 8 : tier === 4 ? 6 : tier === 3 ? 4 : tier === 2 ? 3 : 2;
    for (let i = 0; i < eggDrops; i += 1) {
      const t = now + 0.1 + i * 0.056;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(340 + Math.random() * 90, t);
      osc.frequency.exponentialRampToValueAtTime(135, t + 0.055);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.08, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.062);
      osc.connect(gain);
      gain.connect(this.getDestination(ctx));
      osc.start(t);
      osc.stop(t + 0.07);
    }
  }

  /**
   * Hero Action: 100% barn & wooden-tool foley (wheelbarrow roll, broom sweep on planks, brisk footsteps & wicker pickup).
   */
  public playHeroAction(tier: FarmGiftTier, _comboMultiplier = 1): void {
    const nowMs = Date.now();
    if (nowMs - this.lastHeroActionMs < 120) return;
    this.lastHeroActionMs = nowMs;

    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (tier === 1) {
      // Wooden wheelbarrow rolling on planks + soft wicker egg tap
      for (let i = 0; i < 3; i += 1) {
        const t = now + i * 0.072;
        const roll = ctx.createOscillator();
        const rGain = ctx.createGain();
        roll.type = 'triangle';
        roll.frequency.setValueAtTime(112 + (i % 2) * 22, t);
        roll.frequency.exponentialRampToValueAtTime(64, t + 0.058);
        rGain.gain.setValueAtTime(0.0001, t);
        rGain.gain.linearRampToValueAtTime(0.1, t + 0.012);
        rGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.065);
        roll.connect(rGain);
        rGain.connect(this.getDestination(ctx));
        roll.start(t);
        roll.stop(t + 0.072);
      }
      this.playBasketCollect(1);
      return;
    }

    if (tier === 2) {
      // Straw broom double-sweep across wooden barn floor
      for (let stroke = 0; stroke < 2; stroke += 1) {
        const t = now + stroke * 0.16;
        const noise = ctx.createBufferSource();
        noise.buffer = this.getNoiseBuffer(ctx);
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();

        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(stroke === 0 ? 680 : 940, t);
        filter.frequency.exponentialRampToValueAtTime(stroke === 0 ? 1550 : 620, t + 0.14);
        filter.Q.setValueAtTime(1.4, t);

        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(0.12, t + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.getDestination(ctx));
        noise.start(t);
        noise.stop(t + 0.18);
      }
      this.playFootstep();
      return;
    }

    // Tier 3, 4 & 5: Brisk barn footsteps + wooden scoop & straw rustle + rapid wicker basket taps (no electronic sirens!)
    const stepCount = tier >= 5 ? 5 : tier === 4 ? 4 : 3;
    for (let i = 0; i < stepCount; i += 1) {
      const t = now + i * 0.082;
      const thud = ctx.createOscillator();
      const g = ctx.createGain();
      thud.type = 'sine';
      thud.frequency.setValueAtTime(102 - (i % 2) * 12, t);
      thud.frequency.exponentialRampToValueAtTime(42, t + 0.06);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.068);
      thud.connect(g);
      g.connect(this.getDestination(ctx));
      thud.start(t);
      thud.stop(t + 0.075);

      const brush = ctx.createBufferSource();
      brush.buffer = this.getNoiseBuffer(ctx);
      const bFilter = ctx.createBiquadFilter();
      const bGain = ctx.createGain();
      bFilter.type = 'bandpass';
      bFilter.frequency.setValueAtTime(920 + i * 95, t);
      bFilter.Q.setValueAtTime(1.8, t);
      bGain.gain.setValueAtTime(0.0001, t);
      bGain.gain.linearRampToValueAtTime(0.085, t + 0.015);
      bGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      brush.connect(bFilter);
      bFilter.connect(bGain);
      bGain.connect(this.getDestination(ctx));
      brush.start(t);
      brush.stop(t + 0.1);
    }
  }

  /**
   * Pure henhouse-acoustic cue for 100-Likes slow (-50% speed) and 3-Shares boost (+50% speed).
   */
  public playSpeedEffect(kind: 'slow' | 'boost'): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (kind === 'slow') {
      // Heavy low wooden-barn plank creak + sleepy low coop cluck
      const creak = ctx.createOscillator();
      const gain = ctx.createGain();
      creak.type = 'triangle';
      creak.frequency.setValueAtTime(145, now);
      creak.frequency.exponentialRampToValueAtTime(62, now + 0.24);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.13, now + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
      creak.connect(gain);
      gain.connect(this.getDestination(ctx));
      creak.start(now);
      creak.stop(now + 0.28);
      this.playSoftCoopMurmur();
      return;
    }

    // Brisk wooden taps + light straw/wing breeze for +50% speed boost
    this.playWingBurst(2);
    for (let i = 0; i < 3; i += 1) {
      const t = now + i * 0.055;
      const tap = ctx.createOscillator();
      const gain = ctx.createGain();
      tap.type = 'triangle';
      tap.frequency.setValueAtTime(220 + i * 65, t);
      tap.frequency.exponentialRampToValueAtTime(110 + i * 35, t + 0.048);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.1, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
      tap.connect(gain);
      gain.connect(this.getDestination(ctx));
      tap.start(t);
      tap.stop(t + 0.062);
    }
  }

  /**
   * Natural henhouse rooster crow ("cocoricó") used gently for milestones & victory — zero external synths.
   */
  public playRoosterCrow(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const syllables: ReadonlyArray<{ offset: number; f0: number; f1: number; dur: number; amp: number }> = [
      { offset: 0.0, f0: 440, f1: 580, dur: 0.09, amp: 0.08 },
      { offset: 0.1, f0: 520, f1: 660, dur: 0.1, amp: 0.095 },
      { offset: 0.21, f0: 610, f1: 790, dur: 0.12, amp: 0.11 },
      { offset: 0.34, f0: 760, f1: 590, dur: 0.36, amp: 0.12 },
    ];

    for (const s of syllables) {
      const t = now + s.offset;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(s.f0, t);
      osc.frequency.exponentialRampToValueAtTime(s.f1, t + s.dur);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1450, t);
      filter.Q.setValueAtTime(3.6, t);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(s.amp, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + s.dur);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.getDestination(ctx));
      osc.start(t);
      osc.stop(t + s.dur + 0.02);
    }
  }

  /**
   * Kept as API method for combo escalations: subtle animated henhouse cluck chorus (no brass/arcade synths).
   */
  public playComboFanfare(_multiplier: number, _tier: FarmGiftTier): void {
    this.playWingBurst(3);
    this.playSoftCoopMurmur();
  }

  /**
   * Kept as API method for Top 1 takeover: crisp wooden barn knock (no electronic chimes).
   */
  public playNewTopOneAlert(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (let i = 0; i < 2; i += 1) {
      const t = now + i * 0.09;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(i === 0 ? 320 : 420, t);
      osc.frequency.exponentialRampToValueAtTime(140, t + 0.055);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.065);
      osc.connect(gain);
      gain.connect(this.getDestination(ctx));
      osc.start(t);
      osc.stop(t + 0.072);
    }
  }

  /**
   * Organic henhouse victory cue: rooster crow + wing flutter.
   */
  public playVictoryFanfare(_winner: FarmWinner): void {
    this.playWingBurst(4);
    this.playRoosterCrow();
  }
}

export const farmFuryAudio = new FarmFuryAudioEngine();
