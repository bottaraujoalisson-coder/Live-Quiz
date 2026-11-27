import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts';
import type { QuizTtsMode, QuizTtsVoiceName } from '../types/tiktok.ts';

const EDGE_MALE_VOICE_PT_BR = 'pt-BR-AntonioNeural';
const MAX_TEXT_LENGTH = 1800;
const MAX_CACHE_ENTRIES = 64;

const ALLOWED_PRESETS = new Set<QuizTtsVoiceName>([
  'antonio_normal',
  'antonio_grave',
  'antonio_animado',
]);

const mp3Cache = new Map<string, Buffer>();
const inFlightSyntheses = new Map<string, Promise<Buffer>>();
const SYNTHESIS_TIMEOUT_MS = 7_500;

function getProsodyForPresetAndMode(
  preset: QuizTtsVoiceName,
  mode: QuizTtsMode,
): { rate: string; pitch: string } {
  if (mode === 'villain_angry') {
    return { rate: '+16%', pitch: '-20Hz' };
  }
  if (mode === 'villain_happy') {
    return { rate: '+8%', pitch: '-8Hz' };
  }
  if (mode === 'ranking') {
    if (preset === 'antonio_grave') return { rate: '+2%', pitch: '-12Hz' };
    if (preset === 'antonio_animado') return { rate: '+10%', pitch: '+6Hz' };
    return { rate: '+6%', pitch: '+2Hz' };
  }

  switch (preset) {
    case 'antonio_grave':
      return { rate: '0%', pitch: '-15Hz' };
    case 'antonio_animado':
      return { rate: '+10%', pitch: '+6Hz' };
    case 'antonio_normal':
    default:
      return { rate: '+4%', pitch: '-2Hz' };
  }
}

function escapeSsmlText(text: string): string {
  return text
    .replace(/&/g, ' e ')
    .replace(/</g, ' ')
    .replace(/>/g, ' ')
    .replace(/["']/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function sanitizeFreeTtsRequest(body: unknown):
  | { ok: true; text: string; voice: QuizTtsVoiceName; mode: QuizTtsMode }
  | { ok: false; error: string } {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'Payload inválido para síntese de voz.' };
  }
  const obj = body as Record<string, unknown>;
  const rawText = typeof obj.text === 'string' ? escapeSsmlText(obj.text) : '';
  if (!rawText) {
    return { ok: false, error: 'Texto vazio para narração.' };
  }

  const text = rawText.slice(0, MAX_TEXT_LENGTH);
  const rawVoice = typeof obj.voice === 'string' ? obj.voice : 'antonio_normal';
  const voice: QuizTtsVoiceName = ALLOWED_PRESETS.has(rawVoice as QuizTtsVoiceName)
    ? (rawVoice as QuizTtsVoiceName)
    : 'antonio_normal';

  const rawMode = typeof obj.mode === 'string' ? obj.mode : 'question';
  const mode: QuizTtsMode =
    rawMode === 'villain_happy' || rawMode === 'villain_angry' || rawMode === 'ranking'
      ? rawMode
      : 'question';

  return { ok: true, text, voice, mode };
}

export async function synthesizeFreeMaleSpeechMp3(params: {
  text: string;
  voice: QuizTtsVoiceName;
  mode: QuizTtsMode;
}): Promise<{ mp3Buffer: Buffer; voiceUsed: string; cached: boolean }> {
  const prosody = getProsodyForPresetAndMode(params.voice, params.mode);
  const cacheKey = `${params.voice}::${params.mode}::${params.text}`;

  const hit = mp3Cache.get(cacheKey);
  if (hit) {
    mp3Cache.delete(cacheKey);
    mp3Cache.set(cacheKey, hit);
    return { mp3Buffer: hit, voiceUsed: EDGE_MALE_VOICE_PT_BR, cached: true };
  }

  const existingInFlight = inFlightSyntheses.get(cacheKey);
  if (existingInFlight) {
    const mp3Buffer = await existingInFlight;
    return { mp3Buffer, voiceUsed: EDGE_MALE_VOICE_PT_BR, cached: true };
  }

  const runSynthesis = (async (): Promise<Buffer> => {
    const tts = new MsEdgeTTS();
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    try {
      const synthPromise = (async () => {
        await tts.setMetadata(
          EDGE_MALE_VOICE_PT_BR,
          OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3,
        );
        const { audioStream } = tts.toStream(params.text, prosody);
        const chunks: Buffer[] = [];
        for await (const chunk of audioStream) {
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
        return Buffer.concat(chunks);
      })();

      const timeoutPromise = new Promise<never>((_, reject) => {
        timeoutId = setTimeout(() => {
          try {
            tts.close();
          } catch {
            // Ignore close error on timeout
          }
          reject(new Error('Tempo limite excedido ao sintetizar voz gratuita.'));
        }, SYNTHESIS_TIMEOUT_MS);
      });

      const mp3Buffer = await Promise.race([synthPromise, timeoutPromise]);
      if (!mp3Buffer.length) {
        throw new Error('O serviço gratuito de voz neural retornou áudio vazio.');
      }

      if (mp3Cache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = mp3Cache.keys().next().value;
        if (oldestKey) mp3Cache.delete(oldestKey);
      }
      mp3Cache.set(cacheKey, mp3Buffer);
      return mp3Buffer;
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      try {
        tts.close();
      } catch {
        // Ignore socket close error
      }
    }
  })();

  inFlightSyntheses.set(cacheKey, runSynthesis);
  try {
    const mp3Buffer = await runSynthesis;
    return { mp3Buffer, voiceUsed: EDGE_MALE_VOICE_PT_BR, cached: false };
  } finally {
    if (inFlightSyntheses.get(cacheKey) === runSynthesis) {
      inFlightSyntheses.delete(cacheKey);
    }
  }
}

/**
 * Fire-and-forget server-side TTS pre-warmer so upcoming question and result clips
 * are already cached in memory before the round transition occurs.
 */
export function prewarmFreeMaleSpeechMp3(
  rawText: string,
  mode: QuizTtsMode,
  voice: QuizTtsVoiceName = 'antonio_normal',
): void {
  const check = sanitizeFreeTtsRequest({ text: rawText, mode, voice });
  if (!check.ok) return;
  const cacheKey = `${check.voice}::${check.mode}::${check.text}`;
  if (mp3Cache.has(cacheKey) || inFlightSyntheses.has(cacheKey)) return;
  void synthesizeFreeMaleSpeechMp3({
    text: check.text,
    voice: check.voice,
    mode: check.mode,
  }).catch(() => {
    // Non-fatal prewarm failure; on-demand playback will retry or fall back gracefully
  });
}
