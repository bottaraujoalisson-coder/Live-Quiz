/**
 * Broadcast-grade Web Audio API synthesizer for Battle TikTok.
 * Engineered for competitive adult esports HUDs (Valorant / LoL Esports / UFC Arena aesthetic):
 * - Master bus protected by DynamicsCompressorNode + calibrated master GainNode to prevent clipping.
 * - Mandatory Anti-Spam cooldowns (throttle) per sound channel.
 * - Zero external MP3 dependencies; respects browser autoplay unlock and mute state.
 */

export type BattleAudioChannel =
  | 'like'
  | 'coin'
  | 'tension'
  | 'virada'
  | 'top5Leader'
  | 'record'
  | 'finalTick'
  | 'fireworkLaunch'
  | 'fireworkExplosion';

export const BATTLE_AUDIO_COOLDOWN_MS: Readonly<Record<BattleAudioChannel, number>> = {
  like: 200, // Mínimo 200ms para curtidas
  coin: 150, // Mínimo 150ms para moedas/presentes
  tension: 4000, // Mínimo 4 segundos para zona de tensão (diferença <= 5%)
  virada: 320, // Anti-colisão para viradas simultâneas
  top5Leader: 400, // Exclusivo para mudança de 1º colocado no Top 5
  record: 350, // Confirmação metálica de novo recorde (Maior Presente / Maior Combo)
  finalTick: 250, // Pulso tático de contagem regressiva (10s..1s)
  fireworkLaunch: 75, // Permite múltiplos fogos simultâneos sem clipping
  fireworkExplosion: 75, // Sincronizado perfeitamente com a explosão de cada presente
};

const lastTriggerByChannel: Partial<Record<BattleAudioChannel, number>> = {};

function getNowMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

/**
 * Pure anti-spam throttle check (also exported for deterministic unit tests).
 * Returns true and updates the timestamp if the channel cooldown has elapsed.
 */
export function tryAcquireAudioCooldown(
  channel: BattleAudioChannel,
  nowMs: number = getNowMs(),
): boolean {
  const cooldown = BATTLE_AUDIO_COOLDOWN_MS[channel];
  const prev = lastTriggerByChannel[channel];
  if (typeof prev === 'number' && nowMs - prev < cooldown) {
    return false;
  }
  lastTriggerByChannel[channel] = nowMs;
  return true;
}

export function resetBattleAudioCooldowns(): void {
  for (const key of Object.keys(lastTriggerByChannel) as BattleAudioChannel[]) {
    delete lastTriggerByChannel[key];
  }
}

interface AudioBusNodes {
  ctx: AudioContext;
  masterInput: AudioNode;
}

let sharedBus: AudioBusNodes | null = null;

function getAudioBus(): AudioBusNodes | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;

  if (!sharedBus) {
    try {
      const ctx = new Ctx();
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.setValueAtTime(-16, ctx.currentTime);
      compressor.knee.setValueAtTime(12, ctx.currentTime);
      compressor.ratio.setValueAtTime(6, ctx.currentTime);
      compressor.attack.setValueAtTime(0.003, ctx.currentTime);
      compressor.release.setValueAtTime(0.18, ctx.currentTime);

      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.86, ctx.currentTime);

      compressor.connect(masterGain);
      masterGain.connect(ctx.destination);

      sharedBus = {
        ctx,
        masterInput: compressor,
      };
    } catch {
      return null;
    }
  }

  if (sharedBus.ctx.state === 'suspended') {
    sharedBus.ctx.resume().catch(() => {});
  }
  return sharedBus;
}

export function unlockBattleAudio(): void {
  getAudioBus();
}

/**
 * 1. Curtidas (+curtidas):
 * Tick tátil grave e ultra-curto (20–35ms com filtro passa-baixa), volume bem sutil e cooldown mínimo de 200ms.
 */
export function playLikeSound(muted: boolean): boolean {
  if (muted) return false;
  if (!tryAcquireAudioCooldown('like')) return false;
  const bus = getAudioBus();
  if (!bus || bus.ctx.state !== 'running') return false;

  try {
    const { ctx, masterInput } = bus;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(185, now);
    osc.frequency.exponentialRampToValueAtTime(74, now + 0.028);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(420, now);

    gain.gain.setValueAtTime(0.0005, now);
    gain.gain.linearRampToValueAtTime(0.028, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.03);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(masterInput);

    osc.start(now);
    osc.stop(now + 0.033);
    return true;
  } catch {
    return false;
  }
}

