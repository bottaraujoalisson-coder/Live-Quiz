import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Camera,
  CheckCircle2,
  Clock,
  Gamepad2,
  Gift,
  Lightbulb,
  Monitor,
  QrCode,
  Radio,
  Rocket,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Wallet,
  X,
} from 'lucide-react';
import {
  TUTORIAL_TOPICS,
  getTutorialTopicById,
  type TutorialActionTarget,
  type TutorialStepItem,
  type TutorialTopicId,
} from './tutorialData';

export interface PlatformTutorialModalProps {
  open: boolean;
  initialTopic?: TutorialTopicId;
  isAuthenticated?: boolean;
  onClose: () => void;
  onAction?: (target: TutorialActionTarget) => void;
}

function StepIcon({ iconKey }: { iconKey: TutorialStepItem['iconKey'] }) {
  const cls = 'w-5 h-5 text-[#00D8FF] shrink-0';
  switch (iconKey) {
    case 'rocket':
      return <Rocket className={cls} aria-hidden="true" />;
    case 'tiktok':
      return <Sparkles className={cls} aria-hidden="true" />;
    case 'gamepad':
      return <Gamepad2 className={cls} aria-hidden="true" />;
    case 'radio':
      return <Radio className={cls} aria-hidden="true" />;
    case 'smartphone':
      return <Smartphone className={cls} aria-hidden="true" />;
    case 'monitor':
      return <Monitor className={cls} aria-hidden="true" />;
    case 'camera':
      return <Camera className={cls} aria-hidden="true" />;
    case 'sliders':
      return <SlidersHorizontal className={cls} aria-hidden="true" />;
    case 'gift':
      return <Gift className={cls} aria-hidden="true" />;
    case 'qr':
      return <QrCode className={cls} aria-hidden="true" />;
    case 'clock':
      return <Clock className={cls} aria-hidden="true" />;
    case 'wallet':
      return <Wallet className={cls} aria-hidden="true" />;
    case 'shield':
    default:
      return <ShieldCheck className={cls} aria-hidden="true" />;
  }
}

