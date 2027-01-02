<template>
  <DefaultLayout>
    <div class="settings-page">
      <h1 class="page-title">
        {{ $t('settings.title') }}
      </h1>

      <n-alert
        v-if="settingsStore.error"
        type="warning"
      >
        {{ settingsStore.error }}
      </n-alert>
      <n-tabs
        v-if="settingsStore.loaded"
        type="line"
        animated
      >
        <n-tab-pane
          name="reading"
          :tab="tr('settings.reading')"
        >
          <div class="settings-section">
            <div class="setting-row">
              <label>{{ $t('settings.defaultTheme') }}</label>
              <div class="theme-select-row">
                <button
                  v-for="t in themes"
                  :key="t.value"
                  :aria-pressed="defaultTheme === t.value"
                  class="theme-chip"
                  :class="{ active: defaultTheme === t.value }"
                  :style="{ background: t.bg, color: t.text }"
                  @click="defaultTheme = t.value"
                >
                  {{ t.label }}
                </button>
              </div>
            </div>
            <div class="setting-row">
              <label>{{ $t('settings.defaultFontSize') }}</label>
              <n-slider
                v-model:value="defaultFontSize"
                :aria-label="tr('settings.defaultFontSize')"
                :min="12"
                :max="32"
                :step="1"
                style="width: 300px"
              />
              <span class="setting-value">{{ defaultFontSize }}px</span>
            </div>
            <div class="setting-row">
              <label>{{ $t('settings.defaultFont') }}</label>
              <n-select
                v-model:value="defaultFont"
                :options="fontOptions"
                style="width: 200px"
                size="small"
              />
            </div>
            <div class="setting-row">
              <label>{{ $t('settings.defaultLineHeight') }}</label>
              <n-slider
                v-model:value="defaultLineHeight"
                :aria-label="tr('settings.defaultLineHeight')"
                :min="1.2"
                :max="3.0"
                :step="0.1"
                style="width: 300px"
              />
              <span class="setting-value">{{ defaultLineHeight.toFixed(1) }}</span>
            </div>
            <div class="setting-row">
              <label>{{ $t('settings.defaultReadingMode') }}</label>
              <n-radio-group v-model:value="defaultReadingMode">
                <n-radio value="scroll">
                  {{ $t('settings.scroll') }}
                </n-radio>
                <n-radio value="paginated">
                  {{ $t('settings.paginated') }}
                </n-radio>
              </n-radio-group>
            </div>
          </div>
        </n-tab-pane>

        <n-tab-pane
          name="appearance"
          :tab="tr('settings.appearance')"
        >
          <div class="settings-section">
            <div class="setting-row">
              <label>{{ $t('settings.language') }}</label>
              <n-select
                v-model:value="appLanguage"
                :options="languageOptions"
                style="width: 200px"
                size="small"
              />
            </div>
            <div class="setting-row">
              <label>{{ tr('ui.theme') }}</label>
              <n-radio-group v-model:value="appTheme">
                <n-radio value="light">
                  {{ tr('ui.light') }}
                </n-radio>
                <n-radio value="dark">
                  {{ tr('ui.dark') }}
                </n-radio>
                <n-radio value="system">
                  {{ tr('ui.auto') }}
                </n-radio>
              </n-radio-group>
            </div>
          </div>
        </n-tab-pane>

        <n-tab-pane
          name="data"
          :tab="tr('settings.data')"
        >
          <div class="settings-section">
            <div class="setting-row">
              <label>{{ tr('ui.backup') }}</label>
              <n-button
                :disabled="busy"
                @click="backup(false)"
              >
                {{ tr('ui.exportBackup') }}
              </n-button>
              <n-button
                :disabled="busy"
                @click="backup(true)"
              >
                {{ tr('ui.restore') }}
              </n-button>
            </div>
            <p>{{ tr('ui.backupHint') }}</p>
            <div class="setting-row">
              <label>{{ $t('settings.exportData') }}</label>
              <n-button
                secondary
                @click="exportData"
              >
                {{ tr('notes.export') }}
              </n-button>
            </div>
            <div class="setting-row">
              <label>{{ $t('settings.resetDb') }}</label>
              <n-button
                type="error"
                secondary
                @click="confirmReset"
              >
                {{ $t('settings.resetDb') }}
              </n-button>
            </div>
          </div>
        </n-tab-pane>

        <n-tab-pane
          name="about"
          :tab="tr('settings.about')"
        >
          <div class="settings-section">
            <div class="about-info">
              <h3>{{ tr('app.name') }}</h3>
              <p class="about-subtitle">
                {{ tr('app.subtitle') }}
              </p>
              <p>{{ tr('ui.version') }}</p>
              <p class="about-desc">
                {{ tr('ui.about') }}
              </p>
              <p class="about-tech">
                Tauri 2.x · Vue 3 · Naive UI · Rust
              </p>
            </div>
          </div>
        </n-tab-pane>
      </n-tabs>
    </div>
  </DefaultLayout>
</template>

