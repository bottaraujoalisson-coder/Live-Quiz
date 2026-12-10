/**
 * Database access is strictly server-side only (via /api/* routes and src/server/quizDatabase.ts).
 * No Supabase credentials or client instances are exposed to the browser bundle.
 */
export const SUPABASE_BROWSER_CLIENT_DISABLED = true as const;
