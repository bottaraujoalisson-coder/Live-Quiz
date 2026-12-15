/**
 * Vibrant Brazilian Party Web Audio API engine (Forró Festa, Axé/Pagode, Pop Balada, Valsa)
 * + delicate sparkle SFX + local MP3/WAV loader
 * + Beat-Only External Rhythm Following (Tab/System Audio on PC + Raw Microphone on PC/Mobile)
 * with adaptive 40Hz–180Hz AnalyserNode (fftSize=1024, smoothing=0.75) and zero speaker feedback.
 */

import { PARTY_CONFIG } from './partyConfig';
import type { ExternalBeatSourceMode, MusicMood } from './types';

export interface BeatSample {
  beatPulse: number; // 0..1 instantaneous adaptive beat kick energy
  beatPhase: number; // 0..1 continuous phase inside current beat
  bassEnergy: number; // 0..1 real-time 40Hz-180Hz bass energy
  danceEnergy: number; // 0.18..1.15 smooth energy envelope (slows gracefully to gentle sway in silence)
  vuLevel: number; // 0..1 visual meter level for external/custom/internal audio
  bpm: number;
  usingCustomAudio: boolean;
  externalMode: ExternalBeatSourceMode;
}

export interface ExternalCaptureResult {
  ok: boolean;
  error?: string;
}

export class PartyAudioEngine {
  private ctx: AudioContext | null = null;
  private musicGain: GainNode | null = null;
  private customGain: GainNode | null = null;
  private musicWarmFilter: BiquadFilterNode | null = null;
  private sfxGain: GainNode | null = null;

  // Internal/custom playback analyser (connected to destination)
  private analyser: AnalyserNode | null = null;
  private freqBins: Uint8Array<ArrayBuffer> | null = null;

  // Dedicated External Rhythm analyser (NEVER connected to destination — zero echo/feedback!)
  private externalAnalyser: AnalyserNode | null = null;
  private externalFreqBins: Uint8Array<ArrayBuffer> | null = null;
  private externalStream: MediaStream | null = null;
  private externalSourceNode: MediaStreamAudioSourceNode | null = null;
  private externalMode: ExternalBeatSourceMode = 'none';
  private onExternalModeChange: ((mode: ExternalBeatSourceMode, reason?: string) => void) | null = null;

  private shakerBuffer: AudioBuffer | null = null;

  private customAudioEl: HTMLAudioElement | null = null;
  private customSourceNode: MediaElementAudioSourceNode | null = null;
  private customObjectUrl: string | null = null;
  private customTrackName: string | null = null;

  private musicEnabled = true;
  private musicVolume = 0.58;
  private sfxVolume = 0.68;
  private beatSensitivity = 1.0;
  private musicMood: MusicMood = 'forro';
  private unlocked = false;

  private bpm: number = PARTY_CONFIG.DEFAULT_BPM;
  private stepTimer: number | null = null;
  private stepIndex = 0;
  private lastSynthBeatMs = 0;

  // Adaptive bass detector state
  private rollingEnergy = 0.18;
  private smoothedPulse = 0;
  private smoothedBass = 0;
  private smoothedDanceEnergy = 1.0;
  private smoothedVu = 0;

  public setExternalModeListener(
    listener: ((mode: ExternalBeatSourceMode, reason?: string) => void) | null,
  ): void {
    this.onExternalModeChange = listener;
  }

  public getExternalMode(): ExternalBeatSourceMode {
    return this.externalMode;
  }

