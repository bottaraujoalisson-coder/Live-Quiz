/**
 * Zero-cost Web Audio API sound & music synthesizer:
 * - Continuous TV Game Show background music loop (with automatic voice ducking)
 * - Crisp live quiz timer ticks
 * - End-of-round alarm clock ("despertador") chime
 * - Subtle studio presence chord pulse
 */

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {
      // Waiting for user gesture
    });
  }
  return sharedAudioCtx;
}

export function primeQuizSoundEffects(): void {
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'suspended') {
    void ctx.resume().catch(() => {
      // Ignore autoplay lock until interaction
    });
  }
}

// ---------------------------------------------------------------------------
// Continuous TV Game Show Background Music Engine (Non-Stop Synthesized Loop)
// ---------------------------------------------------------------------------

const BGM_NORMAL_GAIN = 0.068;
const BGM_DUCKED_GAIN = 0.022;
const BGM_TEMPO_BPM = 112;
const BGM_STEP_SEC = 60 / BGM_TEMPO_BPM / 4; // 16th note (~0.134s)

// 4-bar TV quiz-show progression: Cm7 -> Abmaj7 -> Fm7 -> G7sus4/G7 (64 steps total)
const BASS_ROOTS_HZ = [
  130.81, // Bar 0: C3
  103.83, // Bar 1: Ab2
  87.31,  // Bar 2: F2
  98.0,   // Bar 3: G2
];

const ARP_CHORDS_HZ: ReadonlyArray<readonly [number, number, number, number]> = [
  [261.63, 311.13, 392.0, 466.16], // Cm7: C4, Eb4, G4, Bb4
  [207.65, 261.63, 311.13, 392.0], // Abmaj7: Ab3, C4, Eb4, G4
  [174.61, 207.65, 261.63, 311.13], // Fm7: F3, Ab3, C4, Eb4
  [196.0, 246.94, 293.66, 349.23], // G7: G3, B3, D4, F4
];

const ARP_PATTERN = [0, 2, 1, 3, 2, 1, 3, 2, 0, 1, 2, 3, 1, 2, 0, 3];

let bgmRunning = false;
let bgmDucked = false;
let bgmTimerId: number | null = null;
let bgmNextStepTime = 0;
let bgmStepIndex = 0;
let bgmMasterGain: GainNode | null = null;

function ensureBgmMasterGain(ctx: AudioContext): GainNode {
  if (!bgmMasterGain || bgmMasterGain.context !== ctx) {
    bgmMasterGain = ctx.createGain();
    bgmMasterGain.gain.setValueAtTime(bgmDucked ? BGM_DUCKED_GAIN : BGM_NORMAL_GAIN, ctx.currentTime);
    bgmMasterGain.connect(ctx.destination);
  }
  return bgmMasterGain;
}

function scheduleBgmStep(ctx: AudioContext, dest: GainNode, step: number, time: number): void {
  const bar = Math.floor((step % 64) / 16);
  const stepInBar = step % 16;
  const bassRoot = BASS_ROOTS_HZ[bar] ?? 130.81;
  const chord = ARP_CHORDS_HZ[bar] ?? ARP_CHORDS_HZ[0];

  // 1. Warm pulsing TV game-show bassline (beats 0, 3, 6, 8, 11, 14)
  if (
    stepInBar === 0 ||
    stepInBar === 3 ||
    stepInBar === 6 ||
    stepInBar === 8 ||
    stepInBar === 11 ||
    stepInBar === 14
  ) {
    const bassFreq = stepInBar === 8 || stepInBar === 14 ? bassRoot * 1.5 : bassRoot;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(bassFreq, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, time);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.55, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + BGM_STEP_SEC * 2.1);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    osc.onended = () => {
      try {
        osc.disconnect();
        filter.disconnect();
        gain.disconnect();
      } catch {}
    };

    osc.start(time);
    osc.stop(time + BGM_STEP_SEC * 2.2);
  }

  // 2. Crisp TV quiz marimba / bell arpeggio every 8th note (even steps)
  if (stepInBar % 2 === 0) {
    const noteIdx = ARP_PATTERN[stepInBar] ?? 0;
    const freq = chord[noteIdx] ?? 261.63;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 2, time);

    const accent = stepInBar % 4 === 0 ? 0.24 : 0.15;
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(accent, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + BGM_STEP_SEC * 1.7);

    osc.connect(gain);
    gain.connect(dest);
    osc.onended = () => {
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {}
    };

    osc.start(time);
    osc.stop(time + BGM_STEP_SEC * 1.8);
  }

  // 3. Soft warm pad swell on the downbeat of each bar (step 0)
  if (stepInBar === 0) {
    for (const padFreq of [chord[0], chord[2]]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(padFreq, time);

      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(0.11, time + 0.18);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + BGM_STEP_SEC * 15.5);

      osc.connect(gain);
      gain.connect(dest);
      osc.onended = () => {
        try {
          osc.disconnect();
          gain.disconnect();
        } catch {}
      };

      osc.start(time);
      osc.stop(time + BGM_STEP_SEC * 15.8);
    }
  }

  // 4. Light game-show rhythmic studio click on off-beats (2, 6, 10, 14)
  if (stepInBar % 4 === 2) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(2400, time);
    osc.frequency.exponentialRampToValueAtTime(900, time + 0.025);

    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.09, time + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.028);

    osc.connect(gain);
    gain.connect(dest);
    osc.onended = () => {
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {}
    };

    osc.start(time);
    osc.stop(time + 0.032);
  }
}

