<template>
  <div class="progress-bar-container">
    <div class="progress-clickable" @click="handleClick">
      <n-progress
        :percentage="Math.round((readerStore.position.percentage || 0) * 100)"
        :height="4"
        :border-radius="0"
        :show-indicator="false"
        :rail-style="{ backgroundColor: 'var(--app-border)' }"
      />
    </div>
    <span class="progress-label">{{ Math.round((readerStore.position.percentage || 0) * 100) }}%</span>
  </div>
</template>

<script setup lang="ts">
import { useReaderStore } from '@/stores/readerStore'

const readerStore = useReaderStore()

function handleClick(e: MouseEvent): void {
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const ratio = (e.clientX - rect.left) / rect.width
  readerStore.setPosition({ percentage: Math.max(0, Math.min(1, ratio)) })
}
</script>

<style scoped>
.progress-bar-container {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 16px 4px;
  background: var(--app-card-bg);
}

.progress-clickable {
  flex: 1;
  cursor: pointer;
  padding: 4px 0;
}

.progress-label {
  font-size: 11px;
  color: var(--app-text-secondary);
  min-width: 36px;
  text-align: right;
}
</style>
