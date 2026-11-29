import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { QuizQuestion } from '../types/tiktok.ts';
import { sanitizeQuizQuestionPayload } from '../utils/quizHelpers.ts';

interface QuizQuestionDbRow {
  id: string;
  category: string;
  question: string;
  option_a: string;
  option_b: string;
  option_c: string;
  correct_option: number;
  created_at?: string;
}

const PAGE_SIZE = 1000;
const MAX_DB_QUESTIONS = 5000;
const DB_CACHE_TTL_MS = 60_000;

let cachedClient: SupabaseClient | null | undefined;
let cachedQuestions: QuizQuestion[] | null = null;
let cachedQuestionsAt = 0;
let inFlightQuestionsLoad: Promise<QuizQuestion[]> | null = null;

export function invalidateQuizQuestionsCache(): void {
  cachedQuestions = null;
  cachedQuestionsAt = 0;
}

function getServerSupabaseClient(): SupabaseClient | null {
  if (cachedClient !== undefined) return cachedClient;

  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim();
  const key = (
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    ''
  ).trim();

  if (!url.startsWith('https://') || !key) {
    cachedClient = null;
    return null;
  }

  cachedClient = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  return cachedClient;
}

function mapDbRowToQuestion(row: QuizQuestionDbRow): QuizQuestion | null {
  const safeCorrect =
    row.correct_option === 1 || row.correct_option === 2 ? row.correct_option : 0;
  return sanitizeQuizQuestionPayload({
    id: String(row.id),
    category: String(row.category || 'Conhecimentos Gerais'),
    question: String(row.question || ''),
    options: [String(row.option_a || ''), String(row.option_b || ''), String(row.option_c || '')],
    correctOption: safeCorrect,
    createdAt: row.created_at,
    source: 'supabase',
  });
}

/**
 * Loads all quiz questions directly from the database in paginated batches,
 * with in-memory TTL caching and in-flight request deduplication for high concurrency.
 */
export async function loadAllQuizQuestionsFromDatabase(forceRefresh = false): Promise<QuizQuestion[]> {
  const now = Date.now();
  if (!forceRefresh && cachedQuestions && now - cachedQuestionsAt < DB_CACHE_TTL_MS) {
    return cachedQuestions;
  }
  if (!forceRefresh && inFlightQuestionsLoad) {
    return inFlightQuestionsLoad;
  }

  const client = getServerSupabaseClient();
  if (!client) return cachedQuestions ?? [];

  const loadPromise = (async (): Promise<QuizQuestion[]> => {
    const collected: QuizQuestion[] = [];
    const seenIds = new Set<string>();
    let from = 0;

    try {
      while (from < MAX_DB_QUESTIONS) {
        const { data, error } = await client
          .from('quiz_questions')
          .select('id, category, question, option_a, option_b, option_c, correct_option, created_at')
          .order('created_at', { ascending: false })
          .range(from, from + PAGE_SIZE - 1);

        if (error) {
          console.error('[quizDatabase] Error loading questions from database:', error.message);
          break;
        }

        const rows = Array.isArray(data) ? (data as QuizQuestionDbRow[]) : [];
        if (rows.length === 0) break;

        for (const row of rows) {
          const mapped = mapDbRowToQuestion(row);
          if (mapped && !seenIds.has(mapped.id)) {
            seenIds.add(mapped.id);
            collected.push(mapped);
          }
        }

        if (rows.length < PAGE_SIZE) break;
        from += PAGE_SIZE;
      }
    } catch (err) {
      console.error(
        '[quizDatabase] Unexpected error fetching database questions:',
        err instanceof Error ? err.message : err,
      );
    }

    if (collected.length > 0) {
      cachedQuestions = collected;
      cachedQuestionsAt = Date.now();
    }
    return collected.length > 0 ? collected : (cachedQuestions ?? []);
  })();

  inFlightQuestionsLoad = loadPromise;
  try {
    return await loadPromise;
  } finally {
    if (inFlightQuestionsLoad === loadPromise) {
      inFlightQuestionsLoad = null;
    }
  }
}

export async function createQuizQuestionInDatabase(input: {
  category: string;
  question: string;
  options: [string, string, string];
  correctOption: 0 | 1 | 2;
}): Promise<{ ok: true; question: QuizQuestion } | { ok: false; error: string }> {
  const client = getServerSupabaseClient();
  if (!client) {
    return { ok: false, error: 'Banco de dados indisponível no momento.' };
  }

  try {
    const { data, error } = await client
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

    if (error || !data) {
      return { ok: false, error: 'Não foi possível salvar esta pergunta agora. Tente novamente.' };
    }

    const mapped = mapDbRowToQuestion(data as QuizQuestionDbRow);
    if (!mapped) {
      return { ok: false, error: 'Pergunta retornada em formato inválido.' };
    }

    if (cachedQuestions) {
      cachedQuestions = [mapped, ...cachedQuestions.filter((q) => q.id !== mapped.id)];
      cachedQuestionsAt = Date.now();
    } else {
      invalidateQuizQuestionsCache();
    }
    return { ok: true, question: mapped };
  } catch {
    return { ok: false, error: 'Não foi possível salvar esta pergunta agora. Tente novamente.' };
  }
}

export async function deleteQuizQuestionInDatabase(
  id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const client = getServerSupabaseClient();
  if (!client) {
    return { ok: false, error: 'Banco de dados indisponível no momento.' };
  }
  const cleanId = id.trim();
  if (!cleanId || cleanId.length > 80) {
    return { ok: false, error: 'Identificador de pergunta inválido.' };
  }
  try {
    const { error } = await client.from('quiz_questions').delete().eq('id', cleanId);
    if (error) {
      return { ok: false, error: 'Não foi possível excluir a pergunta agora.' };
    }
    if (cachedQuestions) {
      cachedQuestions = cachedQuestions.filter((q) => q.id !== cleanId);
      cachedQuestionsAt = Date.now();
    } else {
      invalidateQuizQuestionsCache();
    }
    return { ok: true };
  } catch {
    return { ok: false, error: 'Não foi possível excluir a pergunta agora.' };
  }
}

export async function checkDatabaseReadiness(): Promise<{
  configured: boolean;
  healthy: boolean;
  latencyMs: number | null;
}> {
  const client = getServerSupabaseClient();
  if (!client) {
    return { configured: false, healthy: true, latencyMs: null };
  }
  const startedAt = Date.now();
  try {
    const queryPromise = client.from('quiz_questions').select('id').limit(1);
    const timeoutPromise = new Promise<{ error: { message: string } }>((resolve) =>
      setTimeout(() => resolve({ error: { message: 'timeout' } }), 3_500),
    );
    const result = await Promise.race([queryPromise, timeoutPromise]);
    return {
      configured: true,
      healthy: !result.error,
      latencyMs: Date.now() - startedAt,
    };
  } catch {
    return {
      configured: true,
      healthy: false,
      latencyMs: Date.now() - startedAt,
    };
  }
}

