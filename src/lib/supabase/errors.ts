export type BackendErrorCategory =
  | 'network'
  | 'auth'
  | 'permission'
  | 'conflict'
  | 'validation'
  | 'not_found'
  | 'rate_limit'
  | 'storage'
  | 'config'
  | 'unknown';

export interface BackendError {
  category: BackendErrorCategory;
  message: string;
  code?: string;
  status?: number;
}

interface RawSupabaseLikeError {
  message?: string;
  code?: string;
  status?: number;
  statusCode?: string | number;
  name?: string;
}

export function normalizeBackendError(
  error: unknown,
  fallbackMessage = 'Something went wrong while communicating with VELORA cloud services.'
): BackendError {
  if (!error || typeof error !== 'object') {
    return { category: 'unknown', message: fallbackMessage };
  }

  const err = error as RawSupabaseLikeError;
  const rawMessage = (err.message ?? '').toLowerCase();
  const code = err.code ?? (typeof err.statusCode === 'string' ? err.statusCode : undefined);
  const status = err.status ?? (typeof err.statusCode === 'number' ? err.statusCode : undefined);

  if (err.name === 'SupabaseConfigError') {
    return { category: 'config', message: err.message ?? fallbackMessage };
  }

  if (
    rawMessage.includes('failed to fetch') ||
    rawMessage.includes('networkerror') ||
    rawMessage.includes('network request failed') ||
    rawMessage.includes('fetch failed')
  ) {
    return {
      category: 'network',
      message: 'Unable to reach VELORA servers. Check your internet connection and try again.',
      code,
      status,
    };
  }

  if (status === 429 || rawMessage.includes('rate limit') || rawMessage.includes('too many requests')) {
    return {
      category: 'rate_limit',
      message: 'Too many requests in a short window. Please wait a moment before retrying.',
      code,
      status: 429,
    };
  }

  if (code === '42501' || status === 403 || rawMessage.includes('row-level security') || rawMessage.includes('not authorized')) {
    return {
      category: 'permission',
      message: 'You do not have permission to perform that action.',
      code,
      status: status ?? 403,
    };
  }

  if (code === '23505' || rawMessage.includes('duplicate key') || rawMessage.includes('already registered')) {
    if (rawMessage.includes('username')) {
      return {
        category: 'conflict',
        message: 'That username is already taken. Try a different handle.',
        code,
        status: status ?? 409,
      };
    }
    if (rawMessage.includes('already registered') || rawMessage.includes('user_already_exists')) {
      return {
        category: 'conflict',
        message: 'An account with this email address already exists. Sign in or reset your password.',
        code,
        status: status ?? 409,
      };
    }
    return {
      category: 'conflict',
      message: 'This item already exists in your library.',
      code,
      status: status ?? 409,
    };
  }

  if (code === 'PGRST116' || status === 404 || rawMessage.includes('not found')) {
    return {
      category: 'not_found',
      message: 'The requested item could not be found or is no longer accessible.',
      code,
      status: status ?? 404,
    };
  }

  if (code === '22023' || code === '23514' || code === '22P02') {
    return {
      category: 'validation',
      message: 'One or more fields contain an invalid format or out-of-range value.',
      code,
      status: status ?? 400,
    };
  }

  if (rawMessage.includes('invalid login credentials')) {
    return {
      category: 'auth',
      message: 'Incorrect email or password. Double-check your credentials and try again.',
      code,
      status: 400,
    };
  }

  if (rawMessage.includes('email not confirmed')) {
    return {
      category: 'auth',
      message: 'Please verify your email address via the confirmation link sent to your inbox before signing in.',
      code,
      status: 400,
    };
  }

  if (rawMessage.includes('jwt') || rawMessage.includes('session') || status === 401) {
    return {
      category: 'auth',
      message: 'Your session has expired. Please sign in again.',
      code,
      status: 401,
    };
  }

  if (rawMessage.includes('mime') || rawMessage.includes('payload too large') || rawMessage.includes('file size')) {
    return {
      category: 'storage',
      message: 'Unsupported image format or file exceeds the allowed upload limit.',
      code,
      status: status ?? 413,
    };
  }

  return {
    category: 'unknown',
    message: fallbackMessage,
    code,
    status,
  };
}

export function logBackendError(scope: string, error: unknown): BackendError {
  const normalized = normalizeBackendError(error);
  if (import.meta.env.DEV) {
    console.error(`[VELORA:${scope}]`, {
      category: normalized.category,
      code: normalized.code,
      status: normalized.status,
      message: normalized.message,
    });
  }
  return normalized;
}
