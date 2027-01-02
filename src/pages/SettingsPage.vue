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
          tab="阅读"
        >
          <div class="settings-section">
            <div class="setting-row">
              <label>{{ $t('settings.defaultTheme') }}</label>
              <div class="theme-select-row">
                <div
                  v-for="t in themes"
                  :key="t.value"
                  class="theme-chip"
                  :class="{ active: defaultTheme === t.value }"
                  :style="{ background: t.bg, color: t.text }"
                  @click="defaultTheme = t.value"
                >
                  {{ t.label }}
                </div>
              </div>
            </div>
            <div class="setting-row">
              <label>{{ $t('settings.defaultFontSize') }}</label>
              <n-slider
                v-model:value="defaultFontSize"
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
          tab="外观"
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
              <label>应用主题</label>
              <n-radio-group v-model:value="appTheme">
                <n-radio value="light">
                  明亮
                </n-radio>
                <n-radio value="dark">
                  深色
                </n-radio>
                <n-radio value="system">
                  跟随系统
                </n-radio>
              </n-radio-group>
            </div>
          </div>
        </n-tab-pane>

        <n-tab-pane
          name="data"
          tab="数据"
        >
          <div class="settings-section">
            <div class="setting-row">
              <label>完整书库备份</label>
              <n-button
                :disabled="busy"
                @click="backup(false)"
              >
                导出备份
              </n-button>
              <n-button
                :disabled="busy"
                @click="backup(true)"
              >
                预览并恢复
              </n-button>
            </div>
            <p>包含书目、路径、目录、封面、分类、书签、笔记、统计、进度和偏好。原书文件需另存。备份为明文 JSON，请妥善保管。</p>
            <div class="setting-row">
              <label>{{ $t('settings.exportData') }}</label>
              <n-button
                secondary
                @click="exportData"
              >
                导出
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
          tab="关于"
        >
          <div class="settings-section">
            <div class="about-info">
              <h3>Sunny Read</h3>
              <p class="about-subtitle">
                桑葚阅读
              </p>
              <p>版本 0.1.0</p>
              <p class="about-desc">
                一款现代化、隐私优先的本地电子书阅读器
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

const themes = [
  { value: 'light' as ReaderTheme, label: '明亮', bg: '#ffffff', text: '#333' },
  { value: 'dark' as ReaderTheme, label: '深色', bg: '#1e1e2e', text: '#cdd6f4' },
  { value: 'sepia' as ReaderTheme, label: '羊皮纸', bg: '#f4ecd8', text: '#5b4636' },
  { value: 'eyeCare' as ReaderTheme, label: '护眼', bg: '#cce8cf', text: '#333' },
  { value: 'ink' as ReaderTheme, label: '墨水屏', bg: '#fff', text: '#000' },
]

const fontOptions = [
  { label: '系统默认', value: 'system' },
  { label: '宋体', value: 'songti' },
  { label: '黑体', value: 'heiti' },
  { label: '楷体', value: 'kaiti' },
  { label: '圆体', value: 'yuanti' },
  { label: '衬线体', value: 'serif' },
  { label: '无衬线体', value: 'sans-serif' },
  { label: '等宽字体', value: 'mono' },
]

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
    if (!restoreFile) { message.success('备份已保存'); return }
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
    if (await invoke<boolean>('export_text', { extension: 'json', content, preferences: true })) message.success('阅读设置已导出')
  } catch (e) {
    message.error(String(e))
  } finally { busy.value = false }
}

function confirmReset(): void {
  dialog.warning({
    title: '恢复默认阅读设置',
    content: '将恢复字体、主题、阅读模式和页边距。书籍、笔记和阅读记录均保留。',
    positiveText: '恢复默认',
    negativeText: '取消',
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
.theme-select-row { display: flex; gap: 8px; }
.theme-chip { padding: 6px 12px; border-radius: 8px; cursor: pointer; font-size: 12px; border: 2px solid transparent; }
.theme-chip.active { border-color: var(--app-primary); }
.about-info { text-align: center; padding: 24px; }
.about-info h3 { font-size: 22px; margin-bottom: 4px; }
.about-subtitle { font-size: 14px; color: var(--app-text-secondary); margin-bottom: 8px; }
.about-desc { font-size: 14px; color: var(--app-text); margin-top: 12px; }
.about-tech { font-size: 12px; color: var(--app-text-secondary); margin-top: 8px; }
</style>