function runBgmSchedulerTick(): void {
  if (!bgmRunning) return;
  const ctx = getAudioContext();
  if (!ctx || ctx.state !== 'running') return;

  const dest = ensureBgmMasterGain(ctx);
  const now = ctx.currentTime;

  // Catch up cleanly if tab was throttled or just resumed
  if (bgmNextStepTime < now - 0.15 || bgmNextStepTime > now + 1.0) {
    bgmNextStepTime = now + 0.03;
  }

  const lookaheadSec = 0.22;
  while (bgmNextStepTime < now + lookaheadSec) {
    scheduleBgmStep(ctx, dest, bgmStepIndex, bgmNextStepTime);
    bgmNextStepTime += BGM_STEP_SEC;
    bgmStepIndex = (bgmStepIndex + 1) % 64;
  }
}

export function startGameShowMusic(): void {
  if (typeof window === 'undefined') return;
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'running') {
    ensureBgmMasterGain(ctx);
  }
  if (bgmRunning) {
    runBgmSchedulerTick();
    return;
  }
  bgmRunning = true;
  bgmNextStepTime = 0;
  runBgmSchedulerTick();
  bgmTimerId = window.setInterval(runBgmSchedulerTick, 90);
}

export function stopGameShowMusic(): void {
  bgmRunning = false;
  if (bgmTimerId !== null && typeof window !== 'undefined') {
    window.clearInterval(bgmTimerId);
    bgmTimerId = null;
  }
  if (bgmMasterGain && sharedAudioCtx) {
    try {
      const now = sharedAudioCtx.currentTime;
      bgmMasterGain.gain.cancelScheduledValues(now);
      bgmMasterGain.gain.setTargetAtTime(0.0001, now, 0.05);
    } catch {
      // Ignore audio teardown error
    }
  }
}

export function setGameShowMusicDucked(ducked: boolean): void {
  bgmDucked = ducked;
  if (!bgmMasterGain || !sharedAudioCtx || sharedAudioCtx.state !== 'running') return;
  try {
    const now = sharedAudioCtx.currentTime;
    const target = ducked ? BGM_DUCKED_GAIN : BGM_NORMAL_GAIN;
    bgmMasterGain.gain.cancelScheduledValues(now);
    bgmMasterGain.gain.setTargetAtTime(target, now, 0.12);
  } catch {
    // Ignore gain ramp error
  }
}

export function isGameShowMusicRunning(): boolean {
  return bgmRunning;
}

/**
 * Plays a crisp clock tick sound each second during active quiz questions.
 * Uses a sharper double-pulse urgent tick during the last 5 seconds, and gently ducks
 * volume while the narrator is speaking so voice comprehension remains crystal clear.
 */
export function playTimerTickSound(isUrgent: boolean, ducked = false): void {
  const ctx = getAudioContext();
  if (!ctx || ctx.state !== 'running') return;

  const now = ctx.currentTime;
  const volumeScale = ducked ? (isUrgent ? 0.5 : 0.32) : 1;

  const triggerClick = (startTime: number, freq: number, gainPeak: number, duration: number) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isUrgent ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(freq, startTime);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.48, startTime + duration);

    const scaledPeak = Math.max(0.001, gainPeak * volumeScale);
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(scaledPeak, startTime + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => {
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {}
    };
    osc.start(startTime);
    osc.stop(startTime + duration + 0.01);
  };

  if (isUrgent) {
    // Urgent high-tension double tick for final 5 seconds
    triggerClick(now, 1480, 0.22, 0.06);
    triggerClick(now + 0.11, 1760, 0.16, 0.05);
  } else {
    // Crisp mechanical clock tick
    triggerClick(now, 1080, 0.14, 0.045);
  }
}

/**
 * Plays a crisp, pleasant twin-tone broadcast bell ring when the 20s timer ends.
 */
export function playAlarmClockSound(): void {
  const ctx = getAudioContext();
  if (!ctx || ctx.state !== 'running') return;

  const now = ctx.currentTime;

  const burstStarts = [0, 0.28, 0.56];
  for (const offset of burstStarts) {
    for (let strike = 0; strike < 3; strike++) {
      const t = now + offset + strike * 0.062;
      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      const gain = ctx.createGain();

      oscA.type = 'triangle';
      oscB.type = 'sine';
      oscA.frequency.setValueAtTime(strike % 2 === 0 ? 1046.5 : 1318.5, t);
      oscB.frequency.setValueAtTime(strike % 2 === 0 ? 2093.0 : 1975.5, t);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);

      oscA.connect(gain);
      oscB.connect(gain);
      gain.connect(ctx.destination);
      oscA.onended = () => {
        try {
          oscA.disconnect();
          oscB.disconnect();
          gain.disconnect();
        } catch {}
      };

      oscA.start(t);
      oscB.start(t);
      oscA.stop(t + 0.06);
      oscB.stop(t + 0.06);
    }
  }
}

/**
 * Plays a gentle studio presence chord during standby when background music is paused.
 */
export function playAmbientPresencePulse(stepIndex: number): void {
  const ctx = getAudioContext();
  if (!ctx || ctx.state !== 'running') return;

  const now = ctx.currentTime;
  const chords: ReadonlyArray<readonly [number, number]> = [
    [261.63, 392.0],
    [293.66, 440.0],
    [329.63, 493.88],
    [293.66, 440.0],
  ];
  const [rootFreq, fifthFreq] = chords[Math.abs(stepIndex) % chords.length];

  const playTone = (freq: number, startOffset: number, peak: number) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + startOffset);

    gain.gain.setValueAtTime(0.0001, now + startOffset);
    gain.gain.linearRampToValueAtTime(peak, now + startOffset + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + 0.65);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => {
      try {
        osc.disconnect();
        gain.disconnect();
      } catch {}
    };
    osc.start(now + startOffset);
    osc.stop(now + startOffset + 0.68);
  };

  playTone(rootFreq, 0, 0.045);
  playTone(fifthFreq, 0.14, 0.032);
}
