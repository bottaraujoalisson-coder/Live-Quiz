/**
 * Procedural Web Audio API Sound Engine for Torre Espiral 3D.
 * Zero external audio assets required — crisp, low-latency synthesized SFX for:
 * - Walking footsteps (stride-synchronized with subtle organic pitch variation)
 * - Jump takeoff & cushioned platform landing
 * - Climbing onto a newly discovered platform (pentatonic chime)
 * - Falling/slipping off a platform edge
 * - Hero gift boost & Villain gift push interactions
 * - Reaching final platform #1,000, 10-second summit countdown ticks, and Victory fanfare
 * - Round completion & match start cues
 */

const AUDIO_MUTE_STORAGE_KEY = 'tiktok_live_tower_audio_muted_v1';

// Standardized warm C-major harmonic reference frequencies for consistent, pleasant platform chimes
export const STANDARD_PLATFORM_FUNDAMENTAL_HZ = 523.25; // C5
export const STANDARD_PLATFORM_FIFTH_HZ = 783.99; // G5 (perfect fifth harmonic)
export const STANDARD_PLATFORM_OCTAVE_HZ = 1046.5; // C6 (gentle upper harmonic shimmer)

export function computeStepClimbFrequency(_stepNumber: number, baseHz = STANDARD_PLATFORM_FUNDAMENTAL_HZ): number {
  return Math.round(baseHz * 100) / 100;
}

export function computeFootstepPitch(stepIndex: number): number {
  // Standardized, barely-perceptible warm alternating harmonic balance (no jarring pitch jumps)
  const safeIdx = Math.abs(Math.floor(stepIndex));
  return safeIdx % 2 === 0 ? 0.99 : 1.01;
}

export function computeCountdownTickFrequency(secondsRemaining: number): number {
  const safeSec = Math.max(1, Math.min(10, Math.round(secondsRemaining)));
  // Escalate pitch on final 3 seconds (3 -> 2 -> 1) for crisp tension
  if (safeSec <= 1) return 1046.5; // C6
  if (safeSec === 2) return 932.3; // A#5
  if (safeSec === 3) return 830.6; // G#5
  return 622.2; // D#5 gentle tick for 10..4
}

