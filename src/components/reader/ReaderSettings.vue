<template>
  <n-popover trigger="click" placement="bottom-end" :width="320">
    <template #trigger>
      <n-button text title="阅读设置">
        <template #icon><n-icon><SettingsOutline /></n-icon></template>
      </n-button>
    </template>

    <div class="reader-settings">
      <h4 class="settings-title">阅读设置</h4>

      <div class="setting-group">
        <label class="setting-label">主题</label>
        <div class="theme-grid">
          <div
            v-for="t in themes"
            :key="t.value"
            class="theme-swatch"
            :class="{ active: readerStore.settings.theme === t.value }"
            :style="{ background: t.bg, color: t.text }"
            @click="readerStore.updateSettings({ theme: t.value })"
          >
            <span>{{ t.label }}</span>
          </div>
        </div>
      </div>

      <div class="setting-group">
        <label class="setting-label">字体</label>
        <n-select
          size="small"
          :value="readerStore.settings.fontFamily"
          :options="fontOptions"
          @update:value="(v: string) => readerStore.updateSettings({ fontFamily: v as FontFamily })"
        />
      </div>

      <div class="setting-group">
        <label class="setting-label">字号: {{ readerStore.settings.fontSize }}px</label>
        <div class="font-size-row">
          <n-button size="tiny" @click="adjustSize(-1)">A-</n-button>
          <n-slider
            :value="readerStore.settings.fontSize"
            :min="12"
            :max="32"
            :step="1"
            style="flex: 1; margin: 0 12px"
            @update:value="(v: number) => readerStore.updateSettings({ fontSize: v })"
          />
          <n-button size="tiny" @click="adjustSize(1)">A+</n-button>
        </div>
      </div>

      <div class="setting-group">
        <label class="setting-label">行高: {{ readerStore.settings.lineHeight.toFixed(1) }}</label>
        <n-slider
          :value="readerStore.settings.lineHeight"
          :min="1.2"
          :max="3.0"
          :step="0.1"
          @update:value="(v: number) => readerStore.updateSettings({ lineHeight: v })"
        />
      </div>

      <div class="setting-group">
        <label class="setting-label">页边距</label>
        <div class="margin-row">
          <span>水平</span>
          <n-slider
            :value="readerStore.settings.marginHorizontal"
            :min="0"
            :max="80"
            style="flex: 1; margin: 0 8px"
            @update:value="(v: number) => readerStore.updateSettings({ marginHorizontal: v })"
          />
          <span>{{ readerStore.settings.marginHorizontal }}px</span>
        </div>
        <div class="margin-row">
          <span>垂直</span>
          <n-slider
            :value="readerStore.settings.marginVertical"
            :min="0"
            :max="60"
            style="flex: 1; margin: 0 8px"
            @update:value="(v: number) => readerStore.updateSettings({ marginVertical: v })"
          />
          <span>{{ readerStore.settings.marginVertical }}px</span>
        </div>
      </div>

      <div class="setting-group">
        <label class="setting-label">分栏 <span v-if="!isPaginated" class="hint-only-paged">（仅翻页模式有效）</span></label>
        <n-button-group size="small" :class="{ disabled: !isPaginated }">
          <n-button
            :type="readerStore.settings.columnCount === 1 ? 'primary' : 'default'"
            :disabled="!isPaginated"
            @click="isPaginated && readerStore.updateSettings({ columnCount: 1 })"
          >单栏</n-button>
          <n-button
            :type="readerStore.settings.columnCount === 2 ? 'primary' : 'default'"
            :disabled="!isPaginated"
            @click="isPaginated && readerStore.updateSettings({ columnCount: 2 })"
          >双栏</n-button>
        </n-button-group>
      </div>

      <div class="setting-group">
        <label class="setting-label">翻页动画 <span v-if="!isPaginated" class="hint-only-paged">（仅翻页模式有效）</span></label>
        <n-button-group size="small" :class="{ disabled: !isPaginated }">
          <n-button
            :type="readerStore.settings.pageAnimation === 'flip' ? 'primary' : 'default'"
            :disabled="!isPaginated"
            @click="isPaginated && readerStore.updateSettings({ pageAnimation: 'flip' })"
          >仿真翻书</n-button>
          <n-button
            :type="readerStore.settings.pageAnimation === 'slide' ? 'primary' : 'default'"
            :disabled="!isPaginated"
            @click="isPaginated && readerStore.updateSettings({ pageAnimation: 'slide' })"
          >平滑滑动</n-button>
          <n-button
            :type="readerStore.settings.pageAnimation === 'none' ? 'primary' : 'default'"
            :disabled="!isPaginated"
            @click="isPaginated && readerStore.updateSettings({ pageAnimation: 'none' })"
          >无动画</n-button>
        </n-button-group>
      </div>
    </div>
  </n-popover>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { SettingsOutline } from '@vicons/ionicons5'
import { useReaderStore } from '@/stores/readerStore'
import type { ReaderTheme, FontFamily } from '@/types'

const readerStore = useReaderStore()
const isPaginated = computed(() => readerStore.settings.readingMode === 'paginated')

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

function adjustSize(delta: number): void {
  const newSize = readerStore.settings.fontSize + delta
  readerStore.updateSettings({ fontSize: Math.max(12, Math.min(32, newSize)) })
}
</script>

<style scoped>
.reader-settings {
  max-height: 500px;
  overflow-y: auto;
}

.settings-title {
  font-size: 15px;
  font-weight: 600;
  margin-bottom: 16px;
}

.setting-group {
  margin-bottom: 16px;
}

.setting-label {
  display: block;
  font-size: 13px;
  color: var(--app-text-secondary);
  margin-bottom: 6px;
}

.theme-grid {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 6px;
}

.theme-swatch {
  aspect-ratio: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  cursor: pointer;
  font-size: 11px;
  border: 2px solid transparent;
  transition: border-color 0.2s;
}

.theme-swatch.active {
  border-color: var(--app-primary);
}

.hint-only-paged { font-size: 11px; color: var(--app-text-secondary); opacity: 0.7; }
.disabled { opacity: 0.4; }
</style>
