import type { QuizQuestion } from '../types/tiktok';
import { DEFAULT_QUIZ_QUESTIONS } from './quizHelpers';

export type SupabaseSyncStatus = 'loading' | 'connected' | 'table_missing' | 'unconfigured' | 'error';

export async function fetchQuizQuestionsFromSupabase(
  authToken?: string | null,
): Promise<{
  status: SupabaseSyncStatus;
  questions: QuizQuestion[];
  errorMessage?: string;
}> {
  try {
    const headers: Record<string, string> = {};
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    const res = await fetch('/api/quiz/questions', {
      credentials: 'include',
      headers,
    });
    if (res.ok) {
      const data = (await res.json()) as { questions?: QuizQuestion[] };
      if (Array.isArray(data.questions) && data.questions.length > 0) {
        return {
          status: 'connected',
          questions: data.questions.filter((q) => !String(q.category || '').startsWith('__sys_')),
        };
      }
    }
    return {
      status: 'error',
      questions: DEFAULT_QUIZ_QUESTIONS,
      errorMessage: 'Não foi possível carregar as perguntas salvas no momento.',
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
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    const res = await fetch('/api/quiz/questions', {
      method: 'POST',
      credentials: 'include',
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
    return {
      ok: false,
      status: 'error',
      error: payload?.error || 'Não foi possível salvar a pergunta.',
    };
  } catch {
    return {
      ok: false,
      status: 'error',
      error: 'Falha de conexão ao salvar pergunta.',
    };
  }
}

export async function updateQuizQuestionInSupabase(
  id: string,
  input: {
    category: string;
    question: string;
    options: [string, string, string];
    correctOption: 0 | 1 | 2;
  },
  authToken?: string | null,
): Promise<{ ok: true; question: QuizQuestion } | { ok: false; error: string }> {
  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    const res = await fetch(`/api/quiz/questions/${encodeURIComponent(id)}`, {
      method: 'PUT',
      credentials: 'include',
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
    return {
      ok: false,
      error: payload?.error || 'Não foi possível atualizar a pergunta.',
    };
  } catch {
    return {
      ok: false,
      error: 'Falha de conexão ao atualizar pergunta.',
    };
  }
}

export async function deleteQuizQuestionInSupabase(
  id: string,
  authToken?: string | null,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
    };
    if (authToken) {
      headers.Authorization = `Bearer ${authToken}`;
    }
    const res = await fetch(`/api/quiz/questions/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'include',
      headers,
    });
    const payload = (await res.json().catch(() => null)) as {
      ok?: boolean;
      error?: string;
    } | null;
    if (res.ok && payload?.ok) {
      return { ok: true };
    }
    return {
      ok: false,
      error: payload?.error || 'Não foi possível excluir a pergunta.',
    };
  } catch {
    return {
      ok: false,
      error: 'Falha de conexão ao excluir pergunta.',
    };
  }
}
