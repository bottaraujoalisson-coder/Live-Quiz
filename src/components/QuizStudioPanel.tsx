import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Megaphone,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  SkipForward,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  LiveConnectionStatus,
  LiveQuizState,
  QuizQuestion,
  QuizTtsVoiceName,
} from '../types/tiktok';
import {
  DEFAULT_QUIZ_QUESTIONS,
  QUIZ_CATEGORIES,
  checkQuizStartEligibility,
  validateQuizQuestionInput,
} from '../utils/quizHelpers';
import {
  createQuizQuestionInSupabase,
  deleteQuizQuestionInSupabase,
  fetchQuizQuestionsFromSupabase,
  updateQuizQuestionInSupabase,
} from '../utils/quizRepository';
import { Button, Input, Select } from './ui/primitives';

interface QuizStudioPanelProps {
  authToken?: string | null;
  status: LiveConnectionStatus;
  viewerCount: number;
  quizNotice: string | null;
  quiz: LiveQuizState;
  voiceEnabled: boolean;
  voiceName: QuizTtsVoiceName;
  autoplayBlocked: boolean;
  ttsError: string | null;
  onToggleVoice: () => void;
  onVoiceNameChange: (voice: QuizTtsVoiceName) => void;
  onUnlockAudio: () => void;
  onSpeakQuestionNow: () => void;
  onSelectQuestion: (question: QuizQuestion, startTimer?: boolean) => void;
  onSyncPool: (questions: QuizQuestion[]) => void;
  onStartBattery: () => void;
  onPauseBattery: () => void;
  onTriggerIntermission: () => void;
  onToggleReveal: (revealed: boolean) => void;
  onResetVotes: () => void;
  onResetScoreboard: () => void;
  isAdmin?: boolean;
}

