import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  Radio,
  RefreshCw,
  Smartphone,
  Sparkles,
  Tv,
} from 'lucide-react';
import {
  TIKTOK_LIVE_CAPTURE_GAMES,
  type TikTokLiveCaptureConfig,
  type TikTokLiveCaptureGameId,
  buildGameLiveBroadcastUrl,
  buildTikTokLiveCaptureUrl,
  copyLiveUrlToClipboard,
  sanitizeLiveCaptureConfig,
} from '../utils/liveCaptureHelpers';
import { Button } from './ui/primitives';

interface TikTokLiveCapturePanelProps {
  authToken?: string | null;
  activeUsername: string;
  onOpenGame?: (gameId: TikTokLiveCaptureGameId) => void;
}

export function TikTokLiveCapturePanel({
  authToken = null,
  activeUsername,
  onOpenGame,
}: TikTokLiveCapturePanelProps) {
  const [config, setConfig] = useState<TikTokLiveCaptureConfig>(() =>
    sanitizeLiveCaptureConfig({
      activeGameId: 'battle-tiktok',
      tiktokUsername: activeUsername,
    }),
  );
  const [savingGameId, setSavingGameId] = useState<TikTokLiveCaptureGameId | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [previewNonce, setPreviewNonce] = useState(0);

  const origin = useMemo(() => {
    if (typeof window !== 'undefined' && window.location?.origin) {
      return window.location.origin;
    }
    return 'https://leveluplive.com.br';
  }, []);

  const effectiveUsername = useMemo(() => {
    const cleanProp = (activeUsername || '').trim().replace(/^@+/, '');
    if (cleanProp && cleanProp !== 'leveluplive') return cleanProp;
    return config.tiktokUsername;
  }, [activeUsername, config.tiktokUsername]);

  useEffect(() => {
    let active = true;
    const query = effectiveUsername ? `?u=${encodeURIComponent(effectiveUsername)}` : '';
    void fetch(`/api/live-capture/config${query}`, {
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { ok?: boolean; config?: unknown } | null) => {
        if (!active || !data?.ok || !data.config) return;
        setConfig(sanitizeLiveCaptureConfig(data.config));
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [authToken, effectiveUsername]);

  const handleSelectActiveGame = useCallback(
    async (nextGameId: TikTokLiveCaptureGameId) => {
      const previousConfig = config;
      setSavingGameId(nextGameId);
      setSaveError(null);
      setConfig((prev) => ({
        ...prev,
        activeGameId: nextGameId,
        tiktokUsername: effectiveUsername || prev.tiktokUsername,
        updatedAt: Date.now(),
      }));

      try {
        const res = await fetch('/api/live-capture/config', {
          method: 'PUT',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          body: JSON.stringify({
            activeGameId: nextGameId,
            tiktokUsername: effectiveUsername,
          }),
        });
        const data = (await res.json().catch(() => null)) as {
          ok?: boolean;
          config?: unknown;
          error?: string;
        } | null;
        if (!res.ok || !data?.ok) {
          setConfig(previousConfig);
          setSaveError(
            data?.error ||
              'Não foi possível salvar o jogo ativo no link de captura. Tente novamente.',
          );
          return;
        }
        if (data.config) {
          setConfig(sanitizeLiveCaptureConfig(data.config));
        }
      } catch {
        setConfig(previousConfig);
        setSaveError('Falha de comunicação ao salvar o jogo ativo. Verifique sua conexão.');
      } finally {
        setSavingGameId(null);
        setPreviewNonce((n) => n + 1);
      }
    },
    [authToken, config, effectiveUsername],
  );

  const handleCopyUrl = useCallback(async (key: string, url: string) => {
    const ok = await copyLiveUrlToClipboard(url);
    if (!ok) {
      setSaveError('Não foi possível copiar automaticamente. Toque e segure o link no campo para copiar.');
      return;
    }
    setSaveError(null);
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((curr) => (curr === key ? null : curr));
    }, 2400);
  }, []);

  const dynamicStreamUrl = useMemo(
    () =>
      buildTikTokLiveCaptureUrl({
        origin,
        mode: 'dynamic',
        tiktokUsername: effectiveUsername,
      }),
    [effectiveUsername, origin],
  );

  const activeCatalogItem = useMemo(
    () =>
      TIKTOK_LIVE_CAPTURE_GAMES.find((g) => g.id === config.activeGameId) ||
      TIKTOK_LIVE_CAPTURE_GAMES[0],
    [config.activeGameId],
  );

  return (
    <section
      aria-label="Painel TikTok Live Capture — Fonte de Navegador 9:16"
      data-testid="tiktok-live-capture-panel"
      className="rounded-2xl border border-cyan-400/35 bg-gradient-to-br from-[#0B1325] via-[#121726] to-[#131C31] p-4 sm:p-6 shadow-xl shadow-black/40 space-y-5"
    >
      {/* Top Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 rounded-lg border border-cyan-400/40 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-extrabold uppercase tracking-wider text-cyan-200">
            <Radio className="w-3.5 h-3.5 text-cyan-300 animate-pulse" aria-hidden="true" />
            <span>TikTok Live Capture · Browser Source 9:16 (1080×1920)</span>
          </div>
          <h2 className="font-display text-lg sm:text-2xl font-black tracking-tight text-white">
            Transmissão Direta para o TikTok LIVE Studio (Sem OBS)
          </h2>
          <p className="text-xs sm:text-sm text-slate-300 max-w-3xl leading-relaxed">
            Copie o link exclusivo abaixo e cole diretamente como{' '}
            <strong className="text-white">Fonte de Navegador (Browser Source / Link)</strong> no{' '}
            <strong className="text-white">TikTok LIVE Studio</strong> em resolução vertical{' '}
            <strong className="text-cyan-300">1080×1920 (9:16)</strong>. O link abre somente a tela
            limpa do jogo, sem menus, cabeçalhos, rodapés ou bloqueios.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0 w-full lg:w-auto">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            data-testid="live-capture-toggle-preview-btn"
            onClick={() => setShowPreview((v) => !v)}
            className="w-full sm:w-auto min-h-[44px] px-3.5 border-cyan-400/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-100 cursor-pointer"
          >
            {showPreview ? (
              <>
                <EyeOff className="w-4 h-4 text-cyan-300" aria-hidden="true" />
                Ocultar Prévia 9:16
              </>
            ) : (
              <>
                <Eye className="w-4 h-4 text-cyan-300" aria-hidden="true" />
                Visualizar Transmissão 9:16
              </>
            )}
          </Button>
        </div>
      </div>

      {saveError && (
        <div
          role="alert"
          data-testid="live-capture-save-error"
          className="rounded-xl border border-rose-500/40 bg-rose-950/50 px-4 py-2.5 text-xs font-medium text-rose-200"
        >
          {saveError}
        </div>
      )}

      {/* Dynamic Stream Master Link + Active Game Switcher */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Left: Dynamic Channel Link (troca o jogo em tempo real sem mudar o link) */}
        <div className="lg:col-span-7 rounded-xl border border-white/12 bg-[#090C15]/90 p-4 flex flex-col justify-between gap-3">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
                <Tv className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Link Dinâmico Principal (Troca de Jogo em Tempo Real)
              </span>
              <span className="text-[11px] font-mono font-bold text-cyan-300">
                Jogo no Ar: {activeCatalogItem.title}
              </span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Use este link no TikTok LIVE Studio para alternar entre{' '}
              <strong className="text-white">Batle Tik Tok</strong>,{' '}
              <strong className="text-white">Torre da Comunidade</strong> e{' '}
              <strong className="text-white">Torre Espiral 3D</strong> a qualquer momento sem
              precisar trocar o endereço na live.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
            <input
              type="text"
              readOnly
              inputMode="none"
              aria-label="URL pública dinâmica para TikTok LIVE Studio"
              data-testid="live-capture-dynamic-url-input"
              value={dynamicStreamUrl}
              onFocus={(e) => e.currentTarget.select()}
              onClick={(e) => e.currentTarget.select()}
              className="flex-1 min-w-0 min-h-[44px] h-11 px-3 rounded-xl border border-white/15 bg-[#040711] font-mono text-base sm:text-xs text-cyan-200 select-all focus:outline-none focus:border-cyan-400"
            />
            <button
              type="button"
              data-testid="live-capture-copy-dynamic-btn"
              onClick={() => handleCopyUrl('dynamic-stream', dynamicStreamUrl)}
              className="inline-flex items-center justify-center gap-2 min-h-[44px] h-auto py-2.5 px-4 rounded-xl bg-gradient-to-r from-cyan-400 to-emerald-400 hover:brightness-110 text-slate-950 text-xs font-black tracking-wide uppercase transition-all shadow-lg shadow-cyan-950/50 cursor-pointer shrink-0 text-center"
            >
              {copiedKey === 'dynamic-stream' ? (
                <>
                  <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>LINK COPIADO!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>COPIAR LINK PARA TIKTOK LIVE</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Right: Real-time Active Game Switcher */}
        <div className="lg:col-span-5 rounded-xl border border-white/12 bg-[#090C15]/90 p-4 flex flex-col justify-between gap-3">
          <div className="space-y-1">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Alternar Jogo Ativo na Transmissão
            </span>
            <p className="text-xs text-slate-400">
              Clique em um jogo abaixo para enviá-lo imediatamente ao Link Dinâmico em tela 9:16:
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
            {TIKTOK_LIVE_CAPTURE_GAMES.map((item) => {
              const isSelected = config.activeGameId === item.id;
              const isSaving = savingGameId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  data-testid={`live-capture-switch-${item.id}`}
                  onClick={() => void handleSelectActiveGame(item.id)}
                  className={`w-full min-h-[44px] px-3 py-2.5 rounded-xl border text-left transition-all flex items-center justify-between gap-2 cursor-pointer ${
                    isSelected
                      ? 'border-emerald-400/70 bg-emerald-500/15 text-white shadow-[0_0_15px_rgba(16,185,129,0.2)]'
                      : 'border-white/10 bg-white/[0.03] hover:bg-white/[0.07] text-slate-300'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold truncate">{item.title}</p>
                    <p className="text-[11px] text-slate-400 truncate">{item.subtitle}</p>
                  </div>
                  <span
                    className={`shrink-0 px-2 py-0.5 rounded-md text-[10px] font-black uppercase tracking-wider ${
                      isSelected
                        ? 'bg-emerald-400 text-slate-950'
                        : 'bg-white/10 text-slate-300'
                    }`}
                  >
                    {isSaving ? 'Ativando...' : isSelected ? 'NO AR' : 'Ativar'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Individual Exclusive URLs per Game */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        {TIKTOK_LIVE_CAPTURE_GAMES.map((item) => {
          const directUrl = buildGameLiveBroadcastUrl({
            origin,
            gameId: item.id,
            tiktokUsername: effectiveUsername,
          });
          const copyId = `direct-${item.id}`;
          const isCopied = copiedKey === copyId;

          return (
            <div
              key={item.id}
              data-testid={`live-capture-card-${item.id}`}
              className="rounded-xl border border-white/10 bg-[#090C15]/75 p-3.5 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-display text-sm font-black text-white">{item.title}</h3>
                  <span className="text-[10px] font-mono font-bold text-cyan-300 bg-cyan-500/15 border border-cyan-400/30 px-2 py-0.5 rounded-md shrink-0">
                    9:16 · 1080×1920
                  </span>
                </div>
                <p className="font-mono text-[11px] text-slate-400 truncate" title={directUrl}>
                  {directUrl}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  data-testid={`live-capture-copy-${item.id}`}
                  onClick={() => handleCopyUrl(copyId, directUrl)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] px-3 rounded-xl border border-cyan-400/45 bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-100 text-xs sm:text-[11px] font-extrabold uppercase tracking-wide transition-colors cursor-pointer"
                >
                  {isCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
                      <span>LINK COPIADO!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5 text-cyan-300 shrink-0" aria-hidden="true" />
                      <span className="sm:hidden">COPIAR LINK</span>
                      <span className="hidden sm:inline">COPIAR LINK PARA TIKTOK LIVE</span>
                    </>
                  )}
                </button>

                {onOpenGame && (
                  <button
                    type="button"
                    onClick={() => onOpenGame(item.id)}
                    className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[38px] px-3 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-slate-200 text-xs sm:text-[11px] font-bold transition-colors cursor-pointer shrink-0"
                  >
                    Painel
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Live 9:16 Preview Area */}
      {showPreview && (
        <div
          data-testid="live-capture-preview-container"
          className="rounded-2xl border border-cyan-400/35 bg-[#040711] p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div className="flex items-center gap-2 min-w-0">
              <Smartphone className="w-4 h-4 text-cyan-300 shrink-0" aria-hidden="true" />
              <span className="text-xs sm:text-sm font-extrabold text-white">
                Pré-visualização em Tempo Real — Formato Vertical 9:16 (1080×1920)
              </span>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <button
                type="button"
                onClick={() => setPreviewNonce((n) => n + 1)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] px-3.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-xs font-bold text-slate-200 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                Atualizar Prévia
              </button>
            </div>
          </div>

          <div className="flex justify-center">
            <div className="relative w-full max-w-[280px] sm:max-w-[340px] aspect-[9/16] rounded-2xl overflow-hidden border-2 border-cyan-400/45 shadow-[0_0_40px_rgba(34,211,238,0.2)] bg-[#03050C]">
              <iframe
                key={`${config.activeGameId}-${previewNonce}`}
                title="Prévia TikTok Live Capture 9:16"
                src={`${dynamicStreamUrl}${dynamicStreamUrl.includes('?') ? '&' : '?'}preview=${previewNonce}`}
                className="pointer-events-none sm:pointer-events-auto w-full h-full border-0"
                allow="autoplay; fullscreen"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