<script setup lang="ts">
import { tr } from '@/i18n'
import { useDialog, useMessage } from 'naive-ui'
import { invoke } from '@tauri-apps/api/core'
import { getDb } from '@/db'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import DefaultLayout from '@/layouts/DefaultLayout.vue'
import { useSettingsStore } from '@/stores/settingsStore'
import { useThemeStore } from '@/stores/themeStore'
import type { ReaderTheme, ReaderSettings, AppTheme } from '@/types'

const { locale } = useI18n()
const settingsStore = useSettingsStore()
const themeStore = useThemeStore()

const dialog = useDialog()
void settingsStore.loadSettings()

function preference<K extends keyof ReaderSettings>(key: K) {
  return computed({
    get: () => settingsStore.settings[key],
    set: (value: ReaderSettings[K]) => { void settingsStore.updateSettings({ [key]: value }) },
  })
}

const defaultTheme = preference('theme')
const defaultFontSize = preference('fontSize')
const defaultFont = preference('fontFamily')
const defaultLineHeight = preference('lineHeight')
const defaultReadingMode = preference('readingMode')
const appLanguage = computed({
  get: () => locale.value,
  set: (value: string) => {
    locale.value = value
    localStorage.setItem('app-language', value)
  },
})
const appTheme = computed({
  get: () => themeStore.appTheme,
  set: (value: AppTheme) => themeStore.setAppTheme(value),
})

const themes = computed(() => [
  { value: 'light' as ReaderTheme, label: tr('ui.light'), bg: '#ffffff', text: '#333' },
  { value: 'dark' as ReaderTheme, label: tr('ui.dark'), bg: '#1e1e2e', text: '#cdd6f4' },
  { value: 'sepia' as ReaderTheme, label: tr('ui.sepia'), bg: '#f4ecd8', text: '#5b4636' },
  { value: 'eyeCare' as ReaderTheme, label: tr('ui.green'), bg: '#cce8cf', text: '#333' },
  { value: 'ink' as ReaderTheme, label: tr('ui.ink'), bg: '#fff', text: '#000' },
])

const fontOptions = computed(() => [
  { label: tr('ui.system'), value: 'system' },
  { label: tr('ui.song'), value: 'songti' },
  { label: tr('ui.hei'), value: 'heiti' },
  { label: tr('ui.kai'), value: 'kaiti' },
  { label: tr('ui.round'), value: 'yuanti' },
  { label: tr('ui.serif'), value: 'serif' },
  { label: tr('ui.sans'), value: 'sans-serif' },
  { label: tr('ui.mono'), value: 'mono' },
])

const languageOptions = [
  { label: '中文（简体）', value: 'zh-CN' },
  { label: 'English', value: 'en' },
]

const message = useMessage()
const busy = ref(false)
async function backup(restoreFile: boolean) {
  if (busy.value) return
  busy.value = true
  try {
    await getDb()
    const data = await invoke<{ theme: string; language: string } | null>('library_backup', {
      restoreFile, language: locale.value, theme: themeStore.appTheme,
    })
    if (!data) return
    if (!restoreFile) { message.success(tr('ui.backedUp')); return }
    if (['light', 'dark', 'system'].includes(data.theme)) localStorage.setItem('app-theme', data.theme)
    if (['en', 'zh-CN'].includes(data.language)) localStorage.setItem('app-language', data.language)
    location.reload()
  } catch (e) { message.error(String(e)) }
  finally { busy.value = false }
}
async function exportData(): Promise<void> {
  if (busy.value) return
  busy.value = true
  const content = JSON.stringify({ settings: settingsStore.settings }, null, 2)
  try {
    if (await invoke<boolean>('export_text', { extension: 'json', content, preferences: true })) message.success(tr('ui.preferencesSaved'))
  } catch (e) {
    message.error(String(e))
  } finally { busy.value = false }
}

function confirmReset(): void {
  dialog.warning({
    title: tr('settings.resetDb'),
    content: tr('ui.resetHint'),
    positiveText: tr('ui.reset'),
    negativeText: tr('common.cancel'),
    onPositiveClick: () => settingsStore.resetDefaults(),
  })
}
</script>

<style scoped>
.settings-page { padding: 24px; height: 100%; overflow-y: auto; }
.page-title { font-size: 22px; font-weight: 700; margin-bottom: 24px; }
.settings-section { padding: 20px 0; }
.setting-row { display: flex; align-items: center; gap: 16px; margin-bottom: 20px; }
.setting-row label { font-size: 14px; color: var(--app-text); min-width: 120px; }
.setting-value { font-size: 13px; color: var(--app-text-secondary); min-width: 40px; }
.theme-select-row { flex-wrap: wrap; display: flex; gap: 8px; }
.theme-chip { padding: 6px 12px; border-radius: 8px; cursor: pointer; font-size: 12px; border: 2px solid transparent; }
.theme-chip.active { border-color: var(--app-primary); }
.about-info { text-align: center; padding: 24px; }
.about-info h3 { font-size: 22px; margin-bottom: 4px; }
.about-subtitle { font-size: 14px; color: var(--app-text-secondary); margin-bottom: 8px; }
.about-desc { font-size: 14px; color: var(--app-text); margin-top: 12px; }
.about-tech { font-size: 12px; color: var(--app-text-secondary); margin-top: 8px; }
</style>
