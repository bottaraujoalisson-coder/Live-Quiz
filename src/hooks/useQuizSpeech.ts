import { useCallback, useEffect, useRef, useState } from 'react';
import type { LiveQuizState, QuizTtsMode, QuizTtsVoiceName } from '../types/tiktok';
import { buildQuestionSpeechText, computeServerClockOffsetMs } from '../utils/quizHelpers';
import { buildAntiIdleInvitationSpeech } from '../utils/authHelpers';
import {
  playAlarmClockSound,
  playTimerTickSound,
  primeQuizSoundEffects,
  setGameShowMusicDucked,
  startGameShowMusic,
  stopGameShowMusic,
} from '../utils/quizSoundEffects';

const MAX_CLIENT_AUDIO_CACHE = 40;
const CLIENT_TTS_FETCH_TIMEOUT_MS = 5_000;
const ALARM_CLOCK_DURATION_MS = 550;

function speakWithBrowserFallback(
  text: string,
  mode: QuizTtsMode,
  onSpeakingChange?: (speaking: boolean) => void,
): boolean {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return false;
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'pt-BR';
    utterance.rate = mode === 'villain_angry' ? 1.15 : mode === 'villain_happy' ? 1.05 : 1.02;
    utterance.pitch = mode === 'villain_angry' ? 0.72 : mode === 'villain_happy' ? 0.85 : 0.88;

    const voices = window.speechSynthesis.getVoices();
    const malePt =
      voices.find(
        (v) =>
          v.lang.toLowerCase().startsWith('pt') &&
          /(antonio|daniel|felipe|ricardo|thiago|fabio|male|masculin)/i.test(v.name),
      ) || voices.find((v) => v.lang.toLowerCase().startsWith('pt'));
    if (malePt) utterance.voice = malePt;

    utterance.onstart = () => onSpeakingChange?.(true);
    utterance.onend = () => onSpeakingChange?.(false);
    utterance.onerror = () => onSpeakingChange?.(false);

    window.speechSynthesis.speak(utterance);
    return true;
  } catch {
    onSpeakingChange?.(false);
    return false;
  }
}

