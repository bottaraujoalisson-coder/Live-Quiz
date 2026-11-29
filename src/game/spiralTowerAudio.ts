/**
 * Procedural Web Audio API Sound Engine for Torre Espiral 3D.
 * Clean, studio-polished competitive game audio designed for long TikTok Live sessions:
 * - Transparent studio master chain (32 Hz HPF + gentle 6.5 kHz high-shelf + dynamics compressor)
 * - Algorithmic stereo velvet reverb send (0.55s procedural IR — zero external files, lush spatial polish)
 * - Harmonically pure, zero-dissonance 98 BPM Am9 -> Fmaj7 -> Cmaj7 -> G6 electric-piano ambient groove
 * - Independent BGM mute control so streamers using external music can keep only crisp game SFX
 * - Buoyant modern jump & somersault cues, whisper-soft footsteps, pentatonic kalimba step pings
 * - Exciting major-9 shimmer power-surge (Hero gifts) & clean cinematic sub-drop (Villain gifts)
 */

const AUDIO_MUTE_STORAGE_KEY = 'tiktok_live_tower_audio_muted_v1';
const BGM_MUTE_STORAGE_KEY = 'tiktok_live_tower_bgm_muted_v1';

// Standardized warm harmonic reference frequencies (exported for pure helper contracts)
export const STANDARD_PLATFORM_FUNDAMENTAL_HZ = 523.25; // C5
export const STANDARD_PLATFORM_FIFTH_HZ = 783.99; // G5
export const STANDARD_PLATFORM_OCTAVE_HZ = 1046.5; // C6

// Consonant C-major / A-minor pentatonic scale for subtle new-step kalimba pings
const STEP_PENTATONIC_HZ: readonly number[] = [
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
  880.0, // A5
];

export function computeStepClimbFrequency(_stepNumber: number, baseHz = STANDARD_PLATFORM_FUNDAMENTAL_HZ): number {
  return Math.round(baseHz * 100) / 100;
}

export function computeFootstepPitch(stepIndex: number): number {
  const safeIdx = Math.abs(Math.floor(stepIndex));
  return safeIdx % 2 === 0 ? 0.985 : 1.015;
}

export function computeCountdownTickFrequency(secondsRemaining: number): number {
  const safeSec = Math.max(1, Math.min(10, Math.round(secondsRemaining)));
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

function readStoredFlag(key: string): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function writeStoredFlag(key: string, value: boolean): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, value ? '1' : '0');
  } catch {
    // Ignore storage quota or private mode restrictions
  }
}

// Clean, soothing 8-bar (64 eighth-note steps @ 98 BPM) Am9 -> Fmaj7 -> Cmaj7 -> G6 groove
// Every bass, chord, and Rhodes bell note belongs strictly to C major / A natural minor (zero dissonances!)
export const BGM_TEMPO_BPM = 98;
export const BGM_STEP_SEC = 60 / BGM_TEMPO_BPM / 2; // ~0.3061s per eighth-note step

// Clean warm sub-bass roots (A1 -> F1 -> C2 -> G1, gentle rhythmic breathing)
const BGM_BASS_HZ: readonly number[] = [
  // Bars 1-2: Am9 (A1 = 55 Hz, E2 = 82.41 Hz)
  55.0, 0, 0, 0, 0, 0, 55.0, 0,
  55.0, 0, 0, 0, 82.41, 0, 0, 0,
  // Bars 3-4: Fmaj7 (F2 = 87.31 Hz, C2 = 65.41 Hz)
  87.31, 0, 0, 0, 0, 0, 87.31, 0,
  87.31, 0, 0, 0, 65.41, 0, 0, 0,
  // Bars 5-6: Cmaj7 (C2 = 65.41 Hz, G2 = 98.0 Hz)
  65.41, 0, 0, 0, 0, 0, 65.41, 0,
  65.41, 0, 0, 0, 98.0, 0, 0, 0,
  // Bars 7-8: G6 (G1 = 49.0 Hz -> G2 = 98.0 Hz, D2 = 73.42 Hz)
  98.0, 0, 0, 0, 0, 0, 98.0, 0,
  73.42, 0, 0, 0, 98.0, 0, 0, 0,
];

