import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export async function extractEdgeFunctionError(
  error: unknown,
  data: unknown,
  fallback: string
): Promise<string> {
  if (
    data &&
    typeof data === 'object' &&
    'error' in data &&
    typeof (data as { error?: unknown }).error === 'string'
  ) {
    const msg = (data as { error: string }).error.trim();
    if (msg) return msg;
  }

  if (error && typeof error === 'object') {
    const errObj = error as { context?: Response; message?: string };
    if (errObj.context && typeof errObj.context.json === 'function') {
      try {
        const res =
          typeof errObj.context.clone === 'function' ? errObj.context.clone() : errObj.context;
        const payload = await res.json();
        if (payload && typeof payload.error === 'string' && payload.error.trim()) {
          return payload.error.trim();
        }
        if (payload && typeof payload.message === 'string' && payload.message.trim()) {
          return payload.message.trim();
        }
      } catch {
        // Ignore parse failures on non-JSON responses
      }
    }
    if (
      typeof errObj.message === 'string' &&
      errObj.message.trim() &&
      errObj.message !== 'Edge Function returned a non-2xx status code'
    ) {
      return errObj.message.trim();
    }
  }

  return fallback;
}

export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-anon-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  }
);
