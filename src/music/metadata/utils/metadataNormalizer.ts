const EDITION_PATTERNS: Array<{ pattern: RegExp; tag: string }> = [
  { pattern: /\b(\d{4}\s*)?remaster(ed)?\b/i, tag: 'Remastered' },
  { pattern: /\blive(\s+(at|version|recording|session))?\b/i, tag: 'Live' },
  { pattern: /\bacoustic(\s+version)?\b/i, tag: 'Acoustic' },
  { pattern: /\bradio\s+edit\b/i, tag: 'Radio Edit' },
  { pattern: /\bunplugged\b/i, tag: 'Unplugged' },
  { pattern: /\binstrumental\b/i, tag: 'Instrumental' },
  { pattern: /\bdeluxe(\s+edition)?\b/i, tag: 'Deluxe Edition' },
  { pattern: /\breprise\b/i, tag: 'Reprise' },
];

// Compact transliteration helpers covering common Devanagari vowels/consonants for Hindi/Latin bridging
const DEVANAGARI_MAP: Record<string, string> = {
  '\u0905': 'a', '\u0906': 'aa', '\u0907': 'i', '\u0908': 'ee', '\u0909': 'u', '\u090a': 'oo',
  '\u090f': 'e', '\u0910': 'ai', '\u0913': 'o', '\u0914': 'au',
  '\u0915': 'k', '\u0916': 'kh', '\u0917': 'g', '\u0918': 'gh',
  '\u091a': 'ch', '\u091b': 'chh', '\u091c': 'j', '\u091d': 'jh',
  '\u091f': 't', '\u0920': 'th', '\u0921': 'd', '\u0922': 'dh', '\u0923': 'n',
  '\u0924': 't', '\u0925': 'th', '\u0926': 'd', '\u0927': 'dh', '\u0928': 'n',
  '\u092a': 'p', '\u092b': 'ph', '\u092c': 'b', '\u092d': 'bh', '\u092e': 'm',
  '\u092f': 'y', '\u0930': 'r', '\u0932': 'l', '\u0935': 'v',
  '\u0936': 'sh', '\u0937': 'sh', '\u0938': 's', '\u0939': 'h',
  '\u093e': 'a', '\u093f': 'i', '\u0940': 'i', '\u0941': 'u', '\u0942': 'oo',
  '\u0947': 'e', '\u0948': 'ai', '\u094b': 'o', '\u094c': 'au',
  '\u0902': 'n', '\u0901': 'n', '\u094d': '', '\u095b': 'z', '\u095c': 'r', '\u095e': 'f',
};

// Curated phonetic Hindi phrase aliases to strengthen Romanized <-> Devanagari matching cleanly
const HINDI_PHONETIC_ALIASES: Array<[string, string]> = [
  ['tum hi ho', '\u0924\u0941\u092e \u0939\u0940 \u0939\u094b'],
  ['raat ki galiyan', '\u0930\u093e\u0924 \u0915\u0940 \u0917\u0932\u093f\u092f\u093e\u0901'],
  ['raat ke sur', '\u0930\u093e\u0924 \u0915\u0947 \u0938\u0941\u0930'],
  ['raga yaman', '\u0930\u093e\u0917 \u092f\u092e\u0928'],
  ['kesariya', '\u0915\u0947\u0938\u0930\u093f\u092f\u093e'],
  ['channa mereya', '\u091a\u0928\u094d\u0928\u093e \u092e\u0947\u0930\u0947\u092f\u093e'],
];

export function hasDevanagari(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}

