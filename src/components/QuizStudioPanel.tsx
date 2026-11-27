import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  Eye,
  EyeOff,
  Megaphone,
  Pause,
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
} from '../utils/quizRepository';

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
}: QuizStudioPanelProps) {
  const [questions, setQuestions] = useState<QuizQuestion[]>(DEFAULT_QUIZ_QUESTIONS);
  const [hasLoadedBank, setHasLoadedBank] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string>('Todas');
  const [questionSearch, setQuestionSearch] = useState('');
  const [visibleLimit, setVisibleLimit] = useState(50);

  // New question form
  const [showCreateForm, setShowCreateForm] = useState(false);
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
    const res = await fetchQuizQuestionsFromSupabase();
    if (res.status === 'connected' && res.questions.length > 0) {
      setQuestions(res.questions);
      setHasLoadedBank(true);
    } else {
      setQuestions(DEFAULT_QUIZ_QUESTIONS);
    }
  }, []);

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

  const eligibility = checkQuizStartEligibility(status, viewerCount);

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
    const saved = await createQuizQuestionInSupabase(check.data, authToken);
    setSavingQuestion(false);

    if (saved.ok) {
      setQuestions((prev) => {
        const persisted = prev.filter((q) => q.source === 'supabase');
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
      return;
    }

    const localQuestion: QuizQuestion = {
      id: `local-${Date.now()}`,
      ...check.data,
      source: 'local',
    };
    setQuestions((prev) => [localQuestion, ...prev]);
    onSelectQuestion(localQuestion, eligibility.ok && isBatteryRunning);
    setFormQuestion('');
    setFormOptA('');
    setFormOptB('');
    setFormOptC('');
    setFormCorrect(0);
    setCustomCategory('');
    setFormSuccess('Pergunta adicionada à lista do quiz.');
  };

  const handleDeleteQuestion = async (question: QuizQuestion) => {
    if (question.source === 'supabase') {
      const res = await deleteQuizQuestionInSupabase(question.id, authToken);
      if (!res.ok) return;
    }
    setQuestions((prev) => {
      const next = prev.filter((item) => item.id !== question.id);
      return next.length > 0 ? next : DEFAULT_QUIZ_QUESTIONS;
    });
  };

  return (
    <div className="space-y-4">
      {/* Automatic Live Lifecycle + 10-Question Battery Controls */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-slate-800">
          {quiz.phase === 'intermission'
            ? `Intervalo 1m30s · Bateria #${quiz.batteryNumber}`
            : `Bateria #${quiz.batteryNumber} · Pergunta ${quiz.batteryIndex}/${quiz.batterySize} (20s)`}
        </span>
        <span
          data-testid="quiz-battery-status"
          className={`font-mono text-[11px] font-bold ${
            isBatteryRunning
              ? 'text-emerald-700'
              : quiz.waitingForViewers && status === 'connected'
                ? 'text-amber-700'
                : 'text-slate-500'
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
          className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 flex items-start gap-2 text-[11px] text-amber-900 leading-snug"
        >
          <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{quizNotice || (!eligibility.ok ? eligibility.reason : '')}</span>
        </div>
      )}

      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          data-testid="start-quiz-battery-btn"
          onClick={isBatteryRunning ? onPauseBattery : onStartBattery}
          disabled={!isBatteryRunning && !eligibility.ok}
          className={`inline-flex items-center justify-center gap-1.5 h-9 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
            isBatteryRunning
              ? 'bg-amber-600 text-white hover:bg-amber-700'
              : 'bg-rose-600 text-white hover:bg-rose-700'
          }`}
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
        </button>

        <button
          type="button"
          onClick={() => onToggleReveal(!quiz.revealed)}
          disabled={quiz.phase === 'intermission'}
          className={`inline-flex items-center justify-center gap-1.5 h-9 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
            quiz.revealed
              ? 'bg-emerald-600 text-white hover:bg-emerald-700'
              : 'bg-slate-900 text-white hover:bg-slate-800'
          }`}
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
        </button>

        <button
          type="button"
          onClick={handleNextQuestion}
          className="inline-flex items-center justify-center gap-1.5 h-9 px-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 transition-colors cursor-pointer"
        >
          <SkipForward className="w-3.5 h-3.5" aria-hidden="true" />
          Próxima
        </button>
      </div>

      {/* Male Voice + Timer Tick & Alarm Clock SFX Controls */}
      <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleVoice}
              aria-pressed={voiceEnabled}
              className={`inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                voiceEnabled
                  ? 'bg-white border-emerald-300 text-emerald-700'
                  : 'bg-white border-slate-300 text-slate-500'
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

            <button
              type="button"
              onClick={onSpeakQuestionNow}
              className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              Testar voz
            </button>
          </div>

          <select
            aria-label="Escolher voz do narrador"
            data-testid="free-male-voice-select"
            value={voiceName}
            onChange={(e) => onVoiceNameChange(e.target.value as QuizTtsVoiceName)}
            className="h-8 px-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-800 cursor-pointer"
          >
            <option value="antonio_normal">Antônio · Natural</option>
            <option value="antonio_grave">Antônio · Grave</option>
            <option value="antonio_animado">Antônio · Animado</option>
          </select>
        </div>

        <p className="text-[11px] text-slate-500 leading-snug">
          Música contínua estilo game show de TV, narração masculina, tique-taque nos 20s e despertador ao encerrar.
        </p>

        {autoplayBlocked && voiceEnabled && (
          <button
            type="button"
            onClick={onUnlockAudio}
            className="w-full h-8 rounded-lg bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 transition-colors cursor-pointer"
          >
            Clique aqui para liberar o áudio automático
          </button>
        )}

        {ttsError && (
          <p className="text-[11px] text-rose-700 leading-snug">
            Não foi possível reproduzir a narração agora. Tente novamente.
          </p>
        )}
      </div>

      {/* Ranking Shoutout Intermission & Reset Controls */}
      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={onTriggerIntermission}
          className="inline-flex items-center justify-center gap-1 h-8 px-2 rounded-lg border border-sky-200 bg-sky-50 text-[11px] font-semibold text-sky-800 hover:bg-sky-100 transition-colors cursor-pointer"
        >
          <Megaphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Anunciar Tops
        </button>

        <button
          type="button"
          onClick={onResetVotes}
          disabled={quiz.totalVotes === 0 && !quiz.revealed && !quiz.roundActive}
          className="inline-flex items-center justify-center gap-1 h-8 px-2 rounded-lg border border-slate-200 bg-white text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3 h-3 shrink-0" aria-hidden="true" />
          Zerar votos
        </button>

        <button
          type="button"
          onClick={onResetScoreboard}
          disabled={
            quiz.heroesScore === 0 &&
            quiz.villainScore === 0 &&
            (quiz.heroesBatteriesWon ?? 0) === 0 &&
            (quiz.villainBatteriesWon ?? 0) === 0 &&
            quiz.scorerRankings.length === 0
          }
          className="inline-flex items-center justify-center gap-1 h-8 px-2 rounded-lg border border-slate-200 bg-white text-[11px] font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          <Trash2 className="w-3 h-3 shrink-0" aria-hidden="true" />
          Zerar Placar
        </button>
      </div>

      {/* Category Filter + Create Toggle */}
      <div className="flex items-end gap-2">
        <div className="flex-1 min-w-0">
          <label
            htmlFor="quiz-category-filter"
            className="block text-xs font-semibold text-slate-700 mb-1"
          >
            Categoria ({categoryQuestions.length})
          </label>
          <select
            id="quiz-category-filter"
            value={selectedCategory}
            onChange={(e) => {
              setSelectedCategory(e.target.value);
              setVisibleLimit(50);
            }}
            className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-rose-500"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={() => {
            setShowCreateForm((prev) => !prev);
            setFormError(null);
            setFormSuccess(null);
          }}
          className="h-9 px-3 rounded-lg bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 transition-colors inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
          Nova Pergunta
        </button>
      </div>

      {/* Collapsible Create New Question Form */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateQuestion}
          className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3"
        >
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-semibold text-slate-900">
              Nova pergunta
            </h4>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="text-[11px] font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Fechar
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="new-q-category"
                className="block text-[11px] font-medium text-slate-700 mb-1"
              >
                Categoria
              </label>
              <select
                id="new-q-category"
                value={formCategory}
                onChange={(e) => setFormCategory(e.target.value)}
                className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
              >
                {QUIZ_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
                <option value="__custom__">+ Outra categoria...</option>
              </select>
            </div>

            {formCategory === '__custom__' && (
              <div>
                <label
                  htmlFor="new-q-custom-cat"
                  className="block text-[11px] font-medium text-slate-700 mb-1"
                >
                  Nome da categoria
                </label>
                <input
                  id="new-q-custom-cat"
                  type="text"
                  maxLength={40}
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                  placeholder="Ex: Futebol"
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                />
              </div>
            )}
          </div>

          <div>
            <label htmlFor="new-q-text" className="block text-[11px] font-medium text-slate-700 mb-1">
              Pergunta
            </label>
            <input
              id="new-q-text"
              type="text"
              maxLength={180}
              value={formQuestion}
              onChange={(e) => setFormQuestion(e.target.value)}
              placeholder="Ex: Qual é a capital da Austrália?"
              className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
            />
          </div>

          <div className="space-y-2">
            <span className="block text-[11px] font-medium text-slate-700">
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
                    className="accent-emerald-600 cursor-pointer shrink-0"
                  />
                  <span className="text-[11px] font-semibold text-slate-500 w-14 shrink-0">
                    {label}
                  </span>
                  <input
                    type="text"
                    maxLength={80}
                    value={val}
                    onChange={(e) => setter(e.target.value)}
                    placeholder={`Digite a ${label.toLowerCase()}`}
                    className="flex-1 h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900"
                  />
                </div>
              );
            })}
          </div>

          {formError && <p className="text-[11px] text-rose-700 leading-snug">{formError}</p>}
          {formSuccess && <p className="text-[11px] text-emerald-700 leading-snug">{formSuccess}</p>}

          <button
            type="submit"
            disabled={savingQuestion}
            className="w-full h-9 rounded-lg bg-slate-900 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {savingQuestion
              ? 'Salvando...'
              : eligibility.ok && isBatteryRunning
                ? 'Salvar e Iniciar Rodada (20s)'
                : 'Salvar Pergunta'}
          </button>
        </form>
      )}

      {/* Question Bank List (Paginated for 500+ Questions) */}
      <div className="rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-700">
              {eligibility.ok && isBatteryRunning
                ? 'Clique para sortear na tela (20s)'
                : 'Perguntas cadastradas (sorteio aleatório)'}
            </span>
            <span
              data-testid="quiz-question-count"
              className="font-mono text-[11px] text-slate-500 tabular-nums"
            >
              {filteredQuestions.length} perguntas
            </span>
          </div>
          <input
            type="search"
            aria-label="Buscar perguntas do quiz"
            value={questionSearch}
            onChange={(e) => {
              setQuestionSearch(e.target.value);
              setVisibleLimit(50);
            }}
            placeholder="Buscar pergunta ou resposta..."
            className="w-full h-8 px-2.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500"
          />
        </div>

        <ul className="max-h-60 overflow-y-auto divide-y divide-slate-100 bg-white">
          {visibleQuestions.map((q) => {
            const isActive = quiz.activeQuestion.id === q.id;
            return (
              <li
                key={q.id}
                className={`flex items-start justify-between gap-2 px-3 py-2 transition-colors ${
                  isActive ? 'bg-rose-50/70' : 'hover:bg-slate-50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectQuestion(q, eligibility.ok && isBatteryRunning)}
                  className="flex-1 min-w-0 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold">
                    <span className={isActive ? 'text-rose-700' : 'text-slate-500'}>
                      {q.category}
                    </span>
                    {isActive && <span className="text-rose-600 font-bold">· Na tela</span>}
                  </div>
                  <p className="mt-0.5 text-xs font-medium text-slate-900 line-clamp-2 leading-snug">
                    {q.question}
                  </p>
                </button>

                {q.source === 'supabase' && (
                  <button
                    type="button"
                    aria-label="Excluir pergunta"
                    onClick={() => void handleDeleteQuestion(q)}
                    className="p-1 text-slate-400 hover:text-rose-600 transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
              </li>
            );
          })}
          {filteredQuestions.length > visibleLimit && (
            <li className="p-2 text-center bg-slate-50/60">
              <button
                type="button"
                onClick={() => setVisibleLimit((prev) => prev + 50)}
                className="text-xs font-semibold text-rose-600 hover:text-rose-700 cursor-pointer"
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
