<template>
  <div class="progress-bar-container" title="点击跳转阅读位置">
    <div class="progress-clickable" @click="handleClick">
      <div class="progress-track">
        <div class="progress-fill" :style="{ width: pct + '%' }" />
      </div>
    </div>
    <span class="progress-label">{{ pct }}%</span>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useReaderStore } from '@/stores/readerStore'

const readerStore = useReaderStore()

const pct = computed(() => Math.round((readerStore.position.percentage || 0) * 100))

function handleClick(e: MouseEvent): void {
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const ratio = (e.clientX - rect.left) / rect.width
  readerStore.seekToRatio(Math.max(0, Math.min(1, ratio)))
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
  padding: 5px 0;
}

.progress-track {
  height: 4px;
  border-radius: 2px;
  background: var(--reader-chrome-border, var(--app-border));
  overflow: hidden;
  transition: height 0.15s ease;
}

.progress-clickable:hover .progress-track {
  height: 6px;
}

.progress-fill {
  height: 100%;
  border-radius: 2px;
  background: var(--reader-link, var(--app-primary));
  transition: width 0.2s ease;
}

.progress-label {
  font-size: 11px;
  color: var(--reader-text-secondary, var(--app-text-secondary));
  min-width: 34px;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
</style>