/**
 * 2. Moedas / Presentes:
 * Impacto metálico curto e encorpado (estilo ficha pesada/aço escovado, sem agudo estridente).
 * Presentes maiores (amount >= 100) ganham camada sub-grave mais forte. Cooldown de 150ms.
 */
export function playCoinSound(amount: number, muted: boolean): boolean {
  if (muted) return false;
  if (!tryAcquireAudioCooldown('coin')) return false;
  const bus = getAudioBus();
  if (!bus || bus.ctx.state !== 'running') return false;

  try {
    const { ctx, masterInput } = bus;
    const now = ctx.currentTime;
    const isHeavy = amount >= 100;

    // Corpo metálico pesado (aço escovado amortecido com filtro passa-baixa)
    const bodyOsc = ctx.createOscillator();
    const bodyFilter = ctx.createBiquadFilter();
    const bodyGain = ctx.createGain();

    bodyOsc.type = 'triangle';
    bodyOsc.frequency.setValueAtTime(isHeavy ? 420 : 480, now);
    bodyOsc.frequency.exponentialRampToValueAtTime(isHeavy ? 195 : 230, now + 0.085);

    bodyFilter.type = 'lowpass';
    bodyFilter.frequency.setValueAtTime(isHeavy ? 1150 : 1280, now);

    bodyGain.gain.setValueAtTime(0.001, now);
    bodyGain.gain.linearRampToValueAtTime(isHeavy ? 0.11 : 0.075, now + 0.004);
    bodyGain.gain.exponentialRampToValueAtTime(0.0001, now + (isHeavy ? 0.13 : 0.095));

    bodyOsc.connect(bodyFilter);
    bodyFilter.connect(bodyGain);
    bodyGain.connect(masterInput);
    bodyOsc.start(now);
    bodyOsc.stop(now + (isHeavy ? 0.14 : 0.1));

    // Ressonância metálica curta de titânio/aço (sem brilho estridente de fliperama)
    const steelOsc = ctx.createOscillator();
    const steelGain = ctx.createGain();
    steelOsc.type = 'sine';
    steelOsc.frequency.setValueAtTime(isHeavy ? 740 : 810, now);
    steelOsc.frequency.exponentialRampToValueAtTime(isHeavy ? 510 : 560, now + 0.06);

    steelGain.gain.setValueAtTime(0.0005, now);
    steelGain.gain.linearRampToValueAtTime(isHeavy ? 0.042 : 0.028, now + 0.003);
    steelGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);

    steelOsc.connect(steelGain);
    steelGain.connect(masterInput);
    steelOsc.start(now);
    steelOsc.stop(now + 0.075);

    // Camada sub-grave extra para presentes maiores (amount >= 100)
    if (isHeavy) {
      const subOsc = ctx.createOscillator();
      const subGain = ctx.createGain();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(128, now);
      subOsc.frequency.exponentialRampToValueAtTime(48, now + 0.16);

      subGain.gain.setValueAtTime(0.001, now);
      subGain.gain.linearRampToValueAtTime(0.18, now + 0.008);
      subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

      subOsc.connect(subGain);
      subGain.connect(masterInput);
      subOsc.start(now);
      subOsc.stop(now + 0.19);
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * 3. Zona de Tensão (diferença <= 5%):
 * Pulso grave discreto único ao encostar no empate, com cooldown de 4 segundos.
 */
export function playTensionZoneSound(muted: boolean): boolean {
  if (muted) return false;
  if (!tryAcquireAudioCooldown('tension')) return false;
  const bus = getAudioBus();
  if (!bus || bus.ctx.state !== 'running') return false;

  try {
    const { ctx, masterInput } = bus;
    const now = ctx.currentTime;

    const subOsc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(108, now);
    subOsc.frequency.exponentialRampToValueAtTime(52, now + 0.22);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(260, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.12, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    subOsc.connect(filter);
    filter.connect(gain);
    gain.connect(masterInput);

    subOsc.start(now);
    subOsc.stop(now + 0.25);
    return true;
  } catch {
    return false;
  }
}

/**
 * 4. Evento de VIRADA!:
 * Impacto cinematográfico de maior destaque da partida (sub-bass descendente + swoosh metálico seco e limpo).
 */
export function playViradaSound(muted: boolean): boolean {
  if (muted) return false;
  if (!tryAcquireAudioCooldown('virada')) return false;
  const bus = getAudioBus();
  if (!bus || bus.ctx.state !== 'running') return false;

  try {
    const { ctx, masterInput } = bus;
    const now = ctx.currentTime;

    // 1. Sub-bass descendente cinematográfico
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(155, now);
    subOsc.frequency.exponentialRampToValueAtTime(42, now + 0.28);

    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.28, now + 0.014);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);

    subOsc.connect(subGain);
    subGain.connect(masterInput);
    subOsc.start(now);
    subOsc.stop(now + 0.35);

    // 2. Transiente metálico grave-médio para corte em alto-falantes de celular
    const punchOsc = ctx.createOscillator();
    const punchFilter = ctx.createBiquadFilter();
    const punchGain = ctx.createGain();
    punchOsc.type = 'triangle';
    punchOsc.frequency.setValueAtTime(240, now);
    punchOsc.frequency.exponentialRampToValueAtTime(72, now + 0.18);

    punchFilter.type = 'lowpass';
    punchFilter.frequency.setValueAtTime(620, now);

    punchGain.gain.setValueAtTime(0.001, now);
    punchGain.gain.linearRampToValueAtTime(0.16, now + 0.01);
    punchGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

    punchOsc.connect(punchFilter);
    punchFilter.connect(punchGain);
    punchGain.connect(masterInput);
    punchOsc.start(now);
    punchOsc.stop(now + 0.23);

    // 3. Swoosh metálico seco e limpo
    const bufferSize = Math.floor(ctx.sampleRate * 0.24);
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const channelData = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      channelData[i] = Math.random() * 2 - 1;
    }

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuffer;

    const bandFilter = ctx.createBiquadFilter();
    bandFilter.type = 'bandpass';
    bandFilter.Q.setValueAtTime(1.4, now);
    bandFilter.frequency.setValueAtTime(280, now);
    bandFilter.frequency.exponentialRampToValueAtTime(880, now + 0.075);
    bandFilter.frequency.exponentialRampToValueAtTime(190, now + 0.23);

    const whooshGain = ctx.createGain();
    whooshGain.gain.setValueAtTime(0.001, now);
    whooshGain.gain.linearRampToValueAtTime(0.13, now + 0.035);
    whooshGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    noiseSrc.connect(bandFilter);
    bandFilter.connect(whooshGain);
    whooshGain.connect(masterInput);
    noiseSrc.start(now);
    noiseSrc.stop(now + 0.25);
    return true;
  } catch {
    return false;
  }
}