export function PlatformTutorialModal({
  open,
  initialTopic = 'primeiro-acesso',
  isAuthenticated = false,
  onClose,
  onAction,
}: PlatformTutorialModalProps) {
  const [topicId, setTopicId] = useState<TutorialTopicId>(initialTopic);
  const [stepIndex, setStepIndex] = useState(0);
  const contentScrollRef = useRef<HTMLDivElement | null>(null);
  const topicTabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    if (!open) return;
    setTopicId(initialTopic);
    setStepIndex(0);
  }, [open, initialTopic]);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    if (contentScrollRef.current) {
      contentScrollRef.current.scrollTop = 0;
    }
  }, [open, topicId, stepIndex]);

  useEffect(() => {
    if (!open) return;
    const activeTabEl = topicTabRefs.current[topicId];
    if (activeTabEl && typeof activeTabEl.scrollIntoView === 'function') {
      activeTabEl.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [open, topicId]);

  if (!open) return null;

  const topic = getTutorialTopicById(topicId);
  const safeIndex = Math.min(stepIndex, topic.steps.length - 1);
  const step = topic.steps[safeIndex];
  const isFirstStep = safeIndex === 0;
  const isLastStep = safeIndex >= topic.steps.length - 1;
  const progressPct = Math.round(((safeIndex + 1) / topic.steps.length) * 100);

  const handleSelectTopic = (nextId: TutorialTopicId) => {
    setTopicId(nextId);
    setStepIndex(0);
  };

  const resolveActionTarget = (target: TutorialActionTarget): TutorialActionTarget => {
    if (!isAuthenticated && (target === 'games' || target === 'live-config' || target === 'credits')) {
      return target === 'credits' ? 'plans' : 'register';
    }
    if (isAuthenticated && (target === 'login' || target === 'register')) {
      return 'games';
    }
    return target;
  };

  const resolveActionLabel = (stepItem: TutorialStepItem): string | null => {
    if (!stepItem.actionTarget || !stepItem.actionLabel) return null;
    if (!isAuthenticated) {
      if (stepItem.actionTarget === 'credits') return 'Ver Planos';
      if (stepItem.actionTarget === 'games' || stepItem.actionTarget === 'live-config') {
        return 'Criar Conta e Começar';
      }
    }
    if (isAuthenticated && (stepItem.actionTarget === 'register' || stepItem.actionTarget === 'login')) {
      return 'Ir para Jogos';
    }
    return stepItem.actionLabel;
  };

  const resolvedActionLabel = resolveActionLabel(step);

  const handlePrimaryAction = () => {
    if (!step.actionTarget) return;
    const resolved = resolveActionTarget(step.actionTarget);
    onClose();
    onAction?.(resolved);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="platform-tutorial-title"
      data-testid="platform-tutorial-modal"
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div
        className="fixed inset-0 bg-black/80 backdrop-blur-sm ui-backdrop-fade"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full sm:max-w-2xl max-h-[92dvh] flex flex-col rounded-t-3xl sm:rounded-2xl border border-white/12 bg-[#121726] text-slate-100 shadow-2xl overflow-hidden overscroll-contain ui-sheet-up">
        {/* Mobile grab handle */}
        <div className="sm:hidden flex justify-center pt-2 pb-0.5 shrink-0" aria-hidden="true">
          <span className="h-1 w-10 rounded-full bg-white/20" />
        </div>

        {/* Modal Header */}
        <div className="px-4 sm:px-6 pt-2.5 sm:pt-4 pb-3 border-b border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl border border-[#00D8FF]/30 bg-[#00D8FF]/12 text-[#00D8FF] flex items-center justify-center shrink-0">
              <BookOpen className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#00D8FF]">
                Central de Tutoriais
              </p>
              <h2
                id="platform-tutorial-title"
                className="font-display text-base sm:text-lg font-black tracking-tight text-white truncate"
              >
                {topic.title}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            data-testid="tutorial-modal-close-btn"
            aria-label="Fechar tutorial"
            className="w-11 h-11 lg:w-9 lg:h-9 rounded-xl border border-white/12 bg-[#090C15]/80 hover:bg-white/10 text-slate-300 hover:text-white flex items-center justify-center shrink-0 cursor-pointer transition-all active:scale-[0.96] touch-manipulation"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Topic Switcher Strip with Horizontal Fade Cue */}
        <div className="relative border-b border-white/10 bg-[#090C15]/60 shrink-0">
          <div
            role="tablist"
            aria-label="Tópicos de tutorial"
            className="px-4 sm:px-6 py-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar snap-x pr-10 sm:pr-6"
          >
            {TUTORIAL_TOPICS.map((item) => {
              const active = item.id === topic.id;
              return (
                <button
                  key={item.id}
                  ref={(el) => {
                    topicTabRefs.current[item.id] = el;
                  }}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  data-testid={`tutorial-topic-${item.id}`}
                  onClick={() => handleSelectTopic(item.id)}
                  className={`snap-start inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-[36px] px-3 rounded-xl border text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer transition-all active:scale-[0.98] touch-manipulation ${
                    active
                      ? 'border-[#00D8FF]/50 bg-[#00D8FF]/15 text-white'
                      : 'border-white/10 bg-[#121726] text-slate-300 hover:text-white hover:border-white/20'
                  }`}
                >
                  <span>{item.shortLabel}</span>
                  {item.recommendedForFirstAccess && (
                    <span className="rounded-full bg-[#FF1E56] text-white px-1.5 py-0.5 text-[10px] font-extrabold uppercase leading-none">
                      Início
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none sm:hidden absolute inset-y-0 right-0 w-9 bg-gradient-to-l from-[#090C15] to-transparent"
          />
        </div>

        {/* Step Content Area */}
        <div
          ref={contentScrollRef}
          className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-6 py-4 sm:py-5 space-y-4"
        >
          {/* Progress Bar */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-400">{topic.subtitle}</span>
              <span className="font-mono font-bold text-[#00D8FF] shrink-0 tabular-nums">
                {safeIndex + 1}/{topic.steps.length}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#00D8FF] to-[#FF1E56] transition-all duration-200"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          {/* Step Card */}
          <div
            key={`${topic.id}-${step.id}`}
            data-testid={`tutorial-step-${step.id}`}
            className="rounded-2xl border border-white/10 bg-[#090C15]/85 p-4 sm:p-5 space-y-4 ui-fade-up"
          >
            <div className="flex items-start gap-3">
              <div className="w-11 h-11 rounded-xl border border-[#00D8FF]/30 bg-[#00D8FF]/10 flex items-center justify-center shrink-0">
                <StepIcon iconKey={step.iconKey} />
              </div>
              <div className="min-w-0 space-y-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#00D8FF]">
                  {step.badge}
                </p>
                <h3 className="font-display text-lg sm:text-xl font-black tracking-tight text-white leading-snug">
                  {step.title}
                </h3>
                <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">{step.summary}</p>
              </div>
            </div>

            <ul className="space-y-2.5 pt-1">
              {step.bullets.map((bullet) => (
                <li key={bullet} className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-200">
                  <CheckCircle2
                    className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span className="leading-relaxed">{bullet}</span>
                </li>
              ))}
            </ul>

            <div className="rounded-xl border border-[#00D8FF]/25 bg-[#00D8FF]/8 px-3.5 py-3 flex items-start gap-2.5 text-xs text-slate-200">
              <Lightbulb className="w-4 h-4 text-[#00D8FF] shrink-0 mt-0.5" aria-hidden="true" />
              <p className="leading-relaxed">
                <strong className="text-white">Dica:</strong> {step.tip}
              </p>
            </div>

            {resolvedActionLabel && onAction && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={handlePrimaryAction}
                  data-testid="tutorial-step-action-btn"
                  className="inline-flex items-center justify-center gap-2 w-full sm:w-auto min-h-[44px] px-4 rounded-xl border border-[#00D8FF]/40 bg-[#00D8FF]/12 hover:bg-[#00D8FF]/20 text-xs sm:text-sm font-bold text-[#7CEBFF] transition-all cursor-pointer active:scale-[0.98] touch-manipulation"
                >
                  <span>{resolvedActionLabel}</span>
                  <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>

          {/* Step Dots Selector — Full 44x44px Touch Targets */}
          <div className="flex items-center justify-center gap-0.5 pt-0.5" aria-label="Etapas do tutorial">
            {topic.steps.map((item, idx) => {
              const active = idx === safeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setStepIndex(idx)}
                  aria-label={`Ir para etapa ${idx + 1}: ${item.title}`}
                  aria-current={active ? 'step' : undefined}
                  className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-full cursor-pointer transition-transform active:scale-95 touch-manipulation"
                >
                  <span
                    aria-hidden="true"
                    className={`h-2.5 rounded-full transition-all ${
                      active ? 'w-7 bg-[#00D8FF]' : 'w-2.5 bg-white/25 hover:bg-white/45'
                    }`}
                  />
                </button>
              );
            })}
          </div>
        </div>

        {/* Sticky Footer Controls with Native Dark Safe-Area */}
        <div
          className="px-4 sm:px-6 pt-3 border-t border-white/10 bg-[#090C15]/95 flex items-center justify-between gap-2.5 shrink-0"
          style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom, 0px))' }}
        >
          <button
            type="button"
            disabled={isFirstStep}
            onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
            data-testid="tutorial-prev-btn"
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-xl border border-white/15 bg-[#121726] hover:bg-[#1A2136] text-xs sm:text-sm font-bold text-slate-200 disabled:opacity-40 disabled:pointer-events-none cursor-pointer transition-all active:scale-[0.98] touch-manipulation"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Anterior</span>
          </button>

          {!isLastStep ? (
            <button
              type="button"
              onClick={() => setStepIndex((i) => Math.min(topic.steps.length - 1, i + 1))}
              data-testid="tutorial-next-btn"
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 min-h-[44px] px-5 rounded-xl bg-[#FF1E56] hover:bg-[#E01447] text-xs sm:text-sm font-bold text-white shadow-md shadow-[#FF1E56]/25 cursor-pointer transition-all active:scale-[0.98] touch-manipulation"
            >
              <span>Próximo passo</span>
              <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              data-testid="tutorial-finish-btn"
              className="flex-1 sm:flex-none inline-flex items-center justify-center gap-1.5 min-h-[44px] px-5 rounded-xl bg-[#FF1E56] hover:bg-[#E01447] text-xs sm:text-sm font-bold text-white shadow-md shadow-[#FF1E56]/25 cursor-pointer transition-all active:scale-[0.98] touch-manipulation"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Entendi, começar!</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
