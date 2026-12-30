import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Coins,
  Gift,
  Heart,
  Lock,
  RefreshCw,
  RotateCcw,
  Save,
  Share2,
  Sparkles,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  buildGiftImageProxyUrl,
  mergeGiftCatalogWithOfficialFallback,
  normalizeAvailableGiftsResponse,
  type NormalizedTikTokGift,
} from '../utils/giftCatalogHelpers';
import {
  GLOBAL_GIFT_ANIMATION_LABELS,
  GLOBAL_GIFT_EFFECT_LABELS,
  TOTAL_INTERACTION_OPTIONS_PER_SIDE,
  createDefaultGlobalGiftConfigs,
  hydrateGlobalGiftConfigsFromCatalog,
  validateAndApplyGiftSwapToGlobalConfig,
  type GlobalGiftConfigItem,
  type GlobalGiftEffectType,
  type GlobalGiftEntryAnimation,
  type GlobalGiftTeam,
} from '../utils/globalGiftConfig';
import { TowerGiftPickerModal } from './TowerGiftPickerModal';
import { Button, Input, Select } from './ui/primitives';

export interface GlobalGiftConfigPanelProps {
  authToken?: string | null;
  configs: GlobalGiftConfigItem[];
  onChange: (next: GlobalGiftConfigItem[]) => void;
  onSaveGlobal: (next: GlobalGiftConfigItem[]) => Promise<boolean>;
}

const BUILDER_EFFECT_OPTIONS: GlobalGiftEffectType[] = [
  'bricks_delivery',
  'turbo_bricks',
  'shield_bricks',
];

const DESTROYER_EFFECT_OPTIONS: GlobalGiftEffectType[] = [
  'bomb',
  'cluster_bomb',
  'lightning',
  'mega_tnt',
  'meteor',
  'shockwave',
];

const ANIMATION_OPTIONS: GlobalGiftEntryAnimation[] = [
  'swoop',
  'dive',
  'spiral',
  'portal',
  'rapid',
];

