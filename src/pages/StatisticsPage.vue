<template>
  <DefaultLayout>
    <div class="stats-page">
      <h1 class="page-title">阅读统计</h1>

      <div class="stats-cards">
        <div class="stat-card">
          <div class="stat-value">{{ formatDuration(statsStore.totalReadingTime) }}</div>
          <div class="stat-label">总阅读时长</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">{{ statsStore.readingDays }}</div>
          <div class="stat-label">阅读天数</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">{{ finishedCount }}</div>
          <div class="stat-label">已读书籍</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">{{ statsStore.readingStreak }} 天</div>
          <div class="stat-label">连续阅读</div>
        </div>
        <div class="stat-card">
          <div class="stat-value">{{ statsStore.averageReadingSpeed }} 页/时</div>
          <div class="stat-label">阅读速度</div>
        </div>
      </div>

      <div class="charts-grid">
        <div class="chart-card">
          <ReadingCalendar />
        </div>
        <div class="chart-card">
          <ReadingTrend />
        </div>
      </div>

      <div class="chart-card">
        <BookTimeDistribution />
      </div>
    </div>
  </DefaultLayout>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import DefaultLayout from '@/layouts/DefaultLayout.vue'
import ReadingCalendar from '@/components/statistics/ReadingCalendar.vue'
import ReadingTrend from '@/components/statistics/ReadingTrend.vue'
import BookTimeDistribution from '@/components/statistics/BookTimeDistribution.vue'
import { useStatisticsStore } from '@/stores/statisticsStore'
import { useBookStore } from '@/stores/bookStore'

const statsStore = useStatisticsStore()
const bookStore = useBookStore()

const finishedCount = computed(() =>
  bookStore.books.filter(b => b.status === 'finished').length
)

function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600)
  const mins = Math.round((seconds % 3600) / 60)
  if (hours >= 10) return `${hours} 小时`
  if (hours > 0) return `${hours}时${mins}分`
  return `${mins} 分钟`
}

onMounted(async () => {
  await statsStore.loadStats()
  if (bookStore.books.length === 0) await bookStore.loadBooks()
})
</script>

<style scoped>
.stats-page {
  padding: 24px;
  height: 100%;
  overflow-y: auto;
}

.page-title {
  font-size: 22px;
  font-weight: 700;
  margin-bottom: 24px;
}

.stats-cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 16px;
  margin-bottom: 32px;
}

.stat-card {
  background: var(--app-card-bg);
  border-radius: 12px;
  padding: 20px;
  text-align: center;
  box-shadow: var(--app-card-shadow);
}

.stat-value {
  font-size: 28px;
  font-weight: 700;
  color: var(--app-primary);
  margin-bottom: 6px;
}

.stat-label {
  font-size: 13px;
  color: var(--app-text-secondary);
}

.charts-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 24px;
  margin-bottom: 24px;
}

.chart-card {
  background: var(--app-card-bg);
  border-radius: 12px;
  padding: 20px;
  box-shadow: var(--app-card-shadow);
}

@media (max-width: 900px) {
  .charts-grid { grid-template-columns: 1fr; }
}
</style>