/**
 * 5. Novo líder no TOP 5:
 * Whoosh curto e grave disparado exclusivamente quando mudar o 1º colocado do Top 5.
 */
export function playTop5NewLeaderSound(muted: boolean): boolean {
  if (muted) return false;
  if (!tryAcquireAudioCooldown('top5Leader')) return false;
  const bus = getAudioBus();
  if (!bus || bus.ctx.state !== 'running') return false;

  try {
    const { ctx, masterInput } = bus;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.14);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(masterInput);
    osc.start(now);
    osc.stop(now + 0.17);
    return true;
  } catch {
    return false;
  }
}

/**
 * 6. Novo Recorde (MAIOR PRESENTE / MAIOR COMBO):
 * Acorde metálico seco e rápido de confirmação.
 */
export function playNewRecordSound(muted: boolean): boolean {
  if (muted) return false;
  if (!tryAcquireAudioCooldown('record')) return false;
  const bus = getAudioBus();
  if (!bus || bus.ctx.state !== 'running') return false;

  try {
    const { ctx, masterInput } = bus;
    const now = ctx.currentTime;

    // Intervalo de quinta justa metálica seca (aço escovado / titânio)
    const freqs = [440, 659.25];
    freqs.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      const offset = idx * 0.018;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + offset);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.96, now + offset + 0.11);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(1350, now + offset);

      gain.gain.setValueAtTime(0.0008, now + offset);
      gain.gain.linearRampToValueAtTime(0.075, now + offset + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.13);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(masterInput);

      osc.start(now + offset);
      osc.stop(now + offset + 0.14);
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * 7. Contagem final do Cronômetro (últimos 10s):
 * Pulso tático grave a cada segundo (10 até 1), com leve aumento de presença nos últimos 3 segundos.
 */
