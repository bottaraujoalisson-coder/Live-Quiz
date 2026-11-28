import { useMemo, useState } from 'react';
import {
  ArrowDownWideNarrow,
  ArrowUpNarrowWide,
  Check,
  Coins,
  Gift,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import {
  buildGiftImageProxyUrl,
  filterAndSortGiftCatalog,
  type GiftCatalogSortOrder,
  type NormalizedTikTokGift,
} from '../utils/giftCatalogHelpers';
import { formatNumberPtBr } from '../utils/tiktokHelpers';
import { Button, Dialog, DialogContent, Input } from './ui/primitives';

interface TowerGiftPickerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sideLabel: 'HERÓI (Subir)' | 'VILÃO (Descer)';
  sidePolarity: 'positive' | 'negative';
  slotLabel: string;
  currentSelectedId?: number | null;
  catalog: NormalizedTikTokGift[];
  loading: boolean;
  error: string | null;
  onRefreshCatalog: () => void;
  onPickGift: (gift: NormalizedTikTokGift) => void;
}

function PickerGiftIcon({ gift }: { gift: NormalizedTikTokGift }) {
  const [stage, setStage] = useState<'proxy' | 'direct' | 'fallback'>('proxy');
  const trimmedUrl = typeof gift.imageUrl === 'string' ? gift.imageUrl.trim() : '';
  const proxyUrl = useMemo(() => buildGiftImageProxyUrl(trimmedUrl), [trimmedUrl]);
  const directSafeUrl = useMemo(
    () => (trimmedUrl.startsWith('https://') ? trimmedUrl : null),
    [trimmedUrl],
  );

  const activeSrc =
    stage === 'proxy' && proxyUrl
      ? proxyUrl
      : stage === 'direct' && directSafeUrl
        ? directSafeUrl
        : null;

  if (!activeSrc || stage === 'fallback') {
    return (
      <div className="w-11 h-11 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center shrink-0">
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
        if (stage === 'proxy' && directSafeUrl) {
          setStage('direct');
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
  catalog,
  loading,
  error,
  onRefreshCatalog,
  onPickGift,
}: TowerGiftPickerModalProps) {
  const [search, setSearch] = useState('');
  const [sortOrder, setSortOrder] = useState<GiftCatalogSortOrder>('asc');
  const [visibleCount, setVisibleCount] = useState(48);

  const filtered = useMemo(
    () => filterAndSortGiftCatalog(catalog, search, sortOrder),
    [catalog, search, sortOrder],
  );
  const visible = useMemo(() => filtered.slice(0, visibleCount), [filtered, visibleCount]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="tower-gift-picker-modal"
        className="max-w-3xl w-[94vw] max-h-[86vh] flex flex-col overflow-hidden p-0"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span
                className={`text-xs font-bold uppercase tracking-wider ${
                  sidePolarity === 'positive' ? 'text-emerald-700' : 'text-rose-700'
                }`}
              >
                {sideLabel}
              </span>
              <span className="text-xs text-slate-400">·</span>
              <span className="text-xs font-semibold text-slate-600">{slotLabel}</span>
            </div>
            <h3 className="text-base font-bold text-slate-950 mt-0.5">
              Escolher presente oficial do TikTok LIVE
            </h3>
          </div>

          <button
            type="button"
            onClick={() => onOpenChange(false)}
            aria-label="Fechar seletor de presentes"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Sort Controls */}
        <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400"
              aria-hidden="true"
            />
            <Input
              type="text"
              role="searchbox"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setVisibleCount(48);
              }}
              placeholder="Buscar presente por nome..."
              data-testid="tower-picker-search-input"
              className="h-9 pl-9 pr-8 text-xs sm:text-sm"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Limpar busca"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="inline-flex items-center rounded-lg bg-slate-200/70 p-0.5">
            <button
              type="button"
              onClick={() => setSortOrder('asc')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                sortOrder === 'asc'
                  ? 'bg-white text-slate-950 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ArrowUpNarrowWide className="w-3.5 h-3.5" aria-hidden="true" />
              Menor
            </button>
            <button
              type="button"
              onClick={() => setSortOrder('desc')}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                sortOrder === 'desc'
                  ? 'bg-white text-slate-950 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ArrowDownWideNarrow className="w-3.5 h-3.5" aria-hidden="true" />
              Maior
            </button>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onRefreshCatalog}
            disabled={loading}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Atualizar
          </Button>
        </div>

        {/* Gift Grid */}
        <div className="flex-1 overflow-y-auto p-5">
          {loading && catalog.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Carregando presentes oficiais do TikTok LIVE...
            </div>
          ) : error && catalog.length === 0 ? (
            <div className="py-10 text-center space-y-3">
              <p className="text-sm font-semibold text-rose-700">{error}</p>
              <Button type="button" variant="outline" size="sm" onClick={onRefreshCatalog}>
                Tentar novamente
              </Button>
            </div>
          ) : filtered.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              Nenhum presente encontrado para &ldquo;{search}&rdquo;.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                {visible.map((gift) => {
                  const isCurrent = currentSelectedId === gift.id;
                  return (
                    <button
                      key={gift.id}
                      type="button"
                      data-testid="tower-picker-gift-option"
                      onClick={() => {
                        onPickGift(gift);
                        onOpenChange(false);
                      }}
                      className={`group relative rounded-xl border p-2.5 text-left flex flex-col items-center gap-2 transition-colors cursor-pointer ${
                        isCurrent
                          ? sidePolarity === 'positive'
                            ? 'border-emerald-500 bg-emerald-50/70'
                            : 'border-rose-500 bg-rose-50/70'
                          : 'border-slate-200 bg-white hover:border-slate-400 hover:bg-slate-50/70'
                      }`}
                    >
                      {isCurrent && (
                        <span
                          className={`absolute top-1.5 right-1.5 w-4 h-4 rounded-full text-white flex items-center justify-center ${
                            sidePolarity === 'positive' ? 'bg-emerald-600' : 'bg-rose-600'
                          }`}
                        >
                          <Check className="w-2.5 h-2.5" aria-hidden="true" />
                        </span>
                      )}
                      <PickerGiftIcon gift={gift} />
                      <div className="w-full text-center min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate" title={gift.name}>
                          {gift.name}
                        </p>
                        <p className="mt-0.5 inline-flex items-center gap-1 font-mono text-[11px] font-semibold tabular-nums text-rose-700">
                          <Coins className="w-2.5 h-2.5" aria-hidden="true" />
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
