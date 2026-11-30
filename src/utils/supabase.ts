/**
 * Database access is strictly isolated to the backend server.
 * The browser client never holds database URLs, credentials, or direct connections.
 */
export const isSupabaseConfigured = false;
export const supabase = null;
