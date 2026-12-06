import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { isSupabaseEnvConfigured } from './health';

export interface SupabaseEnvInput {
  readonly supabaseUrl?: string | null;
  readonly supabaseAnonKey?: string | null;
}

function readDefaultSupabaseEnv(): Required<SupabaseEnvInput> {
  const env = import.meta.env as Record<string, string | undefined>;
  return {
    supabaseUrl: env.VITE_SUPABASE_URL ?? null,
    supabaseAnonKey: env.VITE_SUPABASE_ANON_KEY ?? null,
  };
}

/**
 * Crea una instancia de cliente Supabase con PKCE habilitado exclusivamente cuando
 * `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` contienen valores reales válidos.
 * Retorna `null` cuando el entorno local aún no está conectado (`!isSupabaseEnvConfigured`).
 */
export function createAureaSupabaseClient(envOverride?: SupabaseEnvInput): SupabaseClient | null {
  const defaults = readDefaultSupabaseEnv();
  const url =
    envOverride?.supabaseUrl !== undefined ? envOverride.supabaseUrl : defaults.supabaseUrl;
  const anonKey =
    envOverride?.supabaseAnonKey !== undefined
      ? envOverride.supabaseAnonKey
      : defaults.supabaseAnonKey;

  if (!isSupabaseEnvConfigured(url, anonKey)) {
    return null;
  }

  return createClient(url!.trim(), anonKey!.trim(), {
    auth: {
      flowType: 'pkce',
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
}

let sharedSupabaseClient: SupabaseClient | null | undefined;

export function getSupabaseClient(): SupabaseClient | null {
  if (sharedSupabaseClient === undefined) {
    sharedSupabaseClient = createAureaSupabaseClient();
  }
  return sharedSupabaseClient;
}

export function isAureaSupabaseConfigured(envOverride?: SupabaseEnvInput): boolean {
  const defaults = readDefaultSupabaseEnv();
  const url =
    envOverride?.supabaseUrl !== undefined ? envOverride.supabaseUrl : defaults.supabaseUrl;
  const anonKey =
    envOverride?.supabaseAnonKey !== undefined
      ? envOverride.supabaseAnonKey
      : defaults.supabaseAnonKey;
  return isSupabaseEnvConfigured(url, anonKey);
}

export const supabaseClient: SupabaseClient | null = getSupabaseClient();