function GlobalGiftThumb({
  imageUrl,
  alt,
  team,
}: {
  imageUrl?: string | null;
  alt: string;
  team: GlobalGiftTeam;
}) {
  const [stage, setStage] = useState<'direct' | 'proxy' | 'fallback'>('direct');
  const trimmed = typeof imageUrl === 'string' ? imageUrl.trim() : '';
  const proxyUrl = useMemo(() => buildGiftImageProxyUrl(trimmed), [trimmed]);
  const directUrl = useMemo(() => (trimmed.startsWith('https://') ? trimmed : null), [trimmed]);

  useEffect(() => {
    setStage(directUrl ? 'direct' : proxyUrl ? 'proxy' : 'fallback');
  }, [directUrl, proxyUrl]);
  const src =
    stage === 'direct' && directUrl
      ? directUrl
      : stage === 'proxy' && proxyUrl
        ? proxyUrl
        : null;

  if (!src || stage === 'fallback') {
    return (
      <div
        className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${
          team === 'builders'
            ? 'bg-emerald-950/70 border-emerald-500/35 text-emerald-300'
            : 'bg-rose-950/70 border-rose-500/35 text-rose-300'
        }`}
      >
        <Gift className="w-5 h-5" aria-hidden="true" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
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
      className="w-10 h-10 object-contain shrink-0 rounded-lg bg-[#090C15]/70 p-0.5"
    />
  );
}

export function GlobalGiftConfigPanel({
  authToken,
  configs,
  onChange,
  onSaveGlobal,
}: GlobalGiftConfigPanelProps) {
  const [teamTab, setTeamTab] = useState<'all' | GlobalGiftTeam>('all');
  const [catalogGifts, setCatalogGifts] = useState<NormalizedTikTokGift[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [pickerTargetId, setPickerTargetId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const configsRef = useRef(configs);
  configsRef.current = configs;

  const loadCatalog = useCallback(
    async (force = false) => {
      if (catalogLoading && !force) return;
      setCatalogLoading(true);
      setCatalogError(null);
      try {
        const headers: Record<string, string> = { Accept: 'application/json' };
        if (authToken) headers.Authorization = `Bearer ${authToken}`;
        const res = await fetch('/api/tiktok/gifts', {
          credentials: 'include',
          headers,
        });
        const payload = res.ok ? ((await res.json()) as { gifts?: unknown[] }) : { gifts: [] };
        const merged = mergeGiftCatalogWithOfficialFallback(
          normalizeAvailableGiftsResponse(payload.gifts ?? []),
        );
        setCatalogGifts(merged);
        const latestConfigs = configsRef.current;
        const hydrated = hydrateGlobalGiftConfigsFromCatalog(latestConfigs, merged);
        const changed = hydrated.some(
          (item, idx) =>
            item.imageUrl !== latestConfigs[idx]?.imageUrl ||
            item.giftId !== latestConfigs[idx]?.giftId,
        );
        if (changed) {
          onChange(hydrated);
        }
      } catch (err) {
        const fallback = mergeGiftCatalogWithOfficialFallback([]);
        setCatalogGifts(fallback);
        setCatalogError(err instanceof Error ? err.message : 'Usando catálogo oficial em cache');
      } finally {
        setCatalogLoading(false);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [authToken],
  );

  useEffect(() => {
    void loadCatalog(false);
  }, [loadCatalog]);

  const updateItem = (
    id: string,
    patch: Partial<
      Pick<
        GlobalGiftConfigItem,
        | 'effectType'
        | 'droneSpeed'
        | 'entryAnimation'
        | 'executionDurationSec'
        | 'actionIntensity'
        | 'requiredQuantity'
      >
    >,
  ) => {
    const next = configs.map((item) => {
      if (item.id !== id) return item;
      return {
        ...item,
        ...patch,
        // Coin tier and fixed score are strictly immutable per category table
        minDiamonds: item.minDiamonds,
        bricksBuilt: item.bricksBuilt,
        bricksDestroyed: item.bricksDestroyed,
        team: item.team,
        active: true,
      };
    });
    onChange(next);
  };

  const handlePickGift = (gift: NormalizedTikTokGift) => {
    if (!pickerTargetId) return;
    const validation = validateAndApplyGiftSwapToGlobalConfig(configs, pickerTargetId, gift);
    if (!validation.ok) {
      toast.error(validation.error);
      return;
    }
    onChange(validation.nextConfigs);
    setPickerTargetId(null);
  };

  const handleResetDefaults = () => {
    const defaults = hydrateGlobalGiftConfigsFromCatalog(
      createDefaultGlobalGiftConfigs(),
      catalogGifts,
    );
    onChange(defaults);
    toast.info(
      'Presentes globais restaurados para a tabela oficial de 7 categorias fixas. Clique em Salvar para persistir.',
    );
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const ok = await onSaveGlobal(configs);
      if (ok) {
        toast.success('Configuração Global de Presentes salva e aplicada em todos os jogos!');
      } else {
        toast.error('Não foi possível salvar a configuração global de presentes.');
      }
    } finally {
      setSaving(false);
    }
  };

  const buildersCount = configs.filter((c) => c.team === 'builders').length;
  const destroyersCount = configs.filter((c) => c.team === 'destroyers').length;

  const filteredConfigs = useMemo(() => {
    if (teamTab === 'all') return configs;
    return configs.filter((c) => c.team === teamTab);
  }, [configs, teamTab]);

  const pickerTarget = useMemo(
    () => configs.find((c) => c.id === pickerTargetId) ?? null,
    [configs, pickerTargetId],
  );

  return (
    <section
      data-testid="global-gift-config-panel"
      aria-label="Configuração Global de Presentes"
      className="rounded-2xl border border-white/10 bg-[#161D31] p-4 sm:p-6 space-y-5 shadow-xl"
    >
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-[11px] font-black uppercase tracking-widest text-amber-300">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Configuração Global de Presentes</span>
          </div>
          <h2 className="font-display text-lg sm:text-xl font-black text-white">
            Central de Presentes &amp; Tabela Fixa de Pontuação
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 max-w-2xl">
            Cada categoria possui valor fixo em moedas (1, 10, 30, 100 e 200 moedas) e pontuação
            fixa no jogo (12, 130, 420, 1.450 e 3.000 pontos). Você pode trocar o presente de uma
            categoria exclusivamente por outro presente que custe exatamente a mesma quantidade de
            moedas.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full lg:w-auto shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadCatalog(true)}
            disabled={catalogLoading}
            className="cursor-pointer w-full sm:w-auto min-h-[44px] sm:min-h-[36px]"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${catalogLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Atualizar Catálogo</span>
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleResetDefaults}
            data-testid="global-gifts-reset-btn"
            className="cursor-pointer w-full sm:w-auto min-h-[44px] sm:min-h-[36px]"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Restaurar Padrão</span>
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            onClick={() => void handleSave()}
            disabled={saving}
            data-testid="global-gifts-save-btn"
            className="cursor-pointer col-span-2 sm:col-span-1 w-full sm:w-auto min-h-[44px] sm:min-h-[36px]"
          >
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{saving ? 'Salvando...' : 'Salvar Globalmente'}</span>
          </Button>
        </div>
      </div>

      {/* Special Social Rules Summary (Completing 8 Options: 1 Social + 7 Gift Categories) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div
          data-testid="global-social-likes-summary"
          className="rounded-xl border border-rose-500/30 bg-rose-950/25 p-3 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-rose-500/20 border border-rose-400/40 flex items-center justify-center text-rose-300 shrink-0">
              <Heart className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-black text-rose-200 uppercase tracking-wide">
                Destruidores · 100 Curtidas Individuais (-50% · -5 blocos)
              </p>
              <p className="text-[11px] text-slate-300">
                100 curtidas individuais ativam{' '}
                <strong className="text-rose-300">velocidade -50%</strong> e{' '}
                <strong className="text-rose-300">-5 blocos</strong>.
              </p>
            </div>
          </div>
          <span className="font-mono text-xs font-black text-rose-300 shrink-0">
            {destroyersCount + 1}/{TOTAL_INTERACTION_OPTIONS_PER_SIDE} Opções
          </span>
        </div>

        <div
          data-testid="global-social-shares-summary"
          className="rounded-xl border border-emerald-500/30 bg-emerald-950/25 p-3 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-lg bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center text-emerald-300 shrink-0">
              <Share2 className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-black text-emerald-200 uppercase tracking-wide">
                Construtores · 5 Compartilhamentos Individuais (+50% · +5 blocos)
              </p>
              <p className="text-[11px] text-slate-300">
                5 compartilhamentos individuais ativam{' '}
                <strong className="text-emerald-300">velocidade +50%</strong> e{' '}
                <strong className="text-emerald-300">+5 blocos</strong>.
              </p>
            </div>
          </div>
          <span className="font-mono text-xs font-black text-emerald-300 shrink-0">
            {buildersCount + 1}/{TOTAL_INTERACTION_OPTIONS_PER_SIDE} Opções
          </span>
        </div>
      </div>

      {/* Team Filter */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="w-full grid grid-cols-3 sm:inline-flex sm:w-auto items-center gap-1 sm:gap-1.5 rounded-xl bg-[#090C15] border border-white/10 p-1">
          {(
            [
              { id: 'all', label: `Todos (${configs.length})` },
              {
                id: 'builders',
                label: `Construtores (${configs.filter((c) => c.team === 'builders').length})`,
              },
              {
                id: 'destroyers',
                label: `Destruidores (${configs.filter((c) => c.team === 'destroyers').length})`,
              },
            ] as Array<{ id: 'all' | GlobalGiftTeam; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTeamTab(tab.id)}
              className={`min-h-[44px] sm:min-h-[36px] min-w-0 px-1.5 sm:px-3 py-1.5 rounded-lg text-[11px] sm:text-xs font-bold transition-colors cursor-pointer truncate flex items-center justify-center ${
                teamTab === tab.id
                  ? 'bg-[#FF1E56] text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <span className="truncate">{tab.label}</span>
            </button>
          ))}
        </div>
        {catalogError && <p className="text-[11px] text-amber-300">{catalogError}</p>}
      </div>

      {/* Gift Cards Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
        {filteredConfigs.map((item) => {
          const isBuilder = item.team === 'builders';
          const effectOptions = isBuilder ? BUILDER_EFFECT_OPTIONS : DESTROYER_EFFECT_OPTIONS;
          const brickDelta = isBuilder ? item.bricksBuilt : item.bricksDestroyed;
          const categoryLabel = item.categoryLabel || `Presente ${item.categoryIndex || 1}`;

          return (
            <div
              key={item.id}
              data-testid={`global-gift-card-${item.id}`}
              className={`rounded-2xl border p-3.5 space-y-3 ${
                isBuilder
                  ? 'border-emerald-500/30 bg-emerald-950/15'
                  : 'border-rose-500/30 bg-rose-950/15'
              }`}
            >
              {/* Row 1: Icon + Category + Locked Coins + Fixed Score + Swap Button */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-start sm:items-center gap-2.5 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() => setPickerTargetId(item.id)}
                    title={`Trocar presente de ${item.minDiamonds} moeda(s)`}
                    className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl shrink-0 cursor-pointer hover:scale-105 transition-transform"
                  >
                    <GlobalGiftThumb imageUrl={item.imageUrl} alt={item.name} team={item.team} />
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {isBuilder ? (
                        <ArrowUp className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                      ) : (
                        <ArrowDown className="w-3.5 h-3.5 text-rose-400 shrink-0" aria-hidden="true" />
                      )}
                      <span
                        className={`text-[10px] font-black uppercase tracking-wider ${
                          isBuilder ? 'text-emerald-300' : 'text-rose-300'
                        }`}
                      >
                        {categoryLabel} • {isBuilder ? 'Construtores' : 'Destruidores'}
                      </span>

                      <span
                        data-testid={`global-gift-coins-${item.id}`}
                        className="inline-flex items-center gap-1 rounded-md bg-amber-500/15 border border-amber-400/35 px-1.5 py-0.5 text-[10px] font-mono font-black text-amber-200"
                      >
                        <Coins className="w-3 h-3 text-amber-400" aria-hidden="true" />
                        {item.minDiamonds} {item.minDiamonds === 1 ? 'moeda' : 'moedas'}
                      </span>

                      <span
                        data-testid={`global-gift-points-${item.id}`}
                        className={`ml-auto font-mono text-xs font-black px-2 py-0.5 rounded-md inline-flex items-center gap-1 ${
                          isBuilder
                            ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                            : 'bg-rose-500/20 text-rose-200 border border-rose-400/30'
                        }`}
                      >
                        <Lock className="w-3 h-3 opacity-80" aria-hidden="true" />
                        {isBuilder
                          ? `+${brickDelta.toLocaleString('pt-BR')}`
                          : `-${brickDelta.toLocaleString('pt-BR')}`}{' '}
                        pontos
                      </span>
                    </div>

                    <div className="mt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div
                        data-testid={`global-gift-name-${item.id}`}
                        className="min-h-[44px] sm:h-9 w-full flex items-center px-2.5 rounded-lg border border-white/10 bg-[#090C15]/90 text-xs font-bold text-white truncate sm:flex-1"
                      >
                        {item.name}
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        data-testid={`global-gift-swap-btn-${item.id}`}
                        onClick={() => setPickerTargetId(item.id)}
                        className="min-h-[44px] sm:h-9 w-full sm:w-auto px-3 sm:px-2.5 text-xs sm:text-[11px] shrink-0 cursor-pointer"
                      >
                        Trocar Presente ({item.minDiamonds} {item.minDiamonds === 1 ? 'moeda' : 'moedas'})
                      </Button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Row 2: Fixed Rule Summary (sm+) + Drone Animation Controls */}
              <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 gap-2.5 sm:gap-2">
                <div className="hidden sm:block">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Faixa de Moedas (Fixa)
                  </label>
                  <div className="min-h-[44px] lg:h-9 flex items-center justify-between px-2.5 rounded-lg border border-amber-500/25 bg-[#090C15]/70 text-xs font-mono font-bold text-amber-200">
                    <span>
                      {item.minDiamonds} {item.minDiamonds === 1 ? 'moeda' : 'moedas'}
                    </span>
                    <Lock className="w-3 h-3 text-amber-400/80" aria-hidden="true" />
                  </div>
                </div>

                <div className="hidden sm:block">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Pontuação no Jogo (Fixa)
                  </label>
                  <div
                    data-testid={`global-gift-bricks-${item.id}`}
                    className={`min-h-[44px] lg:h-9 flex items-center justify-between px-2.5 rounded-lg border bg-[#090C15]/70 text-xs font-mono font-bold ${
                      isBuilder
                        ? 'border-emerald-500/25 text-emerald-200'
                        : 'border-rose-500/25 text-rose-200'
                    }`}
                  >
                    <span>
                      {isBuilder
                        ? `+${brickDelta.toLocaleString('pt-BR')}`
                        : `-${brickDelta.toLocaleString('pt-BR')}`}{' '}
                      pontos
                    </span>
                    <Lock className="w-3 h-3 opacity-80" aria-hidden="true" />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Quantidade
                  </label>
                  <Input
                    type="text"
                    inputMode="numeric"
                    data-testid={`global-gift-qty-${item.id}`}
                    defaultValue={String(item.requiredQuantity ?? 1)}
                    key={`qty-${item.id}-${item.requiredQuantity ?? 1}`}
                    onBlur={(e) => {
                      const digits = e.target.value.replace(/[^\d]/g, '');
                      const val = Math.max(1, Math.min(999, Math.round(Number(digits) || 1)));
                      e.target.value = String(val);
                      updateItem(item.id, { requiredQuantity: val });
                    }}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/[^\d]/g, '');
                      if (!digits) return;
                      const parsed = Math.round(Number(digits));
                      if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 999) {
                        updateItem(item.id, { requiredQuantity: parsed });
                      }
                    }}
                    className="min-h-[44px] lg:h-9 text-base lg:text-xs font-mono font-bold bg-[#090C15]/90"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Tipo de Efeito
                  </label>
                  <Select
                    value={item.effectType}
                    onChange={(e) =>
                      updateItem(item.id, {
                        effectType: e.target.value as GlobalGiftEffectType,
                      })
                    }
                    className="min-h-[44px] lg:h-9 text-base lg:text-xs bg-[#090C15]/90"
                  >
                    {effectOptions.map((opt) => (
                      <option key={opt} value={opt}>
                        {GLOBAL_GIFT_EFFECT_LABELS[opt]}
                      </option>
                    ))}
                  </Select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Veloc. Drone ({item.droneSpeed.toFixed(2)}×)
                  </label>
                  <Input
                    type="text"
                    inputMode="decimal"
                    defaultValue={String(item.droneSpeed)}
                    key={`spd-${item.id}-${item.droneSpeed}`}
                    onBlur={(e) => {
                      const normalized = e.target.value.replace(',', '.').trim();
                      const val = Math.max(0.5, Math.min(3.0, Number(normalized) || 1));
                      const rounded = Math.round(val * 100) / 100;
                      e.target.value = String(rounded);
                      updateItem(item.id, { droneSpeed: rounded });
                    }}
                    onChange={(e) => {
                      const normalized = e.target.value.replace(',', '.').trim();
                      if (!normalized || normalized.endsWith('.')) return;
                      const parsed = Number(normalized);
                      if (Number.isFinite(parsed) && parsed >= 0.5 && parsed <= 3.0) {
                        updateItem(item.id, { droneSpeed: Math.round(parsed * 100) / 100 });
                      }
                    }}
                    className="min-h-[44px] lg:h-9 text-base lg:text-xs font-mono bg-[#090C15]/90"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-1">
                    Animação Entrada
                  </label>
                  <Select
                    value={item.entryAnimation}
                    onChange={(e) =>
                      updateItem(item.id, {
                        entryAnimation: e.target.value as GlobalGiftEntryAnimation,
                      })
                    }
                    className="min-h-[44px] lg:h-9 text-base lg:text-xs bg-[#090C15]/90"
                  >
                    {ANIMATION_OPTIONS.map((anim) => (
                      <option key={anim} value={anim}>
                        {GLOBAL_GIFT_ANIMATION_LABELS[anim]}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Sticky Mobile Save Bar — keeps Save within thumb reach across long gift list */}
      <div className="lg:hidden sticky bottom-[calc(4.25rem+env(safe-area-inset-bottom,0px))] z-20 rounded-2xl border border-white/15 bg-[#090C15]/95 backdrop-blur-md p-2.5 shadow-2xl shadow-black/70 flex items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleResetDefaults}
          className="min-h-[44px] shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Padrão</span>
        </Button>
        <Button
          type="button"
          variant="primary"
          size="sm"
          onClick={() => void handleSave()}
          disabled={saving}
          className="flex-1 min-h-[44px] font-bold"
        >
          <Save className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{saving ? 'Salvando...' : 'Salvar Globalmente'}</span>
        </Button>
      </div>

      {/* TikTok Official Gift Picker Modal (Strictly locked to exact coin tier) */}
      {pickerTarget && (
        <TowerGiftPickerModal
          open={Boolean(pickerTarget)}
          onOpenChange={(nextOpen) => {
            if (!nextOpen) setPickerTargetId(null);
          }}
          sideLabel={
            pickerTarget.team === 'builders' ? 'Construtores (Herói)' : 'Destruidores (Vilão)'
          }
          sidePolarity={pickerTarget.team === 'builders' ? 'positive' : 'negative'}
          slotLabel={pickerTarget.name}
          currentSelectedId={pickerTarget.giftId}
          lockedDiamondCount={pickerTarget.minDiamonds}
          fixedPoints={
            pickerTarget.team === 'builders'
              ? pickerTarget.bricksBuilt
              : pickerTarget.bricksDestroyed
          }
          categoryLabel={
            pickerTarget.categoryLabel || `Presente ${pickerTarget.categoryIndex || 1}`
          }
          catalog={catalogGifts}
          loading={catalogLoading}
          error={catalogError}
          onRefreshCatalog={() => void loadCatalog(true)}
          onPickGift={handlePickGift}
        />
      )}
    </section>
  );
}