export function useQuizSpeech(
  quiz: LiveQuizState,
  enabled: boolean,
  voice: QuizTtsVoiceName = 'antonio_normal',
  antiIdleOptions?: {
    enabled: boolean;
    soundEnabled: boolean;
    connected: boolean;
    authToken?: string | null;
  },
) {
  const ttsAuthToken = antiIdleOptions?.authToken ?? null;
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [ttsError, setTtsError] = useState<string | null>(null);

  const isSpeakingRef = useRef<boolean>(false);
  const clockOffsetRef = useRef<number>(0);

  const lastSpokenRoundIdRef = useRef<number>(0);
  const lastSpokenRevealKeyRef = useRef<string>('');
  const lastSpokenAnnouncementIdRef = useRef<number>(0);
  const lastTickSecondRef = useRef<number>(-1);
  const lastTickRoundIdRef = useRef<number>(-1);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const fetchTimeoutRef = useRef<number | null>(null);
  const revealDelayTimerRef = useRef<number | null>(null);
  const blobCacheRef = useRef<Map<string, Blob>>(new Map());
  const inFlightPrefetchRef = useRef<Map<string, Promise<Blob | null>>>(new Map());
  const pendingPlaybackRef = useRef<{ text: string; mode: QuizTtsMode } | null>(null);
  const requestSeqRef = useRef<number>(0);

  const updateSpeaking = useCallback((speaking: boolean) => {
    isSpeakingRef.current = speaking;
    setIsSpeaking(speaking);
    setGameShowMusicDucked(speaking);
  }, []);

  // Keep client-server clock offset synced whenever quiz state arrives
  useEffect(() => {
    clockOffsetRef.current = computeServerClockOffsetMs(quiz.serverNow, Date.now());
  }, [quiz.serverNow]);

  const clearRevealDelay = useCallback(() => {
    if (revealDelayTimerRef.current !== null) {
      window.clearTimeout(revealDelayTimerRef.current);
      revealDelayTimerRef.current = null;
    }
  }, []);

  const clearFetchTimeout = useCallback(() => {
    if (fetchTimeoutRef.current !== null) {
      window.clearTimeout(fetchTimeoutRef.current);
      fetchTimeoutRef.current = null;
    }
  }, []);

  const stopPlayback = useCallback(() => {
    requestSeqRef.current += 1;
    clearRevealDelay();
    clearFetchTimeout();
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    if (audioRef.current) {
      try {
        audioRef.current.pause();
        audioRef.current.currentTime = 0;
      } catch {
        // Ignore media stop error
      }
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speech cancel error
      }
    }
    updateSpeaking(false);
  }, [clearFetchTimeout, clearRevealDelay, updateSpeaking]);

  const waitUntil = useCallback(
    (targetPerfMs: number, seq: number): Promise<boolean> => {
      const remaining = Math.ceil(targetPerfMs - performance.now());
      if (remaining <= 0) {
        return Promise.resolve(seq === requestSeqRef.current);
      }
      return new Promise((resolve) => {
        clearRevealDelay();
        revealDelayTimerRef.current = window.setTimeout(() => {
          revealDelayTimerRef.current = null;
          resolve(seq === requestSeqRef.current);
        }, remaining);
      });
    },
    [clearRevealDelay],
  );

  const playBlob = useCallback(
    async (blob: Blob, fallbackMeta: { text: string; mode: QuizTtsMode }, seq: number) => {
      if (seq !== requestSeqRef.current) return;

      if (audioRef.current) {
        try {
          audioRef.current.pause();
        } catch {
          // Ignore pause error
        }
      }
      if (audioUrlRef.current) {
        URL.revokeObjectURL(audioUrlRef.current);
      }

      const objectUrl = URL.createObjectURL(blob);
      audioUrlRef.current = objectUrl;
      const audio = new Audio(objectUrl);
      audioRef.current = audio;

      audio.onended = () => {
        if (audioRef.current === audio) {
          audioRef.current = null;
          updateSpeaking(false);
        }
        if (audioUrlRef.current === objectUrl) {
          URL.revokeObjectURL(objectUrl);
          audioUrlRef.current = null;
        }
      };
      audio.onerror = () => {
        if (audioRef.current === audio) {
          audioRef.current = null;
          updateSpeaking(false);
        }
        if (audioUrlRef.current === objectUrl) {
          URL.revokeObjectURL(objectUrl);
          audioUrlRef.current = null;
        }
      };

      try {
        updateSpeaking(true);
        await audio.play();
        setAutoplayBlocked(false);
        pendingPlaybackRef.current = null;
      } catch (err) {
        updateSpeaking(false);
        const name = err instanceof Error ? err.name : '';
        if (name === 'NotAllowedError') {
          pendingPlaybackRef.current = fallbackMeta;
          setAutoplayBlocked(true);
        } else {
          // Non-autoplay playback error (e.g. corrupt codec/stream): fall back cleanly
          speakWithBrowserFallback(fallbackMeta.text, fallbackMeta.mode, updateSpeaking);
        }
      }
    },
    [updateSpeaking],
  );

  const cacheAudioBlob = useCallback((cacheKey: string, blob: Blob) => {
    if (blobCacheRef.current.size >= MAX_CLIENT_AUDIO_CACHE) {
      const oldest = blobCacheRef.current.keys().next().value;
      if (oldest) blobCacheRef.current.delete(oldest);
    }
    blobCacheRef.current.set(cacheKey, blob);
  }, []);

  const prefetchTtsBlob = useCallback(
    (text: string, mode: QuizTtsMode) => {
      const cleanText = text.trim();
      if (!cleanText) return;
      const cacheKey = `${voice}::${mode}::${cleanText}`;
      if (blobCacheRef.current.has(cacheKey) || inFlightPrefetchRef.current.has(cacheKey)) {
        return;
      }

      const promise = (async (): Promise<Blob | null> => {
        const controller = new AbortController();
        const tid = window.setTimeout(() => controller.abort(), CLIENT_TTS_FETCH_TIMEOUT_MS);
        try {
          const headers: Record<string, string> = {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
          };
          if (ttsAuthToken) {
            headers.Authorization = `Bearer ${ttsAuthToken}`;
          }
          const res = await fetch('/api/tts', {
            method: 'POST',
            credentials: 'include',
            headers,
            body: JSON.stringify({ text: cleanText, voice, mode }),
            signal: controller.signal,
          });
          if (!res.ok) return null;
          const blob = await res.blob();
          if (blob.size > 0) {
            cacheAudioBlob(cacheKey, blob);
            return blob;
          }
          return null;
        } catch {
          return null;
        } finally {
          window.clearTimeout(tid);
          inFlightPrefetchRef.current.delete(cacheKey);
        }
      })();

      inFlightPrefetchRef.current.set(cacheKey, promise);
    },
    [voice, cacheAudioBlob, ttsAuthToken],
  );

  const speakWithFreeMaleTts = useCallback(
    async (text: string, mode: QuizTtsMode, minStartDelayMs = 0) => {
      const cleanText = text.trim();
      if (!cleanText) return;

      stopPlayback();
      const seq = requestSeqRef.current;
      const earliestPlayAt =
        minStartDelayMs > 0 ? performance.now() + minStartDelayMs : performance.now();
      const cacheKey = `${voice}::${mode}::${cleanText}`;

      const cachedBlob = blobCacheRef.current.get(cacheKey);
      if (cachedBlob) {
        setTtsError(null);
        const stillCurrent = await waitUntil(earliestPlayAt, seq);
        if (!stillCurrent) return;
        await playBlob(cachedBlob, { text: cleanText, mode }, seq);
        return;
      }

      // Reuse already-started background prefetch if one is in flight for this exact text
      const pendingPrefetch = inFlightPrefetchRef.current.get(cacheKey);
      if (pendingPrefetch) {
        const prefetchedBlob = await pendingPrefetch;
        if (seq !== requestSeqRef.current) return;
        if (prefetchedBlob) {
          setTtsError(null);
          const stillCurrent = await waitUntil(earliestPlayAt, seq);
          if (!stillCurrent) return;
          await playBlob(prefetchedBlob, { text: cleanText, mode }, seq);
          return;
        }
      }

      const controller = new AbortController();
      abortRef.current = controller;
      let timedOut = false;
      clearFetchTimeout();
      fetchTimeoutRef.current = window.setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, CLIENT_TTS_FETCH_TIMEOUT_MS);

      try {
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        };
        if (ttsAuthToken) {
          headers.Authorization = `Bearer ${ttsAuthToken}`;
        }
        const res = await fetch('/api/tts', {
          method: 'POST',
          credentials: 'include',
          headers,
          body: JSON.stringify({
            text: cleanText,
            voice,
            mode,
          }),
          signal: controller.signal,
        });
        clearFetchTimeout();

        if (seq !== requestSeqRef.current) return;

        if (!res.ok) {
          const stillCurrent = await waitUntil(earliestPlayAt, seq);
          if (!stillCurrent) return;
          const usedFallback = speakWithBrowserFallback(cleanText, mode, updateSpeaking);
          if (!usedFallback) {
            setTtsError('Não foi possível reproduzir a narração agora. Tente novamente.');
          }
          return;
        }

        const blob = await res.blob();
        if (seq !== requestSeqRef.current) return;

        cacheAudioBlob(cacheKey, blob);
        setTtsError(null);

        const stillCurrent = await waitUntil(earliestPlayAt, seq);
        if (!stillCurrent) return;

        await playBlob(blob, { text: cleanText, mode }, seq);
      } catch (err) {
        clearFetchTimeout();
        if (seq !== requestSeqRef.current) return;
        if (err instanceof Error && err.name === 'AbortError' && !timedOut) return;

        const stillCurrent = await waitUntil(earliestPlayAt, seq);
        if (!stillCurrent) return;

        const usedFallback = speakWithBrowserFallback(cleanText, mode, updateSpeaking);
        if (!usedFallback) {
          setTtsError('Não foi possível reproduzir a narração no momento.');
        }
      }
    },
    [
      voice,
      ttsAuthToken,
      stopPlayback,
      clearFetchTimeout,
      waitUntil,
      playBlob,
      updateSpeaking,
      cacheAudioBlob,
    ],
  );

  const unlockAudio = useCallback(() => {
    primeQuizSoundEffects();
    if (enabled) {
      startGameShowMusic();
    }
    setAutoplayBlocked(false);
    const pending = pendingPlaybackRef.current;
    if (pending && enabled) {
      pendingPlaybackRef.current = null;
      void speakWithFreeMaleTts(pending.text, pending.mode);
    }
  }, [enabled, speakWithFreeMaleTts]);

  // Keep continuous TV Game Show background music running non-stop whenever audio is enabled
  useEffect(() => {
    if (!enabled) {
      stopGameShowMusic();
      return;
    }
    startGameShowMusic();
    const handleGesture = () => {
      primeQuizSoundEffects();
      startGameShowMusic();
      if (autoplayBlocked) {
        unlockAudio();
      }
    };
    window.addEventListener('pointerdown', handleGesture, { once: true });
    window.addEventListener('keydown', handleGesture, { once: true });
    return () => {
      window.removeEventListener('pointerdown', handleGesture);
      window.removeEventListener('keydown', handleGesture);
    };
  }, [autoplayBlocked, enabled, unlockAudio]);

  // Stop audio when muted or unmounted
  useEffect(() => {
    if (!enabled) {
      pendingPlaybackRef.current = null;
      setAutoplayBlocked(false);
      stopPlayback();
      stopGameShowMusic();
    }
  }, [enabled, stopPlayback]);

  useEffect(() => {
    return () => {
      stopPlayback();
      stopGameShowMusic();
    };
  }, [stopPlayback]);

  // Play crisp clock tick sound every second while a 30s quiz question timer is running,
  // locked to server clock and gently ducked while the narrator is speaking.
  useEffect(() => {
    if (!enabled || quiz.phase !== 'question' || !quiz.roundActive || !quiz.roundEndsAt) {
      return;
    }

    if (lastTickRoundIdRef.current !== quiz.roundId) {
      lastTickRoundIdRef.current = quiz.roundId;
      lastTickSecondRef.current = -1;
    }

    const endsAt = quiz.roundEndsAt;
    const maxSec = quiz.roundDurationSec;

    const tickCheck = () => {
      const syncedNow = Date.now() + clockOffsetRef.current;
      const remainingMs = Math.max(0, endsAt - syncedNow);
      const remainingSec = Math.ceil(remainingMs / 1000);
      if (
        remainingSec >= 1 &&
        remainingSec <= maxSec &&
        remainingSec !== lastTickSecondRef.current
      ) {
        lastTickSecondRef.current = remainingSec;
        playTimerTickSound(remainingSec <= 5, isSpeakingRef.current);
      }
    };

    tickCheck();
    const intervalId = window.setInterval(tickCheck, 120);
    return () => window.clearInterval(intervalId);
  }, [enabled, quiz.phase, quiz.roundActive, quiz.roundEndsAt, quiz.roundId, quiz.roundDurationSec]);

  // Stop active voice playback immediately when quiz returns to idle (e.g. auto-paused at 0 viewers)
  useEffect(() => {
    if (quiz.phase === 'idle') {
      stopPlayback();
    }
  }, [quiz.phase, stopPlayback]);

  // Anti-idle live voice invitations while waiting for viewers on a connected live
  // (continuous TV game-show background music already plays non-stop in the background)
  const antiIdleEnabled = antiIdleOptions?.enabled ?? true;
  const antiIdleSoundEnabled = antiIdleOptions?.soundEnabled ?? true;
  const isLiveConnected = antiIdleOptions?.connected ?? false;

  useEffect(() => {
    if (!enabled || !antiIdleEnabled || !antiIdleSoundEnabled || quiz.phase !== 'idle') {
      return;
    }

    let voiceStep = 0;
    let voiceTimer: number | null = null;
    if (isLiveConnected && quiz.waitingForViewers) {
      voiceTimer = window.setInterval(() => {
        if (!isSpeakingRef.current) {
          void speakWithFreeMaleTts(buildAntiIdleInvitationSpeech(voiceStep), 'ranking');
          voiceStep += 1;
        }
      }, 28_000);
    }

    return () => {
      if (voiceTimer !== null) {
        window.clearInterval(voiceTimer);
      }
    };
  }, [
    enabled,
    antiIdleEnabled,
    antiIdleSoundEnabled,
    isLiveConnected,
    quiz.phase,
    quiz.waitingForViewers,
    speakWithFreeMaleTts,
  ]);

  // Prefetch next question audio ahead of time during idle, reveal (10s pause), and intermission
  // so narrator playback starts immediately with ~0ms latency when the question appears.
  useEffect(() => {
    if (!enabled) return;
    if (quiz.phase === 'idle' && quiz.activeQuestion?.question) {
      prefetchTtsBlob(buildQuestionSpeechText(quiz.activeQuestion), 'question');
    } else if (
      (quiz.phase === 'reveal' || quiz.phase === 'intermission') &&
      quiz.upcomingQuestionText
    ) {
      prefetchTtsBlob(quiz.upcomingQuestionText, 'question');
    }
  }, [
    enabled,
    quiz.phase,
    quiz.activeQuestion,
    quiz.upcomingQuestionText,
    prefetchTtsBlob,
  ]);

  // 1. Speak ONLY the question whenever a new question round starts
  useEffect(() => {
    if (!enabled) {
      lastSpokenRoundIdRef.current = quiz.roundId;
      return;
    }
    if (
      quiz.phase === 'question' &&
      quiz.roundId > 0 &&
      quiz.roundId !== lastSpokenRoundIdRef.current
    ) {
      lastSpokenRoundIdRef.current = quiz.roundId;
      void speakWithFreeMaleTts(
        buildQuestionSpeechText(
          quiz.activeQuestion,
          quiz.batteryIndex,
          quiz.batterySize,
          quiz.giftOrder,
        ),
        'question',
      );
    }
  }, [
    enabled,
    quiz.phase,
    quiz.roundId,
    quiz.activeQuestion,
    quiz.batteryIndex,
    quiz.batterySize,
    quiz.giftOrder,
    speakWithFreeMaleTts,
  ]);

  // 2. Ring alarm clock ("despertador") when time expires AND prefetch Villain TTS in parallel
  // so reaction speech begins immediately when the 950ms alarm completes.
  useEffect(() => {
    const revealKey =
      quiz.phase === 'reveal' && quiz.revealed && quiz.villainReaction
        ? `${quiz.roundId}-${quiz.activeQuestion.id}-${quiz.lastOutcome ?? 'none'}`
        : '';

    if (!enabled) {
      if (revealKey) lastSpokenRevealKeyRef.current = revealKey;
      return;
    }
    if (!revealKey || !quiz.villainReaction) return;
    if (revealKey === lastSpokenRevealKeyRef.current) return;
    lastSpokenRevealKeyRef.current = revealKey;

    const mode: QuizTtsMode =
      quiz.villainReaction.mood === 'angry' ? 'villain_angry' : 'villain_happy';
    const reactionText = quiz.villainReaction.text;

    // Fetch TTS in parallel while the 950ms alarm clock rings so zero time is wasted
    void speakWithFreeMaleTts(reactionText, mode, ALARM_CLOCK_DURATION_MS);
    playAlarmClockSound();
  }, [
    enabled,
    quiz.phase,
    quiz.revealed,
    quiz.roundId,
    quiz.activeQuestion.id,
    quiz.lastOutcome,
    quiz.villainReaction,
    speakWithFreeMaleTts,
  ]);

  // 3. Speak Top Rankings shoutout + ask viewers to follow leaders during 1-minute intermission
  useEffect(() => {
    if (!enabled) {
      if (quiz.rankingAnnouncement) {
        lastSpokenAnnouncementIdRef.current = quiz.rankingAnnouncement.id;
      }
      return;
    }
    if (quiz.phase !== 'intermission' || !quiz.rankingAnnouncement) return;
    if (quiz.rankingAnnouncement.id === lastSpokenAnnouncementIdRef.current) return;
    lastSpokenAnnouncementIdRef.current = quiz.rankingAnnouncement.id;

    void speakWithFreeMaleTts(quiz.rankingAnnouncement.text, 'ranking');
  }, [enabled, quiz.phase, quiz.rankingAnnouncement, speakWithFreeMaleTts]);

  const speakCurrentQuestion = useCallback(() => {
    primeQuizSoundEffects();
    void speakWithFreeMaleTts(
      buildQuestionSpeechText(
        quiz.activeQuestion,
        quiz.batteryIndex,
        quiz.batterySize,
        quiz.giftOrder,
      ),
      'question',
    );
  }, [quiz.activeQuestion, quiz.batteryIndex, quiz.batterySize, quiz.giftOrder, speakWithFreeMaleTts]);

  const speakCurrentAnnouncement = useCallback(() => {
    if (!quiz.rankingAnnouncement) return;
    primeQuizSoundEffects();
    void speakWithFreeMaleTts(quiz.rankingAnnouncement.text, 'ranking');
  }, [quiz.rankingAnnouncement, speakWithFreeMaleTts]);

  return {
    speakCurrentQuestion,
    speakCurrentAnnouncement,
    unlockAudio,
    isSpeaking,
    autoplayBlocked,
    ttsError,
  };
}
