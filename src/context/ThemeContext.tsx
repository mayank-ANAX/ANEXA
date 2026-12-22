import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { UserPreferences } from '../types';

export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';
export type AccentColor = 'cobalt' | 'teal' | 'indigo' | 'amber';
export type FontSizeScale = 'small' | 'default' | 'large';

interface ThemeContextValue {
  /** Resolved appearance applied to DOM ('light' | 'dark') */
  theme: ResolvedTheme;
  /** User preference ('light' | 'dark' | 'system') */
  themePreference: ThemeMode;
  accentColor: AccentColor;
  fontSize: FontSizeScale;
  reducedMotion: boolean;
  toggleTheme: () => void;
  setTheme: (next: ThemeMode) => void;
  setAccentColor: (next: AccentColor) => void;
  setFontSize: (next: FontSizeScale) => void;
  setReducedMotion: (next: boolean) => void;
  hydratePreferences: (prefs?: UserPreferences | null) => void;
  resetPreferences: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

function resolveSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || !window.matchMedia) return 'dark';
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [themePreference, setThemePreference] = useState<ThemeMode>(() => {
    if (typeof window === 'undefined') return 'system';
    const saved =
      window.localStorage.getItem('hacksphere-theme-pref') ||
      window.localStorage.getItem('hacksphere-theme');
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
    return 'system';
  });

  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(resolveSystemTheme);

  const [accentColor, setAccentColorState] = useState<AccentColor>(() => {
    if (typeof window === 'undefined') return 'cobalt';
    const saved = window.localStorage.getItem('hacksphere-accent');
    if (saved === 'cobalt' || saved === 'teal' || saved === 'indigo' || saved === 'amber') return saved;
    return 'cobalt';
  });

  const [fontSize, setFontSizeState] = useState<FontSizeScale>(() => {
    if (typeof window === 'undefined') return 'default';
    const saved = window.localStorage.getItem('hacksphere-font-size');
    if (saved === 'small' || saved === 'default' || saved === 'large') return saved;
    return 'default';
  });

  const [reducedMotion, setReducedMotionState] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem('hacksphere-reduced-motion') === 'true';
  });

  const resolvedTheme: ResolvedTheme = themePreference === 'system' ? systemTheme : themePreference;

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = (e: MediaQueryListEvent) => setSystemTheme(e.matches ? 'dark' : 'light');
    setSystemTheme(mq.matches ? 'dark' : 'light');
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (resolvedTheme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', resolvedTheme === 'dark' ? '#060A14' : '#EBF1FA');
    }
    window.localStorage.setItem('hacksphere-theme-pref', themePreference);
    window.localStorage.setItem('hacksphere-theme', resolvedTheme);
  }, [resolvedTheme, themePreference]);

  useEffect(() => {
    document.documentElement.setAttribute('data-accent', accentColor);
    window.localStorage.setItem('hacksphere-accent', accentColor);
  }, [accentColor]);

  useEffect(() => {
    document.documentElement.setAttribute('data-font-size', fontSize);
    window.localStorage.setItem('hacksphere-font-size', fontSize);
  }, [fontSize]);

  useEffect(() => {
    if (reducedMotion) {
      document.documentElement.setAttribute('data-reduced-motion', 'true');
    } else {
      document.documentElement.removeAttribute('data-reduced-motion');
    }
    window.localStorage.setItem('hacksphere-reduced-motion', String(reducedMotion));
  }, [reducedMotion]);

  const setTheme = useCallback((next: ThemeMode) => setThemePreference(next), []);
  const toggleTheme = useCallback(() => {
    setThemePreference((prev) => {
      if (prev === 'light') return 'dark';
      if (prev === 'dark') return 'system';
      return 'light';
    });
  }, []);

  const setAccentColor = useCallback((next: AccentColor) => setAccentColorState(next), []);
  const setFontSize = useCallback((next: FontSizeScale) => setFontSizeState(next), []);
  const setReducedMotion = useCallback((next: boolean) => setReducedMotionState(next), []);

  const hydratePreferences = useCallback((prefs?: UserPreferences | null) => {
    if (!prefs) return;
    if (prefs.theme === 'light' || prefs.theme === 'dark' || prefs.theme === 'system') {
      setThemePreference(prefs.theme);
    }
    if (
      prefs.accentColor === 'cobalt' ||
      prefs.accentColor === 'teal' ||
      prefs.accentColor === 'indigo' ||
      prefs.accentColor === 'amber'
    ) {
      setAccentColorState(prefs.accentColor);
    }
    if (prefs.fontSize === 'small' || prefs.fontSize === 'default' || prefs.fontSize === 'large') {
      setFontSizeState(prefs.fontSize);
    }
    if (typeof prefs.reducedMotion === 'boolean') {
      setReducedMotionState(prefs.reducedMotion);
    }
  }, []);

  const resetPreferences = useCallback(() => {
    setThemePreference('system');
    setAccentColorState('cobalt');
    setFontSizeState('default');
    setReducedMotionState(false);
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        theme: resolvedTheme,
        themePreference,
        accentColor,
        fontSize,
        reducedMotion,
        toggleTheme,
        setTheme,
        setAccentColor,
        setFontSize,
        setReducedMotion,
        hydratePreferences,
        resetPreferences,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside ThemeProvider');
  return ctx;
}
