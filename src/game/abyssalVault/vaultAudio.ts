export type VaultSfxKind =
  | 'board'
  | 'descent'
  | 'impact'
  | 'alarm'
  | 'eject'
  | 'weld'
  | 'sonar'
  | 'oxygen'
  | 'shield'
  | 'leviathan'
  | 'implosion'
  | 'victory';

export class AbyssalAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private unlocked = false;
  private lastAlarmAt = 0;

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.42;
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.unlocked = true;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.42, this.ctx.currentTime, 0.04);
    }
  }

  play(kind: VaultSfxKind): void {
    if (this.muted || !this.unlocked || !this.ctx || !this.masterGain) return;
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }

    const now = this.ctx.currentTime;
    switch (kind) {
      case 'board': {
        this.tone(420, 680, 0.11, 'sine', 0.16, now);
        break;
      }
      case 'descent': {
        this.tone(180, 92, 0.42, 'triangle', 0.22, now);
        this.tone(110, 65, 0.55, 'sine', 0.18, now + 0.05);
        break;
      }
      case 'impact': {
        this.tone(140, 42, 0.34, 'sawtooth', 0.28, now);
        this.noiseBurst(0.24, 900, 0.24, now);
        break;
      }
      case 'alarm': {
        if (now - this.lastAlarmAt < 1.35) return;
        this.lastAlarmAt = now;
        this.tone(860, 620, 0.18, 'square', 0.12, now);
        this.tone(860, 620, 0.18, 'square', 0.11, now + 0.22);
        break;
      }
      case 'eject': {
        this.tone(260, 880, 0.26, 'sine', 0.2, now);
        this.noiseBurst(0.22, 1800, 0.15, now);
        break;
      }
      case 'weld': {
        this.tone(520, 1040, 0.16, 'triangle', 0.22, now);
        this.tone(780, 1320, 0.22, 'sine', 0.18, now + 0.08);
        break;
      }
      case 'sonar': {
        this.tone(1120, 1080, 0.45, 'sine', 0.22, now);
        this.tone(1120, 1080, 0.38, 'sine', 0.12, now + 0.28);
        break;
      }
      case 'oxygen': {
        this.tone(440, 660, 0.18, 'sine', 0.18, now);
        this.tone(660, 990, 0.25, 'sine', 0.18, now + 0.09);
        break;
      }
      case 'shield': {
        this.tone(320, 640, 0.28, 'triangle', 0.22, now);
        this.tone(480, 960, 0.3, 'sine', 0.16, now + 0.06);
        break;
      }
      case 'leviathan': {
        this.tone(78, 38, 0.85, 'sawtooth', 0.26, now);
        this.tone(115, 52, 0.9, 'triangle', 0.22, now + 0.05);
        break;
      }
      case 'implosion': {
        this.tone(120, 28, 0.95, 'sawtooth', 0.35, now);
        this.noiseBurst(0.7, 1400, 0.34, now);
        break;
      }
      case 'victory': {
        this.tone(523.25, 523.25, 0.18, 'triangle', 0.2, now);
        this.tone(659.25, 659.25, 0.18, 'triangle', 0.2, now + 0.12);
        this.tone(783.99, 783.99, 0.22, 'triangle', 0.22, now + 0.24);
        this.tone(1046.5, 1046.5, 0.45, 'sine', 0.24, now + 0.38);
        break;
      }
    }
  }

  private tone(
    freqStart: number,
    freqEnd: number,
    durationSec: number,
    type: OscillatorType,
    gainLevel: number,
    startAt: number,
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(24, freqStart), startAt);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, freqEnd), startAt + durationSec);
    gain.gain.setValueAtTime(0.001, startAt);
    gain.gain.linearRampToValueAtTime(gainLevel, startAt + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0008, startAt + durationSec);
    osc.connect(gain);
    gain.connect(this.masterGain);
    osc.start(startAt);
    osc.stop(startAt + durationSec + 0.02);
  }

  private noiseBurst(
    durationSec: number,
    cutoffHz: number,
    gainLevel: number,
    startAt: number,
  ): void {
    if (!this.ctx || !this.masterGain) return;
    const sampleRate = this.ctx.sampleRate;
    const frameCount = Math.max(1, Math.floor(sampleRate * durationSec));
    const buffer = this.ctx.createBuffer(1, frameCount, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frameCount; i += 1) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / frameCount);
    }
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffHz, startAt);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(gainLevel, startAt);
    gain.gain.exponentialRampToValueAtTime(0.001, startAt + durationSec);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    source.start(startAt);
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
    }
  }
}
