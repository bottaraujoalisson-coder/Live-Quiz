import React from 'react';
import {
  Anchor,
  Compass,
  Flame,
  Heart,
  Play,
  RotateCcw,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Users,
  Waves,
  X,
} from 'lucide-react';
import type {
  VaultControlMode,
  VaultGiftPresetConfig,
  VaultLanguage,
  VaultSettings,
  VaultState,
} from '../../game/abyssalVault/types';

export interface AbyssalControlDrawerProps {
  open: boolean;
  onToggleOpen: () => void;
  settings: VaultSettings;
  vaultState: VaultState;
  onChangeSettings: (patch: Partial<VaultSettings>) => void;
  onStartExpedition: () => void;
  onPauseToggle: () => void;
  onAdvanceDepth: () => void;
  onRestart: () => void;
  onSimulateJoin: () => void;
  onSimulateEject: () => void;
  onSimulateLikes: (amount: number) => void;
  onSimulateShare: () => void;
  onSimulateFollow: (kind: 'follow' | 'subscribe') => void;
  onSimulateGiftTier: (tier: 'entry' | 'low' | 'medium' | 'high') => void;
  onSimulateOxygenBubble: () => void;
  onSimulateVote: (side: 'left' | 'right') => void;
  onSimulateTaunt: () => void;
}