// Soft electric-piano Rhodes bell accents — strictly chord tones (zero semitone clashes!)
const BGM_RHODES_HZ: readonly number[] = [
  // Bars 1-2 (Am9: E4, G4, A4, B4, C5)
  329.63, 0, 0, 0, 392.0, 0, 0, 0,
  0, 0, 440.0, 0, 0, 0, 392.0, 0,
  // Bars 3-4 (Fmaj7: C4, E4, F4, A4)
  349.23, 0, 0, 0, 329.63, 0, 0, 0,
  0, 0, 440.0, 0, 0, 0, 0, 0,
  // Bars 5-6 (Cmaj7: E4, G4, C5, D5)
  392.0, 0, 0, 0, 523.25, 0, 0, 0,
  0, 0, 440.0, 0, 392.0, 0, 0, 0,
  // Bars 7-8 (G6: D4, E4, G4, B4)
  392.0, 0, 0, 0, 329.63, 0, 0, 0,
  293.66, 0, 0, 0, 0, 0, 0, 0,
];

// Lush, consonant electric-piano chord pads triggered softly every 2 bars (pure chord tones)
const BGM_PADS_HZ: Readonly<Record<number, readonly number[]>> = {
  0: [220.0, 261.63, 329.63, 392.0], // Am7 (A3, C4, E4, G4)
  16: [174.61, 220.0, 261.63, 329.63], // Fmaj7 (F3, A3, C4, E4)
  32: [196.0, 261.63, 329.63, 392.0], // Cmaj/G (G3, C4, E4, G4)
  48: [196.0, 246.94, 293.66, 329.63], // G6 (G3, B3, D4, E4)
};

export class TowerAudioController {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxDryBus: AudioNode | null = null;
  private reverbSend: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted: boolean;
  private bgmMuted: boolean;
  private masterVolume = 0.5;
  private bgmVolume = 0.13;
  private bgmDesired = false;
  private bgmTimerId: ReturnType<typeof setInterval> | null = null;
  private bgmStepIndex = 0;
  private bgmNextNoteTime = 0;
  private lastFootstepMs = 0;
  private footstepCounter = 0;
  private lastEventCount = 0;
  private lastSoundPlayed: TowerSoundEventName | null = null;

  constructor(initialMuted?: boolean) {
    this.muted = typeof initialMuted === 'boolean' ? initialMuted : readStoredFlag(AUDIO_MUTE_STORAGE_KEY);
    this.bgmMuted = readStoredFlag(BGM_MUTE_STORAGE_KEY);
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public isBgmMuted(): boolean {
    return this.bgmMuted;
  }

  public getLastSoundPlayed(): TowerSoundEventName | null {
    return this.lastSoundPlayed;
  }

  public getPlayedCount(): number {
    return this.lastEventCount;
  }

  public setMuted(nextMuted: boolean): void {
    this.muted = Boolean(nextMuted);
    writeStoredFlag(AUDIO_MUTE_STORAGE_KEY, this.muted);
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.masterVolume,
        this.ctx.currentTime,
        0.025,
      );
    }
    this.syncBgmOutput();
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public setBgmMuted(nextBgmMuted: boolean): void {
    this.bgmMuted = Boolean(nextBgmMuted);
    writeStoredFlag(BGM_MUTE_STORAGE_KEY, this.bgmMuted);
    this.syncBgmOutput();
  }

  public toggleBgmMute(): boolean {
    this.setBgmMuted(!this.bgmMuted);
    return this.bgmMuted;
  }

  private syncBgmOutput(): void {
    const shouldPlay = this.bgmDesired && !this.muted && !this.bgmMuted;
    if (this.bgmGain && this.ctx) {
      this.bgmGain.gain.setTargetAtTime(shouldPlay ? this.bgmVolume : 0, this.ctx.currentTime, 0.06);
    }
    if (!shouldPlay) {
      this.clearBgmTimer();
    } else if (this.ctx && this.ctx.state === 'running') {
      this.ensureBgmSchedulerRunning();
    }
  }