export function transliterateDevanagariToLatin(input: string): string {
  const nfc = input.normalize('NFKC');
  let out = '';
  for (let i = 0; i < nfc.length; i++) {
    const ch = nfc[i];
    if (ch in DEVANAGARI_MAP) {
      const mapped = DEVANAGARI_MAP[ch];
      out += mapped;
      // Add implicit inherent 'a' after consonants when followed by another consonant cleanly
      const code = ch.charCodeAt(0);
      const next = nfc[i + 1];
      const nextCode = next ? next.charCodeAt(0) : 0;
      const isConsonant = code >= 0x0915 && code <= 0x0939;
      const nextIsMatraOrVirama =
        (nextCode >= 0x093e && nextCode <= 0x094d) || nextCode === 0x0902 || nextCode === 0x0901;
      const nextIsDevanagariLetter = nextCode >= 0x0905 && nextCode <= 0x0939;
      if (isConsonant && !nextIsMatraOrVirama && nextIsDevanagariLetter) {
        out += 'a';
      }
    } else {
      out += ch;
    }
  }
  return out
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function normalizeUnicodeText(raw: string): string {
  return raw
    .normalize('NFKC')
    .replace(/[\u2018\u2019\u201A]/g, "'")
    .replace(/[\u201C\u201D\u201E]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeFilenameForDisplay(fileName: string): string {
  const withoutExtension = fileName.replace(/\.[^.]+$/, '');
  const withoutTrackNumber = withoutExtension.replace(/^\s*\d{1,3}[\s._-]+/, '');
  const separated = withoutTrackNumber.replace(/_/g, (separator, index, source: string) => {
    const leftAcronym = source.slice(0, index).match(/[A-Z]{1,3}$/)?.[0];
    const rightAcronym = source.slice(index + 1).match(/^[A-Z]{1,3}(?:_|$)/)?.[0];
    return leftAcronym && rightAcronym ? separator : ' ';
  });
  return normalizeUnicodeText(separated)
    .replace(/[\s_]{2,}/g, ' ')
    .replace(/(^| )_+|_+( |$)/g, '$1$2')
    .trim();
}

export function normalizeSearchKey(raw: string): string {
  const cached = normalizedSearchKeys.get(raw);
  if (cached !== undefined) {
    normalizedSearchKeys.delete(raw);
    normalizedSearchKeys.set(raw, cached);
    return cached;
  }
  const clean = normalizeUnicodeText(raw).toLowerCase();
  const latinized = hasDevanagari(clean) ? transliterateDevanagariToLatin(clean) : clean;
  const normalized = latinized
    .replace(/[()[\]{}'".,!?;:/\\|+_*~`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  normalizedSearchKeys.set(raw, normalized);
  if (normalizedSearchKeys.size > 2_000) {
    const oldestKey = normalizedSearchKeys.keys().next().value;
    if (oldestKey !== undefined) normalizedSearchKeys.delete(oldestKey);
  }
  return normalized;
}

const normalizedSearchKeys = new Map<string, string>();

export function expandTransliterationVariants(query: string): string[] {
  const norm = normalizeSearchKey(query);
  const rawLower = normalizeUnicodeText(query).toLowerCase();
  const variants = new Set<string>([rawLower, norm]);

  if (hasDevanagari(rawLower)) {
    const latin = transliterateDevanagariToLatin(rawLower);
    variants.add(latin);
    variants.add(latin.replace(/ee/g, 'i').replace(/oo/g, 'u').replace(/aa/g, 'a'));
  }

  for (const [latinPhrase, devanagariPhrase] of HINDI_PHONETIC_ALIASES) {
    if (norm.includes(latinPhrase) || rawLower.includes(devanagariPhrase)) {
      variants.add(latinPhrase);
      variants.add(devanagariPhrase);
      variants.add(latinPhrase.replace(/ /g, ''));
    }
  }

  return Array.from(variants).filter(Boolean);
}

export function extractEditionTag(title: string): string | null {
  const clean = normalizeUnicodeText(title);
  for (const { pattern, tag } of EDITION_PATTERNS) {
    if (pattern.test(clean)) return tag;
  }
  return null;
}

export function stripEditionAndFeaturing(title: string): string {
  return normalizeUnicodeText(title)
    .replace(/\s*[[(][^)\]]*(feat\.?|ft\.?|remaster|live|acoustic|radio edit|unplugged|deluxe)[^)\]]*[\])]/gi, '')
    .replace(/\s*-\s*(remaster(ed)?(\s*\d{4})?|live|acoustic(\s+version)?|radio edit|unplugged)$/gi, '')
    .replace(/\s+(feat\.?|ft\.?)\s+.+$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function splitArtistCredits(rawArtist: string): {
  primaryArtist: string;
  featuredArtists: string[];
} {
  const clean = normalizeUnicodeText(rawArtist);
  if (!clean) return { primaryArtist: 'Unknown Artist', featuredArtists: [] };

  const featSplit = clean.split(/\s+(?:feat\.?|ft\.?|featuring)\s+/i);
  const primary = featSplit[0].trim();
  const featuredRaw = featSplit.slice(1).join(', ');
  const featured = featuredRaw
    ? featuredRaw
        .split(/[,;&]|\band\b/i)
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  return {
    primaryArtist: primary || clean,
    featuredArtists: featured,
  };
}

export function normalizeReleaseDate(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;
  if (/^\d{4}-\d{2}$/.test(trimmed)) return `${trimmed}-01`;
  if (/^\d{4}$/.test(trimmed)) return `${trimmed}-01-01`;
  return null;
}

export function computeStringSimilarity(a: string, b: string): number {
  const na = normalizeSearchKey(a);
  const nb = normalizeSearchKey(b);
  if (!na || !nb) return 0;
  if (na === nb) return 1;

  // Bigram Dice coefficient + containment bonus
  if (na.includes(nb) || nb.includes(na)) {
    const ratio = Math.min(na.length, nb.length) / Math.max(na.length, nb.length);
    return Math.max(0.75, ratio);
  }

  const bigrams = (s: string): Map<string, number> => {
    const map = new Map<string, number>();
    const padded = ` ${s} `;
    for (let i = 0; i < padded.length - 1; i++) {
      const bg = padded.slice(i, i + 2);
      map.set(bg, (map.get(bg) ?? 0) + 1);
    }
    return map;
  };

  const mapA = bigrams(na);
  const mapB = bigrams(nb);
  let overlap = 0;
  let totalA = 0;
  let totalB = 0;
  mapA.forEach((v) => (totalA += v));
  mapB.forEach((v) => (totalB += v));
  mapA.forEach((countA, bg) => {
    const countB = mapB.get(bg) ?? 0;
    overlap += Math.min(countA, countB);
  });

  if (totalA + totalB === 0) return 0;
  return (2 * overlap) / (totalA + totalB);
}