export function QuizStudioPanel({
  authToken,
  status,
  viewerCount,
  quizNotice,
  quiz,
  voiceEnabled,
  voiceName,
  autoplayBlocked,
  ttsError,
  onToggleVoice,
  onVoiceNameChange,
  onUnlockAudio,
  onSpeakQuestionNow,
  onSelectQuestion,
  onSyncPool,
  onStartBattery,
  onPauseBattery,
  onTriggerIntermission,
  onToggleReveal,
  onResetVotes,
  onResetScoreboard,
  isAdmin = false,
}: QuizStudioPanelProps) {
  const [questions, setQuestions] = useState<QuizQuestion[]>(DEFAULT_QUIZ_QUESTIONS);
  const [hasLoadedBank, setHasLoadedBank] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('Todas');
  const [questionSearch, setQuestionSearch] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(50);

  // Create / Edit question form
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null);
  const [formCategory, setFormCategory] = useState<string>(QUIZ_CATEGORIES[0]);
  const [customCategory, setCustomCategory] = useState('');
  const [formQuestion, setFormQuestion] = useState('');
  const [formOptA, setFormOptA] = useState('');
  const [formOptB, setFormOptB] = useState('');
  const [formOptC, setFormOptC] = useState('');
  const [formCorrect, setFormCorrect] = useState<0 | 1 | 2>(0);
  const [savingQuestion, setSavingQuestion] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const loadQuestionsSilently = useCallback(async () => {
    const res = await fetchQuizQuestionsFromSupabase(authToken);
    if (res.status === 'connected' && res.questions.length > 0) {
      setQuestions(res.questions);
      setHasLoadedBank(true);
    } else {
      setQuestions(DEFAULT_QUIZ_QUESTIONS);
    }
  }, [authToken]);

  useEffect(() => {
    void loadQuestionsSilently();
  }, [loadQuestionsSilently]);

  const categories = useMemo(() => {
    const set = new Set<string>(QUIZ_CATEGORIES);
    for (const q of questions) {
      if (q.category.trim()) set.add(q.category.trim());
    }
    return ['Todas', ...Array.from(set)];
  }, [questions]);

  const categoryQuestions = useMemo(() => {
    if (selectedCategory === 'Todas') return questions;
    return questions.filter((q) => q.category === selectedCategory);
  }, [questions, selectedCategory]);

  const filteredQuestions = useMemo(() => {
    const term = questionSearch.trim().toLowerCase();
    if (!term) return categoryQuestions;
    return categoryQuestions.filter(
      (q) =>
        q.question.toLowerCase().includes(term) ||
        q.category.toLowerCase().includes(term) ||
        q.options.some((opt) => opt.toLowerCase().includes(term)),
    );
  }, [categoryQuestions, questionSearch]);

  const visibleQuestions = useMemo(
    () => filteredQuestions.slice(0, visibleLimit),
    [filteredQuestions, visibleLimit],
  );

  // Sync active question pool (selected category) with the quiz engine only after DB questions load
  useEffect(() => {
    if (!hasLoadedBank) return;
    const pool = categoryQuestions.length > 0 ? categoryQuestions : questions;
    if (pool.length > 0) {
      onSyncPool(pool);
    }
  }, [hasLoadedBank, categoryQuestions, questions, onSyncPool]);

  const isLiveActive = status === 'connected' || Boolean(isAdmin);
  const eligibility = checkQuizStartEligibility(status, viewerCount, Boolean(isAdmin));

  const handleAdminSimVote = useCallback(
    async (letter: 'A' | 'B' | 'C') => {
      if (!isAdmin) return;
      try {
        await fetch('/api/quiz/admin-test-vote', {
          method: 'POST',
          credentials: 'include',
          headers: {
            'Content-Type': 'application/json',
            Accept: 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
          },
          body: JSON.stringify({ letter }),
        });
      } catch {
        // Ignore transient network hiccup
      }
    },
    [isAdmin, authToken],
  );

  const handleNextQuestion = useCallback(() => {
    const pool = categoryQuestions.length > 0 ? categoryQuestions : questions;
    if (pool.length === 0) return;
    const candidates = pool.length > 1 ? pool.filter((q) => q.id !== quiz.activeQuestion.id) : pool;
    const picked = candidates[Math.floor(Math.random() * candidates.length)] ?? pool[0];
    onSelectQuestion(picked, eligibility.ok && quiz.autoLoop);
  }, [categoryQuestions, questions, quiz.activeQuestion.id, quiz.autoLoop, eligibility.ok, onSelectQuestion]);

  const isBatteryRunning =
    quiz.autoLoop &&
    (quiz.phase === 'question' || quiz.phase === 'reveal' || quiz.phase === 'intermission');

  const handleStartEditQuestion = (q: QuizQuestion) => {
    setEditingQuestionId(q.id);
    const isPresetCat = (QUIZ_CATEGORIES as readonly string[]).includes(q.category);
    setFormCategory(isPresetCat ? q.category : '__custom__');
    setCustomCategory(isPresetCat ? '' : q.category);
    setFormQuestion(q.question);
    setFormOptA(q.options[0] || '');
    setFormOptB(q.options[1] || '');
    setFormOptC(q.options[2] || '');
    setFormCorrect(q.correctOption);
    setFormError(null);
    setFormSuccess(null);
    setShowCreateForm(true);
  };

  const handleCreateQuestion = async (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    const chosenCategory = formCategory === '__custom__' ? customCategory : formCategory;

    const check = validateQuizQuestionInput({
      category: chosenCategory,
      question: formQuestion,
      optionA: formOptA,
      optionB: formOptB,
      optionC: formOptC,
      correctOption: formCorrect,
    });

    if (!check.ok) {
      setFormError(check.error);
      return;
    }

    setSavingQuestion(true);
    if (editingQuestionId) {
      const updated = await updateQuizQuestionInSupabase(editingQuestionId, check.data, authToken);
      setSavingQuestion(false);
      if (!updated.ok) {
        setFormError(updated.error);
        return;
      }
      setQuestions((prev) =>
        prev.map((q) => (q.id === updated.question.id ? updated.question : q)),
      );
      if (quiz.activeQuestion.id === updated.question.id) {
        onSelectQuestion(updated.question, false);
      }
      setEditingQuestionId(null);
      setFormQuestion('');
      setFormOptA('');
      setFormOptB('');
      setFormOptC('');
      setFormCorrect(0);
      setCustomCategory('');
      setFormSuccess('Pergunta atualizada com sucesso.');
      return;
    }

    const saved = await createQuizQuestionInSupabase(check.data, authToken);
    setSavingQuestion(false);

    if (!saved.ok) {
      setFormError(saved.error);
      return;
    }

    setQuestions((prev) => {
      const persisted = prev.filter(
        (q) => (q.source === 'saved' || q.source === 'supabase') && q.id !== saved.question.id,
      );
      return [saved.question, ...persisted];
    });
    onSelectQuestion(saved.question, eligibility.ok && isBatteryRunning);
    setFormQuestion('');
    setFormOptA('');
    setFormOptB('');
    setFormOptC('');
    setFormCorrect(0);
    setCustomCategory('');
    setFormSuccess(
      eligibility.ok && isBatteryRunning
        ? 'Pergunta salva e rodada de 20s iniciada.'
        : 'Pergunta salva e selecionada para o quiz.',
    );
  };

  const handleDeleteQuestion = async (question: QuizQuestion) => {
    setFormError(null);
    const res = await deleteQuizQuestionInSupabase(question.id, authToken);
    if (!res.ok) {
      setFormError(res.error);
      return;
    }
    if (editingQuestionId === question.id) {
      setEditingQuestionId(null);
      setShowCreateForm(false);
    }
    setQuestions((prev) => {
      const next = prev.filter((item) => item.id !== question.id);
      return next.length > 0 ? next : DEFAULT_QUIZ_QUESTIONS;
    });
  };

  return (
    <div className="space-y-4">
      {/* Automatic Live Lifecycle + 10-Question Battery Controls */}
      <div className="rounded-xl border border-white/10 bg-[#070B14]/80 px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-slate-200">
          {quiz.phase === 'intermission'
            ? `Intervalo 1m30s · Bateria #${quiz.batteryNumber}`
            : `Bateria #${quiz.batteryNumber} · Pergunta ${quiz.batteryIndex}/${quiz.batterySize} (20s)`}
        </span>
        <span
          data-testid="quiz-battery-status"
          className={`font-mono text-[11px] font-bold ${
            isBatteryRunning
              ? 'text-emerald-400'
              : quiz.waitingForViewers && status === 'connected'
                ? 'text-amber-300'
                : 'text-slate-400'
          }`}
        >
          {isBatteryRunning
            ? 'Automático ativo'
            : quiz.waitingForViewers && status === 'connected'
              ? 'Pausado (0 na live)'
              : status === 'connected'
                ? 'Pausado'
                : 'Aguardando live'}
        </span>
      </div>

      {(!eligibility.ok || quizNotice) && (
        <div
          data-testid="quiz-eligibility-alert"
          role="status"
          className="rounded-xl border border-amber-500/35 bg-amber-950/35 px-3 py-2 flex items-start gap-2 text-[11px] text-amber-200 leading-snug"
        >
          <AlertCircle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{quizNotice || (!eligibility.ok ? eligibility.reason : '')}</span>
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
        <Button
          type="button"
          data-testid="start-quiz-battery-btn"
          variant={isBatteryRunning ? 'amber' : 'primary'}
          size="md"
          onClick={isBatteryRunning ? onPauseBattery : onStartBattery}
          disabled={!isBatteryRunning && !eligibility.ok}
          className="col-span-2 sm:col-span-1 px-2 text-xs"
        >
          {isBatteryRunning ? (
            <>
              <Pause className="w-3.5 h-3.5" aria-hidden="true" />
              Pausar Quiz
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5" aria-hidden="true" />
              {quiz.roundId > 0 ? 'Retomar Quiz' : 'Iniciar Quiz'}
            </>
          )}
        </Button>

        <Button
          type="button"
          variant={quiz.revealed ? 'emerald' : 'secondary'}
          size="md"
          onClick={() => onToggleReveal(!quiz.revealed)}
          disabled={!isLiveActive || quiz.phase === 'intermission'}
          className="px-2 text-xs"
        >
          {quiz.revealed ? (
            <>
              <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
              Ocultar
            </>
          ) : (
            <>
              <Eye className="w-3.5 h-3.5" aria-hidden="true" />
              Revelar
            </>
          )}
        </Button>

        <Button
          type="button"
          variant="outline"
          size="md"
          onClick={handleNextQuestion}
          disabled={!isLiveActive}
          className="px-2 text-xs"
        >
          <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
          Próxima
        </Button>
      </div>

      {isAdmin && (
        <div
          data-testid="quiz-admin-test-toolbar"
          className="rounded-xl border border-emerald-500/35 bg-emerald-950/35 p-3 space-y-2"
        >
          <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-emerald-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block w-2 h-2 rounded-full bg-emerald-400" aria-hidden="true" />
              Modo Teste Livre (Exclusivo Admin · Sem Conta/Live)
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(['A', 'B', 'C'] as const).map((letter) => (
              <Button
                key={letter}
                type="button"
                variant="emerald"
                size="sm"
                data-testid={`quiz-admin-sim-vote-${letter}`}
                onClick={() => void handleAdminSimVote(letter)}
                className="text-xs font-bold"
              >
                Votar {letter}
              </Button>
            ))}
          </div>
        </div>
      )}

      {/* Male Voice + Timer Tick & Alarm Clock SFX Controls */}
      <div className="rounded-xl border border-white/10 bg-[#070B14]/75 p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto">
            <button
              type="button"
              onClick={onToggleVoice}
              aria-pressed={voiceEnabled}
              className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 h-11 sm:h-8 px-3 sm:px-2.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                voiceEnabled
                  ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300'
                  : 'bg-[#0F172A] border-white/15 text-slate-400'
              }`}
            >
              {voiceEnabled ? (
                <>
                  <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Áudio ligado
                </>
              ) : (
                <>
                  <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                  Áudio mudo
                </>
              )}
            </button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onSpeakQuestionNow}
            >
              Testar voz
            </Button>
          </div>

          <Select
            aria-label="Escolher voz do narrador"
            data-testid="free-male-voice-select"
            value={voiceName}
            onChange={(e) => onVoiceNameChange(e.target.value as QuizTtsVoiceName)}
            className="h-11 sm:h-8 w-full sm:w-auto px-2.5"
          >
            <option value="antonio_normal">Antônio · Natural</option>
            <option value="antonio_grave">Antônio · Grave</option>
            <option value="antonio_animado">Antônio · Animado</option>
          </Select>
        </div>

        <p className="text-[11px] text-slate-400 leading-snug">
          Música contínua estilo game show de TV, narração masculina, tique-taque nos 20s e despertador ao encerrar.
        </p>

        {autoplayBlocked && voiceEnabled && (
          <button
            type="button"
            onClick={onUnlockAudio}
            className="w-full min-h-[44px] sm:min-h-0 h-11 sm:h-8 rounded-lg bg-sky-600 text-white text-xs font-semibold hover:bg-sky-500 transition-colors cursor-pointer"
          >
            Clique aqui para liberar o áudio automático
          </button>
        )}

        {ttsError && (
          <p className="text-[11px] text-rose-300 leading-snug">
            Não foi possível reproduzir a narração agora. Tente novamente.
          </p>
        )}
      </div>

      {/* Ranking Shoutout Intermission & Reset Controls */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-1.5">
        <button
          type="button"
          onClick={onTriggerIntermission}
          disabled={!isLiveActive}
          className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-0 h-11 sm:h-8 px-2.5 rounded-lg border border-sky-500/35 bg-sky-950/40 text-xs sm:text-[11px] font-semibold text-sky-200 hover:bg-sky-900/50 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
        >
          <Megaphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Anunciar Tops
        </button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onResetVotes}
          disabled={quiz.totalVotes === 0 && !quiz.revealed && !quiz.roundActive}
          className="px-2 text-[11px]"
        >
          <RotateCcw className="w-3 h-3 shrink-0" aria-hidden="true" />
          Zerar votos
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onResetScoreboard}
          disabled={
            quiz.heroesScore === 0 &&
            quiz.villainScore === 0 &&
            (quiz.heroesBatteriesWon ?? 0) === 0 &&
            (quiz.villainBatteriesWon ?? 0) === 0 &&
            quiz.scorerRankings.length === 0
          }
          className="px-2 text-[11px]"
        >
          <Trash2 className="w-3 h-3 shrink-0" aria-hidden="true" />
          Zerar Placar
        </Button>
      </div>

      {/* Category Filter + Create Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-end gap-2">
        <div className="flex-1 min-w-0">
          <label
            htmlFor="quiz-category-filter"
            className="block text-xs font-semibold text-slate-300 mb-1"
          >
            Categoria ({categoryQuestions.length})
          </label>
          <Select
            id="quiz-category-filter"
            value={selectedCategory}
            onChange={(e) => {
              setSelectedCategory(e.target.value);
              setVisibleLimit(50);
            }}
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </Select>
        </div>

        <Button
          type="button"
          variant="secondary"
          size="md"
          onClick={() => {
            setEditingQuestionId(null);
            setFormQuestion('');
            setFormOptA('');
            setFormOptB('');
            setFormOptC('');
            setFormCorrect(0);
            setCustomCategory('');
            setShowCreateForm((prev) => !prev);
            setFormError(null);
            setFormSuccess(null);
          }}
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          Nova Pergunta
        </Button>
      </div>

      {/* Collapsible Create / Edit Question Form */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateQuestion}
          className="rounded-xl border border-white/10 bg-[#070B14]/85 p-3.5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold text-white">
              {editingQuestionId ? 'Editar pergunta' : 'Nova pergunta'}
            </h4>
            <button
              type="button"
              onClick={() => {
                setEditingQuestionId(null);
                setShowCreateForm(false);
              }}
              className="min-h-[44px] sm:min-h-0 px-2.5 text-xs sm:text-[11px] font-medium text-slate-400 hover:text-white cursor-pointer"
            >
              Fechar
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="new-q-category"
                className="block text-[11px] font-medium text-slate-300 mb-1"
              >
                Categoria
              </label>
              <Select
                id="new-q-category"
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
              >
                {QUIZ_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
                <option value="__custom__">+ Outra categoria...</option>
              </Select>
            </div>

            {formCategory === '__custom__' && (
              <div>
                <label
                  htmlFor="new-q-custom-cat"
                  className="block text-[11px] font-medium text-slate-300 mb-1"
                >
                  Nome da categoria
                </label>
                <Input
                  id="new-q-custom-cat"
                  type="text"
                  maxLength={40}
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                  placeholder="Ex: Futebol"
                  className="h-11 sm:h-9 text-base sm:text-xs"
                />
              </div>
            )}
          </div>

          <div>
            <label htmlFor="new-q-text" className="block text-[11px] font-medium text-slate-300 mb-1">
              Pergunta
            </label>
            <Input
              id="new-q-text"
              type="text"
              maxLength={180}
              value={formQuestion}
              onChange={(e) => setFormQuestion(e.target.value)}
              placeholder="Ex: Qual é a capital da Austrália?"
              className="h-11 sm:h-9 text-base sm:text-xs"
            />
          </div>

          <div className="space-y-2">
            <span className="block text-[11px] font-medium text-slate-300">
              3 opções de resposta (marque a correta — as letras A, B e C alternam de posição a cada rodada)
            </span>
            {([0, 1, 2] as const).map((idx) => {
              const val = idx === 0 ? formOptA : idx === 1 ? formOptB : formOptC;
              const setter = idx === 0 ? setFormOptA : idx === 1 ? setFormOptB : setFormOptC;
              const label = `Letra ${idx === 0 ? 'A' : idx === 1 ? 'B' : 'C'}`;
              return (
                <div key={label} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="correct-option"
                    aria-label={`Marcar ${label} como correta`}
                    checked={formCorrect === idx}
                    onChange={() => setFormCorrect(idx)}
                    className="w-5 h-5 sm:w-4 sm:h-4 accent-emerald-500 cursor-pointer shrink-0"
                  />
                  <span className="text-[11px] font-semibold text-slate-400 w-14 shrink-0">
                    {label}
                  </span>
                  <Input
                    type="text"
                    maxLength={80}
                    value={val}
                    onChange={(e) => setter(e.target.value)}
                    placeholder={`Digite a ${label.toLowerCase()}`}
                    className="flex-1 h-11 sm:h-8 px-2.5 text-base sm:text-xs"
                  />
                </div>
              );
            })}
          </div>

          {formError && <p className="text-[11px] text-rose-300 leading-snug">{formError}</p>}
          {formSuccess && <p className="text-[11px] text-emerald-300 leading-snug">{formSuccess}</p>}

          <Button
            type="submit"
            variant="primary"
            size="md"
            disabled={savingQuestion}
            className="w-full"
          >
            {savingQuestion
              ? 'Salvando...'
              : editingQuestionId
                ? 'Atualizar Pergunta'
                : eligibility.ok && isBatteryRunning
                  ? 'Salvar e Iniciar Rodada (20s)'
                  : 'Salvar Pergunta'}
          </Button>
        </form>
      )}

      {/* Question Bank List (Paginated for 500+ Questions) */}
      <div className="rounded-xl border border-white/10 overflow-hidden bg-[#070B14]/80">
        <div className="px-3 py-2.5 bg-[#0F172A]/80 border-b border-white/10 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-300">
              {eligibility.ok && isBatteryRunning
                ? 'Clique para sortear na tela (20s)'
                : 'Perguntas cadastradas (sorteio aleatório)'}
            </span>
            <span
              data-testid="quiz-question-count"
              className="font-mono text-[11px] text-slate-400 tabular-nums"
            >
              {filteredQuestions.length} perguntas
            </span>
          </div>
          <Input
            type="search"
            aria-label="Buscar perguntas do quiz"
            value={questionSearch}
            onChange={(e) => {
              setQuestionSearch(e.target.value);
              setVisibleLimit(50);
            }}
            placeholder="Buscar pergunta ou resposta..."
            className="h-11 sm:h-8 px-3 sm:px-2.5 text-base sm:text-xs"
          />
        </div>

        <ul className="max-h-60 overflow-y-auto divide-y divide-white/5 bg-[#070B14]/60">
          {visibleQuestions.map((q) => {
            const isActive = quiz.activeQuestion.id === q.id;
            return (
              <li
                key={q.id}
                className={`flex items-start justify-between gap-2 px-3 py-2.5 transition-colors ${
                  isActive ? 'bg-rose-500/15' : 'hover:bg-white/[0.04]'
                }`}
              >
                <button
                  type="button"
                  disabled={!isLiveActive}
                  onClick={() => onSelectQuestion(q, eligibility.ok && isBatteryRunning)}
                  className="flex-1 min-w-0 text-left cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold">
                    <span className={isActive ? 'text-rose-300' : 'text-slate-400'}>
                      {q.category}
                    </span>
                    {isActive && <span className="text-rose-400 font-bold">· Na tela</span>}
                  </div>
                  <p className="mt-0.5 text-xs font-medium text-slate-100 line-clamp-2 leading-snug">
                    {q.question}
                  </p>
                </button>

                {(q.source === 'saved' || q.source === 'supabase') && (
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      aria-label="Editar pergunta"
                      onClick={() => handleStartEditQuestion(q)}
                      className="w-11 h-11 sm:w-7 sm:h-7 flex items-center justify-center rounded-lg text-slate-500 hover:text-sky-400 transition-colors cursor-pointer"
                    >
                      <Pencil className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label="Excluir pergunta"
                      onClick={() => void handleDeleteQuestion(q)}
                      className="w-11 h-11 sm:w-7 sm:h-7 flex items-center justify-center rounded-lg text-slate-500 hover:text-rose-400 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4 sm:w-3.5 sm:h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
          {filteredQuestions.length > visibleLimit && (
            <li className="p-2 text-center bg-[#0F172A]/60">
              <button
                type="button"
                onClick={() => setVisibleLimit((prev) => prev + 50)}
                className="min-h-[44px] sm:min-h-0 px-4 text-xs font-semibold text-rose-400 hover:text-rose-300 cursor-pointer"
              >
                Mostrar mais ({filteredQuestions.length - visibleLimit} restantes)
              </button>
            </li>
          )}
        </ul>
      </div>
    </div>
  );
}
