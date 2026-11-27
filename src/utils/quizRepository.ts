import type { QuizQuestion } from '../types/tiktok';
import { DEFAULT_QUIZ_QUESTIONS } from './quizHelpers';
import { isSupabaseConfigured, supabase } from './supabase';

export type SupabaseSyncStatus = 'loading' | 'connected' | 'table_missing' | 'unconfigured' | 'error';

interface QuizQuestionRow {
  id: string;
  category: string;
  question: string;
  option_a: string;
  option_b: string;
  option_c: string;
  correct_option: number;
  created_at?: string;
}

function mapRowToQuestion(row: QuizQuestionRow): QuizQuestion {
  const safeCorrect =
    row.correct_option === 1 || row.correct_option === 2 ? row.correct_option : 0;
  return {
    id: String(row.id),
    category: String(row.category || 'Conhecimentos Gerais'),
    question: String(row.question || ''),
    options: [String(row.option_a || ''), String(row.option_b || ''), String(row.option_c || '')],
    correctOption: safeCorrect,
    createdAt: row.created_at,
    source: 'supabase',
  };
}

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = (error.code || '').toUpperCase();
  const msg = (error.message || '').toLowerCase();
  return (
    code === 'PGRST205' ||
    code === '42P01' ||
    msg.includes('could not find the table') ||
    msg.includes('relation "public.quiz_questions" does not exist')
  );
}

export async function fetchQuizQuestionsFromSupabase(): Promise<{
  status: SupabaseSyncStatus;
  questions: QuizQuestion[];
  errorMessage?: string;
}> {
  // Primary path: load directly through backend database API (always paginated, zero browser CORS/env fragility)
  try {
    const res = await fetch('/api/quiz/questions');
    if (res.ok) {
      const data = (await res.json()) as { questions?: QuizQuestion[] };
      if (Array.isArray(data.questions) && data.questions.length > 0) {
        return {
          status: 'connected',
          questions: data.questions,
        };
      }
    }
  } catch {
    // Fall through to direct Supabase client fallback below
  }

  if (!isSupabaseConfigured || !supabase) {
    return {
      status: 'unconfigured',
      questions: DEFAULT_QUIZ_QUESTIONS,
    };
  }

  try {
    const PAGE_SIZE = 1000;
    const MAX_ROWS = 5000;
    const allRows: QuizQuestionRow[] = [];
    let from = 0;

    while (from < MAX_ROWS) {
      const { data, error } = await supabase
        .from('quiz_questions')
        .select('id, category, question, option_a, option_b, option_c, correct_option, created_at')
        .order('created_at', { ascending: false })
        .range(from, from + PAGE_SIZE - 1);

      if (error) {
        if (isMissingTableError(error)) {
          return {
            status: 'table_missing',
            questions: DEFAULT_QUIZ_QUESTIONS,
            errorMessage: 'Não foi possível carregar as perguntas salvas no momento.',
          };
        }
        return {
          status: 'error',
          questions: DEFAULT_QUIZ_QUESTIONS,
          errorMessage: 'Não foi possível carregar as perguntas salvas no momento.',
        };
      }

      const batch = Array.isArray(data) ? (data as QuizQuestionRow[]) : [];
      if (batch.length === 0) break;
      allRows.push(...batch);
      if (batch.length < PAGE_SIZE) break;
      from += PAGE_SIZE;
    }

    const mapped = allRows.map(mapRowToQuestion);

    return {
      status: 'connected',
      questions: mapped,
    };
  } catch {
    return {
      status: 'error',
      questions: DEFAULT_QUIZ_QUESTIONS,
      errorMessage: 'Não foi possível sincronizar as perguntas agora.',
    };
  }
}

export async function createQuizQuestionInSupabase(
  input: {
    category: string;
    question: string;
    options: [string, string, string];
    correctOption: 0 | 1 | 2;
  },
  authToken?: string | null,
): Promise<
  | { ok: true; question: QuizQuestion }
  | { ok: false; status: SupabaseSyncStatus; error: string }
> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    const res = await fetch('/api/quiz/questions', {
      method: 'POST',
      headers,
      body: JSON.stringify(input),
    });
    const payload = (await res.json().catch(() => null)) as {
      ok?: boolean;
      question?: QuizQuestion;
      error?: string;
    } | null;
    if (res.ok && payload?.ok && payload.question) {
      return { ok: true, question: payload.question };
    }
    if (payload?.error) {
      return { ok: false, status: 'error', error: payload.error };
    }
  } catch {
    // Fallback to direct client if available
  }

  if (!isSupabaseConfigured || !supabase) {
    return {
      ok: false,
      status: 'unconfigured',
      error: 'Salvamento indisponível no momento.',
    };
  }

  try {
    const { data, error } = await supabase
      .from('quiz_questions')
      .insert({
        category: input.category,
        question: input.question,
        option_a: input.options[0],
        option_b: input.options[1],
        option_c: input.options[2],
        correct_option: input.correctOption,
      })
      .select('id, category, question, option_a, option_b, option_c, correct_option, created_at')
      .single();

    if (error) {
      if (isMissingTableError(error)) {
        return {
          ok: false,
          status: 'table_missing',
          error: 'Não foi possível salvar esta pergunta no momento.',
        };
      }
      return {
        ok: false,
        status: 'error',
        error: 'Não foi possível salvar esta pergunta agora. Tente novamente.',
      };
    }

    return {
      ok: true,
      question: mapRowToQuestion(data as QuizQuestionRow),
    };
  } catch {
    return {
      ok: false,
      status: 'error',
      error: 'Não foi possível salvar esta pergunta agora. Tente novamente.',
    };
  }
}

export async function deleteQuizQuestionInSupabase(
  id: string,
  authToken?: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const headers: Record<string, string> = {};
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    const res = await fetch(`/api/quiz/questions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers,
    });
    const payload = (await res.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
    } | null;
    if (res.ok && payload?.ok) {
      return { ok: true };
    }
    if (payload?.error) {
      return { ok: false, error: payload.error };
    }
  } catch {
    // Fallback below
  }

  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, error: 'Exclusão indisponível no momento.' };
  }
  try {
    const { error } = await supabase.from('quiz_questions').delete().eq('id', id);
    if (error) {
      return { ok: false, error: 'Não foi possível excluir a pergunta agora.' };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      error: 'Não foi possível excluir a pergunta agora.',
    };
  }
}

export async function seedDefaultQuestionsToSupabase(): Promise<
  | { ok: true; questions: QuizQuestion[] }
  | { ok: false; status: SupabaseSyncStatus; error: string }
> {
  if (!isSupabaseConfigured || !supabase) {
    return { ok: false, status: 'unconfigured', error: 'Sincronização indisponível no momento.' };
  }

  try {
    const rows = DEFAULT_QUIZ_QUESTIONS.map((q) => ({
      category: q.category,
      question: q.question,
      option_a: q.options[0],
      option_b: q.options[1],
      option_c: q.options[2],
      correct_option: q.correctOption,
    }));

    const { data, error } = await supabase
      .from('quiz_questions')
      .insert(rows)
      .select('id, category, question, option_a, option_b, option_c, correct_option, created_at');

    if (error) {
      if (isMissingTableError(error)) {
        return {
          ok: false,
          status: 'table_missing',
          error: 'Não foi possível salvar as perguntas iniciais no momento.',
        };
      }
      return {
        ok: false,
        status: 'error',
        error: 'Não foi possível enviar as perguntas iniciais.',
      };
    }

    const mapped = Array.isArray(data)
      ? (data as QuizQuestionRow[]).map(mapRowToQuestion)
      : [];
    return { ok: true, questions: mapped };
  } catch {
    return {
      ok: false,
      status: 'error',
      error: 'Não foi possível enviar as perguntas iniciais agora.',
    };
  }
}
