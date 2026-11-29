/**
 * Procedural Web Audio API Sound Engine for Torre Espiral 3D.
 * Modern, studio-filtered competitive-game soundscape designed for long live streams:
 * - Warm master low-pass shelf + dynamics compressor (zero harsh digital bleeps or ear fatigue)
 * - Subtle 104 BPM D-Minor chill-hype electronic/synthwave ambient groove (8-bar progression)
 * - Organic, non-musical tactile footsteps & parkour landing thuds
 * - Sleek aerodynamic jump impulses & realistic wind-drop fall cues
 * - Punchy esports power-surge (Hero gifts) & deep filtered sub-bass impact (Villain gifts)
 * - Broadcast summit countdown & championship victory fanfare
 */

const AUDIO_MUTE_STORAGE_KEY = 'tiktok_live_tower_audio_muted_v1';

// Standardized warm harmonic reference frequencies (kept exported for pure helper contracts)
export const STANDARD_PLATFORM_FUNDAMENTAL_HZ = 523.25; // C5
export const STANDARD_PLATFORM_FIFTH_HZ = 783.99; // G5
export const STANDARD_PLATFORM_OCTAVE_HZ = 1046.5; // C6

export function computeStepClimbFrequency(_stepNumber: number, baseHz = STANDARD_PLATFORM_FUNDAMENTAL_HZ): number {
  return Math.round(baseHz * 100) / 100;
}

export function computeFootstepPitch(stepIndex: number): number {
  const safeIdx = Math.abs(Math.floor(stepIndex));
  return safeIdx % 2 === 0 ? 0.985 : 1.015;
}

export function computeCountdownTickFrequency(secondsRemaining: number): number {
  const safeSec = Math.max(1, Math.min(10, Math.round(secondsRemaining)));
  // Escalate cleanly on final 3 seconds (3 -> 2 -> 1) in warm mid-high broadcast register
  if (safeSec <= 1) return 659.25; // E5
  if (safeSec === 2) return 587.33; // D5
  if (safeSec === 3) return 523.25; // C5
  return 440.0; // A4 calm broadcast tick for 10..4
}

export function shouldTriggerFootstep(
  nowMs: number,
  lastFootstepMs: number,
  minIntervalMs = 230,
): boolean {
  if (!Number.isFinite(nowMs) || !Number.isFinite(lastFootstepMs)) return false;
  return nowMs - lastFootstepMs >= Math.max(80, minIntervalMs);
}

export type TowerSoundEventName =
  | 'footstep'
  | 'jump'
  | 'land'
  | 'step_climb'
  | 'fall_slip'
  | 'gift_hero'
  | 'gift_villain'
  | 'shield_activate'
  | 'shield_block'
  | 'summit_reach'
  | 'countdown_tick'
  | 'victory'
  | 'round_finish'
  | 'match_start';

