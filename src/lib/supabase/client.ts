import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { readSupabaseEnvConfig, requireSupabaseEnvConfig } from './config';
import type { Database } from './database.types';

let cachedClient: SupabaseClient<Database> | null = null;

export function getSupabaseClient(): SupabaseClient<Database> {
  if (cachedClient) return cachedClient;
  const cfg = requireSupabaseEnvConfig();
  cachedClient = createClient<Database>(cfg.url, cfg.anonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: 'pkce',
      storageKey: 'velora_supabase_auth_v1',
    },
  });
  return cachedClient;
}

export function getOptionalSupabaseClient(): SupabaseClient<Database> | null {
  if (cachedClient) return cachedClient;
  if (!readSupabaseEnvConfig()) return null;
  return getSupabaseClient();
}