export const AbyssalControlDrawer: React.FC<AbyssalControlDrawerProps> = ({
  open,
  onToggleOpen,
  settings,
  vaultState,
  onChangeSettings,
  onStartExpedition,
  onPauseToggle,
  onAdvanceDepth,
  onRestart,
  onSimulateJoin,
  onSimulateEject,
  onSimulateLikes,
  onSimulateShare,
  onSimulateFollow,
  onSimulateGiftTier,
  onSimulateOxygenBubble,
  onSimulateVote,
  onSimulateTaunt,
}) => {
  const updatePreset = (patch: Partial<VaultGiftPresetConfig>) => {
    onChangeSettings({
      giftPreset: {
        ...settings.giftPreset,
        ...patch,
      },
    });
  };

  if (!open) {
    if (vaultState.screenState === 'title') {
      return null;
    }
    if (settings.cleanLiveMode) {
      return (
        <button
          type="button"
          onClick={() => onChangeSettings({ cleanLiveMode: false })}
          className="absolute right-2.5 bottom-2.5 z-40 rounded-lg border border-white/20 bg-black/60 px-2 py-1 text-[10px] font-bold text-slate-300 hover:text-white cursor-pointer"
        >
          Painel (H)
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={onToggleOpen}
        aria-label="Abrir Painel do Streamer (H)"
        className="absolute right-2.5 top-20 z-40 flex items-center gap-1 rounded-lg border border-amber-400/50 bg-[#071324]/92 px-2.5 py-1.5 text-[10px] font-black uppercase tracking-wide text-amber-200 hover:bg-amber-500/20 shadow-lg cursor-pointer"
      >
        <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
        <span>Painel (H)</span>
      </button>
    );
  }

  return (
    <div
      role="dialog"
      aria-label="Painel do Streamer — Abismo do Ouro"
      className="absolute inset-y-2 right-2 z-50 w-[300px] max-w-[calc(100%-16px)] rounded-2xl border border-amber-400/50 bg-[#071120]/96 text-slate-100 shadow-2xl flex flex-col overflow-hidden"
    >
      <div className="flex items-center justify-between border-b border-white/10 px-3.5 py-2.5 bg-[#0b1930]">
        <div className="flex items-center gap-1.5">
          <Anchor className="w-4 h-4 text-amber-400" aria-hidden="true" />
          <span className="font-display text-xs font-black uppercase tracking-wider text-amber-200">
            Controle Abismo do Ouro
          </span>
        </div>
        <button
          type="button"
          onClick={onToggleOpen}
          aria-label="Fechar painel"
          className="w-7 h-7 rounded-lg border border-white/15 flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3 space-y-3.5 text-xs">
        {/* Expedition Controls */}
        <div className="space-y-1.5">
          <div className="text-[10px] font-black uppercase tracking-wider text-slate-400">
            Comando da Expedição (Rodada #{vaultState.roundNumber})
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={
                vaultState.screenState === 'title' ? onStartExpedition : onPauseToggle
              }
              className="rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-black py-1.5 text-[11px] flex items-center justify-center gap-1 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              {vaultState.screenState === 'paused' ? 'Retomar' : 'Pausar / Play'}
            </button>
            <button
              type="button"
              onClick={onAdvanceDepth}
              className="rounded-lg border border-cyan-400/50 bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-100 font-bold py-1.5 text-[11px] cursor-pointer"
            >
              Avançar Nível Agora
            </button>
            <button
              type="button"
              onClick={onRestart}
              className="col-span-2 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 text-white font-bold py-1.5 text-[11px] flex items-center justify-center gap-1 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reiniciar Rodada (100m)
            </button>
          </div>
        </div>

        {/* Mode & Language */}
        <div className="grid grid-cols-2 gap-2">
          <label className="space-y-1 block">
            <span className="text-[10px] font-bold uppercase text-slate-400">Modo</span>
            <select
              value={settings.controlMode}
              onChange={(e) =>
                onChangeSettings({ controlMode: e.target.value as VaultControlMode })
              }
              className="w-full rounded-lg border border-white/15 bg-slate-900 px-2 py-1.5 text-[11px] font-bold text-white"
            >
              <option value="autopilot">Piloto Automático</option>
              <option value="captain">Modo Capitão</option>
            </select>
          </label>

          <label className="space-y-1 block">
            <span className="text-[10px] font-bold uppercase text-slate-400">Idioma</span>
            <select
              value={settings.language}
              onChange={(e) => onChangeSettings({ language: e.target.value as VaultLanguage })}
              className="w-full rounded-lg border border-white/15 bg-slate-900 px-2 py-1.5 text-[11px] font-bold text-white"
            >
              <option value="pt">Português (PT-BR)</option>
              <option value="en">English (EN)</option>
            </select>
          </label>
        </div>

        {/* Likes Repair Goal + Toggles */}
        <div className="space-y-2 rounded-xl border border-white/10 bg-slate-950/60 p-2.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold text-emerald-300">Meta Reparo Curtidas</span>
            <span className="font-mono font-bold text-white">{settings.likesGoal}</span>
          </div>
          <input
            type="range"
            min={20}
            max={500}
            step={10}
            value={settings.likesGoal}
            onChange={(e) => onChangeSettings({ likesGoal: Number(e.target.value) })}
            className="w-full accent-emerald-400"
          />

          <div className="flex items-center justify-between pt-1">
            <span className="text-[11px] font-semibold text-slate-300">Bots Demo Automáticos</span>
            <button
              type="button"
              onClick={() => onChangeSettings({ autoFillDemoBots: !settings.autoFillDemoBots })}
              className={`rounded-md px-2 py-0.5 text-[10px] font-black cursor-pointer ${
                settings.autoFillDemoBots
                  ? 'bg-emerald-500/25 text-emerald-200 border border-emerald-400/50'
                  : 'bg-slate-800 text-slate-400 border border-white/10'
              }`}
            >
              {settings.autoFillDemoBots ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-300">Modo Live Limpo</span>
            <button
              type="button"
              onClick={() => {
                onChangeSettings({ cleanLiveMode: !settings.cleanLiveMode });
                onToggleOpen();
              }}
              className={`rounded-md px-2 py-0.5 text-[10px] font-black cursor-pointer ${
                settings.cleanLiveMode
                  ? 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                  : 'bg-slate-800 text-slate-400 border border-white/10'
              }`}
            >
              {settings.cleanLiveMode ? 'ATIVO' : 'DESLIGADO'}
            </button>
          </div>
        </div>

        {/* Gift Presets */}
        <div className="space-y-2 rounded-xl border border-white/10 bg-slate-950/60 p-2.5">
          <div className="text-[10px] font-black uppercase tracking-wider text-amber-300">
            Mapeamento de Presentes
          </div>
          <label className="block space-y-0.5">
            <span className="text-[10px] text-slate-400">Tier 1 (1–9 moedas)</span>
            <select
              value={settings.giftPreset.entryAction}
              onChange={(e) =>
                updatePreset({
                  entryAction: e.target.value as VaultGiftPresetConfig['entryAction'],
                })
              }
              className="w-full rounded-lg border border-white/15 bg-slate-900 px-2 py-1 text-[11px] text-white"
            >
              <option value="quick_weld">Solda Rápida (+3% Casco)</option>
              <option value="lantern_fish">Peixe-Lanterna (+5% Ouro)</option>
            </select>
          </label>
          <label className="block space-y-0.5">
            <span className="text-[10px] text-slate-400">Tier 3 (100–499 moedas)</span>
            <select
              value={settings.giftPreset.mediumAction}
              onChange={(e) =>
                updatePreset({
                  mediumAction: e.target.value as VaultGiftPresetConfig['mediumAction'],
                })
              }
              className="w-full rounded-lg border border-white/15 bg-slate-900 px-2 py-1 text-[11px] text-white"
            >
              <option value="armored_capsule">Cápsula Blindada (Seguro 60%)</option>
              <option value="tidal_wave">Onda Turbo (2x Ouro / +20% Risco)</option>
            </select>
          </label>
          <label className="block space-y-0.5">
            <span className="text-[10px] text-slate-400">Tier 4 (500+ moedas)</span>
            <select
              value={settings.giftPreset.highAction}
              onChange={(e) =>
                updatePreset({
                  highAction: e.target.value as VaultGiftPresetConfig['highAction'],
                })
              }
              className="w-full rounded-lg border border-white/15 bg-slate-900 px-2 py-1 text-[11px] text-white"
            >
              <option value="invoke_leviathan">Invocar Leviatã (3x Ouro / +40% Risco)</option>
              <option value="titanium_shield">Escudo de Titânio (0% Dano Próx.)</option>
            </select>
          </label>
        </div>

        {/* Offline Event Simulator */}
        <div className="space-y-1.5">
          <div className="text-[10px] font-black uppercase tracking-wider text-cyan-300">
            Simulador Offline (Chat · Curtidas · Presentes)
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={onSimulateJoin}
              className="rounded-lg border border-cyan-400/35 bg-cyan-500/15 hover:bg-cyan-500/25 px-2 py-1.5 text-[10px] font-bold text-cyan-100 flex items-center gap-1 cursor-pointer"
            >
              <Users className="w-3 h-3" /> + Entrar (1)
            </button>
            <button
              type="button"
              onClick={onSimulateEject}
              className="rounded-lg border border-emerald-400/35 bg-emerald-500/15 hover:bg-emerald-500/25 px-2 py-1.5 text-[10px] font-bold text-emerald-100 flex items-center gap-1 cursor-pointer"
            >
              <Compass className="w-3 h-3" /> + Ejetar (2)
            </button>
            <button
              type="button"
              onClick={() => onSimulateLikes(25)}
              className="rounded-lg border border-emerald-400/35 bg-emerald-500/15 hover:bg-emerald-500/25 px-2 py-1.5 text-[10px] font-bold text-emerald-100 flex items-center gap-1 cursor-pointer"
            >
              <Heart className="w-3 h-3" /> +25 Curtidas
            </button>
            <button
              type="button"
              onClick={onSimulateShare}
              className="rounded-lg border border-sky-400/35 bg-sky-500/15 hover:bg-sky-500/25 px-2 py-1.5 text-[10px] font-bold text-sky-100 flex items-center gap-1 cursor-pointer"
            >
              <Waves className="w-3 h-3" /> Share (-10% Dano)
            </button>
            <button
              type="button"
              onClick={() => onSimulateFollow('follow')}
              className="rounded-lg border border-amber-400/35 bg-amber-500/15 hover:bg-amber-500/25 px-2 py-1.5 text-[10px] font-bold text-amber-100 cursor-pointer"
            >
              Seguidor (Capacete)
            </button>
            <button
              type="button"
              onClick={onSimulateOxygenBubble}
              className="rounded-lg border border-yellow-400/40 bg-yellow-500/15 hover:bg-yellow-500/25 px-2 py-1.5 text-[10px] font-bold text-yellow-100 flex items-center gap-1 cursor-pointer"
            >
              <Sparkles className="w-3 h-3" /> Bolha O2 (2x)
            </button>
            <button
              type="button"
              onClick={() => onSimulateGiftTier('entry')}
              className="rounded-lg border border-pink-400/35 bg-pink-500/15 hover:bg-pink-500/25 px-2 py-1.5 text-[10px] font-bold text-pink-100 cursor-pointer"
            >
              Tier 1 (Rosa)
            </button>
            <button
              type="button"
              onClick={() => onSimulateGiftTier('low')}
              className="rounded-lg border border-cyan-400/35 bg-cyan-500/15 hover:bg-cyan-500/25 px-2 py-1.5 text-[10px] font-bold text-cyan-100 cursor-pointer"
            >
              Tier 2 (Sonar)
            </button>
            <button
              type="button"
              onClick={() => onSimulateGiftTier('medium')}
              className="rounded-lg border border-indigo-400/35 bg-indigo-500/15 hover:bg-indigo-500/25 px-2 py-1.5 text-[10px] font-bold text-indigo-100 flex items-center gap-1 cursor-pointer"
            >
              <Shield className="w-3 h-3" /> Tier 3 (Cápsula)
            </button>
            <button
              type="button"
              onClick={() => onSimulateGiftTier('high')}
              className="rounded-lg border border-fuchsia-400/40 bg-fuchsia-500/20 hover:bg-fuchsia-500/30 px-2 py-1.5 text-[10px] font-bold text-fuchsia-100 flex items-center gap-1 cursor-pointer"
            >
              <Flame className="w-3 h-3" /> Tier 4 (Leviatã)
            </button>
            <button
              type="button"
              onClick={() => onSimulateVote('left')}
              className="rounded-lg border border-cyan-400/30 bg-slate-900 px-2 py-1 text-[10px] font-bold text-cyan-200 cursor-pointer"
            >
              Votar ESQ
            </button>
            <button
              type="button"
              onClick={() => onSimulateVote('right')}
              className="rounded-lg border border-amber-400/30 bg-slate-900 px-2 py-1 text-[10px] font-bold text-amber-200 cursor-pointer"
            >
              Votar DIR
            </button>
            <button
              type="button"
              onClick={onSimulateTaunt}
              className="col-span-2 rounded-lg border border-white/15 bg-slate-900 px-2 py-1 text-[10px] font-bold text-slate-200 cursor-pointer"
            >
              Simular Comentário DESCER!
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
