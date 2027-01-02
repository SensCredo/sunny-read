<template>
  <div class="reading-trend">
    <h4 class="chart-title">
      {{ t('statistics.trend') }}
    </h4>
    <div class="bar-chart">
      <div
        v-for="(day, idx) in last30Days"
        :key="idx"
        class="bar-col"
      >
        <div class="bar-wrapper">
          <div
            class="bar"
            :style="{ height: getBarHeight(day) + '%' }"
            :title="`${day.date}: ${getMinutes(day.date)}`"
          />
        </div>
        <span class="bar-label">{{ day.label }}</span>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useStatisticsStore } from '@/stores/statisticsStore'
import { localDateString } from '@/utils/date'

const { t } = useI18n()
const store = useStatisticsStore()

const dailyTotals = computed(() => {
  const map = new Map<string, number>()
  for (const stat of store.stats) {
    map.set(stat.date, (map.get(stat.date) || 0) + stat.durationSeconds)
  }
  return map
})

const last30Days = computed(() => {
  const days = []
  for (let i = 29; i >= 0; i--) {
    const d = new Date()
    d.setDate(d.getDate() - i)
    days.push({
      date: localDateString(d),
      label: `${d.getMonth() + 1}/${d.getDate()}`,
    })
  }
  return days
})

const maxMinutes = computed(() => {
  let max = 1
  for (const day of last30Days.value) {
    const secs = dailyTotals.value.get(day.date) || 0
    max = Math.max(max, secs / 60)
  }
  return max
})

function getBarHeight(day: { date: string }): number {
  const secs = dailyTotals.value.get(day.date) || 0
  return maxMinutes.value > 0 ? (secs / 60 / maxMinutes.value) * 100 : 0
}

function getMinutes(date: string): string {
  return `${Math.round((dailyTotals.value.get(date) || 0) / 60)} ${t('statistics.minutes')}`
}
</script>

<style scoped>
.reading-trend { margin-bottom: 24px; }
.chart-title { font-size: 15px; font-weight: 600; margin-bottom: 12px; }
.bar-chart { display: flex; align-items: flex-end; gap: 2px; height: 120px; }
.bar-col { flex: 1; display: flex; flex-direction: column; align-items: center; gap: 4px; }
.bar-wrapper { flex: 1; width: 100%; display: flex; align-items: flex-end; justify-content: center; }
.bar { width: 80%; min-height: 2px; background: var(--app-primary); border-radius: 3px 3px 0 0; transition: height 0.3s; cursor: pointer; }
.bar:hover { opacity: 0.8; }
.bar-label { font-size: 9px; color: var(--app-text-secondary); transform: rotate(-45deg); white-space: nowrap; }
</style>
