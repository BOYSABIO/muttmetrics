/**
 * Light or dark (0.12.0). "Auto" follows the phone's or computer's own
 * setting; Light and Dark pin it. The choice is remembered on this device.
 *
 * The page always carries the resolved theme on <html data-theme="…">, so
 * the CSS has one switch (theme-dark.css). index.html sets it before the
 * first paint; this module keeps it in step afterwards.
 */

export type ThemeChoice = 'auto' | 'light' | 'dark'

const KEY = 'muttmetrics.theme'
const DARK_QUERY = '(prefers-color-scheme: dark)'
/** The browser bar takes the paper colour. */
const BAR_COLOUR = { light: '#f3ebdc', dark: '#17130f' } as const

export function themeChoice(): ThemeChoice {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw === 'light' || raw === 'dark') return raw
  } catch {
    /* blocked storage */
  }
  return 'auto'
}

function systemIsDark(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia(DARK_QUERY).matches
}

export function applyTheme(choice: ThemeChoice): void {
  const resolved = choice === 'auto' ? (systemIsDark() ? 'dark' : 'light') : choice
  document.documentElement.dataset.theme = resolved
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR_COLOUR[resolved])
}

export function setThemeChoice(choice: ThemeChoice): void {
  try {
    if (choice === 'auto') localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, choice)
  } catch {
    /* ignore */
  }
  applyTheme(choice)
}

/** While on Auto, follow the device switching between light and dark. */
export function followSystemTheme(): () => void {
  if (typeof window.matchMedia !== 'function') return () => {}
  const query = window.matchMedia(DARK_QUERY)
  const onChange = (): void => {
    if (themeChoice() === 'auto') applyTheme('auto')
  }
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

/** Auto → Light → Dark → Auto, for the footer's one button. */
export function nextTheme(choice: ThemeChoice): ThemeChoice {
  return choice === 'auto' ? 'light' : choice === 'light' ? 'dark' : 'auto'
}