  /** Starts the subtle, consonant ambient background groove for Torre Espiral 3D */
  public startBgm(): boolean {
    this.bgmDesired = true;
    if (this.muted || this.bgmMuted) return false;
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
    return this.bgmDesired && !this.muted && !this.bgmMuted;
  }

  private clearBgmTimer(): void {
    if (this.bgmTimerId !== null) {
      clearInterval(this.bgmTimerId);
      this.bgmTimerId = null;
    }
  }

  private ensureBgmSchedulerRunning(): void {
    if (!this.bgmDesired || this.muted || this.bgmMuted) return;
    if (!this.ctx || !this.bgmGain) return;
    if (this.ctx.state !== 'running') return;

    this.bgmGain.gain.setTargetAtTime(this.bgmVolume, this.ctx.currentTime, 0.1);

    if (this.bgmTimerId !== null) return;
    this.bgmNextNoteTime = this.ctx.currentTime + 0.06;
    this.scheduleBgmLookahead();
    this.bgmTimerId = setInterval(() => {
      this.scheduleBgmLookahead();
    }, 90);
  }

  private scheduleBgmLookahead(): void {
    if (!this.bgmDesired || this.muted || this.bgmMuted || !this.ctx || !this.bgmGain) {
      this.clearBgmTimer();
      return;
    }
    if (typeof document !== 'undefined' && document.hidden) return;
    if (this.ctx.state !== 'running') return;

    const lookaheadSec = 0.24;
    const now = this.ctx.currentTime;
    // Recover cleanly after tab backgrounding without firing stacked bursts
    if (this.bgmNextNoteTime < now - 0.15) {
      this.bgmNextNoteTime = now + 0.05;
    }

    let scheduledThisTick = 0;
    while (this.bgmNextNoteTime < now + lookaheadSec && scheduledThisTick < 2) {
      this.scheduleBgmStep(this.ctx, this.bgmGain, this.bgmStepIndex, this.bgmNextNoteTime);
      this.bgmNextNoteTime += BGM_STEP_SEC;
      this.bgmStepIndex = (this.bgmStepIndex + 1) % BGM_BASS_HZ.length;
      scheduledThisTick += 1;
    }
  }

  private scheduleBgmStep(
    ctx: AudioContext,
    out: AudioNode,
    stepIdx: number,
    time: number,
  ): void {
    const bassHz = BGM_BASS_HZ[stepIdx] ?? 0;
    const rhodesHz = BGM_RHODES_HZ[stepIdx] ?? 0;
    const padChord = BGM_PADS_HZ[stepIdx];

    // 1. Soft warm Rhodes electric-piano chord pad every 2 bars (pure sine voices, zero mud)
    if (padChord) {
      const chordDur = BGM_STEP_SEC * 13.5;
      for (let i = 0; i < padChord.length; i++) {
        const freq = padChord[i];
        this.playCleanVoice(ctx, out, {
          type: 'sine',
          startFreq: freq,
          startTime: time + i * 0.018,
          duration: chordDur,
          peakGain: 0.052,
          attack: 0.22,
          reverbWet: 0.35,
        });
      }
    }

    // 2. Clean, warm pure-sine sub-bass (zero harsh overtones)
    if (bassHz > 0) {
      this.playCleanVoice(ctx, out, {
        type: 'sine',
        startFreq: bassHz,
        startTime: time,
        duration: BGM_STEP_SEC * 3.2,
        peakGain: 0.26,
        attack: 0.02,
      });
    }

    // 3. Delicate glassy electric-piano bell tone (fundamental sine + soft 2nd harmonic shimmer)
    if (rhodesHz > 0) {
      this.playElectricPianoNote(ctx, out, rhodesHz, time, BGM_STEP_SEC * 2.4, 0.085, 0.42);
    }

    // 4. Minimalist, silky modern groove pulse (soft warm kick + gentle airy shaker — zero harsh snare)
    const barPos = stepIdx % 8;
    if (barPos === 0 || barPos === 6) {
      this.playCleanVoice(ctx, out, {
        type: 'sine',
        startFreq: 92,
        endFreq: 42,
        startTime: time,
        duration: 0.11,
        peakGain: barPos === 0 ? 0.19 : 0.11,
        attack: 0.005,
      });
    }
    if (barPos === 2 || barPos === 4 || barPos === 7) {
      this.playFilteredNoise(ctx, out, {
        startTime: time,
        duration: 0.026,
        filterType: 'highpass',
        freq: 6200,
        peakGain: barPos === 4 ? 0.016 : 0.01,
        attack: 0.004,
      });
    }
  }

