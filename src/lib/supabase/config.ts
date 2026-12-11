export interface SupabaseEnvConfig {
  url: string;
  anonKey: string;
}

export class SupabaseConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SupabaseConfigError';
  }
}

export function readSupabaseEnvConfig(): SupabaseEnvConfig | null {
  const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ?? '';
  const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? '';

  if (!url || !anonKey) {
    return null;
  }

  try {
    const parsed = new URL(url);
    if (!['https:', 'http:'].includes(parsed.protocol)) {
      return null;
    }
  } catch {
    return null;
  }

  return { url, anonKey };
}

export function requireSupabaseEnvConfig(): SupabaseEnvConfig {
  const cfg = readSupabaseEnvConfig();
  if (!cfg) {
    throw new SupabaseConfigError(
      'Supabase environment configuration is missing or invalid. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env.local.'
    );
  }
  return cfg;
}

export function isSupabaseConfigured(): boolean {
  return readSupabaseEnvConfig() !== null;
}
