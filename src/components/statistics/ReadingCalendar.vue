<template>
  <div class="reading-calendar">
    <h4 class="chart-title">阅读日历</h4>
    <div class="calendar-grid">
      <div class="week-labels">
        <span v-for="d in dayLabels" :key="d" class="day-label">{{ d }}</span>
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
      <span>少</span>
      <div class="legend-bar" />
      <span>多</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useStatisticsStore } from '@/stores/statisticsStore'

const store = useStatisticsStore()

const dayLabels = ['日', '一', '二', '三', '四', '五', '六']

const dailyData = computed(() => {
  const map = new Map<string, number>()
  for (const stat of store.stats) {
    map.set(stat.date, (map.get(stat.date) || 0) + stat.durationSeconds)
  }
  return map
})

function getCellColor(weekOffset: number, dayOfWeek: number): string {
  const today = new Date()
  const dayMs = 86400000
  const startOfWeek = new Date(today.getTime() - weekOffset * 7 * dayMs)
  startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay() + dayOfWeek)
  const dateStr = startOfWeek.toISOString().split('T')[0]

  const seconds = dailyData.value.get(dateStr) || 0
  if (seconds === 0) return 'var(--app-border)'
  if (seconds < 600) return '#9be9a8'
  if (seconds < 1800) return '#40c463'
  if (seconds < 3600) return '#30a14e'
  return '#216e39'
}

function getCellTitle(weekOffset: number, dayOfWeek: number): string {
  const today = new Date()
  const dayMs = 86400000
  const startOfWeek = new Date(today.getTime() - weekOffset * 7 * dayMs)
  startOfWeek.setDate(startOfWeek.getDate() - startOfWeek.getDay() + dayOfWeek)
  const dateStr = startOfWeek.toISOString().split('T')[0]
  const minutes = Math.round((dailyData.value.get(dateStr) || 0) / 60)
  return `${dateStr}: ${minutes} 分钟`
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
