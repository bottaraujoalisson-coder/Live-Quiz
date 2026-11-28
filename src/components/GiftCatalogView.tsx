import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Check,
  Copy,
  Download,
  Gem,
  Gift,
  RefreshCw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import type { LiveConnectionStatus } from '../types/tiktok';
import {
  buildGiftImageProxyUrl,
  filterAndSortGiftCatalog,
  type GiftCatalogApiResponse,
  type GiftCatalogErrorInfo,
  type GiftCatalogSortOrder,
  type NormalizedTikTokGift,
} from '../utils/giftCatalogHelpers';
import { formatNumberPtBr, formatTimePtBr } from '../utils/tiktokHelpers';
import { SpotlightCard } from './ui/effects';
import { Button, Input, Skeleton } from './ui/primitives';

const SELECTED_GIFTS_STORAGE_KEY = 'tiktok_selected_alert_gifts_v1';

interface GiftCatalogViewProps {
  activeUsername?: string;
  connectionStatus?: LiveConnectionStatus;
  onSelectGiftForAlert?: (gift: NormalizedTikTokGift) => void;
}

function readPersistedSelectedIds(): number[] {
  try {
    const raw = window.localStorage.getItem(SELECTED_GIFTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is number => typeof id === 'number' && Number.isFinite(id));
  } catch {
    return [];
  }
}

function persistSelectedIds(ids: number[]): void {
  try {
    window.localStorage.setItem(SELECTED_GIFTS_STORAGE_KEY, JSON.stringify(ids.slice(0, 30)));
  } catch {
    // Ignore storage quota errors
  }
}

interface GiftIconFrameProps {
  gift: NormalizedTikTokGift;
  sizeClass?: string;
}

function GiftIconFrame({ gift, sizeClass = 'w-14 h-14' }: GiftIconFrameProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const proxyUrl = useMemo(() => buildGiftImageProxyUrl(gift.imageUrl), [gift.imageUrl]);

  useEffect(() => {
    setImgFailed(false);
  }, [proxyUrl]);

  if (!proxyUrl || imgFailed) {
    return (
      <div
        aria-hidden="true"
        className={`${sizeClass} rounded-xl bg-rose-50/80 border border-rose-100 text-rose-600 flex items-center justify-center shrink-0`}
      >
        <Gift className="w-6 h-6" />
      </div>
    );
  }

  return (
    <img
      src={proxyUrl}
      alt={`Ícone oficial do presente ${gift.name}`}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className={`${sizeClass} object-contain shrink-0 select-none`}
    />
  );
}

