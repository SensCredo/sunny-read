<template>
  <DefaultLayout>
    <div class="settings-page">
      <h1 class="page-title">{{ $t('settings.title') }}</h1>

      <n-tabs type="line" animated>
        <n-tab-pane name="reading" tab="阅读">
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
                :min="12" :max="32" :step="1"
                style="width: 300px"
              />
              <span class="setting-value">{{ defaultFontSize }}px</span>
            </div>
            <div class="setting-row">
              <label>{{ $t('settings.defaultFont') }}</label>
              <n-select v-model:value="defaultFont" :options="fontOptions" style="width: 200px" size="small" />
            </div>
            <div class="setting-row">
              <label>{{ $t('settings.defaultLineHeight') }}</label>
              <n-slider v-model:value="defaultLineHeight" :min="1.2" :max="3.0" :step="0.1" style="width: 300px" />
              <span class="setting-value">{{ defaultLineHeight.toFixed(1) }}</span>
            </div>
            <div class="setting-row">
              <label>{{ $t('settings.defaultReadingMode') }}</label>
              <n-radio-group v-model:value="defaultReadingMode">
                <n-radio value="scroll">{{ $t('settings.scroll') }}</n-radio>
                <n-radio value="paginated">{{ $t('settings.paginated') }}</n-radio>
              </n-radio-group>
            </div>
          </div>
        </n-tab-pane>

        <n-tab-pane name="appearance" tab="外观">
          <div class="settings-section">
            <div class="setting-row">
              <label>{{ $t('settings.language') }}</label>
              <n-select v-model:value="appLanguage" :options="languageOptions" style="width: 200px" size="small" />
            </div>
            <div class="setting-row">
              <label>应用主题</label>
              <n-radio-group v-model:value="appTheme">
                <n-radio value="light">明亮</n-radio>
                <n-radio value="dark">深色</n-radio>
                <n-radio value="system">跟随系统</n-radio>
              </n-radio-group>
            </div>
          </div>
        </n-tab-pane>

        <n-tab-pane name="data" tab="数据">
          <div class="settings-section">
            <div class="setting-row">
              <label>{{ $t('settings.exportData') }}</label>
              <n-button secondary @click="exportData">导出</n-button>
            </div>
            <div class="setting-row">
              <label>{{ $t('settings.resetDb') }}</label>
              <n-button type="error" secondary @click="confirmReset">
                {{ $t('settings.resetDb') }}
              </n-button>
            </div>
          </div>
        </n-tab-pane>

        <n-tab-pane name="about" tab="关于">
          <div class="settings-section">
            <div class="about-info">
              <h3>Sunny Puzzle</h3>
              <p class="about-subtitle">桑梓拼图</p>
              <p>版本 0.1.0</p>
              <p class="about-desc">一款现代化、隐私优先的本地电子书阅读器</p>
              <p class="about-tech">Tauri 2.x · Vue 3 · Naive UI · Rust</p>
            </div>
          </div>
        </n-tab-pane>
      </n-tabs>
    </div>
  </DefaultLayout>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import DefaultLayout from '@/layouts/DefaultLayout.vue'
import { useSettingsStore } from '@/stores/settingsStore'
import { useThemeStore } from '@/stores/themeStore'
import type { ReaderTheme, FontFamily, ReadingMode, AppTheme } from '@/types'

const { locale } = useI18n()
const settingsStore = useSettingsStore()
const themeStore = useThemeStore()

const defaultTheme = ref<ReaderTheme>('light')
const defaultFontSize = ref(18)
const defaultFont = ref<FontFamily>('system')
const defaultLineHeight = ref(1.8)
const defaultReadingMode = ref<ReadingMode>('scroll')
const appLanguage = ref('zh-CN')
const appTheme = ref<AppTheme>('system')

const themes = [
  { value: 'light' as ReaderTheme, label: '明亮', bg: '#ffffff', text: '#333' },
  { value: 'dark' as ReaderTheme, label: '深色', bg: '#1e1e2e', text: '#cdd6f4' },
  { value: 'sepia' as ReaderTheme, label: '羊皮纸', bg: '#f4ecd8', text: '#5b4636' },
  { value: 'eyeCare' as ReaderTheme, label: '护眼', bg: '#cce8cf', text: '#333' },
  { value: 'ink' as ReaderTheme, label: '墨水屏', bg: '#fff', text: '#000' },
]

const fontOptions = [
  { label: '系统默认', value: 'system' },
  { label: '衬线体', value: 'serif' },
  { label: '无衬线体', value: 'sans-serif' },
  { label: '等宽字体', value: 'mono' },
]

const languageOptions = [
  { label: '中文（简体）', value: 'zh-CN' },
  { label: 'English', value: 'en' },
]

watch(appTheme, (v) => themeStore.setAppTheme(v))
watch(appLanguage, (v) => { locale.value = v })
watch(defaultTheme, (v) => settingsStore.updateSetting('defaultReaderTheme', v))
watch(defaultFontSize, (v) => settingsStore.updateSetting('defaultFontSize', v))
watch(defaultFont, (v) => settingsStore.updateSetting('defaultFontFamily', v))
watch(defaultLineHeight, (v) => settingsStore.updateSetting('defaultLineHeight', v))
watch(defaultReadingMode, (v) => settingsStore.updateSetting('defaultReadingMode', v))

function exportData(): void {
  // Export all data as JSON
  const data = {
    settings: settingsStore.settings,
  }
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = 'sunny-puzzle-backup.json'
  a.click()
  URL.revokeObjectURL(url)
}

async function confirmReset(): Promise<void> {
  try {
    const { useDialog } = await import('naive-ui')
    const dialog = useDialog()
    dialog.warning({
      title: '警告',
      content: '此操作将删除所有书籍数据和阅读记录，不可恢复。确定要继续吗？',
      positiveText: '确定重置',
      negativeText: '取消',
      onPositiveClick: () => {
        settingsStore.resetDefaults()
      },
    })
  } catch { /* fallback */ }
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
