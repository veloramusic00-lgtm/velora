import type { IsrcValidationResult } from '../types/metadata.types';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ISRC_STRICT_REGEX = /^([A-Z]{2})([A-Z0-9]{3})(\d{2})(\d{5})$/;

export function isValidMbid(value: string | null | undefined): value is string {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

export function normalizeIsrc(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/^(ISRC[:\s-]*)/i, '')
    .replace(/[\s-]/g, '');
}

export function validateIsrc(raw: string | null | undefined): IsrcValidationResult {
  if (!raw || typeof raw !== 'string') {
    return {
      valid: false,
      normalized: null,
      countryCode: null,
      registrantCode: null,
      yearCode: null,
      designationCode: null,
      error: 'ISRC is empty or missing.',
    };
  }

  const normalized = normalizeIsrc(raw);
  const match = ISRC_STRICT_REGEX.exec(normalized);
  if (!match) {
    return {
      valid: false,
      normalized: null,
      countryCode: null,
      registrantCode: null,
      yearCode: null,
      designationCode: null,
      error: 'ISRC must match ISO 3901 format (CC-XXX-YY-NNNNN).',
    };
  }

  return {
    valid: true,
    normalized,
    countryCode: match[1],
    registrantCode: match[2],
    yearCode: match[3],
    designationCode: match[4],
  };
}

export function sanitizeDurationMsToSec(ms: unknown): number | null {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms <= 0) return null;
  const sec = Math.round(ms / 1000);
  return sec > 0 && sec < 86400 ? sec : null;
}

export function isSafeHttpImageOrApiUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('//')) return false;
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || (parsed.protocol === 'http:' && parsed.hostname === 'localhost');
  } catch {
    return false;
  }
}