export function GiftCatalogView({
  activeUsername = '',
  connectionStatus = 'idle',
  onSelectGiftForAlert,
}: GiftCatalogViewProps) {
  const [gifts, setGifts] = useState<NormalizedTikTokGift[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<GiftCatalogErrorInfo | null>(null);
  const [cached, setCached] = useState(false);
  const [fetchedAt, setFetchedAt] = useState<number | null>(null);
  const [resolvedUsername, setResolvedUsername] = useState<string>(activeUsername);
  const [usernameFilterInput, setUsernameFilterInput] = useState<string>(activeUsername);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<GiftCatalogSortOrder>('asc');
  const [visibleCount, setVisibleCount] = useState(60);
  const [selectedGift, setSelectedGift] = useState<NormalizedTikTokGift | null>(null);
  const [savedAlertIds, setSavedAlertIds] = useState<number[]>(() => readPersistedSelectedIds());
  const requestSeqRef = useRef(0);

  useEffect(() => {
    if (activeUsername) {
      setUsernameFilterInput((prev) => (prev.trim() ? prev : activeUsername));
    }
  }, [activeUsername]);

  const fetchGifts = useCallback(
    async (opts?: { refresh?: boolean; usernameOverride?: string }) => {
      const seq = requestSeqRef.current + 1;
      requestSeqRef.current = seq;

      const isManualRefresh = Boolean(opts?.refresh);
      if (isManualRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);

      try {
        const params = new URLSearchParams();
        if (isManualRefresh) {
          params.set('refresh', 'true');
        }
        const targetUser = (opts?.usernameOverride ?? usernameFilterInput).replace(/^@+/, '').trim();
        if (targetUser) {
          params.set('username', targetUser);
        }

        const queryString = params.toString();
        const url = queryString ? `/api/gifts?${queryString}` : '/api/gifts';
        const response = await fetch(url, {
          method: 'GET',
          headers: { Accept: 'application/json' },
        });

        let payload: Partial<GiftCatalogApiResponse> | null = null;
        try {
          payload = (await response.json()) as Partial<GiftCatalogApiResponse>;
        } catch {
          payload = null;
        }

        if (requestSeqRef.current !== seq) return;

        if (!response.ok || !payload?.ok) {
          const fallbackError: GiftCatalogErrorInfo = payload?.error ?? {
            code: `HTTP_${response.status}`,
            title:
              response.status === 403
                ? 'Acesso temporariamente bloqueado pelo TikTok (HTTP 403)'
                : response.status === 404
                  ? 'Live offline ou sala não encontrada'
                  : 'Não foi possível carregar os presentes da live',
            detail:
              'Verifique se o perfil informado está ao vivo no TikTok ou tente atualizar novamente em alguns segundos.',
            httpStatus: response.status,
          };
          setError(fallbackError);
          setGifts([]);
          setCached(false);
          if (payload?.username) setResolvedUsername(payload.username);
          return;
        }

        const list = Array.isArray(payload.gifts) ? payload.gifts : [];
        setGifts(list);
        setCached(Boolean(payload.cached));
        setFetchedAt(typeof payload.fetchedAt === 'number' ? payload.fetchedAt : Date.now());
        if (payload.username) {
          setResolvedUsername(payload.username);
        }
        if (isManualRefresh) {
          toast.success(`${formatNumberPtBr(list.length)} presentes atualizados do TikTok LIVE.`);
        }
      } catch {
        if (requestSeqRef.current !== seq) return;
        setError({
          code: 'NETWORK_ERROR',
          title: 'Falha de comunicação com o servidor',
          detail:
            'Não foi possível consultar /api/gifts agora. Verifique sua conexão e clique em "Tentar novamente".',
        });
        setGifts([]);
      } finally {
        if (requestSeqRef.current === seq) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [usernameFilterInput],
  );

  // Initial load & auto-refresh when live connects
  useEffect(() => {
    void fetchGifts({ refresh: false, usernameOverride: activeUsername || undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connectionStatus === 'connected', activeUsername]);

  const filteredGifts = useMemo(
    () => filterAndSortGiftCatalog(gifts, searchQuery, sortOrder),
    [gifts, searchQuery, sortOrder],
  );

  useEffect(() => {
    setVisibleCount(60);
  }, [searchQuery, sortOrder, gifts]);

  const visibleGifts = useMemo(
    () => filteredGifts.slice(0, visibleCount),
    [filteredGifts, visibleCount],
  );
  const remainingGiftsCount = Math.max(0, filteredGifts.length - visibleGifts.length);

  const handleToggleSelectGift = (gift: NormalizedTikTokGift) => {
    setSelectedGift(gift);
    setSavedAlertIds((prev) => {
      const exists = prev.includes(gift.id);
      const next = exists ? prev.filter((id) => id !== gift.id) : [gift.id, ...prev];
      persistSelectedIds(next);
      return next;
    });
    onSelectGiftForAlert?.(gift);
    toast.success(`"${gift.name}" selecionado para uso em alertas e overlays.`);
  };

  const handleCopyText = async (text: string, successLabel: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(successLabel);
    } catch {
      toast.error('Não foi possível copiar para a área de transferência.');
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void fetchGifts({ refresh: true, usernameOverride: usernameFilterInput });
  };

  return (
    <div className="space-y-5" data-testid="gift-catalog-view">
      {/* Header & Controls Surface */}
      <SpotlightCard as="section" aria-label="Controles do catálogo de presentes" className="p-5 sm:p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 pb-5 border-b border-slate-200/80">
          <div className="space-y-1">
            <h2 className="text-lg font-bold tracking-tight text-slate-950">
              Catálogo Oficial de Presentes
            </h2>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
              <span className="font-mono tabular-nums font-semibold text-slate-700">
                {formatNumberPtBr(gifts.length)} presentes disponíveis
              </span>
              {resolvedUsername && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-slate-700">@{resolvedUsername}</span>
                </>
              )}
              {fetchedAt && !error && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{cached ? 'Em cache' : 'Atualizado ao vivo'}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">{formatTimePtBr(fetchedAt)}</span>
                </>
              )}
            </div>
          </div>

          <form
            onSubmit={handleSearchSubmit}
            className="flex flex-wrap sm:flex-nowrap items-center gap-2"
          >
            <div className="relative min-w-[180px] flex-1 sm:w-52">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-mono font-semibold text-slate-400"
              >
                @
              </span>
              <Input
                type="text"
                value={usernameFilterInput}
                onChange={(e) => setUsernameFilterInput(e.target.value)}
                placeholder="perfil_ao_vivo"
                aria-label="Perfil do TikTok para buscar presentes"
                data-testid="gift-catalog-username-input"
                className="h-9 pl-7 text-xs font-mono"
              />
            </div>

            <Button
              type="submit"
              variant="primary"
              size="md"
              disabled={loading || refreshing}
              data-testid="gift-catalog-refresh-btn"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              {refreshing ? 'Atualizando...' : 'Atualizar lista'}
            </Button>
          </form>
        </div>

        {/* Search & Sort Toolbar */}
        <div className="pt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400"
              aria-hidden="true"
            />
            <Input
              type="text"
              role="searchbox"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar presente por nome ou ID..."
              aria-label="Buscar presente por nome"
              data-testid="gift-catalog-search-input"
              className="h-9 pl-9 pr-8 text-xs sm:text-sm"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Limpar busca"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-medium text-slate-500 hidden sm:inline">Ordenar:</span>
            <div
              role="group"
              aria-label="Ordenação por valor em moedas"
              className="inline-flex items-center rounded-lg bg-slate-100 p-1 border border-slate-200/70"
            >
              <button
                type="button"
                onClick={() => setSortOrder('asc')}
                aria-pressed={sortOrder === 'asc'}
                data-testid="gift-sort-asc-btn"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  sortOrder === 'asc'
                    ? 'bg-white text-slate-950 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ArrowUpNarrowWide className="w-3.5 h-3.5" aria-hidden="true" />
                Menor valor
              </button>
              <button
                type="button"
                onClick={() => setSortOrder('desc')}
                aria-pressed={sortOrder === 'desc'}
                data-testid="gift-sort-desc-btn"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  sortOrder === 'desc'
                    ? 'bg-white text-slate-950 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <ArrowDownWideNarrow className="w-3.5 h-3.5" aria-hidden="true" />
                Maior valor
              </button>
            </div>
          </div>
        </div>
      </SpotlightCard>

      {/* Active Selected Gift Bar for Alerts / Overlays */}
      {selectedGift && (
        <div
          data-testid="gift-catalog-selected-bar"
          className="rounded-xl border border-rose-200/90 bg-white px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xs"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-lg bg-slate-50 border border-slate-200/80 flex items-center justify-center p-1 shrink-0">
              <GiftIconFrame gift={selectedGift} sizeClass="w-9 h-9" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-rose-600 shrink-0" aria-hidden="true" />
                <p className="text-sm font-bold text-slate-950 truncate">
                  {selectedGift.name}
                </p>
              </div>
              <p className="text-xs text-slate-500 font-mono tabular-nums">
                {formatNumberPtBr(selectedGift.diamond_count)} moedas · ID #{selectedGift.id} · Pronto para alerta/overlay
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                void handleCopyText(
                  selectedGift.name,
                  `Nome "${selectedGift.name}" copiado para uso em alertas.`,
                )
              }
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              Copiar nome
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                void handleCopyText(
                  JSON.stringify(
                    {
                      id: selectedGift.id,
                      name: selectedGift.name,
                      diamond_count: selectedGift.diamond_count,
                      imageUrl: selectedGift.imageUrl,
                    },
                    null,
                    2,
                  ),
                  'JSON do presente copiado para overlay.',
                )
              }
            >
              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
              Copiar JSON
            </Button>

            {selectedGift.imageUrl && (
              <Button variant="primary" size="sm" asChild>
                <a
                  href={
                    buildGiftImageProxyUrl(selectedGift.imageUrl, {
                      download: true,
                      name: selectedGift.name,
                    }) ?? '#'
                  }
                  download
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  Baixar ícone
                </a>
              </Button>
            )}

            <button
              type="button"
              onClick={() => setSelectedGift(null)}
              aria-label="Fechar seleção"
              className="p-1.5 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Loading State */}
      {loading && (
        <div
          aria-busy="true"
          aria-label="Carregando catálogo de presentes"
          data-testid="gift-catalog-loading"
          className="space-y-4"
        >
          <p className="text-xs font-medium text-slate-500">
            Buscando presentes oficiais da live no TikTok...
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {Array.from({ length: 10 }).map((_, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-slate-200/80 bg-white p-3.5 space-y-3"
              >
                <Skeleton className="h-20 w-full rounded-lg" />
                <div className="space-y-1.5">
                  <Skeleton className="h-4 w-3/4" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
                <div className="flex gap-2 pt-1">
                  <Skeleton className="h-8 flex-1 rounded-md" />
                  <Skeleton className="h-8 w-8 rounded-md" />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Friendly Error State */}
      {!loading && error && (
        <SpotlightCard
          as="section"
          role="alert"
          data-testid="gift-catalog-error"
          className="p-8 sm:p-10 text-center"
        >
          <div className="mx-auto w-12 h-12 rounded-xl bg-rose-50 border border-rose-100 text-rose-600 flex items-center justify-center mb-4">
            <AlertTriangle className="w-6 h-6" aria-hidden="true" />
          </div>
          <h3 className="text-base font-bold text-slate-950">{error.title}</h3>
          <p className="mt-1.5 text-sm text-slate-600 max-w-lg mx-auto leading-relaxed">
            {error.detail}
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
            <Button
              type="button"
              variant="primary"
              size="md"
              onClick={() => void fetchGifts({ refresh: true })}
              disabled={refreshing}
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Tentar novamente
            </Button>
          </div>
        </SpotlightCard>
      )}

      {/* Empty Catalog State */}
      {!loading && !error && gifts.length === 0 && (
        <SpotlightCard
          as="section"
          data-testid="gift-catalog-empty"
          className="p-8 sm:p-10 text-center"
        >
          <div className="mx-auto w-12 h-12 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mb-4">
            <Gift className="w-6 h-6" aria-hidden="true" />
          </div>
          <h3 className="text-base font-bold text-slate-950">
            Nenhum presente retornado para esta sala
          </h3>
          <p className="mt-1.5 text-sm text-slate-600 max-w-md mx-auto">
            A lista oficial de presentes veio vazia. Confirme se a transmissão está ativa ou tente
            atualizar novamente.
          </p>
          <div className="mt-5">
            <Button
              type="button"
              variant="outline"
              size="md"
              onClick={() => void fetchGifts({ refresh: true })}
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Atualizar lista
            </Button>
          </div>
        </SpotlightCard>
      )}

      {/* Empty Search Results State */}
      {!loading && !error && gifts.length > 0 && filteredGifts.length === 0 && (
        <SpotlightCard
          as="section"
          data-testid="gift-catalog-no-matches"
          className="p-8 text-center"
        >
          <p className="text-sm font-semibold text-slate-900">
            Nenhum presente encontrado para &ldquo;{searchQuery}&rdquo;
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Tente buscar por outro termo ou limpe o filtro para ver todos os{' '}
            {formatNumberPtBr(gifts.length)} presentes.
          </p>
          <div className="mt-4">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSearchQuery('')}
            >
              Limpar busca
            </Button>
          </div>
        </SpotlightCard>
      )}

      {/* Responsive Gift Grid */}
      {!loading && !error && filteredGifts.length > 0 && (
        <div className="space-y-3">
          {searchQuery.trim() && (
            <p className="text-xs text-slate-500 font-mono tabular-nums">
              Exibindo {formatNumberPtBr(filteredGifts.length)} de {formatNumberPtBr(gifts.length)}{' '}
              presentes
            </p>
          )}

          <div
            data-testid="gift-catalog-grid"
            className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4"
          >
            {visibleGifts.map((gift) => {
              const isSelected = selectedGift?.id === gift.id;
              const isSavedForAlert = savedAlertIds.includes(gift.id);
              const downloadUrl = buildGiftImageProxyUrl(gift.imageUrl, {
                download: true,
                name: gift.name,
              });

              return (
                <article
                  key={gift.id}
                  data-testid="gift-catalog-card"
                  className={`rounded-xl border bg-white p-3.5 flex flex-col justify-between gap-3 transition-colors ${
                    isSelected
                      ? 'border-rose-500 ring-1 ring-rose-500/30'
                      : 'border-slate-200/90 hover:border-slate-300'
                  }`}
                >
                  <div className="space-y-2.5">
                    <div className="h-20 rounded-lg bg-slate-50/90 border border-slate-100 flex items-center justify-center p-2">
                      <GiftIconFrame gift={gift} sizeClass="w-14 h-14" />
                    </div>

                    <div className="min-w-0 space-y-1">
                      <h3
                        className="text-sm font-semibold text-slate-950 truncate"
                        title={gift.name}
                      >
                        {gift.name}
                      </h3>
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-1 font-mono font-semibold tabular-nums text-rose-700">
                          <Gem className="w-3 h-3 shrink-0" aria-hidden="true" />
                          {formatNumberPtBr(gift.diamond_count)}
                        </span>
                        <span className="font-mono text-[11px] tabular-nums text-slate-400">
                          #{gift.id}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 pt-2 border-t border-slate-100">
                    <Button
                      type="button"
                      variant={isSelected || isSavedForAlert ? 'default' : 'outline'}
                      size="sm"
                      onClick={() => handleToggleSelectGift(gift)}
                      className="flex-1 h-8 px-2.5 text-[11px]"
                    >
                      {isSelected || isSavedForAlert ? (
                        <>
                          <Check className="w-3 h-3" aria-hidden="true" />
                          No alerta
                        </>
                      ) : (
                        'Usar alerta'
                      )}
                    </Button>

                    {downloadUrl ? (
                      <Button
                        variant="outline"
                        size="sm"
                        asChild
                        className="h-8 w-8 p-0 shrink-0"
                      >
                        <a
                          href={downloadUrl}
                          download
                          title={`Baixar ícone de ${gift.name}`}
                          aria-label={`Baixar ícone de ${gift.name}`}
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        </a>
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled
                        title="Ícone indisponível para download"
                        aria-label={`Ícone de ${gift.name} indisponível`}
                        className="h-8 w-8 p-0 shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      </Button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {remainingGiftsCount > 0 && (
            <div className="pt-3 flex flex-wrap items-center justify-center gap-3">
              <Button
                type="button"
                variant="outline"
                size="md"
                onClick={() => setVisibleCount((prev) => prev + 60)}
                data-testid="gift-catalog-load-more-btn"
              >
                Mostrar mais ({formatNumberPtBr(Math.min(60, remainingGiftsCount))} de{' '}
                {formatNumberPtBr(remainingGiftsCount)} restantes)
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="md"
                onClick={() => setVisibleCount(filteredGifts.length)}
              >
                Ver todos ({formatNumberPtBr(filteredGifts.length)})
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
