import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { ThemeId } from '../types/velora';
import { readStorage, writeStorage } from '../utils/format';

interface ThemeContextValue {
  theme: ThemeId;
  setTheme: (theme: ThemeId) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const STORAGE_KEY = 'velora_theme_v1';

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeId>(() => {
    const saved = readStorage<ThemeId>(STORAGE_KEY, 'spotify-android');
    if (saved === 'velora-crimson' || saved === 'ember-glass') return saved;
    return 'spotify-android';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      const hex =
        theme === 'ember-glass'
          ? '#0d0a09'
          : theme === 'velora-crimson'
            ? '#10080b'
            : '#121212';
      metaTheme.setAttribute('content', hex);
    }
    writeStorage(STORAGE_KEY, theme);
  }, [theme]);

  const setTheme = (next: ThemeId) => {
    setThemeState(next);
  };

  const toggleTheme = () => {
    setThemeState((prev) =>
      prev === 'spotify-android'
        ? 'velora-crimson'
        : prev === 'velora-crimson'
          ? 'ember-glass'
          : 'spotify-android'
    );
  };

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
