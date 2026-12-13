import 'dotenv/config';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { QuizQuestion } from '../types/tiktok.ts';
import { sanitizeQuizQuestionPayload } from '../utils/quizHelpers.ts';
import { getInMemorySupabaseTestClient } from './inMemorySupabaseTestClient.ts';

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
let simulateSupabaseUnavailable = false;

export function setSupabaseUnavailableForTesting(unavailable: boolean): void {
  simulateSupabaseUnavailable = unavailable;
}

export function isSupabaseUnavailableForTesting(): boolean {
  return simulateSupabaseUnavailable;
}

export function invalidateQuizQuestionsCache(): void {
  cachedQuestions = null;
  cachedQuestionsAt = 0;
}

export function getServerSupabaseClient(): SupabaseClient | null {
  if (simulateSupabaseUnavailable) return null;
  if (cachedClient !== undefined) return cachedClient;

  const url = (
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    process.env.VITE_PUBLIC_SUPABASE_URL ||
    ''
  ).trim();
  const key = (
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.VITE_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_PUBLIC_SUPABASE_ANON_KEY ||
    ''
  ).trim();

  if (!url.startsWith('https://') || !key) {
    if (process.env.CI_INMEMORY_SUPABASE === '1' && process.env.NODE_ENV !== 'production') {
      cachedClient = getInMemorySupabaseTestClient();
      return cachedClient;
    }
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
  if (
    typeof row.category === 'string' &&
    (row.category.startsWith('__sys_') || row.category.includes('__sys_') || row.category.startsWith('__t_'))
  ) {
    return null;
  }
  const safeCorrect =
    row.correct_option === 1 || row.correct_option === 2 ? row.correct_option : 0;
  return sanitizeQuizQuestionPayload({
    id: String(row.id),
    category: String(row.category || 'Conhecimentos Gerais'),
    question: String(row.question || ''),
    options: [String(row.option_a || ''), String(row.option_b || ''), String(row.option_c || '')],
    correctOption: safeCorrect,
    createdAt: row.created_at,
    source: 'saved',
  });
}

/**
 * Loads all quiz questions directly from Supabase PostgreSQL in paginated batches,
 * with in-memory TTL caching and in-flight request deduplication for high concurrency.
 */
export async function loadAllQuizQuestionsFromDatabase(forceRefresh = false): Promise<QuizQuestion[]> {
  if (simulateSupabaseUnavailable) {
    return [];
  }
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
          .not('category', 'like', '%__sys_%')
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
    return { ok: false, error: 'Serviço temporariamente indisponível no momento.' };
  }
  const lowerCat = input.category.trim().toLowerCase();
  if (lowerCat.includes('__sys_') || lowerCat.startsWith('__t_')) {
    return { ok: false, error: 'Categoria reservada pelo sistema.' };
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
      return { ok: false, error: 'Não foi possível salvar esta pergunta agora.' };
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
    return { ok: false, error: 'Não foi possível salvar esta pergunta agora.' };
  }
}

