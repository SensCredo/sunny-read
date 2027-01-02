import { tr } from '@/i18n'
import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { ReaderSettings } from '@/types'
import { getDb } from '@/db'
import { getSetting, setSetting } from '@/db/queries/settings'
import { READER_BG, READER_FF } from '@/composables/readerTheme'

const defaults: ReaderSettings = {
  fontFamily: 'system', fontSize: 18, lineHeight: 1.8,
  marginHorizontal: 20, marginVertical: 16, theme: 'light',
  readingMode: 'scroll', columnCount: 1, pageAnimation: 'flip',
}

function restoreSettings(raw: string): ReaderSettings {
  const saved = JSON.parse(raw)
  if (!saved || typeof saved !== 'object') return { ...defaults }
  const numberInRange = (value: unknown, min: number, max: number, fallback: number) =>
    typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback
  return {
    fontFamily: typeof saved.fontFamily === 'string' && Object.hasOwn(READER_FF, saved.fontFamily) ? saved.fontFamily : defaults.fontFamily,
    theme: typeof saved.theme === 'string' && Object.hasOwn(READER_BG, saved.theme) ? saved.theme : defaults.theme,
    fontSize: numberInRange(saved.fontSize, 12, 32, defaults.fontSize),
    lineHeight: numberInRange(saved.lineHeight, 1.2, 3, defaults.lineHeight),
    marginHorizontal: numberInRange(saved.marginHorizontal, 0, 80, defaults.marginHorizontal),
    marginVertical: numberInRange(saved.marginVertical, 0, 60, defaults.marginVertical),
    readingMode: saved.readingMode === 'paginated' ? 'paginated' : 'scroll',
    columnCount: saved.readingMode === 'paginated' && saved.columnCount === 2 ? 2 : 1,
    pageAnimation: ['none', 'slide', 'flip'].includes(saved.pageAnimation) ? saved.pageAnimation : defaults.pageAnimation,
  }
}

export const useSettingsStore = defineStore('settings', () => {
  const settings = ref<ReaderSettings>({ ...defaults })
  const loaded = ref(false)
  const error = ref('')
  let loading: Promise<void> | null = null
  let writes = Promise.resolve()

  function loadSettings(): Promise<void> {
    if (loading) return loading
    loading = getDb().then(db => getSetting(db, 'reader_settings')).then(raw => {
      if (raw) settings.value = restoreSettings(raw)
      error.value = ''
    }).catch(() => {
      error.value = tr('ui.settingsError')
      loading = null
    }).finally(() => { loaded.value = true })
    return loading
  }

  function updateSettings(partial: Partial<ReaderSettings>): Promise<void> {
    const next = { ...settings.value, ...partial }
    if (next.readingMode === 'scroll') next.columnCount = 1
    settings.value = next
    const current = settings.value
    writes = writes.then(async () => {
      // 连续拖动滑块时跳过尚未开始且已经过时的值。
      if (settings.value !== current) return
      await setSetting(await getDb(), 'reader_settings', JSON.stringify(next))
      error.value = ''
    }).catch(() => { error.value = tr('ui.settingsSaveError') })
    return writes
  }

  function resetDefaults() {
    return updateSettings(defaults)
  }

  return { settings, loaded, error, loadSettings, updateSettings, resetDefaults }
})