export function shouldTriggerFootstep(
  nowMs: number,
  lastFootstepMs: number,
  minIntervalMs = 210,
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

// Upbeat 4-bar (32 eighth-note steps @ 128 BPM) cheerful arcade-adventure soundtrack in C Major
export const BGM_TEMPO_BPM = 128;
export const BGM_STEP_SEC = 60 / BGM_TEMPO_BPM / 2; // 0.234375s per eighth-note step

// Bright bouncy marimba/kalimba melody (0 = rest)
const BGM_MELODY_HZ: readonly number[] = [
  523.25, 0, 659.25, 783.99, 0, 659.25, 880.0, 783.99, // Bar 1 (C major)
  783.99, 0, 659.25, 587.33, 523.25, 0, 587.33, 659.25, // Bar 2 (G / C bounce)
  880.0, 0, 783.99, 659.25, 523.25, 0, 659.25, 783.99, // Bar 3 (Am -> F lift)
  698.46, 783.99, 880.0, 0, 783.99, 659.25, 587.33, 0, // Bar 4 (F -> G turnaround)
];

// Playful warm walking bassline (one octave below)
const BGM_BASS_HZ: readonly number[] = [
  130.81, 0, 196.0, 0, 130.81, 0, 164.81, 196.0, // C - G - C - E - G
  196.0, 0, 146.83, 0, 196.0, 0, 164.81, 146.83, // G - D - G - E - D
  220.0, 0, 164.81, 0, 174.61, 0, 130.81, 174.61, // Am - E - F - C - F
  174.61, 0, 196.0, 0, 196.0, 146.83, 196.0, 0, // F - G - G - D - G
];

// Soft harmonic sparkle chord accents on bar downbeats
const BGM_CHORDS_HZ: Readonly<Record<number, readonly number[]>> = {
  0: [523.25, 659.25, 783.99], // C major
  8: [392.0, 493.88, 587.33], // G major
  16: [440.0, 523.25, 659.25], // A minor
  20: [349.23, 440.0, 523.25], // F major
  24: [349.23, 440.0, 523.25], // F major
  28: [392.0, 493.88, 587.33], // G major
};

export class TowerAudioController {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted: boolean;
  private masterVolume = 0.55;
  private bgmVolume = 0.24;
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
        0.02,
      );
    }
    if (this.bgmGain && this.ctx) {
      this.bgmGain.gain.setTargetAtTime(
        this.muted || !this.bgmDesired ? 0 : this.bgmVolume,
        this.ctx.currentTime,
        0.04,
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

  /** Starts the cheerful, catchy looping background music for Torre Espiral 3D */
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
        this.bgmGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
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
    if (!this.ctx || !this.bgmGain) return;
    if (this.ctx.state !== 'running') return;

    this.bgmGain.gain.setTargetAtTime(this.bgmVolume, this.ctx.currentTime, 0.06);

    if (this.bgmTimerId !== null) return;
    this.bgmNextNoteTime = this.ctx.currentTime + 0.05;
    this.scheduleBgmLookahead();
    this.bgmTimerId = setInterval(() => {
      this.scheduleBgmLookahead();
    }, 75);
  }

  private scheduleBgmLookahead(): void {
    if (!this.bgmDesired || this.muted || !this.ctx || !this.bgmGain) {
      this.clearBgmTimer();
      return;
    }
    if (this.ctx.state !== 'running') return;

    const lookaheadSec = 0.2;
    const now = this.ctx.currentTime;
    if (this.bgmNextNoteTime < now - 0.5) {
      // Catch up cleanly after tab backgrounding without bursting stacked notes
      this.bgmNextNoteTime = now + 0.04;
    }

    while (this.bgmNextNoteTime < now + lookaheadSec) {
      this.scheduleBgmStep(this.ctx, this.bgmGain, this.bgmStepIndex, this.bgmNextNoteTime);
      this.bgmNextNoteTime += BGM_STEP_SEC;
      this.bgmStepIndex = (this.bgmStepIndex + 1) % BGM_MELODY_HZ.length;
    }
  }

  private scheduleBgmStep(
    ctx: AudioContext,
    out: GainNode,
    stepIdx: number,
    time: number,
  ): void {
    const melodyHz = BGM_MELODY_HZ[stepIdx] ?? 0;
    const bassHz = BGM_BASS_HZ[stepIdx] ?? 0;
    const chord = BGM_CHORDS_HZ[stepIdx];

    // 1. Bright bouncy marimba-style arcade lead
    if (melodyHz > 0) {
      this.playTone(ctx, out, {
        type: 'triangle',
        startFreq: melodyHz,
        startTime: time,
        duration: BGM_STEP_SEC * 0.85,
        peakGain: 0.28,
        attack: 0.008,
      });
      this.playTone(ctx, out, {
        type: 'sine',
        startFreq: melodyHz * 2,
        startTime: time,
        duration: BGM_STEP_SEC * 0.5,
        peakGain: 0.075,
        attack: 0.006,
      });
    }

    // 2. Warm playful walking bass
    if (bassHz > 0) {
      this.playTone(ctx, out, {
        type: 'sine',
        startFreq: bassHz,
        startTime: time,
        duration: BGM_STEP_SEC * 1.15,
        peakGain: 0.34,
        attack: 0.01,
      });
    }

    // 3. Gentle sunny chord pad on bar accents
    if (chord) {
      for (const freq of chord) {
        this.playTone(ctx, out, {
          type: 'sine',
          startFreq: freq,
          startTime: time,
          duration: BGM_STEP_SEC * 2.4,
          peakGain: 0.065,
          attack: 0.025,
        });
      }
    }

    // 4. Light energetic rhythm pulse (soft kick on 0, 4, 8... + crispy shaker on offbeats)
    if (stepIdx % 4 === 0) {
      this.playTone(ctx, out, {
        type: 'sine',
        startFreq: 138,
        endFreq: 54,
        startTime: time,
        duration: 0.085,
        peakGain: 0.22,
        attack: 0.004,
      });
    } else if (stepIdx % 2 === 1) {
      this.playFilteredNoise(ctx, out, {
        startTime: time,
        duration: 0.032,
        filterType: 'highpass',
        freq: 5200,
        peakGain: 0.055,
      });
    }
  }

  /**
   * Lazily initializes & resumes Web Audio Context safely on first user gesture.
   * Never throws in headless / SSR / Node environments.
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
        this.masterGain.connect(this.ctx.destination);
        this.bgmGain = this.ctx.createGain();
        this.bgmGain.gain.value = this.muted || !this.bgmDesired ? 0 : this.bgmVolume;
        this.bgmGain.connect(this.masterGain);
        this.noiseBuffer = this.createWhiteNoiseBuffer(this.ctx, 0.35);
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

  private ensureReadyContext(): { ctx: AudioContext; out: GainNode } | null {
    if (this.muted) return null;
    if (!this.ctx) {
      this.unlock();
    }
    if (!this.ctx || !this.masterGain) return null;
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
    return { ctx: this.ctx, out: this.masterGain };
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
    out: GainNode,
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
    osc.frequency.setValueAtTime(Math.max(30, opts.startFreq), opts.startTime);
    if (typeof opts.endFreq === 'number') {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(30, opts.endFreq),
        opts.startTime + opts.duration,
      );
    }

    const attack = Math.min(opts.attack ?? 0.008, opts.duration * 0.4);
    gain.gain.setValueAtTime(0.0001, opts.startTime);
    gain.gain.linearRampToValueAtTime(opts.peakGain, opts.startTime + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, opts.startTime + opts.duration);

    osc.connect(gain);
    gain.connect(out);
    osc.start(opts.startTime);
    osc.stop(opts.startTime + opts.duration + 0.015);
  }

  private playFilteredNoise(
    ctx: AudioContext,
    out: GainNode,
    opts: {
      startTime: number;
      duration: number;
      filterType: BiquadFilterType;
      freq: number;
      endFreq?: number;
      q?: number;
      peakGain: number;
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
    gain.gain.setValueAtTime(0.0001, opts.startTime);
    gain.gain.linearRampToValueAtTime(opts.peakGain, opts.startTime + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, opts.startTime + opts.duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.start(opts.startTime);
    src.stop(opts.startTime + opts.duration + 0.015);
  }

  /** Soft, standardized warm harmonic wood-marimba footstep tap */
  public playFootstep(nowMs = performance.now()): boolean {
    if (this.muted) return false;
    if (!shouldTriggerFootstep(nowMs, this.lastFootstepMs, 210)) return false;
    this.lastFootstepMs = nowMs;
    const pitch = computeFootstepPitch(this.footstepCounter++);
    this.recordPlayed('footstep');

    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    // Warm standardized marimba fundamental (C4) + soft fifth overtone (G4) — zero harsh noise
    this.playTone(ctx, out, {
      type: 'sine',
      startFreq: 261.63 * pitch,
      endFreq: 246.94 * pitch,
      startTime: t,
      duration: 0.065,
      peakGain: 0.095,
      attack: 0.006,
    });
    this.playTone(ctx, out, {
      type: 'triangle',
      startFreq: 392.0 * pitch,
      startTime: t,
      duration: 0.045,
      peakGain: 0.035,
      attack: 0.005,
    });
    return true;
  }

  /** Energetic upward jump swoosh + spring harmonic (with acrobatic dual-chime when performing a mortal) */
  public playJump(isSomersault = false): boolean {
    if (this.muted) return false;
    this.recordPlayed('jump');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    this.playTone(ctx, out, {
      type: 'sine',
      startFreq: isSomersault ? 261.63 : 210,
      endFreq: isSomersault ? 659.25 : 540,
      startTime: t,
      duration: 0.14,
      peakGain: 0.2,
      attack: 0.008,
    });
    this.playTone(ctx, out, {
      type: 'triangle',
      startFreq: isSomersault ? 392.0 : 320,
      endFreq: isSomersault ? 880.0 : 760,
      startTime: t + 0.015,
      duration: 0.12,
      peakGain: 0.09,
      attack: 0.006,
    });
    if (isSomersault) {
      this.playTone(ctx, out, {
        type: 'sine',
        startFreq: 783.99,
        endFreq: 1046.5,
        startTime: t + 0.08,
        duration: 0.11,
        peakGain: 0.075,
        attack: 0.006,
      });
    }
    this.playFilteredNoise(ctx, out, {
      startTime: t,
      duration: 0.1,
      filterType: 'highpass',
      freq: 900,
      endFreq: 2600,
      peakGain: 0.045,
    });
    return true;
  }

  /** Standardized warm harmonic chime when stepping/landing on any platform */
  public playLand(stepNumber?: number, isNewStep = false): boolean {
    if (this.muted) return false;
    this.recordPlayed(isNewStep ? 'step_climb' : 'land');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    const rootHz = computeStepClimbFrequency(stepNumber ?? 1, STANDARD_PLATFORM_FUNDAMENTAL_HZ);

    // Warm cushioned bass body (C4) for subtle tactile grounding without harsh thump or noise
    this.playTone(ctx, out, {
      type: 'sine',
      startFreq: 261.63,
      endFreq: 246.94,
      startTime: t,
      duration: 0.11,
      peakGain: 0.12,
      attack: 0.008,
    });

    // Standardized pure harmonic marimba/bell fundamental (C5)
    this.playTone(ctx, out, {
      type: 'sine',
      startFreq: rootHz,
      startTime: t + 0.004,
      duration: 0.2,
      peakGain: 0.16,
      attack: 0.01,
    });

    // Consonant perfect fifth harmonic (G5) for rich, uniform musical warmth
    this.playTone(ctx, out, {
      type: 'triangle',
      startFreq: STANDARD_PLATFORM_FIFTH_HZ,
      startTime: t + 0.012,
      duration: 0.19,
      peakGain: 0.085,
      attack: 0.012,
    });

    // Gentle octave shimmer (C6) when coloring a newly stepped-on platform
    if (isNewStep) {
      this.playTone(ctx, out, {
        type: 'sine',
        startFreq: STANDARD_PLATFORM_OCTAVE_HZ,
        startTime: t + 0.02,
        duration: 0.22,
        peakGain: 0.06,
        attack: 0.014,
      });
    }
    return true;
  }

  /** Subtle falling / slipping wind cue when stepping off a platform edge */
  public playFallSlip(): boolean {
    if (this.muted) return false;
    this.recordPlayed('fall_slip');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    this.playTone(ctx, out, {
      type: 'sine',
      startFreq: 380,
      endFreq: 140,
      startTime: t,
      duration: 0.22,
      peakGain: 0.16,
      attack: 0.01,
    });
    this.playFilteredNoise(ctx, out, {
      startTime: t,
      duration: 0.2,
      filterType: 'bandpass',
      freq: 900,
      endFreq: 320,
      q: 1.2,
      peakGain: 0.07,
    });
    return true;
  }

  /** Uplifting crystalline arpeggio + upward boost when a Hero gift arrives */
  public playHeroGift(stepDelta = 1): boolean {
    if (this.muted) return false;
    this.recordPlayed('gift_hero');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    const notes = stepDelta >= 10 ? [523.25, 659.25, 783.99, 1046.5] : [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      this.playTone(ctx, out, {
        type: 'triangle',
        startFreq: freq,
        startTime: t + idx * 0.055,
        duration: 0.22,
        peakGain: 0.18,
        attack: 0.008,
      });
    });

    // Subtle upward jet whoosh
    this.playFilteredNoise(ctx, out, {
      startTime: t,
      duration: 0.24,
      filterType: 'bandpass',
      freq: 600,
      endFreq: 2400,
      q: 1.5,
      peakGain: 0.08,
    });
    return true;
  }

  /** Dramatic downward push synth + impact thud when a Villain gift arrives */
  public playVillainGift(stepDelta = 1): boolean {
    if (this.muted) return false;
    this.recordPlayed('gift_villain');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    const heavy = stepDelta >= 10;
    this.playTone(ctx, out, {
      type: 'sawtooth',
      startFreq: heavy ? 310 : 280,
      endFreq: heavy ? 78 : 98,
      startTime: t,
      duration: heavy ? 0.34 : 0.26,
      peakGain: 0.15,
      attack: 0.01,
    });
    this.playTone(ctx, out, {
      type: 'sine',
      startFreq: 130,
      endFreq: 54,
      startTime: t,
      duration: 0.22,
      peakGain: 0.26,
      attack: 0.005,
    });
    this.playFilteredNoise(ctx, out, {
      startTime: t,
      duration: 0.22,
      filterType: 'lowpass',
      freq: 1200,
      endFreq: 220,
      peakGain: 0.11,
    });
    return true;
  }

  /** Shimmering golden chord upon reaching final platform #1,000 */
  public playSummitReach(): boolean {
    if (this.muted) return false;
    this.recordPlayed('summit_reach');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    const chord = [523.25, 659.25, 783.99, 987.77, 1046.5];
    chord.forEach((freq, idx) => {
      this.playTone(ctx, out, {
        type: 'sine',
        startFreq: freq,
        startTime: t + idx * 0.05,
        duration: 0.45,
        peakGain: 0.15,
        attack: 0.012,
      });
    });
    return true;
  }

  /** Crisp 10..1 summit stabilization countdown tick */
  public playCountdownTick(secondsRemaining: number): boolean {
    if (this.muted) return false;
    this.recordPlayed('countdown_tick');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    const freq = computeCountdownTickFrequency(secondsRemaining);
    const urgent = secondsRemaining <= 3;
    this.playTone(ctx, out, {
      type: urgent ? 'triangle' : 'sine',
      startFreq: freq,
      startTime: t,
      duration: urgent ? 0.16 : 0.11,
      peakGain: urgent ? 0.24 : 0.16,
      attack: 0.005,
    });
    if (urgent) {
      this.playTone(ctx, out, {
        type: 'sine',
        startFreq: freq * 0.5,
        startTime: t,
        duration: 0.12,
        peakGain: 0.12,
        attack: 0.005,
      });
    }
    return true;
  }

  /** Triumphant victory fanfare when completing the 10s summit hold */
  public playVictory(): boolean {
    if (this.muted) return false;
    this.recordPlayed('victory');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    const melody = [
      { freq: 523.25, offset: 0.0, dur: 0.16 },
      { freq: 659.25, offset: 0.11, dur: 0.16 },
      { freq: 783.99, offset: 0.22, dur: 0.18 },
      { freq: 1046.5, offset: 0.35, dur: 0.65 },
    ];
    melody.forEach((n) => {
      this.playTone(ctx, out, {
        type: 'triangle',
        startFreq: n.freq,
        startTime: t + n.offset,
        duration: n.dur,
        peakGain: 0.22,
        attack: 0.01,
      });
    });
    // Warm supporting chord on final note
    [523.25, 659.25, 783.99].forEach((freq) => {
      this.playTone(ctx, out, {
        type: 'sine',
        startFreq: freq,
        startTime: t + 0.35,
        duration: 0.62,
        peakGain: 0.12,
        attack: 0.02,
      });
    });
    return true;
  }

  /** Crisp round-finish fanfare when Hero or Villain scores a round point */
  public playRoundFinish(winner: 'hero' | 'villain' | null): boolean {
    if (this.muted) return false;
    this.recordPlayed('round_finish');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    const notes =
      winner === 'villain'
        ? [392.0, 349.23, 293.66]
        : winner === 'hero'
          ? [440.0, 554.37, 659.25]
          : [440.0, 493.88];
    notes.forEach((freq, idx) => {
      this.playTone(ctx, out, {
        type: 'triangle',
        startFreq: freq,
        startTime: t + idx * 0.09,
        duration: 0.26,
        peakGain: 0.18,
        attack: 0.008,
      });
    });
    return true;
  }

  /** Crystalline energy barrier chime when a new follower activates the 5-second Villain shield */
  public playShieldActivate(): boolean {
    if (this.muted) return false;
    this.recordPlayed('shield_activate');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    [587.33, 880.0, 1174.66].forEach((freq, idx) => {
      this.playTone(ctx, out, {
        type: 'sine',
        startFreq: freq,
        endFreq: freq * 1.03,
        startTime: t + idx * 0.045,
        duration: 0.24,
        peakGain: 0.16,
        attack: 0.008,
      });
    });
    return true;
  }

  /** Crisp energy-barrier deflection sound when the follower shield blocks a Villain gift */
  public playShieldBlock(): boolean {
    if (this.muted) return false;
    this.recordPlayed('shield_block');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    this.playTone(ctx, out, {
      type: 'triangle',
      startFreq: 980,
      endFreq: 520,
      startTime: t,
      duration: 0.14,
      peakGain: 0.2,
      attack: 0.004,
    });
    this.playTone(ctx, out, {
      type: 'sine',
      startFreq: 1480,
      endFreq: 1120,
      startTime: t + 0.02,
      duration: 0.18,
      peakGain: 0.14,
      attack: 0.004,
    });
    this.playFilteredNoise(ctx, out, {
      startTime: t,
      duration: 0.1,
      filterType: 'bandpass',
      freq: 2200,
      endFreq: 900,
      q: 2.0,
      peakGain: 0.09,
    });
    return true;
  }

  /** Clean subtle cue on match restart */
  public playMatchStart(): boolean {
    if (this.muted) return false;
    this.recordPlayed('match_start');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    [392.0, 523.25].forEach((freq, idx) => {
      this.playTone(ctx, out, {
        type: 'sine',
        startFreq: freq,
        startTime: t + idx * 0.075,
        duration: 0.18,
        peakGain: 0.15,
        attack: 0.008,
      });
    });
    return true;
  }
}

export const towerAudio = new TowerAudioController();
