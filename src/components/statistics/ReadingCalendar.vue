<template>
  <div class="reading-calendar">
    <h4 class="chart-title">
      {{ t('statistics.calendar') }}
    </h4>
    <div class="calendar-grid">
      <div class="week-labels">
        <span
          v-for="d in dayLabels"
          :key="d"
          class="day-label"
        >{{ d }}</span>
      </div>
      <div class="months-row">
        <div
          v-for="(col, colIdx) in 52"
          :key="colIdx"
          class="week-col"
        >
          <div
            v-for="(row, rowIdx) in 7"
            :key="`${colIdx}-${rowIdx}`"
            class="day-cell"
            :style="{ background: getCellColor(colIdx, rowIdx) }"
            :title="getCellTitle(colIdx, rowIdx)"
          />
        </div>
      </div>
    </div>
    <div class="calendar-legend">
      <span>{{ t('statistics.less') }}</span>
      <div class="legend-bar" />
      <span>{{ t('statistics.more') }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStatisticsStore } from '@/stores/statisticsStore'
import { localDateString } from '@/utils/date'

const { t, locale } = useI18n()
const store = useStatisticsStore()

// 周标签从周日开始（与网格 rowIdx 对应），按当前语言本地化
const dayLabels = computed(() => {
  const fmt = new Intl.DateTimeFormat(locale.value, { weekday: 'short' })
  return [0, 1, 2, 3, 4, 5, 6].map(d => fmt.format(new Date(2024, 0, 7 + d))) // 2024-01-07 为周日
})

function cellDate(weekOffset: number, dayOfWeek: number): Date {
  const today = new Date()
  const dayMs = 86400000
  const d = new Date(today.getTime() - weekOffset * 7 * dayMs)
  d.setDate(d.getDate() - d.getDay() + dayOfWeek)
  return d
}

const dailyData = computed(() => {
  const map = new Map<string, number>()
  for (const stat of store.stats) {
    map.set(stat.date, (map.get(stat.date) || 0) + stat.durationSeconds)
  }
  return map
})

function getCellColor(weekOffset: number, dayOfWeek: number): string {
  const dateStr = localDateString(cellDate(weekOffset, dayOfWeek))
  const seconds = dailyData.value.get(dateStr) || 0
  if (seconds === 0) return 'var(--app-border)'
  if (seconds < 600) return '#9be9a8'
  if (seconds < 1800) return '#40c463'
  if (seconds < 3600) return '#30a14e'
  return '#216e39'
}

function getCellTitle(weekOffset: number, dayOfWeek: number): string {
  const dateStr = localDateString(cellDate(weekOffset, dayOfWeek))
  const minutes = Math.round((dailyData.value.get(dateStr) || 0) / 60)
  return `${dateStr}: ${minutes} ${t('statistics.minutes')}`
}
</script>

<style scoped>
.reading-calendar { margin-bottom: 24px; }
.chart-title { font-size: 15px; font-weight: 600; margin-bottom: 12px; }
.calendar-grid { display: flex; gap: 4px; }
.week-labels { display: flex; flex-direction: column; gap: 2px; margin-right: 4px; }
.day-label { font-size: 10px; color: var(--app-text-secondary); height: 12px; line-height: 12px; }
.months-row { display: flex; gap: 2px; overflow-x: auto; }
.week-col { display: flex; flex-direction: column; gap: 2px; }
.day-cell { width: 12px; height: 12px; border-radius: 2px; }
.calendar-legend { display: flex; align-items: center; gap: 6px; margin-top: 8px; font-size: 11px; color: var(--app-text-secondary); }
.legend-bar { width: 80px; height: 10px; border-radius: 2px; background: linear-gradient(to right, var(--app-border), #9be9a8, #40c463, #30a14e, #216e39); }
</style>
