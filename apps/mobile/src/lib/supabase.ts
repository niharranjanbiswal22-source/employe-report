import 'react-native-url-polyfill/auto';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || '';
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || '';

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
        if (payload && typeof payload.msg === 'string' && payload.msg.trim()) {
          return payload.msg.trim();
        }
      } catch {
        try {
          const textRes =
            typeof errObj.context.clone === 'function' ? errObj.context.clone() : errObj.context;
          if (typeof textRes.text === 'function') {
            const raw = (await textRes.text()).trim();
            if (raw && raw.length < 240 && !raw.startsWith('<')) {
              return raw;
            }
          }
        } catch {
          // Ignore parse failures on non-JSON responses
        }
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

export function getAuthRedirectUrl(path: '/login' | '/reset-password' = '/login'): string {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return `${window.location.origin}${path}`;
  }
  return `employereport://auth${path === '/reset-password' ? '/reset-password' : '/callback'}`;
}

const CHUNK_SIZE = 1800;

/**
 * Chunked SecureStore adapter avoids the 2048-byte native limit on Android/iOS
 * for large Supabase session JSON payloads while keeping tokens encrypted on-device.
 */
const ChunkedSecureStorage = {
  async getItem(key: string): Promise<string | null> {
    if (Platform.OS === 'web') {
      return AsyncStorage.getItem(key);
    }
    const countStr = await SecureStore.getItemAsync(`${key}__chunks`);
    if (!countStr) {
      return SecureStore.getItemAsync(key);
    }
    const count = Number(countStr);
    const parts: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const chunk = await SecureStore.getItemAsync(`${key}__${i}`);
      if (chunk === null) return null;
      parts.push(chunk);
    }
    return parts.join('');
  },

  async setItem(key: string, value: string): Promise<void> {
    if (Platform.OS === 'web') {
      await AsyncStorage.setItem(key, value);
      return;
    }
    const chunks = Math.ceil(value.length / CHUNK_SIZE);
    await SecureStore.setItemAsync(`${key}__chunks`, String(chunks));
    for (let i = 0; i < chunks; i += 1) {
      await SecureStore.setItemAsync(`${key}__${i}`, value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE));
    }
  },

  async removeItem(key: string): Promise<void> {
    if (Platform.OS === 'web') {
      await AsyncStorage.removeItem(key);
      return;
    }
    const countStr = await SecureStore.getItemAsync(`${key}__chunks`);
    if (countStr) {
      const count = Number(countStr);
      for (let i = 0; i < count; i += 1) {
        await SecureStore.deleteItemAsync(`${key}__${i}`);
      }
      await SecureStore.deleteItemAsync(`${key}__chunks`);
    }
    await SecureStore.deleteItemAsync(key);
  },
};

export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-anon-key',
  {
    auth: {
      storage: ChunkedSecureStorage,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: Platform.OS === 'web',
    },
  }
);
