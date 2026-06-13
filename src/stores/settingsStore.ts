import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { AppSettings } from '@/types'

const defaultSettings: AppSettings = {
  defaultReaderTheme: 'light',
  defaultFontSize: 18,
  defaultFontFamily: 'system',
  defaultLineHeight: 1.8,
  defaultReadingMode: 'scroll',
  autoSaveInterval: 2000,
  libraryPaths: [],
  language: 'zh-CN',
}

export const useSettingsStore = defineStore('settings', () => {
  const settings = ref<AppSettings>({ ...defaultSettings })
  const loaded = ref(false)

  async function loadSettings(): Promise<void> {
    // Phase 2: load from SQLite settings table
    loaded.value = true
  }

  async function updateSetting<K extends keyof AppSettings>(key: K, value: AppSettings[K]): Promise<void> {
    settings.value[key] = value
    // Phase 2: persist to SQLite
  }

  function resetDefaults(): void {
    settings.value = { ...defaultSettings }
  }

  return { settings, loaded, loadSettings, updateSetting, resetDefaults }
})
