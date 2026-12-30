import { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Sparkles,
} from 'lucide-react';
import type { TutorialTopicId } from './tutorialData';

export interface FirstAccessOnboardingCardProps {
  hasHoursAvailable: boolean;
  boundTikTokUsername: string | null;
  isLiveConnected: boolean;
  hasPlayedOrConfigured?: boolean;
  onOpenTutorial: (topic?: TutorialTopicId) => void;
  onOpenFirstGame: () => void;
  onOpenStudioConfig: () => void;
  onOpenCredits: () => void;
}

interface ChecklistStep {
  id: string;
  title: string;
  description: string;
  completed: boolean;
  ctaLabel: string;
  onAction: () => void;
}

export function FirstAccessOnboardingCard({
  hasHoursAvailable,
  boundTikTokUsername,
  isLiveConnected,
  hasPlayedOrConfigured = false,
  onOpenTutorial,
  onOpenFirstGame,
  onOpenStudioConfig,
  onOpenCredits,
}: FirstAccessOnboardingCardProps) {
  const isNewUser = !boundTikTokUsername || !hasPlayedOrConfigured;
  const [expanded, setExpanded] = useState<boolean>(isNewUser);

  const steps: ChecklistStep[] = [
    {
      id: 'account-hours',
      title: '1. Conta ativa e saldo de horas',
      description: hasHoursAvailable
        ? 'Sua conta está pronta e com horas disponíveis para transmitir.'
        : 'Adicione horas via PIX para liberar suas transmissões ao vivo.',
      completed: hasHoursAvailable,
      ctaLabel: hasHoursAvailable ? 'Ver saldo' : 'Adicionar horas',
      onAction: onOpenCredits,
    },
    {
      id: 'bind-tiktok',
      title: '2. Vincular seu @ do TikTok',
      description: boundTikTokUsername
        ? `Perfil @${boundTikTokUsername} vinculado e pronto para sincronizar.`
        : 'Abra um jogo e informe seu @ na barra superior para conectar sua live.',
      completed: Boolean(boundTikTokUsername),
      ctaLabel: boundTikTokUsername ? 'Ver como conectar' : 'Vincular agora',
      onAction: boundTikTokUsername
        ? () => onOpenTutorial('conectar-live')
        : onOpenFirstGame,
    },
    {
      id: 'studio-setup',
      title: '3. Ajustar câmera, presentes ou LivePix',
      description:
        'Configure o formato 9:16, câmera dividida e widgets no Studio antes de entrar ao vivo.',
      completed: hasPlayedOrConfigured,
      ctaLabel: 'Abrir Studio',
      onAction: onOpenStudioConfig,
    },
    {
      id: 'go-live',
      title: '4. Conectar à sua live e jogar',
      description: isLiveConnected
        ? 'Transmissão conectada ao vivo! Seu público já pode interagir.'
        : 'Inicie sua live no TikTok, toque em Sincronizar e abra em Tela Cheia ou no PC.',
      completed: isLiveConnected,
      ctaLabel: 'Ver passo a passo',
      onAction: () => onOpenTutorial('celular-pc'),
    },
  ];

  const completedCount = steps.filter((s) => s.completed).length;
  const progressPct = Math.round((completedCount / steps.length) * 100);

  return (
    <section
      aria-label="Guia de primeiro acesso"
      data-testid="first-access-onboarding-card"
      className="rounded-2xl border border-[#00D8FF]/25 bg-[#121726] shadow-lg shadow-black/25 overflow-hidden"
    >
      <div className="px-4 sm:px-5 py-3.5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl border border-[#00D8FF]/30 bg-[#00D8FF]/10 text-[#00D8FF] flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-sm sm:text-base font-black tracking-tight text-white">
                Guia de Primeiro Acesso
              </h2>
              <span className="rounded-full border border-[#00D8FF]/30 bg-[#00D8FF]/10 px-2 py-0.5 font-mono text-[11px] font-bold text-[#7CEBFF] tabular-nums">
                {completedCount}/{steps.length} concluídos
              </span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Novo por aqui? Siga o checklist rápido ou abra o tutorial interativo passo a passo.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenTutorial('primeiro-acesso')}
            data-testid="onboarding-open-tutorial-btn"
            className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 min-h-[44px] lg:min-h-[38px] px-3.5 rounded-xl bg-[#FF1E56] hover:bg-[#E01447] text-white text-xs font-bold shadow-sm shadow-[#FF1E56]/25 transition-all cursor-pointer whitespace-nowrap active:scale-[0.98] touch-manipulation"
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Tutorial Guiado</span>
          </button>

          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            aria-expanded={expanded}
            aria-label={expanded ? 'Recolher checklist de primeiro acesso' : 'Mostrar checklist de primeiro acesso'}
            data-testid="onboarding-toggle-btn"
            className="inline-flex items-center justify-center gap-1 min-h-[44px] lg:min-h-[38px] px-3 rounded-xl border border-white/12 bg-[#090C15]/80 hover:bg-[#1A2136] text-xs font-semibold text-slate-200 transition-all cursor-pointer shrink-0 active:scale-[0.98] touch-manipulation"
          >
            <span>{expanded ? 'Ocultar' : 'Checklist'}</span>
            {expanded ? (
              <ChevronUp className="w-4 h-4 text-slate-400" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4 text-slate-400" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Slim Progress Track */}
      <div className="h-1 w-full bg-white/[0.06]">
        <div
          className="h-full bg-gradient-to-r from-[#00D8FF] to-[#FF1E56] transition-all duration-300"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {expanded && (
        <div className="p-4 sm:p-5 bg-[#090C15]/55 grid grid-cols-1 md:grid-cols-2 gap-3 ui-fade-up">
          {steps.map((step) => (
            <div
              key={step.id}
              className={`rounded-xl border p-3.5 flex flex-col justify-between gap-3 transition-colors ${
                step.completed
                  ? 'border-emerald-400/25 bg-emerald-950/15'
                  : 'border-white/10 bg-[#121726]'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {step.completed ? (
                  <CheckCircle2
                    className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                ) : (
                  <Circle
                    className="w-4 h-4 text-[#00D8FF] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0 space-y-0.5">
                  <h3 className="text-xs sm:text-sm font-bold text-white leading-snug">
                    {step.title}
                  </h3>
                  <p className="text-xs text-slate-400 leading-relaxed">{step.description}</p>
                </div>
              </div>

              <div className="pt-0.5">
                <button
                  type="button"
                  onClick={step.onAction}
                  className="inline-flex items-center justify-center gap-1.5 w-full sm:w-auto min-h-[44px] lg:min-h-[36px] px-3.5 rounded-xl border border-[#00D8FF]/25 bg-[#00D8FF]/10 hover:bg-[#00D8FF]/18 text-xs font-bold text-[#7CEBFF] hover:text-white transition-all cursor-pointer active:scale-[0.98] touch-manipulation"
                >
                  <span>{step.ctaLabel}</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
