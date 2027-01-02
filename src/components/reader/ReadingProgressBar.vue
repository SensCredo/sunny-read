<template>
  <div
    class="progress-bar-container"
    :title="tr('ui.seek')"
  >
    <input
      class="progress-clickable"
      type="range"
      min="0"
      max="100"
      step="1"
      :aria-label="tr('ui.readProgress')"
      :value="pct"
      @change="seek"
    >
    <span class="progress-label">{{ pct }}%</span>
  </div>
</template>

<script setup lang="ts">
import { tr } from '@/i18n'
import { computed } from 'vue'
import { useReaderStore } from '@/stores/readerStore'

const readerStore = useReaderStore()

const pct = computed(() => Math.round((readerStore.position.percentage || 0) * 100))

function seek(event: Event) {
  readerStore.seekToRatio((event.target as HTMLInputElement).valueAsNumber / 100)
}
</script>

<style scoped>
/* 融入阅读主题的细进度条：点击按整书比例跳转章节 */
.progress-bar-container {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 5px 16px;
  background: var(--reader-chrome-bg, var(--app-card-bg));
  border-top: 1px solid var(--reader-chrome-border, var(--app-border));
}

.progress-clickable {
  flex: 1;
  cursor: pointer;
  accent-color: var(--reader-link, var(--app-primary));
}

.progress-label {
  font-size: 11px;
  color: var(--reader-text-secondary, var(--app-text-secondary));
  min-width: 34px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
</style>
