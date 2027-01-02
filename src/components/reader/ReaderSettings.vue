<template>
  <n-popover
    trigger="click"
    placement="bottom-end"
    :width="320"
    @update:show="$emit('update:show', $event)"
  >
    <template #trigger>
      <n-button
        text
        :aria-label="tr('reader.settings')"
        :title="tr('reader.settings')"
      >
        <template #icon>
          <n-icon><SettingsOutline /></n-icon>
        </template>
      </n-button>
    </template>

    <div class="reader-settings">
      <h4 class="settings-title">
        {{ tr('reader.settings') }}
      </h4>

      <div class="setting-group">
        <label class="setting-label">{{ tr('reader.theme') }}</label>
        <div class="theme-grid">
          <button
            v-for="t in themes"
            :key="t.value"
            :aria-pressed="readerStore.settings.theme === t.value"
            class="theme-swatch"
            :class="{ active: readerStore.settings.theme === t.value }"
            :style="{ background: t.bg, color: t.text }"
            @click="readerStore.updateSettings({ theme: t.value })"
          >
            <span>{{ t.label }}</span>
          </button>
        </div>
      </div>

      <div class="setting-group">
        <label class="setting-label">{{ tr('reader.font') }}</label>
        <n-select
          size="small"
          :value="readerStore.settings.fontFamily"
          :options="fontOptions"
          @update:value="(v: string) => readerStore.updateSettings({ fontFamily: v as FontFamily })"
        />
      </div>

      <div class="setting-group">
        <label class="setting-label">{{ tr('reader.fontSize') }} {{ readerStore.settings.fontSize }}px</label>
        <div class="font-size-row">
          <n-button
            size="tiny"
            @click="adjustSize(-1)"
          >
            A-
          </n-button>
          <n-slider
            :aria-label="tr('reader.fontSize')"
            :value="readerStore.settings.fontSize"
            :min="12"
            :max="32"
            :step="1"
            style="flex: 1; margin: 0 12px"
            @update:value="(v: number) => readerStore.updateSettings({ fontSize: v })"
          />
          <n-button
            size="tiny"
            @click="adjustSize(1)"
          >
            A+
          </n-button>
        </div>
      </div>

      <div class="setting-group">
        <label class="setting-label">{{ tr('reader.lineHeight') }} {{ readerStore.settings.lineHeight.toFixed(1) }}</label>
        <n-slider
          :aria-label="tr('reader.lineHeight')"
          :value="readerStore.settings.lineHeight"
          :min="1.2"
          :max="3.0"
          :step="0.1"
          @update:value="(v: number) => readerStore.updateSettings({ lineHeight: v })"
        />
      </div>

      <div class="setting-group">
        <label class="setting-label">{{ tr('reader.margin') }}</label>
        <div class="margin-row">
          <span>{{ tr('ui.horizontal') }}</span>
          <n-slider
            :aria-label="tr('ui.horizontal')"
            :value="readerStore.settings.marginHorizontal"
            :min="0"
            :max="80"
            style="flex: 1; margin: 0 8px"
            @update:value="(v: number) => readerStore.updateSettings({ marginHorizontal: v })"
          />
          <span>{{ readerStore.settings.marginHorizontal }}px</span>
        </div>
        <div class="margin-row">
          <span>{{ tr('ui.vertical') }}</span>
          <n-slider
            :aria-label="tr('ui.vertical')"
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
        <label class="setting-label">{{ tr('reader.columns') }} <span
          v-if="!isPaginated"
          class="hint-only-paged"
        >{{ tr('ui.pagedOnly') }}</span></label>
        <n-button-group
          size="small"
          :class="{ disabled: !isPaginated }"
        >
          <n-button
            :type="readerStore.settings.columnCount === 1 ? 'primary' : 'default'"
            :disabled="!isPaginated"
            @click="isPaginated && readerStore.updateSettings({ columnCount: 1 })"
          >
            {{ tr('reader.singleColumn') }}
          </n-button>
          <n-button
            :type="readerStore.settings.columnCount === 2 ? 'primary' : 'default'"
            :disabled="!isPaginated"
            @click="isPaginated && readerStore.updateSettings({ columnCount: 2 })"
          >
            {{ tr('reader.doubleColumn') }}
          </n-button>
        </n-button-group>
      </div>

      <div class="setting-group">
        <label class="setting-label">{{ tr('ui.animation') }} <span
          v-if="!isPaginated"
          class="hint-only-paged"
        >{{ tr('ui.pagedOnly') }}</span></label>
        <n-button-group
          size="small"
          :class="{ disabled: !isPaginated }"
        >
          <n-button
            :type="readerStore.settings.pageAnimation === 'flip' ? 'primary' : 'default'"
            :disabled="!isPaginated"
            @click="isPaginated && readerStore.updateSettings({ pageAnimation: 'flip' })"
          >
            {{ tr('ui.flip') }}
          </n-button>
          <n-button
            :type="readerStore.settings.pageAnimation === 'slide' ? 'primary' : 'default'"
            :disabled="!isPaginated"
            @click="isPaginated && readerStore.updateSettings({ pageAnimation: 'slide' })"
          >
            {{ tr('ui.slide') }}
          </n-button>
          <n-button
            :type="readerStore.settings.pageAnimation === 'none' ? 'primary' : 'default'"
            :disabled="!isPaginated"
            @click="isPaginated && readerStore.updateSettings({ pageAnimation: 'none' })"
          >
            {{ tr('ui.none') }}
          </n-button>
        </n-button-group>
      </div>
    </div>
  </n-popover>
</template>

<script setup lang="ts">
import { tr } from '@/i18n'
import { computed } from 'vue'
import { SettingsOutline } from '@vicons/ionicons5'
import { useReaderStore } from '@/stores/readerStore'
import type { ReaderTheme, FontFamily } from '@/types'

defineEmits<{ 'update:show': [visible: boolean] }>()
const readerStore = useReaderStore()
const isPaginated = computed(() => readerStore.settings.readingMode === 'paginated')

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

function adjustSize(delta: number): void {
  const newSize = readerStore.settings.fontSize + delta
  readerStore.updateSettings({ fontSize: Math.max(12, Math.min(32, newSize)) })
}
</script>

<style scoped>
.reader-settings {
  max-height: min(500px, calc(100vh - 104px));
  overflow-y: auto;
}

.settings-title {
  font-size: 15px;
  font-weight: 600;
  margin-bottom: 16px;
}

.font-size-row, .margin-row {
  display: flex;
  align-items: center;
  min-height: 30px;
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
  grid-template-columns: repeat(auto-fit, minmax(75px, 1fr));
  gap: 6px;
}

.theme-swatch {
  min-height: 40px;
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
