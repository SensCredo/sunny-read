import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import type { AppTheme } from '@/types'

export const useThemeStore = defineStore('theme', () => {
  const appTheme = ref<AppTheme>('system')
  const resolvedTheme = ref<'light' | 'dark'>('light')

  const themeClassMap: Record<string, string> = {
    light: 'theme-light',
    dark: 'theme-dark',
    sepia: 'theme-sepia',
    eyeCare: 'theme-eye-care',
    ink: 'theme-ink',
  }

  function applyAppTheme(theme: AppTheme): void {
    appTheme.value = theme
    if (theme === 'system') {
      const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
      resolvedTheme.value = prefersDark ? 'dark' : 'light'
    } else {
      resolvedTheme.value = theme
    }
    document.documentElement.className = themeClassMap[resolvedTheme.value]
  }

  function initTheme(): void {
    const saved = localStorage.getItem('app-theme') as AppTheme | null
    applyAppTheme(saved || 'system')

    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
      if (appTheme.value === 'system') {
        resolvedTheme.value = e.matches ? 'dark' : 'light'
        document.documentElement.className = themeClassMap[resolvedTheme.value]
      }
    })
  }

  watch(appTheme, (theme) => {
    localStorage.setItem('app-theme', theme)
  })

  function setAppTheme(theme: AppTheme): void {
    applyAppTheme(theme)
  }

  return { appTheme, resolvedTheme, setAppTheme, initTheme }
})