  public setBeatSensitivity(sensitivity: number): void {
    this.beatSensitivity = Math.max(0.5, Math.min(2.5, sensitivity));
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      this.ctx = new AudioCtor();

      this.musicGain = this.ctx.createGain();
      this.customGain = this.ctx.createGain();
      this.musicWarmFilter = this.ctx.createBiquadFilter();
      this.musicWarmFilter.type = 'lowpass';
      this.musicWarmFilter.frequency.value = 2900;
      this.musicWarmFilter.Q.value = 0.5;

      this.sfxGain = this.ctx.createGain();

      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 1024;
      this.analyser.smoothingTimeConstant = 0.75;
      this.freqBins = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));

      // Dedicated unrouted analyser for external mic/tab beat-only listening (NEVER connected to destination!)
      this.externalAnalyser = this.ctx.createAnalyser();
      this.externalAnalyser.fftSize = 1024;
      this.externalAnalyser.smoothingTimeConstant = 0.75;
      this.externalFreqBins = new Uint8Array(
        new ArrayBuffer(this.externalAnalyser.frequencyBinCount),
      );

      const vol = this.musicEnabled && this.externalMode === 'none' ? this.musicVolume : 0;
      this.musicGain.gain.value = vol;
      this.customGain.gain.value = vol;
      this.sfxGain.gain.value = this.sfxVolume;

      // Pre-generate gentle white-noise buffer for brushed shaker, rim slap & celebratory shimmer
      const len = Math.floor(this.ctx.sampleRate * 0.5);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
      this.shakerBuffer = buf;

      // Synth loop routes through warm lowpass filter -> analyser -> destination
      this.musicGain.connect(this.musicWarmFilter);
      this.musicWarmFilter.connect(this.analyser);

      // Uploaded MP3/WAV routes full-spectrum -> analyser -> destination
      this.customGain.connect(this.analyser);

      this.analyser.connect(this.ctx.destination);
      this.sfxGain.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    this.unlocked = true;
    this.ensureSequencerRunning();

    if (
      this.customAudioEl &&
      this.musicEnabled &&
      this.externalMode === 'none' &&
      this.customAudioEl.paused
    ) {
      void this.customAudioEl.play().catch(() => {});
    }
  }

  public setMusicConfig(enabled: boolean, volume: number): void {
    this.musicEnabled = enabled;
    this.musicVolume = Math.max(0, Math.min(1, volume));
    const effectiveGain =
      this.musicEnabled && this.externalMode === 'none' ? this.musicVolume : 0;

    if (this.ctx) {
      if (this.musicGain) {
        this.musicGain.gain.setTargetAtTime(effectiveGain, this.ctx.currentTime, 0.04);
      }
      if (this.customGain) {
        this.customGain.gain.setTargetAtTime(effectiveGain, this.ctx.currentTime, 0.04);
      }
    }

    if (this.customAudioEl) {
      if (this.musicEnabled && this.externalMode === 'none' && this.unlocked) {
        void this.customAudioEl.play().catch(() => {});
      } else {
        this.customAudioEl.pause();
      }
    }

    if (this.musicEnabled && this.unlocked) {
      this.ensureSequencerRunning();
    }
  }

  public setSfxVolume(volume: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, volume));
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.04);
    }
  }

  public setMusicMood(mood: MusicMood): void {
    if (this.musicMood === mood) return;
    this.musicMood = mood;
    const nextBpm =
      mood === 'valsa'
        ? 104
        : mood === 'pop'
          ? 122
          : mood === 'axe'
            ? PARTY_CONFIG.DEFAULT_BPM
            : PARTY_CONFIG.DEFAULT_BPM;
    if (nextBpm !== this.bpm) {
      this.bpm = nextBpm;
      if (this.stepTimer !== null) {
        window.clearInterval(this.stepTimer);
        this.stepTimer = null;
        this.ensureSequencerRunning();
      }
    }
  }

  public getCustomTrackName(): string | null {
    return this.customTrackName;
  }

  public loadLocalAudioFile(file: File): string {
    this.unlock();
    if (this.externalMode !== 'none') {
      this.stopExternalBeatFollow();
    }
    this.clearCustomAudio();

    const objectUrl = URL.createObjectURL(file);
    this.customObjectUrl = objectUrl;
    this.customTrackName = file.name;

    const audio = new Audio();
    audio.src = objectUrl;
    audio.loop = true;
    audio.crossOrigin = 'anonymous';
    this.customAudioEl = audio;

    if (this.ctx && this.customGain) {
      this.customSourceNode = this.ctx.createMediaElementSource(audio);
      this.customSourceNode.connect(this.customGain);
    }

    if (this.musicEnabled) {
      void audio.play().catch(() => {});
    }

    return file.name;
  }

  public clearCustomAudio(): void {
    if (this.customAudioEl) {
      this.customAudioEl.pause();
      this.customAudioEl.src = '';
      this.customAudioEl = null;
    }
    if (this.customSourceNode) {
      try {
        this.customSourceNode.disconnect();
      } catch {
        // ignore disconnect error
      }
      this.customSourceNode = null;
    }
    if (this.customObjectUrl) {
      URL.revokeObjectURL(this.customObjectUrl);
      this.customObjectUrl = null;
    }
    this.customTrackName = null;
  }

  /**
   * Captures desktop tab/system audio for beat-only dance following.
   * Immediately stops the video track and NEVER routes audio to speakers (zero echo!).
   */
  public async startTabAudioBeatFollow(): Promise<ExternalCaptureResult> {
    this.unlock();
    if (!this.ctx || !this.externalAnalyser) {
      return {
        ok: false,
        error: 'Áudio do navegador indisponível neste dispositivo.',
      };
    }
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      return {
        ok: false,
        error:
          'Captura de aba não suportada neste navegador. Use "Microfone" para seguir o ritmo!',
      };
    }

    this.stopExternalBeatFollow(false);

    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: true,
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        } as MediaTrackConstraints,
      });

      // Immediately release video track — we only analyze the rhythm!
      for (const videoTrack of stream.getVideoTracks()) {
        videoTrack.stop();
        stream.removeTrack(videoTrack);
      }

      const audioTracks = stream.getAudioTracks();
      if (audioTracks.length === 0) {
        stream.getTracks().forEach((t) => t.stop());
        return {
          ok: false,
          error:
            'Nenhum áudio foi compartilhado. Ao escolher a aba/tela, marque a opção "Compartilhar áudio".',
        };
      }

      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }

      this.externalStream = stream;
      this.externalSourceNode = this.ctx.createMediaStreamSource(stream);
      // CRITICAL: Connect ONLY to externalAnalyser, NEVER to ctx.destination!
      this.externalSourceNode.connect(this.externalAnalyser);
      this.externalMode = 'tab';
      this.rollingEnergy = 0.14;
      this.smoothedPulse = 0;

      // Pause internal synth & custom audio while following external beat
      this.muteInternalPlaybackForExternal(true);

      audioTracks[0].addEventListener('ended', () => {
        if (this.externalMode === 'tab') {
          this.stopExternalBeatFollow(true, 'Captura da aba encerrada.');
        }
      });

      this.onExternalModeChange?.('tab');
      return { ok: true };
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'SecurityError') {
        return {
          ok: false,
          error:
            'Permissão bloqueada ou cancelada. Libere a captura de áudio ou abra o jogo em uma nova aba.',
        };
      }
      return {
        ok: false,
        error:
          'Não foi possível capturar o áudio da aba aqui (preview embutido). Tente abrir em nova aba ou usar o Microfone.',
      };
    }
  }

  /**
   * Captures microphone input with raw audio flags (echoCancellation/noiseSuppression/autoGainControl = false)
   * so music bass is never suppressed. NEVER routes to speakers (zero feedback!).
   */
  public async startMicBeatFollow(): Promise<ExternalCaptureResult> {
    this.unlock();
    if (!this.ctx || !this.externalAnalyser) {
      return {
        ok: false,
        error: 'Áudio do navegador indisponível neste dispositivo.',
      };
    }
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      return {
        ok: false,
        error: 'Microfone não disponível neste navegador. Abra em uma aba segura (HTTPS).',
      };
    }

    this.stopExternalBeatFollow(false);

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
        video: false,
      });

      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }

      this.externalStream = stream;
      this.externalSourceNode = this.ctx.createMediaStreamSource(stream);
      // CRITICAL: Connect ONLY to externalAnalyser, NEVER to ctx.destination!
      this.externalSourceNode.connect(this.externalAnalyser);
      this.externalMode = 'mic';
      this.rollingEnergy = 0.12;
      this.smoothedPulse = 0;

      // Pause internal synth & custom audio while listening to ambient/mic rhythm
      this.muteInternalPlaybackForExternal(true);

      const firstTrack = stream.getAudioTracks()[0];
      if (firstTrack) {
        firstTrack.addEventListener('ended', () => {
          if (this.externalMode === 'mic') {
            this.stopExternalBeatFollow(true, 'Microfone desconectado.');
          }
        });
      }

      this.onExternalModeChange?.('mic');
      return { ok: true };
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
        return {
          ok: false,
          error:
            'Microfone bloqueado. Permita o microfone no navegador ou abra o jogo em uma nova aba para seguir o ritmo.',
        };
      }
      if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
        return {
          ok: false,
          error: 'Nenhum microfone encontrado neste aparelho.',
        };
      }
      return {
        ok: false,
        error:
          'Não foi possível acessar o microfone nesta janela. Abra o app em uma nova aba e tente novamente.',
      };
    }
  }

  public stopExternalBeatFollow(notify = true, reason?: string): void {
    const wasActive = this.externalMode !== 'none';
    if (this.externalSourceNode) {
      try {
        this.externalSourceNode.disconnect();
      } catch {
        // ignore disconnect error
      }
      this.externalSourceNode = null;
    }
    if (this.externalStream) {
      for (const track of this.externalStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      this.externalStream = null;
    }
    this.externalMode = 'none';
    this.muteInternalPlaybackForExternal(false);
    if (notify && wasActive) {
      this.onExternalModeChange?.('none', reason);
    }
  }

  private muteInternalPlaybackForExternal(muted: boolean): void {
    if (this.ctx) {
      const target = !muted && this.musicEnabled ? this.musicVolume : 0;
      if (this.musicGain) {
        this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.04);
      }
      if (this.customGain) {
        this.customGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.04);
      }
    }
    if (this.customAudioEl) {
      if (muted || !this.musicEnabled) {
        this.customAudioEl.pause();
      } else if (this.unlocked) {
        void this.customAudioEl.play().catch(() => {});
      }
    }
  }

  private ensureSequencerRunning(): void {
    if (this.stepTimer !== null) return;
    const stepMs = (60 / this.bpm / 4) * 1000;
    this.stepTimer = window.setInterval(() => {
      this.tickSequencer();
    }, stepMs);
  }

  private tickSequencer(): void {
    if (
      !this.ctx ||
      !this.musicGain ||
      !this.musicEnabled ||
      this.customAudioEl ||
      this.externalMode !== 'none'
    ) {
      return;
    }
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;

    if (this.musicMood === 'valsa') {
      const step = this.stepIndex % 12;
      const bar = Math.floor(this.stepIndex / 12) % 8;
      this.stepIndex += 1;

      const waltzRoots = [130.81, 146.83, 123.47, 110.0, 87.31, 98.0, 130.81, 98.0];
      const waltzChords: number[][] = [
        [261.63, 329.63, 392.0],
        [293.66, 349.23, 440.0],
        [329.63, 392.0, 493.88],
        [220.0, 261.63, 329.63],
        [261.63, 349.23, 440.0],
        [293.66, 392.0, 493.88],
        [261.63, 329.63, 392.0],
        [246.94, 293.66, 392.0],
      ];
      const waltzMelody = [523.25, 587.33, 659.25, 587.33, 698.46, 783.99, 659.25, 587.33];

      if (step === 0) {
        this.triggerSurdoKick(now, 0.44, 106, 44);
        this.triggerGrooveBass(now, waltzRoots[bar], 0.3);
        this.lastSynthBeatMs = performance.now();
      } else if (step === 4 || step === 8) {
        this.triggerAccordionChord(now, waltzChords[bar], step === 4 ? 0.105 : 0.08);
        this.triggerTriangle(now, step === 4 ? 0.028 : 0.02);
      }

      if (step === 0 || step === 6) {
        this.triggerFestiveLead(now, waltzMelody[(bar + (step === 6 ? 1 : 0)) % 8], 0.056);
      }
      return;
    }

    const step = this.stepIndex % 16;
    const bar = Math.floor(this.stepIndex / 16) % 8;
    this.stepIndex += 1;

    if (this.musicMood === 'axe') {
      // Warm, punchy Brazilian Axé / Pagode Carnival Groove (128 BPM)
      if (step === 0 || step === 8) {
        this.triggerSurdoKick(now, 0.58, 120, 44);
        this.lastSynthBeatMs = performance.now();
      } else if (step === 6 || step === 12 || step === 14) {
        this.triggerSurdoKick(now, 0.35, 134, 58);
      }

      if (step === 4 || step === 10 || step === 12) {
        this.triggerRimSlap(now, step === 12 ? 0.13 : 0.09);
      }

      if (step === 0 || step === 3 || step === 6 || step === 10 || step === 12) {
        const highBell = step === 3 || step === 10;
        this.triggerAgogo(now, highBell ? 1120 : 840, 0.048);
      }

      if (step % 2 === 1) {
        this.triggerSoftShaker(now, step === 7 || step === 15 ? 0.058 : 0.03);
      }

      const roots = [98.0, 146.83, 82.41, 130.81, 98.0, 123.47, 82.41, 146.83];
      const fifths = [146.83, 220.0, 123.47, 196.0, 146.83, 185.0, 123.47, 220.0];
      if (step === 0 || step === 3 || step === 6 || step === 8 || step === 11 || step === 14) {
        const isRoot = step === 0 || step === 8 || step === 14;
        this.triggerGrooveBass(now, isRoot ? roots[bar] : fifths[bar], isRoot ? 0.34 : 0.24);
      }

      const chords: number[][] = [
        [293.66, 369.99, 493.88],
        [293.66, 369.99, 440.0],
        [329.63, 392.0, 493.88],
        [261.63, 329.63, 392.0],
        [293.66, 369.99, 493.88],
        [246.94, 311.13, 369.99],
        [329.63, 392.0, 493.88],
        [293.66, 369.99, 440.0],
      ];
      if (step === 2 || step === 6 || step === 10 || step === 14) {
        this.triggerAccordionChord(now, chords[bar], 0.098);
      }

      const melody = [587.33, 659.25, 783.99, 880.0, 783.99, 739.99, 659.25, 587.33];
      if (step === 0 || step === 4 || step === 7 || step === 10 || step === 14) {
        const note = melody[(bar + (step % 5)) % melody.length];
        this.triggerFestiveLead(now, note, 0.06);
      }
      return;
    }

    if (this.musicMood === 'pop') {
      // Smooth Pop Party / Balada Groove (118 BPM)
      if (step === 0 || step === 4 || step === 8 || step === 12) {
        this.triggerSurdoKick(now, step === 0 || step === 8 ? 0.54 : 0.44, 114, 42);
        if (step === 0 || step === 8) this.lastSynthBeatMs = performance.now();
      }
      if (step === 4 || step === 12) {
        this.triggerRimSlap(now, 0.12);
      }
      if (step % 2 === 1) {
        this.triggerSoftShaker(now, step === 7 || step === 15 ? 0.052 : 0.026);
      }

      const popRoots = [130.81, 98.0, 110.0, 87.31, 130.81, 98.0, 87.31, 98.0];
      const popOcts = [261.63, 196.0, 220.0, 174.61, 261.63, 196.0, 174.61, 196.0];
      if (step === 0 || step === 3 || step === 6 || step === 8 || step === 11 || step === 14) {
        const useOct = step === 3 || step === 11;
        this.triggerGrooveBass(now, useOct ? popOcts[bar] : popRoots[bar], useOct ? 0.2 : 0.32);
      }

      const popChords: number[][] = [
        [261.63, 329.63, 392.0],
        [246.94, 293.66, 392.0],
        [220.0, 261.63, 329.63],
        [261.63, 349.23, 440.0],
        [261.63, 329.63, 392.0],
        [246.94, 293.66, 392.0],
        [261.63, 349.23, 440.0],
        [293.66, 392.0, 493.88],
      ];
      if (step === 0 || step === 6 || step === 12) {
        this.triggerAccordionChord(now, popChords[bar], step === 0 ? 0.105 : 0.08);
      }

      const popMelody = [523.25, 587.33, 659.25, 783.99, 880.0, 783.99, 659.25, 587.33];
      if (step === 2 || step === 6 || step === 10 || step === 14) {
        this.triggerFestiveLead(now, popMelody[(bar + step) % 8], 0.055);
      }
      return;
    }

    // Default: Warm Brazilian Forró Festa (128 BPM) with kick/bass, sanfona accordion & hand claps
    if (step === 0 || step === 8) {
      this.triggerSurdoKick(now, 0.58, 114, 42);
      this.lastSynthBeatMs = performance.now();
    } else if (step === 3 || step === 11) {
      this.triggerSurdoKick(now, 0.36, 130, 56);
    }

    if (step === 4 || step === 12) {
      this.triggerHandClap(now, 0.145);
    }
    if (step === 6 || step === 14) {
      this.triggerRimSlap(now, 0.1);
    }

    if (step === 2 || step === 6 || step === 10 || step === 14) {
      this.triggerTriangle(now, 0.044);
    } else if (step % 2 === 1) {
      this.triggerSoftShaker(now, 0.028);
    }

    const roots = [98.0, 146.83, 82.41, 130.81, 98.0, 123.47, 110.0, 146.83];
    const fifths = [146.83, 220.0, 123.47, 196.0, 146.83, 185.0, 164.81, 220.0];
    if (step === 0 || step === 3 || step === 6 || step === 8 || step === 11 || step === 14) {
      const isRoot = step === 0 || step === 8;
      const freq = isRoot ? roots[bar] : fifths[bar];
      this.triggerGrooveBass(now, freq, isRoot ? 0.36 : 0.25);
    }

    const chords: number[][] = [
      [293.66, 369.99, 493.88],
      [293.66, 369.99, 440.0],
      [329.63, 392.0, 493.88],
      [261.63, 329.63, 392.0],
      [293.66, 369.99, 493.88],
      [293.66, 369.99, 493.88],
      [261.63, 329.63, 440.0],
      [293.66, 392.0, 440.0],
    ];
    if (step === 0 || step === 4 || step === 8 || step === 12) {
      this.triggerAccordionChord(now, chords[bar], step === 0 || step === 8 ? 0.098 : 0.076);
    }

    const melodyPattern: Record<number, number> = {
      0: 0,
      2: 1,
      4: 2,
      7: 3,
      8: 4,
      10: 3,
      12: 2,
      14: 1,
    };
    const scaleNotes = [587.33, 659.25, 739.99, 783.99, 880.0, 987.77, 783.99, 739.99];
    const deg = melodyPattern[step];
    if (deg !== undefined) {
      const note = scaleNotes[(bar + deg) % scaleNotes.length];
      this.triggerFestiveLead(now, note, step === 0 || step === 8 ? 0.064 : 0.05);
    }
  }

  private triggerSurdoKick(
    time: number,
    gainPeak: number,
    startHz = 112,
    endHz = 42,
  ): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(startHz, time);
    osc.frequency.exponentialRampToValueAtTime(endHz, time + 0.13);

    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(gainPeak, time + 0.009);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.26);

    osc.connect(g);
    g.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + 0.27);
  }

  private triggerRimSlap(time: number, gainPeak: number): void {
    if (!this.ctx || !this.musicGain || !this.shakerBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.shakerBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1480, time);
    filter.Q.setValueAtTime(2.4, time);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(gainPeak, time + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0008, time + 0.066);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.musicGain);
    src.start(time);
    src.stop(time + 0.075);
  }

  private triggerHandClap(time: number, gainPeak: number): void {
    if (!this.ctx || !this.musicGain || !this.shakerBuffer) return;
    // Layered 3-burst filtered noise gives an authentic festive "palma" hand clap
    const offsets = [0, 0.011, 0.021];
    for (let i = 0; i < offsets.length; i += 1) {
      const startAt = time + offsets[i];
      const src = this.ctx.createBufferSource();
      src.buffer = this.shakerBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1250 + i * 240, startAt);
      filter.Q.setValueAtTime(1.6, startAt);

      const g = this.ctx.createGain();
      const burstPeak = i === 2 ? gainPeak : gainPeak * 0.62;
      const burstDur = i === 2 ? 0.095 : 0.026;
      g.gain.setValueAtTime(0.001, startAt);
      g.gain.linearRampToValueAtTime(burstPeak, startAt + 0.004);
      g.gain.exponentialRampToValueAtTime(0.0008, startAt + burstDur);

      src.connect(filter);
      filter.connect(g);
      g.connect(this.musicGain);
      src.start(startAt);
      src.stop(startAt + burstDur + 0.01);
    }
  }

  private triggerTriangle(time: number, gainPeak: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc1 = this.ctx.createOscillator();
    const osc2 = this.ctx.createOscillator();
    const g = this.ctx.createGain();

    osc1.type = 'sine';
    osc2.type = 'sine';
    osc1.frequency.setValueAtTime(2280, time);
    osc2.frequency.setValueAtTime(3420, time);

    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(gainPeak, time + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0008, time + 0.125);

    osc1.connect(g);
    osc2.connect(g);
    g.connect(this.musicGain);
    osc1.start(time);
    osc2.start(time);
    osc1.stop(time + 0.135);
    osc2.stop(time + 0.135);
  }

  private triggerAgogo(time: number, freq: number, gainPeak: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.985, time + 0.09);

    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(gainPeak, time + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0008, time + 0.11);

    osc.connect(g);
    g.connect(this.musicGain);
    osc.start(time);
    osc.stop(time + 0.12);
  }

  private triggerSoftShaker(time: number, gainPeak: number): void {
    if (!this.ctx || !this.musicGain || !this.shakerBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.shakerBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(3800, time);
    filter.Q.setValueAtTime(1.4, time);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(gainPeak, time + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0008, time + 0.052);

    src.connect(filter);
    filter.connect(g);
    g.connect(this.musicGain);
    src.start(time);
    src.stop(time + 0.058);
  }

  private triggerGrooveBass(time: number, freq: number, gainPeak: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const sub = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    sub.type = 'sine';
    sub.frequency.setValueAtTime(freq, time);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(310, time);

    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(gainPeak, time + 0.014);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.25);

    osc.connect(filter);
    sub.connect(filter);
    filter.connect(g);
    g.connect(this.musicGain);
    osc.start(time);
    sub.start(time);
    osc.stop(time + 0.26);
    sub.stop(time + 0.26);
  }

  private triggerAccordionChord(time: number, freqs: number[], gainPeak: number): void {
    if (!this.ctx || !this.musicGain) return;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1580, time);
    filter.Q.setValueAtTime(0.9, time);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(gainPeak, time + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.28);

    filter.connect(g);
    g.connect(this.musicGain);

    for (const f of freqs) {
      // Main reed + slight detuned musette reed for rich Brazilian sanfona warmth
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, time);
      const oscGain = this.ctx.createGain();
      oscGain.gain.value = 0.42;
      osc.connect(oscGain);
      oscGain.connect(filter);
      osc.start(time);
      osc.stop(time + 0.3);

      const detuned = this.ctx.createOscillator();
      detuned.type = 'triangle';
      detuned.frequency.setValueAtTime(f * 1.0045, time);
      detuned.connect(filter);
      detuned.start(time);
      detuned.stop(time + 0.3);
    }
  }

  private triggerFestiveLead(time: number, freq: number, gainPeak: number): void {
    if (!this.ctx || !this.musicGain) return;
    const osc = this.ctx.createOscillator();
    const harmonic = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const g = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);
    harmonic.type = 'sine';
    harmonic.frequency.setValueAtTime(freq * 2, time);

    const hGain = this.ctx.createGain();
    hGain.gain.value = 0.16;

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2150, time);

    g.gain.setValueAtTime(0.001, time);
    g.gain.linearRampToValueAtTime(gainPeak, time + 0.012);
    g.gain.exponentialRampToValueAtTime(0.001, time + 0.21);

    osc.connect(filter);
    harmonic.connect(hGain);
    hGain.connect(filter);
    filter.connect(g);
    g.connect(this.musicGain);

    osc.start(time);
    harmonic.start(time);
    osc.stop(time + 0.22);
    harmonic.stop(time + 0.22);
  }

  public playSfx(
    kind:
      | 'join'
      | 'pop'
      | 'outfit'
      | 'plim'
      | 'vip'
      | 'confetti'
      | 'bouquet'
      | 'fireworks'
      | 'applause'
      | 'hora_casorio',
  ): void {
    if (!this.ctx || !this.sfxGain || this.sfxVolume <= 0.01) return;
    if (this.ctx.state !== 'running') return;

    const now = this.ctx.currentTime;
    const playSparkleChime = (freq: number, offset: number, dur: number, vol: number) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const overtone = this.ctx.createOscillator();
      const g = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + offset);
      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(freq * 2, now + offset);

      const overtoneGain = this.ctx.createGain();
      overtoneGain.gain.value = 0.22;

      g.gain.setValueAtTime(0.001, now + offset);
      g.gain.linearRampToValueAtTime(vol, now + offset + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0008, now + offset + dur);

      osc.connect(g);
      overtone.connect(overtoneGain);
      overtoneGain.connect(g);
      g.connect(this.sfxGain);

      osc.start(now + offset);
      overtone.start(now + offset);
      osc.stop(now + offset + dur + 0.02);
      overtone.stop(now + offset + dur + 0.02);
    };

    const playBubblePop = (offset: number, vol: number) => {
      if (!this.ctx || !this.sfxGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(340, now + offset);
      osc.frequency.exponentialRampToValueAtTime(860, now + offset + 0.065);

      g.gain.setValueAtTime(0.001, now + offset);
      g.gain.linearRampToValueAtTime(vol, now + offset + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0008, now + offset + 0.11);

      osc.connect(g);
      g.connect(this.sfxGain);
      osc.start(now + offset);
      osc.stop(now + offset + 0.12);
    };

    const playSoftShimmer = (dur: number, vol: number, delaySec = 0) => {
      if (!this.ctx || !this.sfxGain || !this.shakerBuffer) return;
      const src = this.ctx.createBufferSource();
      src.buffer = this.shakerBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2600, now + delaySec);
      filter.Q.value = 0.9;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, now + delaySec);
      g.gain.linearRampToValueAtTime(vol, now + delaySec + 0.06);
      g.gain.exponentialRampToValueAtTime(0.0008, now + delaySec + dur);
      src.connect(filter);
      filter.connect(g);
      g.connect(this.sfxGain);
      src.start(now + delaySec);
      src.stop(now + delaySec + dur + 0.02);
    };

    const playCrowdApplause = (durationSec: number, vol: number) => {
      if (!this.ctx || !this.sfxGain || !this.shakerBuffer) return;
      // 14 staggered individual hand-clap bursts create an unmistakable cheerful crowd applause
      const clapCount = 14;
      for (let i = 0; i < clapCount; i += 1) {
        const t = now + (i / clapCount) * (durationSec * 0.72) + (i % 3) * 0.014;
        const src = this.ctx.createBufferSource();
        src.buffer = this.shakerBuffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1050 + ((i * 317) % 1400), t);
        filter.Q.value = 1.5;

        const env = this.ctx.createGain();
        const swell = Math.sin(((i + 0.5) / clapCount) * Math.PI);
        const peak = vol * (0.45 + swell * 0.65);
        env.gain.setValueAtTime(0.001, t);
        env.gain.linearRampToValueAtTime(peak, t + 0.006);
        env.gain.exponentialRampToValueAtTime(0.0008, t + 0.095);

        src.connect(filter);
        filter.connect(env);
        env.connect(this.sfxGain);
        src.start(t);
        src.stop(t + 0.11);
      }
    };

    if (kind === 'join' || kind === 'pop') {
      playBubblePop(0, 0.22);
      playSparkleChime(783.99, 0.04, 0.14, 0.12);
      playSparkleChime(1046.5, 0.085, 0.18, 0.11);
    } else if (kind === 'outfit' || kind === 'plim') {
      // Crisp crystalline "plim!" sparkle
      playSparkleChime(880.0, 0, 0.14, 0.16);
      playSparkleChime(1108.73, 0.045, 0.16, 0.17);
      playSparkleChime(1318.51, 0.09, 0.2, 0.18);
      playSparkleChime(1760.0, 0.135, 0.3, 0.14);
    } else if (kind === 'applause') {
      playCrowdApplause(1.25, 0.16);
      playSparkleChime(523.25, 0.02, 0.2, 0.13);
      playSparkleChime(659.25, 0.1, 0.22, 0.14);
      playSparkleChime(783.99, 0.18, 0.28, 0.16);
      playSparkleChime(1046.5, 0.26, 0.42, 0.18);
    } else if (kind === 'hora_casorio') {
      // Grand wedding-bell celebratory fanfare + crowd applause
      playSparkleChime(523.25, 0.0, 0.28, 0.19);
      playSparkleChime(659.25, 0.09, 0.28, 0.19);
      playSparkleChime(783.99, 0.18, 0.3, 0.21);
      playSparkleChime(1046.5, 0.28, 0.62, 0.25);
      playSparkleChime(1318.51, 0.34, 0.56, 0.18);
      playSparkleChime(1567.98, 0.42, 0.52, 0.15);
      playSoftShimmer(0.55, 0.08, 0.06);
      playCrowdApplause(1.35, 0.15);
    } else if (kind === 'vip' || kind === 'fireworks') {
      playSparkleChime(523.25, 0, 0.22, 0.16);
      playSparkleChime(659.25, 0.07, 0.24, 0.17);
      playSparkleChime(783.99, 0.14, 0.26, 0.18);
      playSparkleChime(1046.5, 0.21, 0.48, 0.22);
      playSparkleChime(1318.5, 0.28, 0.45, 0.14);
      playSoftShimmer(0.45, 0.075, 0.04);
      if (kind === 'fireworks') {
        playSoftShimmer(0.42, 0.065, 0.24);
      }
    } else {
      playSparkleChime(587.33, 0, 0.16, 0.14);
      playSparkleChime(880.0, 0.06, 0.2, 0.16);
      playSparkleChime(1174.66, 0.12, 0.28, 0.14);
      playSoftShimmer(0.32, 0.05);
    }
  }

  /**
   * Computes true 40Hz–180Hz bass band energy from a 1024-FFT AnalyserNode.
   */
  private readBassBand40to180Hz(
    analyser: AnalyserNode,
    bins: Uint8Array<ArrayBuffer>,
  ): { rawBass: number; fullVu: number } {
    analyser.getByteFrequencyData(bins);
    const sampleRate = this.ctx ? this.ctx.sampleRate : 48000;
    const binHz = sampleRate / analyser.fftSize; // ~46.875Hz at 48kHz, ~43.06Hz at 44.1kHz
    const minBin = Math.max(1, Math.floor(40 / binHz));
    const maxBin = Math.min(bins.length - 1, Math.ceil(180 / binHz));

    let weightedBass = 0;
    let weightTotal = 0;
    for (let i = minBin; i <= maxBin; i += 1) {
      const w = i <= minBin + 1 ? 1.45 : 1.0;
      weightedBass += (bins[i] / 255) * w;
      weightTotal += w;
    }
    const rawBass = weightTotal > 0 ? weightedBass / weightTotal : 0;

    // Broader audible spectrum VU (40Hz..3500Hz) for lively meter display
    const maxVuBin = Math.min(bins.length - 1, Math.ceil(3500 / binHz));
    let vuSum = 0;
    const vuCount = Math.max(1, maxVuBin - minBin + 1);
    for (let i = minBin; i <= maxVuBin; i += 1) {
      vuSum += bins[i] / 255;
    }
    const fullVu = Math.min(1, (vuSum / vuCount) * 1.65);
    return { rawBass, fullVu };
  }

  public sampleBeat(nowMs: number): BeatSample {
    const beatMs = (60 / this.bpm) * 1000;
    const beatPhase = (nowMs % beatMs) / beatMs;
    const sens = this.beatSensitivity;

    // 1. Live External Beat-Only Capture (Tab/PC audio OR Microphone) — adaptive 40-180Hz + silence damping!
    if (this.externalMode !== 'none' && this.externalAnalyser && this.externalFreqBins) {
      const { rawBass, fullVu } = this.readBassBand40to180Hz(
        this.externalAnalyser,
        this.externalFreqBins,
      );
      const isSilent = rawBass < 0.02 && fullVu < 0.025;
      const effectiveBass = Math.min(1, rawBass * sens);

      this.smoothedBass = this.smoothedBass * 0.68 + effectiveBass * 0.32;
      this.rollingEnergy = Math.max(0.035, this.rollingEnergy * 0.92 + rawBass * 0.08);
      this.smoothedVu = this.smoothedVu * 0.65 + Math.min(1, fullVu * sens) * 0.35;

      if (isSilent) {
        this.smoothedPulse *= 0.8;
        this.smoothedDanceEnergy += (0.2 - this.smoothedDanceEnergy) * 0.08;
      } else {
        // Adaptive peak ratio works consistently across quiet & loud music volumes!
        const delta = Math.max(0, rawBass - this.rollingEnergy * 0.82);
        const adaptiveSpike = Math.min(
          1,
          (delta / Math.max(0.06, this.rollingEnergy * 0.62)) * 0.85 * sens,
        );
        const floorBeat = Math.min(0.65, effectiveBass * 0.72);
        const pulseNow = Math.max(adaptiveSpike, floorBeat * 0.65);
        this.smoothedPulse = Math.max(pulseNow, this.smoothedPulse * 0.8);
        const targetEnergy = Math.min(1.15, 0.45 + this.smoothedBass * 0.95 + this.smoothedPulse * 0.3);
        this.smoothedDanceEnergy += (targetEnergy - this.smoothedDanceEnergy) * 0.14;
      }

      return {
        beatPulse: this.smoothedPulse,
        beatPhase,
        bassEnergy: Math.min(1, this.smoothedBass * 1.25),
        danceEnergy: this.smoothedDanceEnergy,
        vuLevel: this.smoothedVu,
        bpm: this.bpm,
        usingCustomAudio: true,
        externalMode: this.externalMode,
      };
    }

    // 2. Uploaded local MP3/WAV live adaptive 40-180Hz bass detector
    if (this.customAudioEl && !this.customAudioEl.paused && this.analyser && this.freqBins) {
      const { rawBass, fullVu } = this.readBassBand40to180Hz(this.analyser, this.freqBins);
      const isSilent = rawBass < 0.018 && fullVu < 0.02;
      const effectiveBass = Math.min(1, rawBass * sens);

      this.smoothedBass = this.smoothedBass * 0.66 + effectiveBass * 0.34;
      this.rollingEnergy = Math.max(0.04, this.rollingEnergy * 0.91 + rawBass * 0.09);
      this.smoothedVu = this.smoothedVu * 0.65 + Math.min(1, fullVu * sens) * 0.35;

      if (isSilent) {
        this.smoothedPulse *= 0.82;
        this.smoothedDanceEnergy += (0.22 - this.smoothedDanceEnergy) * 0.08;
      } else {
        const delta = Math.max(0, rawBass - this.rollingEnergy * 0.84);
        const adaptiveSpike = Math.min(
          1,
          (delta / Math.max(0.07, this.rollingEnergy * 0.6)) * 0.9 * sens,
        );
        this.smoothedPulse = Math.max(adaptiveSpike, this.smoothedPulse * 0.82);
        const targetEnergy = Math.min(1.15, 0.52 + this.smoothedBass * 0.85);
        this.smoothedDanceEnergy += (targetEnergy - this.smoothedDanceEnergy) * 0.14;
      }

      return {
        beatPulse: this.smoothedPulse,
        beatPhase,
        bassEnergy: Math.min(1, this.smoothedBass * 1.3),
        danceEnergy: this.smoothedDanceEnergy,
        vuLevel: this.smoothedVu,
        bpm: this.bpm,
        usingCustomAudio: true,
        externalMode: 'none',
      };
    }

    // 3. Built-in Warm Brazilian Soundtrack (or gentle muted groove if music is muted)
    const sinceLastBeat =
      this.lastSynthBeatMs > 0 ? Math.max(0, nowMs - this.lastSynthBeatMs) : nowMs % beatMs;
    const pulse = Math.max(0, 1 - sinceLastBeat / (beatMs * 0.48));
    const easedPulse = Math.min(1, pulse * pulse * Math.min(1.35, 0.65 + sens * 0.35));

    let liveBass = easedPulse * 0.72;
    let liveVu = easedPulse * 0.6;
    if (
      this.analyser &&
      this.freqBins &&
      this.ctx &&
      this.ctx.state === 'running' &&
      this.musicEnabled
    ) {
      const { rawBass, fullVu } = this.readBassBand40to180Hz(this.analyser, this.freqBins);
      liveBass = Math.max(liveBass, Math.min(1, rawBass * 1.35 * sens));
      liveVu = Math.max(liveVu, Math.min(1, fullVu * sens));
    }
    this.smoothedBass = this.smoothedBass * 0.7 + liveBass * 0.3;
    this.smoothedVu = this.smoothedVu * 0.7 + liveVu * 0.3;
    const targetEnergy = this.musicEnabled ? 1.0 : 0.62;
    this.smoothedDanceEnergy += (targetEnergy - this.smoothedDanceEnergy) * 0.08;

    return {
      beatPulse: easedPulse,
      beatPhase,
      bassEnergy: Math.min(1, this.smoothedBass),
      danceEnergy: this.smoothedDanceEnergy,
      vuLevel: this.smoothedVu,
      bpm: this.bpm,
      usingCustomAudio: false,
      externalMode: 'none',
    };
  }

  public dispose(): void {
    if (this.stepTimer !== null) {
      window.clearInterval(this.stepTimer);
      this.stepTimer = null;
    }
    this.stopExternalBeatFollow(false);
    this.clearCustomAudio();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.musicGain = null;
    this.customGain = null;
    this.musicWarmFilter = null;
    this.sfxGain = null;
    this.analyser = null;
    this.freqBins = null;
    this.externalAnalyser = null;
    this.externalFreqBins = null;
    this.shakerBuffer = null;
    this.onExternalModeChange = null;
  }
}