  /**
   * Builds a lush 0.55s stereo procedural impulse response for the ConvolverNode reverb send.
   */
  private createVelvetReverbBuffer(ctx: AudioContext): AudioBuffer {
    const durationSec = 0.28;
    const length = Math.max(1, Math.floor(ctx.sampleRate * durationSec));
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < length; i++) {
        const t = i / length;
        // Smooth exponential decay with gentle early fade-in so reverb never clicks
        const env = Math.min(1, i / (ctx.sampleRate * 0.012)) * Math.pow(1 - t, 2.8);
        const white = Math.random() * 2 - 1;
        // One-pole smoothing inside IR for warm studio plate character
        lp = lp * 0.62 + white * 0.38;
        data[i] = lp * env;
      }
    }
    return buffer;
  }

  /**
   * Lazily initializes & resumes Web Audio Context safely on first user gesture.
   * Builds a transparent studio chain (HPF + gentle high-shelf + reverb send + compressor).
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

        // Remove sub-32Hz DC rumble so speakers stay punchy and clean
        const hpf = this.ctx.createBiquadFilter();
        hpf.type = 'highpass';
        hpf.frequency.value = 32;
        hpf.Q.value = 0.7;

        // Gentle studio air polish instead of a muffled brickwall low-pass
        const highShelf = this.ctx.createBiquadFilter();
        highShelf.type = 'highshelf';
        highShelf.frequency.value = 6500;
        highShelf.gain.value = -2.5;

        const compressor = this.ctx.createDynamicsCompressor();
        compressor.threshold.value = -14;
        compressor.knee.value = 18;
        compressor.ratio.value = 3.2;
        compressor.attack.value = 0.006;
        compressor.release.value = 0.14;

        hpf.connect(highShelf);
        highShelf.connect(compressor);
        compressor.connect(this.masterGain);
        this.masterGain.connect(this.ctx.destination);
        this.sfxDryBus = hpf;

        // Procedural stereo velvet reverb send
        if (typeof this.ctx.createConvolver === 'function') {
          const convolver = this.ctx.createConvolver();
          convolver.buffer = this.createVelvetReverbBuffer(this.ctx);
          this.reverbSend = this.ctx.createGain();
          this.reverbSend.gain.value = 0.28;
          this.reverbSend.connect(convolver);
          convolver.connect(hpf);
        }

        this.bgmGain = this.ctx.createGain();
        this.bgmGain.gain.value = this.muted || this.bgmMuted || !this.bgmDesired ? 0 : this.bgmVolume;
        this.bgmGain.connect(hpf);

        this.noiseBuffer = this.createWhiteNoiseBuffer(this.ctx, 0.45);
      }
      if (this.ctx.state === 'suspended') {
        void this.ctx
          .resume()
          .then(() => {
            if (this.bgmDesired && !this.muted && !this.bgmMuted) {
              this.ensureBgmSchedulerRunning();
            }
          })
          .catch(() => {});
      } else if (this.ctx.state === 'running' && this.bgmDesired && !this.muted && !this.bgmMuted) {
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
    if (!this.ctx || !this.sfxDryBus) return null;
    if (this.ctx.state === 'suspended') {
      void this.ctx
        .resume()
        .then(() => {
          if (this.bgmDesired && !this.muted && !this.bgmMuted) {
            this.ensureBgmSchedulerRunning();
          }
        })
        .catch(() => {});
    }
    if (this.ctx.state !== 'running') return null;
    return { ctx: this.ctx, out: this.sfxDryBus };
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

  private playCleanVoice(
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
      filterFreq?: number;
      filterEndFreq?: number;
      reverbWet?: number;
    },
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    let filter: BiquadFilterNode | null = null;
    let wetGain: GainNode | null = null;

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

    if (typeof opts.filterFreq === 'number') {
      filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.max(60, opts.filterFreq), opts.startTime);
      if (typeof opts.filterEndFreq === 'number') {
        filter.frequency.exponentialRampToValueAtTime(
          Math.max(60, opts.filterEndFreq),
          opts.startTime + opts.duration,
        );
      }
      filter.Q.value = 0.7;
      osc.connect(filter);
      filter.connect(gain);
    } else {
      osc.connect(gain);
    }

    gain.connect(out);

    if (this.reverbSend && opts.reverbWet && opts.reverbWet > 0) {
      wetGain = ctx.createGain();
      wetGain.gain.value = opts.reverbWet;
      gain.connect(wetGain);
      wetGain.connect(this.reverbSend);
    }

    osc.onended = () => {
      try {
        osc.disconnect();
        filter?.disconnect();
        gain.disconnect();
        wetGain?.disconnect();
      } catch {
        // Already disconnected
      }
    };

    osc.start(opts.startTime);
    osc.stop(opts.startTime + opts.duration + 0.025);
  }

  /** Warm electric-piano / glassy bell timbre (sine fundamental + gentle decaying 2nd harmonic) */
  private playElectricPianoNote(
    ctx: AudioContext,
    out: AudioNode,
    freq: number,
    startTime: number,
    duration: number,
    peakGain: number,
    reverbWet = 0.35,
  ): void {
    this.playCleanVoice(ctx, out, {
      type: 'sine',
      startFreq: freq,
      startTime,
      duration,
      peakGain,
      attack: 0.008,
      reverbWet,
    });
    this.playCleanVoice(ctx, out, {
      type: 'sine',
      startFreq: freq * 2,
      startTime,
      duration: duration * 0.42,
      peakGain: peakGain * 0.22,
      attack: 0.005,
      reverbWet: reverbWet * 0.8,
    });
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
    const attack = Math.min(opts.attack ?? 0.006, opts.duration * 0.4);
    gain.gain.setValueAtTime(0.0001, opts.startTime);
    gain.gain.linearRampToValueAtTime(opts.peakGain, opts.startTime + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, opts.startTime + opts.duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out);
    src.onended = () => {
      try {
        src.disconnect();
        filter.disconnect();
        gain.disconnect();
      } catch {
        // Already disconnected
      }
    };
    src.start(opts.startTime);
    src.stop(opts.startTime + opts.duration + 0.025);
  }

  /** Whisper-soft tactile step tap (clean, unobtrusive, zero mic-bump mud) */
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

    this.playCleanVoice(ctx, out, {
      type: 'sine',
      startFreq: 165 * pitch,
      endFreq: 68 * pitch,
      startTime: t,
      duration: 0.028,
      peakGain: 0.032,
      attack: 0.003,
    });
    return true;
  }

  /** Crisp, buoyant modern platformer jump lift (clean harmonic glide, zero static hiss or cartoon boing) */
  public playJump(isSomersault = false): boolean {
    if (this.muted) return false;
    this.recordPlayed('jump');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    // Clean agile upward harmonic lift
    this.playCleanVoice(ctx, out, {
      type: 'sine',
      startFreq: isSomersault ? 260 : 210,
      endFreq: isSomersault ? 520 : 410,
      startTime: t,
      duration: isSomersault ? 0.13 : 0.1,
      peakGain: isSomersault ? 0.11 : 0.09,
      attack: 0.008,
      reverbWet: 0.25,
    });
    // Subtle airy harmonic sheen on somersault ("mortal")
    if (isSomersault) {
      this.playCleanVoice(ctx, out, {
        type: 'sine',
        startFreq: 390,
        endFreq: 780,
        startTime: t + 0.035,
        duration: 0.11,
        peakGain: 0.055,
        attack: 0.01,
        reverbWet: 0.45,
      });
    }
    return true;
  }

  /** Tight cushioned landing thud + delicate pentatonic kalimba chime on newly unlocked platforms */
  public playLand(stepNumber?: number, isNewStep = false): boolean {
    if (this.muted) return false;
    this.recordPlayed(isNewStep ? 'step_climb' : 'land');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    // Tight soft grounding thud
    this.playCleanVoice(ctx, out, {
      type: 'sine',
      startFreq: 118,
      endFreq: 50,
      startTime: t,
      duration: 0.062,
      peakGain: 0.095,
      attack: 0.004,
    });

    // Delicate glassy pentatonic confirm chime ONLY on newly unlocked platforms
    if (isNewStep) {
      const idx = Math.abs(Math.floor(stepNumber ?? 1)) % STEP_PENTATONIC_HZ.length;
      const noteHz = STEP_PENTATONIC_HZ[idx] ?? STANDARD_PLATFORM_FUNDAMENTAL_HZ;
      this.playElectricPianoNote(ctx, out, noteHz, t + 0.005, 0.18, 0.058, 0.45);
    }
    return true;
  }

  /** Smooth downward air descent when slipping off an edge (zero harsh static or cartoon whistle) */
  public playFallSlip(): boolean {
    if (this.muted) return false;
    this.recordPlayed('fall_slip');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    this.playCleanVoice(ctx, out, {
      type: 'sine',
      startFreq: 250,
      endFreq: 115,
      startTime: t,
      duration: 0.22,
      peakGain: 0.08,
      attack: 0.014,
      reverbWet: 0.3,
    });
    return true;
  }

  /** Lush, uplifting modern console power-up shimmer arpeggio when a Hero gift arrives */
  public playHeroGift(stepDelta = 1): boolean {
    if (this.muted) return false;
    this.recordPlayed('gift_hero');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    const heavy = stepDelta >= 40;
    // Warm punchy launch bass
    this.playCleanVoice(ctx, out, {
      type: 'sine',
      startFreq: 130.81,
      endFreq: 65.41,
      startTime: t,
      duration: 0.14,
      peakGain: 0.15,
      attack: 0.006,
    });

    // Shimmering Cmaj9 velvet bell arpeggio into stereo reverb
    const chord = heavy
      ? [523.25, 659.25, 783.99, 987.77, 1174.66] // C5 E5 G5 B5 D6
      : [523.25, 659.25, 783.99]; // C5 E5 G5
    chord.forEach((freq, idx) => {
      this.playElectricPianoNote(
        ctx,
        out,
        freq,
        t + idx * 0.032,
        heavy ? 0.42 : 0.28,
        heavy ? 0.095 : 0.085,
        0.55,
      );
    });
    return true;
  }

  /** Clean authoritative cinematic gravity sub-drop when a Villain gift arrives (zero buzzy sawtooth) */
  public playVillainGift(stepDelta = 1): boolean {
    if (this.muted) return false;
    this.recordPlayed('gift_villain');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    const heavy = stepDelta >= 40;
    // Clean, tight 808 cinematic sub-drop
    this.playCleanVoice(ctx, out, {
      type: 'sine',
      startFreq: heavy ? 115 : 102,
      endFreq: heavy ? 38 : 46,
      startTime: t,
      duration: heavy ? 0.34 : 0.24,
      peakGain: 0.24,
      attack: 0.005,
    });
    // Dark warm descending low-register fifth (clean filtered triangle — zero buzz!)
    this.playCleanVoice(ctx, out, {
      type: 'triangle',
      startFreq: 196.0, // G3
      endFreq: 146.83, // D3
      startTime: t + 0.01,
      duration: heavy ? 0.3 : 0.22,
      peakGain: 0.11,
      attack: 0.01,
      filterFreq: 520,
      filterEndFreq: 210,
      reverbWet: 0.35,
    });
    this.playCleanVoice(ctx, out, {
      type: 'sine',
      startFreq: 146.83, // D3
      endFreq: 110.0, // A2
      startTime: t + 0.04,
      duration: heavy ? 0.32 : 0.22,
      peakGain: 0.11,
      attack: 0.012,
      reverbWet: 0.3,
    });
    return true;
  }

  /** Lush golden chord bloom upon reaching the final summit platform */
  public playSummitReach(): boolean {
    if (this.muted) return false;
    this.recordPlayed('summit_reach');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    const chord = [523.25, 659.25, 783.99, 987.77, 1046.5]; // Cmaj7 + C6
    chord.forEach((freq, idx) => {
      this.playElectricPianoNote(ctx, out, freq, t + idx * 0.045, 0.72, 0.09, 0.65);
    });
    return true;
  }

  /** Crisp studio broadcast timer tick during the 10..1 summit stabilization countdown */
  public playCountdownTick(secondsRemaining: number): boolean {
    if (this.muted) return false;
    this.recordPlayed('countdown_tick');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    const freq = computeCountdownTickFrequency(secondsRemaining);
    const urgent = secondsRemaining <= 3;

    this.playElectricPianoNote(ctx, out, freq, t, urgent ? 0.18 : 0.12, urgent ? 0.13 : 0.095, 0.38);
    if (urgent) {
      this.playCleanVoice(ctx, out, {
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

  /** Broadcast-grade championship fanfare on completing the 10s summit hold */
  public playVictory(): boolean {
    if (this.muted) return false;
    this.recordPlayed('victory');
    const ready = this.ensureReadyContext();
    if (!ready) return true;
    const { ctx, out } = ready;
    const t = ctx.currentTime;

    this.playCleanVoice(ctx, out, {
      type: 'sine',
      startFreq: 65.41, // C2 anchor
      startTime: t + 0.26,
      duration: 0.85,
      peakGain: 0.22,
      attack: 0.02,
    });

    const lead = [
      { freq: 523.25, offset: 0.0, dur: 0.18 }, // C5
      { freq: 659.25, offset: 0.11, dur: 0.18 }, // E5
      { freq: 783.99, offset: 0.22, dur: 0.22 }, // G5
      { freq: 1046.5, offset: 0.34, dur: 0.85 }, // C6
    ];
    lead.forEach((n) => {
      this.playElectricPianoNote(ctx, out, n.freq, t + n.offset, n.dur, 0.11, 0.6);
    });

    [261.63, 329.63, 392.0, 493.88].forEach((freq) => {
      this.playCleanVoice(ctx, out, {
        type: 'sine',
        startFreq: freq,
        startTime: t + 0.34,
        duration: 0.9,
        peakGain: 0.065,
        attack: 0.03,
        reverbWet: 0.65,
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
        ? [392.0, 329.63, 261.63]
        : winner === 'hero'
          ? [392.0, 523.25, 659.25]
          : [392.0, 440.0];
    notes.forEach((freq, idx) => {
      this.playElectricPianoNote(ctx, out, freq, t + idx * 0.085, 0.34, 0.1, 0.5);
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

    [392.0, 523.25, 659.25].forEach((freq, idx) => {
      this.playElectricPianoNote(ctx, out, freq, t + idx * 0.045, 0.24, 0.085, 0.45);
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

    this.playCleanVoice(ctx, out, {
      type: 'sine',
      startFreq: 480,
      endFreq: 260,
      startTime: t,
      duration: 0.13,
      peakGain: 0.1,
      attack: 0.005,
      reverbWet: 0.3,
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

    [329.63, 440.0].forEach((freq, idx) => {
      this.playElectricPianoNote(ctx, out, freq, t + idx * 0.08, 0.26, 0.095, 0.45);
    });
    return true;
  }
}

export const towerAudio = new TowerAudioController();
