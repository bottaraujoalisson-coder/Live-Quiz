import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Check,
  Coins,
  Gift,
  Lock,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import {
  buildGiftImageProxyUrl,
  filterAndSortGiftCatalog,
  filterGiftCatalogByExactCoins,
  type GiftCatalogSortOrder,
  type NormalizedTikTokGift,
} from '../utils/giftCatalogHelpers';
import { formatNumberPtBr } from '../utils/tiktokHelpers';
import { Button, Dialog, DialogContent, Input } from './ui/primitives';

interface TowerGiftPickerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sideLabel: string;
  sidePolarity: 'positive' | 'negative';
  slotLabel: string;
  currentSelectedId?: number | null;
  lockedDiamondCount?: number | null;
  fixedPoints?: number | null;
  categoryLabel?: string | null;
  catalog: NormalizedTikTokGift[];
  loading: boolean;
  error: string | null;
  onRefreshCatalog: () => void;
  onPickGift: (gift: NormalizedTikTokGift) => void;
}

function PickerGiftIcon({ gift }: { gift: NormalizedTikTokGift }) {
  const [stage, setStage] = useState<'direct' | 'proxy' | 'fallback'>('direct');
  const trimmedUrl = typeof gift.imageUrl === 'string' ? gift.imageUrl.trim() : '';
  const proxyUrl = useMemo(() => buildGiftImageProxyUrl(trimmedUrl), [trimmedUrl]);
  const directSafeUrl = useMemo(
    () => (trimmedUrl.startsWith('https://') ? trimmedUrl : null),
    [trimmedUrl],
  );

  const activeSrc =
    stage === 'direct' && directSafeUrl
      ? directSafeUrl
      : stage === 'proxy' && proxyUrl
        ? proxyUrl
        : null;

  if (!activeSrc || stage === 'fallback') {
    return (
      <div className="w-11 h-11 rounded-lg bg-[#090C15] border border-white/10 text-slate-400 flex items-center justify-center shrink-0">
        <Gift className="w-5 h-5" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={gift.name}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => {
        if (stage === 'direct' && proxyUrl) {
          setStage('proxy');
        } else {
          setStage('fallback');
        }
      }}
      className="w-11 h-11 object-contain shrink-0 select-none"
    />
  );
}