export function playFinalTickSound(muted: boolean, remainingSeconds: number = 5): boolean {
  if (muted) return false;
  if (!tryAcquireAudioCooldown('finalTick')) return false;
  const bus = getAudioBus();
  if (!bus || bus.ctx.state !== 'running') return false;

  try {
    const { ctx, masterInput } = bus;
    const now = ctx.currentTime;
    const isFinalThree = remainingSeconds <= 3;

    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(isFinalThree ? 260 : 210, now);
    osc.frequency.exponentialRampToValueAtTime(isFinalThree ? 92 : 78, now + 0.045);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(isFinalThree ? 720 : 540, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(isFinalThree ? 0.095 : 0.055, now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + (isFinalThree ? 0.065 : 0.05));

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(masterInput);
    osc.start(now);
    osc.stop(now + 0.07);
    return true;
  } catch {
    return false;
  }
}

/**
 * 8. Subida do Presente como Fogo de Artifício (Launch Whistle + Propulsão):
 * Assobio ascendente realista + sopro de propulsão durante os ~650ms da subida do presente.
 */
export function playFireworkLaunchSound(muted: boolean): boolean {
  if (muted) return false;
  if (!tryAcquireAudioCooldown('fireworkLaunch')) return false;
  const bus = getAudioBus();
  if (!bus || bus.ctx.state !== 'running') return false;

  try {
    const { ctx, masterInput } = bus;
    const now = ctx.currentTime;
    const dur = 0.62;

    // 1. Assobio ascendente pirotécnico (sine + leve modulação)
    const whistleOsc = ctx.createOscillator();
    const whistleFilter = ctx.createBiquadFilter();
    const whistleGain = ctx.createGain();

    whistleOsc.type = 'sine';
    whistleOsc.frequency.setValueAtTime(420, now);
    whistleOsc.frequency.exponentialRampToValueAtTime(1680, now + dur);

    whistleFilter.type = 'bandpass';
    whistleFilter.frequency.setValueAtTime(1100, now);
    whistleFilter.Q.setValueAtTime(2.2, now);

    whistleGain.gain.setValueAtTime(0.001, now);
    whistleGain.gain.linearRampToValueAtTime(0.055, now + 0.09);
    whistleGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    whistleOsc.connect(whistleFilter);
    whistleFilter.connect(whistleGain);
    whistleGain.connect(masterInput);
    whistleOsc.start(now);
    whistleOsc.stop(now + dur + 0.02);

    // 2. Sopro de propulsão com ruído filtrado ascendente
    const bufLen = Math.floor(ctx.sampleRate * dur);
    const noiseBuf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;

    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.Q.setValueAtTime(1.8, now);
    band.frequency.setValueAtTime(520, now);
    band.frequency.exponentialRampToValueAtTime(2200, now + dur);

    const hissGain = ctx.createGain();
    hissGain.gain.setValueAtTime(0.001, now);
    hissGain.gain.linearRampToValueAtTime(0.065, now + 0.07);
    hissGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    noiseSrc.connect(band);
    band.connect(hissGain);
    hissGain.connect(masterInput);
    noiseSrc.start(now);
    noiseSrc.stop(now + dur + 0.02);
    return true;
  } catch {
    return false;
  }
}

/**
 * 9. Explosão Realista de Fogos de Artifício (sincronizada no exato instante da abertura da foto):
 * - Impacto grave de morteiro aéreo (135Hz -> 34Hz)
 * - Estouro pirotécnico amplo (broadband air burst)
 * - Crepitar realista de estrelas e fagulhas (5 micro-estalos cintilantes no céu)
 */
export function playFireworkExplosionSound(muted: boolean, coins: number = 10): boolean {
  if (muted) return false;
  if (!tryAcquireAudioCooldown('fireworkExplosion')) return false;
  const bus = getAudioBus();
  if (!bus || bus.ctx.state !== 'running') return false;

  try {
    const { ctx, masterInput } = bus;
    const now = ctx.currentTime;
    const isHeavy = coins >= 100;

    // 1. Impacto grave de morteiro no céu (Sub-thump)
    const subOsc = ctx.createOscillator();
    const subGain = ctx.createGain();
    subOsc.type = 'sine';
    subOsc.frequency.setValueAtTime(isHeavy ? 145 : 128, now);
    subOsc.frequency.exponentialRampToValueAtTime(32, now + 0.36);

    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(isHeavy ? 0.32 : 0.25, now + 0.008);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);

    subOsc.connect(subGain);
    subGain.connect(masterInput);
    subOsc.start(now);
    subOsc.stop(now + 0.44);

    // 2. Corpo de impacto médio-grave (Punch)
    const punchOsc = ctx.createOscillator();
    const punchFilter = ctx.createBiquadFilter();
    const punchGain = ctx.createGain();
    punchOsc.type = 'triangle';
    punchOsc.frequency.setValueAtTime(260, now);
    punchOsc.frequency.exponentialRampToValueAtTime(54, now + 0.21);

    punchFilter.type = 'lowpass';
    punchFilter.frequency.setValueAtTime(680, now);

    punchGain.gain.setValueAtTime(0.001, now);
    punchGain.gain.linearRampToValueAtTime(isHeavy ? 0.2 : 0.16, now + 0.006);
    punchGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);

    punchOsc.connect(punchFilter);
    punchFilter.connect(punchGain);
    punchGain.connect(masterInput);
    punchOsc.start(now);
    punchOsc.stop(now + 0.25);

    // 3. Estouro pirotécnico principal com cauda acústica no ar
    const burstDur = 0.55;
    const burstLen = Math.floor(ctx.sampleRate * burstDur);
    const burstBuf = ctx.createBuffer(1, burstLen, ctx.sampleRate);
    const burstData = burstBuf.getChannelData(0);
    for (let i = 0; i < burstLen; i++) {
      burstData[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.16));
    }

    const burstSrc = ctx.createBufferSource();
    burstSrc.buffer = burstBuf;

    const burstFilter = ctx.createBiquadFilter();
    burstFilter.type = 'lowpass';
    burstFilter.frequency.setValueAtTime(2800, now);
    burstFilter.frequency.exponentialRampToValueAtTime(420, now + burstDur);

    const burstGain = ctx.createGain();
    burstGain.gain.setValueAtTime(0.001, now);
    burstGain.gain.linearRampToValueAtTime(isHeavy ? 0.26 : 0.21, now + 0.006);
    burstGain.gain.exponentialRampToValueAtTime(0.0001, now + burstDur);

    burstSrc.connect(burstFilter);
    burstFilter.connect(burstGain);
    burstGain.connect(masterInput);
    burstSrc.start(now);
    burstSrc.stop(now + burstDur + 0.02);

    // 4. Crepitar realista de estrelas pirotécnicas (Crackle cluster)
    const crackleOffsets = [0.09, 0.15, 0.22, 0.29, 0.37];
    crackleOffsets.forEach((offset, idx) => {
      const cLen = Math.floor(ctx.sampleRate * 0.045);
      const cBuf = ctx.createBuffer(1, cLen, ctx.sampleRate);
      const cData = cBuf.getChannelData(0);
      for (let i = 0; i < cLen; i++) {
        cData[i] = Math.random() * 2 - 1;
      }

      const cSrc = ctx.createBufferSource();
      cSrc.buffer = cBuf;

      const cFilter = ctx.createBiquadFilter();
      cFilter.type = 'bandpass';
      cFilter.Q.setValueAtTime(2.6, now + offset);
      cFilter.frequency.setValueAtTime(1600 + idx * 240, now + offset);

      const cGain = ctx.createGain();
      const peak = Math.max(0.025, 0.075 - idx * 0.011);
      cGain.gain.setValueAtTime(0.0005, now + offset);
      cGain.gain.linearRampToValueAtTime(peak, now + offset + 0.003);
      cGain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.042);

      cSrc.connect(cFilter);
      cFilter.connect(cGain);
      cGain.connect(masterInput);
      cSrc.start(now + offset);
      cSrc.stop(now + offset + 0.046);
    });

    return true;
  } catch {
    return false;
  }
}