function readStoredMutePreference(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(AUDIO_MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function writeStoredMutePreference(muted: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(AUDIO_MUTE_STORAGE_KEY, muted ? '1' : '0');
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

// Sleek 8-bar (64 eighth-note steps @ 104 BPM) modern D-Minor chill-hype synthwave groove
export const BGM_TEMPO_BPM = 104;
export const BGM_STEP_SEC = 60 / BGM_TEMPO_BPM / 2; // ~0.2885s per eighth-note step

// Deep warm sub-bass groove (Dm -> Bb -> Gm -> Am, repeating with subtle bar-5..8 variation)
const BGM_BASS_HZ: readonly number[] = [
  // Bar 1-2: Dm
  73.42, 0, 0, 73.42, 0, 0, 110.0, 0,
  73.42, 0, 0, 87.31, 0, 0, 98.0, 0,
  // Bar 3-4: Bb -> C/A
  58.27, 0, 0, 58.27, 0, 0, 87.31, 0,
  65.41, 0, 0, 65.41, 0, 0, 55.0, 0,
  // Bar 5-6: Gm -> Dm
  98.0, 0, 0, 98.0, 0, 0, 73.42, 0,
  73.42, 0, 0, 73.42, 0, 0, 65.41, 0,
  // Bar 7-8: Bb -> A7sus4 turnaround
  58.27, 0, 0, 58.27, 0, 0, 65.41, 0,
  55.0, 0, 0, 55.0, 0, 0, 82.41, 0,
];

// Sparse, restrained low-register ambient synth plucks (never repetitive or nursery-rhyme-like)
const BGM_PLUCK_HZ: readonly number[] = [
  // Bar 1-2
  293.66, 0, 0, 0, 329.63, 0, 0, 0,
  0, 0, 261.63, 0, 0, 0, 220.0, 0,
  // Bar 3-4
  233.08, 0, 0, 0, 293.66, 0, 0, 0,
  0, 0, 261.63, 0, 0, 0, 0, 0,
  // Bar 5-6
  0, 0, 293.66, 0, 349.23, 0, 0, 0,
  329.63, 0, 0, 0, 293.66, 0, 0, 0,
  // Bar 7-8
  233.08, 0, 0, 261.63, 0, 0, 293.66, 0,
  0, 0, 220.0, 0, 0, 0, 0, 0,
];

// Warm atmospheric Rhodes/pad voicings triggered softly on bar changes
const BGM_PADS_HZ: Readonly<Record<number, readonly number[]>> = {
  0: [146.83, 220.0, 261.63, 329.63], // Dm9
  16: [116.54, 174.61, 220.0, 293.66], // Bbmaj7
  24: [130.81, 196.0, 246.94, 293.66], // C6/9
  32: [196.0, 233.08, 293.66, 349.23], // Gm7
  40: [146.83, 220.0, 261.63, 329.63], // Dm9
  48: [116.54, 174.61, 220.0, 261.63], // Bbmaj9
  56: [110.0, 164.81, 196.0, 261.63], // Am7
};

export class TowerAudioController {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxBus: AudioNode | null = null;
  private bgmGain: GainNode | null = null;
  private bgmFilter: BiquadFilterNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted: boolean;
  private masterVolume = 0.48;
  private bgmVolume = 0.17;
  private bgmDesired = false;
  private bgmTimerId: ReturnType<typeof setInterval> | null = null;
  private bgmStepIndex = 0;
  private bgmNextNoteTime = 0;
  private lastFootstepMs = 0;
  private footstepCounter = 0;
  private lastEventCount = 0;
  private lastSoundPlayed: TowerSoundEventName | null = null;

  constructor(initialMuted?: boolean) {
    this.muted = typeof initialMuted === 'boolean' ? initialMuted : readStoredMutePreference();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public getLastSoundPlayed(): TowerSoundEventName | null {
    return this.lastSoundPlayed;
  }

  public getPlayedCount(): number {
    return this.lastEventCount;
  }

  public setMuted(nextMuted: boolean): void {
    this.muted = Boolean(nextMuted);
    writeStoredMutePreference(this.muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.masterVolume,
        this.ctx.currentTime,
        0.025,
      );
    }
    if (this.bgmGain && this.ctx) {
      this.bgmGain.gain.setTargetAtTime(
        this.muted || !this.bgmDesired ? 0 : this.bgmVolume,
        this.ctx.currentTime,
        0.05,
      );
    }
    if (this.muted) {
      this.clearBgmTimer();
    } else if (this.bgmDesired) {
      this.ensureBgmSchedulerRunning();
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /** Starts the sleek, subtle electronic background groove for Torre Espiral 3D */
  public startBgm(): boolean {
    this.bgmDesired = true;
    if (this.muted) return false;
    if (this.ctx) {
      this.ensureBgmSchedulerRunning();
    }
    return true;
  }

  /** Stops and cleans up the background music loop (e.g., on pause or unmount) */
  public stopBgm(): void {
    this.bgmDesired = false;
    this.clearBgmTimer();
    if (this.bgmGain && this.ctx) {
      try {
        this.bgmGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      } catch {
        // Ignore teardown timing issues
      }
    }
  }

  public isBgmPlaying(): boolean {
    return this.bgmDesired && !this.muted;
  }

  private clearBgmTimer(): void {
    if (this.bgmTimerId !== null) {
      clearInterval(this.bgmTimerId);
      this.bgmTimerId = null;
    }
  }

  private ensureBgmSchedulerRunning(): void {
    if (!this.bgmDesired || this.muted) return;
    if (!this.ctx || !this.bgmGain || !this.bgmFilter) return;
    if (this.ctx.state !== 'running') return;

    this.bgmGain.gain.setTargetAtTime(this.bgmVolume, this.ctx.currentTime, 0.08);

    if (this.bgmTimerId !== null) return;
    this.bgmNextNoteTime = this.ctx.currentTime + 0.06;
    this.scheduleBgmLookahead();
    this.bgmTimerId = setInterval(() => {
      this.scheduleBgmLookahead();
    }, 85);
  }

  private scheduleBgmLookahead(): void {
    if (!this.bgmDesired || this.muted || !this.ctx || !this.bgmFilter) {
      this.clearBgmTimer();
      return;
    }
    if (this.ctx.state !== 'running') return;

    const lookaheadSec = 0.24;
    const now = this.ctx.currentTime;
    if (this.bgmNextNoteTime < now - 0.5) {
      this.bgmNextNoteTime = now + 0.05;
    }

    while (this.bgmNextNoteTime < now + lookaheadSec) {
      this.scheduleBgmStep(this.ctx, this.bgmFilter, this.bgmStepIndex, this.bgmNextNoteTime);
      this.bgmNextNoteTime += BGM_STEP_SEC;
      this.bgmStepIndex = (this.bgmStepIndex + 1) % BGM_BASS_HZ.length;
    }
  }

  private scheduleBgmStep(
    ctx: AudioContext,
    out: AudioNode,
    stepIdx: number,
    time: number,
  ): void {
    const bassHz = BGM_BASS_HZ[stepIdx] ?? 0;
    const pluckHz = BGM_PLUCK_HZ[stepIdx] ?? 0;
    const padChord = BGM_PADS_HZ[stepIdx];

    // 1. Warm sustained atmospheric pad chord on bar transitions
    if (padChord) {
      for (const freq of padChord) {
        this.playFilteredTone(ctx, out, {
          type: 'triangle',
          startFreq: freq,
          startTime: time,
          duration: BGM_STEP_SEC * 7.6,
          peakGain: 0.042,
          attack: 0.16,
          filterFreq: 780,
          filterEndFreq: 480,
          filterQ: 0.6,
        });
      }
    }

    // 2. Smooth deep electronic sub-bass groove
    if (bassHz > 0) {
      this.playTone(ctx, out, {
        type: 'sine',
        startFreq: bassHz,
        startTime: time,
        duration: BGM_STEP_SEC * 2.1,
        peakGain: 0.34,
        attack: 0.015,
      });
      this.playFilteredTone(ctx, out, {
        type: 'triangle',
        startFreq: bassHz * 2,
        startTime: time,
        duration: BGM_STEP_SEC * 1.4,
        peakGain: 0.075,
        attack: 0.012,
        filterFreq: 320,
      });
    }

    // 3. Restrained warm Rhodes/synth pluck accents (never screechy or childish)
    if (pluckHz > 0) {
      this.playFilteredTone(ctx, out, {
        type: 'triangle',
        startFreq: pluckHz,
        startTime: time,
        duration: BGM_STEP_SEC * 1.65,
        peakGain: 0.095,
        attack: 0.014,
        filterFreq: 1150,
        filterEndFreq: 420,
        filterQ: 0.9,
      });
    }

    // 4. Deep modern chill-groove percussion (muted kick + subtle soft brush hat + warm rim)
    const barPos = stepIdx % 8;
    if (barPos === 0 || barPos === 4 || (stepIdx % 16 === 10)) {
      this.playTone(ctx, out, {
        type: 'sine',
        startFreq: 96,
        endFreq: 40,
        startTime: time,
        duration: 0.11,
        peakGain: barPos === 0 ? 0.24 : 0.17,
        attack: 0.004,
      });
    }
    if (barPos === 2 || barPos === 6) {
      // Soft lo-fi percussive rim/snap instead of harsh snare
      this.playFilteredNoise(ctx, out, {
        startTime: time,
        duration: 0.045,
        filterType: 'bandpass',
        freq: 1450,
        q: 1.8,
        peakGain: 0.032,
      });
    }
    if (barPos % 2 === 1) {
      // Ultra-soft brushed hi-hat groove
      this.playFilteredNoise(ctx, out, {
        startTime: time,
        duration: 0.024,
        filterType: 'bandpass',
        freq: 5200,
        q: 1.4,
        peakGain: 0.018,
      });
    }
  }

  /**
   * Lazily initializes & resumes Web Audio Context safely on first user gesture.
   * Builds a warm studio signal chain (LPF shelf + DynamicsCompressor) to prevent harshness.
   */
  public unlock(): boolean {
    if (typeof window === 'undefined') return false;
    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtxCtor) return false;

    try {
      if (!this.ctx) {
        this.ctx = new AudioCtxCtor();

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;

        const masterWarmFilter = this.ctx.createBiquadFilter();
        masterWarmFilter.type = 'lowpass';
        masterWarmFilter.frequency.value = 4200;
        masterWarmFilter.Q.value = 0.5;

        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.value = -16;
        compressor.knee.value = 18;
        compressor.ratio.value = 4;
        compressor.attack.value = 0.005;
        compressor.release.value = 0.14;

        masterWarmFilter.connect(compressor);
        compressor.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
        this.sfxBus = masterWarmFilter;

        this.bgmGain = this.ctx.createGain();
        this.bgmGain.gain.value = this.muted || !this.bgmDesired ? 0 : this.bgmVolume;

        this.bgmFilter = this.ctx.createBiquadFilter();
        this.bgmFilter.type = 'lowpass';
        this.bgmFilter.frequency.value = 1550;
        this.bgmFilter.Q.value = 0.65;

        this.bgmFilter.connect(this.bgmGain);
        this.bgmGain.connect(compressor);

        this.noiseBuffer = this.createWhiteNoiseBuffer(this.ctx, 0.45);
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx
          .resume()
          .then(() => {
            if (this.bgmDesired && !this.muted) {
              this.ensureBgmSchedulerRunning();
            }
          })
          .catch(() => {});
      } else if (this.ctx.state === 'running' && this.bgmDesired && !this.muted) {
        this.ensureBgmSchedulerRunning();
      }
      return this.ctx.state === 'running';
    } catch {
      return false;
    }
  }

  private ensureReadyContext(): { ctx: AudioContext; out: AudioNode } | null {
    if (this.muted) return null;
    if (!this.ctx) {
      this.unlock();
    }
    if (!this.ctx || !this.sfxBus) return null;
    if (this.ctx.state === 'suspended') {
      void this.ctx
        .resume()
        .then(() => {
          if (this.bgmDesired && !this.muted) {
            this.ensureBgmSchedulerRunning();
          }
        })
        .catch(() => {});
    }
    if (this.ctx.state !== 'running') return null;
    return { ctx: this.ctx, out: this.sfxBus };
  }

  private createWhiteNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  private recordPlayed(name: TowerSoundEventName): void {
    this.lastSoundPlayed = name;
    this.lastEventCount += 1;
  }

  private playTone(
    ctx: AudioContext,
    out: AudioNode,
    opts: {
      type: OscillatorType;
      startFreq: number;
      endFreq?: number;
      startTime: number;
      duration: number;
      peakGain: number;
      attack?: number;
    },
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = opts.type;
    osc.frequency.setValueAtTime(Math.max(28, opts.startFreq), opts.startTime);
    if (typeof opts.endFreq === 'number') {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(28, opts.endFreq),
        opts.startTime + opts.duration,
      );
    }

    const attack = Math.min(opts.attack ?? 0.008, opts.duration * 0.45);
    gain.gain.setValueAtTime(0.0001, opts.startTime);
    gain.gain.linearRampToValueAtTime(opts.peakGain, opts.startTime + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, opts.startTime + opts.duration);

    osc.connect(gain);
    gain.connect(out);
    osc.start(opts.startTime);
    osc.stop(opts.startTime + opts.duration + 0.02);
  }

  private playFilteredTone(
    ctx: AudioContext,
    out: AudioNode,
    opts: {
      type: OscillatorType;
      startFreq: number;
      endFreq?: number;
      startTime: number;
      duration: number;
      peakGain: number;
      attack?: number;
      filterType?: BiquadFilterType;
      filterFreq: number;
      filterEndFreq?: number;
      filterQ?: number;
    },
  ): void {
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = opts.type;
    osc.frequency.setValueAtTime(Math.max(28, opts.startFreq), opts.startTime);
    if (typeof opts.endFreq === 'number') {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(28, opts.endFreq),
        opts.startTime + opts.duration,
      );
    }

    filter.type = opts.filterType ?? 'lowpass';
    filter.frequency.setValueAtTime(Math.max(40, opts.filterFreq), opts.startTime);
    if (typeof opts.filterEndFreq === 'number') {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(40, opts.filterEndFreq),
        opts.startTime + opts.duration,
      );
    }
    filter.Q.value = opts.filterQ ?? 0.8;

    const attack = Math.min(opts.attack ?? 0.01, opts.duration * 0.45);
    gain.gain.setValueAtTime(0.0001, opts.startTime);
    gain.gain.linearRampToValueAtTime(opts.peakGain, opts.startTime + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, opts.startTime + opts.duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    osc.start(opts.startTime);
    osc.stop(opts.startTime + opts.duration + 0.02);
  }

  private playFilteredNoise(
    ctx: AudioContext,
    out: AudioNode,
    opts: {
      startTime: number;
      duration: number;
      filterType: BiquadFilterType;
      freq: number;
      endFreq?: number;
      q?: number;
      peakGain: number;
      attack?: number;
    },
  ): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = opts.filterType;
    filter.frequency.setValueAtTime(opts.freq, opts.startTime);
    if (typeof opts.endFreq === 'number') {
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(40, opts.endFreq),
        opts.startTime + opts.duration,
      );
    }
    if (typeof opts.q === 'number') {
      filter.Q.value = opts.q;
    }

    const gain = ctx.createGain();
    const attack = Math.min(opts.attack ?? 0.008, opts.duration * 0.4);
    gain.gain.setValueAtTime(0.0001, opts.startTime);
    gain.gain.linearRampToValueAtTime(opts.peakGain, opts.startTime + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, opts.startTime + opts.duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(opts.startTime);
    src.stop(opts.startTime + opts.duration + 0.02);
  }

  /** Subtle, natural tactile boot-on-stone footstep (zero musical toy notes) */
  public playFootstep(nowMs = performance.now()): boolean {
    if (this.muted) return false;
    if (!shouldTriggerFootstep(nowMs, this.lastFootstepMs, 230)) return false;
    this.lastFootstepMs = nowMs;
    const pitch = computeFootstepPitch(this.footstepCounter++);
    this.recordPlayed('footstep');

    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    // Soft damped low-mid weight tap
    this.playTone(ctx, out, {
      type: 'sine',
      startFreq: 108 * pitch,
      endFreq: 52 * pitch,
      startTime: t,
      duration: 0.044,
      peakGain: 0.055,
      attack: 0.004,
    });
    // Micro stone-contact surface texture
    this.playFilteredNoise(ctx, out, {
      startTime: t,
      duration: 0.028,
      filterType: 'bandpass',
      freq: 560 * pitch,
      q: 1.3,
      peakGain: 0.024,
      attack: 0.003,
    });
    return true;
  }

  /** Sleek modern cyber-parkour air-boost impulse (zero cartoon spring boing) */
  public playJump(isSomersault = false): boolean {
    if (this.muted) return false;
    this.recordPlayed('jump');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    // Tight low-mid kinetic push
    this.playFilteredTone(ctx, out, {
      type: 'sine',
      startFreq: isSomersault ? 150 : 128,
      endFreq: isSomersault ? 260 : 210,
      startTime: t,
      duration: 0.09,
      peakGain: 0.095,
      attack: 0.006,
      filterFreq: 680,
    });
    // Clean aerodynamic whoosh
    this.playFilteredNoise(ctx, out, {
      startTime: t,
      duration: isSomersault ? 0.14 : 0.1,
      filterType: 'bandpass',
      freq: isSomersault ? 480 : 420,
      endFreq: isSomersault ? 1650 : 1250,
      q: 1.4,
      peakGain: isSomersault ? 0.075 : 0.058,
      attack: 0.01,
    });
    if (isSomersault) {
      // Subtle sleek mid-air spin shimmer
      this.playFilteredNoise(ctx, out, {
        startTime: t + 0.055,
        duration: 0.1,
        filterType: 'bandpass',
        freq: 900,
        endFreq: 2100,
        q: 2.0,
        peakGain: 0.042,
        attack: 0.012,
      });
    }
    return true;
  }

  /** Crisp cushioned parkour landing thud + ultra-subtle muted synth confirm on new platforms */
  public playLand(_stepNumber?: number, isNewStep = false): boolean {
    if (this.muted) return false;
    this.recordPlayed(isNewStep ? 'step_climb' : 'land');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    // Tight warm grounding thud
    this.playTone(ctx, out, {
      type: 'sine',
      startFreq: 118,
      endFreq: 46,
      startTime: t,
      duration: 0.078,
      peakGain: 0.12,
      attack: 0.004,
    });
    // Subtle crisp boot-contact texture
    this.playFilteredNoise(ctx, out, {
      startTime: t,
      duration: 0.026,
      filterType: 'bandpass',
      freq: 460,
      q: 1.2,
      peakGain: 0.032,
      attack: 0.003,
    });

    // Refined low-volume muted glass pulse ONLY when claiming a newly unlocked platform
    if (isNewStep) {
      this.playFilteredTone(ctx, out, {
        type: 'triangle',
        startFreq: 392.0, // Warm G4 — understated and non-fatiguing
        startTime: t + 0.008,
        duration: 0.11,
        peakGain: 0.052,
        attack: 0.008,
        filterFreq: 980,
        filterEndFreq: 420,
      });
    }
    return true;
  }

  /** Realistic downward wind rush when stepping off a platform edge (zero slide-whistle) */
  public playFallSlip(): boolean {
    if (this.muted) return false;
    this.recordPlayed('fall_slip');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    this.playFilteredNoise(ctx, out, {
      startTime: t,
      duration: 0.28,
      filterType: 'bandpass',
      freq: 680,
      endFreq: 165,
      q: 1.3,
      peakGain: 0.095,
      attack: 0.02,
    });
    this.playTone(ctx, out, {
      type: 'sine',
      startFreq: 155,
      endFreq: 62,
      startTime: t,
      duration: 0.22,
      peakGain: 0.085,
      attack: 0.015,
    });
    return true;
  }

  /** Sleek esports power-surge chord + upward thruster sweep when a Hero gift arrives */
  public playHeroGift(stepDelta = 1): boolean {
    if (this.muted) return false;
    this.recordPlayed('gift_hero');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    const heavy = stepDelta >= 40;
    // Deep punchy boost transient
    this.playTone(ctx, out, {
      type: 'sine',
      startFreq: 110,
      endFreq: 55,
      startTime: t,
      duration: 0.14,
      peakGain: 0.18,
      attack: 0.005,
    });

    // Warm modern major-9 chord swell (D4, A4, E5, and F#5 for big gifts)
    const chord = heavy ? [293.66, 440.0, 659.25, 739.99] : [293.66, 440.0, 659.25];
    chord.forEach((freq, idx) => {
      this.playFilteredTone(ctx, out, {
        type: 'triangle',
        startFreq: freq,
        startTime: t + idx * 0.028,
        duration: heavy ? 0.34 : 0.24,
        peakGain: 0.11,
        attack: 0.016,
        filterFreq: 720,
        filterEndFreq: heavy ? 2800 : 2100,
        filterQ: 1.1,
      });
    });

    // Smooth upward jet-air surge
    this.playFilteredNoise(ctx, out, {
      startTime: t,
      duration: heavy ? 0.28 : 0.2,
      filterType: 'bandpass',
      freq: 380,
      endFreq: 2200,
      q: 1.4,
      peakGain: 0.07,
      attack: 0.015,
    });
    return true;
  }

  /** Deep cinematic gravity drop + warm filtered sub-bass impact when a Villain gift arrives */
  public playVillainGift(stepDelta = 1): boolean {
    if (this.muted) return false;
    this.recordPlayed('gift_villain');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    const heavy = stepDelta >= 40;
    // Deep 808-style sub-bass drop
    this.playTone(ctx, out, {
      type: 'sine',
      startFreq: heavy ? 105 : 95,
      endFreq: heavy ? 34 : 42,
      startTime: t,
      duration: heavy ? 0.34 : 0.24,
      peakGain: 0.26,
      attack: 0.005,
    });
    // Dark low-pass filtered analog synth sweep (rich weight, zero harsh buzz)
    this.playFilteredTone(ctx, out, {
      type: 'sawtooth',
      startFreq: heavy ? 146.83 : 164.81,
      endFreq: heavy ? 55.0 : 65.41,
      startTime: t,
      duration: heavy ? 0.32 : 0.24,
      peakGain: 0.13,
      attack: 0.01,
      filterFreq: 520,
      filterEndFreq: 110,
      filterQ: 2.0,
    });
    // Muffled low-frequency gravity impact thump
    this.playFilteredNoise(ctx, out, {
      startTime: t,
      duration: 0.2,
      filterType: 'lowpass',
      freq: 620,
      endFreq: 140,
      peakGain: 0.09,
      attack: 0.006,
    });
    return true;
  }

  /** Cinematic golden synth pad swell upon reaching the final summit platform */
  public playSummitReach(): boolean {
    if (this.muted) return false;
    this.recordPlayed('summit_reach');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    const chord = [293.66, 369.99, 440.0, 554.37, 659.25]; // Dmaj9
    chord.forEach((freq, idx) => {
      this.playFilteredTone(ctx, out, {
        type: 'triangle',
        startFreq: freq,
        startTime: t + idx * 0.04,
        duration: 0.62,
        peakGain: 0.095,
        attack: 0.035,
        filterFreq: 1200,
        filterEndFreq: 2400,
      });
    });
    return true;
  }

  /** Crisp modern broadcast timer tick during the 10..1 summit stabilization countdown */
  public playCountdownTick(secondsRemaining: number): boolean {
    if (this.muted) return false;
    this.recordPlayed('countdown_tick');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    const freq = computeCountdownTickFrequency(secondsRemaining);
    const urgent = secondsRemaining <= 3;

    this.playFilteredTone(ctx, out, {
      type: 'sine',
      startFreq: freq,
      startTime: t,
      duration: urgent ? 0.13 : 0.09,
      peakGain: urgent ? 0.16 : 0.11,
      attack: 0.005,
      filterFreq: urgent ? 1800 : 1200,
    });
    if (urgent) {
      this.playTone(ctx, out, {
        type: 'sine',
        startFreq: 98,
        endFreq: 48,
        startTime: t,
        duration: 0.09,
        peakGain: 0.12,
        attack: 0.004,
      });
    }
    return true;
  }

  /** Broadcast-grade championship synth fanfare on completing the 10s summit hold */
  public playVictory(): boolean {
    if (this.muted) return false;
    this.recordPlayed('victory');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    // Warm bass anchor
    this.playTone(ctx, out, {
      type: 'sine',
      startFreq: 73.42, // D2
      startTime: t + 0.28,
      duration: 0.78,
      peakGain: 0.24,
      attack: 0.02,
    });

    const lead = [
      { freq: 293.66, offset: 0.0, dur: 0.16 }, // D4
      { freq: 440.0, offset: 0.12, dur: 0.16 }, // A4
      { freq: 587.33, offset: 0.28, dur: 0.72 }, // D5
    ];
    lead.forEach((n) => {
      this.playFilteredTone(ctx, out, {
        type: 'triangle',
        startFreq: n.freq,
        startTime: t + n.offset,
        duration: n.dur,
        peakGain: 0.14,
        attack: 0.014,
        filterFreq: 2100,
        filterEndFreq: 1100,
      });
    });

    // Lush Dmaj9 victory chord
    [293.66, 369.99, 440.0, 554.37, 659.25].forEach((freq) => {
      this.playFilteredTone(ctx, out, {
        type: 'triangle',
        startFreq: freq,
        startTime: t + 0.28,
        duration: 0.75,
        peakGain: 0.075,
        attack: 0.03,
        filterFreq: 1650,
        filterEndFreq: 900,
      });
    });
    return true;
  }

  /** Clean broadcast transition sting when Hero or Villain scores a round point */
  public playRoundFinish(winner: 'hero' | 'villain' | null): boolean {
    if (this.muted) return false;
    this.recordPlayed('round_finish');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    const notes =
      winner === 'villain'
        ? [293.66, 261.63, 220.0]
        : winner === 'hero'
          ? [293.66, 369.99, 440.0]
          : [293.66, 329.63];
    notes.forEach((freq, idx) => {
      this.playFilteredTone(ctx, out, {
        type: 'triangle',
        startFreq: freq,
        startTime: t + idx * 0.08,
        duration: 0.28,
        peakGain: 0.12,
        attack: 0.012,
        filterFreq: 1450,
        filterEndFreq: 680,
      });
    });
    return true;
  }

  /** Subtle filtered energy pulse (kept for compatibility) */
  public playShieldActivate(): boolean {
    if (this.muted) return false;
    this.recordPlayed('shield_activate');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    [293.66, 440.0, 587.33].forEach((freq, idx) => {
      this.playFilteredTone(ctx, out, {
        type: 'sine',
        startFreq: freq,
        startTime: t + idx * 0.045,
        duration: 0.22,
        peakGain: 0.1,
        attack: 0.01,
        filterFreq: 1600,
      });
    });
    return true;
  }

  /** Subtle muted deflection cue (kept for compatibility) */
  public playShieldBlock(): boolean {
    if (this.muted) return false;
    this.recordPlayed('shield_block');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    this.playFilteredTone(ctx, out, {
      type: 'triangle',
      startFreq: 480,
      endFreq: 240,
      startTime: t,
      duration: 0.14,
      peakGain: 0.12,
      attack: 0.005,
      filterFreq: 1100,
    });
    return true;
  }

  /** Sleek warm ready-cue on match start/restart */
  public playMatchStart(): boolean {
    if (this.muted) return false;
    this.recordPlayed('match_start');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    [220.0, 293.66].forEach((freq, idx) => {
      this.playFilteredTone(ctx, out, {
        type: 'triangle',
        startFreq: freq,
        startTime: t + idx * 0.08,
        duration: 0.22,
        peakGain: 0.11,
        attack: 0.012,
        filterFreq: 1300,
        filterEndFreq: 600,
      });
    });
    return true;
  }
}

export const towerAudio = new TowerAudioController();
