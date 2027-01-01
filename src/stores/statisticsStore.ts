import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { ReadingStat } from '@/types'
import { getDb } from '@/db'
import { getReadingStats, insertReadingStat } from '@/db/queries/reading'
import { localDateString } from '@/utils/date'

export const useStatisticsStore = defineStore('statistics', () => {
  const stats = ref<ReadingStat[]>([])
  const loading = ref(false)

  const totalReadingTime = computed(() =>
    stats.value.reduce((sum, s) => sum + s.durationSeconds, 0)
  )

  const totalPagesRead = computed(() =>
    stats.value.reduce((sum, s) => sum + s.pagesRead, 0)
  )

  const readingDays = computed(() => {
    const days = new Set(stats.value.map(s => s.date))
    return days.size
  })

  const todaySeconds = computed(() => {
    const key = localDateString()
    return stats.value
      .filter(s => s.date === key)
      .reduce((sum, s) => sum + s.durationSeconds, 0)
  })

  const averageDailySeconds = computed(() => {
    const days = readingDays.value
    return days > 0 ? Math.round(totalReadingTime.value / days) : 0
  })

  // 今天没读不断签，从昨天开始回溯连续天数
  const readingStreak = computed(() => {
    const days = new Set(stats.value.map(s => s.date))
    if (!days.size) return 0
    const cursor = new Date()
    if (!days.has(localDateString(cursor))) cursor.setDate(cursor.getDate() - 1)
    let streak = 0
    while (days.has(localDateString(cursor))) {
      streak++
      cursor.setDate(cursor.getDate() - 1)
    }
    return streak
  })

  async function loadStats(): Promise<void> {
    loading.value = true
    try {
      const db = await getDb()
      stats.value = await getReadingStats(db)
    } catch (e) {
      console.error('Failed to load reading stats:', e)
    } finally {
      loading.value = false
    }
  }

  // 阅读计时入库：按（书, 日）UPSERT 累加，并同步内存聚合供即时展示
  async function recordReadingSession(bookId: string, durationSeconds: number, pagesRead = 0): Promise<void> {
    if (durationSeconds <= 0) return
    const date = localDateString()
    const id = 'daily_' + bookId + '_' + date
    try {
      const db = await getDb()
      await insertReadingStat(db, { id, bookId, date, durationSeconds, pagesRead })
    } catch (e) {
      console.error('Failed to record reading session:', e)
      return
    }
    const existing = stats.value.find(s => s.bookId === bookId && s.date === date)
    if (existing) {
      existing.durationSeconds += durationSeconds
      existing.pagesRead += pagesRead
    } else {
      stats.value.push({ id, bookId, date, durationSeconds, pagesRead })
    }
  }

  return {
    stats, loading, totalReadingTime, totalPagesRead,
    readingDays, todaySeconds, averageDailySeconds, readingStreak,
    loadStats, recordReadingSession,
  }
})
