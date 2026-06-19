/**
 * ThemeContext — global dark/light mode switch.
 *
 *  - Default = 'dark' (user preference per product spec).
 *  - User selection is persisted to localStorage under the key
 *    LOCAL_STORAGE_KEY so the choice survives reloads.
 *  - The current mode is mirrored to `document.documentElement` as the
 *    `data-theme` attribute. All CSS-variable theming keys off of that
 *    attribute (see `components/shell/theme.ts`).
 */
import {
  createContext, useCallback, useContext, useEffect,
  useMemo, useState, type ReactNode,
} from 'react';

export type ThemeMode = 'dark' | 'light';

interface ThemeContextValue {
  mode: ThemeMode;
  toggle: () => void;
  setMode: (mode: ThemeMode) => void;
}

const LOCAL_STORAGE_KEY = 'aiseo-theme-mode';
const DEFAULT_MODE: ThemeMode = 'dark';

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readSavedMode(): ThemeMode {
  if (typeof window === 'undefined') return DEFAULT_MODE;
  try {
    const saved = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    return saved === 'light' || saved === 'dark' ? saved : DEFAULT_MODE;
  } catch {
    return DEFAULT_MODE;
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [mode, setModeState] = useState<ThemeMode>(readSavedMode);

  // Mirror to DOM + persist on every change.
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', mode);
    try { window.localStorage.setItem(LOCAL_STORAGE_KEY, mode); } catch { /* ignore */ }
  }, [mode]);

  const setMode = useCallback((next: ThemeMode) => setModeState(next), []);
  const toggle = useCallback(() => setModeState(m => (m === 'dark' ? 'light' : 'dark')), []);

  const value = useMemo<ThemeContextValue>(() => ({ mode, toggle, setMode }), [mode, toggle, setMode]);

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be called inside <ThemeProvider>');
  return ctx;
}
