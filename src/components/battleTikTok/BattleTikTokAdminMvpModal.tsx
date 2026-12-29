import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Coins,
  Crown,
  Flame,
  Gift,
  Heart,
  Loader2,
  Save,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BattleTikTokAdminMvpPatch,
  BattleTikTokWeeklyTopState,
} from '../../game/battleTikTok/weeklyRecords';
import { OFFICIAL_TIKTOK_GIFTS_FALLBACK } from '../../utils/giftCatalogHelpers';

export interface BattleTikTokAdminMvpModalProps {
  open: boolean;
  weeklyTop: BattleTikTokWeeklyTopState;
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (patch: BattleTikTokAdminMvpPatch) => Promise<void> | void;
}

interface GiftFormState {
  enabled: boolean;
  nickname: string;
  userKey: string;
  avatarUrl: string;
  giftName: string;
  giftImageUrl: string;
  quantity: string;
  coins: string;
}

interface ComboFormState {
  enabled: boolean;
  nickname: string;
  userKey: string;
  avatarUrl: string;
  giftName: string;
  giftImageUrl: string;
  comboCount: string;
}

interface ChampionFormState {
  enabled: boolean;
  nickname: string;
  userKey: string;
  avatarUrl: string;
  wins: string;
}

function normalizePositiveIntInput(raw: string, fallback = 1): number {
  const parsed = Math.floor(Number(raw.replace(/[^\d]/g, '')));
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.min(100_000_000, parsed);
}

function buildInitialGiftForm(state: BattleTikTokWeeklyTopState): GiftFormState {
  const g = state.biggestGift;
  if (!g) {
    return {
      enabled: false,
      nickname: '',
      userKey: '',
      avatarUrl: '',
      giftName: 'Rosa',
      giftImageUrl: OFFICIAL_TIKTOK_GIFTS_FALLBACK[0]?.imageUrl ?? '',
      quantity: '1',
      coins: '1',
    };
  }
  return {
    enabled: true,
    nickname: g.nickname || '',
    userKey: g.userKey || '',
    avatarUrl: g.avatarUrl || '',
    giftName: g.giftName || 'Presente',
    giftImageUrl: g.giftImageUrl || '',
    quantity: String(Math.max(1, g.quantity ?? 1)),
    coins: String(Math.max(1, g.coins || 1)),
  };
}

function buildInitialComboForm(state: BattleTikTokWeeklyTopState): ComboFormState {
  const c = state.biggestCombo;
  if (!c) {
    return {
      enabled: false,
      nickname: '',
      userKey: '',
      avatarUrl: '',
      giftName: 'Rosa',
      giftImageUrl: OFFICIAL_TIKTOK_GIFTS_FALLBACK[0]?.imageUrl ?? '',
      comboCount: '1',
    };
  }
  return {
    enabled: true,
    nickname: c.nickname || '',
    userKey: c.userKey || '',
    avatarUrl: c.avatarUrl || '',
    giftName: c.giftName || 'Combo',
    giftImageUrl: c.giftImageUrl || '',
    comboCount: String(Math.max(1, c.comboCount || 1)),
  };
}

function buildInitialChampionForm(
  winner: BattleTikTokWeeklyTopState['topCoinsWinner'],
): ChampionFormState {
  if (!winner) {
    return {
      enabled: false,
      nickname: '',
      userKey: '',
      avatarUrl: '',
      wins: '1',
    };
  }
  return {
    enabled: true,
    nickname: winner.nickname || '',
    userKey: winner.userKey || '',
    avatarUrl: winner.avatarUrl || '',
    wins: String(Math.max(1, winner.wins || 1)),
  };
}

