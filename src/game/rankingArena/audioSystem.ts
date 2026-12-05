import type { ArenaEffectTrigger } from './types';

class RankingArenaAudioSystem {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private lastPlayedAt: Record<string, number> = {};

  setEnabled(next: boolean): void {
    this.enabled = next;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private canPlay(key: string, cooldownMs: number): boolean {
    const now = performance.now();
    const prev = this.lastPlayedAt[key] ?? 0;
    if (now - prev < cooldownMs) return false;
    this.lastPlayedAt[key] = now;
    return true;
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType = 'triangle',
    gainPeak = 0.08,
    delaySec = 0,
    endFreq?: number,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const t0 = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq && endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), t0 + durationSec);
    }
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(gainPeak, t0 + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + durationSec + 0.02);
  }

  playTrigger(trigger: ArenaEffectTrigger): void {
    if (!this.enabled) return;
    switch (trigger.kind) {
      case 'overtake_leader':
        if (!this.canPlay('overtake', 900)) return;
        this.playTone(523.25, 0.11, 'triangle', 0.09, 0);
        this.playTone(659.25, 0.12, 'triangle', 0.09, 0.08);
        this.playTone(783.99, 0.18, 'triangle', 0.11, 0.16);
        this.playTone(1046.5, 0.28, 'sine', 0.12, 0.24);
        break;
      case 'gift_mega':
        if (!this.canPlay('gift_mega', 800)) return;
        this.playTone(587.33, 0.12, 'sawtooth', 0.06, 0);
        this.playTone(783.99, 0.14, 'triangle', 0.1, 0.07);
        this.playTone(987.77, 0.16, 'triangle', 0.11, 0.14);
        this.playTone(1174.66, 0.32, 'sine', 0.12, 0.22);
        break;
      case 'gift_shock':
        if (!this.canPlay('gift_shock', 600)) return;
        this.playTone(220, 0.16, 'sawtooth', 0.07, 0, 110);
        this.playTone(659.25, 0.2, 'triangle', 0.09, 0.09);
        break;
      case 'share_surge':
        if (!this.canPlay('share', 450)) return;
        this.playTone(698.46, 0.09, 'sine', 0.06, 0);
        this.playTone(880, 0.14, 'sine', 0.07, 0.06);
        break;
      case 'countdown_tick':
        if (!this.canPlay('tick', 700)) return;
        this.playTone(880, 0.07, 'square', 0.04, 0, 660);
        break;
      case 'victory':
        if (!this.canPlay('victory', 1500)) return;
        this.playTone(523.25, 0.14, 'triangle', 0.1, 0);
        this.playTone(659.25, 0.14, 'triangle', 0.1, 0.11);
        this.playTone(783.99, 0.16, 'triangle', 0.11, 0.22);
        this.playTone(1046.5, 0.45, 'triangle', 0.13, 0.34);
        break;
    }
  }
}

export const rankingArenaAudio = new RankingArenaAudioSystem();