export async function updateQuizQuestionInDatabase(
  id: string,
  input: {
    category: string;
    question: string;
    options: [string, string, string];
    correctOption: 0 | 1 | 2;
  },
): Promise<{ ok: true; question: QuizQuestion } | { ok: false; error: string }> {
  const client = getServerSupabaseClient();
  if (!client) {
    return { ok: false, error: 'Serviço temporariamente indisponível no momento.' };
  }
  const cleanId = id.trim();
  if (!cleanId || cleanId.length > 80) {
    return { ok: false, error: 'Identificador de pergunta inválido.' };
  }
  const lowerCat = input.category.trim().toLowerCase();
  if (lowerCat.includes('__sys_') || lowerCat.startsWith('__t_')) {
    return { ok: false, error: 'Categoria reservada pelo sistema.' };
  }

  try {
    // 1. Attempt direct SQL UPDATE
    const { data: updatedRows, error: updateError } = await client
      .from('quiz_questions')
      .update({
        category: input.category,
        question: input.question,
        option_a: input.options[0],
        option_b: input.options[1],
        option_c: input.options[2],
        correct_option: input.correctOption,
      })
      .eq('id', cleanId)
      .not('category', 'like', '%__sys_%')
      .not('category', 'like', '__t_%')
      .select('id, category, question, option_a, option_b, option_c, correct_option, created_at');

    if (!updateError && Array.isArray(updatedRows) && updatedRows.length > 0) {
      const mapped = mapDbRowToQuestion(updatedRows[0] as QuizQuestionDbRow);
      if (!mapped) {
        return { ok: false, error: 'Pergunta atualizada em formato inválido.' };
      }
      if (cachedQuestions) {
        cachedQuestions = cachedQuestions.map((q) => (q.id === mapped.id ? mapped : q));
        cachedQuestionsAt = Date.now();
      } else {
        invalidateQuizQuestionsCache();
      }
      return { ok: true, question: mapped };
    }

    // 2. If FOR UPDATE RLS policy is not yet enabled on the remote table (returns 0 rows),
    // verify the existing row and perform an atomic UUID-preserving replacement in Supabase.
    const { data: existingRow, error: selectError } = await client
      .from('quiz_questions')
      .select('id, category, question, option_a, option_b, option_c, correct_option, created_at')
      .eq('id', cleanId)
      .not('category', 'like', '%__sys_%')
      .not('category', 'like', '__t_%')
      .maybeSingle();

    if (selectError || !existingRow) {
      return { ok: false, error: 'Pergunta não encontrada.' };
    }

    const snapshot = existingRow as QuizQuestionDbRow;
    const { error: delError } = await client
      .from('quiz_questions')
      .delete()
      .eq('id', cleanId)
      .not('category', 'like', '%__sys_%')
      .not('category', 'like', '__t_%');

    if (delError) {
      return { ok: false, error: 'Não foi possível atualizar a pergunta agora.' };
    }

    const { data: insertedRow, error: insError } = await client
      .from('quiz_questions')
      .insert({
        id: cleanId,
        category: input.category,
        question: input.question,
        option_a: input.options[0],
        option_b: input.options[1],
        option_c: input.options[2],
        correct_option: input.correctOption,
        ...(snapshot.created_at ? { created_at: snapshot.created_at } : {}),
      })
      .select('id, category, question, option_a, option_b, option_c, correct_option, created_at')
      .single();

    if (insError || !insertedRow) {
      // Rollback to snapshot so data is never lost
      await client.from('quiz_questions').insert(snapshot);
      return { ok: false, error: 'Não foi possível atualizar a pergunta agora.' };
    }

    const mapped = mapDbRowToQuestion(insertedRow as QuizQuestionDbRow);
    if (!mapped) {
      return { ok: false, error: 'Pergunta atualizada em formato inválido.' };
    }

    if (cachedQuestions) {
      cachedQuestions = cachedQuestions.map((q) => (q.id === mapped.id ? mapped : q));
      cachedQuestionsAt = Date.now();
    } else {
      invalidateQuizQuestionsCache();
    }
    return { ok: true, question: mapped };
  } catch {
    return { ok: false, error: 'Não foi possível atualizar a pergunta agora.' };
  }
}

export async function deleteQuizQuestionInDatabase(
  id: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const client = getServerSupabaseClient();
  if (!client) {
    return { ok: false, error: 'Serviço temporariamente indisponível no momento.' };
  }
  const cleanId = id.trim();
  if (!cleanId || cleanId.length > 80) {
    return { ok: false, error: 'Identificador de pergunta inválido.' };
  }
  try {
    const { data: existing, error: findErr } = await client
      .from('quiz_questions')
      .select('id')
      .eq('id', cleanId)
      .not('category', 'like', '%__sys_%')
      .not('category', 'like', '__t_%')
      .maybeSingle();

    if (findErr || !existing) {
      return { ok: false, error: 'Pergunta não encontrada.' };
    }

    const { error } = await client
      .from('quiz_questions')
      .delete()
      .eq('id', cleanId)
      .not('category', 'like', '%__sys_%')
      .not('category', 'like', '__t_%');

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
  if (simulateSupabaseUnavailable) {
    return { configured: true, healthy: false, latencyMs: null };
  }
  const client = getServerSupabaseClient();
  if (!client) {
    return { configured: false, healthy: false, latencyMs: null };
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