export function BattleTikTokAdminMvpModal({
  open,
  weeklyTop,
  saving,
  error,
  onClose,
  onSave,
}: BattleTikTokAdminMvpModalProps) {
  const [giftForm, setGiftForm] = useState<GiftFormState>(() => buildInitialGiftForm(weeklyTop));
  const [comboForm, setComboForm] = useState<ComboFormState>(() => buildInitialComboForm(weeklyTop));
  const [coinsForm, setCoinsForm] = useState<ChampionFormState>(() =>
    buildInitialChampionForm(weeklyTop.topCoinsWinner),
  );
  const [likesForm, setLikesForm] = useState<ChampionFormState>(() =>
    buildInitialChampionForm(weeklyTop.topLikesWinner),
  );
  const [localError, setLocalError] = useState<string | null>(null);

  const giftOptions = useMemo(
    () =>
      [...OFFICIAL_TIKTOK_GIFTS_FALLBACK].sort((a, b) => a.diamond_count - b.diamond_count),
    [],
  );

  useEffect(() => {
    if (!open) return;
    setGiftForm(buildInitialGiftForm(weeklyTop));
    setComboForm(buildInitialComboForm(weeklyTop));
    setCoinsForm(buildInitialChampionForm(weeklyTop.topCoinsWinner));
    setLikesForm(buildInitialChampionForm(weeklyTop.topLikesWinner));
    setLocalError(null);
  }, [open, weeklyTop]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, saving, onClose]);

  if (!open || typeof document === 'undefined') return null;

  const handleSelectCatalogGift = (giftIdRaw: string) => {
    const giftId = Number(giftIdRaw);
    const found = giftOptions.find((item) => item.id === giftId);
    if (!found) return;
    const qty = normalizePositiveIntInput(giftForm.quantity, 1);
    setGiftForm((prev) => ({
      ...prev,
      enabled: true,
      giftName: found.name,
      giftImageUrl: found.imageUrl ?? prev.giftImageUrl,
      coins: String(Math.max(1, found.diamond_count * qty)),
    }));
  };

  const handleSelectComboGift = (giftIdRaw: string) => {
    const giftId = Number(giftIdRaw);
    const found = giftOptions.find((item) => item.id === giftId);
    if (!found) return;
    setComboForm((prev) => ({
      ...prev,
      enabled: true,
      giftName: found.name,
      giftImageUrl: found.imageUrl ?? prev.giftImageUrl,
    }));
  };

  const handleGiftQuantityChange = (nextQuantityRaw: string) => {
    const matched = giftOptions.find(
      (item) => item.name.toLowerCase() === giftForm.giftName.trim().toLowerCase(),
    );
    const nextQty = normalizePositiveIntInput(nextQuantityRaw || '1', 1);
    setGiftForm((prev) => ({
      ...prev,
      enabled: true,
      quantity: nextQuantityRaw,
      ...(matched ? { coins: String(Math.max(1, matched.diamond_count * nextQty)) } : {}),
    }));
  };

  const validateHttpsOrEmpty = (raw: string, fieldLabel: string): string | null => {
    const trimmed = raw.trim();
    if (!trimmed) return null;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:') {
        return `${fieldLabel}: use apenas links seguros (https://).`;
      }
      return null;
    } catch {
      return `${fieldLabel}: informe uma URL HTTPS válida ou deixe em branco.`;
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setLocalError(null);

    const urlErrors = [
      giftForm.enabled ? validateHttpsOrEmpty(giftForm.avatarUrl, 'Foto Top Presente') : null,
      giftForm.enabled ? validateHttpsOrEmpty(giftForm.giftImageUrl, 'Imagem Top Presente') : null,
      comboForm.enabled ? validateHttpsOrEmpty(comboForm.avatarUrl, 'Foto Top Combo') : null,
      comboForm.enabled ? validateHttpsOrEmpty(comboForm.giftImageUrl, 'Imagem Top Combo') : null,
      coinsForm.enabled ? validateHttpsOrEmpty(coinsForm.avatarUrl, 'Foto Campeão Moedas') : null,
      likesForm.enabled ? validateHttpsOrEmpty(likesForm.avatarUrl, 'Foto Campeão Curtidas') : null,
    ].filter(Boolean);

    if (urlErrors.length > 0) {
      setLocalError(urlErrors[0] ?? 'Verifique as URLs informadas.');
      return;
    }

    if (giftForm.enabled && !giftForm.nickname.trim()) {
      setLocalError('Informe o nome da pessoa em Top Presente ou limpe o card.');
      return;
    }
    if (comboForm.enabled && !comboForm.nickname.trim()) {
      setLocalError('Informe o nome da pessoa em Top Combo ou limpe o card.');
      return;
    }
    if (coinsForm.enabled && !coinsForm.nickname.trim()) {
      setLocalError('Informe o nome da pessoa em Campeão de Moedas ou limpe o card.');
      return;
    }
    if (likesForm.enabled && !likesForm.nickname.trim()) {
      setLocalError('Informe o nome da pessoa em Campeão de Curtidas ou limpe o card.');
      return;
    }

    const patch: BattleTikTokAdminMvpPatch = {
      biggestGift: giftForm.enabled
        ? {
            nickname: giftForm.nickname.trim(),
            userKey: giftForm.userKey.trim() || undefined,
            avatarUrl: giftForm.avatarUrl.trim() || null,
            giftName: giftForm.giftName.trim() || 'Presente',
            giftImageUrl: giftForm.giftImageUrl.trim() || null,
            quantity: normalizePositiveIntInput(giftForm.quantity, 1),
            coins: normalizePositiveIntInput(giftForm.coins, 1),
          }
        : null,
      biggestCombo: comboForm.enabled
        ? {
            nickname: comboForm.nickname.trim(),
            userKey: comboForm.userKey.trim() || undefined,
            avatarUrl: comboForm.avatarUrl.trim() || null,
            giftName: comboForm.giftName.trim() || 'Combo',
            giftImageUrl: comboForm.giftImageUrl.trim() || null,
            comboCount: normalizePositiveIntInput(comboForm.comboCount, 1),
          }
        : null,
      topCoinsWinner: coinsForm.enabled
        ? {
            nickname: coinsForm.nickname.trim(),
            userKey: coinsForm.userKey.trim() || undefined,
            avatarUrl: coinsForm.avatarUrl.trim() || null,
            wins: normalizePositiveIntInput(coinsForm.wins, 1),
          }
        : null,
      topLikesWinner: likesForm.enabled
        ? {
            nickname: likesForm.nickname.trim(),
            userKey: likesForm.userKey.trim() || undefined,
            avatarUrl: likesForm.avatarUrl.trim() || null,
            wins: normalizePositiveIntInput(likesForm.wins, 1),
          }
        : null,
    };

    await onSave(patch);
  };

  const matchedGiftOptionId =
    giftOptions.find(
      (item) => item.name.toLowerCase() === giftForm.giftName.trim().toLowerCase(),
    )?.id ?? '';
  const matchedComboOptionId =
    giftOptions.find(
      (item) => item.name.toLowerCase() === comboForm.giftName.trim().toLowerCase(),
    )?.id ?? '';

  return createPortal(
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-5 bg-slate-950/85 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="btt-admin-mvp-modal-title"
      data-testid="btt-admin-mvp-modal"
    >
      <div className="relative w-full max-w-3xl max-h-[92dvh] flex flex-col rounded-2xl border border-emerald-400/35 bg-[#090F1E] shadow-2xl overflow-hidden text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 sm:py-4 border-b border-white/10 bg-[#0D162B] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-emerald-300" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="btt-admin-mvp-modal-title"
                className="text-sm sm:text-base font-extrabold text-white tracking-tight truncate"
              >
                Editor do Ranking Semanal (Exclusivo ADM)
              </h2>
              <p className="text-[11px] text-slate-400 truncate">
                Os emblemas ficam ativos na semana atual (zera automaticamente domingo 00:00) ou até outro participante superar o recorde.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Fechar editor do Ranking Semanal"
            className="w-11 h-11 sm:w-9 sm:h-9 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-300 hover:text-white cursor-pointer disabled:opacity-50 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body + Sticky Footer */}
        <form onSubmit={(e) => void handleSubmit(e)} className="flex-1 min-h-0 flex flex-col overflow-hidden">
          <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-4">
          {(localError || error) && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/40 bg-rose-950/60 px-3.5 py-2.5 text-xs font-medium text-rose-200"
            >
              {localError || error}
            </div>
          )}

          {/* 1. Top Presente */}
          <section className="rounded-xl border border-amber-400/25 bg-[#0E172A] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Gift className="w-4 h-4 text-amber-300" aria-hidden="true" />
                <h3 className="text-xs font-black uppercase tracking-wider text-amber-200">
                  Top Presente (Maior Presente)
                </h3>
              </div>
              <div className="flex items-center gap-2">
                {giftForm.enabled ? (
                  <button
                    type="button"
                    onClick={() => setGiftForm((prev) => ({ ...prev, enabled: false }))}
                    className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] rounded-lg border border-rose-500/35 bg-rose-950/40 px-3 py-1.5 text-xs sm:text-[11px] font-bold text-rose-200 hover:bg-rose-900/50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Limpar
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setGiftForm((prev) => ({ ...prev, enabled: true }))}
                    className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] rounded-lg border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs sm:text-[11px] font-bold text-amber-200 hover:bg-amber-500/25 cursor-pointer"
                  >
                    Ativar / Definir
                  </button>
                )}
              </div>
            </div>

            {giftForm.enabled ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-300">Pessoa (Nome exibido) *</span>
                  <input
                    type="text"
                    value={giftForm.nickname}
                    onChange={(e) => setGiftForm((prev) => ({ ...prev, nickname: e.target.value }))}
                    placeholder="Ex: Maria Clara"
                    maxLength={48}
                    data-testid="admin-mvp-gift-nickname"
                    className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg border border-white/15 bg-slate-950/90 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-300">@ Usuário TikTok (opcional)</span>
                  <input
                    type="text"
                    value={giftForm.userKey}
                    onChange={(e) => setGiftForm((prev) => ({ ...prev, userKey: e.target.value }))}
                    placeholder="Ex: mariaclara"
                    maxLength={48}
                    className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg border border-white/15 bg-slate-950/90 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-300">Catálogo de Presentes TikTok</span>
                  <select
                    value={matchedGiftOptionId}
                    onChange={(e) => handleSelectCatalogGift(e.target.value)}
                    data-testid="admin-mvp-gift-catalog"
                    className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg border border-white/15 bg-slate-950/90 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-amber-400"
                  >
                    <option value="">Personalizado / Selecionar presente...</option>
                    {giftOptions.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.diamond_count.toLocaleString('pt-BR')} moedas)
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-300">Nome do Presente</span>
                  <input
                    type="text"
                    value={giftForm.giftName}
                    onChange={(e) => setGiftForm((prev) => ({ ...prev, giftName: e.target.value }))}
                    placeholder="Ex: Leão, Universo TikTok, Rosa..."
                    maxLength={48}
                    data-testid="admin-mvp-gift-name"
                    className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg border border-white/15 bg-slate-950/90 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-300">Quantidade de Presentes</span>
                  <input
                    type="number"
                    min={1}
                    max={1000000}
                    value={giftForm.quantity}
                    onChange={(e) => handleGiftQuantityChange(e.target.value)}
                    data-testid="admin-mvp-gift-quantity"
                    className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg border border-white/15 bg-slate-950/90 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-amber-400 tabular-nums"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-300">Total de Moedas</span>
                  <input
                    type="number"
                    min={1}
                    max={100000000}
                    value={giftForm.coins}
                    onChange={(e) => setGiftForm((prev) => ({ ...prev, coins: e.target.value }))}
                    data-testid="admin-mvp-gift-coins"
                    className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg border border-white/15 bg-slate-950/90 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-amber-400 tabular-nums"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-300">Foto da Pessoa (URL HTTPS opcional)</span>
                  <input
                    type="url"
                    value={giftForm.avatarUrl}
                    onChange={(e) => setGiftForm((prev) => ({ ...prev, avatarUrl: e.target.value }))}
                    placeholder="https://..."
                    className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg border border-white/15 bg-slate-950/90 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-300">Ícone do Presente (URL HTTPS opcional)</span>
                  <input
                    type="url"
                    value={giftForm.giftImageUrl}
                    onChange={(e) =>
                      setGiftForm((prev) => ({ ...prev, giftImageUrl: e.target.value }))
                    }
                    placeholder="https://..."
                    className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg border border-white/15 bg-slate-950/90 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-amber-400"
                  />
                </label>
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                Card vazio — será exibido sem titular até que alguém envie presente ou você defina acima.
              </p>
            )}
          </section>

          {/* 2. Top Combo */}
          <section className="rounded-xl border border-fuchsia-400/25 bg-[#0E172A] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Flame className="w-4 h-4 text-fuchsia-300" aria-hidden="true" />
                <h3 className="text-xs font-black uppercase tracking-wider text-fuchsia-200">
                  Top Combo (Maior Sequência)
                </h3>
              </div>
              {comboForm.enabled ? (
                <button
                  type="button"
                  onClick={() => setComboForm((prev) => ({ ...prev, enabled: false }))}
                  className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] rounded-lg border border-rose-500/35 bg-rose-950/40 px-3 py-1.5 text-xs sm:text-[11px] font-bold text-rose-200 hover:bg-rose-900/50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Limpar
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setComboForm((prev) => ({ ...prev, enabled: true }))}
                  className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] rounded-lg border border-fuchsia-400/40 bg-fuchsia-500/15 px-3 py-1.5 text-xs sm:text-[11px] font-bold text-fuchsia-200 hover:bg-fuchsia-500/25 cursor-pointer"
                >
                  Ativar / Definir
                </button>
              )}
            </div>

            {comboForm.enabled ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-300">Pessoa (Nome exibido) *</span>
                  <input
                    type="text"
                    value={comboForm.nickname}
                    onChange={(e) => setComboForm((prev) => ({ ...prev, nickname: e.target.value }))}
                    placeholder="Ex: Lucas"
                    maxLength={48}
                    className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg border border-white/15 bg-slate-950/90 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-fuchsia-400"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-300">@ Usuário TikTok (opcional)</span>
                  <input
                    type="text"
                    value={comboForm.userKey}
                    onChange={(e) => setComboForm((prev) => ({ ...prev, userKey: e.target.value }))}
                    placeholder="Ex: lucaslive"
                    maxLength={48}
                    className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg border border-white/15 bg-slate-950/90 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-fuchsia-400"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-300">Presente do Combo</span>
                  <select
                    value={matchedComboOptionId}
                    onChange={(e) => handleSelectComboGift(e.target.value)}
                    className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg border border-white/15 bg-slate-950/90 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-fuchsia-400"
                  >
                    <option value="">Personalizado / Selecionar presente...</option>
                    {giftOptions.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name} ({g.diamond_count.toLocaleString('pt-BR')} moedas)
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-300">Quantidade do Combo (x)</span>
                  <input
                    type="number"
                    min={1}
                    max={1000000}
                    value={comboForm.comboCount}
                    onChange={(e) => setComboForm((prev) => ({ ...prev, comboCount: e.target.value }))}
                    className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg border border-white/15 bg-slate-950/90 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-fuchsia-400 tabular-nums"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-300">Nome do Presente</span>
                  <input
                    type="text"
                    value={comboForm.giftName}
                    onChange={(e) => setComboForm((prev) => ({ ...prev, giftName: e.target.value }))}
                    maxLength={48}
                    className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg border border-white/15 bg-slate-950/90 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-fuchsia-400"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-bold text-slate-300">Foto da Pessoa (URL HTTPS opcional)</span>
                  <input
                    type="url"
                    value={comboForm.avatarUrl}
                    onChange={(e) => setComboForm((prev) => ({ ...prev, avatarUrl: e.target.value }))}
                    placeholder="https://..."
                    className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg border border-white/15 bg-slate-950/90 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-fuchsia-400"
                  />
                </label>
              </div>
            ) : (
              <p className="text-xs text-slate-400">
                Card vazio — será preenchido automaticamente quando um participante fizer combo ou você definir acima.
              </p>
            )}
          </section>

          {/* 3 & 4. Campeões de Moedas e Curtidas */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <section className="rounded-xl border border-yellow-400/25 bg-[#0E172A] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Coins className="w-4 h-4 text-yellow-300" aria-hidden="true" />
                  <h3 className="text-xs font-black uppercase tracking-wider text-yellow-200">
                    Campeão de Moedas
                  </h3>
                </div>
                {coinsForm.enabled ? (
                  <button
                    type="button"
                    onClick={() => setCoinsForm((prev) => ({ ...prev, enabled: false }))}
                    className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] rounded-lg border border-rose-500/35 bg-rose-950/40 px-3 py-1.5 text-xs sm:text-[11px] font-bold text-rose-200 hover:bg-rose-900/50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Limpar
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setCoinsForm((prev) => ({ ...prev, enabled: true }))}
                    className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] rounded-lg border border-yellow-400/40 bg-yellow-500/15 px-3 py-1.5 text-xs sm:text-[11px] font-bold text-yellow-200 hover:bg-yellow-500/25 cursor-pointer"
                  >
                    Definir
                  </button>
                )}
              </div>

              {coinsForm.enabled ? (
                <div className="space-y-2.5">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-bold text-slate-300">Pessoa (Nome) *</span>
                    <input
                      type="text"
                      value={coinsForm.nickname}
                      onChange={(e) =>
                        setCoinsForm((prev) => ({ ...prev, nickname: e.target.value }))
                      }
                      placeholder="Ex: Rei das Moedas"
                      maxLength={48}
                      data-testid="admin-mvp-coins-nickname"
                      className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg border border-white/15 bg-slate-950/90 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-yellow-400"
                    />
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label className="block space-y-1">
                      <span className="text-[11px] font-bold text-slate-300">@ Usuário</span>
                      <input
                        type="text"
                        value={coinsForm.userKey}
                        onChange={(e) =>
                          setCoinsForm((prev) => ({ ...prev, userKey: e.target.value }))
                        }
                        placeholder="opcional"
                        maxLength={48}
                        className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg border border-white/15 bg-slate-950/90 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-yellow-400"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] font-bold text-slate-300">Vitórias</span>
                      <input
                        type="number"
                        min={1}
                        max={1000000}
                        value={coinsForm.wins}
                        onChange={(e) => setCoinsForm((prev) => ({ ...prev, wins: e.target.value }))}
                        data-testid="admin-mvp-coins-wins"
                        className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg border border-white/15 bg-slate-950/90 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-yellow-400 tabular-nums"
                      />
                    </label>
                  </div>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-bold text-slate-300">Foto (URL HTTPS opcional)</span>
                    <input
                      type="url"
                      value={coinsForm.avatarUrl}
                      onChange={(e) =>
                        setCoinsForm((prev) => ({ ...prev, avatarUrl: e.target.value }))
                      }
                      placeholder="https://..."
                      className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg border border-white/15 bg-slate-950/90 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-yellow-400"
                    />
                  </label>
                </div>
              ) : (
                <p className="text-xs text-slate-400">Sem campeão de moedas definido.</p>
              )}
            </section>

            <section className="rounded-xl border border-rose-400/25 bg-[#0E172A] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Heart className="w-4 h-4 text-rose-300" aria-hidden="true" />
                  <h3 className="text-xs font-black uppercase tracking-wider text-rose-200">
                    Campeão de Curtidas
                  </h3>
                </div>
                {likesForm.enabled ? (
                  <button
                    type="button"
                    onClick={() => setLikesForm((prev) => ({ ...prev, enabled: false }))}
                    className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] rounded-lg border border-rose-500/35 bg-rose-950/40 px-3 py-1.5 text-xs sm:text-[11px] font-bold text-rose-200 hover:bg-rose-900/50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Limpar
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setLikesForm((prev) => ({ ...prev, enabled: true }))}
                    className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 text-xs sm:text-[11px] font-bold text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                  >
                    Definir
                  </button>
                )}
              </div>

              {likesForm.enabled ? (
                <div className="space-y-2.5">
                  <label className="block space-y-1">
                    <span className="text-[11px] font-bold text-slate-300">Pessoa (Nome) *</span>
                    <input
                      type="text"
                      value={likesForm.nickname}
                      onChange={(e) =>
                        setLikesForm((prev) => ({ ...prev, nickname: e.target.value }))
                      }
                      placeholder="Ex: Rainha das Curtidas"
                      maxLength={48}
                      data-testid="admin-mvp-likes-nickname"
                      className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg border border-white/15 bg-slate-950/90 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-rose-400"
                    />
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <label className="block space-y-1">
                      <span className="text-[11px] font-bold text-slate-300">@ Usuário</span>
                      <input
                        type="text"
                        value={likesForm.userKey}
                        onChange={(e) =>
                          setLikesForm((prev) => ({ ...prev, userKey: e.target.value }))
                        }
                        placeholder="opcional"
                        maxLength={48}
                        className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg border border-white/15 bg-slate-950/90 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-rose-400"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] font-bold text-slate-300">Vitórias</span>
                      <input
                        type="number"
                        min={1}
                        max={1000000}
                        value={likesForm.wins}
                        onChange={(e) => setLikesForm((prev) => ({ ...prev, wins: e.target.value }))}
                        data-testid="admin-mvp-likes-wins"
                        className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg border border-white/15 bg-slate-950/90 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-rose-400 tabular-nums"
                      />
                    </label>
                  </div>
                  <label className="block space-y-1">
                    <span className="text-[11px] font-bold text-slate-300">Foto (URL HTTPS opcional)</span>
                    <input
                      type="url"
                      value={likesForm.avatarUrl}
                      onChange={(e) =>
                        setLikesForm((prev) => ({ ...prev, avatarUrl: e.target.value }))
                      }
                      placeholder="https://..."
                      className="w-full min-h-[44px] sm:min-h-[36px] rounded-lg border border-white/15 bg-slate-950/90 px-3 py-2 text-base sm:text-xs text-white focus:outline-none focus:border-rose-400"
                    />
                  </label>
                </div>
              ) : (
                <p className="text-xs text-slate-400">Sem campeão de curtidas definido.</p>
              )}
            </section>
          </div>
          </div>

          {/* Sticky Footer outside scroll area */}
          <div className="shrink-0 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 px-4 sm:px-5 py-3 border-t border-white/10 bg-[#0D162B]/95 backdrop-blur-md">
            <span className="inline-flex items-center gap-1.5 text-[11px] text-emerald-300 font-semibold">
              <Crown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Atualização sincronizada ao vivo com o link do TikTok LIVE</span>
            </span>
            <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="inline-flex items-center justify-center min-h-[44px] rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-4 py-2 text-xs font-bold text-slate-200 cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                data-testid="admin-mvp-save-btn"
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-xs font-black text-white shadow-lg shadow-emerald-900/40 cursor-pointer disabled:opacity-60"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Salvando...
                  </>
                ) : (
                  <>
                    <Save className="w-3.5 h-3.5" />
                    Salvar Semanal
                  </>
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>,
    document.body,
  );
}
