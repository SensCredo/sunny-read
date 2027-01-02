<template>
  <div class="book-distribution">
    <h4 class="chart-title">
      {{ t('statistics.distribution') }}
    </h4>
    <div
      v-if="bookStats.length === 0"
      class="empty-hint"
    >
      {{ t('common.noResults') }}
    </div>
    <div
      v-else
      class="dist-list"
    >
      <div
        v-for="(item, idx) in bookStats"
        :key="idx"
        class="dist-item"
      >
        <span class="dist-label">{{ item.title }}</span>
        <div class="dist-bar-wrapper">
          <div
            class="dist-bar"
            :style="{ width: getBarWidth(item.seconds) + '%' }"
          />
        </div>
        <span class="dist-time">{{ formatMinutes(item.seconds) }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStatisticsStore } from '@/stores/statisticsStore'
import { useBookStore } from '@/stores/bookStore'

const { t } = useI18n()
const statsStore = useStatisticsStore()
const bookStore = useBookStore()

const bookStats = computed(() => {
  const map = new Map<string, { title: string; seconds: number }>()

  for (const stat of statsStore.stats) {
    const book = bookStore.books.find(b => b.id === stat.bookId)
    const existing = map.get(stat.bookId)
    if (existing) {
      existing.seconds += stat.durationSeconds
    } else {
      map.set(stat.bookId, {
        title: book?.title || t('common.unknownBook'),
        seconds: stat.durationSeconds,
      })
    }
  }

  return [...map.values()].sort((a, b) => b.seconds - a.seconds).slice(0, 10)
})

const maxSeconds = computed(() => {
  let max = 1
  for (const item of bookStats.value) {
    max = Math.max(max, item.seconds)
  }
  return max
})

function getBarWidth(seconds: number): number {
  return maxSeconds.value > 0 ? (seconds / maxSeconds.value) * 100 : 0
}

function formatMinutes(seconds: number): string {
  const hours = Math.floor(seconds / 3600)
  const mins = Math.round((seconds % 3600) / 60)
  if (hours > 0) return `${hours}${t('statistics.hourShort')}${mins}${t('statistics.minuteShort')}`
  return `${mins} ${t('statistics.minutes')}`
}
</script>

<style scoped>
.book-distribution { margin-bottom: 24px; }
.chart-title { font-size: 15px; font-weight: 600; margin-bottom: 12px; }
.empty-hint { color: var(--app-text-secondary); font-size: 13px; text-align: center; padding: 24px; }
.dist-list { display: flex; flex-direction: column; gap: 8px; }
.dist-item { display: flex; align-items: center; gap: 10px; }
.dist-label { font-size: 13px; width: 120px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--app-text); }
.dist-bar-wrapper { flex: 1; height: 20px; background: var(--app-sidebar-hover); border-radius: 4px; overflow: hidden; }
.dist-bar { height: 100%; background: linear-gradient(90deg, var(--app-primary), var(--app-accent)); border-radius: 4px; transition: width 0.5s; }
.dist-time { font-size: 12px; color: var(--app-text-secondary); white-space: nowrap; min-width: 60px; }
</style>