export function TowerGiftPickerModal({
  open,
  onOpenChange,
  sideLabel,
  sidePolarity,
  slotLabel,
  currentSelectedId,
  lockedDiamondCount = null,
  fixedPoints = null,
  categoryLabel = null,
  catalog,
  loading,
  error,
  onRefreshCatalog,
  onPickGift,
}: TowerGiftPickerModalProps) {
  const [search, setSearch] = useState('');
  const [sortOrder, setSortOrder] = useState<GiftCatalogSortOrder>('asc');
  const [visibleCount, setVisibleCount] = useState(48);

  useEffect(() => {
    if (!open) return;
    setSearch('');
    setVisibleCount(48);
  }, [open, slotLabel, lockedDiamondCount]);

  const isTierLocked =
    typeof lockedDiamondCount === 'number' &&
    Number.isFinite(lockedDiamondCount) &&
    lockedDiamondCount > 0;

  const tierFilteredCatalog = useMemo(
    () =>
      isTierLocked ? filterGiftCatalogByExactCoins(catalog, lockedDiamondCount) : catalog,
    [catalog, isTierLocked, lockedDiamondCount],
  );

  const filtered = useMemo(
    () => filterAndSortGiftCatalog(tierFilteredCatalog, search, sortOrder),
    [tierFilteredCatalog, search, sortOrder],
  );
  const visible = useMemo(() => filtered.slice(0, visibleCount), [filtered, visibleCount]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="tower-gift-picker-modal"
        className="max-w-3xl w-full sm:w-[94vw] h-[90dvh] sm:h-auto sm:max-h-[88dvh] flex flex-col overflow-hidden p-0 pb-0"
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden flex justify-center pt-2 pb-0.5 shrink-0" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-white/20" />
        </div>

        {/* Header */}
        <div className="px-4 sm:px-5 pt-2.5 sm:pt-4 pb-3 border-b border-white/10 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span
                className={`text-xs font-bold uppercase tracking-wider ${
                  sidePolarity === 'positive' ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {sideLabel}
              </span>
              {categoryLabel && (
                <>
                  <span className="text-xs text-slate-500">·</span>
                  <span className="text-xs font-bold text-amber-300">{categoryLabel}</span>
                </>
              )}
              <span className="text-xs text-slate-500">·</span>
              <span className="text-xs font-semibold text-slate-300 truncate">{slotLabel}</span>
            </div>
            <h3 className="font-display text-base font-bold text-white">
              Escolher presente oficial
            </h3>
            {isTierLocked && (
              <div
                data-testid="tower-picker-locked-tier-badge"
                className="inline-flex flex-wrap items-center gap-1.5 rounded-lg border border-amber-400/40 bg-amber-950/35 px-2.5 py-1 text-[11px] font-bold text-amber-200"
              >
                <Lock className="w-3 h-3 text-amber-300 shrink-0" aria-hidden="true" />
                <span>
                  Faixa fixa: {formatNumberPtBr(lockedDiamondCount!)}{' '}
                  {lockedDiamondCount === 1 ? 'moeda' : 'moedas'}
                </span>
                {typeof fixedPoints === 'number' && fixedPoints > 0 && (
                  <>
                    <span className="text-amber-400/60">•</span>
                    <span>Pontuação fixa: {formatNumberPtBr(fixedPoints)} pontos</span>
                  </>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label="Fechar seletor de presentes"
            className="w-11 h-11 lg:w-9 lg:h-9 rounded-xl flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer shrink-0 active:scale-[0.96] touch-manipulation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Sort Controls */}
        <div className="px-4 sm:px-5 py-3 border-b border-white/10 bg-[#090C15]/75 flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2.5 shrink-0">
          <div className="relative flex-1 min-w-0 sm:min-w-[180px]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400"
              aria-hidden="true"
            />
            <Input
              type="search"
              enterKeyHint="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setVisibleCount(48);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.currentTarget.blur();
                }
              }}
              placeholder={
                isTierLocked
                  ? `Buscar presente de ${formatNumberPtBr(lockedDiamondCount!)} ${
                      lockedDiamondCount === 1 ? 'moeda' : 'moedas'
                    }...`
                  : 'Buscar presente...'
              }
              data-testid="tower-picker-search-input"
              className="h-11 lg:h-9 pl-9 pr-11 text-base lg:text-sm"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Limpar busca"
                className="absolute right-0.5 top-1/2 -translate-y-1/2 w-11 h-11 lg:w-9 lg:h-9 flex items-center justify-center text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between sm:justify-start gap-2">
            {!isTierLocked && (
              <div className="grid grid-cols-2 sm:inline-flex flex-1 sm:flex-none items-center rounded-xl bg-[#090C15] border border-white/10 p-0.5">
                <button
                  type="button"
                  onClick={() => setSortOrder('asc')}
                  className={`inline-flex items-center justify-center gap-1 min-h-[44px] lg:min-h-0 px-3 lg:px-2.5 py-1.5 lg:py-1 rounded-lg text-xs font-semibold cursor-pointer touch-manipulation ${
                    sortOrder === 'asc'
                      ? 'bg-slate-800 text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <ArrowUpNarrowWide className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  Menor
                </button>
                <button
                  type="button"
                  onClick={() => setSortOrder('desc')}
                  className={`inline-flex items-center justify-center gap-1 min-h-[44px] lg:min-h-0 px-3 lg:px-2.5 py-1.5 lg:py-1 rounded-lg text-xs font-semibold cursor-pointer touch-manipulation ${
                    sortOrder === 'desc'
                      ? 'bg-slate-800 text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <ArrowDownWideNarrow className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  Maior
                </button>
              </div>
            )}

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onRefreshCatalog}
              disabled={loading}
              className="min-h-[44px] lg:min-h-0 shrink-0 flex-1 sm:flex-none"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Atualizar
            </Button>
          </div>
        </div>

        {/* Gift List */}
        <div
          className="flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5"
          style={{ paddingBottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))' }}
        >
          {loading && catalog.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-400">
              Carregando presentes oficiais do TikTok LIVE...
            </div>
          ) : error && catalog.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <p className="text-sm font-semibold text-rose-300">{error}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onRefreshCatalog}
                className="min-h-[44px] lg:min-h-0"
              >
                Tentar novamente
              </Button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <p className="text-sm text-slate-300">
                {search.trim()
                  ? `Nenhum presente encontrado para "${search.trim()}".`
                  : 'Nenhum presente disponível nesta faixa de moedas no momento.'}
              </p>
              {search.trim() ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setSearch('')}
                  className="min-h-[44px] lg:min-h-0"
                >
                  Limpar busca
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onRefreshCatalog}
                  className="min-h-[44px] lg:min-h-0"
                >
                  Atualizar catálogo
                </Button>
              )}
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                {visible.map((gift) => {
                  const isCurrent = currentSelectedId === gift.id;
                  return (
                    <button
                      key={gift.id}
                      type="button"
                      data-testid="tower-picker-gift-option"
                      data-gift-id={gift.id}
                      data-gift-coins={gift.diamond_count}
                      onClick={() => {
                        if (
                          isTierLocked &&
                          Math.round(gift.diamond_count) !== Math.round(lockedDiamondCount!)
                        ) {
                          return;
                        }
                        onPickGift(gift);
                        onOpenChange(false);
                      }}
                      className={`group relative rounded-xl border p-3 sm:p-2.5 min-h-[60px] text-left flex flex-row sm:flex-col items-center gap-3 sm:gap-2 transition-all cursor-pointer active:scale-[0.98] touch-manipulation ${
                        isCurrent
                          ? sidePolarity === 'positive'
                            ? 'border-emerald-500/70 bg-emerald-950/40'
                            : 'border-rose-500/70 bg-rose-950/40'
                          : 'border-white/10 bg-[#090C15]/75 hover:border-white/25 hover:bg-white/[0.04]'
                      }`}
                    >
                      {isCurrent && (
                        <span
                          className={`absolute top-2 right-2 w-5 h-5 sm:w-4 sm:h-4 rounded-full text-white flex items-center justify-center ${
                            sidePolarity === 'positive' ? 'bg-emerald-500' : 'bg-rose-500'
                          }`}
                        >
                          <Check className="w-3 h-3 sm:w-2.5 sm:h-2.5" aria-hidden="true" />
                        </span>
                      )}
                      <PickerGiftIcon gift={gift} />
                      <div className="flex-1 sm:w-full text-left sm:text-center min-w-0 pr-6 sm:pr-0">
                        <p className="text-sm sm:text-xs font-semibold text-white truncate" title={gift.name}>
                          {gift.name}
                        </p>
                        <p className="mt-0.5 inline-flex items-center gap-1 font-mono text-xs sm:text-[11px] font-semibold tabular-nums text-rose-400">
                          <Coins className="w-3 h-3 sm:w-2.5 sm:h-2.5" aria-hidden="true" />
                          {formatNumberPtBr(gift.diamond_count)}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>

              {filtered.length > visible.length && (
                <div className="mt-4 flex justify-center">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setVisibleCount((prev) => prev + 60)}
                    className="min-h-[44px] lg:min-h-0"
                  >
                    Carregar mais ({formatNumberPtBr(filtered.length - visible.length)} restantes)
                  </Button>
                </div>
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
