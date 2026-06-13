import { ref } from 'vue'
import type { ReaderTheme } from '@/types'

export function useTheme() {
  const readerTheme = ref<ReaderTheme>('light')

  function applyReaderTheme(theme: ReaderTheme): void {
    readerTheme.value = theme
  }

  function applyAppThemeClass(theme: 'light' | 'dark'): void {
    const themeClass = theme === 'dark' ? 'theme-dark' : 'theme-light'
    document.documentElement.className = themeClass
  }

  function watchSystemTheme(): () => void {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const handler = (e: MediaQueryListEvent) => {
      applyAppThemeClass(e.matches ? 'dark' : 'light')
    }
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }

  return { readerTheme, applyReaderTheme, applyAppThemeClass, watchSystemTheme }
}
