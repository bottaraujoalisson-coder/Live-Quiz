import React, { useEffect, useState } from 'react';
import {
  Anchor,
  Compass,
  Crown,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  VAULT_BIOME_PALETTES,
  VAULT_COPY,
  resolveDiverRank,
} from '../../game/abyssalVault/vaultConfig';
import { getBiomeLabel } from '../../game/abyssalVault/vaultEngine';
import type { VaultLanguage, VaultRouteChoice, VaultState } from '../../game/abyssalVault/types';

export interface AbyssalBroadcastHudProps {
  vaultState: VaultState;
  language: VaultLanguage;
  soundEnabled: boolean;
  cleanLiveMode: boolean;
  captureMode: boolean;
  onStart: () => void;
  onPauseToggle: () => void;
  onRestart: () => void;
  onToggleSound: () => void;
  onVoteRoute: (choice: VaultRouteChoice) => void;
  onQuickJoinBot: () => void;
  onQuickEjectBot: () => void;
  onQuickAdvanceDepth: () => void;
}

export const AbyssalBroadcastHud: React.FC<AbyssalBroadcastHudProps> = ({
  vaultState,
  language,
  soundEnabled,
  cleanLiveMode,
  captureMode,
  onStart,
  onPauseToggle,
  onRestart,
  onToggleSound,
  onVoteRoute,
  onQuickJoinBot,
  onQuickEjectBot,
  onQuickAdvanceDepth,
}) => {
  const copy = VAULT_COPY[language];
  const palette = VAULT_BIOME_PALETTES[vaultState.biome];
  const [ghostHull, setGhostHull] = useState(vaultState.hull);

  // Delayed trailing damage bar (snaps cleanly to 0 on implosion)
  useEffect(() => {
    if (vaultState.hull <= 0) {
      setGhostHull(0);
      return;
    }
    if (vaultState.hull >= ghostHull) {
      setGhostHull(vaultState.hull);
      return;
    }
    const timer = window.setTimeout(() => {
      setGhostHull(vaultState.hull);
    }, 520);
    return () => window.clearTimeout(timer);
  }, [vaultState.hull, ghostHull]);

  const now = Date.now();
  const remainingSec =
    vaultState.screenState === 'paused' && vaultState.pausedRemainingMs !== null
      ? Math.max(0, Math.ceil(vaultState.pausedRemainingMs / 1000))
      : Math.max(0, Math.ceil((vaultState.phaseEndsAt - now) / 1000));

  const aboardCount = vaultState.crew.filter((m) => m.status === 'aboard').length;
  const ejectedCount = vaultState.crew.filter((m) => m.status === 'ejected').length;
  const topSession3 = Object.values(vaultState.profiles)
    .sort((a, b) => b.totalSavedGold - a.totalSavedGold || b.engineerPoints - a.engineerPoints)
    .slice(0, 3);

  const hullColor =
    vaultState.hull > 55 ? '#34d399' : vaultState.hull > 25 ? '#fbbf24' : '#f43f5e';
  const likesPct = Math.min(100, Math.round((vaultState.likesProgress / Math.max(1, vaultState.likesGoal)) * 100));

  const totalVotes = vaultState.bifurcation.leftVotes + vaultState.bifurcation.rightVotes;
  const leftVotePct =
    totalVotes > 0 ? Math.round((vaultState.bifurcation.leftVotes / totalVotes) * 100) : 50;

  const phaseBadgeText =
    vaultState.phase === 'boarding'
      ? copy.boardingTitle
      : vaultState.phase === 'descent'
        ? copy.descentTitle
        : vaultState.phase === 'decision'
          ? copy.decisionTitle
          : copy.podiumTitle;

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between select-none">
      {/* ZONE 1 (0-16% Top): Diegetic Brass/Navy Telemetry Strip (hidden on Title Screen) */}
      {vaultState.screenState !== 'title' ? (
      <div className="px-2.5 pt-2.5 space-y-1.5 bg-gradient-to-b from-[#040a16]/90 via-[#040a16]/60 to-transparent pb-2">
        <div className="flex items-center justify-start gap-2">
          <div className="flex items-center gap-1.5 rounded-lg border border-amber-400/40 bg-[#071324]/92 px-2 py-1 shadow-md">
            <Compass className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
            <span className="font-mono text-[12px] font-extrabold text-white tabular-nums">
              {vaultState.depthMeters}m
            </span>
            <span className="text-[10px] font-bold uppercase tracking-wide text-cyan-200 truncate max-w-[105px]">
              {getBiomeLabel(vaultState, language)}
            </span>
          </div>

          <div className="flex items-center gap-1.5 rounded-lg border border-amber-400/35 bg-[#071324]/92 px-2 py-1 shadow-md">
            <span className="text-[10px] font-bold uppercase text-amber-200/80">
              {copy.goldLabel}
            </span>
            <span className="font-mono text-[12px] font-black text-amber-300 tabular-nums">
              {vaultState.baseGold.toLocaleString('pt-BR')}
            </span>
            <span className="font-mono text-[10px] font-bold text-amber-100/80 tabular-nums">
              ({vaultState.multiplier.toFixed(1)}x)
            </span>
          </div>

          {!captureMode && (
            <div className="ml-auto flex items-center gap-1 pointer-events-auto">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleSound();
                }}
                aria-label={soundEnabled ? 'Silenciar áudio (M)' : 'Ativar áudio (M)'}
                className="w-7 h-7 rounded-lg border border-white/20 bg-[#081326]/90 flex items-center justify-center text-slate-200 hover:text-white hover:border-amber-300/60 cursor-pointer"
              >
                {soundEnabled ? (
                  <Volume2 className="w-3.5 h-3.5 text-amber-300" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5 text-slate-400" />
                )}
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onPauseToggle();
                }}
                aria-label={vaultState.screenState === 'paused' ? 'Retomar (P)' : 'Pausar (P)'}
                className="w-7 h-7 rounded-lg border border-white/20 bg-[#081326]/90 flex items-center justify-center text-slate-200 hover:text-white hover:border-amber-300/60 cursor-pointer"
              >
                {vaultState.screenState === 'paused' ? (
                  <Play className="w-3.5 h-3.5 text-emerald-300" />
                ) : (
                  <Pause className="w-3.5 h-3.5 text-white" />
                )}
              </button>
            </div>
          )}
        </div>

        {/* Hull Integrity Bar + Crew Counts + Round Timer */}
        <div className="flex items-center gap-2">
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider mb-0.5">
              <span className="text-slate-200 flex items-center gap-1">
                {copy.hullLabel}
                {vaultState.shieldActiveForNextDescent && (
                  <Shield className="w-3 h-3 text-cyan-300 inline" />
                )}
              </span>
              <span
                className="font-mono tabular-nums"
                style={{ color: hullColor }}
              >
                {Math.round(vaultState.hull)}%
              </span>
            </div>
            <div className="relative h-2.5 w-full rounded-full bg-slate-950/90 border border-white/15 overflow-hidden">
              <div
                className="absolute inset-y-0 left-0 bg-rose-400/70 transition-all duration-300"
                style={{ width: `${Math.max(0, Math.min(100, ghostHull))}%` }}
              />
              <div
                className="absolute inset-y-0 left-0 transition-all duration-200"
                style={{
                  width: `${Math.max(0, Math.min(100, vaultState.hull))}%`,
                  backgroundColor: hullColor,
                }}
              />
            </div>
          </div>

          <div className="shrink-0 rounded-lg border border-white/15 bg-[#071324]/92 px-2 py-0.5 text-right">
            <div className="text-[9px] font-bold uppercase tracking-wider text-cyan-200">
              {phaseBadgeText}
            </div>
            <div className="font-mono text-[11px] font-black text-white tabular-nums">
              {remainingSec}s · {aboardCount}↓ / {ejectedCount}↑
            </div>
          </div>
        </div>

        {/* Compact Top 3 Session Leaders Row */}
        {topSession3.length > 0 && vaultState.screenState === 'playing' && (
          <div className="flex items-center gap-1.5 overflow-hidden text-[10px]">
            <span className="shrink-0 font-bold uppercase tracking-wider text-amber-300/90 flex items-center gap-0.5">
              <Crown className="w-3 h-3" /> {copy.top3Title}:
            </span>
            {topSession3.map((p, idx) => (
              <span
                key={p.userId}
                className="truncate rounded bg-[#071324]/88 border border-amber-400/25 px-1.5 py-0.5 font-mono text-[10px] text-amber-100 tabular-nums"
              >
                #{idx + 1} @{p.username.slice(0, 9)} {p.totalSavedGold.toLocaleString('pt-BR')}
              </span>
            ))}
          </div>
        )}
      </div>
      ) : (
        <div />
      )}

      {/* ZONE 2 (16-65% Center Stage): Floating Event Banners & Sonar Readout */}
      <div className="flex-1 relative px-3 pt-1 flex flex-col items-center justify-start pointer-events-none">
        <div className="w-full max-w-[320px] space-y-1">
          {vaultState.banners.slice(-2).map((b) => {
            const accentBorder =
              b.accent === 'gold'
                ? 'border-amber-400/70 bg-[#1c1306]/92 text-amber-100'
                : b.accent === 'emerald'
                  ? 'border-emerald-400/70 bg-[#051d14]/92 text-emerald-100'
                  : b.accent === 'rose'
                    ? 'border-rose-400/75 bg-[#23080e]/92 text-rose-100'
                    : b.accent === 'purple'
                      ? 'border-fuchsia-400/75 bg-[#1a0a28]/92 text-fuchsia-100'
                      : 'border-cyan-400/70 bg-[#051b26]/92 text-cyan-100';
            return (
              <div
                key={b.id}
                className={`rounded-xl border px-3 py-1.5 text-center shadow-lg ${accentBorder}`}
              >
                <div className="text-[11px] font-black tracking-wide uppercase">{b.title}</div>
                <div className="text-[10px] font-semibold opacity-90">{b.subtitle}</div>
              </div>
            );
          })}

          {vaultState.sonar.active && vaultState.sonar.revealedOutcome && (
            <div className="rounded-xl border border-cyan-300/70 bg-[#041d29]/92 px-3 py-1 text-center shadow-md">
              <div className="text-[9px] font-bold uppercase tracking-widest text-cyan-300">
                {copy.sonarTitle}
              </div>
              <div className="text-[11px] font-black text-white">
                {vaultState.sonar.revealedOutcome === 'extreme'
                  ? language === 'pt'
                    ? 'PERIGO EXTREMO DETECTADO'
                    : 'EXTREME DANGER AHEAD'
                  : vaultState.sonar.revealedOutcome === 'treasure_chest'
                    ? language === 'pt'
                      ? 'BAÚ DE TESOURO (+50% OURO)'
                      : 'TREASURE CHEST (+50% GOLD)'
                    : language === 'pt'
                      ? 'CORRENTE ESTÁVEL'
                      : 'STABLE CURRENT'}
              </div>
            </div>
          )}

          {vaultState.abyssalTensionActive && vaultState.screenState === 'playing' && (
            <div className="rounded-lg border border-rose-500/80 bg-rose-950/90 px-2.5 py-0.5 text-center text-[10px] font-black tracking-widest text-rose-200 uppercase animate-pulse">
              {copy.abyssalTensionLabel} · CASCO &lt; 20%
            </div>
          )}
        </div>
      </div>

      {/* ZONE 3 + ZONE 4 (65-100% Lower HUD + Darkened TikTok Chat Safe Zone) */}
      {vaultState.screenState !== 'title' && (
      <div className="px-2.5 pb-2.5 pt-2 space-y-1.5 bg-gradient-to-t from-[#020612]/95 via-[#020612]/78 to-transparent">
        {/* Bifurcation Route Poll when active */}
        {vaultState.bifurcation.active && vaultState.screenState === 'playing' && (
          <div className="pointer-events-auto rounded-xl border border-cyan-400/45 bg-[#061527]/94 p-2 space-y-1.5 shadow-lg">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => onVoteRoute('safe')}
                className={`rounded-lg border px-2 py-1 text-left transition-colors cursor-pointer ${
                  vaultState.bifurcation.chosenRoute === 'safe'
                    ? 'border-cyan-300 bg-cyan-500/25 text-white'
                    : 'border-cyan-400/35 bg-cyan-950/50 text-cyan-100 hover:bg-cyan-900/60'
                }`}
              >
                <div className="text-[10px] font-black truncate">{copy.routeLeftLabel}</div>
                <div className="font-mono text-[11px] font-bold text-cyan-300 tabular-nums">
                  {vaultState.bifurcation.leftVotes} ({leftVotePct}%)
                </div>
              </button>
              <button
                type="button"
                onClick={() => onVoteRoute('treasure')}
                className={`rounded-lg border px-2 py-1 text-left transition-colors cursor-pointer ${
                  vaultState.bifurcation.chosenRoute === 'treasure'
                    ? 'border-amber-300 bg-amber-500/25 text-white'
                    : 'border-amber-400/35 bg-amber-950/50 text-amber-100 hover:bg-amber-900/60'
                }`}
              >
                <div className="text-[10px] font-black truncate">{copy.routeRightLabel}</div>
                <div className="font-mono text-[11px] font-bold text-amber-300 tabular-nums">
                  {vaultState.bifurcation.rightVotes} ({100 - leftVotePct}%)
                </div>
              </button>
            </div>
          </div>
        )}

        {/* Collective Likes Weld Progress Bar */}
        <div className="rounded-xl border border-emerald-400/35 bg-[#06181a]/90 px-2.5 py-1.5">
          <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider mb-1">
            <span className="text-emerald-300">{copy.likesRepairLabel} (+8%)</span>
            <span className="font-mono text-emerald-100 tabular-nums">
              {vaultState.likesProgress} / {vaultState.likesGoal}
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-950/90 border border-white/10 overflow-hidden">
            <div
              className="h-full bg-emerald-400 transition-all duration-200"
              style={{ width: `${likesPct}%` }}
            />
          </div>
        </div>

        {/* Phase Callout + Flat Command Legend */}
        <div className="text-center space-y-0.5">
          <div className="text-[11px] font-bold text-amber-200">
            {vaultState.phase === 'boarding' ? copy.boardingHint : copy.decisionHint}
          </div>
          <div className="text-[9.5px] font-bold tracking-wide text-slate-300/90 uppercase">
            {copy.commandLegend}
          </div>
        </div>

        {/* Interactive Quick-Controls row (Studio mode only, hidden in Capture or Clean Live) */}
        {!captureMode && !cleanLiveMode && vaultState.screenState === 'playing' && (
          <div className="pointer-events-auto flex items-center justify-center gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={onQuickJoinBot}
              className="rounded-lg border border-cyan-400/40 bg-cyan-950/80 hover:bg-cyan-900/80 px-2 py-1 text-[10px] font-bold text-cyan-100 cursor-pointer"
            >
              + Bot Entrar (1)
            </button>
            <button
              type="button"
              onClick={onQuickEjectBot}
              className="rounded-lg border border-emerald-400/40 bg-emerald-950/80 hover:bg-emerald-900/80 px-2 py-1 text-[10px] font-bold text-emerald-100 cursor-pointer"
            >
              Bot Ejetar (2)
            </button>
            <button
              type="button"
              onClick={onQuickAdvanceDepth}
              className="rounded-lg border border-amber-400/45 bg-amber-950/80 hover:bg-amber-900/80 px-2 py-1 text-[10px] font-bold text-amber-100 cursor-pointer"
            >
              Descer Agora →
            </button>
          </div>
        )}
      </div>
      )}

      {/* TITLE SCREEN OVERLAY */}
      {vaultState.screenState === 'title' && (
        <div className="pointer-events-auto absolute inset-0 z-30 flex flex-col items-center justify-between px-6 py-8 bg-gradient-to-b from-[#030916]/80 via-[#041122]/45 to-[#030812]/90">
          <div className="pt-4 text-center space-y-2">
            {/* Custom Inline SVG Brass Bathyscaphe Title Lockup */}
            <svg
              viewBox="0 0 260 112"
              className="w-56 h-auto mx-auto drop-shadow-[0_6px_18px_rgba(0,0,0,0.8)]"
              aria-hidden="true"
            >
              <circle cx="130" cy="46" r="34" fill="#0f172a" stroke="#fbbf24" strokeWidth="5" />
              <circle cx="130" cy="46" r="24" fill="#0c4a6e" stroke="#38bdf8" strokeWidth="2.5" />
              <circle cx="122" cy="39" r="6" fill="#fef08a" opacity="0.7" />
              <rect x="86" y="38" width="12" height="16" rx="4" fill="#d97706" stroke="#fde68a" strokeWidth="1.5" />
              <rect x="162" y="38" width="12" height="16" rx="4" fill="#d97706" stroke="#fde68a" strokeWidth="1.5" />
              <rect x="108" y="4" width="44" height="6" rx="3" fill="#fde68a" />
              <rect x="125" y="9" width="10" height="7" fill="#b45309" />
              <text
                x="130"
                y="102"
                textAnchor="middle"
                fill="#fbbf24"
                fontFamily="Outfit, sans-serif"
                fontWeight="900"
                fontSize="22"
                letterSpacing="1.5"
              >
                {copy.title.toUpperCase()}
              </text>
            </svg>
            <p className="text-xs sm:text-sm font-medium text-cyan-100/90 max-w-[280px] mx-auto">
              {copy.subtitle}
            </p>
          </div>

          <div className="w-full max-w-[270px] space-y-3 text-center">
            <button
              type="button"
              data-start="true"
              onClick={onStart}
              style={{ borderColor: palette.accentHex }}
              className="w-full py-3.5 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display text-base font-black uppercase tracking-wider shadow-[0_10px_30px_rgba(245,158,11,0.4)] cursor-pointer transition-transform active:scale-95 flex items-center justify-center gap-2"
            >
              <Anchor className="w-5 h-5" aria-hidden="true" />
              {copy.startBtn}
            </button>
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-300/80">
              ENTRAR (1) · SAIR (2) · ESPAÇO INICIAR · H PAINEL
            </p>
          </div>
        </div>
      )}

      {/* PAUSED MODAL */}
      {vaultState.screenState === 'paused' && (
        <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center p-5 bg-[#030814]/82">
          <div className="w-full max-w-[290px] rounded-2xl border border-amber-400/50 bg-[#081529] p-5 text-center space-y-4 shadow-2xl">
            <h2 className="font-display text-lg font-black text-amber-300 uppercase tracking-wide">
              {copy.pausedTitle}
            </h2>
            <div className="grid grid-cols-2 gap-2 text-center">
              <div className="rounded-lg bg-slate-950/70 border border-white/10 p-2">
                <div className="text-[10px] uppercase text-slate-400">Profundidade</div>
                <div className="font-mono text-sm font-black text-white tabular-nums">
                  {vaultState.depthMeters}m
                </div>
              </div>
              <div className="rounded-lg bg-slate-950/70 border border-white/10 p-2">
                <div className="text-[10px] uppercase text-slate-400">{copy.hullLabel}</div>
                <div className="font-mono text-sm font-black text-emerald-300 tabular-nums">
                  {Math.round(vaultState.hull)}%
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <button
                type="button"
                onClick={onPauseToggle}
                className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase tracking-wider cursor-pointer"
              >
                {copy.resumeBtn}
              </button>
              <button
                type="button"
                onClick={onRestart}
                className="w-full py-2 rounded-xl border border-white/20 bg-white/5 hover:bg-white/10 text-white font-bold text-xs uppercase tracking-wider cursor-pointer flex items-center justify-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {copy.restartBtn}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PODIUM / END OF ROUND OVERLAY */}
      {vaultState.screenState === 'gameover' && vaultState.podium && (
        <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center p-4 bg-[#030814]/84">
          <div className="w-full max-w-[330px] rounded-2xl border border-amber-400/55 bg-[#071324] p-4 space-y-3 shadow-2xl">
            <div className="text-center space-y-0.5">
              <div
                className={`font-display text-base font-black uppercase tracking-wide ${
                  vaultState.podium.outcome === 'victory_1000m'
                    ? 'text-amber-300'
                    : vaultState.podium.outcome === 'implosion'
                      ? 'text-rose-400'
                      : 'text-cyan-300'
                }`}
              >
                {vaultState.podium.outcome === 'victory_1000m'
                  ? language === 'pt'
                    ? 'VITÓRIA NA FOSSA 1.000m (2x OURO!)'
                    : '1,000m VAULT VICTORY (2x GOLD!)'
                  : vaultState.podium.outcome === 'implosion'
                    ? language === 'pt'
                      ? `CASCO IMPLODIU A ${vaultState.podium.finalDepthMeters}m!`
                      : `HULL IMPLODED AT ${vaultState.podium.finalDepthMeters}m!`
                    : language === 'pt'
                      ? 'TODOS EJETARAM A SALVO!'
                      : 'ALL DIVERS EJECTED SAFELY!'}
              </div>
              <div className="text-[11px] font-bold text-slate-300 font-mono tabular-nums">
                {copy.nextRestartLabel} {remainingSec}s
              </div>
            </div>

            {/* Top 3 Extractions of This Round */}
            <div className="space-y-1">
              <div className="text-[10px] font-extrabold uppercase tracking-wider text-amber-200">
                {language === 'pt' ? 'Top 3 Extrações da Rodada' : 'Top 3 Round Extractions'}
              </div>
              {vaultState.podium.topExtractions.length > 0 ? (
                vaultState.podium.topExtractions.map((item, idx) => {
                  const rankSpec = resolveDiverRank(vaultState.profiles[item.userId]?.totalSavedGold ?? item.gold);
                  return (
                    <div
                      key={item.userId}
                      className="flex items-center justify-between rounded-lg border border-white/10 bg-slate-950/70 px-2.5 py-1.5 text-xs"
                    >
                      <span className="font-bold text-white truncate">
                        #{idx + 1} @{item.username}
                        <span
                          className="ml-1.5 text-[9px] uppercase font-bold"
                          style={{ color: rankSpec.ringColor }}
                        >
                          {language === 'pt' ? rankSpec.labelPt : rankSpec.labelEn}
                        </span>
                      </span>
                      <span className="font-mono font-black text-amber-300 tabular-nums shrink-0">
                        +{item.gold.toLocaleString('pt-BR')}
                      </span>
                    </div>
                  );
                })
              ) : (
                <div className="rounded-lg border border-white/10 bg-slate-950/60 px-2.5 py-2 text-center text-[11px] text-slate-400">
                  {language === 'pt' ? 'Nenhum ouro salvo nesta descida.' : 'No gold saved this dive.'}
                </div>
              )}
            </div>

            {/* Bravest & Biggest Sink Badges (Adaptive 1 or 2 column layout) */}
            {(vaultState.podium.bravest || vaultState.podium.biggestSink) && (
              <div
                className={`grid gap-2 ${
                  vaultState.podium.bravest && vaultState.podium.biggestSink
                    ? 'grid-cols-2'
                    : 'grid-cols-1'
                }`}
              >
                {vaultState.podium.bravest && (
                  <div className="rounded-lg border border-emerald-400/35 bg-emerald-950/35 p-2">
                    <div className="text-[9px] font-extrabold uppercase text-emerald-300 truncate">
                      {copy.bravestLabel}
                    </div>
                    <div className="text-[11px] font-black text-white truncate">
                      @{vaultState.podium.bravest.username}
                    </div>
                    <div className="font-mono text-[10px] text-emerald-200 tabular-nums">
                      +{vaultState.podium.bravest.courageBonus.toLocaleString('pt-BR')} bônus
                    </div>
                  </div>
                )}
                {vaultState.podium.biggestSink && (
                  <div className="rounded-lg border border-rose-400/35 bg-rose-950/35 p-2">
                    <div className="text-[9px] font-extrabold uppercase text-rose-300 truncate">
                      {copy.sunkMostLabel}
                    </div>
                    <div className="text-[11px] font-black text-white truncate">
                      @{vaultState.podium.biggestSink.username}
                    </div>
                    <div className="font-mono text-[10px] text-rose-200 tabular-nums">
                      -{vaultState.podium.biggestSink.lostGold.toLocaleString('pt-BR')} ouro
                    </div>
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              data-start="true"
              onClick={onRestart}
              className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs uppercase tracking-wider cursor-pointer"
            >
              {copy.restartBtn}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
