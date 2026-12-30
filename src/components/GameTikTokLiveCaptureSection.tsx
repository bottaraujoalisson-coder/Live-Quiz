import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Radio,
  RefreshCw,
  Smartphone,
} from 'lucide-react';
import type { LiveConnectionStatus } from '../types/tiktok';
import {
  type TikTokLiveCaptureGameId,
  buildGameLiveBroadcastUrl,
  copyLiveUrlToClipboard,
  getCaptureGameMeta,
} from '../utils/liveCaptureHelpers';

export interface GameTikTokLiveCaptureSectionProps {
  gameId: TikTokLiveCaptureGameId;
  activeUsername?: string | null;
  accountId?: string | null;
  status?: LiveConnectionStatus;
}

export function GameTikTokLiveCaptureSection({
  gameId,
  activeUsername,
  accountId,
  status,
}: GameTikTokLiveCaptureSectionProps) {
  const [copiedSource, setCopiedSource] = useState<'primary' | 'field' | null>(null);
  const [copyError, setCopyError] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewNonce, setPreviewNonce] = useState(0);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [showStudioGuide, setShowStudioGuide] = useState(false);

  const copyTimerRef = useRef<number | null>(null);
  const previewTimeoutRef = useRef<number | null>(null);
  const urlInputRef = useRef<HTMLInputElement | null>(null);

  const meta = useMemo(() => getCaptureGameMeta(gameId), [gameId]);

  const origin = useMemo(() => {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return window.location.origin;
    }
    return 'https://leveluplive.com.br';
  }, []);

  const liveUrl = useMemo(
    () =>
      buildGameLiveBroadcastUrl({
        origin,
        gameId,
        tiktokUsername: activeUsername,
        accountId,
      }),
    [origin, gameId, activeUsername, accountId],
  );

  const previewIframeSrc = useMemo(() => {
    const separator = liveUrl.includes('?') ? '&' : '?';
    return `${liveUrl}${separator}preview=${previewNonce}`;
  }, [liveUrl, previewNonce]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (previewTimeoutRef.current !== null) {
        window.clearTimeout(previewTimeoutRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!previewOpen) {
      setPreviewLoading(false);
      setPreviewFailed(false);
      if (previewTimeoutRef.current !== null) {
        window.clearTimeout(previewTimeoutRef.current);
        previewTimeoutRef.current = null;
      }
      return;
    }

    setPreviewLoading(true);
    setPreviewFailed(false);
    if (previewTimeoutRef.current !== null) {
      window.clearTimeout(previewTimeoutRef.current);
    }
    previewTimeoutRef.current = window.setTimeout(() => {
      setPreviewLoading((stillLoading) => {
        if (stillLoading) {
          setPreviewFailed(true);
        }
        return false;
      });
    }, 15_000);

    return () => {
      if (previewTimeoutRef.current !== null) {
        window.clearTimeout(previewTimeoutRef.current);
        previewTimeoutRef.current = null;
      }
    };
  }, [previewOpen, previewNonce, liveUrl]);

  const handleCopy = useCallback(
    async (source: 'primary' | 'field') => {
      const ok = await copyLiveUrlToClipboard(liveUrl);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      if (ok) {
        setCopyError(false);
        setCopiedSource(source);
        copyTimerRef.current = window.setTimeout(() => {
          setCopiedSource(null);
        }, 3200);
      } else {
        setCopyError(true);
        urlInputRef.current?.focus();
        urlInputRef.current?.select();
        copyTimerRef.current = window.setTimeout(() => {
          setCopyError(false);
        }, 3600);
      }
    },
    [liveUrl],
  );

  const handleTogglePreview = useCallback(() => {
    setPreviewOpen((prev) => {
      const next = !prev;
      if (next) {
        setPreviewNonce((n) => n + 1);
      }
      return next;
    });
  }, []);

  const handleReloadPreview = useCallback(() => {
    setPreviewFailed(false);
    setPreviewLoading(true);
    setPreviewNonce((n) => n + 1);
  }, []);

  const isCopied = copiedSource !== null;

  return (
    <section
      aria-label={`Transmitir ${meta.title} no TikTok LIVE`}
      data-testid={`game-tiktok-live-section-${gameId}`}
      className="rounded-2xl border border-white/10 bg-[#161D31] p-4 sm:p-5 shadow-lg shadow-black/35 space-y-4"
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-white/10 pb-3.5">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.14em] text-[#FF2A54]">
              <Radio className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              TIKTOK LIVE CAPTURE
            </span>
            <span className="text-slate-600" aria-hidden="true">
              •
            </span>
            <span className="font-mono text-[11px] font-semibold text-cyan-300 tabular-nums">
              9:16 · 1080×1920
            </span>
            {status === 'connected' && (
              <>
                <span className="text-slate-600" aria-hidden="true">
                  •
                </span>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-300">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                  Live conectada
                </span>
              </>
            )}
          </div>
          <h2 className="font-display text-base sm:text-lg font-black tracking-tight text-white uppercase">
            TRANSMITIR NO TIKTOK LIVE
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            Link exclusivo e permanente do jogo <strong className="text-slate-200">{meta.title}</strong> para adicionar como Fonte de Navegador (Browser Source) no TikTok LIVE Studio sem menus, cabeçalhos ou login.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2 w-full md:w-auto shrink-0">
          <button
            type="button"
            data-testid={`game-tiktok-copy-primary-${gameId}`}
            onClick={() => void handleCopy('primary')}
            className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[44px] py-2.5 px-4 rounded-xl text-xs font-extrabold uppercase tracking-wide transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
              isCopied
                ? 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                : 'bg-[#FF2A54] text-white hover:bg-[#e11d48]'
            }`}
          >
            {isCopied ? (
              <>
                <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>LINK COPIADO COM SUCESSO</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>COPIAR LINK PARA TIKTOK</span>
              </>
            )}
          </button>

          <button
            type="button"
            data-testid={`game-tiktok-preview-toggle-${gameId}`}
            onClick={handleTogglePreview}
            aria-expanded={previewOpen}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 min-h-[44px] py-2.5 px-4 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-slate-100 text-xs font-extrabold uppercase tracking-wide transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            {previewOpen ? (
              <>
                <EyeOff className="w-4 h-4 shrink-0 text-slate-300" aria-hidden="true" />
                <span>OCULTAR PRÉVIA</span>
              </>
            ) : (
              <>
                <Eye className="w-4 h-4 shrink-0 text-cyan-300" aria-hidden="true" />
                <span>VISUALIZAR TRANSMISSÃO</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Exclusive URL Read-Only Field + Dedicated Copy URL Button */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor={`tiktok-live-url-${gameId}`}
            className="text-[11px] font-bold uppercase tracking-wider text-slate-300"
          >
            URL exclusiva de transmissão ({meta.shortTitle})
          </label>
          <a
            href={liveUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid={`game-tiktok-open-external-${gameId}`}
            className="inline-flex items-center gap-1 min-h-[44px] sm:min-h-0 px-2.5 sm:px-0 -mr-2.5 sm:mr-0 rounded-lg text-xs sm:text-[11px] font-semibold text-cyan-300 hover:text-cyan-200 transition-colors"
          >
            <span>Abrir em nova aba</span>
            <ExternalLink className="w-3.5 h-3.5 sm:w-3 sm:h-3 shrink-0" aria-hidden="true" />
          </a>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <input
            ref={urlInputRef}
            id={`tiktok-live-url-${gameId}`}
            data-testid={`game-tiktok-url-input-${gameId}`}
            type="text"
            readOnly
            inputMode="none"
            value={liveUrl}
            onFocus={(e) => e.currentTarget.select()}
            onClick={(e) => e.currentTarget.select()}
            aria-label={`URL exclusiva de transmissão do jogo ${meta.title}`}
            className="flex-1 min-w-0 min-h-[44px] h-11 px-3.5 rounded-xl border border-white/15 bg-[#060A14] font-mono text-base sm:text-xs text-cyan-100 select-all focus:outline-none focus:border-cyan-400/70"
          />
          <button
            type="button"
            data-testid={`game-tiktok-copy-url-btn-${gameId}`}
            onClick={() => void handleCopy('field')}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl border border-cyan-400/35 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-100 text-xs font-bold transition-all active:scale-[0.98] touch-manipulation cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
          >
            {copiedSource === 'field' ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
                <span>Copiado</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
                <span>Copiar URL</span>
              </>
            )}
          </button>
        </div>

        <div
          role="status"
          aria-live="polite"
          className="min-h-[20px] flex flex-wrap items-center justify-between gap-2 text-xs"
        >
          {isCopied ? (
            <span
              data-testid={`game-tiktok-copied-indicator-${gameId}`}
              className="inline-flex items-center gap-1.5 font-bold text-emerald-300"
            >
              <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              LINK COPIADO COM SUCESSO — cole no TikTok LIVE Studio em Fonte de Navegador (1080×1920).
            </span>
          ) : copyError ? (
            <span className="inline-flex items-center gap-1.5 font-semibold text-amber-300">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Não foi possível copiar automaticamente. Toque e segure no campo acima (ou use Ctrl+C no PC) para copiar.
            </span>
          ) : (
            <span className="text-[11px] text-slate-400">
              Link permanente: continua funcionando após atualizar a página e não exige login na tela de transmissão.
            </span>
          )}

          <button
            type="button"
            onClick={() => setShowStudioGuide((v) => !v)}
            className="inline-flex items-center min-h-[44px] lg:min-h-0 px-2.5 lg:px-0 -ml-2.5 lg:ml-0 rounded-lg text-xs sm:text-[11px] font-semibold text-slate-300 hover:text-white underline underline-offset-4 cursor-pointer"
          >
            {showStudioGuide ? 'Ocultar passo a passo' : 'Como usar no TikTok LIVE Studio'}
          </button>
        </div>
      </div>

      {/* Collapsible Step-by-Step Guide */}
      {showStudioGuide && (
        <div className="rounded-xl border border-white/10 bg-[#070C18] p-3.5 space-y-2 ui-fade-up">
          <p className="text-xs font-extrabold uppercase tracking-wide text-white">
            Passo a passo — TikTok LIVE Studio (Browser Source 9:16)
          </p>
          <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs text-slate-300">
            <li className="rounded-lg border border-white/10 bg-white/[0.02] p-2.5">
              <span className="block font-mono text-[10px] font-bold text-cyan-300 mb-0.5">
                PASSO 1
              </span>
              Toque em <strong className="text-white">COPIAR LINK PARA TIKTOK</strong> acima.
            </li>
            <li className="rounded-lg border border-white/10 bg-white/[0.02] p-2.5">
              <span className="block font-mono text-[10px] font-bold text-cyan-300 mb-0.5">
                PASSO 2
              </span>
              No TikTok LIVE Studio, clique em <strong className="text-white">Adicionar fonte</strong> e escolha <strong className="text-white">Link / Navegador</strong>.
            </li>
            <li className="rounded-lg border border-white/10 bg-white/[0.02] p-2.5">
              <span className="block font-mono text-[10px] font-bold text-cyan-300 mb-0.5">
                PASSO 3
              </span>
              Cole a URL exclusiva deste jogo e configure a resolução para <strong className="text-white">1080 × 1920</strong> (9:16).
            </li>
            <li className="rounded-lg border border-white/10 bg-white/[0.02] p-2.5">
              <span className="block font-mono text-[10px] font-bold text-cyan-300 mb-0.5">
                PASSO 4
              </span>
              Use <strong className="text-white">VISUALIZAR TRANSMISSÃO</strong> para testar o enquadramento antes de entrar ao vivo.
            </li>
          </ol>
        </div>
      )}

      {/* Vertical 9:16 Broadcast Preview (Does NOT auto-start a live broadcast) */}
      {previewOpen && (
        <div
          data-testid={`game-tiktok-preview-panel-${gameId}`}
          className="rounded-xl border border-white/10 bg-[#050812] p-4 space-y-3 ui-fade-up"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-slate-200 font-bold">
              <Smartphone className="w-4 h-4 text-cyan-300 shrink-0" aria-hidden="true" />
              <span>Pré-visualização Vertical 9:16 (1080×1920) — {meta.title}</span>
            </div>
            <div className="grid grid-cols-2 sm:flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={handleReloadPreview}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] lg:min-h-[36px] px-3 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-bold text-slate-200 transition-all active:scale-[0.98] touch-manipulation cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Recarregar</span>
              </button>
              <a
                href={liveUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] lg:min-h-[36px] px-3 rounded-xl border border-cyan-400/35 bg-cyan-500/10 hover:bg-cyan-500/20 text-xs font-bold text-cyan-100 transition-all active:scale-[0.98] touch-manipulation"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Tela externa</span>
              </a>
            </div>
          </div>

          <p className="text-[11px] text-slate-400">
            Modo de pré-visualização: exibe exatamente o que será capturado no TikTok LIVE Studio, sem iniciar sua live automaticamente.
          </p>

          <div className="flex justify-center">
            <div className="relative w-full max-w-[280px] sm:max-w-[340px] aspect-[9/16] rounded-2xl border-2 border-white/15 bg-[#040712] overflow-hidden shadow-2xl shadow-black/70">
              {previewLoading && !previewFailed && (
                <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-[#040712]/90 px-4 text-center">
                  <div className="w-8 h-8 rounded-full border-2 border-[#FF2A54] border-t-transparent animate-spin" />
                  <span className="font-display text-xs font-bold uppercase tracking-wider text-slate-300">
                    Carregando prévia 9:16...
                  </span>
                </div>
              )}

              {previewFailed ? (
                <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[#040712] px-5 text-center">
                  <AlertTriangle className="w-8 h-8 text-amber-400" aria-hidden="true" />
                  <p className="text-xs font-bold text-white">
                    Não foi possível carregar a pré-visualização agora.
                  </p>
                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    Verifique sua conexão ou abra o link exclusivo em uma nova aba para testar diretamente.
                  </p>
                  <button
                    type="button"
                    onClick={handleReloadPreview}
                    className="inline-flex items-center justify-center gap-1.5 min-h-[44px] lg:min-h-[38px] px-4 rounded-xl bg-[#FF1E56] hover:bg-[#E01447] text-xs font-bold text-white cursor-pointer active:scale-[0.98] touch-manipulation"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Tentar novamente</span>
                  </button>
                </div>
              ) : (
                <iframe
                  key={`${gameId}-${previewNonce}`}
                  title={`Pré-visualização TikTok LIVE 9:16 — ${meta.title}`}
                  src={previewIframeSrc}
                  allow="autoplay; fullscreen"
                  onLoad={() => {
                    setPreviewLoading(false);
                    setPreviewFailed(false);
                    if (previewTimeoutRef.current !== null) {
                      window.clearTimeout(previewTimeoutRef.current);
                      previewTimeoutRef.current = null;
                    }
                  }}
                  onError={() => {
                    setPreviewLoading(false);
                    setPreviewFailed(true);
                  }}
                  className="pointer-events-none sm:pointer-events-auto w-full h-full border-0 bg-[#040712]"
                />
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
