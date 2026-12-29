export type ThemeMode = 'light' | 'dark';

export const THEME_STORAGE_KEY = 'aura-theme';

export function resolveInitialTheme(
  storedValue: string | null | undefined,
  prefersDark: boolean
): ThemeMode {
  if (storedValue === 'dark') return 'dark';
  if (storedValue === 'light') return 'light';
  return prefersDark ? 'dark' : 'light';
}

export function nextTheme(current: ThemeMode): ThemeMode {
  return current === 'light' ? 'dark' : 'light';
}
